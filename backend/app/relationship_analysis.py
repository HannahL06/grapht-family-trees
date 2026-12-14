from fastapi import APIRouter, Depends, HTTPException

from app.core.db import Run, read_query
from app.core.dependencies import require_tree_access
from app.kinship import (
    Ancestors,
    classify_relationship,
    find_common_ancestors,
    marriage_label,
    merge_couples,
    specific_label,
    trace_route,
)
from app.people import fetch_people

# Every route here is under /trees/{tree_id}/..., so the access check is
# attached to the whole router: no route in this file can forget it.
router = APIRouter(dependencies=[Depends(require_tree_access)])

# How far up get_ancestors climbs. An invisible safety rail, not a setting
# (see design.md, Depth bound).
MAX_GENERATIONS = 22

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


def _names(tree_id: str, person_ids: set[str]) -> dict[str, str]:
    """{id: name} for the given people in this tree, in one query."""
    rows = read_query(
        "MATCH (p:Person {tree_id: $tree_id}) WHERE p.id IN $ids "
        "RETURN p.id AS id, p.name AS name",
        {"tree_id": tree_id, "ids": list(person_ids)},
    )
    return {row["id"]: row["name"] for row in rows}


def _married_pairs(tree_id: str, person_ids: set[str]) -> set[frozenset[str]]:
    """Which of these people are married to each other (any marriage,
    divorced or not), as frozenset({id, id}) pairs, in one query."""
    rows = read_query(
        "MATCH (a:Person {tree_id: $tree_id})-[:MARRIED_TO]-(b:Person {tree_id: $tree_id}) "
        "WHERE a.id IN $ids AND b.id IN $ids AND a.id < b.id "
        "RETURN a.id AS a, b.id AS b",
        {"tree_id": tree_id, "ids": list(person_ids)},
    )
    return {frozenset((row["a"], row["b"])) for row in rows}


def _marriage(tree_id: str, person_a: str, person_b: str) -> dict | None:
    """The marriage between these two, as {divorced}, or None."""
    rows = read_query(
        "MATCH (:Person {tree_id: $tree_id, id: $a})-[r:MARRIED_TO]-(:Person {tree_id: $tree_id, id: $b}) "
        "RETURN coalesce(r.divorced, false) AS divorced LIMIT 1",
        {"tree_id": tree_id, "a": person_a, "b": person_b},
    )
    return rows[0] if rows else None


@router.get("/trees/{tree_id}/relationship-path")
def get_relationship_path(tree_id: str, person_a: str, person_b: str):
    """How person B is related to person A (Task 3.4). One result per
    common ancestor and pair of distances (find_common_ancestors), closest
    first (two married ancestors at the same distances are merged into one
    path through the couple, see merge_couples), each with B's label (gendered from B's stored gender), how many
    generations the ancestor is above A and above B (depth_a, depth_b; 0 when
    the ancestor is that person), how many routes connect them through that
    ancestor, and the [parent_id, child_id] edges to highlight in the graph.

    When A and B are married to each other (or were), that comes first, as a
    path with no ancestors or edges, `marriage: [person_a, person_b]` and both
    depths 0. Other marriages are never part of a path.

    Returns an object rather than a bare list so fields can be added later
    without breaking callers: {person_a, person_b, paths}. `paths` is empty
    when the two have no common ancestor within MAX_GENERATIONS and never married.
    Six queries
    in all: the pair check, two APOC climbs, the ancestor names, the
    marriages between ancestors and the one between the pair; the rest runs in memory. Each path has
    `ancestors`: [{id, name}], one entry, or two for a couple."""
    if person_a == person_b:
        raise HTTPException(status_code=400, detail="Choose two different people")
    people = fetch_people(tree_id, [person_a, person_b])  # 404 unless both are in this tree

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
            "label": specific_label(label, people[person_b]),
            "depth_a": c["depth_a"],
            "depth_b": c["depth_b"],
            "route_count": routes_a * routes_b,
            "edges": sorted([parent, child] for parent, child in edges_a | edges_b),
        })

    if paths:
        married = _married_pairs(tree_id, {p["ancestor_id"] for p in paths})
        paths = merge_couples(paths, married)
    for path in paths:
        path["ancestors"] = [{"id": i, "name": names.get(i)} for i in path.pop("ancestor_ids")]
        del path["ancestor_id"]

    marriage = _marriage(tree_id, person_a, person_b)
    if marriage:
        paths.insert(0, {
            "label": marriage_label(people[person_b], marriage["divorced"]),
            "depth_a": 0,
            "depth_b": 0,
            "route_count": 1,
            "edges": [],
            "ancestors": [],
            "marriage": [person_a, person_b],
        })

    return {
        "person_a": {"id": person_a, "name": people[person_a]["name"]},
        "person_b": {"id": person_b, "name": people[person_b]["name"]},
        "paths": paths,
    }
