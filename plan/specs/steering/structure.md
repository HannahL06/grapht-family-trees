# Project Structure

The current layout. Items marked *(planned)* don't exist yet. The backend is organized **by feature**, one file per feature: routes, request/response validation, and Cypher all live together. No router/service/repository split — that was considered and deliberately dropped as unnecessary ceremony for a solo project at this scale; revisit only if access-control logic (Phase 3) turns out to need a shared place to live across many routes.

```
grapht/
├── .github/workflows/ci.yml          # CI: backend unit + integration tests, frontend lint + build
├── backend/
│   ├── app/
│   │   ├── main.py                   # FastAPI app, feature registration, startup (settings check, schema)
│   │   ├── core/
│   │   │   ├── config.py             # Loads env vars (.env); checks required settings at startup
│   │   │   ├── db.py                 # Neo4j driver; run_query (writes), read_query (reads), run_in_transaction
│   │   │   ├── db_schema.py          # Every constraint and index, created at startup
│   │   │   ├── security.py           # Password hashing (pwdlib/Argon2id), JWT create/verify (PyJWT)
│   │   │   └── dependencies.py       # get_current_user, tree access check
│   │   ├── auth.py                   # /auth/*, /me: schemas, routes, and Cypher together
│   │   ├── trees.py                  # /trees/*, including /trees/{id}/graph (the whole tree for the renderer)
│   │   ├── people.py                 # /trees/{id}/people/*, /relatives; fetch_people (the "in this tree" check)
│   │   ├── relationships.py          # /trees/{id}/relationships/* (parent-loop and two-parent checks)
│   │   ├── relationship_analysis.py  # /trees/{id}/relationship-path, and get_ancestors (the APOC climb)
│   │   ├── kinship.py                # The relationship algorithm: plain functions, no database
│   │   │                             #   (find_common_ancestors, trace_route, classify_relationship, labels)
│   │   └── access.py                 # (planned, Phase 3) /trees/{id}/access/* (sharing, roles)
│   ├── tests/                        # see "Tests" below
│   │   ├── unit/                     # plain `pytest`: no database, seconds
│   │   │   ├── conftest.py           # no-database guard, client, tree_client
│   │   │   ├── test_app.py           # health checks, required-settings check at startup
│   │   │   ├── test_auth.py          # token rejections on /me, /refresh, /logout
│   │   │   ├── test_trees.py         # login required on every tree route
│   │   │   ├── test_people.py        # people request validation
│   │   │   ├── test_relationships.py # relationship create validation
│   │   │   └── test_relationship_analysis.py  # kinship.py and get_ancestors on fake data (3.1-3.3)
│   │   └── integration/              # `pytest tests/integration`: separate test database
│   │       ├── conftest.py           # test-DB settings + safety check, clients, tree_ids
│   │       ├── helpers.py            # add_person, marry, add_parent, ...
│   │       ├── test_app_integration.py
│   │       ├── test_auth_integration.py
│   │       ├── test_trees_integration.py
│   │       ├── test_people_integration.py
│   │       ├── test_relationships_integration.py
│   │       ├── test_relationship_analysis_integration.py  # real ancestor climb (APOC)
│   │       └── test_relationship_path_integration.py  # 3.4 endpoint
│   ├── .env                          # Secrets — NOT committed
│   ├── .env.example                  # Template showing required env vars — committed
│   ├── requirements.txt              # Runtime packages, pinned (what production installs)
│   └── requirements-dev.txt          # requirements.txt + test tools (local dev, CI)
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   │   ├── client.js             # Axios instance: base URL, auth header, token refresh on 401
│   │   │   ├── auth.js               # register, login, logout API calls
│   │   │   ├── trees.js              # tree API calls
│   │   │   ├── people.js             # people API calls (list, relatives, create, edit, delete)
│   │   │   ├── relationships.js      # create / edit relationship API calls
│   │   │   └── graph.js              # the whole tree for the graph view
│   │   ├── components/
│   │   │   ├── ui/                   # the only place with long Tailwind class lists:
│   │   │   │                         #   Button, PillToggle, Card, TextField, NavTab,
│   │   │   │                         #   AppHeader, AppShell, Dialog, icons, ...
│   │   │   ├── graph/                # everything drawn on the tree canvas
│   │   │   │   ├── TreeGraph.jsx     # Sigma.js + graphology wrapper component
│   │   │   │   ├── FocusBar.jsx      # Large tree, Tree view: Back, trail, generations, Fit all
│   │   │   │   ├── FocusChips.jsx    # "↑ 12" / "↓ 57": family out of view, click to re-center
│   │   │   │   └── BubbleMap.jsx       # Large tree, Graph view: nested bubbles and people
│   │   │   ├── TreeToolbar.jsx       # Tree page top bar: name, search, Graph/Tree switch
│   │   │   ├── MemberCard.jsx        # Details card beside the selected person
│   │   │   ├── MemberFormDialog.jsx  # Add / edit a member, add a relative
│   │   │   ├── ConfirmDeleteDialog.jsx
│   │   │   └── ProtectedRoute.jsx    # Sends logged-out visitors to /login
│   │   ├── graph/
│   │   │   ├── build.js              # API data -> graphology graph, colors
│   │   │   ├── layouts.js            # Force and tree layouts
│   │   │   ├── sizing.js             # Circle sizes, overlap, camera framing
│   │   │   ├── focus.js              # Who is in the focus window (plain functions)
│   │   │   └── clusters.js           # Nested groups of a large tree and their map positions (plain functions)
│   │   ├── hooks/
│   │   │   └── useFocusWindow.js     # Focused person (in the URL), trail, generations
│   │   ├── pages/
│   │   │   ├── LandingPage.jsx
│   │   │   ├── LoginPage.jsx
│   │   │   ├── RegisterPage.jsx
│   │   │   ├── TreesPage.jsx         # Card grid + New tree
│   │   │   ├── TreeView.jsx          # Top bar + graph canvas + details card
│   │   │   ├── MembersPage.jsx       # Table of the current tree's people
│   │   │   ├── MemberPage.jsx        # One person: details + family links
│   │   │   ├── SettingsPage.jsx      # Account, log out, theme
│   │   │   └── Styleguide.jsx        # Dev-only: every ui/ component in both themes
│   │   ├── **/*.test.js              # (planned) Vitest unit tests, next to the file they test
│   │   ├── theme.js                  # ThemeProvider (one shared theme), token reader for Sigma
│   │   ├── index.css                 # Tailwind import + design tokens (light / dark)
│   │   ├── App.jsx                   # Theme provider + router setup
│   │   └── main.jsx                  # Entry point
│   ├── e2e/                          # (planned, Task 5.5) Playwright end-to-end tests
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
├── plan/
│   ├── original-spec.md              # Original spec — do not edit, kept as history
│   ├── deployment-research.md
│   └── specs/
│       ├── steering/
│       │   ├── product.md
│       │   ├── tech.md
│       │   └── structure.md
│       ├── requirements.md
│       ├── design.md
│       ├── tasks.md
│       └── schedule.md
├── render.yaml                       # Records the Render settings (not a live Blueprint)
└── README.md
```

## Feature-file rules (backend)
- Each feature file (`trees.py`, `people.py`, `relationships.py`, `auth.py`, `relationship_analysis.py`, and `access.py` once it exists) contains its own Pydantic schemas, its FastAPI route functions, and the Cypher it needs, in that one file.
- All Cypher is fully parameterized — no string interpolation. Every tree-scoped query takes `tree_id` (see "Tree isolation" in `design.md`).
- Shared infrastructure stays in `core/`: the Neo4j driver (`db.py`), constraints and indexes (`db_schema.py`: add any new one there, not in a feature file), settings (`config.py`), password/JWT helpers (`security.py`), and FastAPI dependencies (`dependencies.py`). Feature files import from `core/`, not the other way around.
- The relationship algorithm lives in `kinship.py`: plain functions that take and return plain data (dicts, lists), with no database calls and no routes, so tests call them directly without touching Neo4j. `relationship_analysis.py` fetches ancestors from Neo4j and serves the endpoint.
- "These people are in this tree" is checked in one place, `people.fetch_people` / `fetch_person` (404 otherwise). The exception is relationship creation, which checks inside its own locked transaction.

## Tests
- **Unit or integration:** a test needs the database only if the behaviour it checks lives in Cypher (a `MERGE`, a tree-isolation `WHERE`, a cascade delete). Anything rejected before a query runs (login checks, request validation) and every pure function is a unit test. Faking the database for Cypher behaviour would test the fake, not the query.
- **Backend files mirror the feature files:** each feature gets `tests/unit/test_<feature>.py` and, if it touches the database, `tests/integration/test_<feature>_integration.py`. The `_integration` suffix keeps file names unique across the two folders (pytest requires that) and shows the suite at a glance.
- **Unit tests never reach Neo4j:** `tests/unit/conftest.py` switches the database off, so a test that reaches a query fails instead of calling it. Route tests that need tree access replace the access check with `app.dependency_overrides`.
- **Integration tests never touch real data:** they run against a separate test database (a local Neo4j in Docker; a throwaway service container in CI), configured with `NEO4J_TEST_*` settings, and refuse to run if those point at the real database.
- **Frontend (planned):** Vitest unit tests will sit next to the file they test (`*.test.js`); Playwright end-to-end tests in `frontend/e2e/` so Vitest doesn't pick them up. For now CI runs the frontend's lint and build.
- **Running them:** `pytest` (backend unit, every change), `pytest tests/integration` (backend integration: locally when touching Cypher, and in CI on every pull request), `npm run lint` and `npm run build` (frontend, also in CI); later `npm test` (frontend unit) and `npx playwright test` (end-to-end).

## Notes
- Backend and frontend are separate — frontend calls backend via REST
- Auditing for injection and tree isolation means reading these feature files (there's nowhere else Cypher could be)
- `.env` is always in `.gitignore`
