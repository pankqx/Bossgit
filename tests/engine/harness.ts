// Differential test harness: runs the same command script in BossGit's
// in-browser Shell (on a memfs disk) and in the real `git` binary (in a temp
// folder), then reads the resulting repository state from both in one shape
// so a test can compare them with toEqual.
//
// Commit ids never match (BossGit uses the wall clock for dates), so state is
// compared by structure: every commit is described by its message, its
// parents' messages and its files.
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Volume, createFsFromVolume } from 'memfs'
import git from 'isomorphic-git'
import { Shell, stripAnsi, HOME } from '../../src/engine/shell'

/* ------------------------------------------------------------------ */
/* shared state shape                                                  */
/* ------------------------------------------------------------------ */

export type RepoState = {
  head: string
  refs: Record<string, string>
  commits: string[]
  work?: Record<string, string>
  index?: Record<string, string>
  conflicts?: string[]
}

/** what both sides report for a folder that is not a repository */
const NO_REPO: RepoState = { head: 'no repository', refs: {}, commits: [] }

type CommitInfo = { parents: string[]; message: string; files: Record<string, string> }

/** the common reader both sides implement */
interface Backend {
  refs(): Promise<[string, string][]>
  head(): Promise<{ symbolic?: string; oid?: string }>
  commit(oid: string): Promise<CommitInfo>
  annotatedMessage(ref: string): Promise<string | undefined>
  work(): Promise<Record<string, string>>
  index(): Promise<Record<string, string>>
  conflicts(): Promise<string[]>
}

/** hide ids, colours and temp paths so two outputs can be compared */
export function norm(s: string, root = ''): string {
  let t = s
  if (root) t = t.split(root + '/remotes/').join('https://github.com/').split(root).join('')
  t = t
    // BossGit's own teaching tips are dim lines; they are not part of git's output
    .split('\n').filter(l => !/^\x1b\[2m.*\x1b\[0m$/.test(l)).join('\n')
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
    // progress lines that git redraws with \r: keep what is left on screen
    .split('\n').map(l => l.slice(l.lastIndexOf('\r') + 1)).join('\n')
  return t
    // git's "Turn off this advice" paragraph after the detached HEAD note; BossGit leaves it out
    .replace(/^Turn off this advice by setting config variable[^\n]*\n\n/m, '')
    // real git's "how to turn this hint off" lines; BossGit leaves them out on purpose
    .split('\n').filter(l => !/^hint: (Turn this message off by running|Disable this message with)|^hint: "git config advice\.|^Turn off this advice by setting config variable/.test(l)).join('\n')
    // dates differ (BossGit uses the real clock)
    .replace(/(Date:\s+)\S.*$/gm, '$1<date>')
    .replace(/\b[0-9a-f]{7,40}\b/g, '<oid>')
    .split('\n').map(l => l.trimEnd()).join('\n')
    .replace(/\n+$/, '')
}

const subject = (m: string) => norm(m.trim()).split('\n')[0]
const sortKeys = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => [k, norm(v)]))

async function readState(b: Backend, bare: boolean): Promise<RepoState> {
  const cache = new Map<string, CommitInfo>()
  const info = async (oid: string) => { if (!cache.has(oid)) cache.set(oid, await b.commit(oid)); return cache.get(oid)! }
  const refs: Record<string, string> = {}
  const tips: string[] = []
  for (const [ref, oid] of await b.refs()) {
    const ann = ref.startsWith('refs/tags/') ? await b.annotatedMessage(ref) : undefined
    refs[ref] = subject((await info(oid)).message) + (ann !== undefined ? `  [annotated: ${subject(ann)}]` : '')
    tips.push(oid)
  }
  const h = await b.head()
  let head = h.symbolic ?? 'detached'
  if (h.oid) { tips.push(h.oid); if (!h.symbolic) head += ' at ' + subject((await info(h.oid)).message) }
  // every reachable commit as "message <- parent messages | files"
  const seen = new Set<string>()
  const commits: string[] = []
  const stack = [...tips]
  while (stack.length) {
    const oid = stack.pop()!
    if (seen.has(oid)) continue
    seen.add(oid)
    const c = await info(oid)
    const parents: string[] = []
    for (const p of c.parents) { parents.push(subject((await info(p)).message)); stack.push(p) }
    const files = Object.entries(c.files).sort().map(([f, t]) => `${f}=${JSON.stringify(norm(t))}`).join(' ')
    commits.push(`${norm(c.message.trim())} <- [${parents.join(', ')}] | ${files}`)
  }
  commits.sort()
  const state: RepoState = { head, refs: sortKeys(refs), commits }
  if (!bare) {
    state.work = sortKeys(await b.work())
    state.conflicts = (await b.conflicts()).sort()
    const index = await b.index()
    // a conflicted file has no single staged version; compare the rest only
    for (const f of state.conflicts) delete index[f]
    state.index = sortKeys(index)
  }
  return state
}

/* ------------------------------------------------------------------ */
/* BossGit side                                                        */
/* ------------------------------------------------------------------ */

export class BossSide {
  sh = new Shell(createFsFromVolume(new Volume()) as any)
  async start() { await this.sh.boot(); await this.sh.run('bossgit identity') }
  async run(line: string) { return this.sh.run(line) }
  remoteDir(url: string) { return (this.sh as any).remotePath(url) as string }

  async state(repo: string): Promise<RepoState> {
    const sh = this.sh, fs = sh.fs
    const bare = repo.startsWith('remote:')
    const dir = bare ? this.remoteDir(repo.slice(7)) : `${HOME}/${repo}`
    const where = bare ? { fs, gitdir: dir } : { fs, dir }
    const gitdir = bare ? dir : dir + '/.git'
    const backend: Backend = {
      refs: async () => {
        const out: [string, string][] = []
        for (const b of await git.listBranches(where)) out.push([`refs/heads/${b}`, await git.resolveRef({ ...where, ref: `refs/heads/${b}` })])
        for (const t of await git.listTags(where)) {
          let oid = await git.resolveRef({ ...where, ref: `refs/tags/${t}` })
          const o = await git.readObject({ ...where, oid })
          if (o.type === 'tag') oid = (await git.readTag({ ...where, oid })).tag.object
          out.push([`refs/tags/${t}`, oid])
        }
        if (!bare) for (const r of await git.listRemotes(where)) for (const b of await git.listBranches({ ...where, remote: r.remote })) {
          if (b !== 'HEAD') out.push([`refs/remotes/${r.remote}/${b}`, await git.resolveRef({ ...where, ref: `refs/remotes/${r.remote}/${b}` })])
        }
        return out
      },
      head: async () => {
        const text = (await fs.promises.readFile(gitdir + '/HEAD', 'utf8') as string).trim()
        const oid = await git.resolveRef({ ...where, ref: 'HEAD' }).catch(() => undefined)
        return text.startsWith('ref: ') ? { symbolic: text.slice(5), oid } : { oid: text }
      },
      commit: async (oid) => {
        const { commit } = await git.readCommit({ ...where, oid })
        const files: Record<string, string> = {}
        for (const f of await git.listFiles({ ...where, ref: oid })) {
          const { blob } = await git.readBlob({ ...where, oid, filepath: f })
          files[f] = new TextDecoder().decode(blob)
        }
        return { parents: commit.parent, message: commit.message, files }
      },
      annotatedMessage: async (ref) => {
        const oid = await git.resolveRef({ ...where, ref, depth: 2 })
        const o = await git.readObject({ ...where, oid })
        return o.type === 'tag' ? (await git.readTag({ ...where, oid })).tag.message : undefined
      },
      work: async () => Object.fromEntries(await sh.workFiles(dir)),
      index: async () => Object.fromEntries(await sh.indexFiles(dir)),
      conflicts: async () => (await sh.snapshot()).conflicts,
    }
    // a linked worktree's .git is a file, so ask only whether it exists
    if (!(await sh.exists(gitdir))) return NO_REPO
    const prev = sh.cwd
    if (!bare) sh.cwd = dir
    try { return await readState(backend, bare) } finally { sh.cwd = prev }
  }
}

/* ------------------------------------------------------------------ */
/* real git side                                                       */
/* ------------------------------------------------------------------ */

// Shell functions loaded before every line. `git` gets a fresh, steadily
// rising fake clock so commit order is stable; `bossgit` mimics the lesson
// helpers (a pretend GitHub is a folder of bare repositories).
const run = promisify(execFile)

const PRELUDE = String.raw`
export LANG=C LC_ALL=C GIT_CONFIG_NOSYSTEM=1 GIT_EDITOR=true GIT_MERGE_AUTOEDIT=no GIT_PAGER=cat PAGER=cat TERM=dumb
T0=$(cat "$ROOT/.clock")
git() { T0=$((T0+60)); echo $T0 > "$ROOT/.clock"; GIT_AUTHOR_DATE="@$T0 +0000" GIT_COMMITTER_DATE="@$T0 +0000" stdbuf -oL -eL git "$@"; }
bossgit() {
  case "$1" in
    identity) ;;
    github) command git init -q --bare -b main "$ROOT/remotes/\${2#https://github.com/}" ;;
    teammate)
      local url=$2 file=$3 branch=main; shift 3
      case "$1" in --branch=*) branch=\${1#--branch=}; shift ;; esac
      local tmp=$(mktemp -d)
      command git clone -q "$url" "$tmp/t" 2>/dev/null
      ( cd "$tmp/t" && { [ "$branch" = main ] || command git switch -q "$branch"; } && echo "$*" >> "$file" && command git add "$file" &&
        T=$(( $(cat "$ROOT/.clock") + 30 )) && GIT_AUTHOR_NAME=Sam GIT_AUTHOR_EMAIL=sam@team.dev GIT_COMMITTER_NAME=Sam GIT_COMMITTER_EMAIL=sam@team.dev \
        GIT_AUTHOR_DATE="@$T +0000" GIT_COMMITTER_DATE="@$T +0000" command git commit -q -m "Update $file" && command git push -q origin "HEAD:$branch" )
      rm -rf "$tmp" ;;
  esac
}
`.replace(/\\\$/g, '$')

export class RealSide {
  root = mkdtempSync(join(tmpdir(), 'bossgit-real-'))
  home = join(this.root, 'home/learner')
  cwd = this.home

  start() {
    mkdirSync(this.home, { recursive: true })
    mkdirSync(join(this.root, 'remotes'), { recursive: true })
    writeFileSync(join(this.root, '.clock'), '1700000000')
    writeFileSync(join(this.home, '.gitconfig'), [
      '[user]', '\tname = Learner', '\temail = learner@bossgit.dev',
      '[init]', '\tdefaultBranch = main',
      '[advice]', '\tdefaultBranchName = false',
      '[pull]', '\trebase = false',
      // decorations as a terminal shows them (git turns them off when output is piped)
      '[log]', '\tdecorate = short',
      // the pretend GitHub: https://github.com/<x> is a bare repo in the temp folder
      `[url "${join(this.root, 'remotes')}/"]`, '\tinsteadOf = https://github.com/',
    ].join('\n') + '\n')
  }

  async run(line: string): Promise<string> {
    // exec 2>&1 keeps git's stderr lines in order with its stdout lines
    const script = `${PRELUDE}\nexec 2>&1\ncd ${JSON.stringify(this.cwd)}\n${line}\necho; echo "@@CWD@@$PWD"\n`
    // async, so several scenarios can run real git at the same time
    const out = await new Promise<string>(done => execFile('bash', ['-c', script], { env: { PATH: process.env.PATH, HOME: this.home, ROOT: this.root }, encoding: 'utf8', maxBuffer: 1 << 24 }, (_e, stdout) => done(stdout ?? '')))
    const m = out.match(/\n@@CWD@@(.*)\n?$/)
    if (m) this.cwd = m[1]
    return out.replace(/\n?\n@@CWD@@.*\n?$/, '')
  }

  private async g(dir: string, args: string[], bare = false) {
    const { stdout } = await run('git', bare ? ['--git-dir', dir, ...args] : ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 24, env: { PATH: process.env.PATH, HOME: this.home, GIT_CONFIG_NOSYSTEM: '1' } })
    return stdout
  }

  async state(repo: string): Promise<RepoState> {
    const bare = repo.startsWith('remote:')
    const dir = bare ? join(this.root, 'remotes', repo.slice(7).replace('https://github.com/', '')) : join(this.home, repo)
    if (!existsSync(bare ? dir : join(dir, '.git'))) return NO_REPO
    const g = (...a: string[]) => this.g(dir, a, bare)
    const blobs = new Map<string, string>()
    const blob = async (oid: string) => { if (!blobs.has(oid)) blobs.set(oid, await g('cat-file', 'blob', oid)); return blobs.get(oid)! }
    const backend: Backend = {
      refs: async () => (await g('for-each-ref', '--format=%(refname) %(objectname) %(*objectname)')).split('\n').filter(Boolean)
        .map(l => l.split(' ')).filter(([r]) => !r.endsWith('/HEAD') && r !== 'refs/stash' && !r.startsWith('refs/bisect'))
        .map(([r, o, peeled]) => [r, peeled || o] as [string, string]),
      head: async () => {
        let symbolic: string | undefined
        try { symbolic = (await g('symbolic-ref', '-q', 'HEAD')).trim() } catch {}
        let oid: string | undefined
        try { oid = (await g('rev-parse', '-q', '--verify', 'HEAD')).trim() } catch {}
        return { symbolic, oid }
      },
      commit: async (oid) => {
        const raw = await g('cat-file', 'commit', oid)
        const [hdr, ...rest] = raw.split('\n\n')
        const parents = hdr.split('\n').filter(l => l.startsWith('parent ')).map(l => l.slice(7))
        const files: Record<string, string> = {}
        for (const l of (await g('ls-tree', '-r', oid)).split('\n').filter(Boolean)) {
          const [meta, path] = l.split('\t')
          files[path] = await blob(meta.split(' ')[2])
        }
        return { parents, message: rest.join('\n\n').split(this.root + '/remotes/').join('https://github.com/'), files }
      },
      annotatedMessage: async (ref) => {
        if ((await g('cat-file', '-t', ref)).trim() !== 'tag') return undefined
        return (await g('cat-file', 'tag', ref)).split('\n\n').slice(1).join('\n\n')
      },
      work: async () => {
        const out: Record<string, string> = {}
        const walk = (d: string, pre: string) => {
          for (const n of readdirSync(d).sort()) {
            if (n === '.git') continue
            const full = join(d, n)
            if (statSync(full).isDirectory()) walk(full, pre + n + '/')
            else out[pre + n] = readFileSync(full, 'utf8')
          }
        }
        walk(dir, '')
        return out
      },
      index: async () => {
        const out: Record<string, string> = {}
        for (const l of (await g('ls-files', '-s')).split('\n').filter(Boolean)) {
          const [meta, path] = l.split('\t')
          const [, oid, stage] = meta.split(' ')
          if (stage === '0') out[path] = await blob(oid)
        }
        return out
      },
      conflicts: async () => [...new Set((await g('ls-files', '-u')).split('\n').filter(Boolean).map(l => l.split('\t')[1]))],
    }
    return readState(backend, bare)
  }

  cleanup() { rmSync(this.root, { recursive: true, force: true }) }
}

/* ------------------------------------------------------------------ */
/* running a scenario                                                  */
/* ------------------------------------------------------------------ */

// Script line prefixes:
//   "= cmd"   run cmd and compare its whole output (normalised)
//   "^ cmd"   run cmd and compare only the first line of output
//   "~ cmd"   run cmd and compare the set of lines that start with
//             fatal:/error:/CONFLICT/hint-less key wording (see keyLines)
//   "@state"  compare the repository state at this point
//   anything else: run on both sides, output not compared
export type Scenario = {
  name: string
  script: string[]
  /** repos to compare at the end (folders under ~, or remote:<url>) */
  repos?: string[]
  /** extra commands whose output is compared at the end, e.g. git stash list */
  finally?: string[]
}

export type Mismatch = { at: string; boss: unknown; real: unknown }

/** the wording learners read: errors, conflicts and git's main status lines */
export function keyLines(out: string): string[] {
  return norm(out).split('\n').map(l => l.trim()).filter(l =>
    /^(fatal|error|CONFLICT|Auto-merging|Already|Fast-forward|Updating|Successfully|Switched|HEAD is now|Deleted|On branch|nothing|Your branch|Saved|Dropped|No local changes|Merge made|Automatic merge|Current branch|You are|All conflicts|Unstaged|Note: switching|Previous HEAD|Reinitialized|Initialized|Would remove|Removing|branch '|rm '|\* \[new|To |Bisecting|.* is the first '?bad'? commit)/.test(l))
}

// BossGit prints what current Git prints. Its wording was checked against this
// version of git (the one GitHub's ubuntu-latest runners have). An older local
// git words some messages differently, so with an older git only the
// repository state is compared, not the words.
export const WORDING_GIT = [2, 56]
export const realGitVersion = (() => {
  try { return (execFileSync('git', ['--version'], { encoding: 'utf8' }).match(/(\d+)\.(\d+)/) ?? []).slice(1).map(Number) } catch { return [0, 0] }
})()
export const compareWording = realGitVersion[0] > WORDING_GIT[0] || (realGitVersion[0] === WORDING_GIT[0] && realGitVersion[1] >= WORDING_GIT[1])

export async function play(sc: Scenario, opts: { wording?: boolean } = {}) {
  const wording = opts.wording ?? compareWording
  const boss = new BossSide(), real = new RealSide()
  await boss.start(); real.start()
  const mismatches: Mismatch[] = []
  const repos = sc.repos ?? ['project']
  const compareState = async (at: string) => {
    for (const r of repos) {
      let b: unknown, g: unknown
      try { b = await boss.state(r) } catch (e: any) { b = 'error: ' + e.message }
      try { g = await real.state(r) } catch (e: any) { g = 'error: ' + e.message }
      if (JSON.stringify(b) !== JSON.stringify(g)) mismatches.push({ at: `${at} [${r}]`, boss: b, real: g })
    }
  }
  try {
    for (const raw of sc.script) {
      if (raw === '@state') { await compareState('@state'); continue }
      const mode = /^[=^~] /.test(raw) ? raw[0] : ''
      const line = mode ? raw.slice(2) : raw
      const bo = await boss.run(line)
      const ro = await real.run(line)
      const shown = (s: string) => mode === '=' ? norm(s, real.root) : mode === '^' ? norm(s, real.root).split('\n')[0] : keyLines(norm(s, real.root)).join('\n')
      if (mode && wording && shown(bo) !== shown(ro)) mismatches.push({ at: line, boss: shown(bo), real: shown(ro) })
    }
    await compareState('end')
    for (const cmd of sc.finally ?? []) {
      const bo = norm(await boss.run(cmd), real.root), ro = norm(await real.run(cmd), real.root)
      if (wording && bo !== ro) mismatches.push({ at: cmd, boss: bo, real: ro })
    }
  } finally { real.cleanup() }
  return mismatches
}

/** mismatches as readable text: only the parts of a state that differ */
export function report(ms: Mismatch[]): string {
  const show = (v: unknown) => typeof v === 'string' ? v : JSON.stringify(v, null, 1)
  return ms.map(m => {
    if (m.boss && m.real && typeof m.boss === 'object' && typeof m.real === 'object') {
      const b = m.boss as Record<string, unknown>, r = m.real as Record<string, unknown>
      const keys = [...new Set([...Object.keys(b), ...Object.keys(r)])].filter(k => JSON.stringify(b[k]) !== JSON.stringify(r[k]))
      return `--- state at ${m.at}\n` + keys.map(k => `  ${k}\n    boss: ${show(b[k])}\n    real: ${show(r[k])}`).join('\n')
    }
    return `--- ${m.at}\n  boss:\n${show(m.boss).replace(/^/gm, '    | ')}\n  real:\n${show(m.real).replace(/^/gm, '    | ')}`
  }).join('\n')
}
