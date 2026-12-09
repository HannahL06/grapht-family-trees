"""Registration, login and tokens against the test database (Tasks 1.9/1.10).

Each test creates and cleans up its own users, trees and people, against
the test database (see conftest.py); nothing here touches real data.
"""

import uuid

import pytest

from app.core.db import run_query


@pytest.fixture
def register_user(client):
    created_emails = []

    def _register(name="Test User", email=None, password="correct-horse-battery-staple"):
        if email is None:
            email = f"test-{uuid.uuid4()}@example.com"
        resp = client.post(
            "/api/auth/register", json={"name": name, "email": email, "password": password}
        )
        if resp.status_code == 201:
            created_emails.append(email.lower())
        return resp

    yield _register

    for email in created_emails:
        run_query("MATCH (u:User {email: $email}) DETACH DELETE u", {"email": email})


def test_register_new_user_returns_201(register_user):
    resp = register_user(name="Alice Example")
    assert resp.status_code == 201
    body = resp.json()
    assert body["name"] == "Alice Example"
    assert "password" not in body
    assert "password_hash" not in body


def test_register_duplicate_email_rejected(register_user):
    email = f"dup-{uuid.uuid4()}@example.com"
    first = register_user(email=email)
    assert first.status_code == 201

    # same email, different case — must still be caught as a duplicate
    second = register_user(email=email.upper(), name="Someone Else")
    assert second.status_code == 400


def test_register_normalizes_email_to_lowercase(register_user):
    email = f"case-{uuid.uuid4()}@example.com"
    resp = register_user(email=email.upper())
    assert resp.status_code == 201
    assert resp.json()["email"] == email.lower()


# --- Login / JWT (Task 1.10) --------------------------------------------

LOGIN_PASSWORD = "correct-horse-battery-staple"


@pytest.fixture
def logged_in_user(client, register_user):
    email = f"login-{uuid.uuid4()}@example.com"
    register_user(email=email, password=LOGIN_PASSWORD)
    tokens = client.post(
        "/api/auth/login", json={"email": email, "password": LOGIN_PASSWORD}
    ).json()
    return email, tokens


def test_login_returns_tokens(logged_in_user):
    _email, tokens = logged_in_user
    assert "access_token" in tokens
    assert "refresh_token" in tokens
    assert tokens["token_type"] == "bearer"


def test_login_wrong_password_rejected(client, register_user):
    email = f"wrongpw-{uuid.uuid4()}@example.com"
    register_user(email=email, password=LOGIN_PASSWORD)
    r = client.post("/api/auth/login", json={"email": email, "password": "not-the-password"})
    assert r.status_code == 401


def test_login_unknown_email_rejected(client):
    r = client.post(
        "/api/auth/login", json={"email": "nobody-at-all@example.com", "password": "x"}
    )
    assert r.status_code == 401


def test_me_with_valid_token(client, logged_in_user):
    email, tokens = logged_in_user
    r = client.get("/api/me", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert r.status_code == 200
    assert r.json()["email"] == email


def test_refresh_issues_new_access_token(client, logged_in_user):
    _email, tokens = logged_in_user
    r = client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 200
    assert "access_token" in r.json()
