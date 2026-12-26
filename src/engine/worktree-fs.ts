// Linked worktrees (`git worktree add`) on BossGit's one in-browser disk.
//
// Real Git keeps a linked worktree like this:
//   ~/hotfix/.git                      a FILE: "gitdir: ~/project/.git/worktrees/hotfix"
//   ~/project/.git/worktrees/hotfix/   that worktree's own HEAD, index, logs/HEAD ...
//   ~/project/.git/                    everything else (objects, refs, config) is shared
//
// isomorphic-git follows the `.git` file to the per-worktree folder, but it
// does not know about "commondir", so it would look for objects and refs in
// the wrong place. This wrapper sits between the shell (and isomorphic-git)
// and the disk and sends every path to where Git would keep it:
//   1. <folder>/.git/<x>, when <folder>/.git is a file, goes to <gitdir>/<x>
//   2. <repo>/.git/worktrees/<name>/<x> goes to <repo>/.git/<x>, unless <x>
//      is one of the files each worktree keeps for itself
import type { AnyFs } from './shell'

/** files and folders every worktree keeps for itself (the rest is shared) */
const OWN = new Set([
  'HEAD', 'index', 'ORIG_HEAD', 'MERGE_HEAD', 'MERGE_MSG', 'MERGE_MODE', 'MERGE_RR', 'AUTO_MERGE',
  'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'FETCH_HEAD', 'COMMIT_EDITMSG', 'BISECT_LOG', 'BISECT_START',
  'BISECT_EXPECTED_REV', 'BISECT_TERMS', 'BISECT_NAMES', 'BISECT_ANCESTORS_OK', 'bossgit.json',
  'commondir', 'gitdir', 'locked', 'config.worktree', 'rebase-merge', 'rebase-apply', 'sequencer',
])

const WRAPPED = Symbol('bossgit-worktree-fs')

export function wrapFs(fs: AnyFs): AnyFs {
  if ((fs as any)[WRAPPED]) return fs
  const raw = fs.promises
  // folder -> the gitdir its .git file names (null: .git is a folder or missing)
  const links = new Map<string, string | null>()

  const linkOf = async (folder: string): Promise<string | null> => {
    if (links.has(folder)) return links.get(folder)!
    let target: string | null = null
    try {
      const st = await raw.stat(folder + '/.git')
      if (st.isFile()) {
        const text = String(await raw.readFile(folder + '/.git', 'utf8'))
        const m = text.match(/^gitdir: (.+)$/m)
        if (m) target = m[1].trim()
      }
    } catch {}
    links.set(folder, target)
    return target
  }

  const map = async (p: unknown): Promise<any> => {
    if (typeof p !== 'string') return p
    let path = p
    const at = path.indexOf('/.git/')
    if (at >= 0) {
      const target = await linkOf(path.slice(0, at))
      if (target) path = target + path.slice(at + 5)
    }
    const m = path.match(/^(.*\/\.git)\/worktrees\/[^/]+\/(.+)$/)
    if (m) {
      const rest = m[2], first = rest.split('/')[0]
      const own = OWN.has(first) || rest === 'logs/HEAD' || rest === 'info/sparse-checkout'
      if (!own) return m[1] + '/' + rest
    }
    return path
  }

  // a write, delete or new folder named .git can change what a folder links to
  const forget = (p: unknown) => {
    if (typeof p !== 'string') return
    if (p.endsWith('/.git')) links.clear()
  }

  // "Racy git": isomorphic-git decides a file is unchanged when its size and
  // its modified time, to the second, match the index. Setup lines and
  // pasted scripts write many files in the same second, so a change of the
  // same size (port=3000 to port=8080) could be missed. Every write of a
  // working file gets its own second here, so a change is always seen.
  const stamps = new Map<string, number>()
  let clock = 0
  const working = (p: string) => !p.includes('/.git/') && !p.endsWith('/.git')
  const stamp = (p: string) => { clock = Math.max(Date.now(), clock + 1000); stamps.set(p, clock) }
  const stamped = (p: string, st: any) => {
    const t = stamps.get(p)
    if (t === undefined || !st) return st
    const o = Object.create(st)
    for (const k of ['mtimeMs', 'ctimeMs']) o[k] = t
    for (const k of ['mtime', 'ctime']) o[k] = new Date(t)
    return o
  }

  const promises: Record<string, any> = {
    readFile: async (p: string, ...a: any[]) => (raw.readFile as any)(await map(p), ...a),
    writeFile: async (p: string, ...a: any[]) => {
      forget(p)
      const mp = await map(p)
      const r = await (raw.writeFile as any)(mp, ...a)
      if (typeof mp === 'string' && working(mp)) stamp(mp)
      return r
    },
    mkdir: async (p: string, ...a: any[]) => { forget(p); return (raw.mkdir as any)(await map(p), ...a) },
    rmdir: async (p: string, ...a: any[]) => { forget(p); return (raw.rmdir as any)(await map(p), ...a) },
    unlink: async (p: string, ...a: any[]) => { forget(p); const mp = await map(p); stamps.delete(mp); return (raw.unlink as any)(mp, ...a) },
    stat: async (p: string, ...a: any[]) => { const mp = await map(p); return stamped(mp, await (raw.stat as any)(mp, ...a)) },
    lstat: async (p: string, ...a: any[]) => { const mp = await map(p); return stamped(mp, await (raw.lstat as any)(mp, ...a)) },
    readdir: async (p: string, ...a: any[]) => (raw.readdir as any)(await map(p), ...a),
    readlink: async (p: string, ...a: any[]) => (raw as any).readlink(await map(p), ...a),
    symlink: async (target: string, p: string, ...a: any[]) => { forget(p); return (raw as any).symlink(target, await map(p), ...a) },
    chmod: async (p: string, ...a: any[]) => (raw as any).chmod ? (raw as any).chmod(await map(p), ...a) : undefined,
  }
  const out = { promises } as AnyFs
  Object.defineProperty(out, WRAPPED, { value: true })
  return out
}
