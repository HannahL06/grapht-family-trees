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
