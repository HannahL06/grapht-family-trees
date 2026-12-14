import math
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException
from neo4j.exceptions import ConstraintError
from pydantic import BaseModel, EmailStr, Field, StringConstraints

from app.core.db import read_query, run_in_transaction, run_query
from app.core.dependencies import get_current_user
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)

router = APIRouter()

# One rule for every place a password is chosen (register and change).
NewPassword = Annotated[str, Field(min_length=8, max_length=128)]


class UserCreate(BaseModel):
    name: Annotated[str, Field(max_length=100)]
    email: EmailStr  # a malformed address is rejected with 422 before it reaches the database
    password: NewPassword


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    # Deliberately no password/password_hash field — this is what the API is
    # allowed to send back, so leaving it out here makes it structurally
    # impossible to accidentally return a user's hash in a response.


@router.post("/auth/register", response_model=UserResponse, status_code=201)
def register(body: UserCreate):
    user = {
        "id": str(uuid.uuid4()),
        "name": body.name,
        "email": body.email.lower(),
        "password_hash": hash_password(body.password),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        run_query(
            "CREATE (u:User {id: $id, name: $name, email: $email, "
            "password_hash: $password_hash, created_at: $created_at})",
            user,
        )
    except ConstraintError:
        raise HTTPException(status_code=400, detail="Email already registered")

    return user


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


class AccessTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


# After this many wrong passwords for one email, that email has to wait.
MAX_LOGIN_ATTEMPTS = 3
LOGIN_WAIT_SECONDS = 3 * 60

# email -> (attempts, time of the last one). Kept in memory, so a restart
# clears it and each server process counts on its own; we run just one.
_login_attempts: dict[str, tuple[int, float]] = {}
_login_lock = threading.Lock()


def _count_login_attempt(email: str) -> None:
    """Count an attempt before the password is checked, so guesses sent at
    the same moment can't all slip through. Raises 429 once the limit is
    used up. A successful login clears the count."""
    with _login_lock:
        now = time.monotonic()
        # Forget old counts, which also keeps the dictionary small.
        for key, (_, last) in list(_login_attempts.items()):
            if now - last >= LOGIN_WAIT_SECONDS:
                del _login_attempts[key]

        attempts, last = _login_attempts.get(email, (0, now))
        if attempts >= MAX_LOGIN_ATTEMPTS:
            wait = math.ceil(LOGIN_WAIT_SECONDS - (now - last))
            minutes = math.ceil(wait / 60)
            raise HTTPException(
                status_code=429,
                detail=f"Too many wrong attempts. Try again in {minutes} "
                f"minute{'s' if minutes > 1 else ''}.",
                headers={"Retry-After": str(wait)},
            )
        _login_attempts[email] = (attempts + 1, now)


@router.post("/auth/login", response_model=TokenResponse)
def login(body: LoginRequest):
    email = body.email.lower()
    # Counted whether or not the account exists, so the limit reveals nothing.
    _count_login_attempt(email)
    rows = read_query(
        "MATCH (u:User {email: $email}) RETURN u.id AS id, u.password_hash AS password_hash",
        {"email": email},
    )
    # Same generic error whether the email doesn't exist or the password is
    # wrong — telling them apart would let an attacker discover which
    # emails are registered.
    invalid = HTTPException(status_code=401, detail="Invalid email or password")
    if not rows:
        raise invalid
    user = rows[0]
    if not verify_password(body.password, user["password_hash"]):
        raise invalid
    with _login_lock:
        _login_attempts.pop(email, None)

    return {
        "access_token": create_access_token(user["id"]),
        "refresh_token": create_refresh_token(user["id"]),
    }


@router.post("/auth/refresh", response_model=AccessTokenResponse)
def refresh(body: RefreshRequest):
    try:
        payload = decode_token(body.refresh_token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Refresh token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    if payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid token type")

    rows = read_query("MATCH (u:User {id: $id}) RETURN u.id AS id", {"id": payload["sub"]})
    if not rows:
        raise HTTPException(status_code=401, detail="User no longer exists")

    return {"access_token": create_access_token(payload["sub"])}


@router.post("/auth/logout")
def logout():
    # Stateless JWTs: there's nothing stored server-side to invalidate.
    # The client is responsible for discarding the token.
    return {"status": "logged out"}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: dict = Depends(get_current_user)):
    return current_user


class AccountDelete(BaseModel):
    email: str
    password: str


@router.delete("/me", status_code=204)
def delete_me(body: AccountDelete, current_user: dict = Depends(get_current_user)):
    """Permanently delete the account: every tree the user owns with everyone
    in it, their contact messages, and the user. The password is asked for
    and email again, so an unattended or stolen session can't do this."""
    params = {"user_id": current_user["id"]}
    rows = read_query("MATCH (u:User {id: $user_id}) RETURN u.password_hash AS password_hash", params)
    # 400, not 401: a 401 would make the app treat the session as expired.
    # One message for either mistake, so it doesn't say which was right.
    if (
        not rows
        or body.email.strip().lower() != current_user["email"]
        or not verify_password(body.password, rows[0]["password_hash"])
    ):
        raise HTTPException(status_code=400, detail="Email or password is incorrect")

    # One transaction, so a failure never leaves a half-deleted account.
    # People first: they are found through their tree.
    def delete_all(run):
        run(
            "MATCH (t:Tree {owner_id: $user_id}) "
            "MATCH (p:Person {tree_id: t.id}) DETACH DELETE p",
            params,
        )
        run("MATCH (t:Tree {owner_id: $user_id}) DETACH DELETE t", params)
        run("MATCH (:User {id: $user_id})-[:SENT]->(m:ContactMessage) DETACH DELETE m", params)
        run("MATCH (u:User {id: $user_id}) DETACH DELETE u", params)

    run_in_transaction(delete_all)


class AccountUpdate(BaseModel):
    # Only the fields that are sent change.
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)] | None = None
    email: EmailStr | None = None
    password: str | None = None  # the current one; needed to change the email


@router.patch("/me", response_model=UserResponse)
def update_me(body: AccountUpdate, current_user: dict = Depends(get_current_user)):
    # The email is what logs you in, so a stolen session alone mustn't change it.
    if body.email and body.email.lower() != current_user["email"]:
        rows = read_query(
            "MATCH (u:User {id: $user_id}) RETURN u.password_hash AS password_hash",
            {"user_id": current_user["id"]},
        )
        # 400, not 401: a 401 would make the app treat the session as expired.
        if not rows or not verify_password(body.password or "", rows[0]["password_hash"]):
            raise HTTPException(status_code=400, detail="Current password is incorrect")
    params = {
        "user_id": current_user["id"],
        "name": body.name,
        "email": body.email.lower() if body.email else None,
    }
    try:
        rows = run_query(
            "MATCH (u:User {id: $user_id}) "
            "SET u.name = coalesce($name, u.name), u.email = coalesce($email, u.email) "
            "RETURN u.id AS id, u.name AS name, u.email AS email",
            params,
        )
    except ConstraintError:
        raise HTTPException(status_code=400, detail="Email already registered")
    return rows[0]


class PasswordChange(BaseModel):
    current_password: str
    new_password: NewPassword


@router.post("/me/password", status_code=204)
def change_password(body: PasswordChange, current_user: dict = Depends(get_current_user)):
    """Tokens already issued stay valid until they expire (they are stateless)."""
    params = {"user_id": current_user["id"]}
    rows = read_query("MATCH (u:User {id: $user_id}) RETURN u.password_hash AS password_hash", params)
    # 400, not 401: a 401 would make the app treat the session as expired.
    if not rows or not verify_password(body.current_password, rows[0]["password_hash"]):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if body.new_password == body.current_password:
        raise HTTPException(status_code=400, detail="The new password must be different")
    run_query(
        "MATCH (u:User {id: $user_id}) SET u.password_hash = $password_hash",
        {**params, "password_hash": hash_password(body.new_password)},
    )
