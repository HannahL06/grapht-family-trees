import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.core.db import Run, read_query, run_in_transaction, run_query
from app.core.dependencies import get_current_user, require_tree_access

router = APIRouter()


class TreeCreate(BaseModel):
    name: str = Field(max_length=100)


class TreeUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=100)


class TreeResponse(BaseModel):
    id: str
    name: str
    owner_id: str
    member_count: int = 0
    # UTC. None for trees made before these were recorded.
    created_at: datetime | None = None
    updated_at: datetime | None = None


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def touch_tree(tree_id: str, run: Run = run_query) -> str:
    """Record that something in this tree changed, and return the time
    saved. Call it after every write to a tree, its people or their
    relationships; pass `run` to do it inside that write's transaction."""
    now = _now()
    run(
        "MATCH (t:Tree {id: $tree_id}) SET t.updated_at = $now",
        {"tree_id": tree_id, "now": now},
    )
    return now


def _member_count(tree_id: str) -> int:
    rows = read_query(
        "MATCH (p:Person {tree_id: $tree_id}) RETURN count(p) AS c", {"tree_id": tree_id}
    )
    return rows[0]["c"]


@router.post("/trees", response_model=TreeResponse)
def create_tree(body: TreeCreate, current_user: dict = Depends(get_current_user)):
    now = _now()
    tree = {
        "id": str(uuid.uuid4()),
        "name": body.name,
        "owner_id": current_user["id"],
        "created_at": now,
        "updated_at": now,
    }
    run_query(
        "CREATE (t:Tree {id: $id, name: $name, owner_id: $owner_id, "
        "created_at: $created_at, updated_at: $updated_at})",
        tree,
    )
    return tree


@router.get("/trees", response_model=list[TreeResponse])
def list_trees(current_user: dict = Depends(get_current_user)):
    return read_query(
        "MATCH (t:Tree {owner_id: $owner_id}) "
        "OPTIONAL MATCH (p:Person {tree_id: t.id}) "
        "RETURN t.id AS id, t.name AS name, t.owner_id AS owner_id, "
        "t.created_at AS created_at, t.updated_at AS updated_at, "
        "count(p) AS member_count",
        {"owner_id": current_user["id"]},
    )


@router.get("/trees/{tree_id}", response_model=TreeResponse)
def get_tree(tree: dict = Depends(require_tree_access)):
    return {**tree, "member_count": _member_count(tree["id"])}


@router.patch("/trees/{tree_id}", response_model=TreeResponse)
def update_tree(body: TreeUpdate, tree: dict = Depends(require_tree_access)):
    if body.name is not None:
        run_query(
            "MATCH (t:Tree {id: $id}) SET t.name = $name",
            {"id": tree["id"], "name": body.name},
        )
        tree["name"] = body.name
        tree["updated_at"] = touch_tree(tree["id"])
    return {**tree, "member_count": _member_count(tree["id"])}


@router.delete("/trees/{tree_id}", status_code=204)
def delete_tree(tree: dict = Depends(require_tree_access)):
    # People first, then the tree, in one transaction: if either step fails,
    # neither happens, so a tree is never left half-deleted (still listed,
    # but with its people gone).
    params = {"tree_id": tree["id"]}

    def delete_all(run):
        run("MATCH (p:Person {tree_id: $tree_id}) DETACH DELETE p", params)
        run("MATCH (t:Tree {id: $tree_id}) DETACH DELETE t", params)

    run_in_transaction(delete_all)


@router.get("/trees/{tree_id}/graph")
def get_graph(tree: dict = Depends(require_tree_access)):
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
        "  RETURN collect({id: p.id, name: p.name, birth_year: p.birth_year}) AS nodes "
        "} "
        "CALL () { "
        "  MATCH (a:Person {tree_id: $tree_id})-[r]->(b:Person {tree_id: $tree_id}) "
        "  RETURN collect({source: a.id, target: b.id, type: type(r), "
        "    divorced: coalesce(r.divorced, false), marriage_year: r.marriage_year, "
        "    divorce_year: r.divorce_year}) AS edges "
        "} "
        "RETURN nodes, edges",
        {"tree_id": tree["id"]},
    )
    return JSONResponse({"nodes": rows[0]["nodes"], "edges": rows[0]["edges"]})
