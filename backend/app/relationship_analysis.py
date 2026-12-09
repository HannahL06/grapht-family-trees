from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from app.core.db import run_query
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


def get_parents(person_ids: set[str], tree_id: str) -> list[tuple[str, str]]:
    """Return the parents of a whole set of people as (parent_id, child_id)
    pairs: one query for a whole generation, not one per person. A parent of
    two people in the set appears once for each of them."""
    rows = run_query(
        "MATCH (parent:Person)-[:PARENT_OF]->(child:Person) "
        "WHERE child.id IN $ids AND child.tree_id = $tree_id "
        "  AND parent.tree_id = $tree_id "
        "RETURN parent.id AS parent_id, child.id AS child_id",
        # The driver can't send a Python set, so pass a list.
        {"ids": list(person_ids), "tree_id": tree_id},
    )
    return [(row["parent_id"], row["child_id"]) for row in rows]


def get_ancestors(person_id: str, tree_id: str) -> Ancestors:
    """Find every ancestor of a person, including the person themself at
    distance 0, climbing PARENT_OF edges one generation at a time.

    Deliberately not a single `<-[:PARENT_OF*0..22]-` pattern: that follows
    every route separately, and with cousin marriages the number of routes
    grows exponentially. Here each generation is a set, so a person reached
    through several children is climbed from only once, and the work grows
    with the number of distinct ancestors (see design.md and Task 3.1)."""
    ancestors: Ancestors = {person_id: {0: set()}}
    generation = {person_id}

    for distance in range(1, MAX_GENERATIONS + 1):
        pairs = get_parents(generation, tree_id)
        if not pairs:
            break
        for parent_id, child_id in pairs:
            ancestors.setdefault(parent_id, {}).setdefault(distance, set()).add(child_id)
        generation = {parent_id for parent_id, _ in pairs}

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
      - Direct line: if one person is the other's ancestor, that is the only
        result (Eli vs his mother Cora is "parent", not also an aunt/uncle
        path through Cora's parents).
      - A common ancestor counts at a pair of distances only if the two
        routes split there (see _split_children), so siblings aren't also
        reported as cousins through their grandparents."""
    person_a = _start_person(ancestors_a)
    person_b = _start_person(ancestors_b)
    if person_a == person_b:
        return []

    # Direct line: one person appears in the other's ancestors.
    if person_b in ancestors_a:
        return [
            {"ancestor_id": person_b, "depth_a": d, "depth_b": 0,
             "via_a": set(ancestors_a[person_b][d]), "via_b": set()}
            for d in sorted(ancestors_a[person_b])
        ]
    if person_a in ancestors_b:
        return [
            {"ancestor_id": person_a, "depth_a": 0, "depth_b": d,
             "via_a": set(), "via_b": set(ancestors_b[person_a][d])}
            for d in sorted(ancestors_b[person_a])
        ]

    results = []
    for ancestor_id in ancestors_a.keys() & ancestors_b.keys():
        for depth_a, children_a in ancestors_a[ancestor_id].items():
            for depth_b, children_b in ancestors_b[ancestor_id].items():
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


@router.get("/trees/{tree_id}/graph")
def get_graph(tree_id: str):
    """Fetch all people and PARENT_OF/MARRIED_TO edges in a tree, shaped
    for the graph renderer (Task 2.7). Each edge carries `divorced` (always
    false for PARENT_OF), `marriage_year` and `divorce_year`.

    Built for large trees (10,000+ people): nodes and edges come back as two
    lists in a single row (far less per-row overhead than 24,000 rows), and
    the response is built with JSONResponse, which skips FastAPI's slow
    per-item jsonable_encoder (~0.6 s per 10,000 people)."""
    rows = run_query(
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
