"""One-off data fix: give every relationship without an `id` a new UUID.

Every relationship needs an id: the API returns it and uses it to edit and
delete. Data created before that rule (e.g. an old seed run) has none, which
made /relatives and relationship edits fail with a 500. New relationships
always get an id when they are created, so once this has run against a
database it has nothing left to do there.

Safe to run repeatedly: it only touches relationships with no id, and says
how many it changed.

Run from backend/: python -m seed.backfill_relationship_ids
"""

from app.core.db import run_query


def backfill_relationship_ids() -> int:
    """Give each id-less PARENT_OF / MARRIED_TO edge a UUID; returns how many."""
    [row] = run_query(
        "OPTIONAL MATCH (:Person)-[r:PARENT_OF|MARRIED_TO]->(:Person) WHERE r.id IS NULL "
        "SET r.id = randomUUID() "
        "RETURN count(r) AS fixed"
    )
    return row["fixed"]


if __name__ == "__main__":
    fixed = backfill_relationship_ids()
    print(f"Gave an id to {fixed} relationship(s)." if fixed else "Every relationship already has an id.")
