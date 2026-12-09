"""API tests that need no database: requests rejected before any query runs.

Covers login checks (missing, broken or wrong-type tokens) and request
validation (bad fields, a person related to themself). Moved here from the
integration suite: nothing in them depends on Cypher, so a real database
added time without testing anything more.

Every test runs with the database switched off (see `no_database`): if a
request reaches a query, the test fails instead of silently calling Neo4j.
"""

import pytest
from fastapi.testclient import TestClient

from app.core import db
from app.core.dependencies import require_tree_access
from app.core.security import create_access_token, create_refresh_token
from app.main import app

TREE = "test-tree"
RELATIONSHIPS = f"/api/trees/{TREE}/relationships"


@pytest.fixture(autouse=True)
def no_database(monkeypatch):
    def refuse():
        raise AssertionError("This unit test reached the database.")

    monkeypatch.setattr(db, "get_driver", refuse)


@pytest.fixture
def client():
    # No `with`: FastAPI's startup (index setup, which queries Neo4j) never runs.
    return TestClient(app)


@pytest.fixture
def tree_client(client):
    """A client whose tree-access check is replaced, as if the caller owns
    TREE. Only for testing what happens after that check, such as body
    validation; login itself is tested with `client`."""
    app.dependency_overrides[require_tree_access] = lambda: {
        "id": TREE, "name": "Test", "owner_id": "test-user",
    }
    yield client
    app.dependency_overrides.clear()


# --- Login and tokens (Tasks 1.10/1.11) -----------------------------------

def test_me_without_token_rejected(client):
    assert client.get("/api/me").status_code == 401


def test_me_with_garbage_token_rejected(client):
    r = client.get("/api/me", headers={"Authorization": "Bearer garbage.not.valid"})
    assert r.status_code == 401


def test_me_with_refresh_token_rejected(client):
    """A refresh token must not work as an access token, even though both
    are valid, correctly signed JWTs: only the `type` claim tells them apart."""
    token = create_refresh_token("any-user-id")
    r = client.get("/api/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401


def test_refresh_with_access_token_rejected(client):
    token = create_access_token("any-user-id")
    r = client.post("/api/auth/refresh", json={"refresh_token": token})
    assert r.status_code == 401


def test_logout_returns_200(client):
    assert client.post("/api/auth/logout").status_code == 200


def test_tree_routes_require_login(client):
    """No token -> 401 on every tree-scoped route, whether or not the tree exists."""
    assert client.get("/api/trees").status_code == 401
    assert client.post("/api/trees", json={"name": "x"}).status_code == 401
    assert client.get("/api/trees/anything").status_code == 401
    assert client.get("/api/trees/anything/people").status_code == 401
    assert client.post("/api/trees/anything/people", json={"name": "x"}).status_code == 401
    assert client.get("/api/trees/anything/graph").status_code == 401
    assert client.post(
        "/api/trees/anything/relationships",
        json={"person_a_id": "a", "person_b_id": "b", "type": "PARENT_OF"},
    ).status_code == 401


# --- People validation (gender) -------------------------------------------

def test_invalid_gender_rejected(tree_client):
    r = tree_client.post(f"/api/trees/{TREE}/people", json={"name": "X", "gender": "robot"})
    assert r.status_code == 422
    r = tree_client.patch(f"/api/trees/{TREE}/people/any-person", json={"gender": "Male"})
    assert r.status_code == 422  # exact lowercase values only


# --- People validation (name) ---------------------------------------------
# A person always has a name: a null or blank one would be saved and then
# break the response model (a 500) and the graph, so it is a 422 up front.

@pytest.mark.parametrize("name", [None, "", "   "])
def test_bad_name_rejected_on_create(tree_client, name):
    r = tree_client.post(f"/api/trees/{TREE}/people", json={"name": name})
    assert r.status_code == 422


def test_missing_name_rejected_on_create(tree_client):
    assert tree_client.post(f"/api/trees/{TREE}/people", json={}).status_code == 422


@pytest.mark.parametrize("name", [None, "", "   "])
def test_bad_name_rejected_on_edit(tree_client, name):
    r = tree_client.patch(f"/api/trees/{TREE}/people/any-person", json={"name": name})
    assert r.status_code == 422


# --- Relationship validation on create (Tasks 1.8, 2.y, 2.z) ---------------
# Editing an existing relationship reads its type from the database first,
# so the matching edit checks stay in tests/integration.

def _create(tree_client, **body):
    return tree_client.post(RELATIONSHIPS, json={"person_a_id": "a", "person_b_id": "b", **body})


def test_invalid_relationship_type_rejected(tree_client):
    assert _create(tree_client, type="NONSENSE").status_code == 422


def test_self_relationship_rejected(tree_client):
    r = tree_client.post(
        RELATIONSHIPS, json={"person_a_id": "solo", "person_b_id": "solo", "type": "PARENT_OF"}
    )
    assert r.status_code == 400


def test_marriage_year_rejected_on_parent_of_create(tree_client):
    assert _create(tree_client, type="PARENT_OF", marriage_year=1990).status_code == 400


@pytest.mark.parametrize("extra", [{"divorced": True}, {"divorce_year": 1990}])
def test_divorced_rejected_on_parent_of_create(tree_client, extra):
    assert _create(tree_client, type="PARENT_OF", **extra).status_code == 400


def test_divorce_year_with_divorced_false_rejected_on_create(tree_client):
    r = _create(tree_client, type="MARRIED_TO", divorced=False, divorce_year=1990)
    assert r.status_code == 400
