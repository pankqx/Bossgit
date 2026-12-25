// @vitest-environment jsdom
// Labs in the browser: lesson labs must never lose their setup, even when
// several are open at once (a regression found on the live site).
import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'

beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as any
})

describe('lesson labs', () => {
  it('each lab gets its own fresh disk with its setup in place', async () => {
    const { Lab } = await import('../../src/engine/lab')
    const a = new Lab('lesson', ['mkdir recipes && cd recipes && echo hi > pancakes.txt'])
    const b = new Lab('lesson', ['mkdir shop && cd shop && git init -q && echo "Welcome" > index.html && git add . && git commit -q -m "Open the shop"'])
    await Promise.all([a.ready, b.ready])
    expect(a.shell.cwd).toBe('/home/learner/recipes')
    expect(b.shell.cwd).toBe('/home/learner/shop')
    expect(await a.shell.run('ls')).toContain('pancakes.txt')
    expect(await a.shell.run('ls ..')).not.toContain('shop')
    expect(await b.shell.run('git log --oneline')).toContain('Open the shop')
  })

  it('reset wipes the lab and runs the setup again', async () => {
    const { Lab } = await import('../../src/engine/lab')
    const lab = new Lab('lesson', ['mkdir app && cd app && git init -q'])
    await lab.ready
    await lab.shell.run('echo x > junk.txt')
    await lab.reset(['mkdir app && cd app && git init -q'])
    expect(lab.shell.cwd).toBe('/home/learner/app')
    expect(await lab.shell.run('ls')).not.toContain('junk.txt')
  })
})
