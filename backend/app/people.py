import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints, field_validator

from app.core.db import read_query, run_query
from app.core.dependencies import require_tree_access
from app.trees import touch_tree

# Every route here is under /trees/{tree_id}/..., so the access check is
# attached to the whole router: no route in this file can forget it.
router = APIRouter(dependencies=[Depends(require_tree_access)])


# Optional; anything else is rejected with a 422 before it reaches the database.
Gender = Literal["male", "female"]

# Required and never blank: surrounding spaces are trimmed, and what is left
# must be at least one character, or the request is a 422.
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]

# Upper limits on what is typed, so one request can't store a huge text or a
# number the database can't hold. Responses don't check them.
Year = Annotated[int, Field(ge=1, le=2100)]
Place = Annotated[str, Field(max_length=200)]
Notes = Annotated[str, Field(max_length=5000)]


class PersonCreate(BaseModel):
    name: Name
    gender: Gender | None = None
    birth_year: Year | None = None
    death_year: Year | None = None
    birth_place: Place | None = None
    notes: Notes | None = None


class PersonUpdate(BaseModel):
    # Leaving name out keeps it; sending null is rejected, because a person
    # always has a name (unlike the fields below, where null clears them).
    name: Name | None = None
    gender: Gender | None = None  # null clears it
    birth_year: Year | None = None
    death_year: Year | None = None
    birth_place: Place | None = None
    notes: Notes | None = None

    # Runs only when name is sent (the default None is not validated), so
    # this catches exactly an explicit `"name": null`.
    @field_validator("name")
    @classmethod
    def name_not_null(cls, value):
        if value is None:
            raise ValueError("name cannot be null")
        return value


class PersonResponse(BaseModel):
    id: str
    tree_id: str
    name: str
    gender: Gender | None = None
    birth_year: int | None = None
    death_year: int | None = None
    birth_place: str | None = None
    notes: str | None = None


# Every stored field of a person, as PersonResponse expects them.
PERSON_FIELDS = (
    "p.id AS id, p.tree_id AS tree_id, p.name AS name, p.gender AS gender, "
    "p.birth_year AS birth_year, p.death_year AS death_year, "
    "p.birth_place AS birth_place, p.notes AS notes"
)


def fetch_people(tree_id: str, person_ids: list[str]) -> dict[str, dict]:
    """The given people, {id: person}, in one query; 404 unless every one of
    them is in this tree. Matching on tree_id is what stops a person id from
    another tree being used through this one (see design.md, Tree isolation).
    The one place routes check "these people are in this tree"."""
    rows = read_query(
        f"MATCH (p:Person {{tree_id: $tree_id}}) WHERE p.id IN $ids RETURN {PERSON_FIELDS}",
        {"tree_id": tree_id, "ids": list(person_ids)},
    )
    people = {row["id"]: row for row in rows}
    if any(person_id not in people for person_id in person_ids):
        raise HTTPException(status_code=404, detail="Person not found")
    return people


def fetch_person(tree_id: str, person_id: str) -> dict:
    """One person in this tree; 404 if missing or in another tree."""
    return fetch_people(tree_id, [person_id])[person_id]


@router.post("/trees/{tree_id}/people", response_model=PersonResponse)
def create_person_in_tree(tree_id: str, body: PersonCreate):
    person = {
        "id": str(uuid.uuid4()),
        "tree_id": tree_id,
        "name": body.name,
        "gender": body.gender,
        "birth_year": body.birth_year,
        "death_year": body.death_year,
        "birth_place": body.birth_place,
        "notes": body.notes,
    }
    run_query(
        "CREATE (p:Person {id: $id, tree_id: $tree_id, name: $name, gender: $gender, "
        "birth_year: $birth_year, death_year: $death_year, "
        "birth_place: $birth_place, notes: $notes})",
        person,
    )
    touch_tree(tree_id)
    return person


class PersonListItem(PersonResponse):
    # Years of every marriage with a known year (a person can have several).
    marriage_years: list[int] = []


@router.get("/trees/{tree_id}/people", response_model=list[PersonListItem])
def list_people_in_tree(tree_id: str, search: str | None = None):
    # `$search IS NULL OR ...` keeps one query for both the plain list and
    # the search; the search text is still a parameter, never concatenated.
    rows = read_query(
        "MATCH (p:Person {tree_id: $tree_id}) "
        "WHERE $search IS NULL OR toLower(p.name) CONTAINS toLower($search) "
        "OPTIONAL MATCH (p)-[m:MARRIED_TO]-(:Person {tree_id: $tree_id}) "
        "WITH p, [y IN collect(m.marriage_year) WHERE y IS NOT NULL] AS marriage_years "
        "RETURN p.id AS id, p.tree_id AS tree_id, p.name AS name, p.gender AS gender, "
        "p.birth_year AS birth_year, p.death_year AS death_year, "
        "p.birth_place AS birth_place, p.notes AS notes, "
        "marriage_years "
        "ORDER BY p.name",
        {"tree_id": tree_id, "search": search or None},
    )
    for row in rows:
        row["marriage_years"].sort()
    return rows


class RelativeRef(BaseModel):
    id: str
    name: str


class SpouseRef(RelativeRef):
    marriage_year: int | None = None
    divorced: bool = False
    divorce_year: int | None = None
    relationship_id: str


class RelativesResponse(BaseModel):
    # The person themself too, so a page needs one call, not two.
    person: PersonResponse
    parents: list[RelativeRef]
    spouses: list[SpouseRef]
    children: list[RelativeRef]


@router.get("/trees/{tree_id}/people/{person_id}/relatives", response_model=RelativesResponse)
def get_relatives(tree_id: str, person_id: str):
    person = fetch_person(tree_id, person_id)  # 404 if missing / other tree
    params = {"person_id": person_id, "tree_id": tree_id}
    parents = read_query(
        "MATCH (x:Person {tree_id: $tree_id})-[:PARENT_OF]->(:Person {id: $person_id, tree_id: $tree_id}) "
        "RETURN x.id AS id, x.name AS name ORDER BY x.name",
        params,
    )
    children = read_query(
        "MATCH (:Person {id: $person_id, tree_id: $tree_id})-[:PARENT_OF]->(x:Person {tree_id: $tree_id}) "
        "RETURN x.id AS id, x.name AS name ORDER BY x.name",
        params,
    )
    spouses = read_query(
        "MATCH (:Person {id: $person_id, tree_id: $tree_id})-[r:MARRIED_TO]-(x:Person {tree_id: $tree_id}) "
        "RETURN x.id AS id, x.name AS name, r.marriage_year AS marriage_year, "
        "coalesce(r.divorced, false) AS divorced, r.divorce_year AS divorce_year, "
        "r.id AS relationship_id ORDER BY x.name",
        params,
    )
    return {"person": person, "parents": parents, "spouses": spouses, "children": children}


@router.get("/trees/{tree_id}/people/{person_id}", response_model=PersonResponse)
def get_person_in_tree(tree_id: str, person_id: str):
    return fetch_person(tree_id, person_id)


@router.patch("/trees/{tree_id}/people/{person_id}", response_model=PersonResponse)
def update_person_in_tree(tree_id: str, person_id: str, body: PersonUpdate):
    existing = fetch_person(tree_id, person_id)  # 404 if missing
    updates = body.model_dump(exclude_unset=True)
    if updates:
        # NOT a Cypher injection risk, despite the f-string: `updates.keys()`
        # can only be field names from PersonUpdate (name/birth_year/etc.) —
        # a fixed set defined by the schema above, never raw request text.
        # Every VALUE is still a real parameter ($name, $birth_year, ...).
        set_clause = ", ".join(f"p.{field} = ${field}" for field in updates)
        run_query(
            f"MATCH (p:Person {{id: $person_id, tree_id: $tree_id}}) SET {set_clause}",
            {"person_id": person_id, "tree_id": tree_id, **updates},
        )
        touch_tree(tree_id)
        existing.update(updates)
    return existing


@router.delete("/trees/{tree_id}/people/{person_id}", status_code=204)
def delete_person_in_tree(tree_id: str, person_id: str):
    fetch_person(tree_id, person_id)  # 404 if missing
    run_query(
        "MATCH (p:Person {id: $person_id, tree_id: $tree_id}) DETACH DELETE p",
        {"person_id": person_id, "tree_id": tree_id},
    )
    touch_tree(tree_id)
