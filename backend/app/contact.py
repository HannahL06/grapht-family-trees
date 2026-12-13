"""The "Contact us" form. Only logged-in users can send.

Each message is stored and linked to its sender:

    (:User)-[:SENT]->(:ContactMessage {id, message, created_at})

The name and email are not copied: they are the sender's. Nothing is emailed,
so messages are read in the database:

    MATCH (u:User)-[:SENT]->(m:ContactMessage)
    RETURN u.name, u.email, m.message, m.created_at
    ORDER BY m.created_at DESC
"""

import uuid
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, StringConstraints

from app.core.db import run_query
from app.core.dependencies import get_current_user

router = APIRouter()


class ContactCreate(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


@router.post("/contact", status_code=201)
def create_contact_message(body: ContactCreate, current_user: dict = Depends(get_current_user)):
    run_query(
        "MATCH (u:User {id: $user_id}) "
        "CREATE (u)-[:SENT]->(:ContactMessage {id: $id, message: $message, created_at: $created_at})",
        {
            "user_id": current_user["id"],
            "id": str(uuid.uuid4()),
            "message": body.message,
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    return {"status": "received"}
