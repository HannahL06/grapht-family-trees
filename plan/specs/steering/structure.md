# Project Structure

Expected directory layout once the project is fully built out. The backend is organized **by feature**, one file per feature: routes, request/response validation, and Cypher all live together. No router/service/repository split — that was considered and deliberately dropped as unnecessary ceremony for a solo project at this scale; revisit only if access-control logic (Phase 3) turns out to need a shared place to live across many routes.

```
grapht/
├── backend/
│   ├── app/
│   │   ├── main.py                   # FastAPI app, feature registration, startup (constraints/indexes)
│   │   ├── core/
│   │   │   ├── config.py             # Loads env vars (.env) into one settings object
│   │   │   ├── db.py                 # Neo4j driver, run_query and run_in_transaction helpers
│   │   │   ├── db_schema.py          # Every constraint and index, created at startup
│   │   │   ├── security.py           # Password hashing (pwdlib/Argon2id), JWT create/verify (PyJWT)
│   │   │   └── dependencies.py       # get_current_user, tree access checks
│   │   ├── auth.py                   # /auth/*: schemas, routes, and Cypher together
│   │   ├── trees.py                  # /trees/*
│   │   ├── access.py                 # /trees/{id}/access/* (sharing, roles)
│   │   ├── people.py                 # /trees/{id}/people/*
│   │   ├── relationships.py          # /trees/{id}/relationships/*
│   │   └── relationship_analysis.py         # /trees/{id}/graph, /relatives, /relationship-path
│   │                                 #   contains get_ancestors/find_common_ancestors/classify_relationship
│   │                                 #   as plain functions — they take plain data in and out, so tests can
│   │                                 #   call them directly with no database, even though the file also
│   │                                 #   has route functions that do touch the database.
│   ├── tests/                        # see "Tests" below
│   │   ├── unit/                     # plain `pytest`: no database, seconds
│   │   │   ├── conftest.py           # no-database guard, client, tree_client
│   │   │   ├── test_security.py      # core/security.py: tokens, password hashing
│   │   │   ├── test_auth.py          # token rejections on /me, /refresh, /logout
│   │   │   ├── test_trees.py         # login required on every tree route
│   │   │   ├── test_people.py        # people request validation
│   │   │   ├── test_relationships.py # relationship create validation
│   │   │   ├── test_relationship_analysis.py  # relationship_analysis.py pure functions (3.1-3.3)
│   │   │   └── test_app.py           # health check, /demo
│   │   └── integration/              # `pytest tests/integration`: separate test database
│   │       ├── conftest.py           # test-DB settings + safety check, shared users
│   │       ├── test_auth_integration.py
│   │       ├── test_trees_integration.py
│   │       ├── test_people_integration.py
│   │       ├── test_relationships_integration.py
│   │       ├── test_relationship_analysis_integration.py  # real ancestor climb (APOC), graph
│   │       ├── test_relationship_path_integration.py  # 3.4 endpoint
│   │       └── test_seed_integration.py               # seed script runs cleanly
│   ├── seed/
│   │   └── seed.py                   # Seed script: creates test data in AuraDB
│   ├── .env                          # Secrets — NOT committed
│   ├── .env.example                  # Template showing required env vars — committed
│   ├── requirements.txt              # Runtime packages, pinned (what production installs)
│   └── requirements-dev.txt          # requirements.txt + test tools (local dev, CI)
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   │   ├── client.js             # Axios instance with base URL + auth header
│   │   │   ├── auth.js               # register, login, logout API calls
│   │   │   ├── trees.js              # tree CRUD API calls
│   │   │   ├── people.js             # people API calls (list, get, relatives, edit)
│   │   │   ├── relationships.js      # create / edit / delete relationship API calls
│   │   │   └── analysis.js           # graph fetch, relationship-path API calls
│   │   ├── components/
│   │   │   ├── ui/                   # the only place with long Tailwind class lists:
│   │   │   │                         #   Button, PillToggle, Card, TextField, NavTab,
│   │   │   │                         #   AppHeader, AppShell, icons
│   │   │   ├── TreeGraph.jsx         # Sigma.js + graphology wrapper component
│   │   │   └── ...                   # feature components (member form, add-relative bar, details card)
│   │   ├── pages/
│   │   │   ├── LandingPage.jsx
│   │   │   ├── LoginPage.jsx
│   │   │   ├── RegisterPage.jsx
│   │   │   ├── TreesPage.jsx         # Card grid + New tree
│   │   │   ├── TreeView.jsx          # Left pane + graph canvas + details card
│   │   │   ├── MembersPage.jsx       # Table of the current tree's people
│   │   │   ├── MemberPage.jsx        # One person: details + family links
│   │   │   └── Styleguide.jsx        # Dev-only: every ui/ component in both themes
│   │   ├── **/*.test.js              # Vitest unit tests, next to the file they test
│   │   │                             #   (api/client.test.js, graph/build.test.js, ...)
│   │   ├── theme.js                  # data-theme toggle, saved choice, token reader for Sigma
│   │   ├── index.css                 # Tailwind import + design tokens (light / dark)
│   │   ├── App.jsx                   # Router setup
│   │   └── main.jsx                  # Entry point
│   ├── e2e/
│   │   └── critical-flow.spec.js     # Playwright end-to-end test (Task 5.5)
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
├── plan/
│   ├── original-spec.md              # Original spec — do not edit, kept as history
│   └── specs/
│       ├── steering/
│       │   ├── product.md
│       │   ├── tech.md
│       │   └── structure.md
│       ├── requirements.md
│       ├── design.md
│       ├── tasks.md
│       └── schedule.md
└── README.md
```

## Feature-file rules (backend)
- Each feature file (`trees.py`, `people.py`, `relationships.py`, `auth.py`, `access.py`, `relationship_analysis.py`) contains its own Pydantic schemas, its FastAPI route functions, and the Cypher it needs, in that one file.
- All Cypher is fully parameterized — no string interpolation. Every tree-scoped query takes `tree_id` (see "Tree isolation" in `design.md`).
- Shared infrastructure stays in `core/`: the Neo4j driver (`db.py`), constraints and indexes (`db_schema.py`: add any new one there, not in a feature file), settings (`config.py`), password/JWT helpers (`security.py`), and FastAPI dependencies (`dependencies.py`). Feature files import from `core/`, not the other way around.
- `relationship_analysis.py` keeps its relationship-classification functions as plain functions that take and return plain data (dicts, lists) with no database calls inside them — not a separate file, just written so tests can call them directly without touching Neo4j.

## Tests
- **Unit or integration:** a test needs the database only if the behaviour it checks lives in Cypher (a `MERGE`, a tree-isolation `WHERE`, a cascade delete). Anything rejected before a query runs (login checks, request validation) and every pure function is a unit test. Faking the database for Cypher behaviour would test the fake, not the query.
- **Backend files mirror the feature files:** each feature gets `tests/unit/test_<feature>.py` and, if it touches the database, `tests/integration/test_<feature>_integration.py`. The `_integration` suffix keeps file names unique across the two folders (pytest requires that) and shows the suite at a glance.
- **Unit tests never reach Neo4j:** `tests/unit/conftest.py` switches the database off, so a test that reaches a query fails instead of calling it. Route tests that need tree access replace the access check with `app.dependency_overrides`.
- **Integration tests never touch real data:** they run against a separate test database (a local Neo4j in Docker; a throwaway service container in CI), configured with `NEO4J_TEST_*` settings, and refuse to run if those point at the real database.
- **Frontend:** Vitest unit tests sit next to the file they test (`*.test.js`); Playwright end-to-end tests live in `frontend/e2e/` so Vitest doesn't pick them up.
- **Running them:** `pytest` (backend unit, every change), `pytest tests/integration` (backend integration: locally when touching Cypher, and in CI on every pull request), `npm test` (frontend unit), `npx playwright test` (end-to-end).

## Notes
- Backend and frontend are separate — frontend calls backend via REST
- Auditing for injection and tree isolation means reading these feature files (there's nowhere else Cypher could be)
- `.env` is always in `.gitignore`
- Seed script lives in `backend/seed/` and runs against AuraDB via `core/db.py`
