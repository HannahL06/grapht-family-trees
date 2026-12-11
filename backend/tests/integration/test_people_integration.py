"""People: CRUD, tree isolation, relatives and optional fields (Tasks 1.7/2.y).

Each test creates and cleans up its own users, trees and people, against
the test database (see conftest.py); nothing here touches real data.
"""

from tests.integration.helpers import add_person, marry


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


def test_relatives_with_two_marriages(authed_client, tree_ids):
    tree_a, _ = tree_ids
    me = add_person(authed_client, tree_a, "Me")
    dad = add_person(authed_client, tree_a, "Dad")
    kid = add_person(authed_client, tree_a, "Kid")
    wife1 = add_person(authed_client, tree_a, "Wife1")
    wife2 = add_person(authed_client, tree_a, "Wife2")
    for parent, child in [(dad, me), (me, kid)]:
        authed_client.post(
            f"/api/trees/{tree_a}/relationships",
            json={"person_a_id": parent, "person_b_id": child, "type": "PARENT_OF"},
        )
    marry(authed_client, tree_a, me, wife1, marriage_year=1970)
    marry(authed_client, tree_a, wife2, me, marriage_year=1985)  # opposite direction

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
    a = add_person(authed_client, tree_a, "A")
    r = authed_client.get(f"/api/trees/{tree_b}/people/{a}/relatives")
    assert r.status_code == 404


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
