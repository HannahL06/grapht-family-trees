import { useMemo, useState } from 'react'
import { errorMessage } from '../api/auth'
import { byNameThenBirth, personLabel } from '../graph/personLabel'
import { Button, Dialog, SelectField, TextArea, TextField } from './ui'

const toInt = (v) => (v === '' || v == null ? null : Number.parseInt(v, 10))
const toText = (v) => (v.trim() === '' ? null : v.trim())

const emptyMarriage = { year: '', divorced: false, divorceYear: '' }

/** Male / Female, optional: pressing the chosen one again clears it. */
function GenderField({ value, onChange }) {
  return (
    <div role="group" aria-labelledby="gender-label">
      <div id="gender-label" className="mb-1 text-[13px] font-medium">
        Gender
      </div>
      <div className="flex gap-1.5">
        {[
          ['male', 'M', 'Male'],
          ['female', 'F', 'Female'],
        ].map(([key, letter, label]) => (
          <button
            key={key}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={value === key}
            onClick={() => onChange(value === key ? '' : key)}
            className={`size-9 cursor-pointer rounded-lg border text-sm font-medium ${
              value === key
                ? 'border-accent bg-accent text-on-accent'
                : 'border-rule bg-page text-ink hover:bg-hover'
            }`}
          >
            {letter}
          </button>
        ))}
      </div>
    </div>
  )
}

// Form state -> API shape. A divorce year only counts while divorced is ticked.
const toMarriage = (m) => ({
  marriage_year: toInt(m.year),
  divorced: m.divorced,
  divorce_year: m.divorced ? toInt(m.divorceYear) : null,
})

/** Marriage year, a Divorced checkbox, and (once ticked) a divorce year. */
function MarriageFields({ title, value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch })
  return (
    <fieldset className="grid items-end gap-3 rounded-lg border border-rule p-3 sm:grid-cols-3">
      <legend className="px-1 text-[13px] font-medium">{title}</legend>
      <TextField
        label="Marriage year (optional)"
        type="number"
        min={1}
        max={2100}
        value={value.year}
        onChange={(e) => set({ year: e.target.value })}
      />
      <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={value.divorced}
          onChange={(e) => set({ divorced: e.target.checked })}
          className="size-4 accent-accent"
        />
        Divorced
      </label>
      {value.divorced && (
        <TextField
          label="Divorce year (optional)"
          type="number"
          min={1}
          max={2100}
          value={value.divorceYear}
          onChange={(e) => set({ divorceYear: e.target.value })}
        />
      )}
    </fieldset>
  )
}

// Biological parents per person; the backend enforces the same limit.
const MAX_PARENTS = 2

/**
 * One form for adding a member, editing one, and adding a relative.
 *  - person:          pre-fill values (edit mode)
 *  - spouses:         edit mode only; one marriage-year field per spouse
 *  - askMarriageYear: spouse mode; one optional marriage-year field
 *  - people, edges:   add mode; offers to link the new person to one of them,
 *                     passed to onSubmit as `link: {personId, kind}`
 *  - parentChoices:   [{id, name}], when adding a child or sibling from a line:
 *                     each is ticked, passed to onSubmit as `parentIds`
 *  - onAddRelative(kind) / onDelete: edit mode; show "Add a relative" buttons
 *    and a Delete link (the caller swaps this dialog for the next one)
 *  - parentCount:     edit mode; "+ Parent" is disabled at two parents
 *  - onSubmit(values) must throw on failure; the form shows the message and
 *    stays open. An error with `userMessage` is shown as written.
 */
export default function MemberFormDialog({
  title,
  submitLabel = 'Save',
  person,
  spouses = [],
  askMarriageYear = false,
  people,
  edges = [],
  parentChoices,
  onAddRelative,
  parentCount = 0,
  onDelete,
  onSubmit,
  onClose,
}) {
  const [form, setForm] = useState({
    name: person?.name ?? '',
    gender: person?.gender ?? '', // '' | 'male' | 'female'
    birth_year: person?.birth_year ?? '',
    death_year: person?.death_year ?? '',
    birth_place: person?.birth_place ?? '',
    notes: person?.notes ?? '',
  })
  // New spouse (add-spouse mode)
  const [newMarriage, setNewMarriage] = useState(emptyMarriage)
  // Add mode: who the new person is linked to, if anyone
  const [link, setLink] = useState({ personId: '', kind: 'child' })
  const sortedPeople = useMemo(
    () => [...(people ?? [])].sort(byNameThenBirth),
    [people],
  )
  const hasTwoParents = (id) =>
    edges.filter((e) => e.type === 'PARENT_OF' && e.target === id).length >= MAX_PARENTS
  const parentFull = link.personId !== '' && hasTwoParents(link.personId)
  const addingSpouse = askMarriageYear || (link.personId !== '' && link.kind === 'spouse')
  // Existing marriages (edit mode), keyed by relationship id
  const [marriages, setMarriages] = useState(
    Object.fromEntries(
      spouses.map((s) => [
        s.relationship_id,
        {
          year: s.marriage_year ?? '',
          divorced: Boolean(s.divorced),
          divorceYear: s.divorce_year ?? '',
        },
      ]),
    ),
  )
  const [parentIds, setParentIds] = useState(() => parentChoices?.map((p) => p.id) ?? [])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }))

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (parentChoices && !parentIds.length) {
      setError('Tick at least one parent.')
      return
    }
    setBusy(true)
    try {
      await onSubmit({
        person: {
          name: form.name.trim(),
          gender: form.gender || null,
          birth_year: toInt(form.birth_year),
          death_year: toInt(form.death_year),
          birth_place: toText(String(form.birth_place)),
          notes: toText(String(form.notes)),
        },
        link: link.personId ? link : null,
        parentIds,
        marriage: toMarriage(newMarriage),
        marriages: Object.fromEntries(
          Object.entries(marriages).map(([id, m]) => [id, toMarriage(m)]),
        ),
      })
      onClose()
    } catch (err) {
      setError(err.userMessage ?? errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog title={title} onClose={onClose} wide>
      {/* two columns where there is room, so the fields fit without scrolling */}
      <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
        {sortedPeople.length > 0 && (
          <>
            <SelectField
              label="Related to (optional)"
              value={link.personId}
              onChange={(e) => {
                const personId = e.target.value
                setLink((l) => ({
                  personId,
                  // a third parent isn't allowed: fall back to child
                  kind: l.kind === 'parent' && hasTwoParents(personId) ? 'child' : l.kind,
                }))
              }}
            >
              <option value="">No one</option>
              {sortedPeople.map((p) => (
                <option key={p.id} value={p.id}>
                  {personLabel(p)}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="New person is their"
              value={link.kind}
              disabled={!link.personId}
              onChange={(e) => setLink((l) => ({ ...l, kind: e.target.value }))}
            >
              <option value="child">Child</option>
              <option value="spouse">Spouse</option>
              <option value="parent" disabled={parentFull}>
                {parentFull ? 'Parent (already has two)' : 'Parent'}
              </option>
            </SelectField>
          </>
        )}
        <div className="flex items-end gap-4 sm:col-span-2">
          <TextField
            label="Name"
            className="min-w-0 flex-1"
            required
            data-autofocus
            maxLength={200}
            value={form.name}
            onChange={set('name')}
          />
          <GenderField
            value={form.gender}
            onChange={(gender) => setForm((f) => ({ ...f, gender }))}
          />
        </div>
        {parentChoices && (
          <fieldset className="flex flex-wrap gap-x-5 gap-y-1 rounded-lg border border-rule p-3 sm:col-span-2">
            <legend className="px-1 text-[13px] font-medium">Parents</legend>
            {parentChoices.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={parentIds.includes(p.id)}
                  onChange={(e) =>
                    setParentIds((ids) => (e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id)))
                  }
                  className="size-4 accent-accent"
                />
                {p.name}
              </label>
            ))}
          </fieldset>
        )}
        <div className="grid grid-cols-2 gap-4">
          <TextField
            label="Born (year)"
            type="number"
            min={1}
            max={2100}
            value={form.birth_year}
            onChange={set('birth_year')}
          />
          <TextField
            label="Died (year)"
            type="number"
            min={1}
            max={2100}
            value={form.death_year}
            onChange={set('death_year')}
          />
        </div>
        <TextField label="Birthplace" maxLength={200} value={form.birth_place} onChange={set('birth_place')} />
        <TextArea
          label="Notes"
          maxLength={5000}
          className="sm:col-span-2"
          value={form.notes}
          onChange={set('notes')}
        />

        {addingSpouse && (
          <div className="sm:col-span-2">
            <MarriageFields title="Marriage" value={newMarriage} onChange={setNewMarriage} />
          </div>
        )}
        {spouses.map((s) => (
          <div key={s.relationship_id} className="sm:col-span-2">
            <MarriageFields
              title={`Marriage with ${s.name}`}
              value={marriages[s.relationship_id]}
              onChange={(m) => setMarriages((all) => ({ ...all, [s.relationship_id]: m }))}
            />
          </div>
        ))}

        {/* Edit mode only: add a relative, or delete this person */}
        {(onAddRelative || onDelete) && (
          <div className="grid gap-4 border-t border-rule pt-4 sm:col-span-2">
            {onAddRelative && (
              <div>
                <div className="mb-2 text-[13px] font-medium">Add a relative</div>
                <div className="flex flex-wrap gap-2">
                  {['parent', 'spouse', 'child'].map((kind) => {
                    // The backend allows at most two parents per person
                    const full = kind === 'parent' && parentCount >= MAX_PARENTS
                    return (
                      <Button
                        key={kind}
                        variant="soft"
                        disabled={full}
                        title={full ? `${form.name.trim() || 'This person'} already has two parents` : undefined}
                        onClick={() => onAddRelative(kind)}
                      >
                        + {kind[0].toUpperCase() + kind.slice(1)}
                      </Button>
                    )
                  })}
                </div>
              </div>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="cursor-pointer self-start bg-transparent p-0 text-sm text-accent underline-offset-4 hover:underline"
              >
                Delete {form.name.trim() || 'this person'}…
              </button>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="sm:col-span-2">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="soft" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
