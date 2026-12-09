"""Unit tests: no network calls, no database. Fast, always safe to run."""

from fastapi.testclient import TestClient

from app.main import app

# No `with` here deliberately — this does NOT trigger FastAPI's lifespan,
# so ensure_person_indexes() never runs and no real AuraDB call happens.
client = TestClient(app)


def test_health_check():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


# /api/health runs a query; these replace run_query so no database is needed.

def test_readiness_ok_when_database_answers(monkeypatch):
    monkeypatch.setattr("app.main.run_query", lambda query: [{"ok": 1}])
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_readiness_503_when_database_fails(monkeypatch):
    def fail(query):
        raise RuntimeError("database is paused")

    monkeypatch.setattr("app.main.run_query", fail)
    response = client.get("/api/health")
    assert response.status_code == 503
    # The error message stays in the server log, not the public response.
    assert response.json() == {"status": "unavailable", "database": "unreachable"}
