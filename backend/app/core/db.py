from typing import Callable, TypeVar

from neo4j import Driver, GraphDatabase

from app.core import config

_driver: Driver | None = None


def get_driver() -> Driver:
    global _driver
    if _driver is None:
        settings = {
            "NEO4J_URI": config.NEO4J_URI,
            "NEO4J_USERNAME": config.NEO4J_USERNAME,
            "NEO4J_PASSWORD": config.NEO4J_PASSWORD,
        }
        missing = [name for name, value in settings.items() if not value]
        if missing:
            raise RuntimeError(f"Missing Neo4j settings (set them in backend/.env): {', '.join(missing)}")
        _driver = GraphDatabase.driver(
            config.NEO4J_URI, auth=(config.NEO4J_USERNAME, config.NEO4J_PASSWORD)
        )
    return _driver


def close_driver() -> None:
    global _driver
    if _driver is not None:
        _driver.close()
        _driver = None


Run = Callable[..., list[dict]]
T = TypeVar("T")


def run_in_transaction(work: Callable[[Run], T]) -> T:
    """Run several queries as one transaction: all of them happen, or none.

    `work` gets a `run(query, params)` function, used like run_query, and
    whatever it returns is returned here. An exception inside `work` (an
    HTTPException included) rolls everything back. On a transient error
    (e.g. a deadlock) the whole of `work` is run again from the start, so it
    must not have side effects outside the database."""

    def tx_work(tx):
        def run(query: str, params: dict | None = None) -> list[dict]:
            return [record.data() for record in tx.run(query, params or {})]

        return work(run)

    # fetch_size=-1: ask for the whole result in one round trip. We load every
    # row into a list anyway, and the default (1,000 rows per round trip) cost
    # roughly 1 s per 10,000 rows against a remote AuraDB. execute_write
    # retries automatically on transient errors.
    with get_driver().session(fetch_size=-1) as session:
        return session.execute_write(tx_work)


def run_query(query: str, params: dict | None = None) -> list[dict]:
    """One query in its own transaction; returns the rows as dicts."""
    return run_in_transaction(lambda run: run(query, params))


def test_connection() -> None:
    get_driver().verify_connectivity()
    result = run_query("RETURN 1 AS n")
    print(f"Neo4j connection OK: {result}")
