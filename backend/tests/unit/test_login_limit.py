"""Login limit: 3 wrong passwords, then a 3-minute wait. No database."""

import pytest

from app import auth
from app.core.security import hash_password

EMAIL = "ada@example.com"
RIGHT = "the-right-password"


@pytest.fixture
def clock(monkeypatch):
    """A clock the test moves by hand, one known account, and no old counts."""
    now = [1000.0]
    user = {"id": "u1", "password_hash": hash_password(RIGHT)}
    monkeypatch.setattr(auth.time, "monotonic", lambda: now[0])
    monkeypatch.setattr(
        auth, "read_query", lambda q, params: [user] if params["email"] == EMAIL else []
    )
    auth._login_attempts.clear()
    yield now
    auth._login_attempts.clear()


def log_in(client, password="wrong", email=EMAIL):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_fourth_attempt_has_to_wait_even_with_the_right_password(client, clock):
    assert [log_in(client).status_code for _ in range(3)] == [401, 401, 401]

    r = log_in(client, RIGHT)

    assert r.status_code == 429
    assert r.headers["Retry-After"] == "180"
    assert "3 minutes" in r.json()["detail"]


def test_can_log_in_after_the_wait(client, clock):
    for _ in range(3):
        log_in(client)

    clock[0] += 179
    assert log_in(client, RIGHT).status_code == 429  # trying early doesn't restart the wait
    clock[0] += 1
    assert log_in(client, RIGHT).status_code == 200


def test_a_successful_login_resets_the_count(client, clock):
    log_in(client)
    log_in(client)
    assert log_in(client, RIGHT).status_code == 200

    assert [log_in(client).status_code for _ in range(3)] == [401, 401, 401]


def test_each_email_is_counted_alone_whatever_its_capitals(client, clock):
    for email in (EMAIL, EMAIL.upper(), "Ada@Example.com"):
        log_in(client, email=email)

    assert log_in(client).status_code == 429
    # An unknown address is limited the same way, and separately.
    other = "nobody@example.com"
    assert [log_in(client, email=other).status_code for _ in range(4)] == [401, 401, 401, 429]
