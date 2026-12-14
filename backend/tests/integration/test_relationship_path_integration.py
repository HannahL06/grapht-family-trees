"""Relationship-path endpoint tests (Task 3.4), written test-first.

Integration tests: they call the real API and database. The family is built
through the API in its own tree once for the whole file, then deleted. Unit tests for the functions behind the endpoint
(Tasks 3.1-3.3) are in tests/unit/test_relationship_analysis.py.

Labels describe what person B is to person A: Uma vs. Eli gives "parent".
The response is an object, {person_a, person_b, paths},
so fields can be added later without breaking callers.
"""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.core.db import run_query
from app.main import app

FAMILY_FOR_API = {
    "Eli": ["Cora", "Hank"], "Mia": ["Cora", "Hank"],
    "Ivy": ["Dan", "Gail"],
    "Cora": ["Ada", "Bram"], "Dan": ["Ada", "Bram"],
    "Uma": ["Eli", "Ivy"],
}


@pytest.fixture(scope="module")
def family():
    """Register a user, build FAMILY_FOR_API in a new tree through the API
    once for all endpoint tests, and clean up afterwards. Yields
    (client, tree_id, ids_by_name)."""
    password = "correct-horse-battery-staple"
    email = f"relpath-{uuid.uuid4()}@example.com"
    with TestClient(app) as client:
        client.post("/api/auth/register", json={"name": "Rel Path", "email": email, "password": password})
        token = client.post("/api/auth/login", json={"email": email, "password": password}).json()["access_token"]
        client.headers.update({"Authorization": f"Bearer {token}"})

        tree_id = client.post("/api/trees", json={"name": "Relationship paths"}).json()["id"]
        names = set(FAMILY_FOR_API) | {p for parents in FAMILY_FOR_API.values() for p in parents} | {"Jon"}
        ids = {
            name: client.post(f"/api/trees/{tree_id}/people", json={"name": name}).json()["id"]
            for name in sorted(names)
        }
        for child, parents in FAMILY_FOR_API.items():
            for parent in parents:
                client.post(
                    f"/api/trees/{tree_id}/relationships",
                    json={"person_a_id": ids[parent], "person_b_id": ids[child], "type": "PARENT_OF"},
                )
        # Ada and Bram are married, so paths through both merge into one.
        # Cora and Hank are deliberately not married: they stay separate.
        client.post(
            f"/api/trees/{tree_id}/relationships",
            json={"person_a_id": ids["Ada"], "person_b_id": ids["Bram"], "type": "MARRIED_TO"},
        )

        yield client, tree_id, ids

        client.delete(f"/api/trees/{tree_id}")
    run_query("MATCH (p:Person {tree_id: $t}) DETACH DELETE p", {"t": tree_id})
    run_query("MATCH (u:User {email: $email}) DETACH DELETE u", {"email": email})


def relationship_path(family, a, b):
    client, tree_id, ids = family
    return client.get(
        f"/api/trees/{tree_id}/relationship-path",
        params={"person_a": ids[a], "person_b": ids[b]},
    )


def named(family, body):
    """Swap ids for names in the response's paths so expectations read like
    the family above. A couple's two ancestors read as "Ada & Bram"."""
    _, _, ids = family
    name = {v: k for k, v in ids.items()}
    return {
        (" & ".join(sorted(a["name"] for a in r["ancestors"])), r["label"], r["route_count"],
         frozenset((name[p], name[c]) for p, c in r["edges"]))
        for r in body["paths"]
    }


def test_endpoint_cousin_marriage_pair(family):
    resp = relationship_path(family, "Eli", "Ivy")
    assert resp.status_code == 200
    assert named(family, resp.json()) == {
        ("Ada & Bram", "1st cousin", 1, frozenset({
            ("Ada", "Cora"), ("Cora", "Eli"), ("Ada", "Dan"), ("Dan", "Ivy"),
            ("Bram", "Cora"), ("Bram", "Dan"),
        })),
    }


def test_endpoint_direct_line(family):
    resp = relationship_path(family, "Eli", "Cora")
    assert resp.status_code == 200
    assert named(family, resp.json()) == {
        ("Cora", "parent", 1, frozenset({("Cora", "Eli")})),
    }


def test_endpoint_direct_line_plus_other_paths(family):
    """Cora is Uma's grandmother through Eli and her great-aunt through Ivy.
    The direct line doesn't hide the great-aunt paths."""
    resp = relationship_path(family, "Uma", "Cora")
    assert resp.status_code == 200
    assert named(family, resp.json()) == {
        ("Cora", "grandparent", 1, frozenset({("Cora", "Eli"), ("Eli", "Uma")})),
        ("Ada & Bram", "great-aunt/uncle", 1, frozenset({
            ("Ada", "Dan"), ("Dan", "Ivy"), ("Ivy", "Uma"), ("Ada", "Cora"),
            ("Bram", "Dan"), ("Bram", "Cora"),
        })),
    }
    # Closest first: the direct line, then the great-aunt paths.
    assert resp.json()["paths"][0]["label"] == "grandparent"


def test_endpoint_related_two_ways_highlights_only_independent_routes(family):
    resp = relationship_path(family, "Uma", "Mia")
    assert resp.status_code == 200
    results = named(family, resp.json())
    assert {(n, label) for n, label, _, _ in results} == {
        ("Cora", "aunt/uncle"), ("Hank", "aunt/uncle"),
        ("Ada & Bram", "1st cousin once removed"),
    }
    couple = next(r for r in results if r[0] == "Ada & Bram")
    # Via Ivy's side only: the route through Eli and Cora is the aunt path.
    # One connection through the couple, so the count is 1, not 2.
    assert couple[2] == 1
    assert couple[3] == frozenset({
        ("Ada", "Dan"), ("Dan", "Ivy"), ("Ivy", "Uma"), ("Ada", "Cora"), ("Cora", "Mia"),
        ("Bram", "Dan"), ("Bram", "Cora"),
    })


def test_endpoint_describes_both_people(family):
    _, _, ids = family
    body = relationship_path(family, "Eli", "Ivy").json()
    assert body["person_a"] == {"id": ids["Eli"], "name": "Eli"}
    assert body["person_b"] == {"id": ids["Ivy"], "name": "Ivy"}


def test_endpoint_reports_generations_to_each_person(family):
    body = relationship_path(family, "Uma", "Mia").json()
    depths = {(" & ".join(sorted(a["name"] for a in p["ancestors"])), p["depth_a"], p["depth_b"]) for p in body["paths"]}
    # Cora and Hank: Uma's grandparent, Mia's parent. Ada and Bram: three and two up.
    assert depths == {("Cora", 2, 1), ("Hank", 2, 1), ("Ada & Bram", 3, 2)}
    # direct line: Cora is Eli's parent, so she is one up from Eli and is B herself
    [direct] = relationship_path(family, "Eli", "Cora").json()["paths"]
    assert (direct["depth_a"], direct["depth_b"]) == (1, 0)


def test_endpoint_unrelated_returns_no_paths(family):
    resp = relationship_path(family, "Uma", "Jon")
    assert resp.status_code == 200
    assert resp.json()["paths"] == []


def test_endpoint_married_pair_without_shared_ancestors(family):
    client, tree_id, ids = family
    [path] = relationship_path(family, "Ada", "Bram").json()["paths"]
    assert path == {
        "label": "spouse", "depth_a": 0, "depth_b": 0, "route_count": 1,
        "edges": [], "ancestors": [], "marriage": [ids["Ada"], ids["Bram"]],
    }


def test_endpoint_marriage_comes_before_shared_ancestors(family):
    """Cora and Dan are siblings; marrying them (and divorcing) for this test
    puts 'former spouse' ahead of the sibling path."""
    client, tree_id, ids = family
    relationships = f"/api/trees/{tree_id}/relationships"
    made = client.post(
        relationships,
        json={"person_a_id": ids["Dan"], "person_b_id": ids["Cora"], "type": "MARRIED_TO", "divorced": True},
    )
    assert made.is_success, made.text
    try:
        labels = [p["label"] for p in relationship_path(family, "Cora", "Dan").json()["paths"]]
        assert labels == ["former spouse", "sibling"]
    finally:
        client.delete(f"{relationships}/{made.json()['relationship_id']}")


def test_endpoint_label_uses_person_b_gender(family):
    """Eli vs his mother Cora has exactly one path, so this checks only the
    label: neutral without a gender, gendered from Cora's once it is set."""
    client, tree_id, ids = family
    person = f"/api/trees/{tree_id}/people/{ids['Cora']}"

    def label():
        [path] = relationship_path(family, "Eli", "Cora").json()["paths"]
        return path["label"]

    assert label() == "parent"
    client.patch(person, json={"gender": "female"})
    try:
        assert label() == "mother"
    finally:
        client.patch(person, json={"gender": None})


def test_endpoint_parent_in_a_cousin_marriage_is_also_a_cousin(family):
    """Eli is Uma's father, and also her 1st cousin once removed through the
    married couple Ada and Bram (her mother Ivy is his cousin). Closest path first."""
    labels = [p["label"] for p in relationship_path(family, "Uma", "Eli").json()["paths"]]
    assert labels == ["parent", "1st cousin once removed"]  # Ada and Bram merged


def test_endpoint_same_person_rejected(family):
    assert relationship_path(family, "Uma", "Uma").status_code == 400


def test_endpoint_missing_person_returns_404(family):
    client, tree_id, ids = family
    resp = client.get(
        f"/api/trees/{tree_id}/relationship-path",
        params={"person_a": ids["Uma"], "person_b": str(uuid.uuid4())},
    )
    assert resp.status_code == 404


def test_endpoint_requires_both_people(family):
    client, tree_id, ids = family
    resp = client.get(f"/api/trees/{tree_id}/relationship-path", params={"person_a": ids["Uma"]})
    assert resp.status_code == 422


def test_endpoint_requires_login(family):
    _, tree_id, ids = family
    with TestClient(app) as anonymous:
        resp = anonymous.get(
            f"/api/trees/{tree_id}/relationship-path",
            params={"person_a": ids["Uma"], "person_b": ids["Eli"]},
        )
    assert resp.status_code == 401


def test_endpoint_blocks_other_users(family, other_client):
    _, tree_id, ids = family
    resp = other_client.get(
        f"/api/trees/{tree_id}/relationship-path",
        params={"person_a": ids["Uma"], "person_b": ids["Eli"]},
    )
    assert resp.status_code == 403
