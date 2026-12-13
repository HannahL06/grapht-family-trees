# Schedule

**Scope is fixed at the full plan.** The schedule is a guide, not a requirement. Work hours are volatile, so ~3 hrs/week is a baseline; do more when possible and see how far it gets.
Hours are the real unit; week numbers are projections that slide with actual pace.
**Rule of thumb:** one 1–2 hr task per session.

## Estimated hours per task

| Phase | Tasks | Est. hrs | Cumulative hrs | Projected weeks (@3/wk) |
|---|---|---|---|---|
| 1 Backend foundations | 1.1 (2) 1.2 (1) 1.3 (1) 1.4 (1.5) 1.5 (1) 1.6 (1.5) 1.7 (1.5) 1.8 (1.5) 1.9 (1.5) 1.10 (2) 1.11 (1.5) | 16 | 16 | 1–6 |
| 2 Preliminary UI | 2.1 (1) 2.2 (1) 2.x (4) 2.y (2.5) 2.z (1) 2.3 (1.5) 2.4 (2) 2.5 (2) 2.6 (2.5) 2.7 (3.5) 2.8 (1.5) 2.9 (1.5) 2.10 (1.5) | 25.5 | 41.5 | 7–14 |
| 3 Algorithm, access, security | 3.0 (2) 3.1 (1.5) 3.1a (1.5) 3.2 (2.5) 3.3 (1.5) 3.4 (1.5) 3.5 (1.5) 3.6 (2) 3.7 (2) 3.8 (2) 3.9 (1.5) 3.10 (3) | 22.5 | 64 | 15–21 |
| 4 UI updates | 4.1 (done in 2.7) 4.2a (3.5) 4.3 (2) 4.4 (3) 4.5 (2) 4.6 (1.5) | 12 | 76 | 22–25 |
| 5 Testing & deploy | 5.1 (1) 5.2 (1) 5.3 (0.5) 5.4 (2) 5.x (1.5) 5.5 (2) 5.6 (2.5) 5.7 (3) | 13.5 | ~89.5 | 26–29 |
| 6 Buffer / write-up | 6.1 slipped work, 6.2 write-up support | 6–12 | ~95.5–101.5 | 30–33 |

**Not in the totals:** 6.3–6.9 are optional features (custom fields ~3, field templates 2–3, starter templates 1–2, bulk add 3–4, voice/AI tree 12–20, home person and invite by email not estimated; ~21–32+ hrs in all) and 6.10 is the backlog. Also optional and outside the totals: **4.4a 3D Explore view (~4 hrs)**, added 2026-12-09. They only happen with time left after Phase 6's buffer.

**Projected finish: ~week 30–32 at 3 hrs/week** (recent pace has been closer to 6 hrs/week, which would finish much sooner). Estimates include reviewing and testing agent output; they are guesses until real pace data accumulates.

**Re-estimated 2026-11-02, after Phase 1 and Tasks 2.1–2.2:** added 2.x visual design foundation (3 hrs) and 5.x frontend deployment (1.5 hrs); raised 2.7, 4.1 and 4.4 because Sigma.js is renderer-only, so the force layout, hierarchical layout and collapse/expand are assembled by hand instead of coming built in.

**Re-estimated 2026-11-04, after the UI mock-ups:** Phase 2 grew from 14.5 to 24.5 hrs and the projected finish moved by about two weeks. Added: 2.y backend work (marriage year, relatives endpoint, member counts), 2.8 Members page, 2.9 Member page, 2.10 Landing page; 2.x grew to 4 hrs for the Tailwind foundation, and 2.4–2.6 grew because the screens and add/edit/delete flows are richer than the old plain forms. Removed 4.2 (covered by 2.5, 2.6 and 2.9) and trimmed 4.6 to a consistency pass.

**Re-estimated 2026-12-07, before Phase 3:** added relationship-route highlighting, so the UI can light up every route between two people. 3.2 grew from 1.5 to 2.5 hrs (the new `trace_route` function and its tests) and 4.3 from 1.5 to 2 hrs (highlighting in the graph); about 1.5 hrs in total.

**Re-estimated 2026-12-07, after a review of testing gaps:** about 9.5 hrs added. New: 3.0 test setup (2; unit/integration split, separate Docker test database, shared users), 3.9 parent-loop check (1.5), 3.10 backend test gaps and two bugs they expose (3), 5.7 frontend unit tests with Vitest (3); 3.8 grew by 0.5 to use the refresh token. 5.3 shrank from 1 to 0.5 because the CI workflow is already drafted (unit and integration tests run on every pull request).

## Re-estimate checkpoints
- After Task 1.1 (Cypher spike): was it faster or slower than 2 hrs? Adjust Phase 3 up or down.
- After Phase 1: compare actual vs. estimated hours; recompute the finish date.

## Fallback cut order (not active — only if you later decide to trade scope for time)
Scope is not being cut now. If that changes, cut in this order:
1. 5.5 E2E test — 2 hrs
2. 4.4 Branch collapse/expand — 2 hrs
3. 4.1 Traditional layout / second view mode — 1 hr (+ ~1 hr of related polish)
4. Owner-only access (skip 3.5, 3.6, 3.7, 4.5) — ~7.5 hrs (~2.5 weeks). The true floor.

Cutting 1–3 saves ~5 hrs (~1.5 weeks); adding 4 saves ~4 weeks total.

## Actuals log
Add a row each session. Use it to recompute the projected finish at each checkpoint.

| Date | Task | Est. hrs | Actual hrs | Notes |
|---|---|---|---|---|
| 2026-10-20 | 1.1 Cypher spike | 2 | 1.5 | Done; found direct-line (distance 0) rule and path-explosion pitfall |
| 2026-10-20 | 1.2 Python scaffold | 1 | 0.75 | Done by agent; time = reviewing + running it |
| 2026-10-21 | 1.3 Neo4j connection | 1.5 | 0.75 | Built, tested against real AuraDB |
| 2026-10-21 | 1.4 Seed script (20 people) | 1.5 | 0.5 | First version had a cousin-structure bug, caught and fixed; verified Eli/Ivy share grandparents |
| 2026-12-07 | 3.1 Cypher BFS ancestor query | 1.5 | 1 | Ran the one-generation query by hand in Aura, then the generation-by-generation loop; output for Uma matches the seed (Ada `{3: {Cora, Dan}}`). Also records child ids for route highlighting. 7 unit tests pass; the real query gets an integration test in 3.4 |
| 2026-12-07 | 3.2 Ancestor intersection and path finding | 2.5 | 0.75 | `find_common_ancestors` and `trace_route` written as pure functions; added the routes-must-split rule (so siblings aren't also cousins), `via_a`/`via_b`, and `trace_route`'s `first_steps`. All 3.1/3.2 unit tests pass. Renamed `analysis.py` to `relationship_analysis.py`. |
| 2026-12-08 | 3.3 Relationship classification | 1.5 | 1.5 | `classify_relationship` with match/case; added gendered labels (`LABELS`, `specific_label`, using B's stored gender, neutral fallback). All classification tests pass. |
| 2026-12-08 | 3.1a Single-query ancestor climb with APOC | 1.5 (added) | 1.5 | Checked APOC on Aura, ran the `expandConfig` climb by hand for Uma (matched 3.1). Replaced `get_parents` and the loop; climb tests moved to integration; APOC turned on in CI. Its 7 integration tests pass against the Docker test database (3.0). |
| 2026-12-09 | 3.4 Relationship-path API endpoint | 1.5 | 0.25 | `get_relationship_path` plus `_get_pair` and `_names`; four queries per request. Returns `{person_a, person_b, paths}` (an object so fields can be added later; empty `paths` = not related). All 10 endpoint tests pass against Docker; checked against the real seed data in AuraDB. |
| 2026-12-09 | 3.0 Test setup, shared users | 2 | 1.5 | Docker test database, unit/integration split, files split by feature; `owner_client` and `other_client` registered once per run (11 registrations per run); integration suite about 11 s, was about 5 min on Aura. Removed six empty package folders that hid the real modules. |

## Open
- Hard deadline date: **TBD**. Not needed while scope is fixed, but it decides when cuts would become necessary.
