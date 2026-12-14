# Grapht audit

Written 2026-12-13. Demo date: Wednesday 2026-12-16. Line numbers are as of this date.

The first review was done on 2026-12-13, and code changed during the day. Before writing this file, the code locations were checked again and the layout stress tests rerun. The browser and API checks were not repeated.

**Evidence** column: **Seen** = reproduced in a browser or against the API. **Stress** = found by random-family tests of the layout code, and still failing. **Code** = read in the source only.

## Fix first

| # | Problem | Location | Evidence |
|---|---------|----------|----------|
| 1 | **Timeline drops some parent-child lines.** If a child was already placed as someone's spouse (cousin marriage), no line is drawn from their parents. That parent can also lose the "n children" button. | [timeline.js:120](../frontend/src/graph/timeline.js#L120), and the filter at [timeline.js:93-95](../frontend/src/graph/timeline.js#L93) | Seen |
| 2 | **Drop-down view does not unfold to a highlighted relationship path.** It only unfolds for a selected person. | [FoldTree.jsx:197-240](../frontend/src/components/graph/FoldTree.jsx#L197) | Seen |
| 3 | **Drop-down view cannot reveal some step-children.** Search opens their card but the tree does not unfold. The walk follows only blood children, while the layout also shows spouses' children. | `chainTo` [fold.js:157-174](../frontend/src/graph/fold.js#L157), `reach` [fold.js:112-123](../frontend/src/graph/fold.js#L112), compare [fold.js:247](../frontend/src/graph/fold.js#L247) | Seen, Stress |

Suggested fixes (none tried):

1. Record a cross-link for an already-placed child and draw it. This is the largest of the three.
2. Run `revealPerson` for everyone on the path and merge the opened rows.
3. Make `chainTo` and `reach` also walk spouses' children.

## Large-tree crash: changed, not verified

Trees over 500 people showed a blank page in Graph view (`Sigma: edge "e0" can't be repaint`).

- **Cause (from reading Sigma's source):** `setSetting` drops Sigma's line index and rebuilds it on the next frame. The bubble map repainted lines before that frame.
- **Change made:** a `sigma.refresh()` at [TreeGraph.jsx:414](../frontend/src/components/graph/TreeGraph.jsx#L414). **Not tested or linted.**
- **That code path is now off.** `USE_DENSITY_MAP = true` ([TreeGraph.jsx:36](../frontend/src/components/graph/TreeGraph.jsx#L36)) sends large trees to the newer density map. The new line only matters if the old bubble map is switched back on.
- **The density map has not been reviewed or run.** It updates lines one at a time, so it should not hit the same crash.

**To do:** open a tree with more than 500 people in Graph view. Then zoom, resize, switch theme, add a person and highlight a relationship path.

## Other bugs and UI problems

| Problem | Location | Evidence |
|---------|----------|----------|
| No error boundary: any render error blanks the whole page. | None anywhere in `frontend/src` | Seen |
| A dialog closes, losing what was typed, when a text selection is dragged and released outside it. | [Dialog.jsx:21](../frontend/src/components/ui/Dialog.jsx#L21) | Seen |
| The relationship calculator's person list cannot be used with the keyboard (mouse-down handler only). | [PersonPicker.jsx:42-52](../frontend/src/components/PersonPicker.jsx#L42) | Seen |
| "Add member" puts the cursor in "Related to" instead of "Name". | [MemberFormDialog.jsx:231](../frontend/src/components/MemberFormDialog.jsx#L231), [Dialog.jsx:12-15](../frontend/src/components/ui/Dialog.jsx#L12) | Seen |
| People with the same name cannot be told apart in pickers and search (no birth year shown). | [TreeToolbar.jsx:89](../frontend/src/components/TreeToolbar.jsx#L89), [PersonPicker.jsx:53](../frontend/src/components/PersonPicker.jsx#L53), [MemberFormDialog.jsx:208](../frontend/src/components/MemberFormDialog.jsx#L208) | Code |
| On phone width the Timeline tab is cut off and the header takes about a third of the screen. | [TreeToolbar.jsx:123](../frontend/src/components/TreeToolbar.jsx#L123), [AppHeader.jsx:19](../frontend/src/components/ui/AppHeader.jsx#L19) | Seen |
| Family view can list the same person twice (duplicate React key) when two of someone's partners share children. Rare. | [closeFamily.js:40-43](../frontend/src/graph/closeFamily.js#L40) | Stress |
| Family view counts a divorced ex's other children as step-children. | [closeFamily.js:40-43](../frontend/src/graph/closeFamily.js#L40) | Code |
| Timeline can fail to draw the selected person. Very rare (1 case in the test run). | [timeline.js](../frontend/src/graph/timeline.js) (exact line not traced) | Stress |
| The relationship calculator ignores marriages, and calls half-siblings "sibling". | [kinship.py:185-186](../backend/app/kinship.py#L185), [RelationshipPanel.jsx:69](../frontend/src/components/RelationshipPanel.jsx#L69) | Code |

## Input validation

| Problem | Location | Evidence |
|---------|----------|----------|
| A very large birth year (10^20) returns a 500 error. Negative years are accepted. | [people.py:27-28](../backend/app/people.py#L27), [people.py:38-39](../backend/app/people.py#L38) | Seen |
| Blank tree names are accepted. | [trees.py:14-19](../backend/app/trees.py#L14) | Seen |
| Blank account names are accepted at registration (account editing rejects them). | [auth.py:30](../backend/app/auth.py#L30) | Seen |
| A password of 8 spaces is accepted. | [auth.py:26](../backend/app/auth.py#L26) | Seen |
| No maximum lengths (a 1 MB person name was accepted). | [people.py:19-41](../backend/app/people.py#L19), [trees.py:14-19](../backend/app/trees.py#L14), [auth.py:29-32](../backend/app/auth.py#L29) | Seen |
| A parent can be younger than their child, and a parent can marry their own child. | [relationships.py:106](../backend/app/relationships.py#L106) onward | Seen |

## Security

| Problem | Location | Evidence |
|---------|----------|----------|
| Anyone who knows an email can lock its owner out: after 3 wrong tries, even the correct password gets a 429. | [auth.py:85-123](../backend/app/auth.py#L85) | Seen |
| No limit on password guessing when changing the password or deleting the account. | [auth.py:249](../backend/app/auth.py#L249), [auth.py:191-196](../backend/app/auth.py#L191) | Seen (change password) |
| The account email can be changed without the password, so a stolen session can take over the account. | [auth.py:219-235](../backend/app/auth.py#L219) | Code |
| Registration and email change reveal which emails are registered. | [auth.py:59-60](../backend/app/auth.py#L59), [auth.py:233-234](../backend/app/auth.py#L233) | Seen (registration) |
| Login timing reveals it too (89 ms for a real email, 7 ms for an unknown one). | [auth.py:132-136](../backend/app/auth.py#L132) | Seen |
| No rate limit on registration (already on the checklist, 3.8). | [auth.py:44-62](../backend/app/auth.py#L44) | Code |
| Tokens are kept in `localStorage` and cannot be revoked; logout and password change leave them valid. | [auth.js:12-13](../frontend/src/api/auth.js#L12), [auth.py:165-169](../backend/app/auth.py#L165) | Code |
| No security headers on the hosted site. | [render.yaml](../render.yaml) | Code |
| API docs are public. | [main.py:34-35](../backend/app/main.py#L34) | Code |

What held up: the Cypher queries reviewed are parameterized, and tree routes check ownership.

## Project and docs

| Problem | Location |
|---------|----------|
| The large demo tree cannot be rebuilt: there is no seed script. | [tasks.md:560](specs/tasks.md#L560) |
| README links a screenshot that does not exist (`docs/images/` is empty). | [README.md:7](../README.md#L7) |
| README is out of date: it describes two views, and says the calculator is not active. | [README.md:31](../README.md#L31), [README.md:40](../README.md#L40) |
| The frontend has no automated tests. | `frontend/package.json` |
| The frontend ships as one JavaScript file of about 996 kB (measured before the latest changes). | `npm run build` output |

## Check results

These ran during the first review. **Code has changed since, so rerun them before the demo.**

| Check | Result |
|-------|--------|
| `pytest` | 128 passed |
| `pytest tests/integration` (local Docker database) | 81 passed |
| `npm run lint` | Passed, 2 warnings |
| `npm run build` | Passed |
| `npm audit` | 0 vulnerabilities |

The local test database still holds the review's demo data and test users. The next integration run wipes it.

## Not checked

- Git history (only the repository owner runs git)
- The live site and the Render dashboard
- AuraDB data
- Python dependency vulnerabilities
- Code added after the first review, apart from the locations listed here
