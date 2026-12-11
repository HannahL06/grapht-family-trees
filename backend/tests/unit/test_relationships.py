"""Relationship request validation on create, rejected before any query.
Editing an existing relationship reads its type from the database first,
so the matching edit checks are in tests/integration.
"""

import pytest

from tests.unit.conftest import TREE

RELATIONSHIPS = f"/api/trees/{TREE}/relationships"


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
