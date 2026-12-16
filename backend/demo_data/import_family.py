"""Load a family from a CSV into a new tree owned by an existing user.

Run from backend/:

    python demo_data/import_family.py --email you@example.com --tree "Denmark Royals" --database real

--database test uses the NEO4J_TEST_* settings instead. Nothing is changed if
the user does not exist or already has a tree with that name, and the whole
tree is written in one transaction, so a failure leaves nothing behind.

christian_iii_family.csv: the descendants of Christian III of Denmark born up
to 1840, with their spouses and the other parent of each child. From Wikidata
(https://www.wikidata.org), CC0, downloaded 2026-12-14.
"""

import argparse
import csv
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

from dotenv import dotenv_values

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core import config, db  # noqa: E402

CSV_FILE = Path(__file__).with_name("christian_iii_family.csv")
BATCH = 2000


def use_test_database():
    env = dotenv_values(BACKEND_DIR / ".env")
    values = {
        name: os.getenv(f"NEO4J_TEST_{name}") or env.get(f"NEO4J_TEST_{name}")
        for name in ("URI", "USERNAME", "PASSWORD")
    }
    if not all(values.values()):
        sys.exit("The NEO4J_TEST_* settings are missing from backend/.env.")
    if values["URI"] == config.NEO4J_URI or "databases.neo4j.io" in values["URI"]:
        sys.exit("NEO4J_TEST_URI looks like the real database.")
    for name, value in values.items():
        setattr(config, f"NEO4J_{name}", value)
    db.close_driver()


def year(text):
    value = int(text) if text else None
    return value if value and 1 <= value <= 2100 else None


def ancestor_loop_free(links):
    """Drop any parent link that would make someone their own ancestor (the app
    refuses those, but the source data can contain a mistake)."""
    children = {}
    for parent, child in links:
        children.setdefault(parent, []).append(child)
    state, dropped = {}, set()
    for start in list(children):
        if start in state:
            continue
        state[start] = "open"
        stack = [(start, iter(children.get(start, ())))]
        while stack:
            person, rest = stack[-1]
            child = next(rest, None)
            if child is None:
                state[person] = "done"
                stack.pop()
            elif state.get(child) == "open":
                dropped.add((person, child))
            elif child not in state:
                state[child] = "open"
                stack.append((child, iter(children.get(child, ()))))
    return [link for link in links if link not in dropped], len(dropped)


def read_family(path, tree_id):
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    ids = {row["wikidata_id"]: str(uuid.uuid4()) for row in rows}
    people = [
        {
            "id": ids[row["wikidata_id"]],
            "tree_id": tree_id,
            "name": row["name"].strip() or "Unknown",
            "gender": row["gender"] or None,
            "birth_year": year(row["birth_year"]),
            "death_year": year(row["death_year"]),
            "birth_place": row["birth_place"] or None,
            "notes": f"Source: Wikidata {row['wikidata_id']} (CC0)",
        }
        for row in rows
    ]
    parent_links = [
        (ids[row[key]], ids[row["wikidata_id"]])
        for row in rows
        for key in ("father", "mother")
        if row[key] in ids
    ]
    parent_links, dropped = ancestor_loop_free(parent_links)
    if dropped:
        print(f"Skipped {dropped} parent link(s) that made a loop in the source data.")
    parents = [{"a": a, "b": b, "id": str(uuid.uuid4())} for a, b in parent_links]

    marriages = {}
    for row in rows:
        for entry in filter(None, row["spouses"].split("|")):
            other, start, divorced = entry.split(":")
            if other in ids:
                pair = tuple(sorted((row["wikidata_id"], other)))
                marriages[pair] = (year(start), divorced == "d")
    married = [
        {"a": ids[a], "b": ids[b], "id": str(uuid.uuid4()), "year": start, "divorced": divorced}
        for (a, b), (start, divorced) in marriages.items()
    ]
    return people, parents, married


def batches(rows):
    for i in range(0, len(rows), BATCH):
        yield rows[i : i + BATCH]


def import_family(email, tree_name, path=CSV_FILE):
    users = db.read_query("MATCH (u:User {email: $email}) RETURN u.id AS id", {"email": email.lower()})
    if not users:
        sys.exit(f"No user with the email {email}. Register it in the app first.")
    owner_id = users[0]["id"]
    if db.read_query(
        "MATCH (t:Tree {owner_id: $owner_id, name: $name}) RETURN t.id AS id",
        {"owner_id": owner_id, "name": tree_name},
    ):
        sys.exit(f'{email} already has a tree called "{tree_name}". Nothing was changed.')

    tree_id = str(uuid.uuid4())
    people, parents, married = read_family(path, tree_id)
    now = datetime.now(timezone.utc).isoformat()

    def write(run):
        run(
            "CREATE (t:Tree {id: $id, name: $name, owner_id: $owner_id, "
            "created_at: $now, updated_at: $now})",
            {"id": tree_id, "name": tree_name, "owner_id": owner_id, "now": now},
        )
        for rows in batches(people):
            run("UNWIND $rows AS row CREATE (p:Person) SET p = row", {"rows": rows})
        for rows in batches(parents):
            run(
                "UNWIND $rows AS row "
                "MATCH (a:Person {id: row.a, tree_id: $tree_id}) USING INDEX a:Person(id) "
                "MATCH (b:Person {id: row.b, tree_id: $tree_id}) USING INDEX b:Person(id) "
                "CREATE (a)-[:PARENT_OF {id: row.id}]->(b)",
                {"rows": rows, "tree_id": tree_id},
            )
        for rows in batches(married):
            run(
                "UNWIND $rows AS row "
                "MATCH (a:Person {id: row.a, tree_id: $tree_id}) USING INDEX a:Person(id) "
                "MATCH (b:Person {id: row.b, tree_id: $tree_id}) USING INDEX b:Person(id) "
                "CREATE (a)-[:MARRIED_TO {id: row.id, marriage_year: row.year, "
                "divorced: row.divorced, divorce_year: null}]->(b)",
                {"rows": rows, "tree_id": tree_id},
            )

    db.run_in_transaction(write)
    print(f'Created "{tree_name}" for {email}: {len(people):,} people, '
          f"{len(parents):,} parent links, {len(married):,} marriages.")
    return tree_id


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--email", required=True, help="who will own the tree")
    parser.add_argument("--tree", required=True, help="name of the new tree")
    parser.add_argument("--database", required=True, choices=["real", "test"])
    args = parser.parse_args()
    if args.database == "test":
        use_test_database()
    try:
        import_family(args.email, args.tree)
    finally:
        db.close_driver()
