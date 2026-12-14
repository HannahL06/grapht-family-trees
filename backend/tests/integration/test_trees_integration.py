"""Trees: CRUD, member counts, deleting with everything in it, and who may
see or change a tree (Tasks 1.6/1.11).

Each test creates and cleans up its own users, trees and people, against
the test database (see conftest.py); nothing here touches real data.
"""

from app.core.db import run_query
from tests.integration.helpers import add_person, marry


def test_tree_crud_lifecycle(authed_client):
    r = authed_client.post("/api/trees", json={"name": "Test Tree"})
    assert r.status_code == 200
    tree = r.json()
    assert tree["name"] == "Test Tree"
    assert tree["owner_id"] == authed_client.get("/api/me").json()["id"]
    tree_id = tree["id"]

    r = authed_client.get("/api/trees")
    assert r.status_code == 200
    assert any(t["id"] == tree_id for t in r.json())

    r = authed_client.get(f"/api/trees/{tree_id}")
    assert r.status_code == 200
    assert r.json()["id"] == tree_id

    r = authed_client.patch(f"/api/trees/{tree_id}", json={"name": "Renamed Tree"})
    assert r.status_code == 200
    assert r.json()["name"] == "Renamed Tree"

    r = authed_client.delete(f"/api/trees/{tree_id}")
    assert r.status_code == 204

    r = authed_client.get(f"/api/trees/{tree_id}")
    assert r.status_code == 404


def test_get_missing_tree_returns_404(authed_client):
    r = authed_client.get("/api/trees/does-not-exist")
    assert r.status_code == 404


def test_patch_missing_tree_returns_404(authed_client):
    r = authed_client.patch("/api/trees/does-not-exist", json={"name": "x"})
    assert r.status_code == 404


def test_delete_missing_tree_returns_404(authed_client):
    r = authed_client.delete("/api/trees/does-not-exist")
    assert r.status_code == 404


def test_tree_member_count(authed_client):
    tree = authed_client.post("/api/trees", json={"name": "Counted"}).json()
    tid = tree["id"]
    try:
        assert tree["member_count"] == 0
        add_person(authed_client, tid, "One")
        add_person(authed_client, tid, "Two")

        assert authed_client.get(f"/api/trees/{tid}").json()["member_count"] == 2
        listed = next(t for t in authed_client.get("/api/trees").json() if t["id"] == tid)
        assert listed["member_count"] == 2
    finally:
        authed_client.delete(f"/api/trees/{tid}")


def test_create_tree_saves_logged_in_user_as_owner(authed_client):
    me = authed_client.get("/api/me").json()
    tree = authed_client.post("/api/trees", json={"name": "Mine"}).json()
    try:
        assert tree["owner_id"] == me["id"]
    finally:
        authed_client.delete(f"/api/trees/{tree['id']}")


def test_list_trees_returns_only_own_trees(owner_client, other_client):
    user_a, user_b = owner_client, other_client
    tree_a = user_a.post("/api/trees", json={"name": "A's tree"}).json()["id"]
    try:
        assert any(t["id"] == tree_a for t in user_a.get("/api/trees").json())
        assert not any(t["id"] == tree_a for t in user_b.get("/api/trees").json())
    finally:
        user_a.delete(f"/api/trees/{tree_a}")


def test_other_users_tree_returns_403(owner_client, other_client):
    user_a, user_b = owner_client, other_client
    tree_a = user_a.post("/api/trees", json={"name": "A's tree"}).json()["id"]
    try:
        assert user_b.get(f"/api/trees/{tree_a}").status_code == 403
        assert user_b.patch(f"/api/trees/{tree_a}", json={"name": "Hijacked"}).status_code == 403
        assert user_b.delete(f"/api/trees/{tree_a}").status_code == 403

        # untouched by B's attempts
        still_there = user_a.get(f"/api/trees/{tree_a}")
        assert still_there.status_code == 200
        assert still_there.json()["name"] == "A's tree"
    finally:
        user_a.delete(f"/api/trees/{tree_a}")


def test_other_users_tree_contents_return_403(owner_client, other_client):
    """People, relationships and graph under someone else's tree are blocked
    too — not just the tree record itself."""
    user_a, user_b = owner_client, other_client
    tree_a = user_a.post("/api/trees", json={"name": "A's tree"}).json()["id"]
    person_id = user_a.post(f"/api/trees/{tree_a}/people", json={"name": "Private"}).json()["id"]
    try:
        assert user_b.get(f"/api/trees/{tree_a}/people").status_code == 403
        assert user_b.get(f"/api/trees/{tree_a}/people/{person_id}").status_code == 403
        assert user_b.post(f"/api/trees/{tree_a}/people", json={"name": "Intruder"}).status_code == 403
        assert user_b.get(f"/api/trees/{tree_a}/graph").status_code == 403
        assert user_b.post(
            f"/api/trees/{tree_a}/relationships",
            json={"person_a_id": person_id, "person_b_id": person_id, "type": "PARENT_OF"},
        ).status_code == 403
    finally:
        user_a.delete(f"/api/trees/{tree_a}")


def test_other_users_people_and_relationships_cannot_be_changed(owner_client, other_client):
    """Editing, deleting and reading relatives of someone else's people, and
    editing or deleting their relationships, are blocked, and A's data is
    left exactly as it was."""
    user_a, user_b = owner_client, other_client
    tree_a = user_a.post("/api/trees", json={"name": "A's tree"}).json()["id"]
    people = f"/api/trees/{tree_a}/people"
    anna = user_a.post(people, json={"name": "Anna"}).json()["id"]
    ben = user_a.post(people, json={"name": "Ben"}).json()["id"]
    rel_id = user_a.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": anna, "person_b_id": ben, "type": "MARRIED_TO", "marriage_year": 1990},
    ).json()["relationship_id"]
    relationship = f"/api/trees/{tree_a}/relationships/{rel_id}"
    try:
        assert user_b.patch(f"{people}/{anna}", json={"name": "Hijacked"}).status_code == 403
        assert user_b.delete(f"{people}/{anna}").status_code == 403
        assert user_b.get(f"{people}/{anna}/relatives").status_code == 403
        assert user_b.patch(relationship, json={"marriage_year": 2000}).status_code == 403
        assert user_b.delete(relationship).status_code == 403

        # untouched by B's attempts
        assert user_a.get(f"{people}/{anna}").json()["name"] == "Anna"
        spouses = user_a.get(f"{people}/{anna}/relatives").json()["spouses"]
        assert [(s["id"], s["marriage_year"]) for s in spouses] == [(ben, 1990)]
    finally:
        user_a.delete(f"/api/trees/{tree_a}")


def test_missing_tree_returns_404_for_logged_in_user(authed_client):
    assert authed_client.get("/api/trees/does-not-exist").status_code == 404
    assert authed_client.get("/api/trees/does-not-exist/people").status_code == 404


def test_delete_tree_removes_its_people_and_relationships(authed_client):
    tree_id = authed_client.post("/api/trees", json={"name": "Doomed"}).json()["id"]
    a = add_person(authed_client, tree_id, "A")
    b = add_person(authed_client, tree_id, "B")
    marry(authed_client, tree_id, a, b)

    assert authed_client.delete(f"/api/trees/{tree_id}").status_code == 204

    [row] = run_query(
        "OPTIONAL MATCH (p:Person {tree_id: $t}) WITH count(p) AS people "
        "OPTIONAL MATCH (t:Tree {id: $t}) RETURN people, count(t) AS trees",
        {"t": tree_id},
    )
    assert row == {"people": 0, "trees": 0}


def test_tree_dates(authed_client):
    tree = authed_client.post("/api/trees", json={"name": "Dated"}).json()
    tid = tree["id"]
    assert tree["created_at"] and tree["updated_at"] == tree["created_at"]

    def updated_at():
        current = authed_client.get(f"/api/trees/{tid}").json()
        assert current["created_at"] == tree["created_at"]
        return current["updated_at"]

    seen = [tree["updated_at"]]

    def changed():
        seen.append(updated_at())
        assert seen[-1] > seen[-2]

    try:
        authed_client.patch(f"/api/trees/{tid}", json={"name": "Renamed"})
        changed()
        a = add_person(authed_client, tid, "A")
        changed()
        b = add_person(authed_client, tid, "B")
        changed()
        authed_client.patch(f"/api/trees/{tid}/people/{a}", json={"name": "A2"})
        changed()
        rel = marry(authed_client, tid, a, b)
        changed()
        rel_id = authed_client.get(f"/api/trees/{tid}/people/{a}/relatives").json()[
            "spouses"
        ][0]["relationship_id"]
        authed_client.patch(f"/api/trees/{tid}/relationships/{rel_id}", json={"marriage_year": 1990})
        changed()
        authed_client.delete(f"/api/trees/{tid}/relationships/{rel_id}")
        changed()
        authed_client.delete(f"/api/trees/{tid}/people/{b}")
        changed()
        # reading changes nothing, and the list carries the same dates
        assert updated_at() == seen[-1]
        [listed] = [t for t in authed_client.get("/api/trees").json() if t["id"] == tid]
        assert listed["updated_at"] == seen[-1]
    finally:
        authed_client.delete(f"/api/trees/{tid}")


def test_tree_without_dates_still_loads(authed_client):
    tid = authed_client.post("/api/trees", json={"name": "Old"}).json()["id"]
    try:
        run_query("MATCH (t:Tree {id: $id}) REMOVE t.created_at, t.updated_at", {"id": tid})
        tree = authed_client.get(f"/api/trees/{tid}").json()
        assert tree["created_at"] is None and tree["updated_at"] is None
    finally:
        authed_client.delete(f"/api/trees/{tid}")


def test_graph_nodes_include_birth_year(authed_client, tree_ids):
    tid, _ = tree_ids
    dated = authed_client.post(
        f"/api/trees/{tid}/people", json={"name": "Dated", "birth_year": 1950}
    ).json()["id"]
    undated = add_person(authed_client, tid, "Undated")
    nodes = authed_client.get(f"/api/trees/{tid}/graph").json()["nodes"]
    assert {n["id"]: n["birth_year"] for n in nodes} == {dated: 1950, undated: None}
