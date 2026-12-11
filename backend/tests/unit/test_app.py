"""Unit tests: no network calls, no database. Fast, always safe to run."""

import pytest
from fastapi.testclient import TestClient

from app.core import config, db

from app.main import app

# No `with` here deliberately — this does NOT trigger FastAPI's lifespan,
# so ensure_schema() never runs and no real AuraDB call happens.
client = TestClient(app)


def test_health_check():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


# /api/health runs a query; these replace read_query so no database is needed.

def test_readiness_ok_when_database_answers(monkeypatch):
    monkeypatch.setattr("app.main.read_query", lambda query: [{"ok": 1}])
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_readiness_503_when_database_fails(monkeypatch):
    def fail(query):
        raise RuntimeError("database is paused")

    monkeypatch.setattr("app.main.read_query", fail)
    response = client.get("/api/health")
    assert response.status_code == 503
    # The error message stays in the server log, not the public response.
    assert response.json() == {"status": "unavailable", "database": "unreachable"}


# --- Required settings at startup -----------------------------------------

ALL_SET = {"NEO4J_URI": "bolt://x", "NEO4J_USERNAME": "u", "NEO4J_PASSWORD": "p", "JWT_SECRET": "s"}


@pytest.fixture
def settings(monkeypatch):
    """Set every required setting to a value; tests then blank some out."""
    for name, value in ALL_SET.items():
        monkeypatch.setattr(config, name, value)
    return lambda **changes: [monkeypatch.setattr(config, n, v) for n, v in changes.items()]


def test_all_settings_present_passes(settings):
    config.check_required_settings()  # no error


@pytest.mark.parametrize("missing", [None, ""])
def test_missing_setting_is_named(settings, missing):
    settings(JWT_SECRET=missing, NEO4J_PASSWORD=missing)
    with pytest.raises(RuntimeError, match="JWT_SECRET") as err:
        config.check_required_settings()
    assert "NEO4J_PASSWORD" in str(err.value)
    assert "NEO4J_URI" not in str(err.value)


def test_app_refuses_to_start_without_jwt_secret(settings, monkeypatch):
    """The check runs before anything touches the database."""
    settings(JWT_SECRET=None)

    def refuse():
        raise AssertionError("Startup reached the database before checking settings.")

    monkeypatch.setattr(db, "get_driver", refuse)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        with TestClient(app):  # `with` runs the lifespan (startup)
            pass
