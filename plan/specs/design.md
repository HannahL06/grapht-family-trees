# Technical Design

Consolidated technical decisions. See `steering/tech.md` for the full stack and `steering/structure.md` for the directory layout.

---

## Data Model

Neo4j has no fixed schema: labels, properties and relationship types exist by convention. Only constraints and indexes are enforced by the database (created by `core/schema.py`). Everything lives in Neo4j, including users (one datastore, nothing lost on redeploys). No `Family` node: pure person-to-person edges.

### Person
- Properties: `id` (UUID), `tree_id`, `name`, `gender` (optional: `"male"` or `"female"`, added 2026-11-12; anything else is a 422), `birth_year` (optional), `death_year` (optional), `birth_place` (optional), `notes` (optional)
- Constraints: `id` unique; index on `tree_id`
- Belongs to exactly one tree (via `tree_id`); no edge ever crosses trees
- Extra fields (gender, full dates, Hebrew birthday, yahrzeit, places lived) are deferred (Task 6.3)

### Tree
- Properties: `id` (UUID), `name`, `owner_id`, `created_at`, `updated_at` (added 2026-12-13)
- `created_at` / `updated_at`: UTC, ISO 8601 strings. `updated_at` is set on every change to the tree, its people or their relationships (`touch_tree` in `trees.py`; any new write route must call it). Trees made before this have neither until their next change, which sets `updated_at` only
- Constraints: `id` unique

### User
- Properties: `id` (UUID), `name`, `email`, `password_hash` (Argon2id), `created_at`
- `name`: display name; not unique; not used for login; visible to other users (trees are shared among family, so it is not private)
- `email`: used for login; unique; stored lowercased; private (not shown to other users, except the tree owner when inviting)
- No separate username
- Constraints: `id` unique; `email` unique

### PARENT_OF (relationship)
- `(Person)-[:PARENT_OF {id}]->(Person)`, direction parent → child
- `id` (UUID, generated in Python at creation, same pattern as `Person.id`/`Tree.id`) — NOT `elementId(r)`. Neo4j's own docs warn element IDs aren't guaranteed stable outside a single transaction, can be reused after deletion, and can change across a restore, dump/load, or database copy. Relationships need an explicit application-level `id` property for the same reason nodes have one.
- One edge per parent-child pair; both people must be in the same tree
- At most two parents per person (a person may parent any number of children): `PARENT_OF` represents biological parentage only (per scope boundaries). A third parent is rejected with 400 at creation (`MAX_PARENTS` in `relationships.py`); posting an existing parent link again still succeeds. The frontend disables "+ Parent" once someone has two. Step/adoptive relationships are deferred: future relationship types (e.g. `STEP_PARENT_OF`, `ADOPTED_PARENT_OF`) once the core app works, not folded into `PARENT_OF` now.
- Enforced in `relationships/repository.py` at creation, via `MERGE` on the exact directed pattern (not `CREATE`) — Neo4j has no constraint type for "at most one edge between these two nodes," so this must be checked/handled in code, not the database
- No self-relationship (`person_a_id != person_b_id`), checked before any Cypher runs
- Cycle prevention (a person cannot become their own ancestor) is enforced (Task 3.9): before creating P→C, `create_relationship` rejects it with 400 if C is P or one of P's ancestors, reusing `get_ancestors` inside the same locked transaction. A second route to the same ancestor (cousin marriage) is not a loop and stays allowed. `get_ancestors` is also safe on looped data made before the check: it never lists a person as their own ancestor and doesn't follow the loop round.
- Both checks run behind a write lock on the two people, so concurrent requests on the same child are serialized. Two simultaneous links on four *different* people could still close a long loop between them; this is rare enough to accept.

### MARRIED_TO (relationship)
- `(Person)-[:MARRIED_TO {id}]->(Person)`
- `id` (UUID, generated in Python at creation) — same reasoning as `PARENT_OF` above
- `marriage_year` (optional integer): shown as "Married" in the UI. Set at creation, editable later with `PATCH /trees/{tree_id}/relationships/{relationship_id}` (the only editable field; to change who is married, delete and recreate). Existing edges have none (null). A person can have several marriages, so "Married" can show several years. `PARENT_OF` edges have no such property.
- One edge per couple; direction is arbitrary and never semantically meaningful — always query with `-[:MARRIED_TO]-` (no arrow)
- No count limit on number of partners (supports polygamous families) — the only rule is no duplicate edge for the *same* pair
- Enforced in `relationships/repository.py` at creation: check both directions for an existing edge before creating (`MERGE` alone only checks one direction, so this needs an explicit check)
- No self-relationship, checked before any Cypher runs

### HAS_ACCESS (relationship)
- `(User)-[:HAS_ACCESS {role}]->(Tree)`
- `role`: `owner` | `editor` | `viewer`
- The owner edge is created with the tree; editor/viewer sharing and enforcement are deferrable

---

## Backend Layering

Organized by feature, **one file per feature**: `auth.py`, `trees.py`, `access.py` (Phase 3, not created yet), `people.py`, `relationships.py`, `relationship_analysis.py`, plus `kinship.py` for the relationship algorithm — each holds its own Pydantic schemas, FastAPI routes, and Cypher together. No router/service/repository split: considered, then deliberately dropped as unnecessary ceremony for a solo project at this scale. Shared pieces live in `core/` (config, Neo4j driver, security, dependencies).
- All Cypher is fully parameterized, with `tree_id` on every tree-scoped query.
- The relationship algorithm (`find_common_ancestors`, `trace_route`, `classify_relationship`, `specific_label`) lives in `kinship.py`: plain functions with no database calls and no routes, unit tested with plain dicts. `relationship_analysis.py` fetches each person's ancestors from Neo4j (`get_ancestors`) and serves the endpoint.
- Tree isolation and Cypher-injection audits mean reading these feature files — there's nowhere else Cypher could be. See `steering/structure.md` for the full layout.
- If Phase 3's access-control logic ends up needing a shared place to live across many routes, reconsider pulling that specific logic into `core/dependencies.py` (already planned) rather than reintroducing a full layered split.

## Authentication & Authorization

### Auth flow (JWT)
1. `POST /auth/register` — hash password (Argon2id via pwdlib), create `User` node in Neo4j, return user info
2. `POST /auth/login` — verify password, issue signed JWT (access token + refresh token)
3. All protected endpoints verify JWT via `get_current_user` FastAPI dependency
4. `POST /auth/refresh` — issue new access token from valid refresh token
5. `POST /auth/logout` — client-side token discard (stateless); no server-side blacklist for MVP

Login limit: after 3 wrong passwords for one email, that email waits 3 minutes (429); a successful login resets the count. Counted per email, not per IP, and kept in memory (one server process; a restart clears it). Registration and IP-based limits are still open (Task 3.8).

Account changes: passwords need at least 8 characters. Changing the password does not end sessions already open; their tokens stay valid until they expire.

### Tree isolation (privacy invariant)
Every person belongs to exactly one tree, and no edge ever crosses trees. `tree_id` is a property, so isolation is by convention and must be enforced in code:
1. **Same-tree relationships only.** Creating a relationship validates both people exist and share the same `tree_id`; otherwise reject (400/404).
2. **Lookups match on both IDs.** Any person (or relationship) lookup uses both identifiers, e.g. `MATCH (p:Person {id: $pid, tree_id: $tid})`. Never look up by person ID alone, or a guessed UUID could expose another tree's data.
3. **`tree_id` comes from the authorized path.** Use the route's `tree_id` only after the access check passes; never trust a `tree_id` from the request body.
4. **Index on `Person.tree_id`** (alongside `Person.id`) so tree-scoped queries stay fast at 2,500+ people.
5. **Cross-tree test.** A user without access to tree B gets 403/404 on every tree B endpoint, including when they put a valid tree B person ID in a URL under their own tree.

### Authorization enforcement
- `get_accessible_trees(current_user)` dependency — returns IDs of trees the user owns or has been granted access to
- Injected into all `/trees/**` endpoints
- Write operations (add/edit/delete people and relationships) additionally require `role = "editor"` or ownership
- Tree owners have full control (equivalent to editor + can manage access)

---

## Relationship-Path Algorithm

### Approach: ancestor intersection
1. **BFS upward** from each of the two target people via `PARENT_OF` edges (Cypher), bounded to 22 generations. Returns `{ancestor_id: {distance: set_of_child_ids}}` for each person: every distance at which each ancestor was reached, and for each distance, the children (one generation down) it was reached from. The person themself is `{0: set()}`.
2. **Intersect** the two ancestor sets in Python — each match is a distinct common ancestor / relationship path.
3. **Classify** each path from `(depth_a, depth_b)` using the cousin formula in Python, then make the label gender-specific from B's stored `gender` where known.
4. **Trace** each path back down to both people (see Route tracing below).
5. **Return** one result per common ancestor and distance pair: the full label, the number of routes, and the parent→child edges on those routes, so the UI can highlight them.

### Direct-line rule (found in the Cypher spike)
The BFS must include the person themself at distance 0 (`*0..22`, not `*1..22`). If a common ancestor is at distance 0 for either person, one is the other's ancestor: that is a direct-line result, and it is always reported. The other common ancestors are still checked, with the same split rule as everyone else: they count only if the two routes go down different children there. That rule is what stops Eli vs. his mother Cora from also returning Ada and Bram at (2, 1) as "uncle" (Eli reaches them only through Cora). It does not stop real extra paths: in the seed's cousin marriage, Cora is Uma's grandmother through Eli and also her great-aunt through Ivy (Ada and Bram at (3, 1)), and Eli is Uma's father and also her 1st cousin once removed. (An earlier version reported only the direct line and dropped these.)

### Classification rules (Python)
- `depth_a=1, depth_b=0` (or reverse) → direct line (parent/child)
- `depth_a=0, depth_b=0` → same person (degenerate case, skip)
- `depth_a=1, depth_b=1` → siblings
- `depth_a=2, depth_b=1` (or reverse) → aunt/uncle / niece/nephew
- `depth_a=n, depth_b=n` where n≥2 → nth cousin (degree = n-1)
- `depth_a=n, depth_b=m` where n≠m and both≥2 → cousin with removal (degree = min(n,m)-1, removed = |n-m|)

The label says what B is to A, e.g. (1, 0) → "parent". Further generations add "great-" ("great-grandparent", then "2nd great-grandparent"), and the same goes for aunts/uncles (`depth_b=1`) and nieces/nephews (`depth_a=1`). Removals read "once", "twice", then "3 times removed".

**Gendered labels.** `classify_relationship` returns the neutral label. `specific_label(label, person)` then swaps the last word for its gendered form (the `LABELS` table, e.g. parent → father/mother, aunt/uncle → uncle/aunt), using B's stored `gender` property. It falls back to the neutral label when the gender is missing, empty or unrecognized, and leaves cousins alone (no gendered form). Both are pure functions; the endpoint reads B's gender in the same query that checks both people exist.

### Depth bound
22 generations — invisible safety rail, not user-configurable.

### Cypher BFS query (sketch)
```cypher
MATCH path = (start:Person {id: $person_id})<-[:PARENT_OF*0..22]-(ancestor:Person)
WHERE ancestor.tree_id = $tree_id
RETURN ancestor.id AS ancestor_id, length(path) AS depth
```

Edges point parent → child (`(parent)-[:PARENT_OF]->(child)`), so climbing to ancestors follows the arrow backwards (`<-[...]-`).

**Caution:** the sketch above enumerates every route to each ancestor. With pedigree collapse the route count grows exponentially while the number of distinct people stays small, and `min()`/`DISTINCT` after the match does not reduce the work.

### Ancestor climb (as built, Task 3.1a)
One query using APOC's path expander (APOC Core, included in AuraDB):
```cypher
MATCH (start:Person {id: $person_id, tree_id: $tree_id})
CALL apoc.path.expandConfig(start, {
  relationshipFilter: '<PARENT_OF', minLevel: 1, maxLevel: 22,
  uniqueness: 'RELATIONSHIP_LEVEL', bfs: true
}) YIELD path
WITH last(relationships(path)) AS rel, length(path) AS distance
RETURN startNode(rel).id AS parent_id, endNode(rel).id AS child_id, distance
```
`RELATIONSHIP_LEVEL` lets each edge be used once per distance: an ancestor reached through several children, or at several distances, is still recorded each way, but no route is followed twice, so the work grows with the number of people, not routes. The rows `(parent_id, child_id, distance)` are sorted into the ancestors dict in Python. This replaced Task 3.1's one-query-per-generation loop (same results) to cut up to 22 round trips to AuraDB down to one. Trade-off: every database the app or its tests use needs APOC; test databases turn it on with `NEO4J_PLUGINS='["apoc"]'`.

### Route tracing (for highlighting)
To light up how two people are related, walk back down from a common ancestor C at distance d: follow C's recorded children at d, then each child's recorded children at d−1, down to the person (distance 0), collecting every parent→child edge. Do this toward both people. The combined edge set covers every route through C. Route count = routes to A × routes to B, found by counting during the same walk (memoized per person and distance), never by listing routes. Each person stores only one step, so tracing scales with the number of people, not routes. `trace_route` is a pure function, unit tested with plain dicts like the other analysis functions. It takes an optional `first_steps` set that limits the first step down from C; the endpoint passes the `via_a`/`via_b` children from `find_common_ancestors`.

**Routes must split at the ancestor.** A shared ancestor only counts at a given (depth_a, depth_b) if A's route and B's route can leave it through different children. Otherwise the two routes run together for a stretch and a closer ancestor already explains the relationship (siblings would also show up as 1st cousins through their grandparents). `find_common_ancestors` returns the qualifying children as `via_a`/`via_b`.

Highlighting all routes through one ancestor at once is the default. Stepping through routes one at a time would mean listing them, which can reach thousands under heavy pedigree collapse; if ever added, it needs a cap (e.g. the first 20).

### Split of responsibility
- Traversal → Cypher (Neo4j-native, efficient)
- Classification/labeling → Python (testable, readable)

---

## API Design

### URL structure
Every data route is served under the `/api` prefix (e.g. `/api/trees`, `/api/auth/login`, `/api/me`), and so are the generated docs (`/api/docs`). The frontend's dev proxy and any production reverse proxy forward `/api/*` unchanged. Only `GET /` (health check) stays unprefixed. The prefix also keeps API calls separate from React page URLs like `/trees`.

All tree-scoped resources live under `/api/trees/{tree_id}/`.
Authorization is enforced at the tree level via the `get_accessible_trees` dependency.

### Key endpoint decisions
- `GET /trees/{tree_id}/graph` (in `trees.py`) returns the whole tree: `{nodes: [{id, name}], edges: [{source, target, type, divorced, marriage_year, divorce_year}]}`. Optional `root_person_id` and `depth` query params, to load part of a large tree, are planned but not built.
- `GET /trees/{tree_id}/relationship-path?person_a={id}&person_b={id}` returns an object, `{person_a: {id, name}, person_b: {id, name}, paths}`, so fields can be added later without breaking callers. `paths` holds one entry per common ancestor and pair of distances (multiple paths possible), closest first, each `{ancestors: [{id, name}], label, depth_a, depth_b, route_count, edges: [[parent_id, child_id], …]}`; `edges` lets the UI highlight the routes in the graph, and `depth_a`/`depth_b` (generations from the ancestor down to A and to B; 0 when the ancestor is that person) let the UI draw each path's row of dots. `label` is what B is to A, gendered from B's stored gender. When there's no common ancestor within 22 generations, `paths` is empty; the frontend writes the "not related" wording. Errors: 400 for the same person twice, 404 if either person isn't in the tree, 422 if a parameter is missing, 401/403 from the tree access check. Four queries per request: the pair check, two APOC climbs, the ancestor names. When the two are or were married to each other, `paths` starts with one more entry: `label` husband, wife or spouse (with "former" if divorced), `ancestors` and `edges` empty, both depths 0, and `marriage: [person_a, person_b]`, which the views use to highlight the marriage line.
- Relationship IDs are a generated UUID stored on the edge (`r.id`), not Neo4j's internal id — needed for edit and DELETE (see the PARENT_OF section)

### Full endpoint list
See `plan/original-spec.md` → "API Endpoint List" section.

---

## Frontend Architecture

### Routing
```
/                          → LandingPage (public)
/login                     → LoginPage
/register                  → RegisterPage
/trees                     → TreesPage (card grid + New tree)
/trees/:id                 → TreeView (left pane + graph/tree canvas + details card)
/trees/:id/members         → MembersPage (table of the current tree's people only)
/trees/:id/members/:personId → MemberPage (details + family links)
```
Everything under `/trees` requires login (`ProtectedRoute`). Members pages belong to one tree, so the top-bar "Members" link only appears while a tree is open. These are React page URLs; the data API lives under `/api`.

### State management
No Redux/Zustand for MVP — React component state + prop passing is sufficient at this scale.
If it gets unwieldy in Phase 4, add Zustand (lightweight).

### Graph rendering: Sigma.js + graphology
**Decision (changed from Cytoscape.js):** the graph is rendered with Sigma.js (WebGL) on top of a graphology graph. Reason: trees larger than 2,500 people are an explicit goal and a differentiator for the app, and Sigma is built for large graphs. Switching was cheapest before any React graph code existed.

- Wrapped in a `TreeGraph` React component; Sigma is created/destroyed in `useEffect` because it owns its own canvas.
- Graph data passed as props: `{ nodes: [...], edges: [...] }`, loaded into a graphology graph; later changes add only new nodes/edges.
- Sigma is a **renderer only** — layouts come from separate packages: ForceAtlas2 (`graphology-layout-forceatlas2`, run in a web worker) for the force view, and `dagre` positions written onto the nodes for the hierarchical "traditional tree" view. `TreeGraph`'s `view` prop picks the layout: `'graph'` (force) or `'tree'` (generations), switched by the Graph/Tree toggle in the tree page's top bar.
- `MARRIED_TO` and `PARENT_OF` edges are both solid and told apart by color (`married` and `edge`).
- Collapse/expand is done by toggling the `hidden` attribute on graphology nodes/edges.
- Node click fires a callback (Sigma's `clickNode` event) → updates selected person in parent state → opens `PersonPanel`.
- Trade-off accepted: more assembly than Cytoscape (renderer + layout packages + hand-built collapse/expand), in exchange for headroom at scale.
- Rendering speed is only one limit on large trees. Fetching, laying out and drawing the whole tree at 10,000+ people will also need loading a part of the tree at a time (the `/graph` endpoint's planned root-person/depth options) and clustering when zoomed out.
- **Measured 2026-11-11 (10,000 people, 14,000 links):** the dominant costs were the database round trips and the layout, not the drawing. `GET /graph` went from ~5 s to ~2 s by (a) fetching whole results in one round trip in `run_query` (`fetch_size=-1`; the default pages 1,000 rows per round trip), (b) returning nodes and edges as two lists in one row, and (c) returning `JSONResponse` so FastAPI does not run `jsonable_encoder` over 24,000 items (~0.6 s). The Tree view layout is the other scaling limit: dagre took 25 s for 2,500 people (3 s with its `longest-path` ranker, still ~45 s extrapolated to 10,000), so trees above 1,500 couples use a simple linear-time layered layout (0.2 s for 10,000) with a barycenter ordering. The Graph view (ForceAtlas2 in a worker) never blocks the page.

---

## Visual Design

**Source:** the "Grapht Design System" canvas on claude.ai (https://claude.ai/artifact/Cfqd3pr4Tt38gA87VC1DTx), 7 artboards: tree view, Trees, Members, Member, Landing, Foundations, Components. It fixes the structure and feel; many more screens will follow in the same style.

### Principles
- Light, airy, friendly. White pages, a pale-blue graph canvas, one confident blue accent. Dark mode mirrors every token.
- Flat and outlined: no shadows, nothing floats. 2px dividers and borders in the `rule` color. Pill-shaped buttons and toggles.
- Controls are at least 44px tall (48px in the tree view's left pane). Icons are inline stroke SVG (2px stroke, round caps), never emoji.
- Minimal motion: hover tints and instant open/close.

### Tokens (semantic names; each has a light and a dark value)
| Token | Light | Dark | Use |
|---|---|---|---|
| `page` | #FFFFFF | #0F1724 | pages, header, left pane |
| `canvas` | #F2F8FC | #0B121E | graph panel, tree thumbnails |
| `chrome` | #DCECF8 | #1C2940 | logo pill, toggles, soft buttons |
| `hover` | #E8F3FB | #1A2638 | row and button hover |
| `rule` | #D3E6F5 | #22314A | dividers, card borders |
| `ink` | #0F2A43 | #E6ECF5 | text, selected-node ring |
| `muted` | #4A627A | #9FB0C8 | labels, captions |
| `accent` | #0F6CBD | #6EA8FE | actions, active nav |
| `on-accent` | #FFFFFF | #0B1220 | text on accent |
| `node-a` | #1E88E5 | #4D9CF0 | person, deep blue |
| `node-b` | #7CC0F2 | #9BCBF7 | person, sky blue |
| `edge` | #A9BCCD | #3A4961 | graph lines (parent) |
| `married` | #5C749E | #5A76A8 | marriage lines |
| `card` | #FFFFFF | #142033 | member card, menus |
| `off` | #8591A3 | #5D6B82 | disabled |
| `path` | #C2410C | #FB923C | a highlighted relationship path |
| `path-soft` | #FFF4EC | #3A2619 | people along the path |
| `on-path` | #FFFFFF | #0B1220 | text on `path` |
| `dot` | #C5DAEC | #1F2D45 | dot grid behind trees and pictures |

**Shared style (2026-12-13):** pages open with a ruled heading under a short accent bar (`PageTitle`, `AccentRule`); cards, dialogs and primary buttons carry `shadow-card`; tree canvases and the landing picture use the `bg-dots` grid.

### Type
- **Fraunces 600:** logo (22px), page titles (36px), member name (56px).
- **Cormorant Garamond 500:** landing headline only (up to 136px, tight tracking).
- **DM Sans 400/500/700:** everything else. Body and controls 15–16px, nav 17px, field labels and captions 13px muted, member-page values 26px, small uppercase section headings 15px.

### Shape and space
Radii: 12 (rows), 16 (logo pill, graph panel), 20 (cards), 24 (tree cards), 48 (landing band), pill (999). Spacing in steps of 4 and 8px.

### Screens and behavior
- **Logo (decided 2026-11-11):** the supplied "GRAPHT" lettering in Fraunces with roots beneath, stored as `frontend/public/logo.png` (navy on a transparent background, trimmed). It replaces the text "grapht" pill in the app header (links to `/trees`) and the text wordmark on the landing page, through the `Logo` component; in dark mode a CSS filter in `index.css` draws it light. The source image was white-backed; the cleanup script is not kept in the repo (ink coverage became alpha). A vector (SVG) version would be crisper at large sizes if one exists.
- **App shell:** top bar with the logo, nav tabs (Trees, Members; the active tab has a 3px accent underline), a light/dark toggle and a user button.
- **Tree view:** left pane (220px) with a Graph/Tree pill toggle, search that expands inline with a results list, Add member, Edit and Delete (disabled until a person is selected, tooltip "Select a person first"), and a "Relationship calculator" link at the bottom. Click a person to select (ink ring). Two small round buttons appear beside them: "/" opens a details card (top right: Born, Birthplace, Married) and "+" opens an "Add to X: Parent, Spouse, Child" bar at the bottom. Clicking empty canvas clears the selection.
- **Trees:** card grid with a decorative graph thumbnail, the tree name and "N members", plus a dashed "New tree" card.
- **Members:** search field and a table (Name, Born, Birthplace, Married); each row opens the member.
- **Member:** large name, tree name, "Show in tree" link, edit pencil; a Details column (Born, Birthplace, Married) and a Family column (Parents, Spouse, Children as links).
- **Landing:** header (logo, How it works, Contact, Get started), a very large "See your whole family." headline and a band with a graph illustration. **Decision: it uses the same tokens as the app, with no separate palette.** `page` background, `ink` text, an `accent` "Get started" button, and the graph band uses `chrome` with `node-a`/`node-b` nodes and `edge` lines. Only the headline typeface (Cormorant Garamond) is specific to this page. The Landing artboard's own navy palette (#1F3A5A and friends) is superseded.

### Graph styling
- Nodes alternate `node-a` and `node-b` purely for visual variety; the colors carry no meaning. Assign by a hash of the person's id so a person keeps the same color between loads.
- Selected node: ink ring (2.5px) and slightly larger. Edges use `edge`, 1.4px; `MARRIED_TO` uses `married` (a soft slate blue), `PARENT_OF` `edge` (grey); a divorced marriage is faded. **Labels:** in both views the name is drawn inside the person's circle, in the `on-node` color, and shrinks a little (12px down to 8px) to stay inside it. A name appears once its circle is at least 18px across on screen, so on a large tree you zoom in to read names, in the Tree view as well as the Graph view. (The 2026-11-11 plan to put names under the nodes in the Tree view was replaced by this when the views were built.)
- **Click behavior (changed 2026-11-12, replaces the mock-up's "/" and "+" buttons):** clicking a person selects them (ink ring) and a card pops up right beside them, above any nearby nodes, showing Born, Birthplace and Married with a small pencil in its top-right corner; the pencil opens the edit form. Clicking empty canvas dismisses it. **Add parent / spouse / child and Delete live inside the edit form.** There is no left panel any more: search, the Graph/Tree switch, the relationship calculator and "Add member" are in the top bar on the tree page. The theme toggle in the top bar became a settings (gear) icon that opens a Settings page; the theme (Light / Dark) is a field there. The landing page keeps its own light/dark toggle because logged-out visitors have no settings page.
- **Start view (decided 2026-11-11):** a tree opens as the whole tree in Graph view. Loading by neighborhood (a few generations around a person) is Phase 4 work for very large trees.
- **Multiple marriages in the Tree view (decided 2026-11-11):** a person with several marriages sits in the middle of a row with their spouses beside them. The **current** spouse is the one right next to the person; **past** (divorced) marriages sit further out and their marriage lines are faded grey. A marriage is past when its `divorced` flag is true (a boolean on `MARRIED_TO` with an optional `divorce_year`, Task 2.z, both editable in the Edit dialog).
- The selection ring and the pop-up card are ordinary HTML elements positioned over the canvas next to the selected node (using Sigma's graph-to-screen coordinate conversion), not canvas drawing. The card flips to the left of the node near the right edge and is kept inside the canvas.
- Sigma draws on a canvas, so it cannot use CSS classes. Read the token values from the CSS variables (`getComputedStyle(document.documentElement)`) on mount and whenever the theme changes, so the graph follows the same single source.

### Styling approach: Tailwind CSS v4 with semantic tokens and a component layer
Chosen over plain CSS because many more screens are coming and the goal is the least verbose, most maintainable styling that repeats cleanly across pages. (shadcn/ui was dropped: it ships its own look.)
1. **Tokens live once**, in `frontend/src/index.css`: raw values as CSS variables on `:root` (light) and `[data-theme="dark"]`, exposed to Tailwind as semantic utilities (`bg-page`, `text-ink`, `border-rule`, `text-accent`) through `@theme inline`. Components never write `dark:` variants: switching `data-theme` recolors everything, which keeps class lists short. To rebrand or fix a color, change one line.
2. **Fonts, radii and sizes are theme entries too** (`font-display`, `font-hero`, `rounded-card`), so markup reads `font-display text-4xl`, not raw values. Fonts are self-hosted (fontsource), not loaded from a CDN.
3. **Component layer:** pages compose, components style. The long class strings live only in `frontend/src/components/ui/` (Button, PillToggle, Card, TextField, NavTab, AppShell/AppHeader, icons, table rows). A page should read like `<Page><h1>…</h1><CardGrid>…</CardGrid></Page>`.
4. **Rules for every new screen:** reuse `ui/` components; need a new color or size, add a token and never hard-code a hex; if a class combination repeats three or more times, extract a component; check both themes.
5. **Theme:** `data-theme` on `<html>`, toggle in the top bar, saved in `localStorage`, defaulting to the OS setting (`prefers-color-scheme`).
6. A dev-only `/styleguide` page renders every `ui/` component in both themes (it mirrors the Components artboard) so new screens have a reference.

### Relationship paths panel (Task 4.3, decided 2026-12-09)
Opened by the relationship-calculator button in the top bar. A 288px column (`w-72`) to the right of the graph, on the `page` background: the cards float on it with no panel behind them, and nothing overlaps the graph, which gets narrower while the column is open. A header card holds two person pickers (type-ahead over the people already loaded for the graph, the first prefilled with the selected person) and a status line ("4 paths. Labels say what Mia is to Uma."); a close button (30px, like the member card's pencil) is on its right. Below it is one flat card per path; only that list scrolls, so the graph stays where it is.
- **Path card (restyled 2026-12-13):** `rounded-2xl border border-rule bg-card shadow-card`. A short rule, then the label (`font-display` 24px: "Aunt", "1st cousin once removed"), a 13px muted caption under it ("through Cora", "direct line", plus ", N ways" when there is more than one route), and below a divider a row of dots joined by a line: the first person on the left, the second on the right, the common ancestor as the larger dot, the others `node-b` (all `path` on the selected card), lines `edge`. A side longer than three generations shows its first and last dot with a dotted stretch between, so every card stays the same height.
- **Couples:** two shared ancestors who are married to each other (any `MARRIED_TO`, divorced or not) and sit at the same distances are one card: the caption reads "through Miriam and Harold Weiss" (shared last name said once, long captions cut with an ellipsis and the full text as a tooltip), the route count is the larger of the two (not the sum), and both get the ink outline in the graph. Ancestors not recorded as married stay as separate cards. The API does this merge (`kinship.merge_couples`, one extra query), and `ancestors` has one entry, or two for a couple.
- **Selected card:** `border-path` plus a 1px `ring-path`, and its rule and dots turn `path`. The closest relationship is selected when results arrive; clicking the selected card clears it.
- **In the tree views:** the selected path is drawn 4px in `path`, the two people asked about are filled with it, and everyone along the way gets a `path` outline. The Family view shows close relatives only, so it draws no paths; while it is open the panel says "Switch to another view to see relationship paths." and marks no card. In the graph views the common ancestor also gets an `ink` outline and a slightly larger circle, and every other person and link is faded to 35%. In the Drop-down view the path's lines keep their usual shape, sit on a halo above the others, and the other parent-child lines are faded. Nothing is dimmed while no card is selected.
- **Wording** (the frontend's own): "Pick two people.", "Pick two different people.", "Looking…", "No common ancestor or marriage between them."

### Large trees (decided 2026-12-10)
No view draws every person of a large tree readably at once, so each view shows less.
- **Tree view, more than 80 people (`FOCUS_LIMIT`): a focus window.** Only the focused person's ancestors and descendants (2 generations each way by default, 2 to 5), their siblings, and everyone's spouses are drawn, at a zoom where names are readable; the rest of the window is reached by dragging. The central person (the selected one, else the focused one) is a bigger circle filled with `ink`; the lines to their parents, partner and children are thick `accent`, those relatives and siblings are filled by how they are related (`kin-*` tokens, with a legend), and everyone else is faded. Zooming and drag gliding are gentler than usual. "↑ 12" above and "↓ 57" below a person count the family out of view; clicking one centers on that person, with the way back drawn in `accent` and people sliding to their new places (not with reduced motion). A bar at the bottom left has a back arrow (once there is somewhere to go back to), the trail in first names, the generation count ("±2"), "Show everyone" (the whole tree) and how many people are shown ("7 of 104"). The focused person is in the URL (`?focus=id`), so the browser's Back works. Clicking a person only selects them; their card has "Center on this person". A highlighted relationship path is always kept inside the window.
- **Graph view: one zoomable family map (2026-12-13, replaces the nested bubbles).** Modeled on the structure of Othram Maps, in Grapht's colors. A couple joins at a small square **junction**, with one gently curved line to each child; clicking a junction or a partner line adds that couple's child, and clicking a line to a child adds a sibling. Positions come from ForceAtlas2 run for a fixed number of steps in a web worker (`graph/mapLayout.js`), seeded by generation, so the same tree always draws the same way; they are cached in the browser. Trees of more than 250 nodes (people and junctions) spread into branches; smaller ones are held closer together. **Families are then pulled apart (decided 2026-12-14):** each junction moves further out and its family is drawn in around it, so the groups stand out when zoomed out; a person is never drawn smaller than a visible dot. After an edit everyone stays where they were and only overlaps are undone. Names are first name and surname initial, inside the circle, or under it while the circle is too small (trees of up to 150 people); years appear when zoomed in. Selecting a person fades everyone beyond close family.
- **Zoomed out, more than 500 people (decided 2026-12-14):** every person is still drawn, as a dot, so the branches show the shape of the family; there are no grouped circles (tried with made-up trees up to 10,000). While people are dots, search matches and the relationship path are marked on top (`MapMarkers.jsx`), clicking a person zooms in to them, and lines and junctions do not respond.
- **Moving around:** +, − and whole-tree buttons; keys H (whole tree), + and − (zoom), arrows (move), / (search). The place and zoom are remembered per tree in the browser.
- Not built: a couple-based tidy-tree layout (so "Show everyone" in the Tree view is still a thin band), branch colors in the Graph view.

### Family view (decided 2026-12-11)
A fourth view, beside Graph, Tree and Drop-down: one person in the middle with their parents above, partners beside them, children below (grouped by the other parent, step-children separately) and siblings at the end (half-siblings by the parent shared). Clicking anyone moves them to the middle and opens their card; Back returns. It opens on the selected person, or the one with the most family. The page scrolls rather than pans or zooms, since only close family is ever drawn.

### Drop-down tree (decided 2026-12-11)
A third view beside Graph and Tree, for reading a family a branch at a time. It is plain HTML (not Sigma): `graph/fold.js` computes the positions, `components/graph/FoldTree.jsx` draws them.
- **Boxes (changed 2026-12-11, replaces one card per couple):** every person has their own rounded rectangle with name and years. A family's children are those of the person it is reached through (the child of the row above), from every marriage, plus their step-children (a spouse's with someone else), whose lines come from that spouse's box alone. Spouses sit side by side joined by a `married` line with the year on it (faded, with "div.", when divorced); earlier marriages on the left, the current one on the right. A child's line starts on the marriage line of their own two parents (so half-siblings are told apart) and lands on the child's box, not the couple. A small arrow with the number of children ("9 ▾") drops them down; the starting couple is open to begin with.
- **Choosing children:** besides the parents' arrow (all of them), every child with siblings has a bare arrow of their own above them, between a couple, that folds just that child away or brings them back. A single folded child leaves the arrow and their name; two or more share one arrow with their number, which shows them all again. A wide row starts with as many shown as fit the canvas (2 at least), oldest first.
- **Upward:** anyone whose parents are not already above them (they married in) has a small stemmed arrow above their box that shows those two parents, without the parents' other children; they have the same arrow, so it can be followed further. The family below moves down a generation to make room, so neighbors are not covered.
- **No recentering:** unfolding keeps the clicked family where it is. The canvas is panned by dragging or scrolling.
- **Zoom (added 2026-12-11):** 25% to 200%, by trackpad pinch or Ctrl+scroll (toward the pointer) or the −/+ buttons at the bottom right (about the middle); the percentage resets to 100%. Zooming does not change how many children a row starts with. No two-finger pinch on touch screens yet.
- **Start from:** a menu of founding couples, biggest family first. Search unfolds down to the person, switching the starting couple if needed.
- **Nobody is drawn twice.** Someone reached a second way (cousins who married, or parents already on screen) keeps the box they got first, and a curved line joins them to it; the curves turn `accent` when one of their people is selected. A highlighted relationship path colors the names that are on screen but does not unfold them.

### Timeline view (added 2026-12-13)
A fifth view, styled after Topola Viewer's transit map and written here (no new library): `graph/timeline.js` (layout), `components/graph/TimelineView.jsx` (drawing), `hooks/usePanZoom.js`.
- **Layout:** columns of roughly 25 birth years, oldest on the left, each headed by an estimate of when its people were born, by decade ("1950s – 1960s"). A child is always right of their parents, whatever the years say, and someone with no birth year goes one column right of theirs. Empty stretches are skipped. The tree starts from the couple chosen in "Start from" (the same roots as the Drop-down view). Spouses are stacked; nobody is drawn twice.
- **Lines:** each marriage, or single parent, has its own color (`route-1` to `route-6`; orange stays reserved for relationship paths). The parents' lines meet at a point showing the marriage year, then go to each child.
- **Opening:** only the branches that fit the screen (shrunk to no less than 80%) start open, a generation at a time from the chosen couple; the rest fold into "+n more" cards, and clicking one opens up to 8. "Expand all" opens everything, "Hide all" folds away all the first couple's descendants, and "Fit to screen" goes back.
- **Slicing:** the "n children" button under a couple lists their children with checkboxes, All and None, at the top right where a person's card appears. Unticked children and everyone under them fold into the "+n more" card. Choices last while the view is open.
- **Highlighting:** a relationship path is drawn in `path` and the other lines fade. A hidden person on a path, or one picked in search, is shown while it lasts.
- **Not in this view:** ancestors of people who married in (choose their family in "Start from"), and links between two people who are each already drawn (cousins who married).

### Open items
- Login, register, empty states, modals (new tree, delete confirmation), collapse/expand controls and sharing screens are not mocked yet.
- Decided: every screen uses the one token set above. The Member artboard's light divider (#E3E8EE) is a typo; use `rule` (#D3E6F5) there like everywhere else. The mock-up canvas itself still shows the old Landing and Member values; `design.md` is the source of truth.

---

## Security Checklist (Phase 3)
- [ ] All Cypher queries parameterized — no string interpolation
- [ ] Tree isolation invariant enforced (see "Tree isolation" above), with cross-tree test
- [ ] Passwords hashed with Argon2id (per OWASP; never stored plain, never returned in responses)
- [ ] JWT secret in `.env` — never committed
- [x] CORS: none, by design (decided 2026-12-07). The frontend and API share one origin: the Vite proxy forwards `/api` in dev, and the frontend host's `/api/*` rewrite does in production. With no CORS headers, browsers block every other site from reading API responses, which is the strictest setting. Revisit only if the frontend calls the API on a different origin; then allow that exact origin, never `*`. CORS doesn't protect the API from non-browser clients; auth and rate limiting do.
- [ ] Auth endpoints rate-limited, per real client IP: requests arrive through a proxy, so check what the backend sees and trust only the forwarded address the platform adds (Task 3.8)
- [ ] `.env` in `.gitignore`
- [ ] `.env.example` committed with placeholder values

---

## Cuttable Scope (under time pressure, in priority order)
1. E2E tests
2. Branch collapse/expand
3. Second view mode (traditional layout) — keep only graph layout
4. Editor/viewer roles — simplify to owner-only access (no sharing)

### Adding from a line (added 2026-12-13)

Clicking a marriage line opens the add form for that couple's child; clicking a parent-child line adds a sibling of that child. Both parents start ticked, and unticking one makes a half-sibling (at least one must stay ticked). Works in the Graph, Tree, Drop-down and Timeline views; in the Family view the marriage label adds a child and the line under the parents adds a sibling. A large tree zoomed out to dots does not respond to clicks on its lines. No API change: it posts the person, then one `PARENT_OF` per ticked parent.

The relationship calculator button floats on the canvas beside the add-person button (it is no longer in the top bar).

### Navigation: Trees and Members (added 2026-12-13)

The landing page nav bar has Trees and Members links; a logged-out visitor who clicks one is sent to the login form. The app header always shows both tabs. Inside a tree, Members opens that tree's list of people; elsewhere it opens `/members`, a list of the user's trees with the number of people in each (from `GET /trees`), and choosing a tree opens its list of people. The list also shows each tree's "Last edited" date (`updated_at`), or a dash if it has none.

### Picking people for the calculator (added 2026-12-13)

While the relationship calculator is open, choosing a person in the tree (or from search) puts them in the first empty field. Filled fields are left alone, and the same person is not put in both.

### Settings in the user menu (added 2026-12-13)

There is no settings (gear) button in the header any more: clicking your name opens the Settings page, which has Log out.
