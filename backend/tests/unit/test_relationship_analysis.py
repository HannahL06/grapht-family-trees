"""Relationship calculator tests (Tasks 3.1-3.4), written test-first.

<<<<<<< HEAD
The pure functions live in app/kinship.py; get_ancestors (the database
climb) is in app/relationship_analysis.py. No database: get_ancestors runs against a fake get_ancestor_edges built from
=======
No database: get_ancestors runs against a fake get_ancestor_edges built from
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
a plain {child: [parents]} dict, so the 3.2/3.3 functions get real ancestor
dicts without touching Neo4j. The climb itself is an APOC query, so its
behaviour (depth limit, pedigree collapse, edge direction) is tested against
a real database in tests/integration/test_relationship_analysis_integration.py.
<<<<<<< HEAD
The 3.4 endpoint tests are in tests/integration/test_relationship_path_integration.py.

Functions are looked up on their module (`kinship.find_common_ancestors`)
=======
The 3.4 endpoint tests are in tests/integration/test_relationship_path.py.

Functions are looked up on the module (`relationship_analysis.find_common_ancestors`)
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
rather than imported by name, so a not-yet-written function fails only its
own tests instead of the whole file.

Labels describe what person B is to person A: classify_relationship(1, 0)
is "parent" because B is one generation above A (B is A's parent).
"""

import pytest

<<<<<<< HEAD
from app import kinship, relationship_analysis

# --- Test families -------------------------------------------------------

# A small family with a cousin marriage: Ada & Bram's children Cora, Dan, Faye; Eli and
=======
from app import relationship_analysis

# --- Test families -------------------------------------------------------

# Mirrors the sample-fam seed: Ada & Bram's children Cora, Dan, Faye; Eli and
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
# Ivy are first cousins who marry and have Uma.
SEED = {
    "Cora": ["Ada", "Bram"], "Dan": ["Ada", "Bram"], "Faye": ["Ada", "Bram"],
    "Eli": ["Cora", "Hank"], "Mia": ["Cora", "Hank"],
    "Ivy": ["Dan", "Gail"], "Noah": ["Dan", "Gail"],
    "Oscar": ["Faye", "Ivan"],
    "Uma": ["Eli", "Ivy"],
    "Vic": ["Mia", "Quinn"],
    "Wendy": ["Noah", "Rose"],
    "Jon": [],  # unrelated
}

# Two brothers (B1, B2) marry two sisters (S1, S2): their children X and Y
# are double first cousins, sharing all four grandparents.
DOUBLE_COUSINS = {
    "B1": ["G1m", "G1f"], "B2": ["G1m", "G1f"],
    "S1": ["G2m", "G2f"], "S2": ["G2m", "G2f"],
    "X": ["B1", "S1"], "Y": ["B2", "S2"],
}

# A marriage across generations: D1 marries E2, his first cousin once
# removed. Their child K reaches founder G at two distances: 3 via C1 and
# 4 via C2. F2 is D2's sibling.
CROSS_GENERATION = {
    "C1": ["G"], "C2": ["G"],
    "D1": ["C1"], "D2": ["C2"], "F2": ["C2"],
    "E2": ["D2"],
    "K": ["D1", "E2"],
}

# Half-siblings: H1 and H2 share their mother only.
HALF_SIBLINGS = {"H1": ["Mom", "Dad1"], "H2": ["Mom", "Dad2"]}


def ladder(generations: int) -> dict[str, list[str]]:
    """Worst-case pedigree collapse: in every generation, a brother and
    sister (x_k, y_k) are both children of the couple above them. A person
    at the bottom reaches x_0 by 2**generations routes, through only two
    people per generation."""
    family = {}
    for k in range(1, generations + 1):
        family[f"x{k}"] = [f"x{k - 1}", f"y{k - 1}"]
        family[f"y{k}"] = [f"x{k - 1}", f"y{k - 1}"]
    family["bottom"] = [f"x{generations}", f"y{generations}"]
    return family


def chain(length: int) -> dict[str, list[str]]:
    """p0's parent is p1, whose parent is p2, ... up to p{length}."""
    return {f"p{i}": [f"p{i + 1}"] for i in range(length)}


def edges_like_apoc(family, person):
    """What get_ancestor_edges' APOC query returns for an in-memory family:
    every (parent, child, distance) edge, each edge once per distance, up to
    MAX_GENERATIONS. The real query's behaviour is checked against Neo4j in
    the integration tests."""
    rows, generation = [], {person}
    for distance in range(1, relationship_analysis.MAX_GENERATIONS + 1):
        level = [(parent, child, distance) for child in generation for parent in family.get(child, [])]
        if not level:
            break
        rows += level
        generation = {parent for parent, _, _ in level}
    return rows


@pytest.fixture
def fake_db(monkeypatch):
    """Point relationship_analysis.get_ancestor_edges at an in-memory family
    and record every call. Returns a function: ancestors_of(family, person)."""
    calls = []

    def ancestors_of(family, person):
<<<<<<< HEAD
        def fake_get_ancestor_edges(person_id, tree_id, run=None):
=======
        def fake_get_ancestor_edges(person_id, tree_id):
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
            calls.append(person_id)
            return edges_like_apoc(family, person_id)

        monkeypatch.setattr(relationship_analysis, "get_ancestor_edges", fake_get_ancestor_edges)
        return relationship_analysis.get_ancestors(person, "test-tree")

    ancestors_of.calls = calls
    return ancestors_of


def pairs(results):
    """Common-ancestor results as a comparable set of (id, depth_a, depth_b)."""
    return {(r["ancestor_id"], r["depth_a"], r["depth_b"]) for r in results}


# --- 3.1 get_ancestors -----------------------------------------------------

def test_ancestors_include_self_at_distance_zero(fake_db):
    assert fake_db(SEED, "Uma")["Uma"] == {0: set()}


def test_person_with_no_parents_has_only_themself(fake_db):
    assert fake_db(SEED, "Jon") == {"Jon": {0: set()}}


def test_ancestors_of_uma_match_the_seed(fake_db):
    assert fake_db(SEED, "Uma") == {
        "Uma": {0: set()},
        "Eli": {1: {"Uma"}}, "Ivy": {1: {"Uma"}},
        "Cora": {2: {"Eli"}}, "Hank": {2: {"Eli"}},
        "Dan": {2: {"Ivy"}}, "Gail": {2: {"Ivy"}},
        # Pedigree collapse: reached from both Cora and Dan.
        "Ada": {3: {"Cora", "Dan"}}, "Bram": {3: {"Cora", "Dan"}},
    }


def test_whole_climb_is_one_query(fake_db):
    fake_db(SEED, "Uma")
    assert fake_db.calls == ["Uma"]


def test_rows_are_sorted_into_the_ancestors_dict(monkeypatch):
    # Rows exactly as the APOC query returns them: Ada is reached at
    # distance 3 through two children and at distance 4 through a third.
    rows = [
        ("Eli", "Uma", 1), ("Ivy", "Uma", 1),
        ("Cora", "Eli", 2), ("Dan", "Ivy", 2), ("Bea", "Ivy", 2),
        ("Ada", "Cora", 3), ("Ada", "Dan", 3), ("Bob", "Bea", 3),
        ("Ada", "Bob", 4),
    ]
<<<<<<< HEAD
    monkeypatch.setattr(relationship_analysis, "get_ancestor_edges", lambda person_id, tree_id, run=None: rows)
=======
    monkeypatch.setattr(relationship_analysis, "get_ancestor_edges", lambda person_id, tree_id: rows)
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
    assert relationship_analysis.get_ancestors("Uma", "test-tree") == {
        "Uma": {0: set()},
        "Eli": {1: {"Uma"}}, "Ivy": {1: {"Uma"}},
        "Cora": {2: {"Eli"}}, "Dan": {2: {"Ivy"}}, "Bea": {2: {"Ivy"}},
        "Bob": {3: {"Bea"}},
        "Ada": {3: {"Cora", "Dan"}, 4: {"Bob"}},
    }


<<<<<<< HEAD
def test_ancestors_stop_on_a_parent_loop(fake_db):
    """Looped data (A is B's parent and B is A's): the climb still stops,
    B is never their own ancestor, and the loop isn't followed round again
    (A once, at distance 1, not also at 3, 5, ...). Creating a loop is
    refused (Task 3.9), but data made before that check could hold one."""
    loop = {"B": ["A"], "A": ["B"]}
    assert fake_db(loop, "B") == {"B": {0: set()}, "A": {1: {"B"}}}


def test_ancestors_stop_on_a_longer_loop(fake_db):
    # C's parent is B, B's is A, A's is C.
    loop = {"C": ["B"], "B": ["A"], "A": ["C"]}
    assert fake_db(loop, "C") == {"C": {0: set()}, "B": {1: {"C"}}, "A": {2: {"B"}}}


=======
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
# --- 3.2 find_common_ancestors ---------------------------------------------

def test_same_person_has_no_common_ancestors(fake_db):
    uma = fake_db(SEED, "Uma")
<<<<<<< HEAD
    assert kinship.find_common_ancestors(uma, uma) == []
=======
    assert relationship_analysis.find_common_ancestors(uma, uma) == []
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


def test_unrelated_people_have_no_common_ancestors(fake_db):
    uma, jon = fake_db(SEED, "Uma"), fake_db(SEED, "Jon")
<<<<<<< HEAD
    assert kinship.find_common_ancestors(uma, jon) == []


def test_child_vs_parent_is_direct_line_only(fake_db):
    # Must not also return Ada/Bram at (2, 1) as an uncle path: Eli reaches
    # them only through Cora herself, so the routes never split there.
    eli, cora = fake_db(SEED, "Eli"), fake_db(SEED, "Cora")
    assert pairs(kinship.find_common_ancestors(eli, cora)) == {("Cora", 1, 0)}
    assert pairs(kinship.find_common_ancestors(cora, eli)) == {("Cora", 0, 1)}


def test_parent_in_a_cousin_marriage_is_also_a_cousin(fake_db):
    # Eli is Uma's father, and also her mother Ivy's 1st cousin, which makes
    # him Uma's 1st cousin once removed through Ada and Bram (Uma's side
    # goes down through Dan, Eli's through Cora). Cora/Hank add nothing:
    # Uma reaches them only through Eli.
    uma, eli = fake_db(SEED, "Uma"), fake_db(SEED, "Eli")
    assert pairs(kinship.find_common_ancestors(uma, eli)) == {
        ("Eli", 1, 0), ("Ada", 3, 2), ("Bram", 3, 2),
    }
    assert pairs(kinship.find_common_ancestors(eli, uma)) == {
        ("Eli", 0, 1), ("Ada", 2, 3), ("Bram", 2, 3),
    }


def test_grandparent_in_a_cousin_marriage_is_also_a_great_aunt(fake_db):
    # Cora is Uma's grandmother through Eli, and her great-aunt through Ivy
    # (Ivy's father Dan is Cora's brother): Ada and Bram at (3, 1).
    uma, cora = fake_db(SEED, "Uma"), fake_db(SEED, "Cora")
    assert pairs(kinship.find_common_ancestors(uma, cora)) == {
        ("Cora", 2, 0), ("Ada", 3, 1), ("Bram", 3, 1),
    }
=======
    assert relationship_analysis.find_common_ancestors(uma, jon) == []


def test_child_vs_parent_is_direct_line_only(fake_db):
    # Must not also return Cora/Hank (2, 1) or Ada/Bram as uncle/aunt paths.
    uma, eli = fake_db(SEED, "Uma"), fake_db(SEED, "Eli")
    assert pairs(relationship_analysis.find_common_ancestors(uma, eli)) == {("Eli", 1, 0)}
    assert pairs(relationship_analysis.find_common_ancestors(eli, uma)) == {("Eli", 0, 1)}
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


def test_great_grandchild_vs_great_grandparent(fake_db):
    uma, ada = fake_db(SEED, "Uma"), fake_db(SEED, "Ada")
<<<<<<< HEAD
    assert pairs(kinship.find_common_ancestors(uma, ada)) == {("Ada", 3, 0)}
=======
    assert pairs(relationship_analysis.find_common_ancestors(uma, ada)) == {("Ada", 3, 0)}
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


def test_siblings_share_parents_only(fake_db):
    # Ada & Bram are also common ancestors of Eli and Mia, but only through
    # Cora, so they must not show up as an extra "1st cousin" path.
    eli, mia = fake_db(SEED, "Eli"), fake_db(SEED, "Mia")
<<<<<<< HEAD
    assert pairs(kinship.find_common_ancestors(eli, mia)) == {
=======
    assert pairs(relationship_analysis.find_common_ancestors(eli, mia)) == {
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
        ("Cora", 1, 1), ("Hank", 1, 1),
    }


def test_half_siblings_share_one_parent(fake_db):
    h1, h2 = fake_db(HALF_SIBLINGS, "H1"), fake_db(HALF_SIBLINGS, "H2")
<<<<<<< HEAD
    assert pairs(kinship.find_common_ancestors(h1, h2)) == {("Mom", 1, 1)}
=======
    assert pairs(relationship_analysis.find_common_ancestors(h1, h2)) == {("Mom", 1, 1)}
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


def test_first_cousins_share_grandparents(fake_db):
    eli, ivy = fake_db(SEED, "Eli"), fake_db(SEED, "Ivy")
<<<<<<< HEAD
    assert pairs(kinship.find_common_ancestors(eli, ivy)) == {
=======
    assert pairs(relationship_analysis.find_common_ancestors(eli, ivy)) == {
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
        ("Ada", 2, 2), ("Bram", 2, 2),
    }


def test_double_first_cousins_share_four_grandparents(fake_db):
    x, y = fake_db(DOUBLE_COUSINS, "X"), fake_db(DOUBLE_COUSINS, "Y")
<<<<<<< HEAD
    assert pairs(kinship.find_common_ancestors(x, y)) == {
=======
    assert pairs(relationship_analysis.find_common_ancestors(x, y)) == {
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
        ("G1m", 2, 2), ("G1f", 2, 2), ("G2m", 2, 2), ("G2f", 2, 2),
    }


def test_cousin_marriage_child_is_related_to_aunt_two_ways(fake_db):
    # Mia is Uma's aunt through Eli (via Cora & Hank) AND her 1st cousin once
    # removed through Ivy (via Ada & Bram). The Ada/Bram route through Eli
    # passes Cora, a closer common ancestor, so it doesn't count separately.
    uma, mia = fake_db(SEED, "Uma"), fake_db(SEED, "Mia")
<<<<<<< HEAD
    assert pairs(kinship.find_common_ancestors(uma, mia)) == {
=======
    assert pairs(relationship_analysis.find_common_ancestors(uma, mia)) == {
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
        ("Cora", 2, 1), ("Hank", 2, 1),
        ("Ada", 3, 2), ("Bram", 3, 2),
    }


def test_ancestor_at_two_distances_counts_only_independent_routes(fake_db):
    # G reaches K at 3 (via C1) and 4 (via C2). The distance-4 route runs
    # through C2, who is already a closer common ancestor with F2.
    k, f2 = fake_db(CROSS_GENERATION, "K"), fake_db(CROSS_GENERATION, "F2")
<<<<<<< HEAD
    assert pairs(kinship.find_common_ancestors(k, f2)) == {
=======
    assert pairs(relationship_analysis.find_common_ancestors(k, f2)) == {
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
        ("C2", 3, 1),  # F2 is K's great-aunt/uncle
        ("G", 3, 2),   # and K's 1st cousin once removed, via C1
    }


# --- 3.2 trace_route -------------------------------------------------------

def test_trace_route_to_self_is_empty(fake_db):
    uma = fake_db(SEED, "Uma")
<<<<<<< HEAD
    assert kinship.trace_route(uma, "Uma", 0) == (set(), 1)
=======
    assert relationship_analysis.trace_route(uma, "Uma", 0) == (set(), 1)
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


def test_trace_route_single_chain(fake_db):
    eli = fake_db(SEED, "Eli")
<<<<<<< HEAD
    assert kinship.trace_route(eli, "Ada", 2) == ({("Ada", "Cora"), ("Cora", "Eli")}, 1)
=======
    assert relationship_analysis.trace_route(eli, "Ada", 2) == ({("Ada", "Cora"), ("Cora", "Eli")}, 1)
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


def test_trace_route_parent(fake_db):
    uma = fake_db(SEED, "Uma")
<<<<<<< HEAD
    assert kinship.trace_route(uma, "Eli", 1) == ({("Eli", "Uma")}, 1)
=======
    assert relationship_analysis.trace_route(uma, "Eli", 1) == ({("Eli", "Uma")}, 1)
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


def test_trace_route_through_pedigree_collapse(fake_db):
    uma = fake_db(SEED, "Uma")
<<<<<<< HEAD
    edges, route_count = kinship.trace_route(uma, "Ada", 3)
=======
    edges, route_count = relationship_analysis.trace_route(uma, "Ada", 3)
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
    assert edges == {
        ("Ada", "Cora"), ("Cora", "Eli"), ("Eli", "Uma"),
        ("Ada", "Dan"), ("Dan", "Ivy"), ("Ivy", "Uma"),
    }
    assert route_count == 2


def test_trace_route_follows_only_the_requested_distance(fake_db):
    k = fake_db(CROSS_GENERATION, "K")
<<<<<<< HEAD
    assert kinship.trace_route(k, "G", 3) == (
        {("G", "C1"), ("C1", "D1"), ("D1", "K")}, 1,
    )
    assert kinship.trace_route(k, "G", 4) == (
=======
    assert relationship_analysis.trace_route(k, "G", 3) == (
        {("G", "C1"), ("C1", "D1"), ("D1", "K")}, 1,
    )
    assert relationship_analysis.trace_route(k, "G", 4) == (
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
        {("G", "C2"), ("C2", "D2"), ("D2", "E2"), ("E2", "K")}, 1,
    )


def test_trace_route_counts_without_listing_routes(fake_db):
    # ~1 million routes: only fast if routes are counted, not enumerated.
    bottom = fake_db(ladder(20), "bottom")
<<<<<<< HEAD
    edges, route_count = kinship.trace_route(bottom, "x0", 21)
=======
    edges, route_count = relationship_analysis.trace_route(bottom, "x0", 21)
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
    assert route_count == 2 ** 20
    # x0 -> x1, y1 (2) + four edges between each later pair of generations,
    # 1->2 ... 19->20 (19 * 4) + x20, y20 -> bottom (2). y0's own edges are
    # not on any route from x0.
    assert len(edges) == 2 + 19 * 4 + 2


def test_trace_route_first_steps_picks_one_path(fake_db):
    # Uma reaches Ada through Cora (Eli's side) and Dan (Ivy's side). Limiting
    # the first step to Dan highlights only the route through Ivy, which is
    # how the Uma/Mia "1st cousin once removed" path is drawn.
    uma = fake_db(SEED, "Uma")
<<<<<<< HEAD
    assert kinship.trace_route(uma, "Ada", 3, first_steps={"Dan"}) == (
=======
    assert relationship_analysis.trace_route(uma, "Ada", 3, first_steps={"Dan"}) == (
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
        {("Ada", "Dan"), ("Dan", "Ivy"), ("Ivy", "Uma")}, 1,
    )


def test_common_ancestor_results_say_which_children_start_each_route(fake_db):
    # For Uma vs Mia through Ada, only Uma's route through Dan splits from
    # Mia's route through Cora; Uma's route through Cora is the aunt path.
    uma, mia = fake_db(SEED, "Uma"), fake_db(SEED, "Mia")
<<<<<<< HEAD
    ada = next(r for r in kinship.find_common_ancestors(uma, mia) if r["ancestor_id"] == "Ada")
=======
    ada = next(r for r in relationship_analysis.find_common_ancestors(uma, mia) if r["ancestor_id"] == "Ada")
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
    assert ada["via_a"] == {"Dan"}
    assert ada["via_b"] == {"Cora"}


# --- 3.3 classify_relationship ---------------------------------------------

@pytest.mark.parametrize(
    "depth_a, depth_b, label",
    [
        # Direct line: B is A's ancestor...
        (1, 0, "parent"),
        (2, 0, "grandparent"),
        (3, 0, "great-grandparent"),
        (4, 0, "2nd great-grandparent"),
        # ...or A's descendant.
        (0, 1, "child"),
        (0, 2, "grandchild"),
        (0, 3, "great-grandchild"),
        (0, 4, "2nd great-grandchild"),
        # Siblings, aunts/uncles, nieces/nephews.
        (1, 1, "sibling"),
        (2, 1, "aunt/uncle"),
        (1, 2, "niece/nephew"),
        (3, 1, "great-aunt/uncle"),
        (1, 3, "great-niece/nephew"),
        (4, 1, "2nd great-aunt/uncle"),
        # Cousins.
        (2, 2, "1st cousin"),
        (3, 3, "2nd cousin"),
        (4, 4, "3rd cousin"),
        (5, 5, "4th cousin"),
        (12, 12, "11th cousin"),
        (13, 13, "12th cousin"),
        (22, 22, "21st cousin"),
        # Removed: symmetric, the same label whichever side is deeper.
        (3, 2, "1st cousin once removed"),
        (2, 3, "1st cousin once removed"),
        (4, 3, "2nd cousin once removed"),
        (4, 2, "1st cousin twice removed"),
        (5, 2, "1st cousin 3 times removed"),
        (6, 4, "3rd cousin twice removed"),
    ],
)
def test_classify_relationship(depth_a, depth_b, label):
<<<<<<< HEAD
    assert kinship.classify_relationship(depth_a, depth_b) == label
=======
    assert relationship_analysis.classify_relationship(depth_a, depth_b) == label
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


def test_classify_same_person_is_an_error():
    with pytest.raises(ValueError):
<<<<<<< HEAD
        kinship.classify_relationship(0, 0)
=======
        relationship_analysis.classify_relationship(0, 0)
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


# --- 3.3 specific_label: gendered labels from the person's stored gender ----

@pytest.mark.parametrize(
    "label, gender, expected",
    [
        ("parent", "male", "father"),
        ("parent", "female", "mother"),
        ("child", "male", "son"),
        ("child", "female", "daughter"),
        ("grandparent", "male", "grandfather"),
        ("great-grandparent", "female", "great-grandmother"),
        ("2nd great-grandparent", "male", "2nd great-grandfather"),
        ("2nd great-grandchild", "female", "2nd great-granddaughter"),
        ("sibling", "male", "brother"),
        ("sibling", "female", "sister"),
        ("aunt/uncle", "female", "aunt"),
        ("great-aunt/uncle", "male", "great-uncle"),
        ("niece/nephew", "female", "niece"),
        ("2nd great-niece/nephew", "male", "2nd great-nephew"),
        # Cousins have no gendered form.
        ("1st cousin", "male", "1st cousin"),
        ("2nd cousin once removed", "female", "2nd cousin once removed"),
    ],
)
def test_specific_label_uses_gender(label, gender, expected):
<<<<<<< HEAD
    assert kinship.specific_label(label, {"gender": gender}) == expected
=======
    assert relationship_analysis.specific_label(label, {"gender": gender}) == expected
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5


@pytest.mark.parametrize(
    "person",
    [
        {"gender": None},       # cleared in the edit form
        {},                     # no gender key at all
        {"gender": "Female"},   # unexpected value
    ],
)
def test_specific_label_falls_back_to_neutral(person):
<<<<<<< HEAD
    assert kinship.specific_label("parent", person) == "parent"
    assert kinship.specific_label("great-aunt/uncle", person) == "great-aunt/uncle"
=======
    assert relationship_analysis.specific_label("parent", person) == "parent"
    assert relationship_analysis.specific_label("great-aunt/uncle", person) == "great-aunt/uncle"
>>>>>>> 14983e5c0b30b29c133af6d3b2e09af1ddd9fbf5
