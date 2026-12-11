"""Small helpers shared by the integration test files."""

from app.core.db import run_query


def add_person(authed_client, tree_id, name):
    return authed_client.post(f"/api/trees/{tree_id}/people", json={"name": name}).json()["id"]


def marry(authed_client, tree_id, a, b, **extra):
    return authed_client.post(
        f"/api/trees/{tree_id}/relationships",
        json={"person_a_id": a, "person_b_id": b, "type": "MARRIED_TO", **extra},
    )


def patch_relationship(authed_client, tree_id, rel_id, **fields):
    return authed_client.patch(f"/api/trees/{tree_id}/relationships/{rel_id}", json=fields)


def add_parent(authed_client, tree_id, parent, child):
    return authed_client.post(
        f"/api/trees/{tree_id}/relationships",
        json={"person_a_id": parent, "person_b_id": child, "type": "PARENT_OF"},
    )


def count_parent_edges(tree_id):
    [row] = run_query(
        "MATCH (:Person {tree_id: $t})-[r:PARENT_OF]->(:Person {tree_id: $t}) RETURN count(r) AS c",
        {"t": tree_id},
    )
    return row["c"]
