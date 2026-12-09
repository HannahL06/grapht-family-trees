"""Integration-test setup: point the app at the test database, never AuraDB.

Settings come from NEO4J_TEST_URI / NEO4J_TEST_USERNAME / NEO4J_TEST_PASSWORD:
real environment variables in CI, or backend/.env locally (next to the real
NEO4J_* settings; see .env.example). Before any test runs, this file:
  1. skips every integration test if those settings are missing,
  2. refuses to run if the test database is the real one in backend/.env,
  3. points the app's Neo4j settings at the test database,
  4. wipes the test database, so every run starts empty.
"""

import os
import uuid
from pathlib import Path

import pytest
from dotenv import dotenv_values

BACKEND_DIR = Path(__file__).resolve().parents[2]

# backend/.env holds both the real database settings (NEO4J_*) and the test
# ones (NEO4J_TEST_*). Read it without loading it into the environment, so
# the real settings never reach the app here. Real environment variables (CI)
# win over the file.
ENV_FILE = dotenv_values(BACKEND_DIR / ".env")


def setting(name):
    return os.getenv(name) or ENV_FILE.get(name)


TEST_SETTINGS = {
    "NEO4J_URI": setting("NEO4J_TEST_URI"),
    "NEO4J_USERNAME": setting("NEO4J_TEST_USERNAME"),
    "NEO4J_PASSWORD": setting("NEO4J_TEST_PASSWORD"),
}
MISSING = [f"NEO4J_TEST_{name.removeprefix('NEO4J_')}" for name, v in TEST_SETTINGS.items() if not v]

SETUP_HELP = (
    "Integration tests need their own Neo4j test database. Start one with\n"
    "  docker run -d --name grapht-test-neo4j -p 7688:7687 "
    "-e NEO4J_AUTH=neo4j/<password> -e NEO4J_PLUGINS='[\"apoc\"]' neo4j:5\n"
    "then add NEO4J_TEST_URI, NEO4J_TEST_USERNAME and NEO4J_TEST_PASSWORD to backend/.env\n"
    "(see backend/.env.example)."
)

if not MISSING:
    # Safety check: never run (and wipe!) the real database.
    real_uri = setting("NEO4J_URI")
    test_uri = TEST_SETTINGS["NEO4J_URI"]
    if test_uri == real_uri or "databases.neo4j.io" in test_uri:
        raise pytest.UsageError(
            f"NEO4J_TEST_URI ({test_uri}) looks like the real database. "
            "Integration tests wipe their database, so they only run against a separate test one.\n"
            + SETUP_HELP
        )
    # Point the app at the test database. Environment variables cover the
    # app being imported after this; setting config directly (and dropping
    # any open driver) covers it having been imported already, e.g. by the
    # unit tests in the same run.
    os.environ.update(TEST_SETTINGS)
    from app.core import config, db

    for name, value in TEST_SETTINGS.items():
        setattr(config, name, value)
    db.close_driver()

from fastapi.testclient import TestClient  # noqa: E402

from app.core.db import run_query  # noqa: E402
from app.main import app  # noqa: E402

TEST_PASSWORD = "correct-horse-battery-staple"


def pytest_collection_modifyitems(config, items):
    """Without test-database settings, skip the integration tests (with the
    how-to) instead of letting them fall back to the real database."""
    if not MISSING:
        return
    skip = pytest.mark.skip(reason=f"Missing {', '.join(MISSING)}. {SETUP_HELP}")
    for item in items:
        if "integration" in item.path.parts:
            item.add_marker(skip)


@pytest.fixture(scope="session", autouse=True)
def empty_test_database():
    """Start every run from an empty test database, so leftovers from a
    crashed run can't affect results."""
    if MISSING:
        return
    assert config_points_at_test_db(), "Refusing to wipe: the app is not using the test database."
    run_query("MATCH (n) DETACH DELETE n")


def config_points_at_test_db() -> bool:
    from app.core import config

    return config.NEO4J_URI == TEST_SETTINGS["NEO4J_URI"]


@pytest.fixture
def client():
    # Unauthenticated client. `with` triggers FastAPI's lifespan
    # (startup/shutdown), so index/constraint setup runs like the real app.
    with TestClient(app) as c:
        yield c


def _logged_in_client(label: str):
    """Register a user through the real API, log in, and yield a client that
    sends their token on every request. The user is deleted afterwards."""
    ctx = TestClient(app)
    c = ctx.__enter__()
    email = f"shared-{label}-{uuid.uuid4()}@example.com"
    r = c.post(
        "/api/auth/register",
        json={"name": f"Shared {label}", "email": email, "password": TEST_PASSWORD},
    )
    assert r.status_code == 201, r.text
    token = c.post(
        "/api/auth/login", json={"email": email, "password": TEST_PASSWORD}
    ).json()["access_token"]
    c.headers.update({"Authorization": f"Bearer {token}"})
    yield c
    ctx.__exit__(None, None, None)
    run_query("MATCH (u:User {email: $email}) DETACH DELETE u", {"email": email})


# Two users, registered once per run (not once per test) and deleted at the
# end. Tests must not change or delete these users; the registration and
# login tests in test_auth_integration.py create their own.
@pytest.fixture(scope="session")
def owner_client(empty_test_database):
    """The shared logged-in user: owns the trees most tests create."""
    yield from _logged_in_client("owner")


@pytest.fixture(scope="session")
def other_client(empty_test_database):
    """A second shared user, for checking what someone else can't do."""
    yield from _logged_in_client("other")


@pytest.fixture
def authed_client(owner_client):
    return owner_client


@pytest.fixture
def tree_ids(authed_client):
    tree_a = authed_client.post("/api/trees", json={"name": "Tree A"}).json()["id"]
    tree_b = authed_client.post("/api/trees", json={"name": "Tree B"}).json()["id"]
    yield tree_a, tree_b
    authed_client.delete(f"/api/trees/{tree_a}")
    authed_client.delete(f"/api/trees/{tree_b}")
