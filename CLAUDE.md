# Agent instructions

## Confirm before making changes

Before creating, editing, renaming or deleting anything, say what you intend to change and wait for the repository owner to confirm. This covers code, docs, configuration and data. Reading files to prepare a proposal is fine.

## Git: only the repository owner may run it

Only the repository owner has permission to run git commands. AI agents and other tools must not run **any** git command, including read-only ones such as `git status`, `git log` or `git diff`, and including git run indirectly through a script or another tool.

This covers creating or switching branches, staging, committing, merging, pushing and everything else.

If a task needs git, stop, say what is needed, and give the owner the command to run.

## Database safety

Never run tests or experiments against AuraDB (the real database). Integration tests use a separate local Neo4j in Docker, which they wipe at the start of each run.

## Secrets

Never print, copy or commit anything from `backend/.env`.

## Backend rules

- One file per feature under `backend/app/`, holding its schemas, routes and Cypher together.
- Every Cypher query is parameterized, and tree data is always limited to its `tree_id`.

## Frontend rules

- Use the components in `frontend/src/components/ui/`.
- Use the color tokens, never raw hex colors.
- Check both light and dark themes.

## Before calling work done

- In `backend/`: `pytest` and `pytest tests/integration`
- In `frontend/`: `npm run lint` and `npm run build`

If a check can't be run, say so.

## Where to look

- `plan/presentation-checklist.md`: current priorities
- `plan/specs/`: requirements, design and tasks
- `plan/specs/steering/`: product, tech and structure notes
