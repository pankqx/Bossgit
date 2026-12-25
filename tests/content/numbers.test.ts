// The numbers people read (README, page description) must match the course itself.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildCourseMeta } from '../../scripts/course-meta-plugin'

const { meta } = buildCourseMeta(process.cwd())
const lessons = meta.modules.reduce((n, m) => n + m.lessons.length, 0)
const missions = meta.modules.reduce((n, m) => n + m.lessons.reduce((k, l) => k + l.missions, 0), 0)
const problems = meta.problems.length
const by = (d: string) => meta.problems.filter(p => p.difficulty === d).length

describe('published numbers', () => {
  it('README', () => {
    const r = readFileSync('README.md', 'utf8')
    expect(r).toContain(`${meta.modules.length} modules and ${lessons} lessons`)
    expect(r).toContain(`${missions + problems} checked challenges: ${missions} missions inside lessons and ${problems} practice problems (${by('Easy')} Easy, ${by('Medium')} Medium, ${by('Hard')} Hard)`)
  })
  it('page description', () => {
    expect(readFileSync('index.html', 'utf8')).toContain(`${lessons} lessons, ${missions + problems} checked challenges`)
  })
  it('roadmap', () => {
    expect(readFileSync('ROADMAP.md', 'utf8')).toContain(`**${lessons} lessons written`)
  })
})
