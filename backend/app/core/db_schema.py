"""Every Neo4j constraint and index the app relies on, in one place.

ensure_schema() runs once at startup (main.py's lifespan). Every statement
uses IF NOT EXISTS / IF EXISTS, so running it again is a no-op.

How Neo4j uses these: a query like MATCH (t:Tree {id: $id}) has to find its
starting node. With an index on that label and property it jumps straight
to it (NodeIndexSeek in EXPLAIN/PROFILE); without one it reads every node of
that label (NodeByLabelScan). Following relationships from there needs no
index at all. A uniqueness constraint creates its own index, so it gives the
fast lookup and also makes the database refuse a duplicate value.

New indexes fill in the background: the statement returns at once, and
SHOW INDEXES says when each one is ONLINE.
"""

from app.core.db import run_query

# Looked up by a single id on almost every request, and must never repeat.
UNIQUE = [
    # Login and registration look users up by email; a duplicate email is
    # rejected by the database itself (auth.py turns that into a 400).
    ("user_email_unique", "User", "email"),
    ("user_id_unique", "User", "id"),
    # require_tree_access looks up the tree on every /trees/{tree_id}/ call.
    ("tree_id_unique", "Tree", "id"),
    # Every person route matches {id, tree_id}: the seek on id finds the one
    # node, then tree_id is checked on it.
    ("person_id_unique", "Person", "id"),
]

# Not unique: many people share a tree_id. This is what the whole-tree
# queries (the graph, the people list, member counts, deleting a tree) use.
INDEXES = [
    ("person_tree_id_index", "Person", "tree_id"),
]

# Plain indexes replaced by a uniqueness constraint above. Neo4j won't create
# the constraint while a plain index on the same label and property exists,
# so the old one is dropped first.
REPLACED_INDEXES = ["person_id_index"]


def ensure_schema() -> None:
    for name in REPLACED_INDEXES:
        run_query(f"DROP INDEX {name} IF EXISTS")
    # Names, labels and properties below are fixed strings from this file,
    # never request data: Cypher can't take them as $parameters.
    for name, label, prop in UNIQUE:
        run_query(
            f"CREATE CONSTRAINT {name} IF NOT EXISTS "
            f"FOR (n:{label}) REQUIRE n.{prop} IS UNIQUE"
        )
    for name, label, prop in INDEXES:
        run_query(f"CREATE INDEX {name} IF NOT EXISTS FOR (n:{label}) ON (n.{prop})")
