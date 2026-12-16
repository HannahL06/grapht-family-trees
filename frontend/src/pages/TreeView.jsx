import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { getGraph } from '../api/graph'
import {
  createPerson,
  deletePerson,
  getRelatives,
  listPeople,
  saveMemberEdit,
} from '../api/people'
import { createRelationship } from '../api/relationships'
import { getTree } from '../api/trees'
import ConfirmDeleteDialog from '../components/ConfirmDeleteDialog'
import FocusBar from '../components/graph/FocusBar'
import FoldTree from '../components/graph/FoldTree'
import MemberCard from '../components/MemberCard'
import MemberFormDialog from '../components/MemberFormDialog'
import RelationshipPanel from '../components/RelationshipPanel'
import FamilyView from '../components/graph/FamilyView'
import TimelineView from '../components/graph/TimelineView'
import TreeGraph from '../components/graph/TreeGraph'
import TreeToolbar from '../components/TreeToolbar'
import { AppShell, PlusIcon, RelationshipIcon } from '../components/ui'
import { useFocusWindow } from '../hooks/useFocusWindow'

const RELATIVE_LABEL = { parent: 'parent', spouse: 'spouse', child: 'child' }

export default function TreeView() {
  const { id: treeId } = useParams()
  // /trees/:id?selected=<personId> opens the tree with that person selected
  // (the Member page's "Show in tree" link)
  const [searchParams] = useSearchParams()
  const [tree, setTree] = useState(null)
  const [error, setError] = useState('')
  const [view, setView] = useState('fold') // 'graph' | 'tree' | 'fold' | 'family' | 'timeline'
  const [graphData, setGraphData] = useState(null)
  const [details, setDetails] = useState(null) // years, for Drop-down and Family
  const [selectedId, setSelectedId] = useState(() => searchParams.get('selected'))
  // whose info card is open; selecting someone does not open it
  const [infoId, setInfoId] = useState(() => searchParams.get('selected'))
  const [detail, setDetail] = useState(null)
  const [version, setVersion] = useState(0) // bump to reload the tree and the selected person
  const [calculatorOpen, setCalculatorOpen] = useState(false)
  const [search, setSearch] = useState('') // what is typed in the search field
  // the relationship path picked in the calculator, drawn highlighted in the tree
  const [highlightedPath, setHighlightedPath] = useState(null)
  // Which dialog is open: null | {type:'add'} | {type:'edit'} | {type:'delete'}
  // | {type:'relative', kind:'parent'|'spouse'|'child'}
  // | {type:'branch', title, parentIds}  (a child or sibling, from clicking a line)
  const [dialog, setDialog] = useState(null)
  // Set once the new person of an add-relative flow exists, so a retry after a
  // failed link doesn't create a second person.
  const createdRef = useRef(null)

  // A large tree's Tree view draws only the people around one person.
  const keep = useMemo(
    () => [...(highlightedPath?.edges.flat() ?? []), ...(highlightedPath?.marriage ?? [])],
    [highlightedPath],
  )
  const focus = useFocusWindow(graphData, { active: view === 'tree', keep })
  const names = useMemo(
    () => new Map((graphData?.nodes ?? []).map((n) => [n.id, n.name])),
    [graphData],
  )

  useEffect(() => {
    getTree(treeId)
      .then(setTree)
      .catch((err) => setError(errorMessage(err)))
  }, [treeId])

  // The whole tree's people and links; reloaded after every change.
  useEffect(() => {
    let cancelled = false
    getGraph(treeId)
      .then((data) => !cancelled && setGraphData(data))
      .catch((err) => !cancelled && setError(errorMessage(err)))
    return () => {
      cancelled = true
    }
  }, [treeId, version])

  const folded = view === 'fold'
  const needsYears = view !== 'tree' // the Graph view shows years when zoomed in
  useEffect(() => {
    if (!needsYears) return
    let cancelled = false
    listPeople(treeId)
      .then((people) => !cancelled && setDetails(people))
      .catch((err) => !cancelled && setError(errorMessage(err)))
    return () => {
      cancelled = true
    }
  }, [treeId, version, needsYears])

  // Load the selected person + relatives; ignore replies for an old selection.
  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    getRelatives(treeId, selectedId)
      .then((relatives) => !cancelled && setDetail({ person: relatives.person, relatives }))
      .catch(() => !cancelled && setDetail(null))
    return () => {
      cancelled = true
    }
  }, [treeId, selectedId, version])

  // The selected person's data, once loaded (the card and the dialogs use it)
  const loaded = selectedId && detail?.person.id === selectedId ? detail : null

  // one click: select (and drop any other person's card)
  function select(id) {
    setSelectedId(id)
    if (id !== infoId) setInfoId(null)
  }

  // double click, search, or a newly added person: select and open their card
  function open(id) {
    setSelectedId(id)
    setInfoId(id)
  }

  function changeView(next) {
    setView(next)
    // a large tree's Tree view opens around whoever was selected
    if (next === 'tree' && focus.large && selectedId) focus.focusOn(selectedId)
    // the Family view opens on whoever was selected
    if (next !== 'family') select(null)
  }

  // Picked in the search box: select them, and bring them into view if the
  // Tree view is showing a window they are not in.
  function pickPerson(id) {
    open(id)
    if (focus.window && !focus.window.data.nodes.some((n) => n.id === id)) focus.focusOn(id)
  }

  function closeDialog() {
    createdRef.current = null
    setDialog(null)
  }

  async function submitEdit(values) {
    await saveMemberEdit(treeId, selectedId, loaded.relatives.spouses, values)
    setVersion((v) => v + 1)
  }

  // Creates the person and, if `link` ({personId, kind}) is given, makes them
  // that person's parent, spouse or child. Resolves to the new person's id.
  async function createAndLink(values, link) {
    if (!createdRef.current) {
      createdRef.current = (await createPerson(treeId, values.person)).id
      setVersion((v) => v + 1)
    }
    const newId = createdRef.current
    if (link) {
      const { personId, kind } = link
      try {
        if (kind === 'parent') await createRelationship(treeId, newId, personId, 'PARENT_OF')
        else if (kind === 'child') await createRelationship(treeId, personId, newId, 'PARENT_OF')
        else await createRelationship(treeId, personId, newId, 'MARRIED_TO', values.marriage)
      } catch {
        const msg = `${values.person.name} was added, but linking them as ${RELATIVE_LABEL[kind]} failed. Press the button again to retry the link.`
        const err = new Error(msg)
        err.userMessage = msg
        throw err
      }
    }
    createdRef.current = null
    setVersion((v) => v + 1)
    return newId
  }

  // The + button: add someone, optionally linked to a person picked in the form
  async function submitAdd(values) {
    open(await createAndLink(values, values.link))
  }

  // The card's buttons: add a relative of the selected person
  async function submitRelative(kind, values) {
    await createAndLink(values, { personId: selectedId, kind })
  }

  // Clicking a marriage line adds that couple's child; clicking a parent-child
  // line adds a sibling of that child.
  function addChildOf(parentIds) {
    const who = parentIds.map((id) => names.get(id)).join(' and ')
    setDialog({ type: 'branch', title: `Add a child of ${who}`, parentIds })
  }

  function addSiblingOf(childId) {
    const parentIds = (graphData?.edges ?? [])
      .filter((e) => e.type === 'PARENT_OF' && e.target === childId)
      .map((e) => e.source)
    if (parentIds.length) {
      setDialog({ type: 'branch', title: `Add a sibling of ${names.get(childId)}`, parentIds })
    }
  }

  async function submitBranch({ person, parentIds }) {
    if (!createdRef.current) {
      createdRef.current = (await createPerson(treeId, person)).id
      setVersion((v) => v + 1)
    }
    const newId = createdRef.current
    try {
      // posting a link that already exists is harmless, so a retry is safe
      for (const parentId of parentIds) await createRelationship(treeId, parentId, newId, 'PARENT_OF')
    } catch {
      const msg = `${person.name} was added, but linking them to their parents failed. Press the button again to retry.`
      const err = new Error(msg)
      err.userMessage = msg
      throw err
    }
    createdRef.current = null
    setVersion((v) => v + 1)
    open(newId)
  }

  async function confirmDelete() {
    await deletePerson(treeId, selectedId)
    select(null)
    setDetail(null)
    setVersion((v) => v + 1)
  }

  if (error) {
    return (
      <AppShell>
        <p role="alert">{error}</p>
      </AppShell>
    )
  }

  const toolbar = (
    <TreeToolbar
      people={graphData?.nodes ?? []}
      treeName={tree?.name ?? ''}
      view={view}
      onViewChange={changeView}
      onPick={pickPerson}
      onQuery={setSearch}
      searchHint={
        view === 'graph' && (graphData?.nodes.length ?? 0) > 500
          ? 'Press Enter to see them on the map'
          : undefined
      }
    />
  )

  const memberCard = loaded && infoId === selectedId && (
    <MemberCard
      person={loaded.person}
      relatives={loaded.relatives}
      onEdit={() => setDialog({ type: 'edit' })}
      onAddRelative={(kind) => setDialog({ type: 'relative', kind })}
      onCenter={
        focus.window && focus.window.focus.id !== loaded.person.id
          ? () => focus.focusOn(loaded.person.id)
          : undefined
      }
    />
  )

  return (
    <AppShell fill toolbar={toolbar}>
      {/* Clicking a person selects them; double clicking also pops their card up
          beside them. Clicking empty canvas clears the selection. */}
      <main className="relative min-h-[300px] min-w-0 flex-[999_1_560px] overflow-hidden bg-canvas bg-dots">
        {view === 'family' ? (
          <FamilyView
            data={graphData}
            details={details}
            selectedId={selectedId}
            onSelect={select}
            onOpen={open}
            onAddChild={addChildOf}
            onAddSibling={addSiblingOf}
          >
            {memberCard}
          </FamilyView>
        ) : view === 'timeline' ? (
          <TimelineView
            data={graphData}
            details={details}
            selectedId={selectedId}
            onSelect={select}
            onOpen={open}
            path={highlightedPath}
            onAddChild={addChildOf}
            onAddSibling={addSiblingOf}
          >
            {memberCard}
          </TimelineView>
        ) : folded ? (
          <FoldTree
            data={graphData}
            details={details}
            selectedId={selectedId}
            onSelect={select}
            onOpen={open}
            path={highlightedPath}
            onAddChild={addChildOf}
            onAddSibling={addSiblingOf}
          >
            {memberCard}
          </FoldTree>
        ) : (
          <TreeGraph
            data={focus.window?.data ?? graphData}
            focus={focus.window?.focus}
            onFocus={focus.focusOn}
            names={names}
            people={details}
            search={search}
            view={view}
            selectedId={selectedId}
            onSelect={select}
            onOpen={open}
            path={highlightedPath}
            onAddChild={addChildOf}
            onAddSibling={addSiblingOf}
          >
            {memberCard}
          </TreeGraph>
        )}
        {view === 'tree' && focus.large && (
          <FocusBar
            names={names}
            trail={focus.trail}
            onBack={focus.back}
            generations={focus.generations}
            onGenerations={focus.setGenerations}
            showAll={focus.showAll}
            onShowAll={focus.setShowAll}
            shown={focus.window?.data.nodes.length ?? names.size}
            total={names.size}
          />
        )}
        {/* The calculator and Add member buttons float side by side in the top-right
            corner of the canvas, under the user menu in the top bar. Both are
            hidden while the calculator is open; its own X closes it. */}
        {!calculatorOpen && (
          <>
            <button
              type="button"
              aria-label="Relationship calculator"
              title="Relationship calculator"
              onClick={() => setCalculatorOpen(true)}
              className="absolute top-4 right-20 z-20 flex size-11 cursor-pointer items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_6px_18px_rgba(15,42,67,0.2)] hover:opacity-90"
            >
              <RelationshipIcon size={20} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              aria-label="Add member"
              title="Add member"
              onClick={() => setDialog({ type: 'add' })}
              className="absolute top-4 right-6 z-20 flex size-11 cursor-pointer items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_6px_18px_rgba(15,42,67,0.2)] hover:opacity-90"
            >
              <PlusIcon size={20} strokeWidth={2.2} />
            </button>
          </>
        )}
        {graphData && graphData.nodes.length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-lg text-muted">
            This tree is empty. Use the + button in the top-right corner to add the first person.
          </p>
        )}
      </main>

      {/* The relationship calculator: path cards in a column beside the tree. */}
      {calculatorOpen && (
        <RelationshipPanel
          treeId={treeId}
          people={graphData?.nodes ?? []}
          initialA={selectedId}
          selectedId={selectedId}
          onHighlight={setHighlightedPath}
          // the Family view shows close relatives only, so it draws no paths
          showsPaths={view !== 'family'}
          onClose={() => setCalculatorOpen(false)}
        />
      )}

      {dialog?.type === 'add' && (
        <MemberFormDialog
          title="Add member"
          submitLabel="Add"
          people={graphData?.nodes ?? []}
          edges={graphData?.edges ?? []}
          onSubmit={submitAdd}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'edit' && loaded && (
        <MemberFormDialog
          title={`Edit ${loaded.person.name}`}
          person={loaded.person}
          spouses={loaded.relatives.spouses}
          onSubmit={submitEdit}
          onAddRelative={(kind) => setDialog({ type: 'relative', kind })}
          parentCount={loaded.relatives.parents.length}
          onDelete={() => setDialog({ type: 'delete' })}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'relative' && loaded && (
        <MemberFormDialog
          title={`Add ${dialog.kind} of ${loaded.person.name}`}
          submitLabel="Add"
          askMarriageYear={dialog.kind === 'spouse'}
          onSubmit={(values) => submitRelative(dialog.kind, values)}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'branch' && (
        <MemberFormDialog
          title={dialog.title}
          submitLabel="Add"
          parentChoices={dialog.parentIds.map((id) => ({ id, name: names.get(id) }))}
          onSubmit={submitBranch}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'delete' && loaded && (
        <ConfirmDeleteDialog
          name={loaded.person.name}
          onConfirm={confirmDelete}
          onClose={closeDialog}
        />
      )}
    </AppShell>
  )
}
