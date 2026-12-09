import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response, status
from fastapi.middleware.gzip import GZipMiddleware

from app.core.config import check_required_settings
from app.core.db import close_driver, read_query
from app.core.db_schema import ensure_schema
from app.relationship_analysis import router as analysis_router
from app.auth import router as auth_router
from app.demo.routes import router as demo_router
from app.people import router as people_router
from app.relationships import router as relationships_router
from app.trees import router as trees_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    check_required_settings()  # fail now, not with 500s on the first request
    ensure_schema()  # every constraint and index (core/db_schema.py)
    yield
    close_driver()


# Every data route lives under /api, so the React app's dev proxy and any
# production reverse proxy can forward "/api/*" to the backend unchanged,
# with no path rewriting. The docs move under /api for the same reason.
API_PREFIX = "/api"

app = FastAPI(
    title="Grapht API",
    lifespan=lifespan,
    docs_url=f"{API_PREFIX}/docs",
    redoc_url=f"{API_PREFIX}/redoc",
    openapi_url=f"{API_PREFIX}/openapi.json",
)
# Compress responses over 1 KB. The graph of a 10,000-person tree is ~2.5 MB of
# repetitive JSON, which gzip shrinks several times over.
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.include_router(trees_router, prefix=API_PREFIX)
app.include_router(people_router, prefix=API_PREFIX)
app.include_router(relationships_router, prefix=API_PREFIX)
app.include_router(analysis_router, prefix=API_PREFIX)
app.include_router(auth_router, prefix=API_PREFIX)
# The demo page is a plain page, not a data route, so it stays at /demo.
app.include_router(demo_router)


logger = logging.getLogger(__name__)


# Liveness: answers as long as the server process is up. Touches nothing else.
@app.get("/")
def health_check():
    return {"status": "ok"}


# Readiness: can the app actually serve requests? Runs a trivial query, so a
# down, paused or misconfigured database shows up as 503 instead of "ok".
# This is the path the host's health check should use.
@app.get(f"{API_PREFIX}/health")
def readiness_check(response: Response):
    try:
        read_query("RETURN 1 AS ok")
    except Exception:
        # The details go to the server log only: this endpoint is public.
        logger.exception("Health check: database query failed")
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {"status": "unavailable", "database": "unreachable"}
    return {"status": "ok", "database": "ok"}
