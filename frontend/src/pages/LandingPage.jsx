import { Link } from 'react-router-dom'
import { isLoggedIn } from '../api/auth'
import { Logo, PencilIcon, PlusIcon, SearchIcon } from '../components/ui'
import { useTheme } from '../theme'

// The illustration: a small family graph, drawn once. Only design tokens are
// used (fill-node-a, stroke-edge, ...), so dark mode needs no extra code.
const HUB = [260, 170]
const SPOKES = [
  [120, 70], [190, 40], [280, 50], [420, 130], [440, 200], [420, 270],
  [350, 310], [270, 300], [190, 290], [110, 240], [80, 160],
]
const BRANCHES = [
  [120, 70, 60, 40], [420, 130, 480, 90], [440, 200, 500, 230], [350, 310, 380, 350],
  [270, 300, 240, 350], [110, 240, 60, 290], [80, 160, 30, 170],
]
const MARRIAGE = [360, 70] // the one dashed line
const NODES_A = [
  [120, 70], [280, 50], [420, 130], [420, 270], [270, 300], [190, 290], [80, 160],
  [60, 40], [480, 90], [500, 230], [380, 350], [60, 290],
]
const NODES_B = [
  [190, 40], [360, 70], [350, 310], [110, 240], [240, 350], [30, 170],
]

function FamilyGraphIllustration() {
  return (
    <svg
      className="absolute inset-0 size-full"
      viewBox="-20 -20 580 420"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="A family tree drawn as a graph of connected people"
    >
      <g className="stroke-edge" strokeWidth="1.4">
        {SPOKES.map(([x, y]) => (
          <line key={`s${x}-${y}`} x1={HUB[0]} y1={HUB[1]} x2={x} y2={y} />
        ))}
        {BRANCHES.map(([x1, y1, x2, y2]) => (
          <line key={`b${x1}-${y1}`} x1={x1} y1={y1} x2={x2} y2={y2} />
        ))}
        <line
          x1={HUB[0]}
          y1={HUB[1]}
          x2={MARRIAGE[0]}
          y2={MARRIAGE[1]}
          strokeDasharray="5 4"
        />
      </g>
      <circle cx={HUB[0]} cy={HUB[1]} r="22" fill="none" strokeWidth="1.5" className="stroke-accent opacity-35" />
      <g className="fill-node-a stroke-page" strokeWidth="2.5">
        {NODES_A.map(([x, y]) => (
          <circle key={`a${x}-${y}`} cx={x} cy={y} r="9" />
        ))}
      </g>
      <g className="fill-node-b stroke-page" strokeWidth="2.5">
        {NODES_B.map(([x, y]) => (
          <circle key={`n${x}-${y}`} cx={x} cy={y} r="9" />
        ))}
        <circle cx={HUB[0]} cy={HUB[1]} r="13" className="fill-accent" />
        <circle cx="440" cy="200" r="11" />
      </g>
    </svg>
  )
}

// The large sections with a screenshot. The pictures are in public/landing/,
// one per theme (`<image>-light.jpg`, `<image>-dark.jpg`), taken of an
// invented family.
const SHOWCASE = [
  {
    image: 'relationship',
    title: 'Find how you’re related',
    text: 'Pick two people and Grapht shows each way they are related through shared ancestors, not just the closest one, with the path highlighted on the tree.',
    alt: 'The relationship calculator: two people who are both first and second cousins, with one path highlighted on their family tree',
  },
  {
    image: 'graph',
    title: 'Made for real families',
    text: 'Remarriages, half-siblings and marriages between cousins stay connected. The graph keeps everyone in one picture, however the lines cross.',
    alt: 'A family drawn as a graph of connected circles, one for each person',
  },
  {
    image: 'family',
    title: 'See it your way',
    text: 'Switch between the Graph, Tree, Drop-down and Family views. The Family view puts one person in the middle, with their parents, marriages, children and siblings around them.',
    alt: 'The Family view: one person with their parents, two marriages and the children of each',
  },
]

const FEATURES = [
  {
    icon: PencilIcon,
    title: 'Build your tree',
    text: 'Add people with their birth and death years, birthplace and notes, then link them as parents, spouses and children.',
  },
  {
    icon: SearchIcon,
    title: 'Find anyone fast',
    text: 'Search by name from the tree, or browse everyone in a list with birth years, birthplaces and marriages.',
  },
  {
    icon: PlusIcon,
    title: 'Several trees, one account',
    text: 'Keep a separate tree for each side of the family and open any of them from your Trees page.',
  },
]

const STEPS = [
  {
    title: 'Add the people you know',
    text: 'Start with yourself or a grandparent. Only a name is needed; fill in the rest when you learn it.',
  },
  {
    title: 'Grow from any person',
    text: 'Add a parent, a spouse or a child straight from a person’s card, and record marriage and divorce years.',
  },
  {
    title: 'Explore the whole tree',
    text: 'Move around the tree, click anyone for their details, and see how any two people are related.',
  },
]

const sectionTitle = 'font-hero text-4xl leading-[1.1] font-medium tracking-[-0.01em]'

export default function LandingPage() {
  const { theme } = useTheme()
  // Logged-in visitors skip registration
  const loggedIn = isLoggedIn()
  const start = loggedIn ? '/trees' : '/register'
  const navLink = 'text-[15px] font-medium text-ink no-underline hover:text-accent'
  const cta =
    'inline-flex min-h-11 items-center rounded-full bg-accent px-[26px] text-[15px] font-medium text-on-accent no-underline shadow-card hover:opacity-90'

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <header className="flex items-center gap-8 border-b border-rule px-6 py-4 sm:px-10">
        <Logo className="h-12" />
        <nav aria-label="Main" className="hidden gap-7 md:flex">
          {/* logged out, these two pages send the visitor to the login form */}
          <Link to="/trees" className={navLink}>
            Trees
          </Link>
          <Link to="/members" className={navLink}>
            Members
          </Link>
          <a href="#features" className={navLink}>
            Features
          </a>
          <a href="#how-it-works" className={navLink}>
            How it works
          </a>
        </nav>
        <div className="ml-auto flex items-center gap-5">
          {!loggedIn && (
            <Link to="/login" className={navLink}>
              Log in
            </Link>
          )}
          <Link to={start} className={cta}>
            {loggedIn ? 'Your trees' : 'Get started'}
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <p className="mt-10 flex items-center justify-center gap-3 px-6 text-xs font-bold tracking-[0.14em] text-muted uppercase">
          <span aria-hidden="true" className="h-px w-7 bg-accent" />
          Your family, connected
          <span aria-hidden="true" className="h-px w-7 bg-accent" />
        </p>
        <h1 className="mx-6 mt-4 text-center font-hero text-[clamp(44px,7vw,96px)] leading-[1.05] font-medium tracking-[-0.02em]">
          See your <span className="text-accent">whole family.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl px-6 text-center text-lg leading-relaxed text-muted">
          Grapht turns the people in your family into a tree you can explore, search and keep up to
          date.
        </p>
        <div className="mt-8 flex justify-center">
          <Link to={start} className={cta}>
            Get started
          </Link>
        </div>

        {/* side margins grow with the screen so the band doesn't run edge to edge */}
        <section className="relative mx-[clamp(32px,14vw,240px)] mt-12 min-h-[480px] bg-dots overflow-hidden rounded-t-3xl border border-b-0 border-rule bg-canvas">
          <FamilyGraphIllustration />
        </section>

        <section id="features" className="mx-auto w-full max-w-[1120px] px-8 pt-24">
          <h2 className={`${sectionTitle} mb-3`}>Everything you need to map your family</h2>
          <p className="max-w-xl text-base leading-relaxed text-muted">
            A calm place to keep the people, places and dates of your family together.
          </p>
          {SHOWCASE.map(({ image, title, text, alt }, i) => (
            <div
              key={image}
              className={`mt-20 grid items-center gap-x-14 gap-y-6 ${
                i % 2 ? 'lg:grid-cols-[2fr_1fr]' : 'lg:grid-cols-[1fr_2fr]'
              }`}
            >
              {/* the picture changes side on every other row */}
              <div className={i % 2 ? 'lg:order-2' : ''}>
                <span aria-hidden="true" className="mb-4 block h-[3px] w-9 bg-accent" />
                <h3 className="mb-3 font-display text-3xl leading-[1.15] font-medium">{title}</h3>
                <p className="text-base leading-relaxed text-muted">{text}</p>
              </div>
              <img
                src={`/landing/${image}-${theme}.jpg`}
                alt={alt}
                width="2200"
                height="1310"
                loading="lazy"
                className={`h-auto w-full rounded-2xl border border-rule shadow-card ${
                  i % 2 ? 'lg:order-1' : ''
                }`}
              />
            </div>
          ))}
          <div className="mt-24 grid gap-x-10 gap-y-12 sm:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="border-t border-rule pt-5">
                <Icon size={22} strokeWidth={1.7} className="text-accent" />
                <h3 className="mt-4 mb-2 font-display text-2xl leading-[1.15] font-medium">{title}</h3>
                <p className="text-sm leading-relaxed text-muted">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="mx-auto w-full max-w-[1120px] px-8 pt-28">
          <h2 className={`${sectionTitle} mb-12`}>How it works</h2>
          <ol className="grid gap-x-10 gap-y-10 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t border-ink pt-5">
                <div className="font-display text-2xl text-accent">0{i + 1}</div>
                <h3 className="mt-3 mb-2 font-display text-2xl leading-[1.15] font-medium">{s.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto w-full max-w-[1120px] px-8 py-28">
          <div className="flex flex-col items-center bg-dots rounded-3xl border border-rule bg-canvas px-8 py-16 text-center">
            <h2 className={sectionTitle}>Start your family tree today.</h2>
            <p className="mt-4 max-w-md text-base leading-relaxed text-muted">
              Create an account and add your first person in a minute.
            </p>
            <Link to={start} className={`${cta} mt-8`}>
              Get started
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule px-10 py-8">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-4">
          <Logo className="h-9" />
          <p className="text-[13px] text-muted">© Grapht. All rights reserved.</p>
        </div>
      </footer>
    </div>
  )
}
