"""The real ancestor climb (get_ancestor_edges' APOC query) against Neo4j.

Integration tests: the climb runs inside the database, so these check the
behaviour that unit tests can only fake: the 22-generation limit, pedigree
collapse, ancestors reached at two distances, edge direction, and staying
inside one tree. The database needs APOC (NEO4J_PLUGINS='["apoc"]').

Families are written straight to the database (no users, no API) in fresh
tree ids, and deleted at the end. Person ids are "<tree_id>:<name>", so
results are mapped back to names for readable asserts.
"""

import uuid

import pytest

from app import relationship_analysis
from app.core.db import run_query

# Ada & Bram's grandchildren Eli and Ivy are first cousins who marry and
# have Uma (the same family as the unit tests). Pat is Uma's child, so must never show up
# as her ancestor.
SEED = {
    "Cora": ["Ada", "Bram"], "Dan": ["Ada", "Bram"],
    "Eli": ["Cora", "Hank"], "Ivy": ["Dan", "Gail"],
    "Uma": ["Eli", "Ivy"],
    "Pat": ["Uma"],
}

# K reaches founder G at two distances: 3 via C1 and 4 via C2.
CROSS_GENERATION = {
    "C1": ["G"], "C2": ["G"],
    "D1": ["C1"], "D2": ["C2"],
    "E2": ["D2"],
    "K": ["D1", "E2"],
}


def ladder(generations):
    """Worst-case pedigree collapse: 2**generations routes from bottom to
    x0, through only two people per generation."""
    family = {}
    for k in range(1, generations + 1):
        family[f"x{k}"] = [f"x{k - 1}", f"y{k - 1}"]
        family[f"y{k}"] = [f"x{k - 1}", f"y{k - 1}"]
    family["bottom"] = [f"x{generations}", f"y{generations}"]
    return family


def chain(length):
    """p0's parent is p1, whose parent is p2, ... up to p{length}."""
    return {f"p{i}": [f"p{i + 1}"] for i in range(length)}


@pytest.fixture(scope="module")
def build():
    """Write a {child: [parents]} family to a new tree; returns its tree id.
    Every tree made is deleted after the module's tests."""
    trees = []

    def _build(family):
        tree_id = f"climb-test-{uuid.uuid4()}"
        trees.append(tree_id)
        names = set(family) | {p for parents in family.values() for p in parents}
        run_query(
            "UNWIND $names AS name "
            "CREATE (:Person {id: $tree_id + ':' + name, tree_id: $tree_id, name: name})",
            {"names": sorted(names), "tree_id": tree_id},
        )
        run_query(
            "UNWIND $pairs AS pair "
            "MATCH (parent:Person {id: $tree_id + ':' + pair[0]}), "
            "      (child:Person {id: $tree_id + ':' + pair[1]}) "
            "CREATE (parent)-[:PARENT_OF]->(child)",
            {"pairs": [[p, c] for c, parents in family.items() for p in parents], "tree_id": tree_id},
        )
        return tree_id

    yield _build

    for tree_id in trees:
        run_query("MATCH (p:Person {tree_id: $t}) DETACH DELETE p", {"t": tree_id})


def ancestors_by_name(tree_id, name):
    """get_ancestors for one person, with ids turned back into names."""
    strip = lambda pid: pid.split(":", 1)[1]
    raw = relationship_analysis.get_ancestors(f"{tree_id}:{name}", tree_id)
    return {
        strip(pid): {d: {strip(c) for c in children} for d, children in dists.items()}
        for pid, dists in raw.items()
    }


def test_ancestors_of_uma_match_the_seed(build):
    tree = build(SEED)
    assert ancestors_by_name(tree, "Uma") == {
        "Uma": {0: set()},
        "Eli": {1: {"Uma"}}, "Ivy": {1: {"Uma"}},
        "Cora": {2: {"Eli"}}, "Hank": {2: {"Eli"}},
        "Dan": {2: {"Ivy"}}, "Gail": {2: {"Ivy"}},
        # Pedigree collapse: reached from both Cora and Dan, each edge once.
        "Ada": {3: {"Cora", "Dan"}}, "Bram": {3: {"Cora", "Dan"}},
    }


def test_climb_only_goes_up(build):
    tree = build(SEED)
    assert "Pat" not in ancestors_by_name(tree, "Uma")
    assert ancestors_by_name(tree, "Ada") == {"Ada": {0: set()}}


def test_ancestor_reached_at_two_distances_keeps_both(build):
    tree = build(CROSS_GENERATION)
    assert ancestors_by_name(tree, "K")["G"] == {3: {"C1"}, 4: {"C2"}}


def test_each_edge_is_returned_once_per_distance(build):
    tree = build(SEED)
    rows = relationship_analysis.get_ancestor_edges(f"{tree}:Uma", tree)
    assert len(rows) == len(set(rows)) == 10


def test_climb_stops_at_max_generations(build):
    tree = build(chain(30))
    ancestors = ancestors_by_name(tree, "p0")
    assert max(d for dists in ancestors.values() for d in dists) == relationship_analysis.MAX_GENERATIONS == 22
    assert "p22" in ancestors and "p23" not in ancestors


def test_heavy_pedigree_collapse_stays_small(build):
    # 2**20 routes to x0. Following routes would never finish; following
    # each edge once per distance returns 4 edges per generation.
    tree = build(ladder(20))
    rows = relationship_analysis.get_ancestor_edges(f"{tree}:bottom", tree)
    assert len(rows) == 2 + 4 * 20
    ancestors = ancestors_by_name(tree, "bottom")
    assert len(ancestors) == 1 + 2 * 21
    assert ancestors["x0"] == {21: {"x1", "y1"}}


def test_other_trees_are_ignored(build):
    tree_a = build(SEED)
    tree_b = build(SEED)
    ids = relationship_analysis.get_ancestors(f"{tree_a}:Uma", tree_a)
    assert all(pid.startswith(tree_a) for pid in ids)
    # A person id looked up under the wrong tree finds nothing.
    assert relationship_analysis.get_ancestors(f"{tree_a}:Uma", tree_b) == {f"{tree_a}:Uma": {0: set()}}
