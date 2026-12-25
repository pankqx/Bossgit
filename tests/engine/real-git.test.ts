// Differential tests: every scenario runs in BossGit and in real git,
// then the repositories are compared (branches, HEAD, commit graph by message,
// working folder, staging area, conflicts) plus the output of chosen commands.
// See harness.ts for the script line prefixes (= ^ ~ @state). The wording of
// output is compared only with git 2.56 or newer (see WORDING_GIT).
import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { play, report, BossSide, norm } from './harness'
import { scenarios } from './scenarios'

const hasGit = (() => { try { execFileSync('git', ['--version']); return true } catch { return false } })()

// scenarios are independent (own temp folder, own in-memory disk), so they run side by side
describe.skipIf(!hasGit).concurrent('BossGit behaves like real git', () => {
  for (const sc of scenarios) {
    it(sc.name, async () => {
      expect(report(await play(sc))).toBe('')
    })
  }
  it('has at least 40 scenarios', () => { expect(scenarios.length).toBeGreaterThanOrEqual(40) })

  // the harness itself must notice a difference, or every test above would pass for nothing
  it('notices when the two sides differ', async () => {
    const ms = await play({ name: 'self-check', script: ['git init -q project', 'cd project', '= echo $HOME', 'echo "a" > a.txt', 'git add a.txt', 'git commit -q -m "One"', 'git commit -q --amend -m "Two"'] }, { wording: true })
    expect(ms.map(m => m.at)).toEqual(['echo $HOME'])
    const ms2 = await play({ name: 'self-check 2', script: ['git init -q project', 'cd project', 'echo "a" > a.txt', 'git add a.txt', '@state'] })
    expect(ms2).toEqual([])
  })
})

// Places where BossGit knowingly differs from real git. Each test pins down
// what BossGit does, and the comment says what real git would do.
describe('deliberate differences from real git', () => {
  const boss = async (lines: string[]) => {
    const b = new BossSide()
    await b.start()
    let out = '', raw = ''
    for (const l of lines) { raw = await b.run(l); out = norm(raw) }
    return { b, out, raw }
  }
  const START = ['git init -q project', 'cd project', 'echo "one" > a.txt', 'git add a.txt', 'git commit -q -m "First"']

  it('no text editor: commit without -m explains how to pass the message', async () => {
    // real git opens an editor
    const { out } = await boss([...START, 'echo "2" >> a.txt', 'git commit -a'])
    expect(out).toContain('git commit -m "Describe what you changed"')
  })

  it('no text editor: a stopped merge is concluded with the prepared message', async () => {
    // real git opens the editor with "Merge branch 'feature'" filled in; saving it gives the same commit
    const { out } = await boss([...START, 'git switch -q -c feature', 'echo "f" > a.txt', 'git commit -q -am "F"', 'git switch -q main', 'echo "m" > a.txt', 'git commit -q -am "M"', 'git merge feature', 'echo "both" > a.txt', 'git add a.txt', 'git commit'])
    expect(out).toMatch(/^\[main <oid>\] Merge branch 'feature'$/)
  })

  it('interactive rebase is not available in the terminal', async () => {
    const { out } = await boss([...START, 'git rebase -i HEAD~1'])
    expect(out).toContain('Interactive rebase opens a text editor')
  })

  it('git pull with diverged history merges (as if pull.rebase=false)', async () => {
    // real git 2.27+ without pull.rebase set stops: "fatal: Need to specify how to reconcile divergent branches."
    const { b } = await boss(['bossgit github https://github.com/me/proj', ...START, 'git remote add origin https://github.com/me/proj', 'git push -q -u origin main',
      'bossgit teammate https://github.com/me/proj sam.txt hi', 'echo "mine" > mine.txt', 'git add mine.txt', 'git commit -q -m "Mine"', 'git pull -q'])
    const snap = await b.sh.snapshot()
    expect(snap.commits.find(c => c.oid === snap.head.oid)?.parents.length).toBe(2)
  })

  it('pretend GitHub: pushing to a missing repository creates it, a missing clone says not found', async () => {
    // a real push needs the repository to exist on GitHub first
    const { raw } = await boss([...START, 'git remote add origin https://github.com/me/new', 'git push origin main'])
    expect(raw).toContain('BossGit made a pretend GitHub repository')
    const { out: clone } = await boss(['git clone https://github.com/me/missing'])
    expect(clone).toBe("fatal: repository 'https://github.com/me/missing' not found")
  })

  it('an empty cherry-pick is skipped with a note', async () => {
    // real git stops and asks for "git commit --allow-empty" or "git cherry-pick --skip"
    const { out } = await boss([...START, 'git switch -q -c feature', 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'git switch -q main', 'echo "2" >> a.txt', 'git commit -q -am "Same two"', 'git cherry-pick feature'])
    expect(out).toBe('The previous cherry-pick is now empty, skipping <oid>.')
  })

  it('renames are found only when the content is exactly the same', async () => {
    // real git also pairs files that are at least 50% similar
    const { out } = await boss([...START, 'git mv a.txt b.txt', 'echo "more" >> b.txt', 'git add b.txt', 'git status --short'])
    expect(out).toBe('D  a.txt\nA  b.txt')
  })
})
