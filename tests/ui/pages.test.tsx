// @vitest-environment jsdom
// Renders every page of the real app in a fake browser, checks it shows what it
// should, and runs the axe accessibility checker on it. The Git lab itself is
// replaced by a stand-in here (the engine has its own tests).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import axe from 'axe-core'

vi.mock('mermaid', () => ({ default: { initialize() {}, render: async () => ({ svg: '<svg role="img" aria-label="flowchart"></svg>' }) } }))
vi.mock('../../src/components/HeroLab', () => ({ default: () => <div>hero lab</div> }))
vi.mock('../../src/components/Terminal', () => ({ default: () => <div role="region" aria-label="Lab terminal">terminal</div> }))
vi.mock('../../src/engine/lab', () => {
  class Lab {
    name: string
    shell = { history: [] as string[], onChange: () => () => {}, snapshot: async () => ({ repo: true, commits: [{ oid: 'a'.repeat(40), parents: [], message: 'First', time: 0, author: 'You' }], branches: { main: 'a'.repeat(40) }, remotes: {}, tags: {}, head: { branch: 'main', oid: 'a'.repeat(40) }, staged: [], modified: [], untracked: [], conflicts: [], stash: 0 }) }
    ready = Promise.resolve()
    constructor(name: string) { this.name = name }
    reset = async () => {}
    onReset = () => () => {}
    onType = () => () => {}
    attachTyper = () => () => {}
    type = async () => {}
  }
  return { Lab }
})

beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: q.includes('min-width'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as any
  ;(globalThis as any).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }
  ;(globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  window.scrollTo = () => {}
  ;(Element.prototype as any).scrollTo = () => {}
})

let root: Root | null = null
let host: HTMLDivElement
afterEach(() => { act(() => root?.unmount()); root = null; host?.remove() })

async function open(path: string) {
  window.location.hash = '#' + path
  const { default: App } = await import('../../src/App')
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => { root = createRoot(host); root.render(<App />) })
  // lazy pages load in a few ticks
  for (let i = 0; i < 250 && (!host.querySelector('h1') || host.textContent?.includes('loading…')); i++) await act(() => new Promise(r => setTimeout(r, 20)))
  return host
}

async function a11y(el: HTMLElement) {
  const r = await axe.run(el, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })
  return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`)
}

const PAGES: [string, RegExp][] = [
  ['/', /From your first/],
  ['/learn', /From zero to/],
  ['/learn/03-first-repo', /Your first repository/],
  ['/learn/03-first-repo/01-git-init', /git init makes a repository/],
  ['/learn/07-merging/04-resolving-conflicts', /./],
  ['/problems', /./],
  ['/problems/015-wrong-branch', /Oops, wrong branch/],
  ['/gym', /Five minutes a day/],
  ['/cheatsheet', /Every command/],
  ['/rescue', /Breathe/],
  ['/me', /Level 1/],
  ['/certificate', /./],
  ['/about', /A Git course you/],
  ['/privacy', /Your progress stays on your device/],
  ['/no-such-page', /Detached from reality/],
]

describe('every page', { timeout: 30_000 }, () => {
  for (const [path, text] of PAGES) {
    it(`${path} renders, has one h1 and passes the accessibility checks`, async () => {
      const el = await open(path)
      expect(el.querySelectorAll('h1').length).toBe(1)
      expect(el.textContent).toMatch(text)
      expect(document.title).toMatch(/BossGit/)
      expect(await a11y(el)).toEqual([])
    })
  }
})

describe('Git gym', () => {
  it('shows a card from a finished lesson, grades an answer and schedules it', async () => {
    const { finishLesson, resetProgress, exportProgress } = await import('../../src/store/progress')
    resetProgress()
    act(() => finishLesson('03-first-repo/01-git-init'))
    const el = await open('/gym')
    expect(el.textContent).toMatch(/Card 1 of/)
    const option = el.querySelector<HTMLButtonElement>('section ol button')!
    await act(async () => { option.click() })
    expect(el.textContent).toMatch(/Yes\.|Not quite\./)
    const review = JSON.parse(exportProgress()).progress.review
    expect(Object.keys(review).length).toBe(1)
    expect(await a11y(el)).toEqual([])
  })
})
