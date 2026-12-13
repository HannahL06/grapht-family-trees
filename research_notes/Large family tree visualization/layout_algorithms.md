# Layout algorithms for very large, wide, layered family-tree graphs

Method note: web tools returned limited full-text (several PDFs were unreadable binary; abstract pages only). Cited findings are only what a fetched/search-returned source stated. Implementation detail from the researcher's own background knowledge is placed under "Inferences" and labelled as unverified-by-source, so the report writer can weigh it.

## 1. Which algorithm gives children-under-parents positioning in linear / n log n time for couple-unit graphs? (Sugiyama costs, Brandes-Köpf, Reingold-Tilford/Walker/Buchheim, DAG adaptation)

### Takeaway
Use a tidy-tree (Reingold-Tilford / Walker / Buchheim, linear time) on a spanning *descendant* tree whose nodes are couple-units, then add the remaining edges (second parent-couple links, pedigree collapse, cousin marriages) as non-tree edges drawn on top. Brandes-Köpf is the linear-time alternative if you keep a layered (Sugiyama) pipeline, but it needs the 2020 erratum fixes, and the ordering/crossing-minimization phase is the cost bottleneck.

### Cited Findings
- Reingold-Tilford draws each subtree independently then shifts it as a unit; three mechanisms keep it efficient: "mods" (a shift stored on a subtree root as an offset for its descendants, O(1) per move), "contours" (left/right extremes per depth) and "threads" (links from a shallower contour to the next node on a deeper one, so contours are walked without rescanning). — [pymag-trees walkthrough](https://llimllib.github.io/pymag-trees/)
- Buchheim et al. (2002) extend this to n-ary trees in O(n): conflicts between non-adjacent subtrees are recorded as pending `change`/`shift` on the right sibling and applied in one pass (`execute_shifts`) after all children are placed; an `ancestor` pointer identifies which sibling subtree a conflicting contour node belongs to. — [pymag-trees walkthrough](https://llimllib.github.io/pymag-trees/) (includes working Python for firstwalk/apportion/move_subtree/execute_shifts/second_walk)
- Walker's algorithm was widely assumed linear but actually needs quadratic time; Buchheim, Jünger, Leipert produce the same layouts in linear time ("Improving Walker's Algorithm to Run in Linear Time", GD 2002; journal version "Drawing rooted trees in linear time", Software: Practice and Experience 2006). — [Springer record](https://link.springer.com/doi/10.1007/3-540-36151-0_32)
- d3-flextree generalizes d3.tree to variable node sizes (`nodeSize`, `spacing` function between node pairs), runs in O(n); it ports van der Ploeg's 2013 extension of tidy-tree to variable-size nodes. Useful because a couple-unit node is wider than a single person. — [d3-flextree](https://github.com/Klortho/d3-flextree)
- Brandes-Köpf (GD 2001/2002, DOI 10.1007/3-540-45848-4_3) is a linear-time horizontal coordinate assignment for layered layouts with fixed in-layer order; steps 1-2 (vertical alignment, horizontal compaction) are run four times (each vertical x horizontal orientation) and combined into the final layout; vertices align with a median neighbour in the adjacent layer, subdivision (dummy) vertices align to keep long edges straight. — [KOPS record](https://kops.uni-konstanz.de/entities/publication/55d1f659-5436-4dbe-abc1-4652671262bf); [Erratum, arXiv 2008.01252](https://arxiv.org/pdf/2008.01252)
- Known bugs: the 2020 erratum (Brandes, Walter, Zink) identifies two mistakes in the same subroutine; one is long known and easy to fix, the other undocumented before and needs a non-trivial adaptation; fixes do not change running time or compatibility with extensions (variable vertex size, ports). The fetched text did not state what the flaws are exactly. — [Erratum abstract/intro (ar5iv)](https://ar5iv.labs.arxiv.org/html/2008.01252)
- ELK "layered" defaults: nodePlacement.strategy BRANDES_KOEPF, crossingMinimization.strategy LAYER_SWEEP, thoroughness 7, layering NETWORK_SIMPLEX, cycleBreaking GREEDY, wrapping OFF, bk.fixedAlignment NONE, bk.edgeStraightening IMPROVE_STRAIGHTNESS. — [ELK layered reference](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html)
- TU Wien thesis "Efficient Algorithms for Drawing Large Genealogy Trees": notes genealogies violate tree assumptions (multiple roots, undirected cycles, missing records); adapts force-directed and Sugiyama layouts, then proposes clustering of close relatives into units and a fractal (recursive rectangle subdivision) drawing; tested on a 30,000+ person Habsburg dataset. — [TU Wien repositum](https://repositum.tuwien.at/handle/20.500.12708/220457)
- TimeNets (Kim, Heer et al.) handles family structure with a layout in stages (local block segmentation, local layout and lifeline generation, global layout), drawing marriage as converging lifelines and parent-child as drop lines. — [genvis.pdf headings](https://homes.cs.washington.edu/~jheer/files/genvis.pdf) (only headings were readable)
- A patent describes a "full family graph" model that shows pedigree collapse without duplicating family blocks or individuals. — [US 9483852](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9483852) (from search summary; not read in full)

### Inferences
(From background knowledge, not verified by a fetched source; verify before relying.)
- Sugiyama phases and typical costs: (1) cycle removal (not needed for a parent->child DAG), (2) layering (for genealogies, layer = generation; use longest-path or a computed generation number, O(V+E); network simplex is slower and unnecessary), (3) crossing minimization by layer sweep with barycenter/median, ~O(k * E) per sweep (k sweeps), dominating when dummy nodes for long edges are many, (4) coordinate assignment (BK O(V+E) with dummies), (5) edge routing. Dummy nodes for edges spanning several generations (cousin marriages across generations) inflate V.
- Recommended pipeline "descendant tree with couple units":
  1. Collapse each couple (and multi-marriage chains) to one unit node; generation = depth of the unit.
  2. Pick one parent-unit per child unit (e.g. the one with larger subtree or the lineage the user is exploring) to form a spanning forest; add a virtual root.
  3. Run Buchheim/flextree with nodeSize = unit width; children are centered under their parent unit. Sorting siblings by birth date gives stable order.
  4. Draw non-tree edges (second parent-couple, pedigree collapse) as curved/bundled links; children with two in-tree-parent candidates sit under the chosen parent only.
  5. Cousin marriages: both spouses already placed elsewhere; either draw a long link or duplicate the spouse as a "ghost" node next to the placed partner, linking ghost to original (the standard approach to pedigree collapse in tree views).
- If a layered approach must be retained, a cheaper fix to the current "barycenter then spread evenly" is: keep the generation rows but replace the even spread with Brandes-Köpf-style compaction (or a priority method: place nodes in order of degree, keeping min separation, with desired x = mean of parents' x). This gets children near parents but still can be wide because the layout is bounded below by the widest generation, not by the tree shape.
- Why the current layout is 15x wider than tall: any layered layout has width >= (units in widest generation) * unit width; a 3,700-person tree with ~10-30 generations has generations of hundreds of nodes. Width is inherent; only wrapping, aggregation, or non-Cartesian layouts reduce it (see Q3/Q4).

### Gaps
- Exact text of the two Brandes-Köpf flaws and fixes not retrievable (PDF unreadable); look at the erratum PDF section 3 directly (arXiv 2008.01252).
- Original Buchheim PDF not retrieved (Springer redirected to auth); relied on a secondary walkthrough.
- No published complexity analysis found specifically for couple-unit genealogical tidy-tree adaptation.

## 2. How should the camera/viewport be handled when the tree is inherently very wide? (descendant vs pedigree, hourglass, fit-to-width, semantic zoom, wrapping, aggregation)

### Takeaway
Do not fit the whole tree to the viewport; show a focus window (hourglass: ancestors above, descendants below the focused person) with semantic zoom, collapse far-away subtrees into count nodes, and optionally wrap or fold generations. Sources are thin here; mostly project/abstract-level.

### Cited Findings
- TimeNets paper covers ancestor and descendant charts plus hourglass charts (combined ancestor and descendant chart for one individual) and notes the hierarchy assumption doesn't fit real families. — [genvis (Heer)](https://homes.cs.washington.edu/~jheer/files/genvis.pdf) (via search summary; body unreadable)
- PedVis proposes an H-tree layout for ancestral (pedigree) trees to use display space efficiently. — [PedVis, TVCG 2010](https://www.sci.utah.edu/~csilva/papers/tvcg2010a.pdf) (from search summary)
- Clustering that groups closely related individuals into higher-level units reduces displayed elements for large genealogies (Habsburg dataset, 30,000+). — [TU Wien thesis](https://repositum.tuwien.at/handle/20.500.12708/220457)
- ELK layered supports graph wrapping: it can "split the laid out graph into chunks that are placed side by side", with edges wrapped across "cuts"; options SINGLE_EDGE / MULTI_EDGE, cutting strategy, manually specified cuts; default OFF. (This wraps along the layering axis, i.e. long layer-direction extent, not wide generations; for wide generations rotate the layout or wrap your own rows.) — [ELK wrapping strategy](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-wrapping-strategy.html)
- Kindred Britain (30,000 people) offers network view plus timeline (Gantt-style) and map views, with search-and-isolate interaction rather than showing everyone at once. — [Kindred Britain summary](https://visualisingdata.com/?p=7829); design essay "Designing Kindred Britain" by Scott Murray at [alignedleft.com](https://alignedleft.com/work/kindred-britain) (not read)

### Inferences
- Viewport policy (unverified by source): initial camera = fit the focus person's hourglass (N ancestor gens + M descendant gens), capped at a min zoom so labels remain readable; offer "fit all" as a button; use semantic zoom: far zoom shows unit as dot/count, medium shows name, close shows details; pan/zoom with d3-zoom or the existing canvas camera; cull off-screen nodes.
- Aggregation: collapse a subtree to one node with descendant count; the tidy tree recomputed in O(n) on collapsed tree stays fast (d3-flextree is O(n)), so relayout on expand/collapse is cheap even at 10k+ nodes.
- Fold/wrap: place a generation's units in multiple rows when its width exceeds W; each row's units keep ordering by parent x so children still lie near parents; costs vertical space proportional to rows. Alternative: "sibling-group wrapping" - wrap whole sibling sets, never split a couple.
- Radial/fan/sunburst: angular sector per unit proportional to its descendant count (leaf count), radius = generation; width problem becomes circumference (grows with radius, so outer rings have room); a radial tidy tree is just the tidy/partition layout with (x,y)->(angle,radius). Circle packing and treemaps give area proportional to descendants and fit any aspect ratio, but lose edge/generation readability; TU Wien "fractal" layout is a treemap-like alternative with published results on 30k people.
- Hierarchical edge bundling (Holten 2006) is relevant for drawing the non-tree edges (pedigree collapse, cousin marriages) bundled along the tree; no source fetched.

### Gaps
- No fetched source gives semantic zoom thresholds or fold/wrap algorithms for genealogies; no source on Holten HEB, sunburst, or circle packing was retrieved this round.
- PedVis, genvis full text not read.

## 3. Performance of elkjs layered and dagre at 5,000+ nodes; workarounds

### Takeaway
No reliable published timings for elkjs or dagre at 5,000+ nodes were found; guidance is qualitative: dagre fastest of common options, ELK moderate, run in a worker. Benchmark on your own data.

### Cited Findings
- Mermaid docs rank layout engines by speed (dagre fast, ELK moderate, cose-bilkent slower on large graphs), unquantified. — [Mermaid layouts](https://www.mintlify.com/mermaid-js/mermaid/configuration/layouts) (via search summary)
- elkjs can run in a Web Worker; options `logging: true` and `measureExecutionTime: true` return per-phase times in seconds. — [elkjs](https://github.com/kieler/elkjs)
- GoJS's own layered layout "cannot handle thousands of nodes and links" (not ELK, shows the general class of problem). — [GoJS performance](https://unpkg.com/gojs@2.3.15/intro/performance.html)
- yFiles docs: ten thousand nodes plus a layout typically means a wait of at least half a minute (yFiles, not ELK/dagre). — [yFiles large graph performance](https://docs.yworks.com/yfiles-html/dguide/large_graph_performance/)
- Dagster reports that porting layout to Rust/WASM still left layout slow for thousands of assets, so they cached. — [Dagster blog](https://dagster.io/blog/scaling-dag-visualization)
- d3-dag offers a quality setting where a "fast" preset trades quality for speed. — [d3-dag](https://erikbrinkman.github.io/d3-dag/)

### Inferences
- (Unverified) ELK knobs for speed: set `elk.layered.crossingMinimization.strategy`/`thoroughness` lower, `layering.strategy` to LONGEST_PATH or use fixed generation via `layerConstraint`/partitioning, `nodePlacement.strategy` SIMPLE or BRANDES_KOEPF (not NETWORK_SIMPLEX), `cycleBreaking` unnecessary for a DAG; `elk.partitioning.activate` with partition per generation forces generation rows. A tidy-tree on the spanning forest avoids all of this and is O(n); that is the primary recommendation.
- Dummy nodes for multi-generation edges are the main scale hazard for layered engines.

### Gaps
- No quantitative timings found for elkjs/dagre at 5k-10k nodes; no GitHub issue with numbers located.
- ELK option semantic descriptions (values of wrapping/nodePlacement) were not on the fetched pages.

## 4. Force/graph view: practical choices to show structure (ForceAtlas2 settings, seeding, constraints, noverlap)

### Takeaway
Seed positions from the tidy-tree/generation layout (x from tree, y from generation) rather than random, use Barnes-Hut FA2 in a worker with moderate iterations, enable linLog and outbound attraction distribution for clusters, then noverlap.

### Cited Findings
- graphology-layout-forceatlas2 defaults: gravity 1, scalingRatio 1, linLogMode false, outboundAttractionDistribution false, strongGravityMode false, slowDown 1, barnesHutOptimize false, barnesHutTheta 0.5, edgeWeightInfluence 1, adjustSizes false. — [graphology FA2 README](https://cdn.jsdelivr.net/npm/graphology-layout-forceatlas2@0.10.1/README.md)
- `barnesHutOptimize` reduces repulsion cost from O(n^2) to O(n log n); worker version (`graphology-layout-forceatlas2/worker`) runs off main thread, call `kill()` to free memory; `inferSettings(graph)` gives order-based defaults; all nodes need x,y and layout fails if all start at (0,0); use random or circular initial positions at least. — [graphology FA2 README](https://cdn.jsdelivr.net/npm/graphology-layout-forceatlas2@0.10.1/README.md)
- linLogMode gives tighter clusters (Noack LinLog); outboundAttractionDistribution makes hubs attract less so they are pushed to the periphery; scalingRatio larger = sparser graph; gravity pulls toward the center to stop islands drifting; switching to LinLog needs readjusting scaling; defaults differ between libraries (e.g. fa2 Python scalingRatio 2.0). — [graphology npm](https://npmjs.com/package/graphology-layout-forceatlas2) and other docs: [cuGraph layout docs](https://docs.nvidia.com/cugraph/latest/api_docs/cugraph_cpp/algorithms/layout_cpp/), [fa2 PyPI](https://pypi.org/project/fa2)
- TU Wien thesis evaluated force-directed layouts for genealogies and found clustering plus recursive drawings preferable for large data. — [TU Wien](https://repositum.tuwien.at/handle/20.500.12708/220457)

### Inferences
- (Unverified) Seeding: initial x from the tidy-tree layout, y = generation * spacing, with jitter; run few hundred iterations with low gravity so it only refines; or use hierarchical seeding with a strong pull on y (a custom force that pins y toward generation row, as d3-force `forceY` does) to keep generations as rows and let x relax. Couple units should be a single node (or two nodes joined by a very short strong edge).
- Suggested FA2 starting point for family graphs: linLogMode true, outboundAttractionDistribution true, gravity small (0.1-1), scalingRatio larger (e.g. 5-10 for 10k nodes), barnesHutOptimize true, slowDown scaled with node count; finish with graphology-layout-noverlap. Treat numbers as starting points to be tuned; no source gave family-tree-specific values.
- Radial seeding: angle from leaf-count-proportional sector, radius from generation; FA2 then smooths inside a bounded gravity.

### Gaps
- Jacomy et al. 2014 PLoS ONE paper itself not retrieved; no source with family-graph-specific FA2 parameters; graphology noverlap docs not fetched.
