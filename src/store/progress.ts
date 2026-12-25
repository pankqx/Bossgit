// Progress lives in this browser only (localStorage). Settings > Export
// saves it as a JSON file; Import loads it back on any device.
import { useSyncExternalStore } from 'react'
import { grade, localDay, type ReviewCard } from './review'

export type Progress = {
  version: 1
  lessons: Record<string, string> // lesson id -> date finished
  missions: Record<string, string>
  quizzes: Record<string, boolean> // question id -> answered right
  problems: Record<string, string> // problem slug -> date solved
  xp: number
  days: Record<string, number> // YYYY-MM-DD -> things done that day
  name?: string
  review: Record<string, ReviewCard> // Git gym cards: id -> box and next date
  reviewDays: Record<string, number> // YYYY-MM-DD -> cards reviewed that day
  newCards: Record<string, number> // YYYY-MM-DD -> new cards seen that day
}

const KEY = 'bossgit-progress-v1'
const empty = (): Progress => ({ version: 1, lessons: {}, missions: {}, quizzes: {}, problems: {}, xp: 0, days: {}, review: {}, reviewDays: {}, newCards: {} })

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? clean(JSON.parse(raw)) : empty()
  } catch {
    return empty()
  }
}

let state = load()
const listeners = new Set<() => void>()

function save(next: Progress) {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {}
  listeners.forEach(l => l())
}

// the learner's own calendar day, so a streak does not break at midnight UTC
const today = () => localDay()

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** keep only well-formed fields, so a damaged or hand-edited backup cannot break the app */
function clean(raw: unknown): Progress {
  const base = empty()
  if (!isRecord(raw)) return base
  const map = <T,>(v: unknown, ok: (x: unknown) => x is T): Record<string, T> => {
    if (!isRecord(v)) return {}
    const out: Record<string, T> = {}
    for (const [k, x] of Object.entries(v)) if (k.length < 300 && ok(x)) out[k] = x
    return out
  }
  const str = (x: unknown): x is string => typeof x === 'string' && x.length < 40
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0
  const bool = (x: unknown): x is boolean => typeof x === 'boolean'
  const card = (x: unknown): x is ReviewCard => isRecord(x) && num(x.box) && str(x.due) && num(x.seen) && num(x.right)
  return {
    version: 1,
    lessons: map(raw.lessons, str), missions: map(raw.missions, str), quizzes: map(raw.quizzes, bool), problems: map(raw.problems, str),
    xp: num(raw.xp) ? Math.floor(raw.xp) : 0,
    days: map(raw.days, num),
    name: typeof raw.name === 'string' ? raw.name.slice(0, 80) : undefined,
    review: map(raw.review, card), reviewDays: map(raw.reviewDays, num), newCards: map(raw.newCards, num),
  }
}

function award(p: Progress, xp: number): Progress {
  const d = today()
  return { ...p, xp: p.xp + xp, days: { ...p.days, [d]: (p.days[d] ?? 0) + 1 } }
}

export const XP = { lesson: 10, quiz: 5, mission: 25, boss: 60 }

export function finishLesson(id: string) {
  if (state.lessons[id]) return
  save(award({ ...state, lessons: { ...state.lessons, [id]: today() } }, XP.lesson))
}
export function finishMission(id: string, boss = false) {
  if (state.missions[id]) return
  save(award({ ...state, missions: { ...state.missions, [id]: today() } }, boss ? XP.boss : XP.mission))
}
export function answerQuiz(id: string, right: boolean) {
  if (id in state.quizzes) return
  const next = { ...state, quizzes: { ...state.quizzes, [id]: right } }
  save(right ? award(next, XP.quiz) : next)
}
export const PROBLEM_XP: Record<string, number> = { Easy: 15, Medium: 35, Hard: 70 }
export function solveProblem(slug: string, difficulty: string) {
  if (state.problems[slug]) return
  save(award({ ...state, problems: { ...state.problems, [slug]: today() } }, PROBLEM_XP[difficulty] ?? 15))
}

export function setName(name: string) { save({ ...state, name: name.slice(0, 80) }) }

export const REVIEW_XP = 2
/** record one Git gym answer and schedule the card's next visit */
export function reviewCard(id: string, right: boolean) {
  const d = today()
  const isNew = !state.review[id]
  const next: Progress = {
    ...state,
    review: { ...state.review, [id]: grade(state.review[id], right, d) },
    reviewDays: { ...state.reviewDays, [d]: (state.reviewDays[d] ?? 0) + 1 },
    newCards: isNew ? { ...state.newCards, [d]: (state.newCards[d] ?? 0) + 1 } : state.newCards,
  }
  save(right ? award(next, REVIEW_XP) : next)
}

export function exportProgress(): string {
  return JSON.stringify({ app: 'bossgit', savedAt: new Date().toISOString(), progress: state }, null, 2)
}
export function importProgress(text: string) {
  const parsed = JSON.parse(text)
  const p = parsed.progress ?? parsed
  if (!isRecord(p) || !isRecord(p.lessons)) throw new Error('This file is not a BossGit backup.')
  save(clean(p))
}
export function resetProgress() { save(empty()) }

export function useProgress(): Progress {
  return useSyncExternalStore(
    l => { listeners.add(l); return () => { listeners.delete(l) } },
    () => state,
  )
}

export function streak(p: Progress): number {
  let n = 0
  const d = new Date()
  if (!p.days[localDay(d)]) d.setDate(d.getDate() - 1)
  while (p.days[localDay(d)]) { n++; d.setDate(d.getDate() - 1) }
  return n
}

const RANKS = ['Newcomer', 'Committer', 'Brancher', 'Merger', 'Rebaser', 'Rescuer', 'Maintainer', 'Git Boss']
export function level(xp: number) {
  const lvl = Math.floor(Math.sqrt(xp / 40))
  const at = (l: number) => l * l * 40
  return { level: lvl + 1, rank: RANKS[Math.min(lvl, RANKS.length - 1)], into: xp - at(lvl), need: at(lvl + 1) - at(lvl) }
}
