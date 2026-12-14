const svg = (children) =>
  function Icon({ size = 24, ...props }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        {children}
      </svg>
    )
  }

export const PencilIcon = svg(
  <>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="M13.5 6.5l4 4" />
  </>,
)
export const TrashIcon = svg(
  <>
    <path d="M4 7h16M10 11v6M14 11v6" />
    <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
  </>,
)
export const PlusIcon = svg(<path d="M12 5v14M5 12h14" />)
export const SunIcon = svg(
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5" />
  </>,
)
export const MoonIcon = svg(<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" />)
export const SearchIcon = svg(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </>,
)
export const CloseIcon = svg(<path d="M6 6l12 12M18 6L6 18" />)
export const ArrowLeftIcon = svg(<path d="M20 12H4M10 6l-6 6 6 6" />)
export const ChevronRightIcon = svg(<path d="M9 6l6 6-6 6" />)
export const RelationshipIcon = svg(
  <>
    <circle cx="6" cy="6" r="2.5" />
    <circle cx="18" cy="6" r="2.5" />
    <circle cx="12" cy="18" r="2.5" />
    <path d="M8 7.5l3 8M16 7.5l-3 8M8.5 6h7" />
  </>,
)
