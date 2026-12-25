// Spaced review for the Git gym. A small Leitner system: every card sits in a
// box; a right answer moves it up one box and waits longer before it comes
// back, a wrong answer sends it back to box 0 so it returns tomorrow.
// Pure functions only, so they are easy to test.

export type ReviewCard = { box: number; due: string; seen: number; right: number; last?: string }

/** days to wait after a right answer in each box (box 0 = 1 day … box 7 = 120 days) */
export const INTERVALS = [1, 2, 4, 8, 16, 32, 64, 120]
export const NEW_PER_DAY = 6
export const SESSION_SIZE = 12

/** today's date in the learner's own time zone, as YYYY-MM-DD */
export function localDay(d = new Date()): string {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return localDay(new Date(y, m - 1, d + n))
}

export function grade(card: ReviewCard | undefined, right: boolean, today: string): ReviewCard {
  const prev = card ?? { box: 0, due: today, seen: 0, right: 0 }
  const box = right ? Math.min(prev.box + (card ? 1 : 0), INTERVALS.length - 1) : 0
  return { box, due: addDays(today, right ? INTERVALS[box] : 1), seen: prev.seen + 1, right: prev.right + (right ? 1 : 0), last: today }
}

export function isDue(card: ReviewCard, today: string) { return card.due <= today }

/**
 * Pick today's session: due cards first (oldest due first), then a few new
 * ones from what the learner has already studied. `candidates` is every card
 * the learner could see now, in course order.
 */
export function pickSession(deck: Record<string, ReviewCard>, candidates: string[], today: string, newToday = 0): string[] {
  const due = candidates.filter(id => deck[id] && isDue(deck[id], today)).sort((a, b) => deck[a].due.localeCompare(deck[b].due) || deck[a].box - deck[b].box)
  const fresh = candidates.filter(id => !deck[id]).slice(0, Math.max(0, NEW_PER_DAY - newToday))
  return [...due, ...fresh].slice(0, SESSION_SIZE)
}

/** how many cards the learner has made "strong" (box 4 or more: they last at least 16 days) */
export function strongCount(deck: Record<string, ReviewCard>) { return Object.values(deck).filter(c => c.box >= 4).length }

/** a stable shuffle, so options do not move around when the page re-renders */
export function shuffled<T>(items: T[], seed: string): { item: T; from: number }[] {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const rand = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296 }
  const out = items.map((item, from) => ({ item, from }))
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] }
  return out
}
