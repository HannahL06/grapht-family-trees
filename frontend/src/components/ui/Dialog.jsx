import { useEffect, useRef } from 'react'

/**
 * Modal built on the native <dialog>: the browser handles focus trapping,
 * Escape and the backdrop. Mount it to open; `onClose` runs on Escape,
 * a backdrop click, or when the caller unmounts it. `wide` is for forms with
 * two columns. The field marked `data-autofocus` gets the cursor on opening.
 */
export default function Dialog({ title, onClose, wide = false, children }) {
  const ref = useRef(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    // showModal focuses the first field, whatever React's autoFocus did
    dialog.querySelector('[data-autofocus]')?.focus()
  }, [])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
      className={`${wide ? 'max-w-[680px]' : 'max-w-[420px]'} m-auto max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-rule bg-card p-0 shadow-card text-ink backdrop:bg-black/40`}
    >
      <div className="p-6">
        <h2 className="mb-[18px] font-display text-2xl leading-[1.2] font-medium">{title}</h2>
        {children}
      </div>
    </dialog>
  )
}
