"""Relationships: parent and marriage links, marriage and divorce details,
parent-loop and two-parent checks, and concurrent creates (Tasks 1.8/2.y/2.z/3.9).

Each test creates and cleans up its own users, trees and people, against
the test database (see conftest.py); nothing here touches real data.
"""

from app.core.db import run_query
from tests.integration.helpers import add_person, marry, patch_relationship, add_parent, count_parent_edges


def test_parent_of_create_is_idempotent(authed_client, tree_ids):
    """Creating the same PARENT_OF edge twice must not produce a duplicate
    (MERGE, not CREATE) — same relationship_id both times."""
    tree_a, _ = tree_ids
    parent_id = add_person(authed_client, tree_a, "Parent")
    child_id = add_person(authed_client, tree_a, "Child")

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
    alice_id = add_person(authed_client, tree_a, "Alice")
    bob_id = add_person(authed_client, tree_a, "Bob")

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
    person_id = add_person(authed_client, tree_a, "Person")
    partner_1 = add_person(authed_client, tree_a, "Partner One")
    partner_2 = add_person(authed_client, tree_a, "Partner Two")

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
    person_a = add_person(authed_client, tree_a, "InTreeA")
    person_b = add_person(authed_client, tree_b, "InTreeB")

    r = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": person_a, "person_b_id": person_b, "type": "PARENT_OF"},
    )
    assert r.status_code == 404


def test_delete_relationship(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")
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
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")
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


def test_marriage_year_create_and_patch(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")

    r = marry(authed_client, tree_a, a, b, marriage_year=1973)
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
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")

    # Rejecting it on create is a unit test (tests/unit/test_api_validation.py).
    rel_id = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": a, "person_b_id": b, "type": "PARENT_OF"},
    ).json()["relationship_id"]
    r = authed_client.patch(f"/api/trees/{tree_a}/relationships/{rel_id}", json={"marriage_year": 1990})
    assert r.status_code == 400


def test_patch_relationship_cross_tree_404(authed_client, tree_ids):
    tree_a, tree_b = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")
    rel_id = marry(authed_client, tree_a, a, b).json()["relationship_id"]

    r = authed_client.patch(f"/api/trees/{tree_b}/relationships/{rel_id}", json={"marriage_year": 1900})
    assert r.status_code == 404


def test_divorced_defaults_false_and_round_trips(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")

    r = marry(authed_client, tree_a, a, b, marriage_year=1970)
    assert r.json()["divorced"] is False
    assert r.json()["divorce_year"] is None
    rel_id = r.json()["relationship_id"]

    r = patch_relationship(authed_client, tree_a, rel_id, divorced=True)
    assert r.json()["divorced"] is True
    assert r.json()["marriage_year"] == 1970  # PATCH only changes what was sent

    r = patch_relationship(authed_client, tree_a, rel_id, divorce_year=1985)
    assert r.json()["divorced"] is True and r.json()["divorce_year"] == 1985

    # un-divorcing clears the year
    r = patch_relationship(authed_client, tree_a, rel_id, divorced=False)
    assert r.json()["divorced"] is False and r.json()["divorce_year"] is None
    assert r.json()["marriage_year"] == 1970


def test_divorce_year_implies_divorced_on_create(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")

    r = marry(authed_client, tree_a, a, b, divorce_year=1990)
    assert r.status_code == 200
    assert r.json()["divorced"] is True and r.json()["divorce_year"] == 1990


def test_divorce_year_with_divorced_false_rejected_on_edit(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")

    # Rejecting it on create is a unit test (tests/unit/test_api_validation.py).
    rel_id = marry(authed_client, tree_a, a, b).json()["relationship_id"]
    assert patch_relationship(authed_client, tree_a, rel_id, divorced=False, divorce_year=1990).status_code == 400


def test_divorced_rejected_on_parent_of_edit(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")

    # Rejecting it on create is a unit test (tests/unit/test_api_validation.py).
    rel_id = authed_client.post(
        f"/api/trees/{tree_a}/relationships",
        json={"person_a_id": a, "person_b_id": b, "type": "PARENT_OF"},
    ).json()["relationship_id"]
    assert patch_relationship(authed_client, tree_a, rel_id, divorced=True).status_code == 400


def test_old_marriage_without_property_reads_as_not_divorced(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")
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
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")
    rel_id = marry(authed_client, tree_a, a, b).json()["relationship_id"]
    assert patch_relationship(authed_client, tree_b, rel_id, divorced=True).status_code == 404


def test_divorced_in_relatives_and_graph(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")
    rel_id = marry(authed_client, tree_a, a, b, marriage_year=1960).json()["relationship_id"]
    patch_relationship(authed_client, tree_a, rel_id, divorce_year=1975)

    spouse = authed_client.get(f"/api/trees/{tree_a}/people/{a}/relatives").json()["spouses"][0]
    assert spouse["divorced"] is True and spouse["divorce_year"] == 1975

    edge = authed_client.get(f"/api/trees/{tree_a}/graph").json()["edges"][0]
    assert edge["type"] == "MARRIED_TO"
    assert edge["divorced"] is True and edge["divorce_year"] == 1975
    assert edge["marriage_year"] == 1960


def test_concurrent_creates_make_one_marriage_and_one_parent_edge(authed_client, tree_ids):
    """The same pair posted many times at once (a double-click, two tabs)
    must still end up with a single edge of each type. Calls the route
    function from several threads so the requests really overlap."""
    from concurrent.futures import ThreadPoolExecutor

    from app.relationships import RelationshipCreate, create_relationship

    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")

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


def test_parent_loop_of_two_rejected(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")
    assert add_parent(authed_client, tree_a, a, b).status_code == 200

    r = add_parent(authed_client, tree_a, b, a)  # B would become A's parent
    assert r.status_code == 400
    assert count_parent_edges(tree_a) == 1  # nothing was created


def test_longer_parent_loop_rejected(authed_client, tree_ids):
    tree_a, _ = tree_ids
    a = add_person(authed_client, tree_a, "A")
    b = add_person(authed_client, tree_a, "B")
    c = add_person(authed_client, tree_a, "C")
    assert add_parent(authed_client, tree_a, a, b).status_code == 200
    assert add_parent(authed_client, tree_a, b, c).status_code == 200

    r = add_parent(authed_client, tree_a, c, a)  # C would become their own great-grandparent
    assert r.status_code == 400
    assert count_parent_edges(tree_a) == 2


def test_grandparent_and_cousin_marriage_links_still_allowed(authed_client, tree_ids):
    """Not loops: a second route to the same ancestor (pedigree collapse)
    is normal in intermarried families and must stay allowed."""
    tree_a, _ = tree_ids
    ada = add_person(authed_client, tree_a, "Ada")
    cora = add_person(authed_client, tree_a, "Cora")
    dan = add_person(authed_client, tree_a, "Dan")
    eli = add_person(authed_client, tree_a, "Eli")
    ivy = add_person(authed_client, tree_a, "Ivy")
    uma = add_person(authed_client, tree_a, "Uma")
    for parent, child in [(ada, cora), (ada, dan), (cora, eli), (dan, ivy), (eli, uma), (ivy, uma)]:
        assert add_parent(authed_client, tree_a, parent, child).status_code == 200
    assert count_parent_edges(tree_a) == 6


def test_third_parent_rejected(authed_client, tree_ids):
    tree_a, _ = tree_ids
    child = add_person(authed_client, tree_a, "Child")
    mum = add_person(authed_client, tree_a, "Mum")
    dad = add_person(authed_client, tree_a, "Dad")
    other = add_person(authed_client, tree_a, "Other")
    assert add_parent(authed_client, tree_a, mum, child).status_code == 200
    assert add_parent(authed_client, tree_a, dad, child).status_code == 200

    r = add_parent(authed_client, tree_a, other, child)
    assert r.status_code == 400
    assert count_parent_edges(tree_a) == 2

    # Posting an existing parent link again is still fine (it's the same edge).
    assert add_parent(authed_client, tree_a, mum, child).status_code == 200
    assert count_parent_edges(tree_a) == 2
