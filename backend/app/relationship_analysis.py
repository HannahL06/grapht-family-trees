from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse

from app.core.db import Run, read_query
from app.core.dependencies import require_tree_access

# Every route here is under /trees/{tree_id}/..., so the access check is
# attached to the whole router: no route in this file can forget it.
router = APIRouter(dependencies=[Depends(require_tree_access)])

# How far up get_ancestors climbs. An invisible safety rail, not a setting
# (see design.md, Depth bound).
MAX_GENERATIONS = 22

# {ancestor_id: {distance: set_of_child_ids}}: every distance at which an
# ancestor was reached, and for each, the children one generation down it was
# reached from. The child ids let trace_route (Task 3.2) walk back down to
# highlight each relationship route.
Ancestors = dict[str, dict[int, set[str]]]


def get_ancestor_edges(
    person_id: str, tree_id: str, run: Run = read_query
) -> list[tuple[str, str, int]]:
    """Every PARENT_OF edge above a person, as (parent_id, child_id, distance),
    in one query. distance is how many generations above the person the
    parent is (their own parents are 1).

    The climb runs inside Neo4j with APOC's path expander (APOC Core, which
    AuraDB includes; test databases need NEO4J_PLUGINS='["apoc"]'):
      - '<PARENT_OF' follows PARENT_OF edges backwards, from child to parent.
      - minLevel 1 skips the zero-length path (the person alone).
      - RELATIONSHIP_LEVEL lets each edge be used once per distance. That
        keeps every distance an ancestor is reached at (Ada at 3 via both
        Cora and Dan), but never follows the same edge twice at the same
        distance, so cousin marriages don't multiply the work. A plain
        `<-[:PARENT_OF*1..22]-` pattern would follow every route separately,
        and the number of routes grows exponentially (see design.md).
    Each path found ends in the edge that reached a new ancestor, so only its
    last relationship is returned.

    `run` is read_query by default; pass a transaction's run to do the climb
    inside that transaction (relationships.py's parent-loop check does)."""
    rows = run(
        "MATCH (start:Person {id: $person_id, tree_id: $tree_id}) "
        "CALL apoc.path.expandConfig(start, { "
        "  relationshipFilter: '<PARENT_OF', "
        "  minLevel: 1, maxLevel: $max_generations, "
        "  uniqueness: 'RELATIONSHIP_LEVEL', bfs: true "
        "}) YIELD path "
        "WITH last(relationships(path)) AS rel, length(path) AS distance "
        "WITH startNode(rel) AS parent, endNode(rel) AS child, distance "
        "WHERE parent.tree_id = $tree_id "
        "RETURN parent.id AS parent_id, child.id AS child_id, distance",
        {"person_id": person_id, "tree_id": tree_id, "max_generations": MAX_GENERATIONS},
    )
    return [(row["parent_id"], row["child_id"], row["distance"]) for row in rows]


def get_ancestors(person_id: str, tree_id: str, run: Run = read_query) -> Ancestors:
    """Find every ancestor of a person, including the person themself at
    distance 0, as {ancestor_id: {distance: set_of_child_ids}}.

    One database query (get_ancestor_edges) does the climb; this only sorts
    its rows into the dict.

    Safe on data with a parent loop (A is B's parent and B is A's), which
    create_relationship refuses but older data could hold: the person is
    never recorded as their own ancestor, and an edge is kept only if its
    child was itself reached one generation lower, so nothing past the loop
    is followed. (The climb is bounded by MAX_GENERATIONS either way.)"""
    ancestors: Ancestors = {person_id: {0: set()}}

    rows = sorted(get_ancestor_edges(person_id, tree_id, run), key=lambda row: row[2])
    for parent_id, child_id, distance in rows:
        if parent_id == person_id or distance - 1 not in ancestors.get(child_id, {}):
            continue
        # First time we've seen this ancestor: give them an empty entry.
        if parent_id not in ancestors:
            ancestors[parent_id] = {}
        # First time we've reached them at this distance: start a set.
        if distance not in ancestors[parent_id]:
            ancestors[parent_id][distance] = set()
        # Record which child this ancestor was reached from.
        ancestors[parent_id][distance].add(child_id)

    return ancestors


# --- Pure functions (Task 3.2): plain data in and out, no database --------

def _start_person(ancestors: Ancestors) -> str:
    """The person an ancestor dict was built for: the one at distance 0."""
    return next(pid for pid, distances in ancestors.items() if 0 in distances)


def _split_children(via_a: set[str], via_b: set[str]) -> tuple[set[str], set[str]]:
    """Which of an ancestor's children can start a route to A and to B so
    that the two routes go down different children, i.e. really split at
    this ancestor. A child on A's side counts if B can go down some other
    child, and the other way round. Both empty means the routes never split
    here: every one passes a closer common ancestor (e.g. siblings Eli and
    Mia both reach their grandmother Ada through their mother Cora)."""
    a = {x for x in via_a if via_b - {x}}
    b = {y for y in via_b if via_a - {y}}
    return a, b


def find_common_ancestors(ancestors_a: Ancestors, ancestors_b: Ancestors) -> list[dict]:
    """Where two people's ancestries meet. Takes two get_ancestors() results
    and returns one result per common ancestor and pair of distances:
    {ancestor_id, depth_a, depth_b, via_a, via_b}, closest first. via_a/via_b
    are the ancestor's children that start the routes down to A and to B;
    pass them to trace_route as first_steps to highlight exactly this path.

    Rules (see design.md, Relationship-Path Algorithm):
      - Same person: no results.
      - Direct line: if one person is the other's ancestor, that line is a
        result (distance 0 on their own side).
      - Any other common ancestor counts at a pair of distances only if the
        two routes split there (see _split_children), so siblings aren't also
        reported as cousins through their grandparents, and Eli vs his
        mother Cora is only "parent", not also an aunt/uncle path through
        Cora's parents (Eli reaches them only through Cora).
      - The direct line doesn't hide real other paths: in a cousin marriage,
        Cora is Uma's grandmother through Eli AND her great-aunt through
        Ivy (via Ada and Bram)."""
    person_a = _start_person(ancestors_a)
    person_b = _start_person(ancestors_b)
    if person_a == person_b:
        return []

    results = []
    for ancestor_id in ancestors_a.keys() & ancestors_b.keys():
        for depth_a, children_a in ancestors_a[ancestor_id].items():
            for depth_b, children_b in ancestors_b[ancestor_id].items():
                if depth_a == 0 or depth_b == 0:
                    # Direct line: the shared ancestor is one of the two
                    # people themself. They didn't reach themself through a
                    # child, so the split check below can't apply: every
                    # route from the other person counts.
                    via_a, via_b = set(children_a), set(children_b)
                    results.append({
                        "ancestor_id": ancestor_id, "depth_a": depth_a, "depth_b": depth_b,
                        "via_a": via_a, "via_b": via_b,
                    })
                    continue
                via_a, via_b = _split_children(children_a, children_b)
                if via_a and via_b:
                    results.append({
                        "ancestor_id": ancestor_id, "depth_a": depth_a, "depth_b": depth_b,
                        "via_a": via_a, "via_b": via_b,
                    })
    results.sort(key=lambda r: (r["depth_a"] + r["depth_b"], r["depth_a"], r["ancestor_id"]))
    return results


def trace_route(
    ancestors: Ancestors,
    ancestor_id: str,
    distance: int,
    first_steps: set[str] | None = None,
) -> tuple[set[tuple[str, str]], int]:
    """Walk down from an ancestor (at `distance`) to the person the dict was
    built for, along the child ids get_ancestors recorded. Returns
    (edges, route_count): every (parent_id, child_id) edge on any route, and
    how many distinct routes there are. first_steps, if given, limits which
    of the ancestor's children the routes may start with (find_common_ancestors'
    via_a/via_b), so only one relationship path is highlighted.

    Routes are counted, never listed: a person's count is the sum of their
    children's, remembered per (person, distance), so each person is handled
    once even when pedigree collapse creates millions of routes."""
    if distance == 0:
        return set(), 1

    edges: set[tuple[str, str]] = set()
    counts: dict[tuple[str, int], int] = {}  # (person, distance) -> routes from there

    def routes_from(person: str, d: int) -> int:
        if d == 0:
            return 1
        if (person, d) not in counts:
            total = 0
            for child in ancestors[person][d]:
                edges.add((person, child))
                total += routes_from(child, d - 1)
            counts[(person, d)] = total
        return counts[(person, d)]

    start = ancestors[ancestor_id][distance]
    if first_steps is not None:
        start = start & first_steps
    route_count = 0
    for child in start:
        edges.add((ancestor_id, child))
        route_count += routes_from(child, distance - 1)
    return edges, route_count


# --- Pure functions (Task 3.3): relationship labels -------------------------

# Gendered forms of each neutral label word, as (male, female).
# Cousins have no gendered form, so they are not listed.
LABELS = {
    "parent": ("father", "mother"),
    "child": ("son", "daughter"),
    "grandparent": ("grandfather", "grandmother"),
    "grandchild": ("grandson", "granddaughter"),
    "sibling": ("brother", "sister"),
    "aunt/uncle": ("uncle", "aunt"),
    "niece/nephew": ("nephew", "niece"),
}


def _ordinal(n: int) -> str:
    """1 -> '1st', 2 -> '2nd', 11 -> '11th', 21 -> '21st'."""
    if 10 <= n % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def _with_greats(greats: int, word: str) -> str:
    """0 -> 'grandparent', 1 -> 'great-grandparent', 2 -> '2nd great-grandparent'."""
    if greats == 0:
        return word
    if greats == 1:
        return f"great-{word}"
    return f"{_ordinal(greats)} great-{word}"


def _removed(times: int) -> str:
    """1 -> ' once removed', 2 -> ' twice removed', 3 -> ' 3 times removed'."""
    return {1: " once removed", 2: " twice removed"}.get(times, f" {times} times removed")


def classify_relationship(depth_a: int, depth_b: int) -> str:
    """What B is to A, as a gender-neutral label, from each person's distance
    to a shared ancestor (e.g. (1, 0) -> 'parent', (2, 1) -> 'aunt/uncle').

    The order of the cases matters: only the first match runs.
    """
    match (depth_a, depth_b):
        case (0, 0):
            raise ValueError("A and B are the same person")
        # Direct line: one of them is the shared ancestor.
        case (1, 0):
            return "parent"
        case (a, 0):
            return _with_greats(a - 2, "grandparent")
        case (0, 1):
            return "child"
        case (0, b):
            return _with_greats(b - 2, "grandchild")
        case (1, 1):
            return "sibling"
        # One of them is a child of the shared ancestor.
        case (a, 1):
            return _with_greats(a - 2, "aunt/uncle")
        case (1, b):
            return _with_greats(b - 2, "niece/nephew")
        # Cousins: degree from the nearer side, removed by the difference.
        case (a, b):
            label = f"{_ordinal(min(a, b) - 1)} cousin"
            removed = abs(a - b)
            return label + _removed(removed) if removed else label


def specific_label(label: str, person: dict) -> str:
    """The gendered form of a label, from the person's stored gender:
    '2nd great-grandparent' for a woman -> '2nd great-grandmother'.

    Falls back to the neutral label when the gender is missing, empty or
    unrecognized, or when the label has no gendered form (cousins).
    """
    gender = person.get("gender")
    prefix, dash, word = label.rpartition("-")  # last word, after any "great-"
    if word not in LABELS or gender not in ("male", "female"):
        return label
    male, female = LABELS[word]
    return prefix + dash + (male if gender == "male" else female)


def _get_pair(tree_id: str, person_a: str, person_b: str) -> dict[str, dict]:
    """Both people, by id, in one query; 404 unless both are in this tree.
    Filtering on tree_id is what stops a person id from another tree being
    used here. Gender is read for specific_label."""
    rows = read_query(
        "MATCH (p:Person {tree_id: $tree_id}) WHERE p.id IN [$a, $b] "
        "RETURN p.id AS id, p.name AS name, p.gender AS gender",
        {"tree_id": tree_id, "a": person_a, "b": person_b},
    )
    people = {row["id"]: row for row in rows}
    if person_a not in people or person_b not in people:
        raise HTTPException(status_code=404, detail="Person not found in this tree")
    return people


def _names(tree_id: str, person_ids: set[str]) -> dict[str, str]:
    """{id: name} for the given people in this tree, in one query."""
    rows = read_query(
        "MATCH (p:Person {tree_id: $tree_id}) WHERE p.id IN $ids "
        "RETURN p.id AS id, p.name AS name",
        {"tree_id": tree_id, "ids": list(person_ids)},
    )
    return {row["id"]: row["name"] for row in rows}


@router.get("/trees/{tree_id}/relationship-path")
def get_relationship_path(tree_id: str, person_a: str, person_b: str):
    """How person B is related to person A (Task 3.4). One result per
    common ancestor and pair of distances (find_common_ancestors), closest
    first, each with B's label (gendered from B's stored gender), how many
    routes connect them through that ancestor, and the [parent_id, child_id]
    edges to highlight in the graph.

    Returns an object rather than a bare list so fields can be added later
    without breaking callers: {person_a, person_b, paths}. `paths` is empty
    when the two have no common ancestor within MAX_GENERATIONS. Four queries
    in all: the pair check, two APOC climbs and the ancestor names; the rest
    runs in memory."""
    if person_a == person_b:
        raise HTTPException(status_code=400, detail="Choose two different people")
    people = _get_pair(tree_id, person_a, person_b)

    ancestors_a = get_ancestors(person_a, tree_id)
    ancestors_b = get_ancestors(person_b, tree_id)
    common = find_common_ancestors(ancestors_a, ancestors_b)
    names = _names(tree_id, {c["ancestor_id"] for c in common}) if common else {}

    paths = []
    for c in common:
        ancestor_id = c["ancestor_id"]
        edges_a, routes_a = trace_route(ancestors_a, ancestor_id, c["depth_a"], c["via_a"])
        edges_b, routes_b = trace_route(ancestors_b, ancestor_id, c["depth_b"], c["via_b"])
        label = classify_relationship(c["depth_a"], c["depth_b"])
        paths.append({
            "ancestor_id": ancestor_id,
            "ancestor_name": names.get(ancestor_id),
            "label": specific_label(label, people[person_b]),
            "route_count": routes_a * routes_b,
            "edges": sorted([parent, child] for parent, child in edges_a | edges_b),
        })

    return {
        "person_a": {"id": person_a, "name": people[person_a]["name"]},
        "person_b": {"id": person_b, "name": people[person_b]["name"]},
        "paths": paths,
    }


@router.get("/trees/{tree_id}/graph")
def get_graph(tree_id: str):
    """Fetch all people and PARENT_OF/MARRIED_TO edges in a tree, shaped
    for the graph renderer (Task 2.7). Each edge carries `divorced` (always
    false for PARENT_OF), `marriage_year` and `divorce_year`.

    Built for large trees (10,000+ people): nodes and edges come back as two
    lists in a single row (far less per-row overhead than 24,000 rows), and
    the response is built with JSONResponse, which skips FastAPI's slow
    per-item jsonable_encoder (~0.6 s per 10,000 people)."""
    rows = read_query(
        "CALL () { "
        "  MATCH (p:Person {tree_id: $tree_id}) "
        "  RETURN collect({id: p.id, name: p.name}) AS nodes "
        "} "
        "CALL () { "
        "  MATCH (a:Person {tree_id: $tree_id})-[r]->(b:Person {tree_id: $tree_id}) "
        "  RETURN collect({source: a.id, target: b.id, type: type(r), "
        "    divorced: coalesce(r.divorced, false), marriage_year: r.marriage_year, "
        "    divorce_year: r.divorce_year}) AS edges "
        "} "
        "RETURN nodes, edges",
        {"tree_id": tree_id},
    )
    return JSONResponse({"nodes": rows[0]["nodes"], "edges": rows[0]["edges"]})
