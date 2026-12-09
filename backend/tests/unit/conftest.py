"""Unit-test setup: no database, ever.

`no_database` runs for every unit test: if a request reaches a query, the
test fails instead of silently calling Neo4j. A test that needs a query's
result replaces that query function itself (see test_app.py).
"""

import pytest
from fastapi.testclient import TestClient

from app.core import db
from app.core.dependencies import require_tree_access
from app.main import app

TREE = "test-tree"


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
