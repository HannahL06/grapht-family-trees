"""Contact form: login and message checks. No database."""

import pytest

from app.core.dependencies import get_current_user
from app.main import app


@pytest.fixture
def user_client(client):
    """A client that counts as logged in, for testing body validation."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-user", "name": "Test", "email": "test@example.com",
    }
    yield client
    app.dependency_overrides.clear()


def test_contact_without_login_rejected(client):
    assert client.post("/api/contact", json={"message": "Hello"}).status_code == 401


@pytest.mark.parametrize("body", [{}, {"message": "   "}, {"message": "a" * 2001}])
def test_bad_message_rejected(user_client, body):
    assert user_client.post("/api/contact", json=body).status_code == 422
