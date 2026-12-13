# Open-source family-tree visualization libraries and apps (GitHub survey)

Stars / pushed_at are from the GitHub API (api.github.com/repos/...) fetched 2026-12-09. "pushed_at" is last push, not necessarily last release.

## Q1. Which libraries are proven at 3,000 to 10,000 people, and how (code-level technique)?

### Takeaway
No tree-layout library surveyed publishes a benchmark at 3k to 10k people. The only large-scale evidence is vendor or design-doc claims: Othram (12k+ individuals, tile-based load-on-demand), BALKAN (lazy loading, indirect OrgChart numbers) and Topola 4's incremental redraw design. Scaling in practice comes from never laying out or drawing the full tree: windowed focus, expanders, on-demand loading and clustered overview.

### Cited Findings
- Topola's published benchmark-like data is thin: TOPOLA4_DESIGN.md gives no overall rendering benchmark, only ~20 microseconds setup cost per one-node block. Techniques it does document: canvas-based text measurer with cache up to 200,000 entries (no DOM reflow), previous layout + per-node signatures so only changed nodes redraw, interruptible transitions, ancestor walks done with lists instead of recursion to avoid stack limits on deep trees — [TOPOLA4_DESIGN.md](https://raw.githubusercontent.com/PeWu/topola/master/TOPOLA4_DESIGN.md)
- Topola layout is a pure calculation with no DOM (`computeLayout()` in `topola/core`, usable with `createFixedTextMeasurer()`); a separate painter draws SVG — [Topola README](https://github.com/PeWu/topola), [design doc](https://raw.githubusercontent.com/PeWu/topola/master/TOPOLA4_DESIGN.md)
- Othram Maps: example GEDCOM has 12,000+ individuals, trees beyond 10,000 seen. Loading everything at once gives sluggish performance and browser crashes at tens of thousands of nodes; they use a "global view" of density bubbles (clusters) and tile-based load-on-demand that renders only nodes/edges near the current viewport. Rendering tech and layout algorithm are not disclosed — [Othram](https://othram.com/research/feature-preview/visualizing-massive-trees-with-the-new-global-view-in-othram-maps)
- BALKAN FamilyTreeJS is SVG-based, built on their OrgChart JS; their OrgChart performance page shows 5,000-node and 25,000-node examples and advises loading only visible node data, fetching full data on click. These are OrgChart numbers, not FamilyTreeJS — [BALKAN search results](https://balkan.app/FamilyTreeJS2/Docs/LoadOnDemand), [OrgChart perf](https://balkan.app/OrgChartJS/Docs/Performance)
- d3-dag Sugiyama: 184-node genealogy graph takes 5.1 ms (`fast`), 49 ms (`medium`, default); `fast` ~4x faster than dagre v3 per README, and `slow` is "small graphs only". Largest reported size is only 184 nodes — [d3-dag README](https://github.com/erikbrinkman/d3-dag)
- family-chart's own layout code has quadratic behavior: `data_stash.find` linear scans inside child/parent getters, nested scans in `setupChildrenAndParents` and `setupTid`, hierarchies rebuilt on every call. (Read via a source-summarizing fetch tool, so treat as moderately reliable.) Premium edition lists "Performance Optimizations" without detail — [calculate-tree.ts](https://raw.githubusercontent.com/donatso/family-chart/master/src/layout/calculate-tree.ts), [README](https://github.com/donatso/family-chart)
- graphology-layout-forceatlas2: optional Barnes-Hut (`barnesHutOptimize`, O(n log n) vs O(n^2) default), web worker variant (`start/stop/kill`), `inferSettings(graph)` — [graphology FA2 README](https://github.com/graphology/graphology/tree/master/src/layout-forceatlas2)
- Sigma.js describes itself as a library for "visualizing graphs of thousands of nodes and edges" (WebGL renderer; the WebGL part is from my background knowledge, not fetched) — [sigma.js](https://github.com/jacomyal/sigma.js)
- Another general datum: an ~48,000-person GEDCOM in yEd was sluggish due to render time of the large graph — [yEd support thread via search](https://yed.yworks.com/support/qa/4278/for-thomas-here-is-my-gedcom)
- No report found of Topola Viewer performance on large GEDCOMs — search result.

### Inferences
- Because every dedicated tree library either depends on SVG DOM or has O(n^2) preprocessing, a 3k to 10k tree is only practical if you render a bounded window (generations around focus, collapsed branches) or use a canvas/WebGL renderer such as Sigma with a precomputed/custom layout.
- Precomputing a custom layered layout (couple-units, generation rows) and feeding x/y to graphology/Sigma sidesteps all the DOM limits; Sigma handles the rendering cost, so layout compute (not drawing) becomes the cost to bound.

### Gaps
- No actual benchmark at 3k to 10k for family-chart, Topola, relatives-tree, dTree, or BALKAN found. relatives-tree has a `benchmarks` folder (per README) whose results I could not read.
- Did not check issues trackers for performance reports.

## Q2. How do they place couples and children so children sit under their parents (algorithm)?

### Takeaway
Three patterns: (a) d3-hierarchy/flextree tidy tree on couple/family units (Topola, family-chart, dTree-style marriage nodes); (b) custom "unit" based placement with overlap correction (relatives-tree); (c) general layered Sugiyama over a bipartite person/family graph (dagre, d3-dag, ELK).

### Cited Findings
- Topola: two-stage layout then paint. Each node positioned around a "seam" at the join of its partners; marriage boxes hang on the downstream side. d3-hierarchy and d3-flextree do sibling spacing/tidy placement; each depth row equalized. Hourglass chart = ancestor pass + descendant pass around start person. "All Relatives" builds one descendant block per ancestor couple, packs blocks in a staircase; remarried direct ancestors put extra marriages on the outer side to avoid crossing direct-line links — [design doc](https://raw.githubusercontent.com/PeWu/topola/master/TOPOLA4_DESIGN.md)
- Topola data model: plain `ModelData` with `indis` and `fams` arrays (GEDCOM-style; families are first-class); graph adapter reconciles one-sided links and records problems instead of failing — [design doc](https://raw.githubusercontent.com/PeWu/topola/master/TOPOLA4_DESIGN.md)
- family-chart: `calculateTree` builds two d3 hierarchies (descendants via `rels.children`, ancestors via `rels.parents`), lays out each with `d3.tree().nodeSize(...)` with a custom separation (+0.25 different parents, +0.5 per spouse, +0.125 half siblings), aligns roots, merges, then `setupSpouses` places partners beside the person after the tree layout (males left, females right, `<id>-spouse-<i>` tids). Options `ancestry_depth`, `progeny_depth`, `one_level_rels`; `trimTree` cuts beyond limits. Duplicate people (pedigree collapse) handled via `duplicate_branch_toggle`, creating `--x1`, `--x2` ids with a toggle to show one copy — [calculate-tree.ts](https://raw.githubusercontent.com/donatso/family-chart/master/src/layout/calculate-tree.ts)
- relatives-tree: person nodes have `id, gender, parents, children, siblings, spouses` with relation types (e.g. "blood"); `calcTree(nodes, {rootId})`; source dirs `children, connectors, middle, parents`; `middle` has `correctOverlaps.ts`, which moves shared nodes between a blood family and an adopted family to one side and prunes duplicates from the adopted side, then recalculates unit shifts. Tiny (~3.23 kB), no deps, MIT. Layout algorithm is otherwise not documented in the README — [README](https://github.com/SanichKotikov/relatives-tree), [correctOverlaps.ts](https://raw.githubusercontent.com/SanichKotikov/relatives-tree/master/src/middle/correctOverlaps.ts)
- dTree: nested data; each person has `marriages[]`, each marriage has exactly one `spouse` and a `children` list; marriage nodes (default hidden) are connectors; `depthOffset` shifts generational height; needs D3 v4 and lodash; exact layout algorithm not described — [dTree README](https://github.com/ErikGartner/dTree)
- d3-dag offers Sugiyama (default), Zherebko, Grid layouts; dagre-compatible API; its README benchmark is on a genealogy graph — [d3-dag](https://github.com/erikbrinkman/d3-dag)
- ELK "layered" is a Sugiyama-style layered algorithm; other algorithms stress, mrtree, radial, force, disco — [elkjs](https://github.com/kieler/elkjs)

### Inferences
- The robust genealogy pattern is: model families/couples as units (Topola: `fams`; dTree: marriage node), then run a tidy-tree/layered layout on units so a child sits centred under the couple. Using person+family bipartite DAG with dagre/ELK/d3-dag gives the same result but with generation-misalignment risks (not verified here).
- family-chart places spouses after layout (post-hoc offsets), which is simple but can break spacing for multiple spouses; Topola reserves extents in the layout, which is more robust.

### Gaps
- Could not read relatives-tree's `create.ts` and `index.ts` to describe its unit placement; no dagre-for-genealogy specifics (dummy family nodes) were verified from sources.
- No source on how Topola/family-chart handle multiple spouses with children across all marriages beyond the above.

## Q3. Which have collapse/expand or "N generations around focus" built in, and how?

### Takeaway
Topola, family-chart, BALKAN FamilyTreeJS 2 and Gramps Web have focus-person navigation with generation limits and/or expanders; Topola's implementation is the most explicit and reusable conceptually.

### Cited Findings
- Topola: `maxAncestorGenerations` / `maxDescendantGenerations` (0 disables a side), `baseGeneration`, `expanders: true`. Host owns a set of collapsed expander keys (node id + slot); tree builder reads this set and suppresses expanders at generation limits and on omitted marriage branches; node IDs deterministic so keys are stable when a family appears more than once — [README](https://github.com/PeWu/topola), [design doc](https://raw.githubusercontent.com/PeWu/topola/master/TOPOLA4_DESIGN.md)
- family-chart: `main_id` = focus person; `ancestry_depth`, `progeny_depth`, `one_level_rels` limits via `trimTree` before duplicate handling — [calculate-tree.ts](https://raw.githubusercontent.com/donatso/family-chart/master/src/layout/calculate-tree.ts)
- BALKAN FamilyTreeJS 2: `onDemand(cb)` fires on node expand with `args.ids`; `onFocusButtonClick(cb)` fires with `args.newFocusId`; host fetches members and calls `addFamilyMembers(data).draw(id)` — [Load on Demand](https://balkan.app/FamilyTreeJS2/Docs/LoadOnDemand)
- Gramps Web: ancestor, descendant, fan and hourglass charts; a chevron on the selected person lists children (or parents), choosing a person recentres the chart — [Gramps Web tree guide](https://www.grampsweb.org/user-guide/tree/)
- Othram: clustered global view (bubbles sized/coloured by population) that transitions to node-level view on click/zoom — [Othram](https://othram.com/research/feature-preview/visualizing-massive-trees-with-the-new-global-view-in-othram-maps)
- dTree provides `zoomToNode`, `zoomToFit` etc. but no collapse feature was seen in its README — [dTree](https://github.com/ErikGartner/dTree)

### Inferences
- For Sigma + graphology: "focus + N generations" is naturally a BFS/ancestor-descendant subgraph extraction; collapsed-set keyed by stable (node id, slot) keys (Topola) is a good state design.

### Gaps
- Gramps Web charts' underlying library not confirmed (the frontend repo shows `graphvizlib.wasm` and Lit; I could not read package.json). One source says Gramps Web has a separate "relationship chart" in Graphviz-style rows (inferred, unconfirmed).

## Q4. Best to borrow ideas/code from for a Sigma.js + graphology app (license-compatible)

### Takeaway
Best idea sources: Topola (Apache-2.0; pure-computation layout core with no DOM, family-unit model, expander keys), family-chart (MIT; ancestor/descendant two-hierarchy approach, duplicate toggling), d3-dag (MIT; fast Sugiyama, genealogy-benchmarked, dagre-like API), @dagrejs/dagre (MIT), graphology layouts for non-hierarchical overview. Avoid copying GPL code (pedigreejs, webtrees-fan-chart) and Gramps Web (AGPL) and BALKAN (commercial) into a non-GPL app.

### Cited Findings (repo table; stars/pushed as of 2026-12-09 API)
| Repo | Stars | Last push | License | Notes |
|---|---|---|---|---|
| [donatso/family-chart](https://github.com/donatso/family-chart) | 806 | 2026-04-08 | MIT | d3, SVG/HTML cards, TS; premium add-ons exist |
| [PeWu/topola](https://github.com/PeWu/topola) | 123 | 2026-12-08 | Apache-2.0 | layout engine, ESM + TS, SVG via D3 |
| [PeWu/topola-viewer](https://github.com/PeWu/topola-viewer) | 356 | 2026-12-08 | Apache-2.0 | GEDCOM viewer app using Topola |
| [ErikGartner/dTree](https://github.com/ErikGartner/dTree) | 559 | 2024-05-14 | MIT | old (D3 v4, lodash), marriage nodes |
| [SanichKotikov/relatives-tree](https://github.com/SanichKotikov/relatives-tree) | 57 | 2025-03-23 | MIT | calc-only, no deps, renderer-agnostic (canvas example) |
| [SanichKotikov/react-family-tree](https://github.com/SanichKotikov/react-family-tree) | 71 | 2024-07-11 | MIT | React wrapper over relatives-tree |
| [gramps-project/gramps-web](https://github.com/gramps-project/gramps-web) | 1,903 | 2026-12-08 | AGPL-3.0 | Lit web components UI; charts: ancestor/descendant/fan/hourglass |
| [erikbrinkman/d3-dag](https://github.com/erikbrinkman/d3-dag) | 1,539 | 2026-12-01 | MIT | Sugiyama/Zherebko/Grid; dagre-compatible API |
| [dagrejs/dagre](https://github.com/dagrejs/dagre) | 5,880 | 2026-11-24 | MIT | classic layered layout |
| [kieler/elkjs](https://github.com/kieler/elkjs) | 2,949 | 2026-12-07 | API says NOASSERTION (underlying ELK is EPL-2.0 per my background knowledge, unverified) | GWT-compiled Java; workers supported; large (~500KB per d3-dag README) |
| [jacomyal/sigma.js](https://github.com/jacomyal/sigma.js) | 12,274 | 2026-11-27 | MIT | target renderer |
| [CCGE-BOADICEA/pedigreejs](https://github.com/CCGE-BOADICEA/pedigreejs) | 79 | 2026-10-22 | GPL-3.0 | clinical pedigrees; README gives no layout/data model details |
| [magicsunday/webtrees-fan-chart](https://github.com/magicsunday/webtrees-fan-chart) | 68 | 2026-12-08 | GPL-3.0 | D3 ancestor fan chart (up to 10 generations per search summary), webtrees module |
| BALKAN FamilyTreeJS (balkan.app, closed source) | n/a | n/a | Commercial; 30-day trial non-commercial only | prices from blog: 495 / 1895 / 4995 EUR (undated) — [EULA](https://balkan.app/FamilyTreeJS2/Legal/EULA) |

- graphology layouts: forceatlas2 (sync + worker, Barnes-Hut), noverlap (iterative, may not converge, sync + worker), circlepack and force layouts exist as graphology standard-library packages and have react-sigma hooks — [FA2](https://github.com/graphology/graphology/tree/master/src/layout-forceatlas2), [noverlap](https://graphology.github.io/standard-library/layout-noverlap), [react-sigma layouts](https://sim51.github.io/react-sigma/docs/example/layouts)
- Cytoscape layout adapters exist: cytoscape-fcose (faster successor to CoSE, ~2x per one source), cose-bilkent (compound-graph spring embedder), cytoscape-dagre, cytoscape-elk (wrapping elkjs) — [fcose](https://npmjs.com/package/cytoscape-fcose), [cose-bilkent](https://npmjs.com/package/cytoscape-cose-bilkent), [cytoscape-elk](https://npmjs.com/package/cytoscape-elk). Licenses and star counts not verified.
- Other relevant repos surfaced but not examined: [nliautaud/gedcom-svg-fanchart](https://www.github.com/nliautaud/gedcom-svg-fanchart), [cdash/d3-pedigree-examples](https://www.github.com/cdash/d3-pedigree-examples), [jepst/familyviewer](https://github.com/jepst/familyviewer).
- No dedicated standalone d3 fan-chart library found; webtrees-fan-chart is closest.

### Inferences
- Most reusable for this stack: (1) Topola's `topola/core` `computeLayout()` (Apache-2.0, DOM-free; compute positions, push x/y into graphology, draw in Sigma — would need verification that its output type exposes per-node coordinates); (2) d3-dag `fast` Sugiyama on a person+family bipartite DAG; (3) family-chart's two-hierarchy ancestor/descendant approach and duplicate-toggle concept (algorithm is simple enough to reimplement, avoiding quadratic lookups with Maps).
- graphology force/noverlap layouts are not generation-aware; they suit an overview or cluster view (cf. Othram global view), not the primary pedigree layout.
- Cousin marriages/pedigree collapse: family-chart's `--xN` duplicate ids and Topola's stable expander keys for repeated families are the only documented approaches found.

### Gaps
- Did not verify elkjs license by reading LICENSE.md; star counts/licenses for Cytoscape extensions not fetched; Gramps Web chart library not confirmed; kinship/"pedigree" libraries other than pedigreejs and gedcom-viewer/ged-viewer repos not examined; no explicit "large family tree demo" with thousands of nodes found beyond Othram's description.
- Tool budget exceeded the suggested range; source code of several repos was read only through summarizing fetches.
