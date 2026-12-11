import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]

# Local development reads backend/.env (see backend/.env.example). Real
# environment variables always win, which is how hosts supply secrets in
# production, where there is no .env file.
load_dotenv(BACKEND_DIR / ".env")

NEO4J_URI = os.getenv("NEO4J_URI")
NEO4J_USERNAME = os.getenv("NEO4J_USERNAME")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD")
JWT_SECRET = os.getenv("JWT_SECRET")

# Every setting the app can't work without. Without this check a missing one
# only shows up later as 500s: the database settings on the first query,
# JWT_SECRET on the first login.
REQUIRED_SETTINGS = ["NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD", "JWT_SECRET"]


def check_required_settings() -> None:
    """Raise if any required setting is missing or empty. Called first thing
    at startup (main.py's lifespan), so a misconfigured server refuses to
    start, and on a host the deploy fails, instead of going live broken."""
    missing = [name for name in REQUIRED_SETTINGS if not globals()[name]]
    if missing:
        raise RuntimeError(
            f"Missing required settings: {', '.join(missing)}. Set them as environment "
            "variables, or in backend/.env for local development (see backend/.env.example)."
        )
