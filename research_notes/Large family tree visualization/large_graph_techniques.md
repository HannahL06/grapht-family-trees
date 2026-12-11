# Large-graph readability and navigation techniques (Sigma.js / graphology), applied to family graphs

Version note: sigmajs.org docs now serve v4 content (v4.sigmajs.org 301-redirects to www.sigmajs.org). Every Sigma tip below is tagged v3 or v4 where the source says so. Untagged = documented on the current (v4) docs site.

## What do Sigma.js maintainers recommend for 10k-node graphs (settings, programs, reducers)?

### Takeaway
Sigma's own docs give concrete label-culling settings (labelDensity, labelGridCellSize, labelRenderedSizeThreshold), hide-on-move flags, and in v4 mostly GPU-side tuning (fewer edge paths, no edge antialiasing, opaque edges). I found no maintainer-authored "10k node recipe"; the rest is inferred from these settings.

### Cited Findings
- Label settings and defaults (v4 reference): `renderLabels` true; `hideLabelsOnMove` false; `hideEdgesOnMove` false; `labelRenderedSizeThreshold` 6 (min rendered node size in px for a label to show); `labelDensity` 1 (higher shows more, must be positive); `labelGridCellSize` 100 (grid cell size for density-based culling); `enableEdgeEvents` false ("has a performance cost"). — [Sigma settings reference](https://www.sigmajs.org/reference/settings/)
- Zoom/size settings: `zoomingRatio` 1.7, `zoomDuration` 250, `minCameraRatio`/`maxCameraRatio` default null, `itemSizesReference` default "positions", `zoomToSizeRatioFunction` default Math.sqrt. — [Sigma settings reference](https://www.sigmajs.org/reference/settings/)
- Node/edge sizes scale with the square root of the zoom ratio by default; passing `(ratio) => ratio` makes them scale linearly; `itemSizesReference: "screen"` restores v3 behavior (sizes are pixels at default zoom). Using "positions" plus a linear function makes sizes scale with layout positions at all zooms. — [Sigma sizes concept](https://www.sigmajs.org/concepts/sizes/)
- v4 changelog: itemSizesReference default changed from "screen" to "positions"; WebGL 1 dropped for WebGL 2; labels moved to WebGL via signed distance fields; `hidden`/`forceLabel` data attributes replaced by `visibility`/`labelVisibility` style properties; a declarative styles API "should replace nodeReducer and edgeReducer in most cases". — [Sigma CHANGELOG](https://github.com/jacomyal/sigma.js/blob/main/CHANGELOG.md)
- v3.0.0 changelog: programs API rewritten, WebGL instancing added (#1322), picking-based click/hover (#1382), `zoomToSizeRatioFunction` and `itemSizesReference` added (#1185), `labelRenderer`/`hoverRenderer` moved from settings into each node program renderer. — [Sigma CHANGELOG](https://github.com/jacomyal/sigma.js/blob/main/CHANGELOG.md)
- v4 performance page: register only the edge paths you need ("Every edge pays the vertex cost of the heaviest registered path"; default `pathLoop` is 66 vertices, so use only `pathLine()` if there are no self-loops); lower `pathLoop` (default 32 segments) and `pathCurved` (16) segments, e.g. to 12; keep `enableEdgeEvents` off (edge picking redraws all edges); raise `pickingDownSizingRatio` (default 2) for cheaper picking. — [Sigma performance how-to](https://www.sigmajs.org/how-to/technical/performance/)
- Same page: `antialiasEdges: false` "can gain up to 5x" GPU rendering, best for low-contrast edges; prefer solid colors close to the background over `opacity`/translucent colors because opaque fragments blend faster; on big graphs frames are limited by fragment shading/blending, not vertices (halving vertices cut frame time ~6% in their benchmark). Measure with `DEBUG_gpuTimerQueries` and `DEBUG_logRenderStats`. — [Sigma performance how-to](https://www.sigmajs.org/how-to/technical/performance/)
- v4 declarative styles: `styles.nodes` rules evaluated in order; attribute mapping supports `size: {attribute, min, max, minValue, maxValue}` (node size by a numeric attribute such as degree), categorical `color: {attribute, dict, defaultValue}` (community coloring), and conditional `when(attrs, state, graphState) => ...` / `then` blocks using `graphState.hasActiveSubgraph` and `state.isActive` (focus dimming). Opacity is a style property. — [Sigma colors-sizes how-to](https://www.sigmajs.org/how-to/nodes/colors-sizes/)
- v4 4.0.5/4.0.6 fixes: dropping nodes/edges no longer re-evaluates the whole graph; texture slots freed; hardcoded 4096 texture width replaced with MAX_TEXTURE_SIZE. — [Sigma CHANGELOG](https://github.com/jacomyal/sigma.js/blob/main/CHANGELOG.md)
- Sigma issue #991 (old, pre-v2): dropping ~3,200 nodes took ~25 s with numeric-string IDs; closed "wontfix" by stale bot, no maintainer fix. Mass node removal was historically slow; relevant if collapse/expand is implemented by add/drop rather than hiding. — [Issue #991](https://github.com/jacomyal/sigma.js/issues/991)
- Third-party claims (vendor, treat as biased): Linkurious says Sigma renders 100k edges with default styles but struggles with 5k nodes with icons. — [Ogma vs Sigma comparison](https://doc.linkurious.com/ogma/latest/compare/sigmajs.html) (surfaced via search; page itself not fetched)

### Inferences
- For a 3k-10k node graph, WebGL rendering itself is not the bottleneck; label clutter and edge fill-rate are. Practical starting config: raise `labelRenderedSizeThreshold` (e.g. 8-12), lower `labelDensity` (e.g. 0.5), keep `labelGridCellSize` ~100-150, `hideEdgesOnMove: true` on slow GPUs, `antialiasEdges: false`, only `pathLine`, edge events off. Values are my suggestions to tune, not maintainer-published numbers.
- `labelRenderedSizeThreshold` combined with node size by degree/importance means only big (important) nodes get labels at low zoom and more appear as the camera zooms in (sqrt size scaling by default; use `zoomToSizeRatioFunction: r => r` if you want faster size growth, so labels appear sooner on zoom).
- Prefer v4 declarative `styles` with `when` conditions over reducers for focus/dim, per the maintainers' changelog note; verify v3 projects still use `nodeReducer`/`edgeReducer`.

### Gaps
- No maintainer-written guidance specific to "10k nodes" found (GitHub discussions search did not surface any). No benchmark numbers for 10k nodes in Sigma beyond the performance page's relative figures.
- The exact semantics of `labelDensity` x `labelGridCellSize` (how many labels per cell) were not documented in the pages fetched.
- Sigma storybook/demo list (clusters, neighbor highlight, large graph) could not be fetched (redirected to v3 storybook, not read). The "hover-search-highlight" how-to returned 404.

## How do Neo4j Bloom, Linkurious/Ogma, Cytoscape handle labels, clusters, expansion at this scale?

### Takeaway
They all favor incremental expansion (neighbors on demand, with a cap), grouping/aggregation into visually distinct super-nodes, and an overview map, rather than rendering everything. Vendor performance numbers are marketing; there are no independent benchmarks.

### Cited Findings
- Bloom: "Expand nodes" adds immediate neighbors via right-click or Inspector, repeatable; expansion along specific relationship types/directions and an Advanced Expansion dialog; the Node query limit in Settings caps how many neighbors return. — [Bloom scene interactions](https://neo4j.com/docs/bloom-user-guide/current/bloom-visual-tour/bloom-scene-interactions/)
- Bloom: "Select related nodes" selects a node plus closest neighbors, and you can dismiss unselected nodes (ego-network-style focus). "Dismiss" removes nodes; filtered elements otherwise stay visible but greyed out and non-interactive. — [Bloom scene interactions](https://neo4j.com/docs/bloom-user-guide/current/bloom-visual-tour/bloom-scene-interactions/)
- Bloom: Group nodes merges 2+ selected nodes into one larger node (relationships to outside nodes still display individually); Group relationships shows a single arrow with a count. — [Bloom scene interactions](https://neo4j.com/docs/bloom-user-guide/current/bloom-visual-tour/bloom-scene-interactions/)
- Bloom: a Map in the bottom-right shows the whole scene and current viewport, draggable, with fit-to-screen; Force-based layout 1 is GPU-accelerated and dense, layout 2 slower but more spread, difference most visible on larger graphs. — [Bloom scene interactions](https://neo4j.com/docs/bloom-user-guide/current/bloom-visual-tour/bloom-scene-interactions/)
- Bloom has no native clustering found; Neo4j docs/blog suggest computing community/component IDs with Graph Data Science and filtering in Bloom. — [Neo4j CLARANS blog](https://neo4j.com/blog/developer/clustering-large-graphs-clarans/) (via search snippet)
- Ogma (Linkurious): documents node grouping, edge grouping, visual clustering, group-on-zoom, node collapsing and incremental expand/ungroup as examples; Ogma 5.3 (Sept 2025) lays out sub-clusters in parallel (claimed ~10x faster cluster layout); Ogma 6.0 geo clustering caches clusters and shows/hides on zoom. All vendor claims. — [Ogma docs](https://doc.linkurious.com/ogma/latest/), [Ogma 5.3 blog](https://linkurious.com/blog/ogma-5-3/), [Ogma 6.0 blog](https://linkurious.com/blog/ogma-6-0)
- Cytoscape.js: cytoscape-expand-collapse extension (compound nodes; `collapse`, `collapseRecursively`; suggests re-running a layout after) and i-Vis Lab complexity-management extension that adjusts layout after collapse/expand to preserve the mental map; fCoSE is the compound-aware force layout. — [expand-collapse README](https://unpkg.com/cytoscape-expand-collapse@4.1.1/README.md), [complexity-management](https://www.github.com/iVis-at-Bilkent/cytoscape.js-complexity-management)
- Linkurious comparison pages claim Cytoscape.js/D3 slow at around 10,000 elements. Vendor claim. — [Ogma vs Cytoscape](https://doc.linkurious.com/ogma/latest/compare/cytoscape.html)
- Anecdotal (Neo4j forum, 4.1 era): Bloom slowed on a small graph when the DB had ~50 node labels vs 5; workaround was limiting categories and using multiple perspectives. — [Neo4j community thread](https://community.neo4j.com/t/neo4j-bloom-graph-pattern-search-very-slows/44216)

### Inferences
- A consistent pattern across tools: (1) start from a small seed set (search result / ego), (2) expand with a cap and direction filter, (3) group repeated structure into a counted super-node, (4) keep an overview map. This maps well onto a family graph.

### Gaps
- Retina, Graphistry, KeyLines, Gephi label-culling behavior, and Observable notebooks were not researched (tool-call budget). Ogma/Cytoscape expand-collapse scaling numbers not found. Bloom's rendering limits not found in official docs.

## What techniques make a force-directed hairball show structure?

### Takeaway
Community detection (Louvain) for color and for collapsing into super-nodes, then hierarchical expansion, is the standard approach; edge bundling helps when a hierarchy exists. Hubs/low-degree hiding and filtering are straightforward with Sigma's style/visibility features.

### Cited Findings
- graphology-communities-louvain: `louvain.assign(graph)` writes a `community` node attribute (attribute name configurable via options); options include `resolution` (default 1; higher gives more communities), e.g. `louvain.assign(graph, {resolution: 0.8})`. Check the installed version for option names. — [graphology-communities-louvain README](https://unpkg.com/graphology-communities-louvain@2.0.2/README.md), [npm](https://www.npmjs.com/package/graphology-communities-louvain)
- ASK-GraphView (Abello, van Ham, Krishnan, IEEE TVCG 12(5), 2006): builds a cluster hierarchy from an arbitrary weighted undirected graph (up to 16M edges), enforces maximum fan-out by recursive clustering, and users navigate top-down by expanding individual clusters. — [PubMed record](https://pubmed.ncbi.nlm.nih.gov/17080786)
- Hierarchical Edge Bundles (Holten, IEEE TVCG 12(5), 741-748, 2006): for compound graphs (a hierarchy plus extra adjacency relations), edges are drawn as B-splines bent toward the tree path between endpoints, reducing clutter and combinable with existing tree layouts. — [TU/e record](https://research.tue.nl/en/publications/hierarchical-edge-bundles-visualization-of-adjacency-relations-in/)
- v4 `styles` can express categorical community colors (`dict`) and dim non-focused nodes (`hasActiveSubgraph`). — [Sigma colors-sizes how-to](https://www.sigmajs.org/how-to/nodes/colors-sizes/)
- Othram Maps (genealogy): replaces the node-link view with a bubble plot at global zoom (each bubble a dense region; size/color = count), switches to normal nodes and lines when zooming in; tiles loaded on demand. — [Othram global view](https://othram.com/research/feature-preview/visualizing-massive-trees-with-the-new-global-view-in-othram-maps)

### Inferences
- Implementable recipe in Sigma + graphology: run Louvain, color by community, compute community centroids, render collapsed communities as super-nodes (size = member count) and swap to members on click or when `camera.ratio` crosses a threshold (semantic zoom). Cluster hulls are not a built-in Sigma feature; would need a custom layer/canvas overlay (I did not find a cited Sigma example; treat as unverified).
- Hiding low-degree nodes: set `visibility`/`hidden` for degree < k at far zoom, reveal on zoom. Degree-based `size` mapping via `size: {attribute: "degree", min, max}` handles prominence.
- Hierarchical edge bundling only fits if a tree hierarchy exists; a family graph's descendant tree is such a hierarchy, so cross-links (marriages, second relationships) could be bundled along the tree path. This is my suggestion, not something I found implemented in Sigma.

### Gaps
- No cited Sigma example of convex-hull cluster overlays, super-node collapse, or edge bundling. The "Graph visualization at scale" paper and Jacomy's blog were not located/fetched. Gephi/Retina/Graphistry techniques not covered.

## Camera animation, search-to-focus, neighborhood focus, overview, progressive loading

### Takeaway
Sigma v4 provides `camera.animate`, and `@sigma/utils` has `fitViewportToNodes` and `getNodesInViewport` (the latter enables viewport-based LOD). Ego-network and progressive loading are patterns, not built-ins.

### Cited Findings
- `camera.animate({x, y, ratio}, {duration})` returns a Promise; `camera.setState` for instant moves; `camera.reset()`, `zoomIn()`, `zoomOut({factor})` (default factor 1.5). `fitViewportToNodes(renderer, ids, {animate: true})` and `getNodesInViewport(renderer)` come from `@sigma/utils`. — [Sigma camera/viewport how-to](https://www.sigmajs.org/how-to/interactivity/camera-viewport/)
- Camera x/y/ratio are in normalized camera space, not raw graph coordinates (from search-result summary; exact helper names unverified). — [Sigma camera docs search result](https://v4.sigmajs.org/how-to/interactivity/camera-viewport/)
- Bloom "Select related nodes" + dismiss, and expand with a node query limit, are the commercial equivalents of ego-network focus and capped progressive loading. — [Bloom scene interactions](https://neo4j.com/docs/bloom-user-guide/current/bloom-visual-tour/bloom-scene-interactions/)
- Othram loads tree tiles on demand and renders only nodes/edges near the current position. — [Othram global view](https://othram.com/research/feature-preview/visualizing-massive-trees-with-the-new-global-view-in-othram-maps)
- Bloom's overview Map: [Bloom docs](https://neo4j.com/docs/bloom-user-guide/current/bloom-visual-tour/bloom-scene-interactions/). Sigma has no built-in minimap found in the pages read.

### Inferences
- Search-to-focus: look up node's display coordinates (via `renderer.getNodeDisplayData(id)`, which I recall from Sigma's API but did not verify in fetched docs) and `camera.animate({x, y, ratio: small})`; then set the node as active and dim non-neighbors.
- N-hop ego view: BFS in graphology (e.g. `graphology-traversal` bfsFromNode with depth cutoff) to a Set; hide nodes outside Set via style conditions or `visibility`. Hiding rather than dropping avoids the slow mass-removal pattern from issue #991 (older version).
- A minimap could be a second small Sigma instance or canvas drawing node positions plus a viewport rectangle (unverified approach).

### Gaps
- No cited fisheye implementation for Sigma. No cited server-side progressive-loading example for Sigma. Minimap plugin existence unconfirmed.

## Specific recommendations for a family graph (generation/rank, branches/descendant sub-trees)

### Takeaway
Family-specific research (GeneaQuilts, Othram, MyHeritage) agrees: do not show everything as a node-link hairball; use overview aggregation, focus on a person with limited generations, and load on demand. Generation and branch attributes give natural LOD and collapse keys.

### Cited Findings
- GeneaQuilts (INRIA/Aviz): represents genealogies as a diagonally-filled matrix (rows individuals, columns nuclear families), designed for up to several thousand individuals, with overview, timeline, search/filter and "Bring & Slide" navigation. — [GeneaQuilts](https://aviz.saclay.inria.fr/geneaquilts)
- Othram Maps: bubble-cluster global view for large trees (GEDCOM of 12,000+ people cited), tiles loaded on demand, home-view recenter switching to bubbles on large trees. — [Othram global view](https://othram.com/research/feature-preview/visualizing-massive-trees-with-the-new-global-view-in-othram-maps)
- MyHeritage extended its Relationship Diagram to trees over 10,000 profiles by showing a step-by-step path view (scroll layout) rather than the whole graph; may take "a few moments" to load. — [MyHeritage](https://magazine.myheritage.com/myheritage-news/new-relationship-diagram-now-supports-very-large-family-trees/)
- Descendancy views are noted as growing very quickly and hard to navigate; dynamic descendancy trees show multiple generations with a focus line (BYU presentation, via search snippet). — [FHTW 2014 presentation](https://fhtw.byu.edu/conf/2014/cheatham-virtual-presentation-fhtw2014.pdf)
- SpaceTree-style interfaces represent unexpanded subtrees with icons (search-summary claim, not verified at source). — see search results above
- Related published genealogy-visualization papers surfaced (not read): [Utah genealogy TVCG 2010](https://www.sci.utah.edu/~csilva/papers/tvcg2010a.pdf), [TU Wien clustering/recursive subdivision for large genealogies](https://repositum.tuwien.at/handle/20.500.12708/220457), [Heer genvis](https://homes.cs.washington.edu/~jheer/files/genvis.pdf), [Utah Lineage 2018](https://sci.utah.edu/~vdl/papers/2018_tvcg_lineage.pdf).

### Inferences (my design suggestions, built on the cited tool capabilities)
- Rank/generation as a layout/LOD axis: if nodes have a generation, use a layered (y = generation) layout instead of, or to seed, force-directed layout; the hairball largely disappears for descendant trees. Use generation for size (earlier generations bigger) and for label priority via node size so `labelRenderedSizeThreshold` culls descendants' labels at low zoom.
- Branch = community: use branch ID as the cluster key instead of Louvain (exact, stable, meaningful). Louvain is only needed for cross-branch structure (marriages).
- Collapse/expand: collapse each branch (descendant sub-tree below a chosen ancestor) to one super-node with a count; expand on click and animate the camera. Implement by `visibility`/hidden toggling on members plus a super-node, rather than add/drop, for performance.
- Semantic zoom thresholds on `camera.getState().ratio`: far = branch super-nodes only; mid = key ancestors/high-degree + generation-limited nodes, no edges for hidden; near = all nodes + labels.
- Focus: on selecting/searching a person show ancestors and descendants up to N generations (BFS on parent/child edges only, depth cap), dim the rest (v4 `hasActiveSubgraph` style) and animate the camera with `fitViewportToNodes`. Mirror Bloom's "node query limit": cap per-expansion count with a "show N more" item.
- Hide marriage/cross-link edges by default and show them only for the focus set; edges between collapsed branches aggregate into a single counted edge (Bloom's "group relationships").
- For server-side progressive loading, follow Othram: load by branch/generation window or viewport tile, with aggregated branch summaries (counts) precomputed server-side.

### Gaps
- No Sigma-specific family-tree example found. GeneaQuilts/Utah/TU Wien papers only skimmed via abstracts/summary pages; no quantitative evaluation extracted. Observable notebooks, Gephi, Retina, Graphistry, KeyLines examples not covered.
