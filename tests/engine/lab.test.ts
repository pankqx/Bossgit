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

  it('worktrees, sparse checkout and scripts work on the browser disk (LightningFS) too', async () => {
    const { Lab } = await import('../../src/engine/lab')
    const lab = new Lab('lesson', ['mkdir shop && cd shop && git init -q && mkdir docs && echo "hi" > a.txt && echo "d" > docs/d.txt && git add . && git commit -q -m "Start"'])
    await lab.ready
    const sh = lab.shell
    expect(await sh.run('git worktree add ../review')).toContain('HEAD is now at')
    await sh.run('cd ../review && echo "fix" > fix.txt && git add fix.txt && git commit -q -m "Fix"')
    expect(await sh.run('git status')).toContain('On branch review')
    await sh.run('cd ../shop')
    expect(await sh.run('git log --oneline review')).toContain('Fix')
    expect(await sh.run('git switch review')).toContain("is already used by worktree at '/home/learner/review'")
    await sh.run('git sparse-checkout set nothing')
    expect(await sh.exists('/home/learner/shop/docs')).toBe(false)
    expect(await sh.run('git status --short')).toBe('')
    expect(await sh.run('grep -q hi a.txt && echo found')).toBe('found\n')
  })
})
