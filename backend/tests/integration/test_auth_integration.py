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


def _new_account(client, register_user):
    """A throwaway user (never the shared ones) with a tree, a person and a
    contact message. Returns their auth headers, user id and tree id."""
    email = f"delete-{uuid.uuid4()}@example.com"
    user_id = register_user(email=email).json()["id"]
    token = client.post(
        "/api/auth/login", json={"email": email, "password": "correct-horse-battery-staple"}
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    tree_id = client.post("/api/trees", json={"name": "Mine"}, headers=headers).json()["id"]
    client.post(f"/api/trees/{tree_id}/people", json={"name": "Ada"}, headers=headers)
    client.post("/api/contact", json={"message": "Hello"}, headers=headers)
    return headers, user_id, tree_id, email


def _left(user_id, tree_id):
    return run_query(
        "RETURN COUNT { (:User {id: $user_id}) } AS users, "
        "COUNT { (:Tree {id: $tree_id}) } AS trees, "
        "COUNT { (:Person {tree_id: $tree_id}) } AS people, "
        "COUNT { (:User {id: $user_id})-[:SENT]->(:ContactMessage) } AS messages",
        {"user_id": user_id, "tree_id": tree_id},
    )[0]


def test_delete_account_removes_only_that_users_data(client, register_user):
    headers, user_id, tree_id, email = _new_account(client, register_user)
    _other_headers, other_id, other_tree, _ = _new_account(client, register_user)
    messages = "MATCH (m:ContactMessage) RETURN count(m) AS n"
    before = run_query(messages)[0]["n"]

    # Capitals and stray spaces in the typed email don't matter.
    body = {"email": f" {email.upper()} ", "password": "correct-horse-battery-staple"}
    r = client.request("DELETE", "/api/me", json=body, headers=headers)

    assert r.status_code == 204
    assert _left(user_id, tree_id) == {"users": 0, "trees": 0, "people": 0, "messages": 0}
    assert run_query(messages)[0]["n"] == before - 1
    assert _left(other_id, other_tree) == {"users": 1, "trees": 1, "people": 1, "messages": 1}
    assert client.get("/api/me", headers=headers).status_code == 401


@pytest.mark.parametrize(
    "wrong", [{"password": "wrong"}, {"email": "someone-else@example.com"}]
)
def test_delete_account_wrong_details_delete_nothing(client, register_user, wrong):
    headers, user_id, tree_id, email = _new_account(client, register_user)
    body = {"email": email, "password": "correct-horse-battery-staple", **wrong}

    r = client.request("DELETE", "/api/me", json=body, headers=headers)

    assert r.status_code == 400
    assert _left(user_id, tree_id) == {"users": 1, "trees": 1, "people": 1, "messages": 1}


PASSWORD = "correct-horse-battery-staple"


def _login(client, email, password=PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def _signed_up(client, register_user):
    """A throwaway user (never the shared ones): their email and headers."""
    email = f"edit-{uuid.uuid4()}@example.com"
    register_user(email=email)
    token = _login(client, email).json()["access_token"]
    return email, {"Authorization": f"Bearer {token}"}


def test_change_name_keeps_email(client, register_user):
    email, headers = _signed_up(client, register_user)

    r = client.patch("/api/me", json={"name": "  New Name "}, headers=headers)

    assert r.status_code == 200
    assert (r.json()["name"], r.json()["email"]) == ("New Name", email)
    assert "password_hash" not in r.json()


def test_change_email_is_lowercased_and_replaces_the_old(client, register_user):
    email, headers = _signed_up(client, register_user)
    new = f"new-{uuid.uuid4()}@example.com"

    r = client.patch("/api/me", json={"email": new.upper(), "password": PASSWORD}, headers=headers)

    assert r.json()["email"] == new
    assert _login(client, new).status_code == 200
    assert _login(client, email).status_code == 401
    run_query("MATCH (u:User {email: $email}) DETACH DELETE u", {"email": new})


def test_change_email_to_a_taken_one_is_rejected(client, register_user):
    email, headers = _signed_up(client, register_user)
    taken, _ = _signed_up(client, register_user)

    r = client.patch("/api/me", json={"email": taken, "password": PASSWORD}, headers=headers)

    assert r.status_code == 400
    assert client.get("/api/me", headers=headers).json()["email"] == email


def test_change_password(client, register_user):
    email, headers = _signed_up(client, register_user)
    body = {"current_password": PASSWORD, "new_password": "a-brand-new-password"}

    assert client.post("/api/me/password", json=body, headers=headers).status_code == 204

    assert _login(client, email).status_code == 401
    assert _login(client, email, "a-brand-new-password").status_code == 200


@pytest.mark.parametrize(
    "body",
    [
        {"current_password": "wrong", "new_password": "a-brand-new-password"},
        {"current_password": PASSWORD, "new_password": PASSWORD},
    ],
)
def test_rejected_password_change_changes_nothing(client, register_user, body):
    email, headers = _signed_up(client, register_user)

    assert client.post("/api/me/password", json=body, headers=headers).status_code == 400
    assert _login(client, email).status_code == 200


@pytest.mark.parametrize("extra", [{}, {"password": "wrong"}])
def test_change_email_needs_the_current_password(client, register_user, extra):
    email, headers = _signed_up(client, register_user)
    new = f"new-{uuid.uuid4()}@example.com"

    r = client.patch("/api/me", json={"email": new, **extra}, headers=headers)

    assert r.status_code == 400
    assert client.get("/api/me", headers=headers).json()["email"] == email
