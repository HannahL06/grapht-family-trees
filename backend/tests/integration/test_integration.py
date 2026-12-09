"""Integration tests: these make real calls against the configured AuraDB
instance (Tasks 1.6/1.7/1.8/1.9/1.10). Each test creates and cleans up its
own tree(s)/people/users — nothing here touches the sample-fam seed data.

Uses the `client` fixture from conftest.py, which triggers FastAPI's
lifespan (ensure_schema() runs against the test database on
every test here).
"""

import uuid

import pytest

from app.core.db import run_query


# --- Health -------------------------------------------------------------

def test_readiness_check_reaches_database(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


# --- Auth (Task 1.9) ----------------------------------------------------

@pytest.fixture
def register_user(client):
    created_emails = []

    def _register(name="Test User", email=None, password="correct-horse-battery-staple"):
        if email is None:
            email = f"test-{uuid.uuid4()}@example.com"
        resp = client.post(
            "/api/auth/register", json={"name": name, "email": email, "password": password}
        )
        if resp.status_code == 201:
            created_emails.append(email.lower())
        return resp

    yield _register

    for email in created_emails:
        run_query("MATCH (u:User {email: $email}) DETACH DELETE u", {"email": email})


def test_register_new_user_returns_201(register_user):
    resp = register_user(name="Alice Example")
    assert resp.status_code == 201
    body = resp.json()
    assert body["name"] == "Alice Example"
    assert "password" not in body
    assert "password_hash" not in body


def test_register_duplicate_email_rejected(register_user):
    email = f"dup-{uuid.uuid4()}@example.com"
    first = register_user(email=email)
    assert first.status_code == 201

    # same email, different case — must still be caught as a duplicate
    second = register_user(email=email.upper(), name="Someone Else")
    assert second.status_code == 400


def test_register_normalizes_email_to_lowercase(register_user):
    email = f"case-{uuid.uuid4()}@example.com"
    resp = register_user(email=email.upper())
    assert resp.status_code == 201
    assert resp.json()["email"] == email.lower()


# --- Login / JWT (Task 1.10) --------------------------------------------

LOGIN_PASSWORD = "correct-horse-battery-staple"


@pytest.fixture
def logged_in_user(client, register_user):
    email = f"login-{uuid.uuid4()}@example.com"
    register_user(email=email, password=LOGIN_PASSWORD)
    tokens = client.post(
        "/api/auth/login", json={"email": email, "password": LOGIN_PASSWORD}
    ).json()
    return email, tokens


def test_login_returns_tokens(logged_in_user):
    _email, tokens = logged_in_user
    assert "access_token" in tokens
    assert "refresh_token" in tokens
    assert tokens["token_type"] == "bearer"


def test_login_wrong_password_rejected(client, register_user):
    email = f"wrongpw-{uuid.uuid4()}@example.com"
    register_user(email=email, password=LOGIN_PASSWORD)
    r = client.post("/api/auth/login", json={"email": email, "password": "not-the-password"})
    assert r.status_code == 401


def test_login_unknown_email_rejected(client):
    r = client.post(
        "/api/auth/login", json={"email": "nobody-at-all@example.com", "password": "x"}
    )
    assert r.status_code == 401


def test_me_with_valid_token(client, logged_in_user):
    email, tokens = logged_in_user
    r = client.get("/api/me", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert r.status_code == 200
    assert r.json()["email"] == email


def test_refresh_issues_new_access_token(client, logged_in_user):
    _email, tokens = logged_in_user
    r = client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 200
    assert "access_token" in r.json()


# --- Trees (Task 1.6) -------------------------------------------------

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


# --- People (Task 1.7) -------------------------------------------------

@pytest.fixture
def tree_ids(authed_client):
    tree_a = authed_client.post("/api/trees", json={"name": "Tree A"}).json()["id"]
    tree_b = authed_client.post("/api/trees", json={"name": "Tree B"}).json()["id"]
    yield tree_a, tree_b
    authed_client.delete(f"/api/trees/{tree_a}")
    authed_client.delete(f"/api/trees/{tree_b}")


def test_person_crud_lifecycle(authed_client, tree_ids):
    tree_a, _ = tree_ids

    r = authed_client.post(f"/api/trees/{tree_a}/people", json={"name": "Alice", "birth_year": 1990})
    assert r.status_code == 200
    person = r.json()
    assert person["name"] == "Alice"
    assert person["tree_id"] == tree_a
    person_id = person["id"]

    r = authed_client.get(f"/api/trees/{tree_a}/people")
    assert r.status_code == 200
    assert any(p["id"] == person_id for p in r.json())

    r = authed_client.get(f"/api/trees/{tree_a}/people", params={"search": "ali"})
    assert r.status_code == 200
    assert any(p["id"] == person_id for p in r.json())

    r = authed_client.get(f"/api/trees/{tree_a}/people", params={"search": "zzz-no-match"})
    assert r.status_code == 200
    assert r.json() == []

    r = authed_client.get(f"/api/trees/{tree_a}/people/{person_id}")
    assert r.status_code == 200
    assert r.json()["name"] == "Alice"

    r = authed_client.patch(f"/api/trees/{tree_a}/people/{person_id}", json={"birth_place": "Boston"})
    assert r.status_code == 200
    assert r.json()["birth_place"] == "Boston"
    assert r.json()["name"] == "Alice"  # unrelated fields untouched

    r = authed_client.delete(f"/api/trees/{tree_a}/people/{person_id}")
    assert r.status_code == 204

    r = authed_client.get(f"/api/trees/{tree_a}/people/{person_id}")
    assert r.status_code == 404


def test_cross_tree_isolation(authed_client, tree_ids):
    tree_a, tree_b = tree_ids
    person_id = authed_client.post(f"/api/trees/{tree_a}/people", json={"name": "Bob"}).json()["id"]

    # Bob belongs to tree_a — fetching/editing/deleting him through tree_b
    # must behave as if he doesn't exist there.
    r = authed_client.get(f"/api/trees/{tree_b}/people/{person_id}")
    assert r.status_code == 404

    r = authed_client.patch(f"/api/trees/{tree_b}/people/{person_id}", json={"name": "Hacked"})
    assert r.status_code == 404

    r = authed_client.delete(f"/api/trees/{tree_b}/people/{person_id}")
    assert r.status_code == 404

    # he's untouched and still fetchable through the correct tree
    r = authed_client.get(f"/api/trees/{tree_a}/people/{person_id}")
    assert r.status_code == 200
    assert r.json()["name"] == "Bob"


def test_get_missing_person_returns_404(authed_client, tree_ids):
    tree_a, _ = tree_ids
    r = authed_client.get(f"/api/trees/{tree_a}/people/does-not-exist")
    assert r.status_code == 404


# --- Relationships (Task 1.8) ------------------------------------------

def _add_person(authed_client, tree_id, name):
    return authed_client.post(f"/api/trees/{tree_id}/people", json={"name": name}).json()["id"]


def test_parent_of_create_is_idempotent(authed_client, tree_ids):
    """Creating the same PARENT_OF edge twice must not produce a duplicate
    (MERGE, not CREATE) — same relationship_id both times."""
    tree_a, _ = tree_ids
    parent_id = _add_person(authed_client, tree_a, "Parent")
    child_id = _add_person(authed_client, tree_a, "Child")

    r1 = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": parent_id, "person_b_id": child_id, "type": "PARENT_OF"},
    )
    assert r1.status_code == 200
    rel_id_1 = r1.json()["relationship_id"]

    r2 = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": parent_id, "person_b_id": child_id, "type": "PARENT_OF"},
    )
    assert r2.status_code == 200
    rel_id_2 = r2.json()["relationship_id"]

    assert rel_id_1 == rel_id_2  # no duplicate edge was created


def test_married_to_detects_existing_regardless_of_direction(authed_client, tree_ids):
    """MERGE alone only checks one direction — this proves the explicit
    both-directions check actually works, by creating a->b then b->a."""
    tree_a, _ = tree_ids
    alice_id = _add_person(authed_client, tree_a, "Alice")
    bob_id = _add_person(authed_client, tree_a, "Bob")

    r1 = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": alice_id, "person_b_id": bob_id, "type": "MARRIED_TO"},
    )
    assert r1.status_code == 200
    rel_id_1 = r1.json()["relationship_id"]

    # reversed order on purpose
    r2 = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": bob_id, "person_b_id": alice_id, "type": "MARRIED_TO"},
    )
    assert r2.status_code == 200
    rel_id_2 = r2.json()["relationship_id"]

    assert rel_id_1 == rel_id_2  # recognized as the same existing marriage


def test_married_to_allows_polygamy(authed_client, tree_ids):
    """No count limit on MARRIED_TO — one person can have multiple
    distinct partners, each a separate edge."""
    tree_a, _ = tree_ids
    person_id = _add_person(authed_client, tree_a, "Person")
    partner_1 = _add_person(authed_client, tree_a, "Partner One")
    partner_2 = _add_person(authed_client, tree_a, "Partner Two")

    r1 = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": person_id, "person_b_id": partner_1, "type": "MARRIED_TO"},
    )
    r2 = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": person_id, "person_b_id": partner_2, "type": "MARRIED_TO"},
    )
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["relationship_id"] != r2.json()["relationship_id"]


def test_relationship_rejects_person_from_other_tree(authed_client, tree_ids):
    tree_a, tree_b = tree_ids
    person_a = _add_person(authed_client, tree_a, "InTreeA")
    person_b = _add_person(authed_client, tree_b, "InTreeB")

    r = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": person_a, "person_b_id": person_b, "type": "PARENT_OF"},
    )
    assert r.status_code == 404


def test_delete_relationship(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    rel_id = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": a, "person_b_id": b, "type": "PARENT_OF"},
    ).json()["relationship_id"]

    r = authed_client.delete(f"/api/trees/{tree_a}/relationships/{rel_id}")
    assert r.status_code == 204

    # deleting again — it's gone now, so 404
    r = authed_client.delete(f"/api/trees/{tree_a}/relationships/{rel_id}")
    assert r.status_code == 404


def test_delete_relationship_cross_tree_rejected(authed_client, tree_ids):
    tree_a, tree_b = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    rel_id = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": a, "person_b_id": b, "type": "PARENT_OF"},
    ).json()["relationship_id"]

    # the relationship is in tree_a — deleting it through tree_b must fail
    r = authed_client.delete(f"/api/trees/{tree_b}/relationships/{rel_id}")
    assert r.status_code == 404

    # and it must still exist afterward, deletable through the real tree
    r = authed_client.delete(f"/api/trees/{tree_a}/relationships/{rel_id}")
    assert r.status_code == 204


# --- Marriage year, relatives, member counts (Task 2.y) -----------------

def _marry(authed_client, tree_id, a, b, **extra):
    return authed_client.post(
        f"/api/trees/{tree_id}/relationships",
        json={"person_a_id": a, "person_b_id": b, "type": "MARRIED_TO", **extra},
    )


def test_marriage_year_create_and_patch(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")

    r = _marry(authed_client, tree_a, a, b, marriage_year=1973)
    assert r.status_code == 200
    assert r.json()["marriage_year"] == 1973
    rel_id = r.json()["relationship_id"]

    r = authed_client.patch(
        f"/api/trees/{tree_a}/relationships/{rel_id}", json={"marriage_year": 1975}
    )
    assert r.status_code == 200
    assert r.json()["marriage_year"] == 1975
    assert r.json()["type"] == "MARRIED_TO"

    r = authed_client.patch(f"/api/trees/{tree_a}/relationships/{rel_id}", json={"marriage_year": None})
    assert r.json()["marriage_year"] is None


def test_marriage_year_rejected_on_parent_of_edit(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")

    # Rejecting it on create is a unit test (tests/unit/test_api_validation.py).
    rel_id = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": a, "person_b_id": b, "type": "PARENT_OF"},
    ).json()["relationship_id"]
    r = authed_client.patch(f"/api/trees/{tree_a}/relationships/{rel_id}", json={"marriage_year": 1990})
    assert r.status_code == 400


def test_patch_relationship_cross_tree_404(authed_client, tree_ids):
    tree_a, tree_b = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    rel_id = _marry(authed_client, tree_a, a, b).json()["relationship_id"]

    r = authed_client.patch(f"/api/trees/{tree_b}/relationships/{rel_id}", json={"marriage_year": 1900})
    assert r.status_code == 404


def test_relatives_with_two_marriages(authed_client, tree_ids):
    tree_a, _ = tree_ids
    me = _add_person(authed_client, tree_a, "Me")
    dad = _add_person(authed_client, tree_a, "Dad")
    kid = _add_person(authed_client, tree_a, "Kid")
    wife1 = _add_person(authed_client, tree_a, "Wife1")
    wife2 = _add_person(authed_client, tree_a, "Wife2")
    for parent, child in [(dad, me), (me, kid)]:
        authed_client.post(
            f"/api/trees/{tree_a}/relationships",
            json={"person_a_id": parent, "person_b_id": child, "type": "PARENT_OF"},
        )
    _marry(authed_client, tree_a, me, wife1, marriage_year=1970)
    _marry(authed_client, tree_a, wife2, me, marriage_year=1985)  # opposite direction

    r = authed_client.get(f"/api/trees/{tree_a}/people/{me}/relatives")
    assert r.status_code == 200
    body = r.json()
    assert [p["name"] for p in body["parents"]] == ["Dad"]
    assert [p["name"] for p in body["children"]] == ["Kid"]
    assert {s["name"]: s["marriage_year"] for s in body["spouses"]} == {
        "Wife1": 1970,
        "Wife2": 1985,
    }
    assert all(s["relationship_id"] for s in body["spouses"])

    # the people list shows both marriage years, sorted
    people = authed_client.get(f"/api/trees/{tree_a}/people").json()
    me_row = next(p for p in people if p["id"] == me)
    assert me_row["marriage_years"] == [1970, 1985]
    dad_row = next(p for p in people if p["id"] == dad)
    assert dad_row["marriage_years"] == []


def test_relatives_cross_tree_404(authed_client, tree_ids):
    tree_a, tree_b = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    r = authed_client.get(f"/api/trees/{tree_b}/people/{a}/relatives")
    assert r.status_code == 404


def test_tree_member_count(authed_client):
    tree = authed_client.post("/api/trees", json={"name": "Counted"}).json()
    tid = tree["id"]
    try:
        assert tree["member_count"] == 0
        _add_person(authed_client, tid, "One")
        _add_person(authed_client, tid, "Two")

        assert authed_client.get(f"/api/trees/{tid}").json()["member_count"] == 2
        listed = next(t for t in authed_client.get("/api/trees").json() if t["id"] == tid)
        assert listed["member_count"] == 2
    finally:
        authed_client.delete(f"/api/trees/{tid}")


# --- Divorced flag and divorce year (Task 2.z) ---------------------------

def _patch_rel(authed_client, tree_id, rel_id, **fields):
    return authed_client.patch(f"/api/trees/{tree_id}/relationships/{rel_id}", json=fields)


def test_divorced_defaults_false_and_round_trips(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")

    r = _marry(authed_client, tree_a, a, b, marriage_year=1970)
    assert r.json()["divorced"] is False
    assert r.json()["divorce_year"] is None
    rel_id = r.json()["relationship_id"]

    r = _patch_rel(authed_client, tree_a, rel_id, divorced=True)
    assert r.json()["divorced"] is True
    assert r.json()["marriage_year"] == 1970  # PATCH only changes what was sent

    r = _patch_rel(authed_client, tree_a, rel_id, divorce_year=1985)
    assert r.json()["divorced"] is True and r.json()["divorce_year"] == 1985

    # un-divorcing clears the year
    r = _patch_rel(authed_client, tree_a, rel_id, divorced=False)
    assert r.json()["divorced"] is False and r.json()["divorce_year"] is None
    assert r.json()["marriage_year"] == 1970


def test_divorce_year_implies_divorced_on_create(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")

    r = _marry(authed_client, tree_a, a, b, divorce_year=1990)
    assert r.status_code == 200
    assert r.json()["divorced"] is True and r.json()["divorce_year"] == 1990


def test_divorce_year_with_divorced_false_rejected_on_edit(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")

    # Rejecting it on create is a unit test (tests/unit/test_api_validation.py).
    rel_id = _marry(authed_client, tree_a, a, b).json()["relationship_id"]
    assert _patch_rel(authed_client, tree_a, rel_id, divorced=False, divorce_year=1990).status_code == 400


def test_divorced_rejected_on_parent_of_edit(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")

    # Rejecting it on create is a unit test (tests/unit/test_api_validation.py).
    rel_id = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": a, "person_b_id": b, "type": "PARENT_OF"},
    ).json()["relationship_id"]
    assert _patch_rel(authed_client, tree_a, rel_id, divorced=True).status_code == 400


def test_old_marriage_without_property_reads_as_not_divorced(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    # simulate an edge created before the field existed: no divorced property
    run_query(
        "MATCH (a:Person {id: $a}), (b:Person {id: $b}) "
        "CREATE (a)-[:MARRIED_TO {id: $rid}]->(b)",
        {"a": a, "b": b, "rid": "legacy-rel-" + a},
    )

    spouse = authed_client.get(f"/api/trees/{tree_a}/people/{a}/relatives").json()["spouses"][0]
    assert spouse["divorced"] is False and spouse["divorce_year"] is None


def test_patch_divorced_cross_tree_404(authed_client, tree_ids):
    tree_a, tree_b = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    rel_id = _marry(authed_client, tree_a, a, b).json()["relationship_id"]
    assert _patch_rel(authed_client, tree_b, rel_id, divorced=True).status_code == 404


def test_divorced_in_relatives_and_graph(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    rel_id = _marry(authed_client, tree_a, a, b, marriage_year=1960).json()["relationship_id"]
    _patch_rel(authed_client, tree_a, rel_id, divorce_year=1975)

    spouse = authed_client.get(f"/api/trees/{tree_a}/people/{a}/relatives").json()["spouses"][0]
    assert spouse["divorced"] is True and spouse["divorce_year"] == 1975

    edge = authed_client.get(f"/api/trees/{tree_a}/graph").json()["edges"][0]
    assert edge["type"] == "MARRIED_TO"
    assert edge["divorced"] is True and edge["divorce_year"] == 1975
    assert edge["marriage_year"] == 1960


# --- Gender ---------------------------------------------------------------

def test_gender_is_optional_and_round_trips(authed_client, tree_ids):
    tree_a, _ = tree_ids

    # not given: stays null
    pid = authed_client.post(f"/api/trees/{tree_a}/people", json={"name": "NoGender"}).json()["id"]
    assert authed_client.get(f"/api/trees/{tree_a}/people/{pid}").json()["gender"] is None

    # given on create, returned by create, get and list
    r = authed_client.post(f"/api/trees/{tree_a}/people", json={"name": "Ann", "gender": "female"})
    assert r.status_code == 200 and r.json()["gender"] == "female"
    ann = r.json()["id"]
    assert authed_client.get(f"/api/trees/{tree_a}/people/{ann}").json()["gender"] == "female"
    listed = {p["name"]: p["gender"] for p in authed_client.get(f"/api/trees/{tree_a}/people").json()}
    assert listed == {"NoGender": None, "Ann": "female"}

    # change it, then clear it; other fields are untouched
    r = authed_client.patch(f"/api/trees/{tree_a}/people/{ann}", json={"gender": "male"})
    assert r.json()["gender"] == "male" and r.json()["name"] == "Ann"
    r = authed_client.patch(f"/api/trees/{tree_a}/people/{ann}", json={"gender": None})
    assert r.json()["gender"] is None
    r = authed_client.patch(f"/api/trees/{tree_a}/people/{ann}", json={"birth_year": 1990})
    assert r.json()["birth_year"] == 1990


# --- Legacy relationships without an id ----------------------------------

def test_relationships_without_id_get_one_and_relatives_works(authed_client, tree_ids):
    """Data from before relationships had ids (an old seed run) made
    /relatives fail with a 500, so the person card never appeared. The
    one-off script seed/backfill_relationship_ids.py fixes such data."""
    from seed.backfill_relationship_ids import backfill_relationship_ids

    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    c = _add_person(authed_client, tree_a, "C")
    run_query(
        "MATCH (a:Person {id: $a}), (b:Person {id: $b}), (c:Person {id: $c}) "
        "CREATE (a)-[:MARRIED_TO]->(b), (a)-[:PARENT_OF]->(c)",
        {"a": a, "b": b, "c": c},
    )

    assert backfill_relationship_ids() == 2
    assert backfill_relationship_ids() == 0  # running it again changes nothing

    r = authed_client.get(f"/api/trees/{tree_a}/people/{a}/relatives")
    assert r.status_code == 200
    assert r.json()["spouses"][0]["relationship_id"]
    assert [p["name"] for p in r.json()["children"]] == ["C"]


# --- Tree ownership & access (Task 1.11) --------------------------------

def test_create_tree_saves_logged_in_user_as_owner(authed_client):
    me = authed_client.get("/api/me").json()
    tree = authed_client.post("/api/trees", json={"name": "Mine"}).json()
    try:
        assert tree["owner_id"] == me["id"]
    finally:
        authed_client.delete(f"/api/trees/{tree['id']}")


def test_list_trees_returns_only_own_trees(make_authed_client):
    user_a = make_authed_client()
    user_b = make_authed_client()
    tree_a = user_a.post("/api/trees", json={"name": "A's tree"}).json()["id"]
    try:
        assert any(t["id"] == tree_a for t in user_a.get("/api/trees").json())
        assert not any(t["id"] == tree_a for t in user_b.get("/api/trees").json())
    finally:
        user_a.delete(f"/api/trees/{tree_a}")


def test_other_users_tree_returns_403(make_authed_client):
    user_a = make_authed_client()
    user_b = make_authed_client()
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


def test_other_users_tree_contents_return_403(make_authed_client):
    """People, relationships and graph under someone else's tree are blocked
    too — not just the tree record itself."""
    user_a = make_authed_client()
    user_b = make_authed_client()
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


def test_other_users_people_and_relationships_cannot_be_changed(make_authed_client):
    """Editing, deleting and reading relatives of someone else's people, and
    editing or deleting their relationships, are blocked, and A's data is
    left exactly as it was."""
    user_a = make_authed_client()
    user_b = make_authed_client()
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


# --- Atomic writes ------------------------------------------------------
# Writes that need more than one query run in one transaction, so a failure
# or a request arriving at the same moment can't leave half a change behind.

def test_concurrent_creates_make_one_marriage_and_one_parent_edge(authed_client, tree_ids):
    """The same pair posted many times at once (a double-click, two tabs)
    must still end up with a single edge of each type. Calls the route
    function from several threads so the requests really overlap."""
    from concurrent.futures import ThreadPoolExecutor

    from app.relationships import RelationshipCreate, create_relationship

    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")

    def post(rel_type, flip):
        x, y = (b, a) if flip else (a, b)
        body = RelationshipCreate(person_a_id=x, person_b_id=y, type=rel_type)
        return create_relationship(tree_a, body)["relationship_id"]

    jobs = [("MARRIED_TO", i % 2 == 1) for i in range(12)]  # both directions
    jobs += [("PARENT_OF", False)] * 12
    with ThreadPoolExecutor(max_workers=12) as pool:
        ids = list(pool.map(lambda job: post(*job), jobs))

    assert len(set(ids[:12])) == 1  # every marriage request got the same edge
    assert len(set(ids[12:])) == 1
    [row] = run_query(
        "MATCH (:Person {id: $a})-[r]-(:Person {id: $b}) "
        "RETURN count(DISTINCT r) AS c",
        {"a": a, "b": b},
    )
    assert row["c"] == 2


def test_delete_tree_removes_its_people_and_relationships(authed_client):
    tree_id = authed_client.post("/api/trees", json={"name": "Doomed"}).json()["id"]
    a = _add_person(authed_client, tree_id, "A")
    b = _add_person(authed_client, tree_id, "B")
    _marry(authed_client, tree_id, a, b)

    assert authed_client.delete(f"/api/trees/{tree_id}").status_code == 204

    [row] = run_query(
        "OPTIONAL MATCH (p:Person {tree_id: $t}) WITH count(p) AS people "
        "OPTIONAL MATCH (t:Tree {id: $t}) RETURN people, count(t) AS trees",
        {"t": tree_id},
    )
    assert row == {"people": 0, "trees": 0}


# --- Parent loops (Task 3.9) ----------------------------------------------
# Nobody may become their own ancestor.

def _parent(authed_client, tree_id, parent, child):
    return authed_client.post(
        f"/api/trees/{tree_id}/relationships",
        json={"person_a_id": parent, "person_b_id": child, "type": "PARENT_OF"},
    )


def _parent_edges(tree_id):
    [row] = run_query(
        "MATCH (:Person {tree_id: $t})-[r:PARENT_OF]->(:Person {tree_id: $t}) RETURN count(r) AS c",
        {"t": tree_id},
    )
    return row["c"]


def test_parent_loop_of_two_rejected(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    assert _parent(authed_client, tree_a, a, b).status_code == 200

    r = _parent(authed_client, tree_a, b, a)  # B would become A's parent
    assert r.status_code == 400
    assert _parent_edges(tree_a) == 1  # nothing was created


def test_longer_parent_loop_rejected(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = _add_person(authed_client, tree_a, "A")
    b = _add_person(authed_client, tree_a, "B")
    c = _add_person(authed_client, tree_a, "C")
    assert _parent(authed_client, tree_a, a, b).status_code == 200
    assert _parent(authed_client, tree_a, b, c).status_code == 200

    r = _parent(authed_client, tree_a, c, a)  # C would become their own great-grandparent
    assert r.status_code == 400
    assert _parent_edges(tree_a) == 2


def test_grandparent_and_cousin_marriage_links_still_allowed(authed_client, tree_ids):
    """Not loops: a second route to the same ancestor (pedigree collapse)
    is normal in intermarried families and must stay allowed."""
    tree_a, _ = tree_ids
    ada = _add_person(authed_client, tree_a, "Ada")
    cora = _add_person(authed_client, tree_a, "Cora")
    dan = _add_person(authed_client, tree_a, "Dan")
    eli = _add_person(authed_client, tree_a, "Eli")
    ivy = _add_person(authed_client, tree_a, "Ivy")
    uma = _add_person(authed_client, tree_a, "Uma")
    for parent, child in [(ada, cora), (ada, dan), (cora, eli), (dan, ivy), (eli, uma), (ivy, uma)]:
        assert _parent(authed_client, tree_a, parent, child).status_code == 200
    assert _parent_edges(tree_a) == 6


# --- At most two parents ----------------------------------------------------
# PARENT_OF is biological parentage only; step and adoptive parents will be
# separate relationship types, so two is the limit here.

def test_third_parent_rejected(authed_client, tree_ids):
    tree_a, _ = tree_ids
    child = _add_person(authed_client, tree_a, "Child")
    mum = _add_person(authed_client, tree_a, "Mum")
    dad = _add_person(authed_client, tree_a, "Dad")
    other = _add_person(authed_client, tree_a, "Other")
    assert _parent(authed_client, tree_a, mum, child).status_code == 200
    assert _parent(authed_client, tree_a, dad, child).status_code == 200

    r = _parent(authed_client, tree_a, other, child)
    assert r.status_code == 400
    assert _parent_edges(tree_a) == 2

    # Posting an existing parent link again is still fine (it's the same edge).
    assert _parent(authed_client, tree_a, mum, child).status_code == 200
    assert _parent_edges(tree_a) == 2
