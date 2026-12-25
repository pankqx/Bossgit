import { NavLink, Link, Outlet, useLocation } from 'react-router-dom'
import { Suspense, useEffect, useRef, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import { Wordmark, Loader } from './Logo'
import { useProgress, streak, level } from '../store/progress'
import { localDay } from '../store/review'
import { modules, problemList } from '../content/meta'

const SITE = 'BossGit'
const PAGES: Record<string, string> = {
  '/': 'BossGit: learn Git and GitHub from zero to mastery',
  '/learn': 'The course', '/problems': 'Practice problems', '/gym': 'Git gym: daily review', '/playground': 'Playground',
  '/cheatsheet': 'Git cheat sheet', '/rescue': 'I broke something: Git rescue guide', '/me': 'Your progress', '/certificate': 'Your certificate',
  '/about': 'About BossGit', '/privacy': 'Privacy',
}
/** a readable page title for every address, for the browser tab, bookmarks and screen readers */
export function titleFor(path: string): string {
  if (PAGES[path]) return path === '/' ? PAGES[path] : `${PAGES[path]} · ${SITE}`
  const [, a, b, c] = path.split('/')
  if (a === 'learn') {
    const m = modules.find(x => x.id === b)
    const l = m?.lessons.find(x => x.slug === c)
    if (l) return `${l.title} · M${m!.number} ${m!.title} · ${SITE}`
    if (m) return `M${m.number} ${m.title} · ${SITE}`
  }
  if (a === 'problems') { const pr = problemList.find(x => x.slug === b); if (pr) return `${pr.title} (${pr.difficulty}) · ${SITE}` }
  return `Page not found · ${SITE}`
}

const NAV = [
  { to: '/learn', label: 'Course' },
  { to: '/problems', label: 'Problems' },
  { to: '/gym', label: 'Git gym' },
  { to: '/playground', label: 'Playground' },
  { to: '/cheatsheet', label: 'Cheat sheet' },
  { to: '/rescue', label: 'Rescue' },
]

export function ThemeToggle() {
  const [theme, setTheme] = useState<string | null>(() => { try { return localStorage.getItem('bossgit-theme') } catch { return null } })
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme
    else delete document.documentElement.dataset.theme
    try { theme ? localStorage.setItem('bossgit-theme', theme) : localStorage.removeItem('bossgit-theme') } catch {}
  }, [theme])
  const dark = theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)
  return (
    <button onClick={() => setTheme(dark ? 'light' : 'dark')} className="w-9 h-9 grid place-items-center rounded-full hover:bg-paper-2 text-ink-2" aria-label={dark ? 'Use light theme' : 'Use dark theme'}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        {dark ? <><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />}
      </svg>
    </button>
  )
}

export default function Layout() {
  const p = useProgress()
  const s = streak(p)
  const lv = level(p.xp)
  const today = localDay()
  const due = Object.values(p.review).filter(c => c.due <= today).length
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  useEffect(() => {
    window.scrollTo(0, 0); setOpen(false)
    document.title = titleFor(pathname)
    // after a page change, move keyboard and screen reader focus to the new page
    if (first.current) first.current = false
    else main.current?.focus({ preventScroll: true })
  }, [pathname])
  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="skip-link" onClick={e => { e.preventDefault(); main.current?.focus() }}>Skip to content</a>
      <header className="print:hidden sticky z-30 bg-paper/90 backdrop-blur-md border-b-[1.5px] border-ink" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
        <div className="gutter max-w-[1400px] mx-auto h-16 flex items-center gap-6">
          <Link to="/" className="shrink-0" aria-label="BossGit home"><Wordmark size={28} /></Link>
          <nav aria-label="Main" className="hidden md:flex items-center gap-1 text-[15px]">
            {NAV.map(n => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `px-3 py-1.5 rounded-full transition inline-flex items-center gap-1.5 ${isActive ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-paper-2 hover:text-ink'}`}>
                {n.label}
                {n.to === '/gym' && due > 0 && <span className="font-mono text-[10px] leading-none bg-signal text-white rounded-full px-1.5 py-1" aria-label={`${due} cards due`}>{due}</span>}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link to="/me" className="hidden sm:flex items-center gap-3 pl-3 pr-1.5 py-1 rounded-full border-[1.5px] border-ink bg-card hover:bg-paper-2 transition text-sm">
              <span className="font-mono text-xs text-mute">LV {lv.level}</span>
              <span className="font-semibold">{lv.rank}</span>
              <span className={`font-mono text-xs px-2 py-0.5 rounded-full ${s ? 'bg-signal text-paper' : 'bg-paper-2 text-mute'}`}>{s} day{s === 1 ? '' : 's'}</span>
            </Link>
            <ThemeToggle />
            <button className="md:hidden w-9 h-9 grid place-items-center rounded-full hover:bg-paper-2" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open} aria-controls="mobile-menu">
              <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 8h16M4 16h16'} /></svg>
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-menu" aria-label="Main" className="md:hidden gutter pb-5 pt-1 flex flex-col text-xl font-semibold">
            {[...NAV.map(n => n.to === '/gym' && due ? { ...n, label: `Git gym · ${due} due` } : n), { to: '/me', label: `My progress · LV ${lv.level} · ${s} day${s === 1 ? '' : 's'}` }].map(n => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `py-3 border-b border-dashed border-ink/25 flex items-center justify-between ${isActive ? 'text-signal' : ''}`}>{n.label}<span aria-hidden="true" className="font-mono text-sm text-mute">→</span></NavLink>
            ))}
          </nav>
        )}
      </header>
      <main id="main" ref={main} tabIndex={-1} className="flex-1 outline-none"><Suspense fallback={<Loader inline label="loading…" />}><Outlet /></Suspense></main>
      <Footer />
    </div>
    </MotionConfig>
  )
}

function Footer() {
  return (
    <footer className="print:hidden border-t-[1.5px] border-ink mt-24 bg-paper">
      <div className="gutter max-w-[1400px] mx-auto py-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-3">
          <Wordmark size={26} />
          <p className="font-serif text-ink-2 max-w-sm">The complete, hands-on course for Git and GitHub, from your first folder to building your own GitHub.</p>
        </div>
        <FooterCol title="Learn" links={[['/learn', 'The course'], ['/problems', 'Practice problems'], ['/gym', 'Git gym (daily review)'], ['/playground', 'Playground'], ['/cheatsheet', 'Cheat sheet'], ['/rescue', 'I broke something']]} />
        <FooterCol title="You" links={[['/me', 'Progress and backup'], ['/certificate', 'Your certificate'], ['/learn/29-capstone', 'The capstone'], ['/about', 'About and questions'], ['/privacy', 'Privacy']]} />
        <div className="space-y-2 text-sm">
          <div className="eyebrow">Source</div>
          <a className="block text-ink-2 hover:text-signal" href="https://github.com/pankqx/Bossgit" target="_blank" rel="noopener noreferrer">github.com/pankqx/Bossgit</a>
          <a className="block text-ink-2 hover:text-signal" href="https://github.com/pankqx/Bossgit/blob/main/HOW-TO-ADD-A-LESSON.md" target="_blank" rel="noopener noreferrer">Write a lesson</a>
          <a className="block text-ink-2 hover:text-signal" href="https://github.com/pankqx/Bossgit/issues/new" target="_blank" rel="noopener noreferrer">Report a mistake</a>
        </div>
      </div>
      <div className="gutter max-w-[1400px] mx-auto">
        <div className="dashline py-6 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <p className="text-[15px]">
            <span className="text-mute">Designed, developed and owned by </span>
            <span className="font-bold">K S Pankaj</span>
          </p>
          <p className="font-mono text-xs text-mute">© {new Date().getFullYear()} K S Pankaj. All rights reserved.</p>
        </div>
      </div>
      <div className="gutter max-w-[1400px] mx-auto pb-10 flex flex-wrap gap-x-6 gap-y-2 justify-between text-xs font-mono text-mute" style={{ paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom, 0px))' }}>
        <Link to="/privacy" className="hover:text-ink">Your progress stays in this browser. No account, no tracking.</Link>
        <span>git commit -m "keep going"</span>
      </div>
    </footer>
  )
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="eyebrow">{title}</div>
      {links.map(([to, label]) => <Link key={to + label} to={to} className="block text-ink-2 hover:text-signal">{label}</Link>)}
    </div>
  )
}
