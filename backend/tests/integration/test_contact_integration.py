"""Contact form against the test database."""

import uuid

from app.core.db import read_query, run_query


def test_message_is_stored_and_linked_to_sender(authed_client):
    text = f"The graph is blank {uuid.uuid4()}"

    r = authed_client.post("/api/contact", json={"message": f"  {text}  "})

    assert r.status_code == 201
    rows = read_query(
        "MATCH (u:User)-[:SENT]->(m:ContactMessage {message: $message}) RETURN u.id AS user_id",
        {"message": text},
    )
    assert rows == [{"user_id": authed_client.get("/api/me").json()["id"]}]
    run_query("MATCH (m:ContactMessage {message: $message}) DETACH DELETE m", {"message": text})
