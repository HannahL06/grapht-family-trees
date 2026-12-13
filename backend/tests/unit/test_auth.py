"""Login checks that need no database: missing, broken or wrong-type tokens,
and registration input that is rejected before any query runs.
"""

import pytest

from app.core.security import create_access_token, create_refresh_token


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
