import { describe, expect, it } from 'vitest'
import { allLessons } from '../../src/content'
import { availableCards, cardCount } from '../../src/content/review'
import type { Progress } from '../../src/store/progress'

const blank = (): Progress => ({ version: 1, lessons: {}, missions: {}, quizzes: {}, problems: {}, xp: 0, days: {}, review: {}, reviewDays: {}, newCards: {} })

describe('Git gym cards', () => {
  it('every quiz question in the course has one marked answer', () => {
    const bad = allLessons.flatMap(l => l.blocks.flatMap(b => (b.type === 'quiz' ? b.questions : [])).filter(q => q.answer < 0 || q.options.length < 2).map(q => q.id))
    expect(bad).toEqual([])
  })

  it('has nothing to review before any lesson is finished', () => {
    expect(availableCards(blank())).toEqual([])
  })

  it('adds a lesson\'s questions once it is finished, and cheat sheet commands from its module', () => {
    const p = blank()
    const l = allLessons.find(x => x.moduleId === '03-first-repo')!
    p.lessons[l.id] = '2026-12-25'
    const cards = availableCards(p)
    expect(cards.some(c => c.kind === 'quiz' && c.source.to.includes(l.slug))).toBe(true)
    expect(cards.some(c => c.id === 'cmd/git init')).toBe(true)
  })

  it('every card has a right answer among distinct options, and ids are unique', () => {
    const p = blank()
    for (const l of allLessons) p.lessons[l.id] = '2026-12-25'
    const cards = availableCards(p)
    expect(cards.length).toBe(cardCount)
    expect(new Set(cards.map(c => c.id)).size).toBe(cards.length)
    for (const c of cards) {
      expect(c.options[c.answer], c.id).toBeTruthy()
      expect(new Set(c.options).size, c.id).toBe(c.options.length)
    }
  })
})
