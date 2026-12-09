"""People request validation (gender, name), rejected before any query.
"""

import pytest

from tests.unit.conftest import TREE


def test_invalid_gender_rejected(tree_client):
    r = tree_client.post(f"/api/trees/{TREE}/people", json={"name": "X", "gender": "robot"})
    assert r.status_code == 422
    r = tree_client.patch(f"/api/trees/{TREE}/people/any-person", json={"gender": "Male"})
    assert r.status_code == 422  # exact lowercase values only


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
