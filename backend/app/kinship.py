"""How two people are related, worked out from their ancestors: plain
functions, plain data in and out, no database and no web framework.

relationship_analysis.py fetches each person's ancestors from Neo4j
(get_ancestors) and serves the result; everything in between happens here,
so tests can call these directly with hand-built families (see
tests/unit/test_relationship_analysis.py). The rules are explained in
design.md, Relationship-Path Algorithm.
"""

# {ancestor_id: {distance: set_of_child_ids}}: every distance at which an
# ancestor was reached, and for each, the children one generation down it was
# reached from. The child ids let trace_route (Task 3.2) walk back down to
# highlight each relationship route.
Ancestors = dict[str, dict[int, set[str]]]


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


def marriage_label(person: dict, divorced: bool) -> str:
    """What this person is to someone they married: 'husband', 'wife' or
    'spouse' by their stored gender, with 'former ' if they divorced."""
    word = {"male": "husband", "female": "wife"}.get(person.get("gender"), "spouse")
    return f"former {word}" if divorced else word


def merge_couples(paths: list[dict], married: set[frozenset[str]]) -> list[dict]:
    """Merge paths through two married ancestors into one path through the
    couple: two grandparents who are married are one connection, not two.

    `paths` are dicts with ancestor_id, depth_a, depth_b, route_count and edges
    (a list of [parent, child]); `married` holds frozenset({id, id}) pairs. Two
    paths merge when they have the same depth_a and depth_b and their
    ancestors are married to each other. The merged path keeps the first
    one's position, lists both ancestors in `ancestor_ids`, takes the larger
    route_count (the routes through each spouse are the same connection, so
    adding them would overcount) and the union of the edges. Every path gets
    `ancestor_ids`, a list of one or two ids. Each path merges at most once.
    """
    merged: list[dict] = []
    used: set[int] = set()
    for i, path in enumerate(paths):
        if i in used:
            continue
        path = {**path, "ancestor_ids": [path["ancestor_id"]]}
        for j in range(i + 1, len(paths)):
            other = paths[j]
            if (
                j not in used
                and (other["depth_a"], other["depth_b"]) == (path["depth_a"], path["depth_b"])
                and frozenset((path["ancestor_id"], other["ancestor_id"])) in married
            ):
                used.add(j)
                path["ancestor_ids"].append(other["ancestor_id"])
                path["route_count"] = max(path["route_count"], other["route_count"])
                path["edges"] = sorted(map(list, {tuple(e) for e in path["edges"]} | {tuple(e) for e in other["edges"]}))
                break
        merged.append(path)
    return merged
