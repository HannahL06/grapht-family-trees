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
