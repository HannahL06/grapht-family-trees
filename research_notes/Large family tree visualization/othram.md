# Othram maps and visualization UI

Note: the user's "Othram maps" most likely means **Othram Maps** (maps.othram.com), a pedigree/family-tree graph viewer, not a geographic map. The DNASolves geographic case listing is thinly documented.

## What is Othram Maps and how does it work (family-tree viewer)?

### Takeaway
Othram Maps is a free, browser-based, graph-powered GEDCOM tree viewer/editor built for forensic genetic genealogy. It is the Othram product most relevant to a large family-tree viewer. Public material describes features and behavior well but names no libraries or algorithms.

### Cited Findings
- Othram Maps is a free web app at maps.othram.com, requires no installation, and runs on desktop and mobile browsers. Peer-reviewed description by Newman, Budowle, Mittelman, Mittelman, dated 28 Jan 2026 (Bioinformatics, article ID btag047, cited 24 Jan 2026 on the page). — [Othram research page](https://othram.com/research/peer-reviewed-article/othram-maps-a-graph-powered-platform-for-pedigree-visualization-and-forensic-intelligence)
- It uses a flexible graph architecture rather than a strict tree, so it handles trees of any size/shape. A custom load-on-demand engine handles trees with "thousands of individuals"; global and detailed views support real-time interaction. — same source
- Launch article (12 May 2025): turns GEDCOM files into a graph of individuals and families (nodes and edges, handles cycles such as pedigree collapse); search is tolerant of misspellings and diacritics, sorted by birth date newest first, and selecting a result pans to and highlights the node; detail side panel shows name, sex, birth/death, annotations, NOTE text; clicking a family node shows spouses/children. — [Introducing Othram Maps](https://othram.com/research/feature-preview/introducing-othram-maps-a-graph-powered-platform-for-forensic-intelligence)
- Relationship pathfinding highlights the path between two people and gives a text summary of the relationship. — same source
- Edits to individuals/families are saved back into the GEDCOM; layout changes, node positions, zoom level, and viewport are also stored inside the GEDCOM file itself (no separate workspace file); encoding follows GEDCOM 5.5.1. — same source
- Redact Mode replaces names of likely-living people with "REDACTED" (based on dates and relationship context); Developer Mode shows raw GEDCOM; a top-left stats display shows counts of individuals and families loaded. — same source
- Touch support (pan/zoom/tap); desktop keyboard shortcuts for search, sidebar toggle, directional movement; "?" opens a shortcut overlay. — same source
- Announced planned features: AI duplicate detection/merge, multi-select to find shared ancestors/MRCAs, linking trees to DNA search results (MDFI platform and FamilyTreeDNA). — same source
- Othram's own article says tree-building is largely manual and that tools to semi-automate it are planned. — [Building a Stronger Foundation for FGG](https://othram.com/research/explainer-article/building-a-stronger-foundation-for-forensic-genetic-genealogy) (surfaced via search snippet only; not fetched in full)
- Othram says it converts GEDCOM into graph structures to visualize relationships, detect redundancies and layer in additional evidence. — [Integrating Tree Data into FGG Workflows](https://othram.com/research/explainer-article/integrating-tree-data-into-forensic-genetic-genealogy-workflows) (search snippet; not fetched in full)
- The maps.othram.com landing page shows a toolbar of icon buttons (recenter, keyboard shortcuts, pedigree icon, upload, search, bookmarks, person/info, paths) and a dialog titled "ATLAS Terminal"; footer "© 2018-2026 Othram Inc." Page names no framework; icons are SVG files with a `?v=2` cache-buster. — [maps.othram.com](https://maps.othram.com) (fetched text only; JS-rendered, so little visible)
- FamilyTreeDNA partnership announced 31 Mar 2026: Othram will develop/license software integrating elements of Othram Maps and GGPS (Genetic Genealogical Positioning System) to show how DNA matches connect within "dynamic family tree graphs"; first rollout planned later in 2026, hosted on FamilyTreeDNA infrastructure with no user DNA going to Othram. — [Othram/FamilyTreeDNA press release](https://othram.com/press_release/othram-and-familytreedna-collaborate-to-bring-advanced-relationship-visualization-tools-to-genetic-genealogy)

### Inferences
- Storing viewport and node positions inside the GEDCOM (likely as custom tags) implies positions are persisted per node, i.e. layout is partly manual/user-controlled rather than purely auto-computed. (Inference; mechanism not documented.)
- Bookmarks, paths and search in the toolbar suggest a "search-to-focus + saved places" navigation model.
- "Maps" in the name suggests a map metaphor (pan/zoom canvas, tiles) applied to a pedigree; the tile-based loading is consistent with this.

### Gaps
- No rendering technology (Canvas/WebGL/SVG), library, layout algorithm, or backend is named in any public page I could read. The paper's Supplementary Methods were not accessible. Not verified.
- "ATLAS Terminal" meaning is unknown.

## How does Othram Maps handle very large trees (clustering, zoom, level of detail)?

### Takeaway
Two mechanisms: a "Global View" bubble plot of dense clusters for the zoomed-out overview, and tile-based load-on-demand rendering that only draws nodes/edges near the viewport. Clicking a bubble or zooming in transitions to the detailed view.

### Cited Findings
- Global View replaces the graph with a bubble plot; each bubble is a region of the tree with high density of individuals; bubble size and color reflect the count; hover shows the number of individuals and families. Example: a GEDCOM with 12,000+ individuals. — [Visualizing Massive Trees with the New Global View](https://othram.com/research/feature-preview/visualizing-massive-trees-with-the-new-global-view-in-othram-maps)
- Clicking/tapping a bubble, or zooming in, moves "seamlessly" to the standard view with hexagonal nodes and relationship lines. — same source
- Load-on-demand: rather than rendering the whole graph, the interface loads tiles and renders only nodes/edges near the current location; panning/zooming loads more. Motivation: full rendering caused sluggishness and browser crashes, especially on tablets/phones. Claimed responsive for tens of thousands of individuals. — same source
- Recenter button (top right; key H): on small trees zooms out to fit the whole graph; on large trees switches to the global bubble view. — same source
- Othram's FGG team reports trees growing beyond 10,000 people. — [research.othram.com post](https://research.othram.com/visualizing-massive-trees-with-the-new-global-view-in-othram-maps) (via search summary)
- Scale claims differ by source: "thousands of individuals" (paper page) vs "tens of thousands" (Global View article). — see the two cited pages above

### Inferences
- Clustering is likely precomputed or computed per tile (density-based), analogous to marker clustering on web maps; the method is unstated.
- Semantic zoom (bubbles at low zoom, detailed nodes at high zoom) is the central pattern.

### Gaps
- Clustering algorithm, density criteria, zoom thresholds, tile size, and whether tiles are computed server-side or client-side are not disclosed.

## What does the DNASolves case map/case pages look like, and what tech does it use?

### Takeaway
Public information is thin. DNASolves is a case listing/crowdfunding site organized by location pages; I could not verify an interactive marker map, clustering, filters, or the mapping library.

### Cited Findings
- dnasolves.com home page shows case cards (title, location link to a state-level page, short summary, "Read More" to an article), funding progress versus goal for open cases, "Solved" labels, and "More cases"/"More solved cases" links; no search or filters visible; no tech named. — [dnasolves.com](https://dnasolves.com) (fetched via a summarizing tool, so JS-rendered widgets may be missed)
- A DNASolves article links the phrase "DNASolves Canada map" to the location page https://dnasolves.com/cases/ca/ontario/, i.e. location-based browsing by country/region/state paths. — [Toronto John Doe article](https://dnasolves.com/articles/toronto-john-doe-2022/)
- Fetching the Ontario page returned only a title "Ontario Cases" and footer (listing likely JS-rendered); a consent-management link "Privacy & Consent Preferences" exists. — [Ontario cases page](https://dnasolves.com/cases/ca/ontario/)
- A third-party (unofficial) timeline lists "Othram Maps Launched" on 23 Sep 2024; this conflicts with Othram's own 12 May 2025 launch article, so treat as unreliable. — [subtxtpress timeline](https://subtxtpress.github.io/home/case/othram/timeline) (search snippet only); [Othram launch article](https://othram.com/research/feature-preview/introducing-othram-maps-a-graph-powered-platform-for-forensic-intelligence)
- Separate from Othram: other mapped unidentified-remains tools exist (NCMEC interactive map; NamUs), which the user could be conflating. — [defrostingcoldcases.com](https://defrostingcoldcases.com/new-search-options-from-ncmec), [NamUs](https://namus.nij.ojp.gov/)

### Inferences
- The DNASolves "map" is likely a hierarchical geographic browse (country, state, county pages) rather than a clustered marker map. This is inferred from URL structure only.

### Gaps
- No evidence found on marker clustering, filters, popups, zoom, or whether Mapbox/Leaflet/Google Maps is used. Page source and network inspection were not possible with the tools used (text-only fetch). Recommend inspecting dnasolves.com in a real browser (network tab) if this matters.
- No job postings or tech blogs naming Othram's front-end stack were found (not searched exhaustively).

## Candidate meanings of "Othram maps" and transferable UI patterns

### Takeaway
Candidates: (1) Othram Maps pedigree viewer (best match, verified); (2) DNASolves location-based case browsing (thin); (3) the FamilyTreeDNA match-graph visualization (announced, not yet released). Patterns worth borrowing are listed below.

### Cited Findings
- Candidate 1: [maps.othram.com](https://maps.othram.com) and its [launch article](https://othram.com/research/feature-preview/introducing-othram-maps-a-graph-powered-platform-for-forensic-intelligence).
- Candidate 2: [DNASolves Ontario location page](https://dnasolves.com/cases/ca/ontario/).
- Candidate 3: [FamilyTreeDNA collaboration](https://othram.com/press_release/othram-and-familytreedna-collaborate-to-bring-advanced-relationship-visualization-tools-to-genetic-genealogy).
- Patterns verified as used by Othram Maps (sources above): global-view bubble clusters with size/color by count and hover counts; click/zoom to drill into detail; viewport-tiled load-on-demand rendering; recenter button that adapts to tree size; search with fuzzy/diacritic tolerance that pans to and highlights the node; side detail panel; relationship path highlight plus text summary; family nodes as separate union nodes (clicking shows spouses/children); redact-living mode; keyboard shortcut overlay; persisting view state in the file; stats counter.

### Inferences
- Transferable to a large family-tree viewer: (a) semantic zoom with cluster bubbles at overview; (b) viewport tiling with only local nodes/edges rendered; (c) a graph (not tree) model with explicit family/union nodes to handle pedigree collapse; (d) search-to-focus with a detail side panel; (e) path-between-two-people with plain-language relationship; (f) privacy redaction toggle for living people; (g) persisted viewport/layout; (h) keyboard and touch parity.
- Likely pitfall they hit: rendering everything caused crashes on mobile at roughly 10k+ individuals, which argues for virtualization from the start.

### Gaps
- Nothing on how clusters are defined (by generation, branch, surname, or graph density) beyond "high density of individuals".
