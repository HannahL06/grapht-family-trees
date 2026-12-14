"""Upper limits on typed text and years, checked on the request models."""

import pytest
from pydantic import ValidationError

from app.auth import UserCreate
from app.people import PersonCreate, PersonUpdate
from app.relationships import RelationshipUpdate
from app.trees import TreeCreate


@pytest.mark.parametrize(
    "model, data",
    [
        (PersonCreate, {"name": "x" * 201}),
        (PersonCreate, {"name": "A", "birth_year": 10**20}),
        (PersonCreate, {"name": "A", "death_year": -5}),
        (PersonUpdate, {"birth_place": "x" * 201}),
        (PersonUpdate, {"notes": "x" * 5001}),
        (RelationshipUpdate, {"marriage_year": 10**20}),
        (TreeCreate, {"name": "x" * 101}),
        (UserCreate, {"name": "x" * 101, "email": "a@example.com", "password": "long enough"}),
        (UserCreate, {"name": "A", "email": "a@example.com", "password": "x" * 129}),
    ],
)
def test_over_the_limit_is_rejected(model, data):
    with pytest.raises(ValidationError):
        model(**data)


def test_values_at_the_limit_are_accepted():
    PersonCreate(name="x" * 200, birth_year=1, death_year=2100, birth_place="x" * 200, notes="x" * 5000)
    TreeCreate(name="x" * 100)
