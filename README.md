# Grapht

Grapht is a web app for building, exploring and analysing **large, dense family trees**.

Most family tree tools assume a tidy, branching tree. Real families aren't tidy: cousins marry cousins, the same ancestor shows up on both sides, and people have several partners. Grapht stores a family as a **graph**, so these tangled structures are handled naturally instead of being squeezed into a strict tree.

![Grapht graph view, showing a family as connected nodes with a details card for the selected person](docs/images/graph-view.png)

## The goal

- **Large, dense families.** Built for trees of 2,500+ people across up to ~20 generations (about 500 years), where relatives are connected in many overlapping ways.
- **Map multiple relationship paths.** Two people in an intermarried family can be related in several ways at once (for example, both second cousins *and* third cousins). Grapht is designed to find **every** distinct path between two people, not just the shortest one.
- **Usable, scalable and private.** A UI a real person can navigate, graph rendering that stays smooth on big trees, and per-tree access control with secure login.

Grapht is a thesis project demonstrating that graph databases model genealogical data more naturally and efficiently than relational ones, especially for relationship-path analysis.

## How it works

- Each **person** is a node. Each **relationship** is a typed edge: `PARENT_OF` (parent to child) or `MARRIED_TO` (partners).
- There is no separate "family" node. Everything is a direct person-to-person link.
- To find how two people are related, the backend walks up the `PARENT_OF` edges from each person, finds their common ancestors, and labels each path ("sibling", "1st cousin", "2nd cousin once removed", and so on). Every distinct path is reported: in a cousin marriage, the same person can be someone's grandmother and great-aunt at once.
- A person has at most two parents (`PARENT_OF` is biological parentage), and nobody can be linked as their own ancestor.

## Features

**Working now**
- User accounts with JWT login
- Multiple trees per user, with each tree's data kept isolated
- Add, edit and delete people, with optional fields for sparse historical data (gender, birth and death year, birthplace, notes)
- Parent-child and marriage relationships (with marriage and divorce years)
- Two views of a tree, switchable with a Graph/Tree toggle: a force-directed graph, and a traditional top-down family tree layout
- Interactive graph with a details card for the selected person, and search
- Members page (a searchable table of everyone in the tree) and a page for each member, showing their details and family
- Landing page and settings page
- Light and dark themes
- Relationship-path finder (backend): `GET /api/trees/{id}/relationship-path` returns every path between two people, each with its label, common ancestor and the links to highlight
- CI on GitHub Actions (backend unit and integration tests, frontend lint and build) and deployment on Render

**In progress / planned**
- The relationship calculator's screen in the app (the button is in place but not active yet)
- Sharing trees with other users (editor or viewer roles); for now a tree is visible only to its owner
- Further ideas (custom fields, bulk add, GEDCOM import, voice-to-tree, a 3D view) are tracked in `plan/specs/tasks.md`

## Tech stack

**Database**
- Neo4j (AuraDB Free, cloud-hosted)

**Backend**
- Python
- FastAPI
- Pydantic
- neo4j (official Python driver)
- PyJWT (authentication tokens)
- pwdlib with Argon2 (password hashing)
- pytest

**Frontend**
- React
- Vite
- Sigma.js (WebGL graph rendering) with graphology (graph data structure)
- graphology-layout-forceatlas2 (force-directed layout)
- dagre (hierarchical tree layout)
- React Router
- Axios
- Tailwind CSS v4
- Fonts: Lora (headings) and DM Sans (text), self-hosted with Fontsource

**CI and hosting**
- GitHub Actions (CI): `.github/workflows/ci.yml`
- Render: the backend as a Python web service, the frontend as a static site that forwards `/api/*` to it. The settings are recorded in `render.yaml` (see `plan/deployment-research.md`)
- Planned: a Docker image (Task 5.2)

## Getting started

You need Python 3, Node.js and a Neo4j database (a free [AuraDB](https://neo4j.com/cloud/platform/aura-graph-database/) instance works).

**1. Configure credentials.** Create `backend/.env` with your database details:

```
NEO4J_URI=neo4j+s://your-instance-id.databases.neo4j.io
NEO4J_USERNAME=neo4j
NEO4J_PASSWORD=your-password-here
JWT_SECRET=replace-with-a-long-random-string
```

All four are required: the backend refuses to start, naming what's missing, without them. `backend/.env.example` lists every setting, including the test-database ones below.

**2. Run the backend** (from `backend/`):

```bash
pip install -r requirements-dev.txt   # the app plus test tools
uvicorn app.main:app --reload
```

The API is served at `http://localhost:8000/api`, with interactive docs at `http://localhost:8000/api/docs`.

**3. Run the frontend** (from `frontend/`):

```bash
npm install
npm run dev
```

The app opens at `http://localhost:5173`, and requests to `/api` are proxied to the backend.

**Run the tests** (from `backend/`):

```bash
pytest                      # unit tests: fast, no database
pytest tests/integration    # integration tests: real API calls against a test database
```

Integration tests never use your real database: they run against a separate Neo4j in Docker, set with the `NEO4J_TEST_*` settings in `backend/.env` (see `.env.example` for the `docker run` command), and wipe it at the start of each run.

Frontend checks (from `frontend/`): `npm run lint` and `npm run build`. CI runs all of these on every pull request.

## Project docs

Planning documents live in `plan/specs/`:

- `requirements.md`, `design.md`: what is being built and how
- `tasks.md`, `schedule.md`: the task list and timeline
- `steering/`: product, tech and structure notes
