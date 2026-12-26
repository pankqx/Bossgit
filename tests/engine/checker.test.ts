// Mission checks (src/engine/checker.ts): every check type, once where it
// should pass and once where it should fail.
import { describe, it, expect } from 'vitest'
import { Volume, createFsFromVolume } from 'memfs'
import { Shell } from '../../src/engine/shell'
import { runChecks } from '../../src/engine/checker'

async function shell(lines: string[]) {
  const sh = new Shell(createFsFromVolume(new Volume()) as any)
  await sh.boot()
  await sh.run('bossgit identity')
  for (const l of lines) await sh.run(l)
  return sh
}
const ok = async (sh: Shell, check: string) => (await runChecks(sh, [check]))[0].ok

const BASE = ['git init -q project', 'cd project', 'echo "one" > a.txt', 'git add a.txt', 'git commit -q -m "First commit"']

describe('mission checks', () => {
  it('repo / norepo / cwd / dir / file / nofile', async () => {
    const empty = await shell([])
    expect(await ok(empty, 'norepo')).toBe(true)
    expect(await ok(empty, 'repo')).toBe(false)
    const sh = await shell([...BASE, 'mkdir docs'])
    expect(await ok(sh, 'repo')).toBe(true)
    expect(await ok(sh, 'norepo')).toBe(false)
    expect(await ok(sh, 'cwd project')).toBe(true)
    expect(await ok(sh, 'cwd other')).toBe(false)
    expect(await ok(sh, 'dir docs')).toBe(true)
    expect(await ok(sh, 'dir a.txt')).toBe(false)
    expect(await ok(sh, 'file a.txt')).toBe(true)
    expect(await ok(sh, 'file b.txt')).toBe(false)
    expect(await ok(sh, 'nofile b.txt')).toBe(true)
    expect(await ok(sh, 'nofile a.txt')).toBe(false)
  })

  it('branch / nobranch / head / detached / attached', async () => {
    const sh = await shell([...BASE, 'git branch feature'])
    expect(await ok(sh, 'branch feature')).toBe(true)
    expect(await ok(sh, 'branch nope')).toBe(false)
    expect(await ok(sh, 'nobranch nope')).toBe(true)
    expect(await ok(sh, 'nobranch feature')).toBe(false)
    expect(await ok(sh, 'head main')).toBe(true)
    expect(await ok(sh, 'head feature')).toBe(false)
    expect(await ok(sh, 'attached')).toBe(true)
    expect(await ok(sh, 'detached')).toBe(false)
    await sh.run('git switch -q --detach HEAD')
    expect(await ok(sh, 'detached')).toBe(true)
    expect(await ok(sh, 'attached')).toBe(false)
    expect(await ok(sh, 'head main')).toBe(false)
  })

  it('commits / exactcommits', async () => {
    const sh = await shell([...BASE, 'echo "2" >> a.txt', 'git commit -q -am "Second"'])
    expect(await ok(sh, 'commits 2')).toBe(true)
    expect(await ok(sh, 'commits 3')).toBe(false)
    expect(await ok(sh, 'exactcommits 2')).toBe(true)
    expect(await ok(sh, 'exactcommits 1')).toBe(false)
    const empty = await shell(['git init -q project', 'cd project'])
    expect(await ok(empty, 'commits 1')).toBe(false)
    expect(await ok(empty, 'exactcommits 0')).toBe(true)
  })

  it('clean / staged / notstaged / modified / untracked', async () => {
    const sh = await shell(BASE)
    expect(await ok(sh, 'clean')).toBe(true)
    await sh.run('echo "two" >> a.txt')
    expect(await ok(sh, 'clean')).toBe(false)
    expect(await ok(sh, 'modified a.txt')).toBe(true)
    expect(await ok(sh, 'staged a.txt')).toBe(false)
    expect(await ok(sh, 'notstaged a.txt')).toBe(true)
    await sh.run('git add a.txt')
    expect(await ok(sh, 'staged a.txt')).toBe(true)
    expect(await ok(sh, 'notstaged a.txt')).toBe(false)
    expect(await ok(sh, 'modified a.txt')).toBe(false)
    await sh.run('echo "n" > new.txt')
    expect(await ok(sh, 'untracked new.txt')).toBe(true)
    expect(await ok(sh, 'untracked a.txt')).toBe(false)
    // git rm --cached: staged as deleted, and the file on disk is untracked again
    await sh.run('git commit -q -m "Two"')
    await sh.run('git rm -q --cached a.txt')
    expect(await ok(sh, 'staged a.txt')).toBe(true)
    expect(await ok(sh, 'untracked a.txt')).toBe(true)
  })

  it('tracked / nottracked / branchhas / branchlacks / neverin', async () => {
    const sh = await shell([...BASE, 'git switch -q -c feature', 'echo "f" > f.txt', 'git add f.txt', 'git commit -q -m "Add f"', 'git switch -q main'])
    expect(await ok(sh, 'tracked a.txt')).toBe(true)
    expect(await ok(sh, 'tracked f.txt')).toBe(false)
    expect(await ok(sh, 'nottracked f.txt')).toBe(true)
    expect(await ok(sh, 'nottracked a.txt')).toBe(false)
    expect(await ok(sh, 'branchhas feature f.txt')).toBe(true)
    expect(await ok(sh, 'branchhas main f.txt')).toBe(false)
    expect(await ok(sh, 'branchlacks main f.txt')).toBe(true)
    expect(await ok(sh, 'branchlacks feature f.txt')).toBe(false)
    expect(await ok(sh, 'neverin f.txt')).toBe(true)
    expect(await ok(sh, 'neverin a.txt')).toBe(false)
    // an unknown branch makes the check fail instead of crashing
    expect(await ok(sh, 'branchhas nope a.txt')).toBe(false)
  })

  it('contains / lacks', async () => {
    const sh = await shell([...BASE, 'echo "hello world" >> a.txt'])
    expect(await ok(sh, 'contains a.txt hello world')).toBe(true)
    expect(await ok(sh, 'contains a.txt goodbye')).toBe(false)
    expect(await ok(sh, 'lacks a.txt goodbye')).toBe(true)
    expect(await ok(sh, 'lacks a.txt hello')).toBe(false)
    // a missing file contains nothing
    expect(await ok(sh, 'contains nope.txt x')).toBe(false)
    expect(await ok(sh, 'lacks nope.txt x')).toBe(true)
  })

  it('message / tag / same', async () => {
    const sh = await shell([...BASE, 'git tag v1', 'git branch copy'])
    expect(await ok(sh, 'message first')).toBe(true)
    expect(await ok(sh, 'message second')).toBe(false)
    expect(await ok(sh, 'tag v1')).toBe(true)
    expect(await ok(sh, 'tag v2')).toBe(false)
    expect(await ok(sh, 'same main copy')).toBe(true)
    expect(await ok(sh, 'same v1 HEAD')).toBe(true)
    await sh.run('echo "2" >> a.txt')
    await sh.run('git commit -q -am "Second"')
    expect(await ok(sh, 'same main copy')).toBe(false)
  })

  it('merged / parents / linear', async () => {
    const sh = await shell([...BASE, 'git switch -q -c feature', 'echo "f" > f.txt', 'git add f.txt', 'git commit -q -m "Add f"', 'git switch -q main', 'echo "m" > m.txt', 'git add m.txt', 'git commit -q -m "Add m"'])
    expect(await ok(sh, 'merged feature')).toBe(false)
    expect(await ok(sh, 'linear')).toBe(true)
    expect(await ok(sh, 'parents 1')).toBe(true)
    await sh.run('git merge -q --no-edit feature')
    expect(await ok(sh, 'merged feature')).toBe(true)
    expect(await ok(sh, 'parents 2')).toBe(true)
    expect(await ok(sh, 'parents 1')).toBe(false)
    expect(await ok(sh, 'linear')).toBe(false)
  })

  it('nooperation / stash', async () => {
    const sh = await shell([...BASE, 'git switch -q -c feature', 'echo "f" > a.txt', 'git commit -q -am "F"', 'git switch -q main', 'echo "m" > a.txt', 'git commit -q -am "M"'])
    expect(await ok(sh, 'nooperation')).toBe(true)
    await sh.run('git merge feature')
    expect(await ok(sh, 'nooperation')).toBe(false)
    await sh.run('git merge --abort')
    expect(await ok(sh, 'nooperation')).toBe(true)
    expect(await ok(sh, 'stash 0')).toBe(true)
    await sh.run('echo "wip" >> a.txt')
    await sh.run('git stash -q')
    expect(await ok(sh, 'stash 1')).toBe(true)
    expect(await ok(sh, 'stash 0')).toBe(false)
  })

  it('remote / pushed / config', async () => {
    const sh = await shell(['bossgit github https://github.com/me/proj', ...BASE, 'git config user.name "Ada"'])
    expect(await ok(sh, 'remote origin')).toBe(false)
    expect(await ok(sh, 'config user.name Ada')).toBe(true)
    expect(await ok(sh, 'config user.name Bob')).toBe(false)
    expect(await ok(sh, 'config user.email')).toBe(true)
    expect(await ok(sh, 'config core.nothing')).toBe(false)
    await sh.run('git remote add origin https://github.com/me/proj')
    expect(await ok(sh, 'remote origin')).toBe(true)
    expect(await ok(sh, 'pushed main')).toBe(false)
    await sh.run('git push -q -u origin main')
    expect(await ok(sh, 'pushed main')).toBe(true)
    await sh.run('echo "2" >> a.txt')
    await sh.run('git commit -q -am "Second"')
    expect(await ok(sh, 'pushed main')).toBe(false)
  })

  it('run <command> => <text>', async () => {
    const sh = await shell(BASE)
    expect(await ok(sh, 'run git log --oneline => First commit')).toBe(true)
    expect(await ok(sh, 'run git log --oneline => Nope')).toBe(false)
  })

  it('unknown check fails with a clear label', async () => {
    const sh = await shell(BASE)
    const [r] = await runChecks(sh, ['frobnicate x'])
    expect(r.ok).toBe(false)
    expect(r.label).toBe('Unknown check "frobnicate"')
  })

  it('returns one result per check, in order, with readable labels', async () => {
    const sh = await shell(BASE)
    const rs = await runChecks(sh, ['branch main', 'commits 1', 'tag v9'])
    expect(rs.map(r => [r.check, r.ok])).toEqual([['branch main', true], ['commits 1', true], ['tag v9', false]])
    expect(rs[0].label).toBe('A branch called main exists')
    expect(rs[1].label).toBe('At least 1 commit on this branch (you have 1)')
  })

  it('worktree / noworktree', async () => {
    const sh = await shell([...BASE, 'git worktree add -q ../hotfix', 'git worktree add -q -b spare ../spare'])
    expect(await ok(sh, 'worktree ~/hotfix')).toBe(true)
    expect(await ok(sh, 'worktree ../hotfix hotfix')).toBe(true)
    expect(await ok(sh, 'worktree ~/hotfix main')).toBe(false)
    expect(await ok(sh, 'worktree ~/nope')).toBe(false)
    // the main folder is not a linked worktree
    expect(await ok(sh, 'worktree ~/project')).toBe(false)
    expect(await ok(sh, 'noworktree ~/nope')).toBe(true)
    expect(await ok(sh, 'noworktree ~/spare')).toBe(false)
    // a folder deleted by hand is still listed until git worktree prune
    await sh.run('rm -rf ../spare')
    expect(await ok(sh, 'worktree ~/spare')).toBe(false)
    expect(await ok(sh, 'noworktree ~/spare')).toBe(false)
    await sh.run('git worktree prune')
    expect(await ok(sh, 'noworktree ~/spare')).toBe(true)
    // checks work from inside the linked worktree too
    await sh.run('cd ../hotfix')
    expect(await ok(sh, 'worktree ~/hotfix hotfix')).toBe(true)
  })
})
