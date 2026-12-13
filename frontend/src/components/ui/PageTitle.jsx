/** The short accent bar that sits above a heading. */
export function AccentRule({ className = '' }) {
  return <span aria-hidden="true" className={`block h-[3px] w-9 bg-accent ${className}`} />
}

/** A page's ruled heading; `aside` (a count, a search field) sits at its right. */
export default function PageTitle({ children, aside = null }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
      <div>
        <AccentRule className="mb-4" />
        <h1 className="font-display text-5xl leading-none font-medium tracking-[-0.01em]">{children}</h1>
      </div>
      {aside}
    </div>
  )
}
