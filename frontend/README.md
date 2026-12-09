# Grapht frontend

The React app for Grapht. The project overview, setup and backend are in the [main README](../README.md).

## Run it

From `frontend/`, with the backend running on port 8000:

```bash
npm install
npm run dev        # http://localhost:5173
```

The dev server forwards every `/api/...` request to the backend unchanged (see `vite.config.js`), so the app calls relative URLs and needs no CORS setup. In production, the Render static site does the same forwarding (see `render.yaml`).

## Checks

```bash
npm run lint       # oxlint
npm run build      # production build into dist/
```

CI runs both on every push to main and every pull request.

## Stack

React 19, Vite, React Router, Axios, Tailwind CSS v4, and Sigma.js with graphology for the graph (ForceAtlas2 for the force layout, dagre for the tree layout). Fonts are self-hosted with Fontsource.

## Where things are

- `src/api/`: one file per backend area. `client.js` adds the login token to every request and renews it with the refresh token when it expires.
- `src/pages/`: one component per route (see `App.jsx`).
- `src/components/`: feature components (graph, toolbar, member card and forms). `components/ui/` holds the shared building blocks and is the only place with long Tailwind class lists.
- `src/graph/`: turning API data into a graphology graph, and the two layouts.
- `src/theme.js` and `src/index.css`: light and dark themes, from design tokens. `/styleguide` shows every UI component in both.

The full layout is in `plan/specs/steering/structure.md`.
