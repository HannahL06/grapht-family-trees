"""Login checks that need no database: missing, broken or wrong-type tokens,
and registration input that is rejected before any query runs.
"""

import pytest

from app.core.dependencies import get_current_user
from app.core.security import create_access_token, create_refresh_token
from app.main import app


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


@pytest.mark.parametrize(
    "email",
    ["not-an-email", "", "no-domain@", "@no-name.com", "two words@example.com", "a@b", "a@@example.com"],
)
def test_register_rejects_malformed_email(client, email):
    r = client.post(
        "/api/auth/register",
        json={"name": "Someone", "email": email, "password": "correct-horse-battery-staple"},
    )
    assert r.status_code == 422
    assert "email" in r.text


def test_delete_account_without_token_rejected(client):
    r = client.request("DELETE", "/api/me", json={"email": "a@example.com", "password": "anything"})
    assert r.status_code == 401


@pytest.fixture
def user_client(client):
    """A client that counts as logged in, for testing body validation."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-user", "name": "Test", "email": "test@example.com",
    }
    yield client
    app.dependency_overrides.clear()


@pytest.mark.parametrize("body", [{"email": "not-an-email"}, {"name": "   "}])
def test_bad_account_edit_rejected(user_client, body):
    assert user_client.patch("/api/me", json=body).status_code == 422


@pytest.mark.parametrize(
    "body", [{}, {"new_password": "long-enough"}, {"current_password": "x", "new_password": "short"}]
)
def test_bad_password_change_rejected(user_client, body):
    assert user_client.post("/api/me/password", json=body).status_code == 422


def test_register_rejects_short_password(client):
    r = client.post(
        "/api/auth/register",
        json={"name": "Ada", "email": "ada@example.com", "password": "1234567"},
    )
    assert r.status_code == 422


def test_account_changes_need_login(client):
    assert client.patch("/api/me", json={"name": "X"}).status_code == 401
    r = client.post("/api/me/password", json={"current_password": "a", "new_password": "b" * 8})
    assert r.status_code == 401
