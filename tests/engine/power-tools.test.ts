// Unit tests for the module 18 and 20 tools where the differential test
// (real-git.test.ts) cannot see everything: what happens inside a linked
// worktree's files, the tiny script shell behind `git bisect run`, rerere's
// conflict names and the sparse checkout's view of status.
import { describe, it, expect } from 'vitest'
import { Volume, createFsFromVolume } from 'memfs'
import { Shell, stripAnsi } from '../../src/engine/shell'
import { sha1Hex, normalizeConflicts, hasConflictMarkers } from '../../src/engine/rerere'

async function shell(lines: string[] = []) {
  const sh = new Shell(createFsFromVolume(new Volume()) as any)
  await sh.boot()
  await sh.run('bossgit identity')
  for (const l of lines) await sh.run(l)
  return sh
}
const out = async (sh: Shell, line: string) => stripAnsi(await sh.run(line)).replace(/\n$/, '')

const START = ['git init -q project', 'cd project', 'echo "one" > a.txt', 'git add a.txt', 'git commit -q -m "First"']
const BUGGY = [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'echo "3" >> a.txt', 'git commit -q -am "Three"', 'echo "bug" >> a.txt', 'git commit -q -am "Bug"', 'echo "5" >> a.txt', 'git commit -q -am "Five"', 'echo "6" >> a.txt', 'git commit -q -am "Six"']

describe('worktrees', () => {
  it('a linked worktree has a .git file and its own HEAD and index, but shares objects and refs', async () => {
    const sh = await shell([...START, 'git worktree add -q ../hotfix'])
    expect(await out(sh, 'cat ../hotfix/.git')).toBe('gitdir: /home/learner/project/.git/worktrees/hotfix')
    expect(await out(sh, 'cat .git/worktrees/hotfix/gitdir')).toBe('/home/learner/hotfix/.git')
    expect(await out(sh, 'cat .git/worktrees/hotfix/HEAD')).toBe('ref: refs/heads/hotfix')
    // its own small folder: no second copy of the objects or the refs
    expect(await out(sh, 'ls .git/worktrees/hotfix')).toBe('HEAD  bossgit.json  commondir  gitdir  index')
    await sh.run('cd ../hotfix')
    expect(await sh.findRepo()).toBe('/home/learner/hotfix')
    expect(await out(sh, 'git rev-parse --git-dir')).toBe('/home/learner/project/.git/worktrees/hotfix')
    expect(await out(sh, 'git rev-parse --git-common-dir')).toBe('/home/learner/project/.git')
  })

  it('status, add, commit, switch, log and branch act on the worktree you are in', async () => {
    const sh = await shell([...START, 'git worktree add -q ../hotfix', 'cd ../hotfix', 'echo "fix" > fix.txt'])
    expect(await out(sh, 'git status --short')).toBe('?? fix.txt')
    await sh.run('git add fix.txt')
    expect(await out(sh, 'git status --short')).toBe('A  fix.txt')
    // the main worktree's index did not change
    await sh.run('cd ../project')
    expect(await out(sh, 'git status --short')).toBe('')
    await sh.run('cd ../hotfix')
    await sh.run('git commit -q -m "Fix"')
    expect(await out(sh, 'git log --oneline -1')).toMatch(/\(HEAD -> hotfix\) Fix$/)
    expect(await out(sh, 'git switch -c experiment')).toBe("Switched to a new branch 'experiment'")
    expect(await out(sh, 'git branch')).toBe('* experiment\n  hotfix\n+ main')
    await sh.run('cd ../project')
    expect((await sh.snapshot()).head.branch).toBe('main')
    expect(await out(sh, 'git branch')).toBe('+ experiment\n  hotfix\n* main')
    expect(await out(sh, 'ls')).toBe('a.txt')
    expect(await out(sh, 'git log --oneline -1 hotfix')).toMatch(/ Fix$/)
  })

  it('a branch checked out in another worktree cannot be checked out, deleted or moved', async () => {
    const sh = await shell([...START, 'git worktree add -q ../hotfix'])
    const used = "'hotfix' is already used by worktree at '/home/learner/hotfix'"
    expect(await out(sh, 'git switch hotfix')).toBe('fatal: ' + used)
    expect(await out(sh, 'git checkout hotfix')).toBe('fatal: ' + used)
    expect(await out(sh, 'git rebase main hotfix')).toBe('fatal: ' + used)
    expect(await out(sh, 'git branch -d hotfix')).toBe("error: cannot delete branch 'hotfix' used by worktree at '/home/learner/hotfix'")
    expect(await out(sh, 'git branch -f hotfix HEAD')).toBe("fatal: cannot force update the branch 'hotfix' used by worktree at '/home/learner/hotfix'")
    expect(await out(sh, 'git worktree add ../again hotfix')).toBe("Preparing worktree (checking out 'hotfix')\nfatal: " + used)
    expect(await sh.exists('/home/learner/again')).toBe(false)
    // -f takes it anyway, like git
    expect(await out(sh, 'git worktree add -f ../again hotfix')).toMatch(/HEAD is now at/)
    expect(sh.status).toBe(0)
  })

  it('lock, unlock, move, remove and prune', async () => {
    const sh = await shell([...START, 'git worktree add -q ../hotfix', 'git worktree add -q ../spare'])
    await sh.run('git worktree lock ../hotfix')
    expect(await out(sh, 'git worktree list')).toContain('[hotfix] locked')
    expect(await out(sh, 'git worktree remove ../hotfix')).toContain('cannot remove a locked working tree')
    await sh.run('git worktree unlock ../hotfix')
    await sh.run('git worktree move ../hotfix ../hf')
    expect(await out(sh, 'cat .git/worktrees/hotfix/gitdir')).toBe('/home/learner/hf/.git')
    expect(await out(sh, 'cat ../hf/a.txt')).toBe('one')
    await sh.run('cd ../hf')
    expect(await out(sh, 'git status')).toContain('On branch hotfix')
    await sh.run('cd ../project')
    await sh.run('rm -rf ../spare')
    expect(await out(sh, 'git worktree prune -n')).toBe('Removing worktrees/spare: gitdir file points to non-existent location')
    expect(await sh.exists('/home/learner/project/.git/worktrees/spare')).toBe(true)
    await sh.run('git worktree prune')
    expect(await sh.exists('/home/learner/project/.git/worktrees/spare')).toBe(false)
    expect(await out(sh, 'git worktree remove ../hf')).toBe('')
    expect(await sh.exists('/home/learner/project/.git/worktrees')).toBe(false)
    expect(await out(sh, 'git worktree list')).toMatch(/^\/home\/learner\/project +[0-9a-f]{7} \[main\]$/)
    expect(await out(sh, 'git branch')).toBe('  hotfix\n* main\n  spare')
  })

  it('worktree remove from inside the worktree leaves you in the folder above', async () => {
    const sh = await shell([...START, 'git worktree add -q ../hotfix', 'cd ../hotfix'])
    expect(await out(sh, 'git worktree remove .')).toBe('')
    expect(sh.cwd).toBe('/home/learner')
  })
})

describe('the script shell behind git bisect run', () => {
  it('exit codes, $?, &&, || and !', async () => {
    const sh = await shell(['echo "bug here" > a.txt'])
    expect(await out(sh, 'grep -q bug a.txt; echo $?')).toBe('0')
    expect(await out(sh, 'grep -q nope a.txt; echo $?')).toBe('1')
    expect(await out(sh, 'grep -q bug nope.txt; echo $?')).toBe('grep: nope.txt: No such file or directory\n2')
    expect(await out(sh, '! grep -q bug a.txt; echo $?')).toBe('1')
    expect(await out(sh, 'false && echo no; echo $?')).toBe('1')
    expect(await out(sh, 'false || echo yes')).toBe('yes')
    expect(await out(sh, 'true && echo yes || echo no')).toBe('yes')
    expect(await out(sh, 'nosuchcommand; echo $?')).toContain('127')
    expect(await out(sh, 'git status; echo $?')).toMatch(/128$/)
    expect(await out(sh, "echo '$?'")).toBe('$?')
  })

  it('test and [ ]', async () => {
    const sh = await shell(['echo "x" > a.txt', 'mkdir d'])
    const t = async (expr: string) => out(sh, `${expr} && echo T || echo F`)
    expect(await t('test -f a.txt')).toBe('T')
    expect(await t('[ -f b.txt ]')).toBe('F')
    expect(await t('[ -d d ]')).toBe('T')
    expect(await t('[ ! -e b.txt ]')).toBe('T')
    expect(await t('[ 3 -gt 2 ]')).toBe('T')
    expect(await t('[ abc = abd ]')).toBe('F')
    expect(await t('test -n ""')).toBe('F')
    expect(await out(sh, '[ -f a.txt')).toBe("[: missing ']'")
  })

  it('grep options', async () => {
    const sh = await shell(['printf "Apple\\nbanana\\napple pie\\n" > f.txt'])
    expect(await out(sh, 'grep apple f.txt')).toBe('apple pie')
    expect(await out(sh, 'grep -i apple f.txt')).toBe('Apple\napple pie')
    expect(await out(sh, 'grep -c a f.txt')).toBe('2')
    expect(await out(sh, 'grep -n banana f.txt')).toBe('2:banana')
    expect(await out(sh, 'grep -v apple f.txt')).toBe('Apple\nbanana')
    expect(await out(sh, 'grep -x Apple f.txt')).toBe('Apple')
    expect(await out(sh, 'grep -E "^(A|b)" f.txt')).toBe('Apple\nbanana')
    expect(await out(sh, 'grep "a+" f.txt')).toBe('')
  })

  it('sh file, sh -c, ./file and exit N', async () => {
    const sh = await shell(["printf 'echo start\\nexit 125\\necho never\\n' > s.sh"])
    expect(await out(sh, 'sh s.sh; echo $?')).toBe('start\n125')
    expect(await out(sh, 'chmod +x s.sh && ./s.sh; echo $?')).toBe('start\n125')
    expect(await out(sh, "sh -c 'exit 3'; echo $?")).toBe('3')
    expect(await out(sh, 'sh nope.sh; echo $?')).toBe('sh: 0: cannot open nope.sh: No such file\n2')
    await sh.run("printf 'if true\\nthen echo x\\nfi\\n' > if.sh")
    expect(await out(sh, 'sh if.sh')).toContain('BossGit runs simple scripts only')
    // exit at the prompt only ends the line
    expect(await out(sh, 'exit 4; echo after')).toBe('')
    expect(sh.status).toBe(4)
  })

  it('bisect run marks good, bad and skip from the exit status', async () => {
    const sh = await shell([...BUGGY, "printf '! grep -q bug a.txt\\n' > ../test.sh", 'git bisect start HEAD HEAD~5'])
    const o = await out(sh, 'git bisect run sh ../test.sh')
    expect(o).toMatch(/^running 'sh' '\.\.\/test\.sh'\n/)
    expect(o).toContain("is the first 'bad' commit")
    expect(o).toMatch(/\n    Bug\n/)
    expect(o).toMatch(/bisect found first bad commit$/)
    expect(await out(sh, 'git log --oneline -1 refs/bisect/bad')).toMatch(/ Bug$/)
    await sh.run('git bisect reset')
    expect((await sh.snapshot()).head.branch).toBe('main')
  })

  it('bisect run stops on 128 or more, and gives up when only skipped commits are left', async () => {
    const sh = await shell([...BUGGY, 'git bisect start HEAD HEAD~5'])
    expect(await out(sh, "git bisect run sh -c 'exit 200'")).toBe("running 'sh' '-c' 'exit 200'\nerror: bisect run failed: exit code 200 from 'sh' '-c' 'exit 200' is < 0 or >= 128")
    const skipped = await out(sh, "git bisect run sh -c 'exit 125'")
    expect(skipped).toContain("There are only 'skip'ped commits left to test.")
    expect(skipped).toMatch(/error: bisect run cannot continue any more$/)
    await sh.run('git bisect reset')
    expect(await out(sh, 'git bisect run true')).toBe('You need to start by "git bisect start"')
    await sh.run('git bisect start')
    expect(await out(sh, 'git bisect run true')).toBe("status: waiting for both 'good' and 'bad' commits")
  })

  it('bisect skip by hand moves to another commit', async () => {
    const sh = await shell([...BUGGY, 'git bisect start HEAD HEAD~5'])
    const before = (await sh.snapshot()).head.oid
    expect(await out(sh, 'git bisect skip')).toMatch(/^Bisecting: /)
    expect((await sh.snapshot()).head.oid).not.toBe(before)
    expect(await out(sh, 'git bisect log')).toContain('git bisect skip ' + before)
  })
})

describe('rerere', () => {
  it('names a conflict like git does: SHA-1 of the two sides, sorted', () => {
    expect(sha1Hex(new TextEncoder().encode('abc'))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d')
    expect(sha1Hex(new Uint8Array())).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709')
    // the id real git 2.43 gave this conflict
    const a = normalizeConflicts('<<<<<<< HEAD\nmain\n=======\nfeature\n>>>>>>> feature\n')!
    const b = normalizeConflicts('<<<<<<< HEAD\nfeature\n=======\nmain\n>>>>>>> topic\n')!
    expect(a.id).toBe('c007f02d90f3b12620fd20069b10af05f995a6e6')
    expect(b.id).toBe(a.id)
    expect(a.normalized).toBe('<<<<<<<\nfeature\n=======\nmain\n>>>>>>>\n')
    expect(normalizeConflicts('no conflict\n')).toBeNull()
    expect(normalizeConflicts('<<<<<<< HEAD\nhalf\n')).toBeNull()
    expect(hasConflictMarkers('<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> b\n')).toBe(true)
    expect(hasConflictMarkers('fine\n')).toBe(false)
  })

  it('records, reuses, forgets and clears', async () => {
    const FORK = [...START, 'git switch -q -c feature', 'echo "feature" > a.txt', 'git commit -q -am "F"', 'git switch -q main', 'echo "main" > a.txt', 'git commit -q -am "M"']
    const sh = await shell([...FORK, 'git config rerere.enabled true'])
    expect(await out(sh, 'git merge feature')).toContain("Recorded preimage for 'a.txt'")
    expect(await out(sh, 'cat .git/rr-cache/c007f02d90f3b12620fd20069b10af05f995a6e6/preimage')).toBe('<<<<<<<\nfeature\n=======\nmain\n>>>>>>>')
    await sh.run('echo "both" > a.txt')
    await sh.run('git add a.txt')
    expect(await out(sh, 'git commit')).toMatch(/^Recorded resolution for 'a.txt'\.\n\[main [0-9a-f]{7}\] Merge branch 'feature'$/)
    await sh.run('git reset -q --hard HEAD~1')
    expect(await out(sh, 'git merge feature')).toContain("Resolved 'a.txt' using previous resolution.")
    expect(await out(sh, 'cat a.txt')).toBe('both')
    expect((await sh.snapshot()).conflicts).toEqual(['a.txt'])
    expect(await out(sh, 'git rerere forget a.txt')).toBe("Updated preimage for 'a.txt'\nForgot resolution for 'a.txt'")
    expect(await out(sh, 'git rerere status')).toBe('a.txt')
    expect(await out(sh, 'git rerere forget a.txt')).toBe("error: no remembered resolution for 'a.txt'")
    await sh.run('git rerere clear')
    expect(await out(sh, 'git rerere status')).toBe('')
    expect(await sh.exists('/home/learner/project/.git/rr-cache/c007f02d90f3b12620fd20069b10af05f995a6e6')).toBe(false)
    await sh.run('git merge --abort')
    // a merge with rerere off records nothing
    const off = await shell(FORK)
    expect(await out(off, 'git merge feature')).not.toContain('preimage')
  })

  it('rerere in a linked worktree uses the shared rr-cache', async () => {
    const FORK = [...START, 'git switch -q -c feature', 'echo "feature" > a.txt', 'git commit -q -am "F"', 'git switch -q main', 'echo "main" > a.txt', 'git commit -q -am "M"', 'git config rerere.enabled true']
    const sh = await shell([...FORK, 'git merge feature', 'echo "both" > a.txt', 'git add a.txt', 'git commit -q', 'git reset -q --hard HEAD~1', 'git worktree add -q -b again ../again main', 'cd ../again'])
    expect(await out(sh, 'git merge feature')).toContain("Resolved 'a.txt' using previous resolution.")
  })
})

describe('sparse checkout', () => {
  const MONO = ['git init -q project', 'cd project', 'mkdir -p src docs', 'echo "r" > readme.md', 'echo "s" > src/s.txt', 'echo "d" > docs/d.txt', 'git add .', 'git commit -q -m "First"']

  it('hidden files are not "deleted": add, commit -a, diff and stash leave them alone', async () => {
    const sh = await shell([...MONO, 'git sparse-checkout set src'])
    expect(await sh.exists('/home/learner/project/docs')).toBe(false)
    expect(await out(sh, 'git status --short')).toBe('')
    expect(await out(sh, 'git diff')).toBe('')
    await sh.run('git add -A')
    await sh.run('echo "s2" >> src/s.txt')
    await sh.run('git commit -q -am "Change s"')
    expect(await out(sh, 'git show --stat HEAD')).toContain(' src/s.txt | 1 +')
    expect(await out(sh, 'git ls-files')).toBe('docs/d.txt\nreadme.md\nsrc/s.txt')
    expect(await out(sh, 'git stash')).toBe('No local changes to save')
    expect(await out(sh, 'git status')).toContain('You are in a sparse checkout with 67% of tracked files present.')
  })

  it('settings live in config.worktree, so each worktree can be sparse on its own', async () => {
    const sh = await shell([...MONO, 'git worktree add -q ../full', 'git sparse-checkout set docs'])
    expect(await out(sh, 'git config core.sparseCheckout')).toBe('true')
    expect(await out(sh, 'git config extensions.worktreeConfig')).toBe('true')
    expect(await out(sh, 'cat .git/config.worktree')).toBe('[core]\n\tsparseCheckout = true\n\tsparseCheckoutCone = true\n[index]\n\tsparse = false')
    await sh.run('cd ../full')
    expect(await out(sh, 'git config core.sparseCheckout')).toBe('')
    expect(await out(sh, 'ls src')).toBe('s.txt')
    expect(await out(sh, 'git sparse-checkout list')).toBe('fatal: this worktree is not sparse')
  })

  it('a changed file outside the folders stays, with a warning', async () => {
    const sh = await shell([...MONO, 'echo "local" >> docs/d.txt'])
    expect(await out(sh, 'git sparse-checkout set src')).toContain('were left despite sparse patterns:\n\tdocs/d.txt')
    expect(await out(sh, 'cat docs/d.txt')).toBe('d\nlocal')
    expect(await out(sh, 'git status --short')).toBe(' M docs/d.txt')
  })

  it('no-cone mode and bad names explain themselves', async () => {
    const sh = await shell(MONO)
    expect(await out(sh, 'git sparse-checkout set --no-cone "src/*"')).toContain('cone mode only')
    expect(await out(sh, 'git sparse-checkout')).toContain('need a subcommand')
    expect(await out(sh, 'git sparse-checkout reapply')).toContain('must be in a sparse-checkout')
  })
})

describe('small additions', () => {
  it('update-ref writes the reflog only for the ref HEAD is on', async () => {
    const sh = await shell([...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"'])
    await sh.run('git update-ref -m "by hand" refs/heads/main HEAD~1')
    expect(await out(sh, 'git reflog -1')).toMatch(/HEAD@\{0\}: by hand$/)
    await sh.run('git update-ref refs/heads/side HEAD')
    expect(await out(sh, 'git reflog -1')).toMatch(/HEAD@\{0\}: by hand$/)
  })

  it('git commit -qm is quiet like -q -m', async () => {
    const sh = await shell(['git init -q project', 'cd project', 'echo "a" > a.txt', 'git add .'])
    expect(await out(sh, 'git commit -qm "First"')).toBe('')
  })

  it('a ~ at the start of a word is the home folder', async () => {
    const sh = await shell(['echo "x" > ~/f.txt'])
    expect(await out(sh, 'echo ~/f.txt ~ "~/q" a~b')).toBe('/home/learner/f.txt /home/learner ~/q a~b')
    expect(await out(sh, 'cat ~/f.txt')).toBe('x')
  })
})
