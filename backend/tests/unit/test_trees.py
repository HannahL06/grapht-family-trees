"""Tree routes that need no database: every one requires login.
"""

def test_tree_routes_require_login(client):
    """No token -> 401 on every tree-scoped route, whether or not the tree exists."""
    assert client.get("/api/trees").status_code == 401
    assert client.post("/api/trees", json={"name": "x"}).status_code == 401
    assert client.get("/api/trees/anything").status_code == 401
    assert client.get("/api/trees/anything/people").status_code == 401
    assert client.post("/api/trees/anything/people", json={"name": "x"}).status_code == 401
    assert client.get("/api/trees/anything/graph").status_code == 401
    assert client.post(
        "/api/trees/anything/relationships",
        json={"person_a_id": "a", "person_b_id": "b", "type": "PARENT_OF"},
    ).status_code == 401
