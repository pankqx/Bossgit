import { describe, expect, it } from 'vitest'
import { addDays, grade, INTERVALS, NEW_PER_DAY, pickSession, SESSION_SIZE, shuffled, strongCount, type ReviewCard } from '../../src/store/review'
import { importProgress, reviewCard, resetProgress, exportProgress } from '../../src/store/progress'

const T = '2026-12-25'

describe('Git gym scheduling', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('a new card answered right waits one day in box 0', () => {
    expect(grade(undefined, true, T)).toEqual({ box: 0, due: '2026-12-26', seen: 1, right: 1, last: T })
  })

  it('each right answer moves a card up a box and waits longer', () => {
    let c: ReviewCard | undefined
    const waits: number[] = []
    for (let i = 0; i < 10; i++) {
      c = grade(c, true, T)
      waits.push((Date.parse(c.due) - Date.parse(T)) / 86400000)
    }
    expect(waits.slice(0, INTERVALS.length)).toEqual(INTERVALS)
    expect(c!.box).toBe(INTERVALS.length - 1) // never past the last box
  })

  it('a wrong answer sends a card back to box 0 for tomorrow', () => {
    const strong: ReviewCard = { box: 5, due: T, seen: 6, right: 6 }
    expect(grade(strong, false, T)).toMatchObject({ box: 0, due: '2026-12-26', seen: 7, right: 6 })
  })

  it('a session puts due cards first, oldest first, then a few new ones', () => {
    const deck: Record<string, ReviewCard> = {
      a: { box: 1, due: '2026-12-24', seen: 1, right: 1 },
      b: { box: 1, due: '2026-12-20', seen: 1, right: 1 },
      c: { box: 1, due: '2026-12-30', seen: 1, right: 1 }, // not due yet
    }
    const fresh = Array.from({ length: 20 }, (_, i) => `n${i}`)
    const s = pickSession(deck, ['a', 'b', 'c', ...fresh], T)
    expect(s.slice(0, 2)).toEqual(['b', 'a'])
    expect(s).not.toContain('c')
    expect(s.length).toBe(2 + NEW_PER_DAY)
  })

  it('stops adding new cards once the daily allowance is used, and caps the session', () => {
    expect(pickSession({}, ['x', 'y'], T, NEW_PER_DAY)).toEqual([])
    const deck = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`d${i}`, { box: 0, due: T, seen: 1, right: 0 }]))
    expect(pickSession(deck, Object.keys(deck), T).length).toBe(SESSION_SIZE)
  })

  it('counts strong cards', () => {
    expect(strongCount({ a: { box: 4, due: T, seen: 1, right: 1 }, b: { box: 3, due: T, seen: 1, right: 1 } })).toBe(1)
  })

  it('shuffles the same way for the same seed and keeps every item', () => {
    const a = shuffled(['w', 'x', 'y', 'z'], 'seed')
    expect(shuffled(['w', 'x', 'y', 'z'], 'seed')).toEqual(a)
    expect(a.map(o => o.item).sort()).toEqual(['w', 'x', 'y', 'z'])
    expect(a.every(o => ['w', 'x', 'y', 'z'][o.from] === o.item)).toBe(true)
  })
})

describe('progress backups', () => {
  it('records a review answer and gives XP only when right', () => {
    resetProgress()
    reviewCard('q1', true)
    reviewCard('q2', false)
    const p = JSON.parse(exportProgress()).progress
    expect(Object.keys(p.review).sort()).toEqual(['q1', 'q2'])
    expect(p.xp).toBe(2)
  })

  it('rejects a file that is not a backup', () => {
    expect(() => importProgress('{"hello":1}')).toThrow(/not a BossGit backup/)
  })

  it('drops damaged fields instead of crashing', () => {
    importProgress(JSON.stringify({ progress: { lessons: { a: '2026-01-01', b: 7 }, xp: 'lots', review: { c: { box: 'x' } }, name: 42 } }))
    const p = JSON.parse(exportProgress()).progress
    expect(p.lessons).toEqual({ a: '2026-01-01' })
    expect(p.xp).toBe(0)
    expect(p.review).toEqual({})
    expect(p.name).toBeUndefined()
  })
})
