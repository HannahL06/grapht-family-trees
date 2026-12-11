# How commercial and web genealogy products display and navigate very large family trees

Coverage note: many help-center pages returned HTTP 403 to the fetcher (Ancestry help, WikiTree help, newer FamilySearch help redirect, Family Echo), so those claims rest on search-result summaries and are flagged. WeRelate, Genealogics, Wikidata trees, Relatives app and Geni "Big Tree" were not found or not verified (see Gaps).

## 1. Views offered and how the user chooses what is shown (focus person, N generations, expand arrows)

### Takeaway
Every product is focus-person-centred and offers a generation count or per-branch expand arrows, never "show everything". Common view menu: pedigree/ancestor (vertical, horizontal), fan, descendant, hourglass or family view, and a flat list. Generation caps are small (about 4-10) for ancestor views.

### Cited Findings
**FamilySearch**
- Views: Fan Chart (up to 7 generations, selector dropdown beside the chart-view selector, colour overlays by family line/birth country/number of sources/stories/photos), Descendancy, Landscape (horizontal; you in centre, descendants left, ancestors right), Portrait (vertical; you and descendants bottom, ancestors above). Expand arrow at the end of a line expands it by another 2 generations; Home icon collapses all expanded lines and returns to you; a re-center icon keeps expansions open while returning to the start person. In Landscape, a "Children" link under a couple box reveals their children. — [FamilySearch blog: Different Family Tree Views](https://www.familysearch.org/en/blog/family-tree-views)
- Descendancy is described as listing a person's descendants vertically in a list; it is website-only (no mobile/Lite); Landscape is also not in the mobile app. — [search summary of FamilySearch help](https://www.familysearch.org/en/help/helpcenter/article/what-are-the-different-pedigree-views-in-family-tree) (direct fetch failed; the page redirects to articles.familysearch.org and returned 403). Help center says mobile has fan chart, a community post says only portrait and fan; sources disagree — [community thread](https://community.familysearch.org/en/discussion/comment/524178/)
- Fan chart can be printed as PDF. — [FamilySearch help: fan chart](https://www.familysearch.org/help/helpcenter/article/how-do-i-use-the-fan-chart-view-in-family-tree)
- Descendancy is recommended for "a very full tree" because it shows distant aunts, uncles, cousins. — [FamilySearch blog](https://www.familysearch.org/en/blog/family-tree-views). Its expand/generation behaviour was not described in sources I could read.

**Ancestry**
- Layouts: Horizontal, Vertical, Fan via the "View pedigree" button in the left toolbar; Fan settings lets you choose number of generations; fan shows up to 7 generations; advanced fan filters (hints, photos, sources) require Pro Tools; app shows a basic fan of up to 4 generations. — [Ancestry help: Tree Layouts](https://help-redir.ancestry.com/hc/en-us/articles/53933302401299-Tree-Layouts-Horizontal-Vertical-Fan-and-Map-Views) (via search summary; page 403 on fetch). A Map view is also listed in the article title.
- I found no Ancestry help text on expanding generations in the standard tree (see Gaps).

**MyHeritage**
- Four views: Family, Pedigree, List, Fan. Family view shows spouses, children, siblings, aunts/uncles, cousins, one row per generation, with a "Generations" slider top right, zoom controls bottom left, Home button to centre selected person, full-screen mode, and vertical cards to fit more people. — [MyHeritage: making the most of tree views](https://magazine.myheritage.com/guides-and-tips/making-the-most-of-different-tree-views-on-myheritage/)
- For large trees, some branches auto-collapse once a tree passes about 50 people; click the branch symbol to expand. — same source
- Pedigree: direct ancestors only; photos vanish from the 6th generation; scroll, zoom slider, or search to navigate. Fan: semicircle, 4-10 generations chosen from top-right strip; clicking a person opens a relatives panel; fan icon re-centres. — same source
- Pedigree view (help) shows six generations: root plus five ancestor levels; expand lines via arrows. — [MyHeritage help: pedigree view](https://www.myheritage.com/help/en/articles/12852559-what-is-the-pedigree-view-for-family-trees) (via search summary)
- Printable charts: descendants chart (to selected number of generations), hourglass (ancestors + descendants), sun chart (large numbers of descendants in small space, good for reunions); Family Tree Builder offers the same except the sun chart. — [MyHeritage education search results](https://education.myheritage.com/article/how-to-create-a-family-tree-chart-or-book-on-myheritage/) (search summary only)

**WikiTree**
- Tree Apps (formerly "Family Tree & Tools"): Dynamic Tree is the default, reached from the person pull-down menu; Fan Chart also; both anchored on one person, re-centre by clicking relatives or entering a WikiTree ID and "GO"; a dropdown at top switches views. — [WikiTree Help:Tree Apps](https://Wikitree.com/wiki/Help:Tree_Apps) (search summary; fetch 403)
- Compact Family Tree shows eight generations on one page. — [WikiTree Help:Compact Family Tree](https://wikitree.com/wiki/Help:Compact Family Tree) (search summary)
- Family List app: up to 15 generations of ancestors/descendants (intro says 29; conflicting) — [Help:Family List](https://wikitree.com/wiki/Help:Family List). Relationship Finder searched 25 generations per help; a G2G post claims no limit now; unclear — [Help:Relationship Finder](https://Wikitree.com/wiki/Help:Relationship Finder), [G2G thread](https://www.wikitree.com/g2g/1264494/what-happened-to-the-30-generation-back-relationship-finder)
- One G2G post says the separate descendant chart was removed in favour of Dynamic Tree. — [G2G descendants tag](https://wikitree.com/g2g/tag/descendants) (search summary, weak)

**Geni**
- Standard tree view (node with photo, birth/death years), Horizontal view (traditional, five generations), vertical layout, "direct ancestors only", flip cards on hover/click showing relationship, places, dates, occupation, About. Number of ancestor/descendant generations shown is a Preferences setting. — [Geni blog: Customize Your Tree Preferences](https://www.geni.com/blog/geni-tips-customize-your-tree-preferences-90129.html)
- HTML Tree pedigree view: focus person plus four generations of ancestors (5 total); clicking a node opens left side panel; yellow plus box lists immediate family not shown and lets you refocus; green box with arrow and a number at the 5th generation shows how many more ancestors exist in that branch and refocuses on click; green circle for multiple parent sets (e.g. adoption); cycles (person appearing twice) are highlighted when clicked; no mobile pedigree. — [Geni blog: HTML Tree New Pedigree View](https://www.geni.com/blog/html-tree-new-pedigree-view-3102627.html)
- A gear icon above the zoom slider on the HTML tree adjusts generations (search summary, older posts 2011-2020) — [Geni blog index](https://www.geni.com/blog/?p=102627)

**Gramps Web**
- Charts: Ancestor Tree, Descendant Tree, Hourglass Graph, Relationship Graph (shortest path between two people; Max Degree of Separation setting), Fan Chart (colourable by events/notes count, birth/death year, age, surname, religion, ancestor frequency). Preferences: Max Ancestor Generations, Max Descendant Generations (separate), Max number of images, name format; stored in browser local storage. Chevrons on edge people add one more generation to that branch only; expansions reset on re-centring or chart switch. Click a card to re-centre; toolbar has Home Person, Back, Person Details, Preferences. Pan by drag, zoom by wheel/pinch. High degree-of-separation values make the relationship graph slow on large trees. — [Gramps Web user guide: charts](https://www.grampsweb.org/user-guide/tree/)
- Later releases: SVG export of all tree charts, "Tree direction" setting; fan chart animates between persons (from community-scripts summary, unverified version) — [Gramps Web features](https://grampsweb.org/features), [community-scripts](https://community-scripts.org/scripts?id=gramps-web)

**Family Echo**
- API parameters expose zoom 0.5-4.0, tree view modes (partial, multiple, complete, classic) and separate parent/child generation limits each 1-50. Interactive viewer behaviour not confirmed. — [Family Echo API](https://familyecho.com/?page=api)

### Inferences
- Focus person + capped generations + per-branch "more" affordance is the universal pattern; defaults cluster at 4-7 generations for ancestors.
- The per-branch expand counter (Geni's "N more ancestors") and Gramps Web's non-sticky expansions are two different choices: counter tells user whether to go further; non-sticky avoids state build-up.

### Gaps
- No readable primary text for Ancestry standard-tree expansion, FamilySearch Descendancy mechanics, WikiTree Dynamic Tree controls, Family Echo UI, WeRelate, Relatives app.

## 2. How huge trees are made tractable and what limits are imposed

### Takeaway
Techniques observed: capped generations, auto-collapse of branches in big trees (MyHeritage at about 50 people), list view with pagination, photo suppression at depth, tile-based load-on-demand and cluster "bubble" overview (Othram Maps), colour overlays instead of detail, and separate path views for connections.

### Cited Findings
- MyHeritage List view: 25 per page default, 10-100 selectable, sortable, filter by surname initial, search; named "most practical option for very large trees". — [MyHeritage guide](https://magazine.myheritage.com/guides-and-tips/making-the-most-of-different-tree-views-on-myheritage/)
- MyHeritage drops photos beyond 6th pedigree generation and shows only the root photo in fan view; Gramps Web caps photos via a setting. — [MyHeritage guide](https://magazine.myheritage.com/guides-and-tips/making-the-most-of-different-tree-views-on-myheritage/), [Gramps Web](https://www.grampsweb.org/user-guide/tree/)
- Geni: "Reducing the number of generations to display will allow the tree to load faster" on very large trees. — [Geni blog](https://www.geni.com/blog/geni-tips-customize-your-tree-preferences-90129.html)
- Othram Maps Global View (not a genealogy-subscription product but a forensic genetic genealogy tool): clusters tree into bubble plot where size/colour show density; hover shows individuals/families count; click/zoom transitions to standard node-and-edge view; loads tiles and renders only nodes and edges near viewport; recenter button or "H" key returns to global view; trees over 10,000 seen, example GEDCOM over 12,000 individuals; no hard maximum stated. — [Othram: Visualizing Massive Trees](https://othram.com/research/feature-preview/visualizing-massive-trees-with-the-new-global-view-in-othram-maps)
- Fan charts fit more people in less space (MyHeritage) but cap at 7 (FamilySearch, Ancestry) or 10 (MyHeritage) generations. — [MyHeritage guide](https://magazine.myheritage.com/guides-and-tips/making-the-most-of-different-tree-views-on-myheritage/), [FamilySearch blog](https://www.familysearch.org/en/blog/family-tree-views)
- MyHeritage sun chart is pitched as showing very many descendants in small space. — [MyHeritage education](https://education.myheritage.com/article/how-to-create-a-family-tree-chart-or-book-on-myheritage/)

### Inferences
- At around 3,700 people, per-view generation caps and list/search fallback are enough for commercial products; only Othram-style tiling is documented for 10,000+ in a graph.
- Descendant views are the hard case: no product I could read gives a documented cap or lazy-loading for them (Gramps Web's per-branch chevrons are the clearest).

### Gaps
- No documented hard size limits (people count) for Ancestry, FamilySearch, Geni, MyHeritage free tree (MyHeritage free-plan size limits not searched).

## 3. Kindred Britain (Stanford): layout, filtering, interactions

### Takeaway
Kindred Britain (nearly 30,000 people) does not draw the whole graph. The Network panel shows only a family tree (individual/family/dynasty) or the shortest path between two people; filtering/colouring and linked Timeline and Geography panels do the work of finding things.

### Cited Findings
- Scale: nearly 30,000 people; about 4,431 with ODNB entries; timeline 1200-2012; over 870 million possible paths claimed; inclusion requires familial tie to someone already in network; no user contributions. — [Designing Kindred Britain](https://kindred.stanford.edu/notes.html?section=designing)
- Network panel shows a family tree or the shortest path between two people; paths cannot be filtered or modified. Layout "gearbox": Tree (grid for two-person paths), Plot (by birth/death years), Force, Professions (hulls, force only). Edge colours: yellow lineage, magenta marriage/partnership/affair, orange siblings. — same
- Colour options: Centrality, ODNB distance, Birthdate, Tragedy, Inbreeding, Depth (ancestor generations), Gender. — same
- Search: Individuals, Connections, Groups tabs (Profession, Family, Location) combinable; Birthdate bar limits results; ignores case/diacritics; ranks by significance without excluding matches. — same
- Navigation: three panels (Network, Timeline, Geography) openable/minimizable, at least one open; "Start" returns to welcome; Recent Views keeps last five; menus of curated starting points (People, Connections, Stories); permalinks. — same
- Interaction: hover to identify, click for Biography Card, drag one node onto another to compare (orange) or connect (green), hover edges for relationship; linked highlighting across panels; Timeline and Geography zoom by scroll but the Network panel cannot be zoomed by scroll. — same
- Technical: needs SVG, best in Chrome, designed for 1200x800 screens. — same
- Design talk organised around visual structure, navigation structure, interaction, color, authorship (Scott Murray). — [Murray slides](https://speakerdeck.com/alignedleft/interface-design-considerations-for-data-visualization)
- Each person is a temporal, geographic, network and event signal (Elijah Meeks, 2013) — [Stanford DH](https://digitalhumanities.stanford.edu/kindred-britain-sign-our-times) (via search summary). Site notice says it is not current and will be retired (via search summary of the site front page) — [search result list](https://scottmurray.org/work/kindred-britain). Only the first 100,000 of 254,410 characters of the design essay were read.

### Inferences
- The key usability move is: never render the full graph; render a small, focused subgraph (family or path) and use search, linked timeline/map and curated entry points to choose it.

### Gaps
- Remainder of the design essay (e.g. node counts for dynasty trees, performance remedies) not read.

## 4. What degrades gracefully at 3,700+ people, and UI details worth copying

### Takeaway
Graceful: focus+capped generations, fan charts, list with pagination, path/relationship-only views, tile/cluster overviews. Not graceful: showing all descendants or full family view without collapse (MyHeritage auto-collapses at about 50 people), whole-graph force layouts.

### Cited Findings (UI details)
- Per-branch "N more ancestors" counter that refocuses on click — [Geni](https://www.geni.com/blog/html-tree-new-pedigree-view-3102627.html)
- Home vs re-center buttons (collapse all vs keep expansions) — [FamilySearch](https://www.familysearch.org/en/blog/family-tree-views)
- Generations slider, zoom controls, Home button, full-screen, vertical-card density toggle — [MyHeritage](https://magazine.myheritage.com/guides-and-tips/making-the-most-of-different-tree-views-on-myheritage/)
- Fan chart colour-by-attribute overlays — [Gramps Web](https://www.grampsweb.org/user-guide/tree/), [FamilySearch](https://www.familysearch.org/en/blog/family-tree-views)
- Edge-person chevrons for one-more-generation; Back button; Max Degree of Separation for path graph — [Gramps Web](https://www.grampsweb.org/user-guide/tree/)
- Hover flip cards; direct-ancestors-only toggle — [Geni](https://www.geni.com/blog/geni-tips-customize-your-tree-preferences-90129.html)
- Global bubble overview, hover counts, "H" recenter — [Othram](https://othram.com/research/feature-preview/visualizing-massive-trees-with-the-new-global-view-in-othram-maps)
- Drag-node-onto-node to see connection; Recent Views; curated starting points; permalinks — [Kindred Britain](https://kindred.stanford.edu/notes.html?section=designing)

### Inferences
- Breadcrumbs are not documented in any product reviewed; Gramps Web's Back button and Kindred's Recent Views are the closest.

### Gaps
- No evidence found on minimaps in any product; no data on Wikidata family trees, Genealogics, "Famous family trees", WeRelate, Relatives app, or Geni "Big Tree" (my search for Geni Big Tree returned nothing specific); no benchmarks of performance at 3,700 people.
