// BossGit's shell: a tiny Unix-like command line plus a Git command layer.
// Real Git objects come from isomorphic-git. Commands it does not have
// (rebase, cherry-pick, revert, stash, reflog, remotes on the same disk)
// are built here on top of its building blocks.
import git from 'isomorphic-git'
import { merge3, unifiedHunks, diffLines, splitLines, type DiffLine } from './diff'
import { wrapFs } from './worktree-fs'
import { normalizeConflicts, hasConflictMarkers } from './rerere'

/* ------------------------------------------------------------------ */
/* basics                                                              */
/* ------------------------------------------------------------------ */

export const C = {
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  blue: (s: string) => `\x1b[34m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
}
export const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '')

class UserError extends Error {
  /** the exit status a real program would end with */
  status: number
  constructor(msg: string, status?: number) {
    super(msg)
    this.status = status ?? (/^fatal:/m.test(stripAnsi(msg)) && !/^error:/.test(stripAnsi(msg)) ? 128 : /^usage:/.test(msg) ? 129 : 1)
  }
}
const fail = (msg: string, status?: number): never => { throw new UserError(msg, status) }
/** `exit N` in a script: stops the script with that status */
class ExitSignal { constructor(readonly code: number) {} }

export const HOME = '/home/learner'
const GLOBAL = '/.bossgit/global.json'
const REMOTES = '/.bossgit/remotes'

type Pfs = {
  readFile(p: string, enc?: any): Promise<any>
  writeFile(p: string, d: any, enc?: any): Promise<void>
  mkdir(p: string): Promise<void>
  readdir(p: string): Promise<string[]>
  stat(p: string): Promise<{ isDirectory(): boolean; isFile(): boolean }>
  unlink(p: string): Promise<void>
  rmdir(p: string): Promise<void>
  lstat(p: string): Promise<any>
}
export type AnyFs = { promises: Pfs } & Record<string, any>

export function normalize(p: string): string {
  const parts: string[] = []
  for (const part of p.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return '/' + parts.join('/')
}
const dirname = (p: string) => normalize(p + '/..')
const basename = (p: string) => p.split('/').filter(Boolean).pop() ?? ''
const short = (oid: string) => oid.slice(0, 7)
/** a timezone as git writes it: +0530 */
const tz = (offset: number) => `${offset <= 0 ? '+' : '-'}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}${String(Math.abs(offset) % 60).padStart(2, '0')}`
/** a date the way git prints it: "Fri Dec 25 06:15:01 2026 +0000" */
export function gitDate(who: { timestamp: number; timezoneOffset: number }) {
  const d = new Date((who.timestamp - who.timezoneOffset * 60) * 1000)
  const off = Math.abs(who.timezoneOffset)
  const pad = (n: number) => String(n).padStart(2, '0')
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]
  return `${day} ${mon} ${d.getUTCDate()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} ${d.getUTCFullYear()} ${who.timezoneOffset <= 0 ? '+' : '-'}${pad(Math.floor(off / 60))}${pad(off % 60)}`
}
const subjectOf = (message: string) => message.split('\n')[0]
/** "1 commit", "2 commits" */
const plural = (n: number, word: string, many = word + 's') => `${n} ${n === 1 ? word : many}`
/** git prints advice as lines that start with "hint: " */
const hint = (text: string) => C.yellow(text.split('\n').map(l => 'hint: ' + l).join('\n'))

type Tokens = string[]
/** one command of a line, and what joins it to the one before: '', '&&', '||' or ';' */
type Step = { tokens: Tokens; sep: '' | '&&' | '||' | ';' }
/** stands for an unquoted $? until the command runs (the exit status of the one before) */
const LAST_STATUS = '\u0001?'
function tokenize(line: string): Step[] {
  // split into commands on &&, || and ; while keeping quoted text intact
  const cmds: Step[] = [{ tokens: [], sep: '' }]
  let cur = '', quote = '', has = false, quotedStart = false
  // like a real shell, an unquoted ~ at the start of a word means the home folder
  const push = () => {
    if (has) cmds[cmds.length - 1].tokens.push(!quotedStart && (cur === '~' || cur.startsWith('~/')) ? HOME + cur.slice(1) : cur)
    cur = ''; has = false; quotedStart = false
  }
  const next = (sep: Step['sep']) => { push(); cmds.push({ tokens: [], sep }) }
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quote) {
      if (ch === quote) quote = ''
      // like bash: in "double quotes" a backslash only escapes " \ $ and `
      else if (ch === '\\' && quote === '"' && i + 1 < line.length && '"\\$`'.includes(line[i + 1])) cur += line[++i]
      else cur += ch
      continue
    }
    if (ch === '"' || ch === "'") { if (!has) quotedStart = true; quote = ch; has = true; continue }
    if (ch === ' ' || ch === '\t') { push(); continue }
    if (ch === '#' && !has) break
    if (ch === '&' && line[i + 1] === '&') { next('&&'); i++; continue }
    if (ch === '|' && line[i + 1] === '|') { next('||'); i++; continue }
    if (ch === '|') fail('bossgit: pipes (|) are not supported in this terminal. Run the commands one by one.')
    if (ch === ';') { next(';'); continue }
    // 2>/dev/null and 2>&1: BossGit prints everything in one stream, so these change nothing
    if (ch === '>' && cur === '2' && has) {
      cur = ''; has = false
      if (line[i + 1] === '&') { i += 2; continue }
      while (line[i + 1] === ' ') i++
      while (i + 1 < line.length && line[i + 1] !== ' ' && line[i + 1] !== ';' && line[i + 1] !== '&' && line[i + 1] !== '|') i++
      continue
    }
    if (ch === '>') { push(); if (line[i + 1] === '>') { cmds[cmds.length - 1].tokens.push('>>'); i++ } else cmds[cmds.length - 1].tokens.push('>'); continue }
    if (ch === '$' && line[i + 1] === '?') { cur += LAST_STATUS; has = true; i++; continue }
    cur += ch; has = true
  }
  if (quote) fail('bossgit: missing closing quote')
  push()
  return cmds.filter(c => c.tokens.length)
}

// simple flag reader: returns positional args and a set of flags with values
function parseArgs(args: string[], withValue: string[] = []) {
  const flags = new Map<string, string | true>()
  const pos: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--') { pos.push(...args.slice(i + 1)); break }
    if (a.startsWith('--') && a.includes('=')) { const [k, v] = a.split(/=(.*)/); flags.set(k, v); continue }
    if (withValue.includes(a)) { flags.set(a, args[++i] ?? fail(`error: option '${a}' requires a value`)); continue }
    if (/^-[a-zA-Z]{2,}$/.test(a) && !withValue.includes(a)) {
      // -am "msg" style bundles
      const letters = a.slice(1).split('')
      letters.forEach((l, idx) => {
        const f = '-' + l
        if (withValue.includes(f) && idx === letters.length - 1) flags.set(f, args[++i] ?? fail(`error: switch '${l}' requires a value`))
        else flags.set(f, true)
      })
      continue
    }
    if (a.startsWith('-') && a.length > 1 && !/^-\d+$/.test(a)) { flags.set(a, true); continue }
    pos.push(a)
  }
  return { pos, flags, has: (...k: string[]) => k.some(x => flags.has(x)), get: (...k: string[]) => { for (const x of k) if (flags.has(x)) return flags.get(x) as string; return undefined } }
}

type ConflictKind = 'UU' | 'AA' | 'UD' | 'DU'
type StashEntry = {
  msg: string
  base: string
  /** working folder version of every changed file (null = deleted) */
  files: Record<string, string | null>
  /** new files that were staged; they go back into the staging area on pop */
  added?: string[]
  /** a real commit object for the stash, so its id can be shown like git does */
  oid?: string
}
type BossState = {
  reflog: { oid: string; msg: string }[]
  stash: StashEntry[]
  op?: {
    kind: 'merge' | 'cherry-pick' | 'revert' | 'rebase'
    msg: string
    theirs?: string
    branch?: string
    orig?: string
    todo?: string[]
    /** the commit being picked, reverted or replayed */
    current?: string
    /** rebase: where the commits are replayed, and which ones are done */
    onto?: string
    done?: string[]
    /** files the operation wrote, so --abort and --skip know what to put back */
    touched?: string[]
  }
  conflicts: string[]
  /** how each conflicted file conflicts (both modified, deleted by them, ...) */
  kinds?: Record<string, ConflictKind>
  /** our and their version of each conflicted file (git keeps these as index stages 2 and 3) */
  stages?: Record<string, [string | null, string | null]>
  bisect?: { orig: string; good: string[]; bad?: string; skip?: string[] }
  /** rerere: conflicts whose preimage is recorded and that wait for a resolution (path -> conflict id) */
  rr?: Record<string, string>
  /** rerere: conflicts resolved with a recorded resolution in this operation (for rerere forget) */
  rrDone?: Record<string, string>
}

type MergeResult = { files: Map<string, string>; conflicts: string[]; kinds: Record<string, ConflictKind>; stages?: Record<string, [string | null, string | null]>; log: string[] }

export type Snapshot = {
  repo: boolean
  commits: { oid: string; parents: string[]; message: string; time: number; author: string }[]
  branches: Record<string, string>
  remotes: Record<string, string>
  tags: Record<string, string>
  head: { branch?: string; oid?: string }
  op?: string
  staged: string[]
  modified: string[]
  untracked: string[]
  conflicts: string[]
  stash: number
}

/* ------------------------------------------------------------------ */
/* the shell                                                           */
/* ------------------------------------------------------------------ */

export class Shell {
  fs: AnyFs
  pfs: Pfs
  cwd = HOME
  private listeners = new Set<() => void>()
  history: string[] = []

  constructor(fs: AnyFs) {
    this.fs = wrapFs(fs)
    this.pfs = this.fs.promises
  }

  /** swap in a fresh disk (used when a lab or mission resets) */
  useFs(fs: AnyFs) {
    this.fs = wrapFs(fs)
    this.pfs = this.fs.promises
    this.cwd = HOME
    this.history = []
  }

  onChange(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private emit() { this.listeners.forEach(f => f()) }

  async boot(cwd = HOME) {
    await this.mkdirp(cwd)
    this.cwd = cwd
  }

  /** the exit status of the last command, like $? in a real shell (0 means it worked) */
  status = 0
  /** a builtin like grep or test sets this to say how it ended */
  private cmdStatus = 0

  /** Run one line. Returns terminal output (with colours). Never throws. */
  async run(line: string): Promise<string> {
    const trimmed = line.trim()
    if (!trimmed) return ''
    this.history.push(trimmed)
    let out = ''
    try { out = await this.runLine(trimmed, 0) }
    catch (e: any) {
      if (e instanceof ExitSignal) this.status = e.code
      else { out += e instanceof UserError ? e.message + '\n' : C.red(`error: ${e?.message ?? e}`) + '\n'; this.status = e instanceof UserError ? e.status : 1 }
    }
    this.emit()
    return out
  }

  /** one line of commands joined by &&, || and ;, run like a shell does */
  private async runLine(line: string, depth: number): Promise<string> {
    let out = ''
    for (const { tokens, sep } of tokenize(line)) {
      if (sep === '&&' && this.status !== 0) continue
      if (sep === '||' && this.status === 0) continue
      const r = await this.runCommand(tokens, depth)
      out += r.out
    }
    return out
  }

  /** run one command and set this.status; errors become output, like stderr in a terminal */
  private async runCommand(input: string[], depth: number): Promise<{ out: string; status: number }> {
    let tokens = input.map(t => t.split(LAST_STATUS).join(String(this.status)))
    let negate = false
    if (tokens[0] === '!') { negate = true; tokens = tokens.slice(1) }
    let out = '', status = 0
    try {
      if (!tokens.length) fail('bossgit: syntax error: a command is missing')
      let redirect: { path: string; append: boolean } | null = null
      const ri = tokens.findIndex(t => t === '>' || t === '>>')
      if (ri >= 0) {
        const target = tokens[ri + 1] ?? fail('bossgit: syntax error: expected a file name after >')
        redirect = { path: this.abs(target), append: tokens[ri] === '>>' }
        tokens.splice(ri, 2)
      }
      this.cmdStatus = 0
      const result = await this.exec(tokens, depth)
      status = this.cmdStatus
      // like git, a merge or pick that stopped on a conflict ends with status 1
      if (tokens[0] === 'git' && /^(CONFLICT|error: could not (apply|revert))/m.test(stripAnsi(result))) status = 1
      if (redirect && redirect.path !== '/dev/null') {
        const prev = redirect.append ? await this.readText(redirect.path).catch(() => '') : ''
        await this.writeText(redirect.path, prev + stripAnsi(result))
      } else if (!redirect) out += result
    } catch (e: any) {
      if (e instanceof ExitSignal) throw e
      out += e instanceof UserError ? e.message + '\n' : C.red(`error: ${e?.message ?? e}`) + '\n'
      status = e instanceof UserError ? e.status : 1
    }
    if (negate) status = status === 0 ? 1 : 0
    this.status = status
    return { out, status }
  }

  /** run the lines of a shell script (sh file.sh, sh -c '...', ./file.sh) */
  private async runScript(text: string, depth: number): Promise<string> {
    if (depth > 8) fail('sh: scripts call each other too deeply', 2)
    let out = ''
    this.status = 0
    for (const raw of text.split('\n')) {
      const line = raw.trim()
      if (!line || line.startsWith('#') || /^set( |$)/.test(line)) continue
      if (/^(if|then|else|elif|fi|for|while|until|do|done|case|esac|function)\b/.test(line) || /^[A-Za-z_]+\(\)/.test(line))
        fail(out + `sh: BossGit runs simple scripts only: one command per line, joined with && || ; and !, plus exit N.\n(no if, for, while or functions)`, 2)
      try { out += await this.runLine(line, depth + 1) }
      catch (e) { if (e instanceof ExitSignal) { this.status = e.code; break } throw e }
    }
    this.cmdStatus = this.status
    return out
  }

  /** Run several setup lines silently (used by missions). */
  async script(lines: string[]) {
    for (const l of lines) {
      const out = await this.run(l)
      if (/^(fatal|error)/m.test(stripAnsi(out))) console.warn('[bossgit setup]', l, '\n', stripAnsi(out))
    }
  }

  /* -------------------------------- files -------------------------------- */

  abs(p: string) {
    if (p === '~') return HOME
    if (p.startsWith('~/')) return normalize(HOME + p.slice(1))
    return normalize(p.startsWith('/') ? p : this.cwd + '/' + p)
  }
  async exists(p: string) { try { await this.pfs.stat(p); return true } catch { return false } }
  async isDir(p: string) { try { return (await this.pfs.stat(p)).isDirectory() } catch { return false } }
  async readText(p: string): Promise<string> { return await this.pfs.readFile(p, 'utf8') }
  async writeText(p: string, text: string) { await this.mkdirp(dirname(p)); await this.pfs.writeFile(p, text, 'utf8') }
  async mkdirp(p: string) {
    const parts = normalize(p).split('/').filter(Boolean)
    let cur = ''
    for (const part of parts) {
      cur += '/' + part
      if (!(await this.exists(cur))) await this.pfs.mkdir(cur)
    }
  }
  async rmrf(p: string) {
    if (!(await this.exists(p))) return
    if (await this.isDir(p)) {
      for (const n of await this.pfs.readdir(p)) await this.rmrf(p + '/' + n)
      await this.pfs.rmdir(p)
    } else await this.pfs.unlink(p)
  }
  async copyTree(src: string, dst: string, onlyMissing = true) {
    if (await this.isDir(src)) {
      await this.mkdirp(dst)
      for (const n of await this.pfs.readdir(src)) await this.copyTree(src + '/' + n, dst + '/' + n, onlyMissing)
    } else if (!onlyMissing || !(await this.exists(dst))) {
      await this.pfs.writeFile(dst, await this.pfs.readFile(src))
    }
  }
  /** all files below dir (repo-relative), skipping .git */
  async walkFiles(dir: string, prefix = ''): Promise<string[]> {
    const out: string[] = []
    let names: string[] = []
    try { names = await this.pfs.readdir(dir) } catch { return out }
    for (const n of names.sort()) {
      if (n === '.git') continue
      const full = dir + '/' + n
      if (await this.isDir(full)) out.push(...(await this.walkFiles(full, prefix + n + '/')))
      else out.push(prefix + n)
    }
    return out
  }

  /* -------------------------------- dispatch ----------------------------- */

  private async exec(tokens: string[], depth = 0): Promise<string> {
    const [cmd, ...args] = tokens
    switch (cmd) {
      case 'pwd': return this.cwd + '\n'
      case 'cd': {
        const target = this.abs(args[0] ?? '~')
        if (!(await this.isDir(target))) fail(`cd: ${args[0]}: No such file or directory`)
        this.cwd = target
        return ''
      }
      case 'ls': return this.ls(args)
      case 'tree': return this.tree(args)
      case 'mkdir': {
        const p = parseArgs(args)
        if (!p.pos.length) fail('mkdir: missing operand')
        for (const d of p.pos) {
          const full = this.abs(d)
          if (await this.exists(full)) { if (!p.has('-p')) fail(`mkdir: cannot create directory '${d}': File exists`) }
          else if (!p.has('-p') && !(await this.isDir(dirname(full)))) fail(`mkdir: cannot create directory '${d}': No such file or directory`)
          else await this.mkdirp(full)
        }
        return ''
      }
      case 'touch': {
        if (!args.length) fail('touch: missing file operand')
        for (const f of args) { const full = this.abs(f); if (!(await this.exists(full))) await this.writeText(full, '') }
        return ''
      }
      case 'echo': {
        const p = args[0] === '-n' ? args.slice(1) : args
        return p.join(' ') + (args[0] === '-n' ? '' : '\n')
      }
      case 'printf': {
        // printf 'format' args...: %s and %d take the next argument; \n and \t are a new line and a tab
        if (!args.length) fail('printf: usage: printf format [arguments]', 2)
        const rest = args.slice(1)
        const fmt = args[0].replace(/\\(n|t|\\)/g, (_, c) => c === 'n' ? '\n' : c === 't' ? '\t' : '\\')
        return fmt.replace(/%[sd%]/g, m => m === '%%' ? '%' : (rest.shift() ?? ''))
      }
      case 'cat': {
        if (!args.length) fail('cat: missing file operand')
        let out = ''
        for (const f of args) {
          const full = this.abs(f)
          if (await this.isDir(full)) fail(`cat: ${f}: Is a directory`)
          out += await this.readText(full).catch(() => fail(`cat: ${f}: No such file or directory`))
        }
        return out
      }
      case 'rm': {
        const p = parseArgs(args)
        const rec = p.has('-r', '-rf', '-fr', '-R')
        for (const f of p.pos) {
          const full = this.abs(f)
          if (!(await this.exists(full))) { if (p.has('-f', '-rf', '-fr')) continue; fail(`rm: cannot remove '${f}': No such file or directory`) }
          if ((await this.isDir(full)) && !rec) fail(`rm: cannot remove '${f}': Is a directory (use rm -r)`)
          await this.rmrf(full)
        }
        return ''
      }
      case 'mv': case 'cp': {
        const [a, b] = args
        if (!a || !b) fail(`${cmd}: missing file operand`)
        const src = this.abs(a)
        let dst = this.abs(b)
        if (!(await this.exists(src))) fail(`${cmd}: cannot stat '${a}': No such file or directory`)
        if (await this.isDir(dst)) dst = dst + '/' + basename(src)
        await this.copyTree(src, dst, false)
        if (cmd === 'mv') await this.rmrf(src)
        return ''
      }
      case 'clear': return '\x1b[2J\x1b[H'
      case 'whoami': return 'learner\n'
      case 'date': return new Date().toString() + '\n'
      case 'history': return this.history.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join('\n') + '\n'
      case 'help': return HELP
      case 'nano': case 'vim': case 'vi': case 'code': case 'notepad':
        return C.yellow(`BossGit has no text editor inside the terminal.`) + `\nWrite to files with echo instead:\n  echo "hello" > ${args[0] ?? 'file.txt'}     (replace the file)\n  echo "more"  >> ${args[0] ?? 'file.txt'}    (add a line)\n`
      case 'git': return this.git(args)
      case 'bossgit': return this.bossgit(args)
      case 'sudo': return C.dim('Nice try. You are already the boss here.') + '\n'
      // a tiny shell for test scripts (git bisect run, hooks lessons): exit codes matter here
      case 'true': case ':': return ''
      case 'false': this.cmdStatus = 1; return ''
      case 'exit': {
        const code = args[0] === undefined ? this.status : Number(args[0])
        if (!Number.isInteger(code)) fail(`exit: Illegal number: ${args[0]}`, 2)
        throw new ExitSignal(((code % 256) + 256) % 256)
      }
      case 'test': case '[': {
        let a = args
        if (cmd === '[') { if (a[a.length - 1] !== ']') fail("[: missing ']'", 2); a = a.slice(0, -1) }
        this.cmdStatus = (await this.testExpr(a)) ? 0 : 1
        return ''
      }
      case 'grep': return this.grep(args)
      case 'chmod': {
        const files = args.filter(a => !/^[+-]|^\d+$/.test(a))
        if (!files.length || files.length === args.length) fail('chmod: missing operand')
        for (const f of files) if (!(await this.exists(this.abs(f)))) fail(`chmod: cannot access '${f}': No such file or directory`)
        return ''
      }
      case 'sh': case 'bash': {
        if (args[0] === '-c') return this.runScript(args[1] ?? fail(`${cmd}: -c: option requires an argument`, 2), depth)
        if (!args[0]) fail(`BossGit cannot open a shell inside the shell. Give ${cmd} a script to run: ${cmd} test.sh`, 2)
        const text = await this.readText(this.abs(args[0])).catch(() => fail(`${cmd}: 0: cannot open ${args[0]}: No such file`, 2))
        return this.runScript(text, depth)
      }
      default: {
        // ./test.sh or a path to a script: run it as a shell script
        if (cmd.includes('/')) {
          const full = this.abs(cmd)
          if (!(await this.exists(full))) fail(`bash: ${cmd}: No such file or directory`, 127)
          if (await this.isDir(full)) fail(`bash: ${cmd}: Is a directory`, 126)
          return this.runScript(await this.readText(full), depth)
        }
        return fail(`${cmd}: command not found. Type ${C.cyan('help')} to see what you can use.`, 127)
      }
    }
  }

  /** the expression of `test ...` or `[ ... ]` */
  private async testExpr(a: string[]): Promise<boolean> {
    if (a[0] === '!') return !(await this.testExpr(a.slice(1)))
    if (!a.length) return false
    if (a.length === 1) return a[0] !== ''
    if (a.length === 2) {
      const [op, v] = a
      const full = this.abs(v)
      switch (op) {
        case '-e': return this.exists(full)
        case '-f': return (await this.exists(full)) && !(await this.isDir(full))
        case '-d': return this.isDir(full)
        case '-s': return (await this.exists(full)) && !(await this.isDir(full)) && (await this.readText(full)).length > 0
        case '-r': case '-w': case '-x': return this.exists(full)
        case '-z': return v === ''
        case '-n': return v !== ''
      }
      return fail(`test: ${op}: unexpected operator`, 2)
    }
    if (a.length === 3) {
      const [x, op, y] = a
      const n = (v: string) => /^-?\d+$/.test(v) ? Number(v) : fail(`test: Illegal number: ${v}`, 2)
      switch (op) {
        case '=': case '==': return x === y
        case '!=': return x !== y
        case '-eq': return n(x) === n(y)
        case '-ne': return n(x) !== n(y)
        case '-lt': return n(x) < n(y)
        case '-le': return n(x) <= n(y)
        case '-gt': return n(x) > n(y)
        case '-ge': return n(x) >= n(y)
      }
    }
    return fail('test: BossGit understands -f -e -d -s -z -n, = != and -eq -ne -lt -le -gt -ge', 2)
  }

  /** grep [-q -i -v -c -n -l -F -E -x -w] [-e] pattern file...  (status: 0 found, 1 not found, 2 trouble) */
  private async grep(args: string[]) {
    const flags = new Set<string>()
    let pattern: string | undefined
    const files: string[] = []
    for (let i = 0; i < args.length; i++) {
      const a = args[i]
      if (a === '-e') { pattern = args[++i]; continue }
      if (a === '--') { files.push(...args.slice(i + 1)); break }
      if (/^-[a-zA-Z]+$/.test(a)) { for (const l of a.slice(1)) flags.add(l); continue }
      if (a === '--quiet' || a === '--silent') { flags.add('q'); continue }
      if (pattern === undefined) pattern = a
      else files.push(a)
    }
    if (pattern === undefined) fail('usage: grep [-qivcnlFExw] PATTERN FILE...', 2)
    if (!files.length) fail('grep: BossGit has no pipes or keyboard input, so name a file: grep "text" file.txt', 2)
    let source = pattern!
    if (flags.has('F')) source = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    else if (!flags.has('E')) {
      // basic regular expressions: + ? | ( ) { } are plain characters unless they have a backslash
      let t = ''
      for (let i = 0; i < source.length; i++) {
        const ch = source[i]
        if (ch === '\\' && i + 1 < source.length && '+?|(){}'.includes(source[i + 1])) { t += source[++i]; continue }
        if ('+?|(){}'.includes(ch)) { t += '\\' + ch; continue }
        if (ch === '\\' && i + 1 < source.length) { t += ch + source[++i]; continue }
        t += ch
      }
      source = t
    }
    if (flags.has('w')) source = `(?<![A-Za-z0-9_])(?:${source})(?![A-Za-z0-9_])`
    if (flags.has('x')) source = `^(?:${source})$`
    let re: RegExp
    try { re = new RegExp(source, flags.has('i') ? 'i' : '') } catch { return fail(`grep: Invalid regular expression`, 2) }
    let out = '', found = false, trouble = false
    for (const f of files) {
      const full = this.abs(f)
      if (await this.isDir(full)) { out += `grep: ${f}: Is a directory\n`; trouble = true; continue }
      const text = await this.readText(full).catch(() => null)
      if (text === null) { out += `grep: ${f}: No such file or directory\n`; trouble = true; continue }
      const lines = text.split('\n')
      if (lines[lines.length - 1] === '') lines.pop()
      const hits = lines.map((l, i) => ({ l, n: i + 1 })).filter(x => re.test(x.l) !== flags.has('v'))
      if (hits.length) found = true
      if (flags.has('q')) continue
      const pre = files.length > 1 ? f + ':' : ''
      if (flags.has('l')) { if (hits.length) out += f + '\n'; continue }
      if (flags.has('c')) { out += pre + hits.length + '\n'; continue }
      for (const h of hits) out += pre + (flags.has('n') ? h.n + ':' : '') + h.l + '\n'
    }
    this.cmdStatus = flags.has('q') && found ? 0 : trouble ? 2 : found ? 0 : 1
    if (flags.has('q') && found) return ''
    return out
  }

  private async ls(args: string[]) {
    const p = parseArgs(args)
    const all = p.has('-a', '-la', '-al')
    const target = this.abs(p.pos[0] ?? '.')
    if (!(await this.exists(target))) fail(`ls: cannot access '${p.pos[0]}': No such file or directory`)
    if (!(await this.isDir(target))) return basename(target) + '\n'
    const names = (await this.pfs.readdir(target)).filter(n => all || !n.startsWith('.')).sort()
    if (all) names.unshift('.', '..')
    const parts = await Promise.all(names.map(async n => (n === '.' || n === '..' || (await this.isDir(target + '/' + n))) ? C.blue(n + '/') : n))
    return parts.length ? parts.join('  ') + '\n' : ''
  }

  private async tree(args: string[]) {
    const root = this.abs(args.find(a => !a.startsWith('-')) ?? '.')
    const showAll = args.includes('-a')
    const lines: string[] = [C.blue(basename(root) || '/')]
    const walk = async (dir: string, pre: string, depth: number) => {
      if (depth > 6) return
      const names = (await this.pfs.readdir(dir)).filter(n => showAll || !n.startsWith('.')).sort()
      for (let i = 0; i < names.length; i++) {
        const last = i === names.length - 1
        const full = dir + '/' + names[i]
        const isD = await this.isDir(full)
        lines.push(pre + (last ? '└── ' : '├── ') + (isD ? C.blue(names[i]) : names[i]))
        if (isD) await walk(full, pre + (last ? '    ' : '│   '), depth + 1)
      }
    }
    await walk(root, '', 0)
    return lines.join('\n') + '\n'
  }

  /* -------------------------------- repo helpers ------------------------- */

  async findRepo(from = this.cwd): Promise<string | null> {
    let d = from
    while (true) {
      if (await this.isDir(d + '/.git')) return d
      // a linked worktree has a .git file that points to its real git folder
      const link = await this.linkTarget(d)
      if (link) return (await this.isDir(link)) ? d : null
      if (d === '/') return null
      d = dirname(d)
    }
  }
  /** where a .git file points ("gitdir: ..."), if the folder has one */
  private async linkTarget(d: string) {
    if (!(await this.exists(d + '/.git')) || (await this.isDir(d + '/.git'))) return null
    return (await this.readText(d + '/.git').catch(() => '')).match(/^gitdir: (.+)$/m)?.[1].trim() ?? null
  }
  /** the git folder of a working folder: dir/.git, or where a linked worktree's .git file points */
  async gitDir(dir: string): Promise<string> {
    if (await this.isDir(dir + '/.git')) return dir + '/.git'
    const m = (await this.readText(dir + '/.git').catch(() => '')).match(/^gitdir: (.+)$/m)
    return m ? m[1].trim() : dir + '/.git'
  }
  /** the shared git folder (objects, refs, config) behind any worktree */
  async commonDir(dir: string): Promise<string> {
    const g = await this.gitDir(dir)
    const m = g.match(/^(.*\/\.git)\/worktrees\/[^/]+$/)
    return m ? m[1] : g
  }
  private async repo(): Promise<string> {
    const found = await this.findRepo()
    if (found) return found
    // a worktree whose git folder was pruned away: git names the missing folder
    for (let d = this.cwd; ; d = dirname(d)) {
      const link = await this.linkTarget(d)
      if (link) fail(`fatal: not a git repository: ${link}`)
      if (d === '/' || (await this.isDir(d + '/.git'))) break
    }
    return (await this.findRepo()) ?? fail('fatal: not a git repository (or any of the parent directories): .git\n' + C.dim('Tip: run git init first, or cd into your project folder.'))
  }
  private rel(dir: string, p: string) {
    const full = this.abs(p)
    if (full === dir) return '.'
    if (!full.startsWith(dir + '/')) fail(`fatal: '${p}' is outside repository at '${dir}'`)
    return full.slice(dir.length + 1)
  }

  private async state(dir: string): Promise<BossState> {
    const read = async (path: string) => { try { return JSON.parse(await this.readText(path)) } catch { return {} } }
    const s: BossState = { reflog: [], stash: [], conflicts: [], ...(await read(dir + '/.git/bossgit.json')) }
    // like refs/stash, the stash is shared by every worktree of a repository
    const shared = await this.sharedStateFile(dir)
    if (shared) s.stash = (await read(shared)).stash ?? []
    return s
  }
  private async saveState(dir: string, s: BossState) {
    const shared = await this.sharedStateFile(dir)
    if (shared) {
      const main = await this.readText(shared).then(t => JSON.parse(t)).catch(() => ({ reflog: [], stash: [], conflicts: [] }))
      await this.writeText(shared, JSON.stringify({ ...main, stash: s.stash }))
      await this.writeText(dir + '/.git/bossgit.json', JSON.stringify({ ...s, stash: [] }))
    } else await this.writeText(dir + '/.git/bossgit.json', JSON.stringify(s))
  }
  /** in a linked worktree: the main worktree's state file, which holds the shared stash */
  private async sharedStateFile(dir: string) {
    if (await this.isDir(dir + '/.git') || !(await this.exists(dir + '/.git'))) return null
    return (await this.commonDir(dir)) + '/bossgit.json'
  }
  private async logHead(dir: string, msg: string) {
    const oid = await this.headOid(dir)
    if (!oid) return
    const s = await this.state(dir)
    s.reflog.unshift({ oid, msg })
    s.reflog = s.reflog.slice(0, 200)
    await this.saveState(dir, s)
  }

  private async globalConfig(): Promise<Record<string, string>> {
    try { return JSON.parse(await this.readText(GLOBAL)) } catch { return {} }
  }
  private async getConfig(dir: string | null, key: string): Promise<string | undefined> {
    if (dir) {
      // settings for one worktree only (git keeps sparse checkout there) win over the shared ones
      const own = await this.worktreeConfig(dir)
      const k = Object.keys(own).find(x => x.toLowerCase() === key.toLowerCase())
      if (k) return own[k]
      const v = await git.getConfig({ fs: this.fs, dir, path: key }).catch(() => undefined); if (v !== undefined && v !== null) return String(v)
    }
    return (await this.globalConfig())[key]
  }
  /** .git/config.worktree as key -> value (section.key, as written) */
  private async worktreeConfig(dir: string): Promise<Record<string, string>> {
    const text = await this.readText(dir + '/.git/config.worktree').catch(() => '')
    const out: Record<string, string> = {}
    let section = ''
    for (const raw of text.split('\n')) {
      const l = raw.trim()
      const sec = l.match(/^\[(\S+)(?: "(.*)")?\]$/)
      if (sec) { section = sec[2] ? `${sec[1]}.${sec[2]}` : sec[1]; continue }
      const kv = l.match(/^(\S+)\s*=\s*(.*)$/)
      if (kv) out[`${section}.${kv[1]}`] = kv[2]
    }
    return out
  }
  /** set keys in .git/config.worktree, like `git config --worktree` (and turn the file on, like git) */
  private async setWorktreeConfig(dir: string, values: Record<string, string>) {
    const all = { ...(await this.worktreeConfig(dir)), ...values }
    const sections = new Map<string, string[]>()
    for (const [k, v] of Object.entries(all)) {
      const i = k.lastIndexOf('.')
      const sec = k.slice(0, i)
      if (!sections.has(sec)) sections.set(sec, [])
      sections.get(sec)!.push(`\t${k.slice(i + 1)} = ${v}`)
    }
    await this.writeText(dir + '/.git/config.worktree', [...sections].map(([sec, lines]) => `[${sec}]\n${lines.join('\n')}\n`).join(''))
    await git.setConfig({ fs: this.fs, dir, path: 'extensions.worktreeConfig', value: 'true' })
  }
  private async author(dir: string) {
    const name = await this.getConfig(dir, 'user.name')
    const email = await this.getConfig(dir, 'user.email')
    if (!name || !email) fail(`Author identity unknown\n\n*** Please tell me who you are.\n\nRun\n\n  git config --global user.email "you@example.com"\n  git config --global user.name "Your Name"\n\nto set your account's default identity.`)
    const s = await this.globalConfig()
    // a steady clock: every commit is at least one second after the last one
    const now = Math.floor(Date.now() / 1000)
    const t = Math.max(now, (Number(s.__clock) || 0) + 1)
    s.__clock = String(t)
    await this.writeText(GLOBAL, JSON.stringify(s))
    return { name: name!, email: email!, timestamp: t, timezoneOffset: new Date().getTimezoneOffset() }
  }

  async headOid(dir: string): Promise<string | null> {
    try { return await git.resolveRef({ fs: this.fs, dir, ref: 'HEAD' }) } catch { return null }
  }
  /** git.commit that also moves a detached HEAD */
  private async doCommit(dir: string, o: { message: string; author: any; committer: any; parent?: string[] }) {
    const detached = await this.isDetached(dir)
    const oid = await git.commit({ fs: this.fs, dir, ...o, noUpdateBranch: detached })
    if (detached) await git.writeRef({ fs: this.fs, dir, ref: 'HEAD', value: oid, force: true })
    return oid
  }
  async branch(dir: string): Promise<string | undefined> {
    return (await git.currentBranch({ fs: this.fs, dir, fullname: false }).catch(() => undefined)) || undefined
  }
  private async isDetached(dir: string) {
    const head = await this.readText(dir + '/.git/HEAD').catch(() => '')
    return !head.startsWith('ref:')
  }

  /** resolve HEAD~2, main^, HEAD@{1}, v1.0, abc1234, origin/main … to a commit oid */
  async resolve(dir: string, rev: string): Promise<string> {
    const m = rev.match(/^(.*?)((?:[~^]\d*)*)$/)!
    let base = m[1] || 'HEAD'
    const moves = m[2]
    let oid: string | undefined
    if (base === '@') base = 'HEAD'
    const rl = base.match(/^(?:HEAD)?@\{(\d+)\}$/)
    if (rl) {
      const s = await this.state(dir)
      oid = s.reflog[Number(rl[1])]?.oid ?? fail(`fatal: log for 'HEAD' only has ${s.reflog.length} entries`)
    } else if ((base === 'refs/bisect/bad' || base === 'bisect/bad') && (await this.state(dir)).bisect?.bad) {
      // during a bisect, git keeps the newest known bad commit in refs/bisect/bad
      oid = (await this.state(dir)).bisect!.bad
    } else {
      for (const ref of [base, `refs/tags/${base}`, `refs/heads/${base}`, `refs/remotes/${base}`]) {
        try { oid = await git.resolveRef({ fs: this.fs, dir, ref }); break } catch {}
      }
      if (!oid && /^[0-9a-f]{4,40}$/.test(base)) oid = await git.expandOid({ fs: this.fs, dir, oid: base }).catch(() => undefined)
      if (!oid) fail(`fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'`)
    }
    oid = await this.peel(dir, oid!)
    for (const mv of moves.match(/[~^]\d*/g) ?? []) {
      const n = mv.length > 1 ? Number(mv.slice(1)) : 1
      if (mv[0] === '~') {
        for (let i = 0; i < n; i++) oid = (await this.readCommit(dir, oid)).parent[0] ?? fail(`fatal: '${rev}' goes back further than the first commit`)
      } else if (n > 0) {
        oid = (await this.readCommit(dir, oid)).parent[n - 1] ?? fail(`fatal: '${rev}' has no parent number ${n}`)
      }
    }
    return oid
  }
  /** any object name: a revision, rev:path, rev^{tree}, a tag (the tag object itself) or an id */
  async resolveObject(dir: string, name: string): Promise<string> {
    const colon = name.indexOf(':')
    if (colon >= 0) {
      const rev = name.slice(0, colon) || 'HEAD', path = name.slice(colon + 1).replace(/\/$/, '')
      const commit = await this.resolve(dir, rev)
      if (!path) return (await this.readCommit(dir, commit)).tree
      const found = await git.readTree({ fs: this.fs, dir, oid: commit, filepath: path }).then(t => t.oid)
        .catch(() => git.readBlob({ fs: this.fs, dir, oid: commit, filepath: path }).then(b => b.oid)).catch(() => null)
      return found ?? fail(`fatal: path '${path}' does not exist in '${rev}'`)
    }
    const peel = name.match(/^(.*)\^\{(\w*)\}$/)
    if (peel) {
      const c = await this.resolve(dir, peel[1] || 'HEAD')
      return peel[2] === 'tree' ? (await this.readCommit(dir, c)).tree : c
    }
    const tag = await this.annotatedTag(dir, name)
    if (tag) return tag.oid
    if (/^[0-9a-f]{4,40}$/.test(name)) {
      const o = await git.expandOid({ fs: this.fs, dir, oid: name }).catch(() => null)
      if (o) return o
    }
    return this.resolve(dir, name)
  }
  private async peel(dir: string, oid: string): Promise<string> {
    const o = await git.readObject({ fs: this.fs, dir, oid })
    if (o.type === 'tag') return this.peel(dir, (await git.readTag({ fs: this.fs, dir, oid })).tag.object)
    return oid
  }
  async readCommit(dir: string, oid: string) {
    return (await git.readCommit({ fs: this.fs, dir, oid })).commit
  }
  /** all files in a commit as path -> text */
  async treeFiles(dir: string, oid: string | null): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    if (!oid) return out
    const files = await git.listFiles({ fs: this.fs, dir, ref: oid })
    for (const f of files) {
      const { blob } = await git.readBlob({ fs: this.fs, dir, oid, filepath: f })
      out.set(f, new TextDecoder().decode(blob))
    }
    return out
  }
  async indexFiles(dir: string): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    await git.walk({
      fs: this.fs, dir, trees: [git.STAGE()],
      map: async (fp, [e]) => {
        if (!e || fp === '.') return true
        if ((await e.type()) === 'blob') {
          const { blob } = await git.readBlob({ fs: this.fs, dir, oid: await e.oid() })
          out.set(fp, new TextDecoder().decode(blob))
        }
        return true
      },
    })
    return out
  }
  async workFiles(dir: string): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    for (const f of await this.walkFiles(dir)) out.set(f, await this.readText(dir + '/' + f))
    return out
  }
  private async matrix(dir: string) {
    const rows = await git.statusMatrix({ fs: this.fs, dir })
    // a file a sparse checkout left out is not "deleted": it counts as it is in the index
    const skipped = await this.sparseSkipped(dir)
    if (!skipped.size) return rows
    return rows.map(r => skipped.has(r[0]) && r[3] !== 0 ? [r[0], r[1], r[3] === 1 ? 1 : 2, r[3] === 1 ? 1 : 2] as typeof r : r)
  }
  private async isAncestor(dir: string, ancestor: string, of: string) {
    if (ancestor === of) return true
    return git.isDescendent({ fs: this.fs, dir, oid: of, ancestor, depth: -1 }).catch(() => false)
  }
  private async moveHead(dir: string, oid: string) {
    const b = await this.branch(dir)
    if (b && !(await this.isDetached(dir))) await git.writeRef({ fs: this.fs, dir, ref: `refs/heads/${b}`, value: oid, force: true })
    else await git.writeRef({ fs: this.fs, dir, ref: 'HEAD', value: oid, force: true })
  }
  /** make index and working folder match a set of files (tracked files only) */
  private async applyTree(dir: string, target: Map<string, string>, updateWork = true) {
    const index = await this.indexFiles(dir)
    for (const f of new Set([...index.keys(), ...target.keys()])) {
      if (target.has(f)) {
        if (updateWork && (await this.sparseLeftOut(dir, f))) { await this.stageText(dir, f, target.get(f)!); continue }
        if (updateWork) await this.writeText(dir + '/' + f, target.get(f)!)
        const headOid = await this.headOid(dir)
        if (updateWork) await git.add({ fs: this.fs, dir, filepath: f })
        else if (headOid) await git.resetIndex({ fs: this.fs, dir, filepath: f, ref: headOid }).catch(() => {})
      } else {
        await git.remove({ fs: this.fs, dir, filepath: f })
        if (updateWork) await this.rmrf(dir + '/' + f)
      }
    }
    if (updateWork) await this.pruneEmptyDirs(dir)
  }
  private async pruneEmptyDirs(dir: string) {
    const walk = async (d: string): Promise<boolean> => {
      let names = await this.pfs.readdir(d)
      for (const n of names) if (n !== '.git' && (await this.isDir(d + '/' + n))) if (await walk(d + '/' + n)) await this.pfs.rmdir(d + '/' + n)
      names = await this.pfs.readdir(d)
      return names.length === 0 && d !== dir
    }
    await walk(dir)
  }
  /* -------------------------------- git ---------------------------------- */

  private async git(args: string[]): Promise<string> {
    const out = await this.gitCommand(args)
    // -q / --quiet: keep only problems (errors are thrown, so they still show)
    const [sub, ...rest] = args
    if (QUIET.has(sub) && rest.some(a => a === '--quiet' || /^-[a-zA-Z]*q[a-zA-Z]*$/.test(a)))
      return out.split('\n').filter(l => /^(error|fatal|warning|CONFLICT)/.test(stripAnsi(l))).map(l => l + '\n').join('')
    return out
  }

  private async gitCommand(args: string[]): Promise<string> {
    const [sub, ...rest] = args
    if (!sub || sub === 'help' || sub === '--help') return GIT_HELP
    if (sub === '--version' || sub === 'version') return 'git version 2.47.0 (BossGit, running in your browser)\n'
    if (rest.includes('-h') || rest.includes('--help')) return (GIT_USAGE[sub] ?? `See the BossGit cheat sheet for git ${sub}.`) + '\n'
    const alias = await this.getConfig(await this.findRepo(), `alias.${sub}`)
    if (alias) return this.gitCommand([...alias.split(' '), ...rest])
    switch (sub) {
      case 'init': return this.gInit(rest)
      case 'config': return this.gConfig(rest)
      case 'clone': return this.gClone(rest)
    }
    const dir = await this.repo()
    switch (sub) {
      case 'status': return this.gStatus(dir, rest)
      case 'add': return this.gAdd(dir, rest)
      case 'rm': return this.gRm(dir, rest)
      case 'mv': return this.gMv(dir, rest)
      case 'commit': return this.gCommit(dir, rest)
      case 'log': return this.gLog(dir, rest)
      case 'show': return this.gShow(dir, rest)
      case 'diff': return this.gDiff(dir, rest)
      case 'branch': return this.gBranch(dir, rest)
      case 'switch': return this.gSwitch(dir, rest)
      case 'checkout': return this.gCheckout(dir, rest)
      case 'restore': return this.gRestore(dir, rest)
      case 'reset': return this.gReset(dir, rest)
      case 'merge': return this.gMerge(dir, rest)
      case 'rebase': return this.gRebase(dir, rest)
      case 'cherry-pick': return this.gPick(dir, rest, 'cherry-pick')
      case 'revert': return this.gPick(dir, rest, 'revert')
      case 'stash': return this.gStash(dir, rest)
      case 'tag': return this.gTag(dir, rest)
      case 'reflog': return this.gReflog(dir, rest)
      case 'remote': return this.gRemote(dir, rest)
      case 'push': return this.gPush(dir, rest)
      case 'fetch': return this.gFetch(dir, rest)
      case 'pull': return this.gPull(dir, rest)
      case 'blame': return this.gBlame(dir, rest)
      case 'cat-file': return this.gCatFile(dir, rest)
      case 'rev-parse': {
        const p = parseArgs(rest)
        if (p.has('--show-toplevel')) return dir + '\n'
        if (p.has('--git-dir')) { const g = await this.gitDir(dir); return (g === dir + '/.git' && this.cwd === dir ? '.git' : g) + '\n' }
        if (p.has('--git-common-dir')) { const g = await this.commonDir(dir); return (g === dir + '/.git' && this.cwd === dir ? '.git' : g) + '\n' }
        if (p.has('--is-inside-work-tree')) return 'true\n'
        let out = ''
        for (const name of p.pos.length ? p.pos : ['HEAD']) {
          if (p.has('--abbrev-ref')) {
            const b = name === 'HEAD' ? ((await this.isDetached(dir)) ? 'HEAD' : await this.branch(dir)) : name
            out += b + '\n'; continue
          }
          const oid = await this.resolveObject(dir, name)
          out += (p.has('--short') ? short(oid) : oid) + '\n'
        }
        return out
      }
      case 'shortlog': return this.gShortlog(dir)
      case 'ls-files': {
        const p = parseArgs(rest)
        if (p.has('-o', '--others')) return (await this.statusData(dir, true)).untracked.map(f => f + '\n').join('')
        if (p.has('-t')) { const skipped = await this.sparseSkipped(dir); return (await git.listFiles({ fs: this.fs, dir })).map(f => `${skipped.has(f) ? 'S' : 'H'} ${f}\n`).join('') }
        if (!p.has('-s', '--stage')) return (await git.listFiles({ fs: this.fs, dir })).map(f => f + '\n').join('')
        const out: string[] = []
        await git.walk({ fs: this.fs, dir, trees: [git.STAGE()], map: async (fp, [e]) => {
          if (e && fp !== '.' && (await e.type()) === 'blob') out.push(`100644 ${await e.oid()} 0\t${fp}`)
          return true
        } })
        return out.map(l => l + '\n').join('')
      }
      case 'hash-object': {
        const f = rest.find(a => !a.startsWith('-')) ?? fail('usage: git hash-object [-w] <file>')
        const object = new TextEncoder().encode(await this.readText(this.abs(f)))
        return (rest.includes('-w') ? await git.writeBlob({ fs: this.fs, dir, blob: object }) : (await git.hashBlob({ object })).oid) + '\n'
      }
      case 'clean': return this.gClean(dir, rest)
      case 'update-index': {
        const files = rest.filter(a => !a.startsWith('-'))
        for (const f of files) await git.add({ fs: this.fs, dir, filepath: this.rel(dir, f) })
        return ''
      }
      case 'write-tree': {
        // build the tree for the current index by making a throwaway commit that moves nothing
        const a = { name: 'x', email: 'x', timestamp: 0, timezoneOffset: 0 }
        const oid = await git.commit({ fs: this.fs, dir, message: 'tree', author: a, committer: a, noUpdateBranch: true, parent: [] })
        return (await git.readCommit({ fs: this.fs, dir, oid })).commit.tree + '\n'
      }
      case 'commit-tree': {
        const p = parseArgs(rest, ['-m', '-p'])
        const tree = p.pos[0] ?? fail('usage: git commit-tree <tree> [-p <parent>] -m <message>')
        const parents: string[] = []
        for (let i = 0; i < rest.length; i++) if (rest[i] === '-p') parents.push(await this.resolve(dir, rest[i + 1]))
        const who = await this.author(dir)
        return (await git.writeCommit({ fs: this.fs, dir, commit: { tree: await this.resolveTree(dir, tree), parent: parents, author: who, committer: who, message: (p.get('-m') ?? fail('commit-tree: add a message with -m')) + '\n' } })) + '\n'
      }
      case 'update-ref': {
        const p = parseArgs(rest, ['-m'])
        const [ref, rev] = p.pos
        if (p.has('-d')) {
          if (!ref) fail('usage: git update-ref -d <ref>')
          await git.deleteRef({ fs: this.fs, dir, ref }).catch(() => fail(`error: cannot lock ref '${ref}': unable to resolve reference '${ref}'`))
          return ''
        }
        if (!ref || !rev) fail('usage: git update-ref [-m <reason>] <ref> <commit>')
        const oid = await this.resolve(dir, rev)
        const full = ref === 'HEAD' || ref.startsWith('refs/') ? ref : `refs/heads/${ref}`
        const cur = await this.branch(dir)
        const movesHead = ref === 'HEAD' || (!(await this.isDetached(dir)) && full === `refs/heads/${cur}`)
        if (ref === 'HEAD') await this.moveHead(dir, oid)
        else await git.writeRef({ fs: this.fs, dir, ref, value: oid, force: true })
        // like git, a ref that HEAD points at gets a reflog entry (the message is -m, or empty)
        if (movesHead) await this.logHead(dir, p.get('-m') ?? '')
        return ''
      }
      case 'ls-tree': {
        const p = parseArgs(rest)
        const [rev = 'HEAD', only] = p.pos
        const lines: string[] = []
        // -r walks into sub-folders and lists only files, like git
        const walk = async (oid: string, prefix: string) => {
          for (const e of (await git.readTree({ fs: this.fs, dir, oid })).tree) {
            const path = prefix + e.path
            if (only && !(path === only || path.startsWith(only + '/') || only.startsWith(path + '/'))) continue
            if (e.type === 'tree' && (p.has('-r') || (only && only.startsWith(path + '/')))) { if (p.has('-t')) lines.push(`${e.mode} tree ${e.oid}\t${path}`); await walk(e.oid, path + '/'); continue }
            lines.push(p.has('--name-only') ? path : `${e.mode} ${e.type} ${e.oid}\t${path}`)
          }
        }
        await walk(await this.resolveTree(dir, rev), '')
        return lines.map(l => l + '\n').join('')
      }
      case 'show-ref': {
        const out: string[] = []
        for (const b of await git.listBranches({ fs: this.fs, dir })) out.push(`${await this.resolve(dir, b)} refs/heads/${b}`)
        for (const t of await git.listTags({ fs: this.fs, dir })) out.push(`${await git.resolveRef({ fs: this.fs, dir, ref: 'refs/tags/' + t })} refs/tags/${t}`)
        return out.join('\n') + (out.length ? '\n' : '')
      }
      case 'symbolic-ref': {
        const b = await this.branch(dir)
        if (!b || (await this.isDetached(dir))) fail('fatal: ref HEAD is not a symbolic ref')
        return `refs/heads/${b}\n`
      }
      case 'bisect': return this.gBisect(dir, rest)
      case 'worktree': return this.gWorktree(dir, rest)
      case 'sparse-checkout': return this.gSparse(dir, rest)
      case 'rerere': return this.gRerere(dir, rest)
      default: return fail(`git: '${sub}' is not a git command BossGit knows yet. See 'git help'.`)
    }
  }

  private async gInit(args: string[]) {
    const p = parseArgs(args, ['-b', '--initial-branch'])
    const target = this.abs(p.pos[0] ?? '.')
    await this.mkdirp(target)
    const existed = await this.isDir(target + '/.git')
    const defaultBranch = p.get('-b', '--initial-branch') ?? (await this.getConfig(null, 'init.defaultBranch')) ?? 'main'
    await git.init({ fs: this.fs, dir: target, defaultBranch, bare: p.has('--bare') })
    return `${existed ? 'Reinitialized existing' : 'Initialized empty'} Git repository in ${target}/.git/\n`
  }

  private async gConfig(args: string[]) {
    const p = parseArgs(args)
    const isGlobal = p.has('--global', '--system')
    const dir = isGlobal ? null : await this.findRepo()
    if (p.has('--list', '-l')) {
      const g = await this.globalConfig()
      const lines = Object.entries(g).filter(([k]) => !k.startsWith('__')).map(([k, v]) => `${k}=${v}`)
      if (dir && !isGlobal) {
        const cfg = (await this.readText(dir + '/.git/config').catch(() => '')) + '\n' + (await this.readText(dir + '/.git/config.worktree').catch(() => ''))
        let section = ''
        for (const raw of cfg.split('\n')) {
          const l = raw.trim()
          const s = l.match(/^\[(\S+)(?: "(.*)")?\]$/)
          if (s) { section = s[2] ? `${s[1]}.${s[2]}` : s[1]; continue }
          const kv = l.match(/^(\S+)\s*=\s*(.*)$/)
          if (kv) lines.push(`${section}.${kv[1]}=${kv[2]}`)
        }
      }
      return lines.join('\n') + '\n'
    }
    const [key, ...vals] = p.pos
    if (!key) fail('usage: git config [--global] <name> [<value>]')
    if (p.has('--unset')) {
      if (isGlobal || !dir) { const g = await this.globalConfig(); delete g[key]; await this.writeText(GLOBAL, JSON.stringify(g)) }
      else await git.setConfig({ fs: this.fs, dir, path: key, value: undefined })
      return ''
    }
    if (!vals.length) {
      const v = await this.getConfig(dir, key)
      return v === undefined ? '' : v + '\n'
    }
    const value = vals.join(' ')
    if (isGlobal || !dir) {
      if (!isGlobal && !dir) fail('fatal: not in a git directory. Use --global to set it for every repository.')
      const g = await this.globalConfig(); g[key] = value; await this.writeText(GLOBAL, JSON.stringify(g))
    } else await git.setConfig({ fs: this.fs, dir, path: key, value })
    return ''
  }

  /**
   * Everything `git status` needs, worked out once: staged/unstaged entries
   * (with exact renames paired up), untracked paths (a folder with no tracked
   * files is shown as "folder/", like git) and conflicts.
   */
  private async statusData(dir: string, allUntracked = false) {
    const rows = await this.matrix(dir)
    const s = await this.state(dir)
    const conflicts = new Set(s.conflicts)
    let entries: { path: string; x: string; y: string; from?: string }[] = []
    const untrackedFiles: string[] = []
    for (const [f, h, w, st] of rows) {
      if (conflicts.has(f)) continue
      if (h === 0 && st === 0) { if (w) untrackedFiles.push(f); continue }
      let x = ' ', y = ' '
      if (h === 0) x = 'A'
      else if (st === 0) x = 'D'
      else if (st !== 1) x = 'M'
      if (st !== 0 && w === 0) y = 'D'
      else if ((st === 1 && w === 2) || st === 3) y = 'M'
      // removed from the index but still on disk (git rm --cached): also untracked
      if (h === 1 && st === 0 && w !== 0) untrackedFiles.push(f)
      if (x !== ' ' || y !== ' ') entries.push({ path: f, x, y })
    }
    // a staged delete plus a staged add with the same content is a rename
    const adds = entries.filter(e => e.x === 'A'), dels = entries.filter(e => e.x === 'D')
    if (adds.length && dels.length) {
      const headFiles = await this.treeFiles(dir, await this.headOid(dir))
      const index = await this.indexFiles(dir)
      for (const a of adds) {
        const d = dels.find(d => !d.from && d.x === 'D' && headFiles.get(d.path) === index.get(a.path))
        if (!d) continue
        a.x = 'R'; a.from = d.path; d.x = ''
      }
      entries = entries.filter(e => e.x !== '')
    }
    const indexPaths = (await git.listFiles({ fs: this.fs, dir })).filter(f => !conflicts.has(f))
    const untracked: string[] = []
    for (const f of untrackedFiles.sort()) {
      let shown = f
      if (!allUntracked) {
        const parts = f.split('/')
        for (let i = 1; i < parts.length; i++) {
          const d = parts.slice(0, i).join('/') + '/'
          if (!indexPaths.some(t => t.startsWith(d))) { shown = d; break }
        }
      }
      if (!untracked.includes(shown)) untracked.push(shown)
    }
    const kinds = s.kinds ?? {}
    const unmerged = [...conflicts].sort().map(f => ({ path: f, kind: kinds[f] ?? 'UU' as ConflictKind }))
    return { entries: entries.sort((p, q) => p.path < q.path ? -1 : 1), untracked, unmerged, s }
  }

  private async gStatus(dir: string, args: string[], forCommit = false) {
    const p = parseArgs(args)
    const shortFmt = p.has('-s', '--short', '--porcelain')
    const allUntracked = p.has('-u', '-uall') || p.get('--untracked-files') === 'all'
    const { entries, untracked, unmerged, s } = await this.statusData(dir, allUntracked)
    const b = await this.branch(dir)
    const head = await this.headOid(dir)
    const detached = await this.isDetached(dir)
    const up = b && !detached ? await this.upstream(dir, b) : undefined
    const upOid = up ? await this.resolve(dir, up).catch(() => null) : null
    const [ahead, behind] = head && upOid ? await this.aheadBehind(dir, head, upOid) : [0, 0]

    if (shortFmt) {
      const lines: string[] = []
      if (p.has('-b', '--branch', '-sb')) {
        let line = !head ? `## No commits yet on ${b}` : detached ? '## HEAD (no branch)' : `## ${b}`
        if (up && head) line += `...${up}` + (upOid ? (ahead || behind ? ` [${[ahead && `ahead ${ahead}`, behind && `behind ${behind}`].filter(Boolean).join(', ')}]` : '') : ' [gone]')
        lines.push(line)
      }
      const all = [...entries.map(e => ({ path: e.path, text: C.green(e.x) + C.red(e.y) + ' ' + (e.from ? `${e.from} -> ${e.path}` : e.path) })),
        ...unmerged.map(u => ({ path: u.path, text: C.red(u.kind) + ' ' + u.path }))].sort((x, y) => x.path < y.path ? -1 : 1)
      lines.push(...all.map(x => x.text), ...untracked.map(f => C.red('??') + ' ' + f))
      return lines.length ? lines.join('\n') + '\n' : ''
    }

    // long format: blocks are separated by a blank line, like git
    let out = ''
    const op = s.op
    if (op?.kind === 'rebase') out += `interactive rebase in progress; onto ${short(op.onto ?? '')}\n`
    else if (b && !detached) out += `On branch ${b}\n`
    else out += C.red(await this.detachedLabel(dir, head)) + '\n'
    if (up && head) {
      let t: string
      if (!upOid) t = `Your branch is based on '${up}', but the upstream is gone.\n  (use "git branch --unset-upstream" to fixup)`
      else if (!ahead && !behind) t = `Your branch is up to date with '${up}'.`
      else if (ahead && !behind) t = `Your branch is ahead of '${up}' by ${plural(ahead, 'commit')}.\n  (use "git push" to publish your local commits)`
      else if (!ahead && behind) t = `Your branch is behind '${up}' by ${plural(behind, 'commit')}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)`
      else t = `Your branch and '${up}' have diverged,\nand have ${ahead} and ${behind} different commits each, respectively.\n  (use "git pull" if you want to integrate the remote branch with yours)`
      out += t + '\n\n'
    }
    const conflicted = unmerged.length > 0
    // during a merge or cherry-pick git leaves out the "how to unstage" hints
    const fromCommit = !op || (op.kind !== 'merge' && op.kind !== 'cherry-pick')
    if (op) out += (await this.opStatus(dir, op, conflicted)) + '\n\n'
    else if (s.bisect) out += `You are currently bisecting, started from branch '${s.bisect.orig}'.\n  (use "git bisect reset" to get back to the original branch)\n\n`
    if (await this.sparseDirs(dir)) {
      const total = (await git.listFiles({ fs: this.fs, dir })).length
      if (total) out += `You are in a sparse checkout with ${100 - Math.floor(100 * (await this.sparseSkipped(dir)).size / total)}% of tracked files present.\n\n`
    }
    if (!head) out += `\n${forCommit ? 'Initial commit' : 'No commits yet'}\n\n`

    const LABEL: Record<string, string> = { A: 'new file:   ', M: 'modified:   ', D: 'deleted:    ', R: 'renamed:    ' }
    const staged = entries.filter(e => e.x !== ' ')
    const unstaged = entries.filter(e => e.y !== ' ')
    if (conflicted) {
      const del = unmerged.some(u => u.kind === 'UD' || u.kind === 'DU')
      const UNMERGED: Record<ConflictKind, string> = { UU: 'both modified:   ', AA: 'both added:      ', UD: 'deleted by them: ', DU: 'deleted by us:   ' }
      const hints = [...(fromCommit && head ? ['  (use "git restore --staged <file>..." to unstage)'] : []),
        del ? '  (use "git add/rm <file>..." as appropriate to mark resolution)' : '  (use "git add <file>..." to mark resolution)']
      out += ['Unmerged paths:', ...hints, ...unmerged.map(u => '\t' + C.red(UNMERGED[u.kind] + u.path))].join('\n') + '\n\n'
    }
    if (staged.length) {
      out += ['Changes to be committed:', ...(!fromCommit ? [] : head ? ['  (use "git restore --staged <file>..." to unstage)'] : ['  (use "git rm --cached <file>..." to unstage)']),
        ...staged.map(e => '\t' + C.green(LABEL[e.x] + (e.from ? `${e.from} -> ${e.path}` : e.path)))].join('\n') + '\n\n'
    }
    if (unstaged.length) {
      const rm = unstaged.some(e => e.y === 'D') ? '/rm' : ''
      out += ['Changes not staged for commit:', `  (use "git add${rm} <file>..." to update what will be committed)`, '  (use "git restore <file>..." to discard changes in working directory)',
        ...unstaged.map(e => '\t' + C.red(LABEL[e.y] + e.path))].join('\n') + '\n\n'
    }
    if (untracked.length) {
      out += ['Untracked files:', '  (use "git add <file>..." to include in what will be committed)', ...untracked.map(f => '\t' + C.red(f))].join('\n') + '\n\n'
    }
    if (!staged.length) {
      if (unstaged.length || conflicted) out += 'no changes added to commit (use "git add" and/or "git commit -a")\n'
      else if (untracked.length) out += 'nothing added to commit but untracked files present (use "git add" to track)\n'
      else if (!head) out += 'nothing to commit (create/copy files and use "git add" to track)\n'
      else out += 'nothing to commit, working tree clean\n'
    }
    return out
  }

  /** "HEAD detached at abc1234", or "from" once new commits were made there */
  private async detachedLabel(dir: string, head: string | null) {
    const s = await this.state(dir)
    const at = s.reflog.find(r => r.msg.startsWith('checkout: '))
    if (!head) return 'Not currently on any branch.'
    return at && at.oid !== head ? `HEAD detached from ${short(at.oid)}` : `HEAD detached at ${short(head)}`
  }

  /** the paragraph `git status` shows while a merge, pick, revert or rebase is stopped */
  private async opStatus(dir: string, op: NonNullable<BossState['op']>, conflicted: boolean) {
    if (op.kind === 'merge') return conflicted
      ? 'You have unmerged paths.\n  (fix conflicts and run "git commit")\n  (use "git merge --abort" to abort the merge)'
      : 'All conflicts fixed but you are still merging.\n  (use "git commit" to conclude merge)'
    if (op.kind === 'rebase') {
      const line = async (oid: string) => `   pick ${short(oid)} # ${subjectOf((await this.readCommit(dir, oid)).message)}`
      const done = op.done ?? [], todo = op.todo ?? []
      const lines: string[] = []
      if (!done.length) lines.push('No commands done.')
      else {
        lines.push(done.length === 1 ? 'Last command done (1 command done):' : `Last commands done (${done.length} commands done):`)
        for (const o of done.slice(-2)) lines.push(await line(o))
        if (done.length > 2) lines.push('  (see more in file .git/rebase-merge/done)')
      }
      if (!todo.length) lines.push('No commands remaining.')
      else {
        lines.push(todo.length === 1 ? 'Next command to do (1 remaining command):' : `Next commands to do (${todo.length} remaining commands):`)
        for (const o of todo.slice(0, 2)) lines.push(await line(o))
        lines.push('  (use "git rebase --edit-todo" to view and edit)')
      }
      lines.push(`You are currently rebasing branch '${op.branch}' on '${short(op.onto ?? '')}'.`)
      if (conflicted) lines.push('  (fix conflicts and then run "git rebase --continue")', '  (use "git rebase --skip" to skip this patch)', '  (use "git rebase --abort" to check out the original branch)')
      else lines.push('  (all conflicts fixed: run "git rebase --continue")')
      return lines.join('\n')
    }
    const verb = op.kind === 'revert' ? 'reverting' : 'cherry-picking'
    return [`You are currently ${verb} commit ${short(op.current ?? '')}.`,
      conflicted ? `  (fix conflicts and run "git ${op.kind} --continue")` : `  (all conflicts fixed: run "git ${op.kind} --continue")`,
      `  (use "git ${op.kind} --skip" to skip this patch)`,
      `  (use "git ${op.kind} --abort" to cancel the ${op.kind} operation)`].join('\n')
  }

  private async aheadBehind(dir: string, a: string, b: string) {
    const reach = async (oid: string) => {
      const seen = new Set<string>(); const stack = [oid]
      while (stack.length) { const o = stack.pop()!; if (seen.has(o)) continue; seen.add(o); try { stack.push(...(await this.readCommit(dir, o)).parent) } catch {} }
      return seen
    }
    const A = await reach(a), B = await reach(b)
    return [[...A].filter(x => !B.has(x)).length, [...B].filter(x => !A.has(x)).length]
  }

  private async gAdd(dir: string, args: string[]) {
    const p = parseArgs(args)
    let specs = p.pos
    if (p.has('-A', '--all') && !specs.length) specs = ['.']
    if (!specs.length) fail('Nothing specified, nothing added.\n' + hint("Maybe you wanted to say 'git add .'?"))
    const rows = await this.matrix(dir)
    const s = await this.state(dir)
    const skipped = await this.sparseSkipped(dir)
    for (const spec of specs) {
      const rel = this.rel(dir, spec)
      const hits = rows.filter(([f]) => rel === '.' || f === rel || f.startsWith(rel + '/'))
      if (!hits.length && s.conflicts.includes(rel)) { this.resolved(s, rel); continue }
      if (!hits.length) {
        // an ignored file is not in the status list; git explains why it was not added
        if (await this.exists(this.abs(spec)) && await git.isIgnored({ fs: this.fs, dir, filepath: rel })) {
          if (!p.has('-f', '--force')) fail(`The following paths are ignored by one of your .gitignore files:\n${rel}\n` + hint('Use -f if you really want to add them.'))
          await git.add({ fs: this.fs, dir, filepath: rel, force: true })
          continue
        }
        fail(`fatal: pathspec '${spec}' did not match any files`)
      }
      for (const [f, h, w, st] of hits) {
        if (skipped.has(f) || (h === 1 && w === 1 && st === 1)) { this.resolved(s, f); continue }
        if (w === 0) await git.remove({ fs: this.fs, dir, filepath: f })
        else await git.add({ fs: this.fs, dir, filepath: f })
        this.resolved(s, f)
      }
    }
    await this.saveState(dir, s)
    return ''
  }

  /** a conflicted file was marked as resolved (git add / git rm) */
  private resolved(s: BossState, f: string) {
    s.conflicts = s.conflicts.filter(c => c !== f)
    if (s.kinds) delete s.kinds[f]
    if (s.stages) delete s.stages[f]
  }

  private async gRm(dir: string, args: string[]) {
    const p = parseArgs(args)
    const cached = p.has('--cached'), force = p.has('-f', '--force', '-rf', '-fr')
    const recursive = p.has('-r', '-rf', '-fr')
    if (!p.pos.length) fail('usage: git rm [<options>] [--] <file>...')
    const rows = new Map((await this.matrix(dir)).map(r => [r[0], r]))
    const index = await git.listFiles({ fs: this.fs, dir })
    const s = await this.state(dir)
    const targets: string[] = []
    for (const spec of p.pos) {
      const f = this.rel(dir, spec)
      const inside = index.filter(x => f === '.' || x.startsWith(f + '/'))
      if (index.includes(f)) targets.push(f)
      else if (inside.length) { if (!recursive) fail(`fatal: not removing '${f}' recursively without -r`); targets.push(...inside) }
      else if (s.conflicts.includes(f)) targets.push(f)
      else fail(`fatal: pathspec '${spec}' did not match any files`)
    }
    if (!force) {
      // git refuses to throw away work that is not saved anywhere else
      const both: string[] = [], staged: string[] = [], local: string[] = []
      for (const f of targets) {
        const r = rows.get(f)
        if (!r || s.conflicts.includes(f)) continue
        const [, h, w, st] = r
        const indexIsHead = h === 1 && st === 1
        const indexIsWork = w === 0 || (st === 1 && w === 1) || st === 2
        if (!indexIsHead && !indexIsWork) both.push(f)
        else if (!cached && !indexIsHead) staged.push(f)
        else if (!cached && !indexIsWork) local.push(f)
      }
      const list = (fs: string[]) => fs.map(f => '    ' + f).join('\n')
      const one = (fs: string[], a: string, b: string) => fs.length === 1 ? a : b
      if (both.length) fail(`error: the following ${one(both, 'file has', 'files have')} staged content different from both the\nfile and the HEAD:\n${list(both)}\n(use -f to force removal)`)
      if (staged.length) fail(`error: the following ${one(staged, 'file has', 'files have')} changes staged in the index:\n${list(staged)}\n(use --cached to keep the file, or -f to force removal)`)
      if (local.length) fail(`error: the following ${one(local, 'file has', 'files have')} local modifications:\n${list(local)}\n(use --cached to keep the file, or -f to force removal)`)
    }
    let out = ''
    for (const t of targets) {
      await git.remove({ fs: this.fs, dir, filepath: t })
      if (!cached) await this.rmrf(dir + '/' + t)
      this.resolved(s, t)
      out += `rm '${t}'\n`
    }
    await this.saveState(dir, s)
    if (!cached) await this.pruneEmptyDirs(dir)
    return out
  }

  private async gMv(dir: string, args: string[]) {
    const p = parseArgs(args)
    const [a, b] = p.pos
    if (!a || !b) fail('usage: git mv [<options>] <source>... <destination>')
    const from = this.rel(dir, a)
    let to = this.rel(dir, b)
    if (await this.isDir(this.abs(b))) to = (to === '.' ? '' : to + '/') + basename(from)
    const index = await git.listFiles({ fs: this.fs, dir })
    const moving = index.filter(x => x === from || x.startsWith(from + '/'))
    if (!moving.length) fail(`fatal: not under version control, source=${from}, destination=${to}`)
    if (await this.exists(dir + '/' + to) && !p.has('-f', '--force')) fail(`fatal: destination exists, source=${from}, destination=${to}`)
    await this.mkdirp(dirname(dir + '/' + to))
    await this.exec(['mv', dir + '/' + from, dir + '/' + to])
    for (const f of moving) {
      await git.remove({ fs: this.fs, dir, filepath: f })
      await git.add({ fs: this.fs, dir, filepath: to + f.slice(from.length) })
    }
    await this.pruneEmptyDirs(dir)
    return ''
  }

  private unmergedError(what: string, conflicts: string[], end: string) {
    return fail((what === 'Committing' ? conflicts.map(c => `U\t${c}\n`).join('') : '') + `error: ${what} is not possible because you have unmerged files.\n` + hint(`Fix them up in the work tree, and then use 'git add/rm <file>'\nas appropriate to mark resolution and make a commit.`) + `\nfatal: ${end}`)
  }

  private async gCommit(dir: string, args: string[]) {
    const p = parseArgs(args, ['-m', '--message'])
    const s = await this.state(dir)
    if (s.conflicts.length) this.unmergedError('Committing', s.conflicts, 'Exiting because of an unresolved conflict.')
    if (p.has('-a', '--all')) {
      for (const [f, h, w, st] of await this.matrix(dir)) {
        if (h === 0 || (h === 1 && w === 1 && st === 1)) continue
        if (w === 0) await git.remove({ fs: this.fs, dir, filepath: f })
        else await git.add({ fs: this.fs, dir, filepath: f })
      }
    }
    const amend = p.has('--amend')
    const head = await this.headOid(dir)
    if (amend && !head) fail('fatal: You have nothing to amend.')
    const old = amend && head ? await this.readCommit(dir, head) : null
    let message = p.get('-m', '--message')
    // no editor in BossGit: --amend keeps the old message, a stopped merge/pick uses git's prepared one
    if (!message && old) message = old.message.trim()
    if (!message && s.op) message = s.op.msg
    if (!message) fail(C.yellow('BossGit has no text editor, so write the message on the command line:') + '\n  git commit -m "Describe what you changed"')
    const rows = await this.matrix(dir)
    const anyStaged = rows.some(([, h, , st]) => (h === 0 && st !== 0) || (h === 1 && st !== 1))
    if (!anyStaged && !amend && !s.op && !p.has('--allow-empty')) fail((await this.gStatus(dir, [], true)).replace(/\n$/, ''))
    let parent: string[] = head ? [head] : []
    if (old) parent = old.parent
    if (s.op?.kind === 'merge' && s.op.theirs) parent = [head!, s.op.theirs]
    // rerere: remember how the conflicts were resolved
    const recorded = await this.rerereResolve(dir, s)
    const me = await this.author(dir)
    // like git: --amend and a concluded cherry-pick keep the original author and date
    let author = me
    if (old) author = old.author
    else if (s.op?.kind === 'cherry-pick' && s.op.current) author = (await this.readCommit(dir, s.op.current)).author
    const oid = await this.doCommit(dir, { message: message!, author, committer: me, parent })
    const kind = s.op?.kind
    if (kind === 'merge' || kind === 'cherry-pick' || kind === 'revert') { s.op = undefined; await this.saveState(dir, s) }
    const subject = subjectOf(message!)
    if (kind === 'rebase') await this.logHead(dir, `commit: ${subject}`)
    else await this.logHead(dir, `commit${amend ? ' (amend)' : kind === 'merge' ? ' (merge)' : kind === 'cherry-pick' ? ' (cherry-pick)' : !head ? ' (initial)' : ''}: ${subject}`)
    return recorded + await this.commitSummary(dir, oid, !head)
  }

  /** "[main abc1234] message" plus the short diffstat, as git prints after a commit */
  private async commitSummary(dir: string, oid: string, root = false, showDate: boolean | 'auto' = 'auto') {
    const c = await this.readCommit(dir, oid)
    const label = (await this.isDetached(dir)) ? 'detached HEAD' : await this.branch(dir)
    let out = `[${label}${root ? ' (root-commit)' : ''} ${short(oid)}] ${subjectOf(c.message)}\n`
    // git shows the author date when it is not "now": after --amend, and always for cherry-pick/revert
    if (showDate === true || (showDate === 'auto' && c.author.timestamp !== c.committer.timestamp)) out += ` Date: ${gitDate(c.author)}\n`
    if (c.parent.length > 1) return out
    return out + this.statText(await this.treeFiles(dir, c.parent[0] ?? null), await this.treeFiles(dir, oid), false)
  }

  /** git's diffstat: per-file lines (optional), the summary line, then create/delete/rename lines */
  private statText(A: Map<string, string>, B: Map<string, string>, perFile: boolean, modes = true) {
    const changed = [...new Set([...A.keys(), ...B.keys()])].filter(f => A.get(f) !== B.get(f)).sort()
    const created = changed.filter(f => !A.has(f)), deleted = changed.filter(f => !B.has(f))
    // exact renames: same content, new name
    const renames: [string, string][] = []
    for (const c of created) {
      const d = deleted.find(d => !renames.some(r => r[0] === d) && A.get(d) === B.get(c))
      if (d) renames.push([d, c])
    }
    const rows: { name: string; ins: number; del: number }[] = []
    for (const f of changed) {
      if (renames.some(r => r[0] === f)) continue
      const r = renames.find(r => r[1] === f)
      let ins = 0, del = 0
      if (!r) for (const l of unifiedHunks(A.get(f) ?? '', B.get(f) ?? '')) { if (l.startsWith('@@')) continue; if (l[0] === '+') ins++; else if (l[0] === '-') del++ }
      rows.push({ name: r ? `${r[0]} => ${f}` : f, ins, del })
    }
    const ins = rows.reduce((n, r) => n + r.ins, 0), del = rows.reduce((n, r) => n + r.del, 0)
    let out = ''
    if (perFile && rows.length) {
      const nameW = Math.max(...rows.map(r => r.name.length))
      const numW = Math.max(...rows.map(r => String(r.ins + r.del).length))
      const most = Math.max(...rows.map(r => r.ins + r.del))
      const scale = most > 50 ? 50 / most : 1
      for (const r of rows) {
        const n = r.ins + r.del
        const plus = '+'.repeat(r.ins && Math.max(1, Math.round(r.ins * scale))), minus = '-'.repeat(r.del && Math.max(1, Math.round(r.del * scale)))
        out += ` ${r.name.padEnd(nameW)} | ${String(n).padStart(numW)}${n ? ' ' + C.green(plus) + C.red(minus) : ''}\n`
      }
    }
    if (!rows.length) return out + ' 0 files changed\n'
    out += ` ${plural(rows.length, 'file')} changed`
    if (ins || !del) out += `, ${plural(ins, 'insertion')}(+)`
    if (del || !ins) out += `, ${plural(del, 'deletion')}(-)`
    out += '\n'
    const list = [
      ...created.filter(f => !renames.some(r => r[1] === f)).map(f => [f, ` create mode 100644 ${f}`]),
      ...deleted.filter(f => !renames.some(r => r[0] === f)).map(f => [f, ` delete mode 100644 ${f}`]),
      ...renames.map(([a, b]) => [b, ` rename ${a} => ${b} (100%)`]),
    ].sort((x, y) => x[0] < y[0] ? -1 : 1)
    return modes ? out + list.map(m => m[1] + '\n').join('') : out
  }

  /** ref names to show next to each commit in `git log`, in git's order */
  private async decorations(dir: string) {
    const found: { ref: string; oid: string; label: string }[] = []
    const b = await this.branch(dir)
    const detached = await this.isDetached(dir)
    const head = await this.headOid(dir)
    for (const br of await git.listBranches({ fs: this.fs, dir })) {
      const oid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/heads/${br}` }).catch(() => null)
      if (oid) found.push({ ref: `refs/heads/${br}`, oid, label: C.green(br) })
    }
    for (const r of await git.listRemotes({ fs: this.fs, dir })) {
      for (const br of await git.listBranches({ fs: this.fs, dir, remote: r.remote })) {
        const oid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/remotes/${r.remote}/${br}` }).catch(() => null)
        if (oid) found.push({ ref: `refs/remotes/${r.remote}/${br}`, oid, label: C.red(`${r.remote}/${br}`) })
      }
    }
    for (const t of await git.listTags({ fs: this.fs, dir })) {
      const oid = await this.resolve(dir, t).catch(() => null)
      if (oid) found.push({ ref: `refs/tags/${t}`, oid, label: C.yellow(`tag: ${t}`) })
    }
    // git lists a commit's names newest ref name first, with HEAD in front
    found.sort((x, y) => x.ref < y.ref ? 1 : -1)
    const map = new Map<string, string[]>()
    if (head && detached) map.set(head, [C.cyan('HEAD')])
    for (const f of found) {
      if (!map.has(f.oid)) map.set(f.oid, [])
      const list = map.get(f.oid)!
      if (!detached && f.ref === `refs/heads/${b}`) list.unshift(C.cyan('HEAD -> ') + f.label)
      else list.push(f.label)
    }
    return map
  }

  /**
   * The order `git log --graph` uses: a commit after all its children, and
   * each line of history kept together (git's "graph order", a stack walk).
   */
  private graphOrder<T extends { oid: string; commit: { parent: string[] } }>(list: T[]): T[] {
    const byOid = new Map(list.map(x => [x.oid, x]))
    const children = new Map<string, number>()
    for (const x of list) for (const p of x.commit.parent) if (byOid.has(p)) children.set(p, (children.get(p) ?? 0) + 1)
    const stack = list.filter(x => !children.get(x.oid)).reverse()
    const out: T[] = []
    while (stack.length) {
      const x = stack.pop()!
      out.push(x)
      for (const p of x.commit.parent) {
        if (!byOid.has(p)) continue
        const left = children.get(p)! - 1
        children.set(p, left)
        if (left === 0) stack.push(byOid.get(p)!)
      }
    }
    return out
  }

  /**
   * Draws git's history graph next to the log text. Each commit gets a '*'
   * in its lane; a merge opens a lane with '|\', and two lanes that reach
   * the same commit join with '|/'.
   */
  private drawGraph(entries: { oid: string; parents: string[]; text: string[] }[]): string[] {
    const inSet = new Set(entries.map(e => e.oid))
    let cols: string[] = []
    const out: string[] = []
    for (const e of entries) {
      let i = cols.indexOf(e.oid)
      if (i < 0) { cols.push(e.oid); i = cols.length - 1 }
      const parents = e.parents.filter(p => inSet.has(p))
      const next = [...cols]
      let opened = 0
      if (!parents.length) next.splice(i, 1)
      else {
        next[i] = parents[0]
        for (const p of parents.slice(1)) if (!next.includes(p)) { next.splice(i + 1 + opened, 0, p); opened++ }
      }
      const width = 2 * Math.max(cols.length, next.length)
      const rows: string[] = []
      if (opened) rows.push(cols.slice(0, i).map(() => '| ').join('') + '|' + '\\'.repeat(opened) + cols.slice(i + 1).map(() => ' \\').join(''))
      // lanes that now wait for the same commit join the one on their left
      let state = next
      for (;;) {
        const k = state.findIndex((o, j) => state.indexOf(o) < j)
        if (k < 0) break
        rows.push(state.slice(0, k).map(() => '|').join(' ') + '/' + state.slice(k + 1).map(() => ' /').join(''))
        state = state.filter((_, j) => j !== k)
      }
      if (!parents.length && i < state.length) rows.push(state.slice(0, i).map(() => '| ').join('') + state.slice(i).map(() => ' /').join(''))
      const pad = (g: string) => g.padEnd(width)
      const lane = (g: string) => g.replace(/[|*]/g, m => m === '*' ? C.bold('*') : m)
      out.push(lane(pad(cols.map((_, j) => j === i ? '*' : '|').join(' '))) + e.text[0])
      const filler = state.map(() => '|').join(' ')
      const rest = e.text.slice(1)
      for (let n = 0; n < Math.max(rows.length, rest.length); n++) out.push((pad(rows[n] ?? filler) + (rest[n] ?? '')).trimEnd())
      cols = state
    }
    return out
  }

  /** commits reachable from the given tips, newest first, parents after children */
  async commitsFrom(dir: string, tips: string[], limit = 500) {
    const commits = new Map<string, Awaited<ReturnType<Shell['readCommit']>>>()
    const stack = [...tips]
    while (stack.length && commits.size < limit) {
      const o = stack.pop()!
      if (commits.has(o)) continue
      try { const c = await this.readCommit(dir, o); commits.set(o, c); stack.push(...c.parent) } catch {}
    }
    // topological order: a commit always comes before its parents
    const order: string[] = []
    const seen = new Set<string>()
    const visit = (o: string) => {
      if (seen.has(o) || !commits.has(o)) return
      seen.add(o)
      for (const p of commits.get(o)!.parent) visit(p)
      order.push(o)
    }
    ;[...commits.keys()].sort((a, b) => commits.get(a)!.committer.timestamp - commits.get(b)!.committer.timestamp).forEach(visit)
    return order.reverse().map(oid => ({ oid, commit: commits.get(oid)! }))
  }

  private async gLog(dir: string, args: string[]) {
    const lAt = args.findIndex(a => a.startsWith('-L'))
    if (lAt >= 0) {
      const spec = args[lAt] === '-L' ? args[lAt + 1] ?? fail("error: switch `L' requires a value") : args[lAt].slice(2)
      return this.lineLog(dir, spec, parseArgs(args.filter((_, k) => k !== lAt && !(args[lAt] === '-L' && k === lAt + 1))))
    }
    const p = parseArgs(args, ['-n', '--author', '--grep', '-S', '-G'])
    const dd = args.indexOf('--')
    const paths = dd >= 0 ? args.slice(dd + 1) : []
    p.pos.splice(0, p.pos.length, ...p.pos.slice(0, p.pos.length - paths.length).filter(a => !/^-\d+$/.test(a)))
    const head = await this.headOid(dir)
    if (!head) fail(`fatal: your current branch '${await this.branch(dir)}' does not have any commits yet`)
    let limit = Number(p.get('-n') ?? (args.find(a => /^-\d+$/.test(a))?.slice(1)) ?? 1000)
    let tips = [head!]
    if (p.has('--all')) {
      tips = []
      for (const br of await git.listBranches({ fs: this.fs, dir })) tips.push(await this.resolve(dir, br))
      for (const r of await git.listRemotes({ fs: this.fs, dir })) for (const br of await git.listBranches({ fs: this.fs, dir, remote: r.remote })) if (br !== 'HEAD') tips.push(await this.resolve(dir, `${r.remote}/${br}`))
      for (const t of await git.listTags({ fs: this.fs, dir })) tips.push(await this.resolve(dir, t))
      tips.push(head!)
    } else if (p.pos.length) {
      const rangeArg = p.pos[0]
      if (rangeArg.includes('..')) {
        const [a, b] = rangeArg.split('..')
        const exclude = new Set((await this.commitsFrom(dir, [await this.resolve(dir, a || 'HEAD')])).map(x => x.oid))
        let list = (await this.commitsFrom(dir, [await this.resolve(dir, b || 'HEAD')])).filter(x => !exclude.has(x.oid))
        if (p.has('--graph')) list = this.graphOrder(list)
        return this.formatLog(dir, list.slice(0, limit), p)
      }
      tips = [await this.resolve(dir, rangeArg)]
    }
    let list = await this.commitsFrom(dir, tips)
    const author = p.get('--author'), grep = p.get('--grep')
    // like git: regular expressions, case-sensitive unless -i is given
    const flags = p.has('-i', '--regexp-ignore-case') ? 'i' : ''
    const safe = (re: string) => { try { return new RegExp(re, flags) } catch { return new RegExp(re.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags) } }
    if (author) list = list.filter(x => safe(author).test(`${x.commit.author.name} <${x.commit.author.email}>`))
    if (grep) list = list.filter(x => safe(grep).test(x.commit.message))
    const pathFilter = args.indexOf('--') >= 0 ? args.slice(args.indexOf('--') + 1).map(a => this.rel(dir, a)) : []
    if (pathFilter.length) {
      const keep = []
      for (const x of list) {
        const now = await this.treeFiles(dir, x.oid), before = await this.treeFiles(dir, x.commit.parent[0] ?? null)
        if (pathFilter.some(f => now.get(f) !== before.get(f))) keep.push(x)
      }
      list = keep
    }
    const pick = p.get('-S'), re = p.get('-G')
    if (pick || re) {
      const count = (files: Map<string, string>) => { let n = 0; for (const t of files.values()) n += pick ? t.split(pick).length - 1 : t.split('\n').filter(l => new RegExp(re!).test(l)).length; return n }
      const keep = []
      for (const x of list) {
        const now = await this.treeFiles(dir, x.oid), before = await this.treeFiles(dir, x.commit.parent[0] ?? null)
        if (pick ? count(now) !== count(before) : [...new Set([...now.keys(), ...before.keys()])].some(f => now.get(f) !== before.get(f) && diffLines(splitLines(before.get(f) ?? ''), splitLines(now.get(f) ?? '')).some(d => d.op !== ' ' && new RegExp(re!).test(d.text)))) keep.push(x)
      }
      list = keep
    }
    limit = Math.max(1, limit)
    if (p.has('--graph')) list = this.graphOrder(list)
    if (p.has('-p', '--patch', '--stat')) {
      const parts: string[] = []
      for (const x of list.slice(0, limit)) {
        const before = x.commit.parent[0] ?? null
        const extra = p.has('--stat')
          ? this.statText(await this.treeFiles(dir, before), await this.treeFiles(dir, x.oid), true, false)
          : await this.treeDiff(dir, before, x.oid)
        parts.push(await this.formatLog(dir, [x], p) + (x.commit.parent.length > 1 ? '' : '\n' + extra))
      }
      return parts.join('\n')
    }
    return this.formatLog(dir, list.slice(0, limit), p)
  }

  /**
   * git log -L <start>,<end>:<file>: the commits that changed those lines,
   * newest first, each with a diff of just that range. The range is followed
   * back through each commit, so lines that only moved keep being tracked.
   */
  private async lineLog(dir: string, spec: string, p: ReturnType<typeof parseArgs>) {
    const m = spec.match(/^(\d+)(?:,(\+?)(\d*))?:(.+)$/)
    if (!m) fail(`fatal: -L argument not 'start,end:file' or ':funcname:file': ${spec}`)
    const file = this.rel(dir, m![4])
    let commit: string | null = (await this.headOid(dir)) ?? fail(`fatal: your current branch '${await this.branch(dir)}' does not have any commits yet`)
    const text = (await this.treeFiles(dir, commit)).get(file)
    if (text === undefined) fail(`fatal: There is no path ${file} in the commit`)
    const total = splitLines(text!).length
    let start = Number(m![1])
    let end = !m![3] ? total : m![2] ? start + Number(m![3]) - 1 : Number(m![3])
    if (start < 1) start = 1
    if (start > total) fail(`fatal: file ${file} has only ${plural(total, 'line')}`)
    if (end < start) [start, end] = [end, start]
    end = Math.min(end, total)
    const parts: string[] = []
    const oneline = p.has('--oneline')
    // the range is lines [lo, hi] (0-based) of the file in `commit`
    let lo = start - 1, hi = end - 1
    while (commit) {
      const c = await this.readCommit(dir, commit)
      const parent = c.parent[0] ?? null
      const curText = (await this.treeFiles(dir, commit)).get(file) ?? ''
      const cur = splitLines(curText)
      const prevText = (await this.treeFiles(dir, parent)).get(file)
      const prev = splitLines(prevText ?? '')
      const ops = diffLines(prev, cur)
      // where each op sits in the old (i) and new (j) file
      const at: { op: DiffLine; i: number; j: number }[] = []
      let i = 0, j = 0
      for (const op of ops) { at.push({ op, i, j }); if (op.op !== '+') i++; if (op.op !== '-') j++ }
      const inRange = (x: { op: DiffLine; j: number }) => x.op.op !== '-' && x.j >= lo && x.j <= hi
      const first = at.findIndex(inRange), last = at.length - 1 - [...at].reverse().findIndex(inRange)
      // removed lines count when they sit inside the range, or right before a changed line of it
      const keep = at.map((x, k) => {
        if (x.op.op !== '-') return inRange(x)
        if (k > first && k < last) return true
        let n = k
        while (n < at.length && at[n].op.op === '-') n++
        return n < at.length && at[n].op.op === '+' && inRange(at[n])
      })
      const shown = at.filter((_, k) => keep[k])
      const changed = shown.some(x => x.op.op !== ' ')
      const oldLines = shown.filter(x => x.op.op !== '+')
      if (changed) {
        const oldStart = oldLines.length ? oldLines[0].i + 1 : 0
        const head = await this.formatLog(dir, [{ oid: commit, commit: c }], p)
        const blobId = async (t: string) => short((await git.hashBlob({ object: new TextEncoder().encode(t) })).oid)
        const index = prevText === undefined ? [C.bold('new file mode 100644'), C.bold(`index 0000000..${await blobId(curText)}`)] : [C.bold(`index ${await blobId(prevText)}..${await blobId(curText)} 100644`)]
        const diff = [C.bold(`diff --git a/${file} b/${file}`), ...index, C.bold(prevText === undefined ? '--- /dev/null' : `--- a/${file}`), C.bold(`+++ b/${file}`),
          C.cyan(`@@ -${oldStart},${oldLines.length} +${lo + 1},${hi - lo + 1} @@`),
          ...shown.map(x => x.op.op === '+' ? C.green('+' + x.op.text) : x.op.op === '-' ? C.red('-' + x.op.text) : ' ' + x.op.text)].join('\n') + '\n'
        parts.push(head + (oneline ? '' : '\n') + diff)
      }
      if (!oldLines.length || prevText === undefined) break
      lo = oldLines[0].i; hi = oldLines[oldLines.length - 1].i
      commit = parent
    }
    return parts.join(oneline ? '' : '\n')
  }

  private async formatLog(dir: string, list: { oid: string; commit: any }[], p: ReturnType<typeof parseArgs>) {
    const deco = await this.decorations(dir)
    const oneline = p.has('--oneline')
    const entries = list.map(({ oid, commit }) => {
      const d = deco.get(oid)
      const ds = d ? ' ' + C.yellow('(') + d.join(C.yellow(', ')) + C.yellow(')') : ''
      if (oneline) return { oid, parents: commit.parent, text: [`${C.yellow(short(oid))}${ds} ${subjectOf(commit.message)}`] }
      const text = [`${C.yellow('commit ' + oid)}${ds}`]
      if (commit.parent.length > 1) text.push(`Merge: ${commit.parent.map(short).join(' ')}`)
      text.push(`Author: ${commit.author.name} <${commit.author.email}>`, `Date:   ${gitDate(commit.author)}`, '')
      text.push(...commit.message.trimEnd().split('\n').map((l: string) => '    ' + l), '')
      return { oid, parents: commit.parent, text }
    })
    // git puts a blank line between commits, not after the last one
    if (!oneline && entries.length) entries[entries.length - 1].text.pop()
    if (p.has('--graph')) return this.drawGraph(entries).join('\n') + '\n'
    return entries.flatMap(e => e.text).join('\n') + '\n'
  }

  private async gShow(dir: string, args: string[]) {
    const rev = args.find(a => !a.startsWith('-')) ?? 'HEAD'
    if (rev.includes(':')) {
      const [r, path] = rev.split(':')
      const files = await this.treeFiles(dir, await this.resolve(dir, r || 'HEAD'))
      return files.get(path) ?? fail(`fatal: path '${path}' does not exist in '${r}'`)
    }
    const oid = await this.resolve(dir, rev)
    const c = await this.readCommit(dir, oid)
    const t = (await this.annotatedTag(dir, rev))?.tag
    const tagHead = t ? `${C.yellow('tag ' + t.tag)}\nTagger: ${t.tagger.name} <${t.tagger.email}>\nDate:   ${gitDate(t.tagger)}\n\n${t.message.trim()}\n\n` : ''
    const head = await this.formatLog(dir, [{ oid, commit: c }], parseArgs([]))
    if (c.parent.length > 1) return tagHead + head
    const before = await this.treeFiles(dir, c.parent[0] ?? null), after = await this.treeFiles(dir, oid)
    return tagHead + head + '\n' + (args.includes('--stat') ? this.statText(before, after, true, false) : await this.mapDiff(before, after))
  }

  /** the tag object behind an annotated tag name, or undefined for light tags and other revs */
  private async annotatedTag(dir: string, name: string) {
    const oid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/tags/${name}`, depth: 2 }).catch(() => undefined)
    if (!oid) return undefined
    const o = await git.readObject({ fs: this.fs, dir, oid, format: 'parsed' }).catch(() => undefined)
    return o && o.type === 'tag' ? { oid, tag: o.object as any } : undefined
  }

  private async formatFileDiff(path: string, a: string | undefined, b: string | undefined) {
    const id = async (t: string | undefined) => t === undefined ? '0000000' : short((await git.hashBlob({ object: new TextEncoder().encode(t) })).oid)
    const out: string[] = [C.bold(`diff --git a/${path} b/${path}`)]
    if (a === undefined) out.push(C.bold('new file mode 100644'), C.bold(`index 0000000..${await id(b)}`), C.bold('--- /dev/null'), C.bold(`+++ b/${path}`))
    else if (b === undefined) out.push(C.bold('deleted file mode 100644'), C.bold(`index ${await id(a)}..0000000`), C.bold(`--- a/${path}`), C.bold('+++ /dev/null'))
    else out.push(C.bold(`index ${await id(a)}..${await id(b)} 100644`), C.bold(`--- a/${path}`), C.bold(`+++ b/${path}`))
    const hunks = unifiedHunks(a ?? '', b ?? '')
    for (const l of hunks) out.push(l.startsWith('@@') ? C.cyan(l) : l[0] === '+' ? C.green(l) : l[0] === '-' ? C.red(l) : l)
    // like git, say so when the last line has no newline
    for (const [text, sign] of [[a, '-'], [b, '+']] as const) {
      if (!text || text.endsWith('\n')) continue
      const last = splitLines(text).pop()
      const at = out.map(stripAnsi).lastIndexOf(sign + last)
      if (at >= 0) out.splice(at + 1, 0, '\\ No newline at end of file')
    }
    return out.join('\n') + '\n'
  }
  /** `git diff` of a conflicted file: the working copy against both sides at once (diff --cc) */
  private async combinedDiff(path: string, ours: string | null, theirs: string | null, work: string | undefined) {
    if (ours === null || theirs === null || work === undefined) return `* Unmerged path ${path}\n`
    const W = splitLines(work)
    const added: boolean[][] = [], gone: string[][][] = []
    for (const P of [splitLines(ours), splitLines(theirs)]) {
      const add = new Array<boolean>(W.length).fill(false)
      const del: string[][] = Array.from({ length: W.length + 1 }, () => [])
      let j = 0
      for (const d of diffLines(P, W)) {
        if (d.op === '+') add[j++] = true
        else if (d.op === ' ') j++
        else del[j].push(d.text)
      }
      added.push(add); gone.push(del)
    }
    // one row per output line; `uses` says which side (and the result) the line exists in
    const rows: { cols: string; text: string; uses: [boolean, boolean, boolean] }[] = []
    for (let j = 0; j <= W.length; j++) {
      const [d0, d1] = [gone[0][j], gone[1][j]]
      if (d0.length && d0.join('\n') === d1.join('\n')) for (const t of d0) rows.push({ cols: '--', text: t, uses: [true, true, false] })
      else {
        for (const t of d0) rows.push({ cols: '- ', text: t, uses: [true, false, false] })
        for (const t of d1) rows.push({ cols: ' -', text: t, uses: [false, true, false] })
      }
      if (j < W.length) rows.push({ cols: (added[0][j] ? '+' : ' ') + (added[1][j] ? '+' : ' '), text: W[j], uses: [!added[0][j], !added[1][j], true] })
    }
    const id = async (t: string) => short((await git.hashBlob({ object: new TextEncoder().encode(t) })).oid)
    const out = [C.bold(`diff --cc ${path}`), C.bold(`index ${await id(ours)},${await id(theirs)}..0000000`), C.bold(`--- a/${path}`), C.bold(`+++ b/${path}`)]
    let k = 0
    while (k < rows.length) {
      if (rows[k].cols === '  ') { k++; continue }
      const start = Math.max(0, k - 3)
      let end = k
      while (end < rows.length) {
        if (rows[end].cols !== '  ') { end++; continue }
        let run = 0
        while (end + run < rows.length && rows[end + run].cols === '  ') run++
        if (end + run >= rows.length || run > 6) { end = Math.min(rows.length, end + 3); break }
        end += run
      }
      const hunk = rows.slice(start, end)
      // like --cc, show only hunks that differ from both sides
      if (hunk.some(r => r.cols[0] !== ' ') && hunk.some(r => r.cols[1] !== ' ')) {
        const range = (i: 0 | 1 | 2) => `${rows.slice(0, start).filter(r => r.uses[i]).length + 1},${hunk.filter(r => r.uses[i]).length}`
        out.push(C.cyan(`@@@ -${range(0)} -${range(1)} +${range(2)} @@@`))
        for (const r of hunk) out.push(r.cols.includes('-') ? C.red(r.cols + r.text) : r.cols.includes('+') ? C.green(r.cols + r.text) : r.cols + r.text)
      }
      k = end
    }
    return out.join('\n') + '\n'
  }

  private async mapDiff(A: Map<string, string>, B: Map<string, string>, only?: string[]) {
    let out = ''
    for (const f of [...new Set([...A.keys(), ...B.keys()])].sort()) {
      if (only && only.length && !only.some(o => f === o || f.startsWith(o + '/'))) continue
      if (A.get(f) !== B.get(f)) out += await this.formatFileDiff(f, A.get(f), B.get(f))
    }
    return out
  }
  private async treeDiff(dir: string, a: string | null, b: string) {
    return this.mapDiff(await this.treeFiles(dir, a), await this.treeFiles(dir, b))
  }

  private async gDiff(dir: string, args: string[]) {
    const p = parseArgs(args)
    const paths = p.pos.filter(x => !x.includes('..'))
    const revs: string[] = []
    const files: string[] = []
    for (const x of paths) {
      if (await this.resolve(dir, x).then(() => true).catch(() => false)) revs.push(x)
      else files.push(this.rel(dir, x))
    }
    const range = p.pos.find(x => x.includes('..'))
    if (range) {
      const [a, b] = range.split(/\.\.\.?/)
      return this.mapDiff(await this.treeFiles(dir, await this.resolve(dir, a || 'HEAD')), await this.treeFiles(dir, await this.resolve(dir, b || 'HEAD')), files)
    }
    const index = await this.indexFiles(dir)
    const s = await this.state(dir)
    // conflicted files have no single staged version: git shows them specially
    const conflicted = s.conflicts.filter(f => !files.length || files.some(o => f === o || f.startsWith(o + '/')))
    for (const f of conflicted) index.delete(f)
    if (p.has('--staged', '--cached')) {
      const H = await this.treeFiles(dir, await this.headOid(dir))
      for (const f of conflicted) H.delete(f)
      return conflicted.map(f => `* Unmerged path ${f}\n`).join('') + await this.mapDiff(H, index, files)
    }
    if (revs.length === 2) return this.mapDiff(await this.treeFiles(dir, await this.resolve(dir, revs[0])), await this.treeFiles(dir, await this.resolve(dir, revs[1])), files)
    const work = await this.workFiles(dir)
    // files a sparse checkout left out count as unchanged
    for (const f of await this.sparseSkipped(dir)) if (index.has(f)) work.set(f, index.get(f)!)
    if (revs.length === 1) {
      const base = await this.treeFiles(dir, await this.resolve(dir, revs[0]))
      const w = new Map([...work].filter(([f]) => index.has(f) || base.has(f)))
      return this.mapDiff(base, w, files)
    }
    // working folder vs staging area, tracked files only
    const w = new Map([...work].filter(([f]) => index.has(f)))
    let out = ''
    for (const f of conflicted) out += await this.combinedDiff(f, s.stages?.[f]?.[0] ?? null, s.stages?.[f]?.[1] ?? null, work.get(f))
    return out + await this.mapDiff(index, w, files)
  }

  private async gBranch(dir: string, args: string[]) {
    const p = parseArgs(args, [])
    const cur = await this.branch(dir)
    const detached = await this.isDetached(dir)
    if (p.has('-d', '-D', '--delete')) {
      let out = ''
      for (const name of p.pos) {
        if (name === cur && !detached) fail(`error: cannot delete branch '${name}' used by worktree at '${dir}'`)
        const other = await this.branchUsedBy(dir, name)
        if (other) fail(out + `error: cannot delete branch '${name}' used by worktree at '${other}'`)
        const oid = await this.resolve(dir, `refs/heads/${name}`).catch(() => fail(out + `error: branch '${name}' not found`))
        const head = await this.headOid(dir)
        if (p.has('-d', '--delete') && !p.has('-D') && head && !(await this.isAncestor(dir, oid, head)))
          fail(`error: the branch '${name}' is not fully merged\nIf you are sure you want to delete it, run 'git branch -D ${name}'`)
        await git.deleteBranch({ fs: this.fs, dir, ref: name })
        out += `Deleted branch ${name} (was ${short(oid)}).\n`
      }
      return out
    }
    if (p.has('-m', '-M', '--move')) {
      const [a, b] = p.pos.length === 2 ? p.pos : [cur, p.pos[0]]
      if (!a || !b) fail('usage: git branch -m [<old>] <new>')
      if (a === b) return ''
      const names = await git.listBranches({ fs: this.fs, dir })
      if (!names.includes(a!) && (a !== cur || (await this.headOid(dir)))) fail(`error: refname refs/heads/${a} not found\nfatal: Branch rename failed`)
      if (names.includes(b!) && !p.has('-M')) fail(`fatal: a branch named '${b}' already exists`)
      if (!/^[A-Za-z0-9._\/-]+$/.test(b!) || b!.endsWith('/') || b!.includes('..')) fail(`fatal: '${b}' is not a valid branch name\nhint: See 'git help check-ref-format'`)
      if (!names.includes(a!)) { await this.writeText(`${dir}/.git/HEAD`, `ref: refs/heads/${b}\n`); return '' }
      if (names.includes(b!)) await git.deleteBranch({ fs: this.fs, dir, ref: b! })
      const other = (await this.worktrees(dir)).find(w => w.path !== dir && w.branch === a)
      await git.renameBranch({ fs: this.fs, dir, oldref: a!, ref: b!, checkout: a === cur })
      // a branch checked out in another worktree keeps being checked out there under its new name
      if (other) await this.writeText(other.gitdir + '/HEAD', `ref: refs/heads/${b}\n`)
      return ''
    }
    const listing = p.has('--list', '-l')
    if (p.pos.length && !listing) {
      const [name, start] = p.pos
      if (!(await this.headOid(dir)) && !start) fail(`fatal: not a valid object name: '${cur}'`)
      if (!/^[A-Za-z0-9._\/-]+$/.test(name) || name.endsWith('/') || name.includes('..')) fail(`fatal: '${name}' is not a valid branch name\nhint: See 'git help check-ref-format'`)
      if (name === cur && !detached && p.has('-f', '--force')) fail(`fatal: cannot force update the current branch.`)
      if (!p.has('-f', '--force') && (await git.listBranches({ fs: this.fs, dir })).includes(name)) fail(`fatal: a branch named '${name}' already exists`)
      const other = p.has('-f', '--force') ? await this.branchUsedBy(dir, name) : undefined
      if (other) fail(`fatal: cannot force update the branch '${name}' used by worktree at '${other}'`)
      const oid = await this.resolve(dir, start ?? 'HEAD').catch(() => fail(`fatal: not a valid object name: '${start}'`))
      await git.writeRef({ fs: this.fs, dir, ref: `refs/heads/${name}`, value: oid, force: true })
      return ''
    }
    const out: string[] = []
    const verbose = p.has('-v', '-vv')
    // git branch --list 'fix/*': only the branches that match one of the patterns
    const globs = listing ? p.pos.map(g => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$')) : []
    const wanted = (name: string) => !globs.length || globs.some(re => re.test(name))
    if (detached && !globs.length) {
      const op = (await this.state(dir)).op
      const head = await this.headOid(dir)
      const label = op?.kind === 'rebase' ? `(no branch, rebasing ${op.branch})` : (await this.detachedLabel(dir, head)).replace(/^HEAD/, '(HEAD') + ')'
      out.push(`* ${C.green(label)}`)
    }
    if (!p.has('-r')) {
      const names = (await git.listBranches({ fs: this.fs, dir })).sort().filter(wanted)
      const w = Math.max(0, ...names.map(n => n.length))
      // branches checked out in other worktrees get a +, like git
      const elsewhere = new Set((await this.worktrees(dir)).filter(x => x.path !== dir && x.branch).map(x => x.branch!))
      for (const br of names) {
        const oid = await this.resolve(dir, `refs/heads/${br}`).catch(() => '')
        let msg = ''
        if (verbose && oid) {
          const up = p.has('-vv') ? await this.upstream(dir, br) : undefined
          msg = `${' '.repeat(w - br.length)} ${C.yellow(short(oid))} ${up ? `[${C.blue(up)}] ` : ''}${subjectOf((await this.readCommit(dir, oid)).message)}`
        }
        out.push(br === cur && !detached ? `* ${C.green(br)}${msg}` : elsewhere.has(br) ? `+ ${C.cyan(br)}${msg}` : `  ${br}${msg}`)
      }
    }
    if (p.has('-a', '-r')) {
      for (const r of await git.listRemotes({ fs: this.fs, dir }))
        for (const br of (await git.listBranches({ fs: this.fs, dir, remote: r.remote })).sort()) {
          if (!wanted(`${r.remote}/${br}`)) continue
          if (br !== 'HEAD') { out.push(`  ${C.red(`remotes/${r.remote}/${br}`)}`); continue }
          // the remote's default branch: refs/remotes/origin/HEAD -> origin/main
          const target = (await this.readText(`${dir}/.git/refs/remotes/${r.remote}/HEAD`).catch(() => '')).match(/^ref: refs\/remotes\/(.*)$/m)?.[1]
          if (target) out.push(`  ${C.red(`remotes/${r.remote}/HEAD`)} -> ${target}`)
        }
    }
    if (!cur && !out.length) return ''
    return out.join('\n') + (out.length ? '\n' : '')
  }

  private async checkoutBranch(dir: string, name: string) {
    const target = await this.resolve(dir, `refs/heads/${name}`)
    await this.requireCleanForSwitch(dir, target)
    await this.moveFiles(dir, await this.treeFiles(dir, await this.headOid(dir)), await this.treeFiles(dir, target))
    await this.writeText(`${dir}/.git/HEAD`, `ref: refs/heads/${name}\n`)
  }
  /**
   * Update the index and working folder from one commit's files to another's,
   * touching only files that differ, so local changes to other files come along
   * (like git checkout).
   */
  private async moveFiles(dir: string, from: Map<string, string>, to: Map<string, string>) {
    const touched = this.touchedBy(from, to)
    await this.writeMerge(dir, { files: to, conflicts: [], kinds: {}, log: [] }, touched)
  }
  /** where HEAD is, as git names it in the reflog: the branch, or the commit id */
  private async headName(dir: string) {
    const b = await this.branch(dir)
    return b && !(await this.isDetached(dir)) ? b : (await this.headOid(dir)) ?? 'HEAD'
  }
  /** what git says when HEAD leaves a detached commit for `target` */
  private async leavingNote(dir: string, target: string) {
    if (!(await this.isDetached(dir))) return ''
    const head = await this.headOid(dir)
    if (!head || head === target) return ''
    const tips = [target]
    for (const b of await git.listBranches({ fs: this.fs, dir })) tips.push(await this.resolve(dir, `refs/heads/${b}`))
    for (const t of await git.listTags({ fs: this.fs, dir })) tips.push(await this.resolve(dir, t))
    for (const r of await git.listRemotes({ fs: this.fs, dir })) for (const b of await git.listBranches({ fs: this.fs, dir, remote: r.remote })) tips.push(await this.resolve(dir, `refs/remotes/${r.remote}/${b}`).catch(() => target))
    const kept = new Set((await this.commitsFrom(dir, tips)).map(x => x.oid))
    const lost = (await this.commitsFrom(dir, [head])).filter(x => !kept.has(x.oid))
    const c = await this.readCommit(dir, head)
    if (!lost.length) return `Previous HEAD position was ${short(head)} ${subjectOf(c.message)}\n`
    const n = lost.length
    return C.yellow(`Warning: you are leaving ${plural(n, 'commit')} behind, not connected to\nany of your branches:\n\n` +
      lost.slice(0, 4).map(x => `  ${short(x.oid)} ${subjectOf(x.commit.message)}\n`).join('') + (n > 4 ? ` ... and ${n - 4} more.\n` : '') +
      `\nIf you want to keep ${n === 1 ? 'it' : 'them'} by creating a new branch, this may be a good time\nto do so with:\n\n git branch <new-branch-name> ${short(head)}\n\n`)
  }
  private async detach(dir: string, oid: string, name: string) {
    await this.requireCleanForSwitch(dir, oid)
    const from = await this.headName(dir)
    const note = await this.leavingNote(dir, oid)
    await this.moveFiles(dir, await this.treeFiles(dir, await this.headOid(dir)), await this.treeFiles(dir, oid))
    await git.writeRef({ fs: this.fs, dir, ref: 'HEAD', value: oid, force: true })
    await this.logHead(dir, `checkout: moving from ${from} to ${name}`)
    return note
  }
  private async requireCleanForSwitch(dir: string, target: string) {
    const { conflicts } = await this.state(dir)
    if (conflicts.length) fail(conflicts.map(f => `${f}: needs merge`).join('\n') + '\nerror: you need to resolve your current index first')
    const rows = await this.matrix(dir)
    const targetFiles = await this.treeFiles(dir, target)
    const headFiles = await this.treeFiles(dir, await this.headOid(dir))
    const index = await this.indexFiles(dir)
    const work = await this.workFiles(dir)
    // a local change blocks the switch only if the file differs between the two commits
    // and the change is not already exactly what the target has
    const blocked = rows.filter(([f, h, w, s]) => !(h === 1 && w === 1 && s === 1) && !(h === 0 && s === 0) && targetFiles.get(f) !== headFiles.get(f)
      && !(index.get(f) === targetFiles.get(f) && work.get(f) === targetFiles.get(f))).map(r => r[0])
    if (blocked.length) fail(`error: Your local changes to the following files would be overwritten by checkout:\n${blocked.map(f => '\t' + f).join('\n')}\nPlease commit your changes or stash them before you switch branches.\nAborting`)
    const inTheWay = rows.filter(([f, h, w, s]) => h === 0 && s === 0 && w === 2 && targetFiles.has(f) && targetFiles.get(f) !== work.get(f)).map(r => r[0])
    if (inTheWay.length) fail(`error: The following untracked working tree files would be overwritten by checkout:\n${inTheWay.map(f => '\t' + f).join('\n')}\nPlease move or remove them before you switch branches.\nAborting`)
  }

  private async switchTo(dir: string, name: string, create: boolean, start?: string, force = false) {
    const exists = (await git.listBranches({ fs: this.fs, dir })).includes(name)
    const from = await this.headName(dir)
    if (create) {
      if (exists && !force) fail(`fatal: a branch named '${name}' already exists`)
      const other = exists ? await this.branchUsedBy(dir, name) : undefined
      if (other) fail(`fatal: cannot force update the branch '${name}' used by worktree at '${other}'`)
      if (!/^[A-Za-z0-9._\/-]+$/.test(name) || name.endsWith('/') || name.includes('..') || name.startsWith('-')) fail(`fatal: '${name}' is not a valid branch name\nhint: See 'git help check-ref-format'`)
      const head = await this.headOid(dir)
      if (!head && !start) {
        // unborn branch: just point HEAD at the new name
        await this.writeText(`${dir}/.git/HEAD`, `ref: refs/heads/${name}\n`)
        return `Switched to a new branch '${name}'\n`
      }
      const oid = await this.resolve(dir, start ?? 'HEAD')
      await this.requireCleanForSwitch(dir, oid)
      await git.writeRef({ fs: this.fs, dir, ref: `refs/heads/${name}`, value: oid, force: true })
      await this.checkoutBranch(dir, name)
      await this.logHead(dir, `checkout: moving from ${from} to ${name}`)
      // starting from a remote branch sets it as the upstream, like git
      let track = ''
      if (start && (await git.resolveRef({ fs: this.fs, dir, ref: `refs/remotes/${start}` }).then(() => true).catch(() => false))) {
        const [remote, ...rest] = start.split('/')
        await git.setConfig({ fs: this.fs, dir, path: `branch.${name}.remote`, value: remote })
        await git.setConfig({ fs: this.fs, dir, path: `branch.${name}.merge`, value: `refs/heads/${rest.join('/')}` })
        track = `branch '${name}' set up to track '${start}'.\n`
      }
      return `${track}Switched to${exists ? ' and reset' : ' a new'} branch '${name}'\n`
    }
    if (!exists) {
      // DWIM: create a local branch that tracks origin/<name>
      for (const r of await git.listRemotes({ fs: this.fs, dir })) {
        const oid = await this.resolve(dir, `${r.remote}/${name}`).catch(() => null)
        if (oid) {
          await this.requireCleanForSwitch(dir, oid)
          await git.writeRef({ fs: this.fs, dir, ref: `refs/heads/${name}`, value: oid })
          await git.setConfig({ fs: this.fs, dir, path: `branch.${name}.remote`, value: r.remote })
          await git.setConfig({ fs: this.fs, dir, path: `branch.${name}.merge`, value: `refs/heads/${name}` })
          await this.checkoutBranch(dir, name)
          await this.logHead(dir, `checkout: moving from ${from} to ${name}`)
          return `branch '${name}' set up to track '${r.remote}/${name}'.\nSwitched to a new branch '${name}'\n`
        }
      }
      fail(`fatal: invalid reference: ${name}`)
    }
    if (name === (await this.branch(dir)) && !(await this.isDetached(dir))) return `Already on '${name}'\n`
    await this.refuseUsedBranch(dir, name)
    const target = await this.resolve(dir, `refs/heads/${name}`)
    await this.requireCleanForSwitch(dir, target)
    const note = await this.leavingNote(dir, target)
    await this.checkoutBranch(dir, name)
    await this.logHead(dir, `checkout: moving from ${from} to ${name}`)
    let out = note + `Switched to branch '${name}'\n`
    const up = await this.upstream(dir, name)
    if (up) {
      const upOid = await this.resolve(dir, up).catch(() => null)
      if (upOid) {
        const [ahead, behind] = await this.aheadBehind(dir, target, upOid)
        if (!ahead && !behind) out += `Your branch is up to date with '${up}'.\n`
        else if (ahead && !behind) out += `Your branch is ahead of '${up}' by ${plural(ahead, 'commit')}.\n  (use "git push" to publish your local commits)\n`
        else if (!ahead && behind) out += `Your branch is behind '${up}' by ${plural(behind, 'commit')}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)\n`
        else out += `Your branch and '${up}' have diverged,\nand have ${ahead} and ${behind} different commits each, respectively.\n  (use "git pull" if you want to integrate the remote branch with yours)\n`
      }
    }
    return out
  }

  /** the branch (or commit) HEAD was on before the last switch, for `git switch -` */
  private async previousCheckout(dir: string) {
    const s = await this.state(dir)
    for (const r of s.reflog) {
      const m = r.msg.match(/^checkout: moving from (.+) to (.+)$/)
      if (m) return m[1]
      // older BossGit reflogs said only "checkout: moving to X"
      const old = r.msg.match(/^checkout: moving to (.+)$/)
      if (old && old[1] !== (await this.branch(dir))) return old[1]
    }
    return fail('fatal: invalid reference: @{-1}')
  }

  private async gSwitch(dir: string, args: string[]) {
    const p = parseArgs(args, ['-c', '-C', '--create'])
    const create = p.get('-c', '-C', '--create')
    if (create) return this.switchTo(dir, create, true, p.pos[0], p.has('-C'))
    let name = p.pos[0] ?? fail('fatal: missing branch or commit argument')
    if (name === '-' || name === '@{-1}') name = await this.previousCheckout(dir)
    if (p.has('--detach', '-d')) {
      const oid = await this.resolve(dir, name!)
      const note = await this.detach(dir, oid, name!)
      return `${note}HEAD is now at ${short(oid)} ${subjectOf((await this.readCommit(dir, oid)).message)}\n`
    }
    const isBranch = (await git.listBranches({ fs: this.fs, dir })).includes(name!)
    if (!isBranch && (await this.resolve(dir, name!).then(() => true).catch(() => false)) && !(await this.remoteHas(dir, name!))) {
      const what = (await git.listTags({ fs: this.fs, dir })).includes(name!) ? 'tag'
        : await git.resolveRef({ fs: this.fs, dir, ref: `refs/remotes/${name}` }).then(() => true).catch(() => false) ? 'remote branch' : 'commit'
      fail(`fatal: a branch is expected, got ${what} '${name}'\n` + hint('If you want to detach HEAD at the commit, try again with the --detach option.'))
    }
    return this.switchTo(dir, name!, false)
  }
  private async remoteHas(dir: string, name: string) {
    for (const r of await git.listRemotes({ fs: this.fs, dir })) if ((await git.listBranches({ fs: this.fs, dir, remote: r.remote })).includes(name)) return true
    return false
  }

  private async gCheckout(dir: string, args: string[]) {
    const p = parseArgs(args, ['-b', '-B'])
    const create = p.get('-b', '-B')
    if (create) return this.switchTo(dir, create, true, p.pos[0], p.has('-B'))
    const dd = args.indexOf('--')
    if (dd >= 0) return this.restoreFiles(dir, args.slice(dd + 1), args.slice(0, dd).find(a => !a.startsWith('-')))
    let target = p.pos[0] ?? fail('error: you must name a branch, commit or file')
    if (target === '-' || target === '@{-1}') target = await this.previousCheckout(dir)
    const branches = await git.listBranches({ fs: this.fs, dir })
    if (branches.includes(target!) || (await this.remoteHas(dir, target!))) return this.switchTo(dir, target!, false)
    const oid = await this.resolve(dir, target!).catch(() => null)
    if (oid && p.pos.length === 1) {
      const wasDetached = await this.isDetached(dir)
      const note = await this.detach(dir, oid, target!)
      const advice = wasDetached ? '' : C.yellow(`Note: switching to '${target}'.\n\nYou are in 'detached HEAD' state. You can look around, make experimental\nchanges and commit them, and you can discard any commits you make in this\nstate without impacting any branches by switching back to a branch.\n\nIf you want to create a new branch to retain commits you create, you may\ndo so (now or later) by using -c with the switch command. Example:\n\n  git switch -c <new-branch-name>\n\nOr undo this operation with:\n\n  git switch -\n\n`)
      return note + advice + `HEAD is now at ${short(oid)} ${subjectOf((await this.readCommit(dir, oid)).message)}\n`
    }
    if (oid && p.pos.length > 1) return this.restoreFiles(dir, p.pos.slice(1), target!)
    return this.restoreFiles(dir, p.pos)
  }

  private async restoreFiles(dir: string, specs: string[], source?: string) {
    if (!specs.length) fail('fatal: you must specify path(s) to restore')
    const from = source ? await this.treeFiles(dir, await this.resolve(dir, source)) : await this.indexFiles(dir)
    for (const spec of specs) {
      const rel = this.rel(dir, spec)
      const hits = [...from.keys()].filter(f => rel === '.' || f === rel || f.startsWith(rel + '/'))
      if (!hits.length) fail(`error: pathspec '${spec}' did not match any file(s) known to git`)
      for (const f of hits) await this.writeText(dir + '/' + f, from.get(f)!)
    }
    return ''
  }

  private async gRestore(dir: string, args: string[]) {
    const p = parseArgs(args, ['--source', '-s'])
    const source = p.get('--source', '-s')
    if (p.has('--staged', '-S')) {
      const head = await this.headOid(dir)
      for (const spec of p.pos) {
        const rel = this.rel(dir, spec)
        const index = await this.indexFiles(dir)
        const hits = [...index.keys()].filter(f => rel === '.' || f === rel || f.startsWith(rel + '/'))
        const headFiles = await this.treeFiles(dir, head)
        const all = new Set([...hits, ...[...headFiles.keys()].filter(f => rel === '.' || f === rel || f.startsWith(rel + '/'))])
        if (!all.size) fail(`error: pathspec '${spec}' did not match any file(s) known to git`)
        for (const f of all) {
          if (headFiles.has(f)) await git.resetIndex({ fs: this.fs, dir, filepath: f, ref: source ? await this.resolve(dir, source) : head! })
          else await git.remove({ fs: this.fs, dir, filepath: f })
        }
      }
      if (!p.has('--worktree', '-W')) return ''
    }
    return this.restoreFiles(dir, p.pos, source)
  }

  /** git keeps where HEAD was before a merge, reset or rebase in ORIG_HEAD */
  private async setOrigHead(dir: string, oid: string) {
    await this.pfs.writeFile(`${dir}/.git/ORIG_HEAD`, oid + '\n', 'utf8')
  }

  private async gReset(dir: string, args: string[]) {
    const p = parseArgs(args)
    const mode = p.has('--hard') ? 'hard' : p.has('--soft') ? 'soft' : 'mixed'
    const head = await this.headOid(dir)
    // git reset <file>: unstage
    const first = p.pos[0]
    const firstIsRev = first ? await this.resolve(dir, first).then(() => true).catch(() => false) : false
    if (first && (!firstIsRev || p.pos.length > 1)) {
      const files = firstIsRev ? p.pos.slice(1) : p.pos
      return this.gRestore(dir, ['--staged', ...(firstIsRev ? ['--source', first] : []), ...files])
    }
    if (!head) fail("fatal: ambiguous argument 'HEAD': unknown revision or path not in the working tree.")
    const target = await this.resolve(dir, first ?? 'HEAD')
    const s = await this.state(dir)
    if (mode === 'soft' && s.conflicts.length) fail('fatal: Cannot do a soft reset in the middle of a merge.')
    // reset ends a stopped merge, cherry-pick or revert (a rebase stays, like git)
    if (mode !== 'soft' || s.op?.kind === 'merge') {
      if (s.op && s.op.kind !== 'rebase') s.op = undefined
      s.conflicts = []; s.kinds = {}; s.stages = {}; this.rerereClear(s)
      await this.saveState(dir, s)
    }
    await this.setOrigHead(dir, head!)
    await this.moveHead(dir, target)
    const files = await this.treeFiles(dir, target)
    if (mode === 'hard') await this.applyTree(dir, files, true)
    else if (mode === 'mixed') {
      const index = await this.indexFiles(dir)
      for (const f of new Set([...index.keys(), ...files.keys()])) {
        if (files.has(f)) await git.resetIndex({ fs: this.fs, dir, filepath: f, ref: target })
        else await git.remove({ fs: this.fs, dir, filepath: f })
      }
    }
    await this.logHead(dir, `reset: moving to ${first ?? 'HEAD'}`)
    if (mode === 'hard') return `HEAD is now at ${short(target)} ${subjectOf((await this.readCommit(dir, target)).message)}\n`
    if (mode === 'mixed') {
      const rows = await this.matrix(dir)
      const changed = rows.filter(([, h, w, st]) => h === 1 && st === 1 && w !== 1).map(r => `${r[2] === 0 ? 'D' : 'M'}\t${r[0]}`)
      return changed.length ? 'Unstaged changes after reset:\n' + changed.join('\n') + '\n' : ''
    }
    return ''
  }

  /* ------------------------- merging, picking, rebasing ------------------------- */

  /**
   * Three-way merge of whole trees, in memory. `log` holds the lines git
   * prints while merging ("Auto-merging f", "CONFLICT (...)").
   */
  private async computeMerge(dir: string, base: string | null, ours: string, theirs: string, oursLabel: string, theirsLabel: string): Promise<MergeResult> {
    const B = await this.treeFiles(dir, base), O = await this.treeFiles(dir, ours), T = await this.treeFiles(dir, theirs)
    return this.mergeMaps(B, O, T, oursLabel, theirsLabel)
  }
  private mergeMaps(B: Map<string, string>, O: Map<string, string>, T: Map<string, string>, oursLabel: string, theirsLabel: string): MergeResult {
    const files = new Map<string, string>()
    const conflicts: string[] = [], log: string[] = []
    const kinds: Record<string, ConflictKind> = {}
    const stages: Record<string, [string | null, string | null]> = {}
    for (const f of [...new Set([...B.keys(), ...O.keys(), ...T.keys()])].sort()) {
      const b = B.get(f), o = O.get(f), t = T.get(f)
      if (o === t) { if (o !== undefined) files.set(f, o); continue }
      if (b === o) { if (t !== undefined) files.set(f, t); continue }
      if (b === t) { if (o !== undefined) files.set(f, o); continue }
      if (o === undefined || t === undefined) {
        // changed on one side, deleted on the other: keep the changed version and stop
        const [gone, kept] = o === undefined ? [oursLabel, theirsLabel] : [theirsLabel, oursLabel]
        log.push(`CONFLICT (modify/delete): ${f} deleted in ${gone} and modified in ${kept}.  Version ${kept} of ${f} left in tree.`)
        files.set(f, (o ?? t)!)
        conflicts.push(f)
        kinds[f] = o === undefined ? 'DU' : 'UD'
        stages[f] = [o ?? null, t ?? null]
        continue
      }
      log.push(`Auto-merging ${f}`)
      const m = merge3(b ?? '', o, t, oursLabel, theirsLabel)
      files.set(f, m.text)
      if (m.conflict) {
        conflicts.push(f)
        kinds[f] = b === undefined ? 'AA' : 'UU'
        stages[f] = [o, t]
        log.push(b === undefined ? `CONFLICT (add/add): Merge conflict in ${f}` : `CONFLICT (content): Merge conflict in ${f}`)
      }
    }
    return { files, conflicts, kinds, stages, log }
  }

  /** files a merge result changes compared with the current commit */
  private touchedBy(ours: Map<string, string>, result: Map<string, string>, conflicts: string[] = []) {
    return [...new Set([...ours.keys(), ...result.keys()])].filter(f => ours.get(f) !== result.get(f) || conflicts.includes(f)).sort()
  }

  /**
   * Refuse, like git, when a merge-like command would overwrite local work:
   * a changed tracked file it needs to touch, or an untracked file in the way.
   * Changes to other files are fine and stay where they are.
   */
  private async guardTouched(dir: string, touched: string[], tail: string) {
    const rows = await this.matrix(dir)
    const set = new Set(touched)
    const dirty = rows.filter(([f, h, w, st]) => set.has(f) && !(h === 1 && w === 1 && st === 1) && !(h === 0 && st === 0)).map(r => r[0])
    if (dirty.length) fail(`error: Your local changes to the following files would be overwritten by merge:\n${dirty.map(f => '\t' + f).join('\n')}\nPlease commit your changes or stash them before you merge.\nAborting${tail}`)
    const inTheWay = rows.filter(([f, h, w, st]) => set.has(f) && h === 0 && st === 0 && w === 2).map(r => r[0])
    if (inTheWay.length) fail(`error: The following untracked working tree files would be overwritten by merge:\n${inTheWay.map(f => '\t' + f).join('\n')}\nPlease move or remove them before you merge.\nAborting${tail}`)
  }

  /** write a merge result for the touched files only; conflicted files stay unstaged */
  private async writeMerge(dir: string, result: MergeResult, touched: string[]) {
    for (const f of touched) {
      if (!result.files.has(f)) {
        await git.remove({ fs: this.fs, dir, filepath: f }).catch(() => {})
        await this.rmrf(dir + '/' + f)
        continue
      }
      // outside a sparse checkout only the index changes (a conflict is written out, like git does)
      if (!result.conflicts.includes(f) && (await this.sparseLeftOut(dir, f))) { await this.stageText(dir, f, result.files.get(f)!); continue }
      await this.writeText(dir + '/' + f, result.files.get(f)!)
      if (!result.conflicts.includes(f)) await git.add({ fs: this.fs, dir, filepath: f })
    }
    await this.pruneEmptyDirs(dir)
  }

  /** put the given files back to how they are in HEAD (used by --abort and --skip) */
  private async resetFiles(dir: string, files: string[]) {
    const head = await this.headOid(dir)
    const H = await this.treeFiles(dir, head)
    for (const f of files) {
      if (H.has(f)) {
        if (!(await this.sparseLeftOut(dir, f))) await this.writeText(dir + '/' + f, H.get(f)!)
        await git.resetIndex({ fs: this.fs, dir, filepath: f, ref: head! }).catch(() => {})
      } else {
        await git.remove({ fs: this.fs, dir, filepath: f }).catch(() => {})
        await this.rmrf(dir + '/' + f)
      }
    }
    await this.pruneEmptyDirs(dir)
  }

  /** files the stopped operation wrote, plus anything still conflicted */
  private opFiles(s: BossState) {
    return [...new Set([...(s.op?.touched ?? []), ...s.conflicts])]
  }

  private async stagedFiles(dir: string) {
    return (await this.matrix(dir)).filter(([, h, , st]) => (h === 0 && st !== 0) || (h === 1 && st !== 1)).map(r => r[0])
  }

  /** the message git writes for `git merge <name>` */
  private async mergeMessage(dir: string, name: string) {
    const into = (await this.branch(dir)) ?? 'HEAD'
    const suffix = into !== 'main' && into !== 'master' ? ` into ${into}` : ''
    if ((await git.listBranches({ fs: this.fs, dir })).includes(name)) return `Merge branch '${name}'${suffix}`
    if (await git.resolveRef({ fs: this.fs, dir, ref: `refs/remotes/${name}` }).then(() => true).catch(() => false)) return `Merge remote-tracking branch '${name}'${suffix}`
    if ((await git.listTags({ fs: this.fs, dir })).includes(name)) return `Merge tag '${name}'${suffix}`
    return `Merge commit '${name}'${suffix}`
  }

  private async gMerge(dir: string, args: string[]) {
    const p = parseArgs(args, ['-m'])
    const s = await this.state(dir)
    if (p.has('--abort')) {
      if (s.op?.kind !== 'merge') fail('fatal: There is no merge to abort (MERGE_HEAD missing).')
      const files = this.opFiles(s)
      s.op = undefined; s.conflicts = []; s.kinds = {}; s.stages = {}; this.rerereClear(s); await this.saveState(dir, s)
      await this.resetFiles(dir, files)
      return ''
    }
    if (p.has('--continue')) {
      if (s.op?.kind !== 'merge') fail('fatal: There is no merge in progress (MERGE_HEAD missing).')
      return this.gCommit(dir, [])
    }
    if (s.conflicts.length) this.unmergedError('Merging', s.conflicts, 'Exiting because of an unresolved conflict.')
    if (s.op?.kind === 'merge') fail('fatal: You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.')
    const branch = await this.branch(dir)
    const name = p.pos[0] ?? (branch ? await this.upstream(dir, branch) : undefined) ?? fail('fatal: No remote for the current branch.')
    const theirs = await this.resolve(dir, name!).catch(() => fail(`merge: ${name} - not something we can merge`))
    const ours = await this.headOid(dir)
    if (!ours) fail('fatal: your current branch has no commits yet')
    if (await this.isAncestor(dir, theirs, ours!)) return 'Already up to date.\n'
    const O = await this.treeFiles(dir, ours!)
    const squash = p.has('--squash')
    if (!squash) await this.setOrigHead(dir, ours!)
    if (!p.has('--no-ff') && (await this.isAncestor(dir, ours!, theirs))) {
      // fast-forward: only the files that differ between the two commits change
      const T = await this.treeFiles(dir, theirs)
      const touched = this.touchedBy(O, T)
      const head = `Updating ${short(ours!)}..${short(theirs)}\n`
      try { await this.guardTouched(dir, touched, '') } catch (e: any) { throw new UserError(head + e.message) }
      await this.writeMerge(dir, { files: T, conflicts: [], kinds: {}, log: [] }, touched)
      if (squash) return head + 'Fast-forward\nSquash commit -- not updating HEAD\n' + this.statText(O, T, true)
      await this.moveHead(dir, theirs)
      await this.logHead(dir, `merge ${name}: Fast-forward`)
      return head + 'Fast-forward\n' + this.statText(O, T, true)
    }
    if (p.has('--ff-only')) fail('fatal: Not possible to fast-forward, aborting.')
    const staged = await this.stagedFiles(dir)
    if (staged.length) fail(`error: Your local changes to the following files would be overwritten by merge:\n${staged.map(f => '  ' + f).join('\n')}\nMerge with strategy ort failed.`)
    const base = (await git.findMergeBase({ fs: this.fs, dir, oids: [ours!, theirs] }))[0] ?? null
    const result = await this.computeMerge(dir, base, ours!, theirs, 'HEAD', name!)
    const touched = this.touchedBy(O, result.files, result.conflicts)
    await this.guardTouched(dir, touched, '')
    await this.writeMerge(dir, result, touched)
    const msg = p.get('-m') ?? await this.mergeMessage(dir, name!)
    const log = result.log.map(l => l.startsWith('CONFLICT') ? C.red(l) : l).join('\n') + (result.log.length ? '\n' : '')
    if (squash) {
      s.conflicts = result.conflicts; s.kinds = result.kinds; s.stages = result.stages; this.rerereClear(s); await this.saveState(dir, s)
      return log + 'Squash commit -- not updating HEAD\n' + (result.conflicts.length ? (await this.rerereRecord(dir)) + 'Automatic merge failed; fix conflicts and then commit the result.\n' : 'Automatic merge went well; stopped before committing as requested\n')
    }
    s.op = { kind: 'merge', msg, theirs, touched }
    s.conflicts = result.conflicts
    s.kinds = result.kinds; s.stages = result.stages
    this.rerereClear(s)
    await this.saveState(dir, s)
    if (result.conflicts.length) return log + (await this.rerereRecord(dir)) + 'Automatic merge failed; fix conflicts and then commit the result.\n'
    const me = await this.author(dir)
    await this.doCommit(dir, { message: msg, author: me, committer: me, parent: [ours!, theirs] })
    s.op = undefined; await this.saveState(dir, s)
    await this.logHead(dir, `merge ${name}: Merge made by the 'ort' strategy.`)
    return log + `Merge made by the 'ort' strategy.\n` + this.statText(O, result.files, true)
  }

  /** commit ids named on a cherry-pick/revert line; A..B means the commits after A up to B */
  private async pickList(dir: string, revs: string[]) {
    const out: string[] = []
    for (const rev of revs) {
      if (!rev.includes('..')) { out.push(await this.resolve(dir, rev).catch(() => fail(`fatal: bad revision '${rev}'`))); continue }
      const [a, b] = rev.split('..')
      const exclude = new Set((await this.commitsFrom(dir, [await this.resolve(dir, a || 'HEAD')])).map(x => x.oid))
      out.push(...(await this.commitsFrom(dir, [await this.resolve(dir, b || 'HEAD')])).filter(x => !exclude.has(x.oid)).map(x => x.oid).reverse())
    }
    return out
  }

  /** the message git writes for a revert ("Reapply" when reverting a revert, like git 2.43+) */
  private revertMessage(oid: string, subject: string) {
    const inner = subject.match(/^Revert "(.*)"$/)?.[1]
    return `${inner !== undefined ? `Reapply "${inner}"` : `Revert "${subject}"`}\n\nThis reverts commit ${oid}.`
  }

  private async gPick(dir: string, args: string[], kind: 'cherry-pick' | 'revert') {
    const p = parseArgs(args, ['-m', '--mainline'])
    const s = await this.state(dir)
    if (p.has('--abort', '--quit', '--skip', '--continue') && s.op?.kind !== kind)
      fail(`error: no cherry-pick or revert in progress\nfatal: ${kind} failed`)
    if (p.has('--abort', '--quit')) {
      const files = this.opFiles(s)
      s.op = undefined; s.conflicts = []; s.kinds = {}; s.stages = {}; this.rerereClear(s); await this.saveState(dir, s)
      if (p.has('--abort')) await this.resetFiles(dir, files)
      return ''
    }
    let todo: string[]
    let out = ''
    if (p.has('--continue', '--skip')) {
      const op = s.op!
      todo = op.todo ?? []
      if (p.has('--skip')) await this.resetFiles(dir, this.opFiles(s))
      else {
        if (s.conflicts.length) this.unmergedError('Committing', s.conflicts, 'Exiting because of an unresolved conflict.')
        out += await this.gCommit(dir, [])
      }
      const now = await this.state(dir)
      now.op = undefined; now.conflicts = []; now.kinds = {}; now.stages = {}; await this.saveState(dir, now)
    } else {
      if (s.conflicts.length) this.unmergedError(kind === 'revert' ? 'Reverting' : 'Cherry-picking', s.conflicts, `${kind} failed`)
      if (s.op) fail(`error: ${kind} is already in progress\n` + hint(`try "git ${kind} (--continue | --abort | --quit)"`) + `\nfatal: ${kind} failed`)
      if (!p.pos.length) fail(`usage: git ${kind} <commit>...`)
      todo = await this.pickList(dir, p.pos)
    }
    while (todo.length) {
      const oid = todo.shift()!
      const c = await this.readCommit(dir, oid)
      if (c.parent.length > 1 && !p.get('-m', '--mainline')) fail(`error: commit ${oid} is a merge but no -m option was given.\nfatal: ${kind} failed`)
      const parent = c.parent[Number(p.get('-m', '--mainline') ?? 1) - 1] ?? null
      const head = (await this.headOid(dir))!
      const subject = subjectOf(c.message)
      const label = `${short(oid)} (${subject})`
      const result = kind === 'revert'
        ? await this.computeMerge(dir, oid, head, parent ?? oid, 'HEAD', `parent of ${label}`)
        : await this.computeMerge(dir, parent, head, oid, 'HEAD', label)
      const H = await this.treeFiles(dir, head)
      const touched = this.touchedBy(H, result.files, result.conflicts)
      await this.guardTouched(dir, touched, `\nfatal: ${kind} failed`)
      await this.writeMerge(dir, result, touched)
      const msg = kind === 'revert' ? this.revertMessage(oid, subject) : c.message.trimEnd() + (p.has('-x') ? `\n\n(cherry picked from commit ${oid})` : '')
      out += result.log.map(l => (l.startsWith('CONFLICT') ? C.red(l) : l) + '\n').join('')
      if (result.conflicts.length) {
        s.op = { kind, msg, current: oid, todo, touched }
        s.conflicts = result.conflicts; s.kinds = result.kinds; s.stages = result.stages
        this.rerereClear(s)
        await this.saveState(dir, s)
        return out + `error: could not ${kind === 'revert' ? 'revert' : 'apply'} ${short(oid)}... ${subject}\n` +
          hint(`After resolving the conflicts, mark them with\n"git add/rm <pathspec>", then run\n"git ${kind} --continue".\nYou can instead skip this commit with "git ${kind} --skip".\nTo abort and get back to the state before "git ${kind}",\nrun "git ${kind} --abort".`) + '\n' + (await this.rerereRecord(dir))
      }
      if (!touched.length) { out += `The previous ${kind} is now empty, skipping ${short(oid)}.\n`; continue }
      const me = await this.author(dir)
      const newOid = await this.doCommit(dir, { message: msg, author: kind === 'revert' ? me : c.author, committer: me })
      await this.logHead(dir, `${kind}: ${subjectOf(msg)}`)
      out += await this.commitSummary(dir, newOid, false, true)
    }
    return out
  }

  /** what a commit changes, without line numbers: equal keys mean "the same patch" (like git's patch-id) */
  private async patchKey(dir: string, oid: string) {
    const c = await this.readCommit(dir, oid)
    const A = await this.treeFiles(dir, c.parent[0] ?? null), B = await this.treeFiles(dir, oid)
    const parts: string[] = []
    for (const f of [...new Set([...A.keys(), ...B.keys()])].sort()) {
      if (A.get(f) === B.get(f)) continue
      parts.push(f, ...unifiedHunks(A.get(f) ?? '', B.get(f) ?? '').filter(l => l[0] === '+' || l[0] === '-'))
    }
    return parts.join('\n')
  }

  private async gRebase(dir: string, args: string[]) {
    const p = parseArgs(args, ['--onto'])
    const s = await this.state(dir)
    if (p.has('--abort', '--continue', '--skip', '--quit') && s.op?.kind !== 'rebase') fail('fatal: no rebase in progress')
    if (p.has('--abort')) {
      const { branch, orig } = s.op!
      s.op = undefined; s.conflicts = []; s.kinds = {}; s.stages = {}; this.rerereClear(s); await this.saveState(dir, s)
      await git.writeRef({ fs: this.fs, dir, ref: `refs/heads/${branch}`, value: orig!, force: true })
      await this.writeText(`${dir}/.git/HEAD`, `ref: refs/heads/${branch}\n`)
      await this.applyTree(dir, await this.treeFiles(dir, orig!))
      await this.logHead(dir, `rebase (abort): returning to refs/heads/${branch}`)
      return ''
    }
    if (p.has('--continue', '--skip')) {
      let out = ''
      if (p.has('--skip')) {
        await this.resetFiles(dir, this.opFiles(s))
        s.conflicts = []; s.kinds = {}; s.stages = {}; await this.saveState(dir, s)
      } else {
        if (s.conflicts.length) fail(s.conflicts.map(c => `${c}: needs merge`).join('\n') + '\nYou must edit all merge conflicts and then\nmark them as resolved using git add')
        out += await this.rerereResolve(dir, s)
        if ((await this.stagedFiles(dir)).length) {
          const me = await this.author(dir)
          const author = s.op!.current ? (await this.readCommit(dir, s.op!.current)).author : me
          const oid = await this.doCommit(dir, { message: s.op!.msg, author, committer: me })
          await this.logHead(dir, `rebase (continue): ${subjectOf(s.op!.msg)}`)
          out += await this.commitSummary(dir, oid, false, false)
        }
      }
      return out + await this.rebaseSteps(dir, await this.state(dir))
    }
    if (p.has('-i', '--interactive')) fail(C.yellow('Interactive rebase opens a text editor, which BossGit does not have yet.') + '\nIn the lesson on interactive rebase you will use the visual rebase planner instead.')
    if (s.op) fail(`fatal: It seems that there is already a ${s.op.kind} in progress.`)
    // git rebase <upstream> <branch> switches to <branch> first
    if (p.pos[1]) await this.switchTo(dir, p.pos[1], false)
    const branch = await this.branch(dir)
    if (!branch || (await this.isDetached(dir))) fail('fatal: You are not currently on a branch.')
    const upstreamName = p.pos[0] ?? (await this.upstream(dir, branch!)) ?? fail('There is no tracking information for the current branch.\nPlease specify which branch you want to rebase against.\nSee git-rebase(1) for details.\n\n    git rebase \'<branch>\'')
    const rows = await this.matrix(dir)
    const unstaged = rows.some(([, h, w, st]) => (h === 1 || st !== 0) && ((st === 1 && w !== 1) || st === 3 || (st === 2 && w === 0)))
    if (unstaged) fail('error: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.')
    if ((await this.stagedFiles(dir)).length) fail('error: cannot rebase: Your index contains uncommitted changes.\nerror: Please commit or stash them.')
    const head = (await this.headOid(dir))!
    const upstream = await this.resolve(dir, upstreamName!).catch(() => fail(`fatal: invalid upstream '${upstreamName}'`))
    const onto = p.get('--onto') ? await this.resolve(dir, p.get('--onto')!) : upstream
    if (!p.get('--onto') && (await this.isAncestor(dir, upstream, head))) return `Current branch ${branch} is up to date.\n`
    const upstreamSide = await this.commitsFrom(dir, [upstream])
    const exclude = new Set(upstreamSide.map(x => x.oid))
    const mine = (await this.commitsFrom(dir, [head])).filter(x => !exclude.has(x.oid) && x.commit.parent.length < 2).map(x => x.oid).reverse()
    // like git, drop commits whose change is already upstream (for example cherry-picked there)
    const headSide = new Set((await this.commitsFrom(dir, [head])).map(x => x.oid))
    const upstreamKeys = new Set<string>()
    for (const x of upstreamSide) if (!headSide.has(x.oid) && x.commit.parent.length < 2) upstreamKeys.add(await this.patchKey(dir, x.oid))
    let out = ''
    const todo: string[] = []
    for (const oid of mine) {
      if (upstreamKeys.has(await this.patchKey(dir, oid))) out += C.yellow(`warning: skipped previously applied commit ${short(oid)}`) + '\n'
      else todo.push(oid)
    }
    if (todo.length < mine.length) out += hint('use --reapply-cherry-picks to include skipped commits') + '\n'
    await this.setOrigHead(dir, head)
    s.op = { kind: 'rebase', msg: '', branch: branch!, orig: head, onto, todo, done: [] }
    await this.saveState(dir, s)
    await git.writeRef({ fs: this.fs, dir, ref: 'HEAD', value: onto, force: true })
    await this.applyTree(dir, await this.treeFiles(dir, onto))
    await this.logHead(dir, `rebase (start): checkout ${p.get('--onto') ?? upstreamName}`)
    return out + await this.rebaseSteps(dir, await this.state(dir))
  }

  private async rebaseSteps(dir: string, s: BossState): Promise<string> {
    const op = s.op!
    op.done = op.done ?? []
    while (op.todo && op.todo.length) {
      const oid = op.todo.shift()!
      op.done.push(oid)
      const c = await this.readCommit(dir, oid)
      const subject = subjectOf(c.message)
      const head = (await this.headOid(dir))!
      const result = await this.computeMerge(dir, c.parent[0] ?? null, head, oid, 'HEAD', `${short(oid)} (${subject})`)
      const touched = this.touchedBy(await this.treeFiles(dir, head), result.files, result.conflicts)
      await this.writeMerge(dir, result, touched)
      op.msg = c.message.trimEnd(); op.current = oid; op.touched = touched
      if (result.conflicts.length) {
        s.conflicts = result.conflicts; s.kinds = result.kinds; s.stages = result.stages
        this.rerereClear(s)
        await this.saveState(dir, s)
        return result.log.map(l => (l.startsWith('CONFLICT') ? C.red(l) : l) + '\n').join('') +
          `error: could not apply ${short(oid)}... ${subject}\n` +
          hint(`Resolve all conflicts manually, mark them as resolved with\n"git add/rm <conflicted_files>", then run "git rebase --continue".\nYou can instead skip this commit: run "git rebase --skip".\nTo abort and get back to the state before "git rebase", run "git rebase --abort".`) +
          '\n' + (await this.rerereRecord(dir)) + `Could not apply ${short(oid)}... # ${subject}\n`
      }
      // a commit that changes nothing any more is dropped, like git does
      if (touched.length) {
        const committer = await this.author(dir)
        await this.doCommit(dir, { message: op.msg, author: c.author, committer })
        await this.logHead(dir, `rebase (pick): ${subject}`)
      }
      s.reflog = (await this.state(dir)).reflog
      await this.saveState(dir, s)
    }
    const head = (await this.headOid(dir))!
    await git.writeRef({ fs: this.fs, dir, ref: `refs/heads/${op.branch}`, value: head, force: true })
    await this.writeText(`${dir}/.git/HEAD`, `ref: refs/heads/${op.branch}\n`)
    s.op = undefined; s.conflicts = []; s.kinds = {}; s.stages = {}; this.rerereClear(s)
    s.reflog = (await this.state(dir)).reflog
    await this.saveState(dir, s)
    await this.logHead(dir, `rebase (finish): returning to refs/heads/${op.branch}`)
    return `Successfully rebased and updated refs/heads/${op.branch}.\n`
  }

  /** store a set of files as blobs and trees; returns the root tree id */
  private async writeFilesTree(dir: string, files: Map<string, string>): Promise<string> {
    type Node = Map<string, Node | string>
    const root: Node = new Map()
    for (const [path, text] of files) {
      const parts = path.split('/')
      let n = root
      for (const d of parts.slice(0, -1)) { if (!n.has(d)) n.set(d, new Map()); n = n.get(d) as Node }
      n.set(parts[parts.length - 1], text)
    }
    const write = async (n: Node): Promise<string> => {
      const tree = []
      for (const [path, v] of n) {
        if (typeof v === 'string') tree.push({ mode: '100644', path, type: 'blob' as const, oid: await git.writeBlob({ fs: this.fs, dir, blob: new TextEncoder().encode(v) }) })
        else tree.push({ mode: '040000', path, type: 'tree' as const, oid: await write(v) })
      }
      return git.writeTree({ fs: this.fs, dir, tree })
    }
    return write(root)
  }

  private async gStash(dir: string, args: string[]) {
    const [sub = 'push', ...rest] = args
    const s = await this.state(dir)
    const p = parseArgs(sub.startsWith('-') ? args : rest, ['-m', '--message'])
    const head = await this.headOid(dir)
    if (sub === 'list') return s.stash.map((x, i) => `stash@{${i}}: ${x.msg}`).join('\n') + (s.stash.length ? '\n' : '')
    if (sub === 'clear') { s.stash = []; await this.saveState(dir, s); return '' }
    if (sub === 'pop' || sub === 'apply' || sub === 'drop' || sub === 'show') {
      if (!s.stash.length) fail('No stash entries found.')
      const ref = p.pos[0]
      const n = ref === undefined ? 0 : Number(ref.match(/\{(\d+)\}/)?.[1] ?? ref)
      const entry = s.stash[n] ?? fail(`error: ${ref} is not a valid reference`)
      // git names the entry the way you did: no name means refs/stash@{0}
      const dropped = `Dropped ${ref === undefined ? 'refs/stash@{0}' : `stash@{${n}}`} (${entry!.oid ?? '0000000'})\n`
      const B = await this.treeFiles(dir, entry!.base)
      const T = new Map(B)
      for (const [f, text] of Object.entries(entry!.files)) { if (text === null) T.delete(f); else T.set(f, text) }
      if (sub === 'show') return p.has('-p', '--patch') ? this.mapDiff(B, T) : this.statText(B, T, true, false)
      if (sub === 'drop') { s.stash.splice(n, 1); await this.saveState(dir, s); return dropped }
      // apply = a three-way merge of the stashed change onto the current commit
      const O = await this.treeFiles(dir, head)
      const result = this.mergeMaps(B, O, T, 'Updated upstream', 'Stashed changes')
      const touched = this.touchedBy(O, result.files, result.conflicts)
      await this.guardTouched(dir, touched, '\nThe stash entry is kept in case you need it again.')
      const added = new Set(entry!.added ?? [])
      for (const f of touched) {
        // the stash comes back as unstaged changes; only new files go back into the index
        if (!result.files.has(f)) { await this.rmrf(dir + '/' + f); continue }
        await this.writeText(dir + '/' + f, result.files.get(f)!)
        if (added.has(f) && !result.conflicts.includes(f)) await git.add({ fs: this.fs, dir, filepath: f })
      }
      if (result.conflicts.length) {
        s.conflicts = result.conflicts; s.kinds = result.kinds; s.stages = result.stages; await this.saveState(dir, s)
        return result.log.map(l => (l.startsWith('CONFLICT') ? C.red(l) : l) + '\n').join('') + (await this.gStatus(dir, [])) + 'The stash entry is kept in case you need it again.\n'
      }
      if (sub === 'pop') { s.stash.splice(n, 1); await this.saveState(dir, s) }
      return result.log.join('\n') + (result.log.length ? '\n' : '') + (await this.gStatus(dir, [])) + (sub === 'pop' ? dropped : '')
    }
    if (sub !== 'push' && sub !== 'save' && !sub.startsWith('-')) fail(`error: unknown subcommand: ${sub}`)
    if (!head) return fail('You do not have the initial commit yet')
    const rows = await this.matrix(dir)
    const includeUntracked = p.has('-u', '--include-untracked', '--all', '-a')
    const only = sub === 'save' ? [] : p.pos.map(x => this.rel(dir, x))
    const files: Record<string, string | null> = {}
    const added: string[] = []
    for (const [f, h, w, st] of rows) {
      if (only.length && !only.some(o => o === '.' || f === o || f.startsWith(o + '/'))) continue
      const tracked = h === 1 || st !== 0
      if (!tracked && !includeUntracked) continue
      if (h === 1 && w === 1 && st === 1) continue
      files[f] = w === 0 ? null : await this.readText(dir + '/' + f)
      if (h === 0 && st !== 0) added.push(f)
    }
    if (!Object.keys(files).length) return 'No local changes to save\n'
    const b = (await this.isDetached(dir)) ? '(no branch)' : (await this.branch(dir)) ?? '(no branch)'
    const c = await this.readCommit(dir, head)
    const text = sub === 'save' ? p.pos.join(' ') : p.get('-m', '--message')
    const msg = text ? `On ${b}: ${text}` : `WIP on ${b}: ${short(head)} ${subjectOf(c.message)}`
    // a real commit object, so the stash has an id like in git
    const H = await this.treeFiles(dir, head)
    const W = new Map(H)
    for (const [f, t] of Object.entries(files)) { if (t === null) W.delete(f); else W.set(f, t) }
    const me = await this.author(dir)
    const oid = await git.writeCommit({ fs: this.fs, dir, commit: { tree: await this.writeFilesTree(dir, W), parent: [head], author: me, committer: me, message: msg + '\n' } })
    s.stash.unshift({ msg, base: head, files, added, oid })
    await this.saveState(dir, s)
    await this.resetFiles(dir, Object.keys(files))
    await this.logHead(dir, 'reset: moving to HEAD')
    return `Saved working directory and index state ${msg}\n`
  }

  private async gTag(dir: string, args: string[]) {
    const p = parseArgs(args, ['-m'])
    if (p.has('-d', '--delete')) {
      let out = ''
      for (const t of p.pos) {
        const oid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/tags/${t}` }).catch(() => fail(out + `error: tag '${t}' not found.`))
        await git.deleteTag({ fs: this.fs, dir, ref: t })
        out += `Deleted tag '${t}' (was ${short(oid)})\n`
      }
      return out
    }
    if (!p.pos.length || p.has('-l', '--list')) {
      // git tag -l "v1.*": a simple * pattern
      const pat = p.pos[0] ? new RegExp('^' + p.pos[0].replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$') : null
      const tags = (await git.listTags({ fs: this.fs, dir })).filter(t => !pat || pat.test(t)).sort()
      if (p.has('-n')) {
        // -n: the first line of the tag message (or of the commit, for a lightweight tag)
        const lines: string[] = []
        for (const t of tags) {
          const ann = await this.annotatedTag(dir, t)
          const text = ann ? ann.tag.message : (await this.readCommit(dir, await this.resolve(dir, t))).message
          lines.push(`${t.padEnd(15)} ${subjectOf(text.trim())}`)
        }
        return lines.map(l => l + '\n').join('')
      }
      return tags.length ? tags.join('\n') + '\n' : ''
    }
    const [name, rev] = p.pos
    if ((await git.listTags({ fs: this.fs, dir })).includes(name)) fail(`fatal: tag '${name}' already exists`)
    const oid = await this.resolve(dir, rev ?? 'HEAD').catch(() => fail(`fatal: Failed to resolve '${rev}' as a valid ref.`))
    if (p.has('-a') || p.get('-m')) {
      const tagger = await this.author(dir)
      await git.annotatedTag({ fs: this.fs, dir, ref: name, object: oid, message: p.get('-m') ?? name, tagger })
    } else await git.tag({ fs: this.fs, dir, ref: name, object: oid })
    return ''
  }

  private async gReflog(dir: string, args: string[]) {
    const s = await this.state(dir)
    const deco = await this.decorations(dir)
    const n = Number(parseArgs(args, ['-n']).get('-n') ?? args.find(a => /^-\d+$/.test(a))?.slice(1) ?? s.reflog.length)
    return s.reflog.slice(0, n).map((r, i) => {
      const d = deco.get(r.oid)
      return `${C.yellow(short(r.oid))}${d ? ' ' + C.yellow('(') + d.join(C.yellow(', ')) + C.yellow(')') : ''} HEAD@{${i}}: ${r.msg}`
    }).join('\n') + '\n'
  }

  private async gBlame(dir: string, args: string[]) {
    const file = this.rel(dir, args.find(a => !a.startsWith('-')) ?? fail('usage: git blame <file>'))
    const head = (await this.headOid(dir))!
    const list = (await this.commitsFrom(dir, [head])).filter(x => x.commit.parent.length < 2)
    const lines = (await this.treeFiles(dir, head)).get(file)?.split('\n') ?? fail(`fatal: no such path '${file}' in HEAD`)
    if (lines![lines!.length - 1] === '') lines!.pop()
    const out: string[] = []
    // a line belongs to the oldest commit in a first-parent walk that still has it unchanged
    for (let i = 0; i < lines!.length; i++) {
      let owner = list[0]
      for (const x of list) {
        const text = (await this.treeFiles(dir, x.oid)).get(file)
        if (text !== undefined && text.split('\n').includes(lines![i])) owner = x
        else break
      }
      const d = new Date(owner.commit.author.timestamp * 1000).toISOString().slice(0, 10)
      out.push(`${C.yellow(short(owner.oid))} (${owner.commit.author.name.padEnd(10).slice(0, 10)} ${d} ${String(i + 1).padStart(3)}) ${lines![i]}`)
    }
    return out.join('\n') + '\n'
  }

  private async gCatFile(dir: string, args: string[]) {
    const p = parseArgs(args)
    const rev = p.pos[p.pos.length - 1] ?? fail('usage: git cat-file (-t | -s | -e | -p | <type>) <object>')
    const oid = await this.resolveObject(dir, rev).catch(() => fail(`fatal: Not a valid object name ${rev}`))
    const o = await git.readObject({ fs: this.fs, dir, oid: oid!, format: 'parsed' })
    if (p.has('-e')) return ''
    if (p.has('-t')) return o.type + '\n'
    if (p.has('-s')) return String(((await git.readObject({ fs: this.fs, dir, oid: oid!, format: 'content' })).object as Uint8Array).length) + '\n'
    if (o.type === 'blob') return new TextDecoder().decode(o.object as Uint8Array)
    if (o.type === 'tree') return (o.object as any[]).map(e => `${e.mode.padStart(6, '0')} ${e.type} ${e.oid}\t${e.path}`).join('\n') + '\n'
    const who = (w: any) => `${w.name} <${w.email}> ${w.timestamp} ${tz(w.timezoneOffset)}`
    if (o.type === 'commit') {
      const c = o.object as any
      return [`tree ${c.tree}`, ...c.parent.map((x: string) => `parent ${x}`), `author ${who(c.author)}`, `committer ${who(c.committer)}`, '', c.message.trimEnd()].join('\n') + '\n'
    }
    const t = o.object as any
    return [`object ${t.object}`, `type ${t.type}`, `tag ${t.tag}`, `tagger ${who(t.tagger)}`, '', t.message.trimEnd()].join('\n') + '\n'
  }

  private async gShortlog(dir: string) {
    const head = await this.headOid(dir)
    if (!head) return ''
    const by = new Map<string, string[]>()
    for (const { commit } of await this.commitsFrom(dir, [head])) {
      const k = commit.author.name
      if (!by.has(k)) by.set(k, [])
      by.get(k)!.push(commit.message.split('\n')[0])
    }
    return [...by].map(([n, msgs]) => `${n} (${msgs.length}):\n${msgs.map(m => '      ' + m).join('\n')}\n`).join('\n')
  }

  /* -------------------------------- remotes ------------------------------ */
  // A "remote" is a bare repository stored in this same browser, at
  // /.bossgit/remotes/<name>. Objects are copied between repositories.

  private remotePath(url: string) {
    const slug = url.replace(/^[a-z]+:\/\//, '').replace(/^git@/, '').replace(/\.git$/, '').replace(/[^A-Za-z0-9._-]+/g, '-')
    return `${REMOTES}/${slug}.git`
  }
  private async remoteUrl(dir: string, name: string) {
    const r = (await git.listRemotes({ fs: this.fs, dir })).find(x => x.remote === name)
    return r?.url
  }
  private async upstream(dir: string, branch: string) {
    const remote = await this.getConfig(dir, `branch.${branch}.remote`)
    const merge = await this.getConfig(dir, `branch.${branch}.merge`)
    if (!remote || !merge) return undefined
    return `${remote}/${merge.replace('refs/heads/', '')}`
  }
  private async ensureRemoteRepo(url: string, create: boolean) {
    const path = this.remotePath(url)
    if (!(await this.isDir(path))) {
      if (!create) fail(`fatal: repository '${url}' not found`)
      await this.mkdirp(path)
      await git.init({ fs: this.fs, dir: path, gitdir: path, bare: true, defaultBranch: 'main' })
    }
    return path
  }

  private async gRemote(dir: string, args: string[]) {
    const [sub, ...rest] = args
    if (!sub || sub === '-v') {
      const list = await git.listRemotes({ fs: this.fs, dir })
      if (sub === '-v') return list.map(r => `${r.remote}\t${r.url} (fetch)\n${r.remote}\t${r.url} (push)`).join('\n') + (list.length ? '\n' : '')
      return list.map(r => r.remote).join('\n') + (list.length ? '\n' : '')
    }
    if (sub === 'add') {
      const [name, url] = rest
      if (!name || !url) fail('usage: git remote add <name> <url>')
      if (await this.remoteUrl(dir, name)) fail(`error: remote ${name} already exists.`)
      await git.addRemote({ fs: this.fs, dir, remote: name, url })
      return ''
    }
    if (sub === 'remove' || sub === 'rm') { await git.deleteRemote({ fs: this.fs, dir, remote: rest[0] }); return '' }
    if (sub === 'rename') {
      const url = (await this.remoteUrl(dir, rest[0])) ?? fail(`error: No such remote: '${rest[0]}'`)
      await git.deleteRemote({ fs: this.fs, dir, remote: rest[0] })
      await git.addRemote({ fs: this.fs, dir, remote: rest[1], url: url! })
      return ''
    }
    if (sub === 'get-url') return ((await this.remoteUrl(dir, rest[0])) ?? fail(`error: No such remote '${rest[0]}'`)) + '\n'
    if (sub === 'set-url') { await git.addRemote({ fs: this.fs, dir, remote: rest[0], url: rest[1], force: true }); return '' }
    return fail(`error: unknown subcommand: ${sub}`)
  }

  private async gPush(dir: string, args: string[]) {
    const p = parseArgs(args)
    // --force-with-lease only overwrites the remote branch if it is still where
    // our remote-tracking branch says it is (what we last fetched)
    const lease = p.has('--force-with-lease') && !p.has('-f', '--force')
    const force = p.has('-f', '--force', '--force-with-lease')
    const branch = await this.branch(dir)
    let [remote, refspec] = p.pos
    if (!remote) {
      const up = branch ? await this.getConfig(dir, `branch.${branch}.remote`) : undefined
      if (!up) {
        const remotes = await git.listRemotes({ fs: this.fs, dir })
        if (!remotes.length) fail('fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>\n\nTo push to multiple remotes at once, configure a remote group using\n\n    git config remotes.<groupname> "<remote1> <remote2>"\n\nand then push using the group name\n\n    git push <groupname>')
        fail(`fatal: The current branch ${branch} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream ${remotes[0].remote} ${branch}\n\nTo have this happen automatically for branches without a tracking\nupstream, see 'push.autoSetupRemote' in 'git help config'.\n`)
      }
      remote = up!
    }
    const url = (await this.remoteUrl(dir, remote)) ?? fail(`fatal: '${remote}' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.`)
    const created = !(await this.isDir(this.remotePath(url!)))
    const rdir = await this.ensureRemoteRepo(url!, true)
    const out: string[] = []
    if (created) out.push(C.dim(`(BossGit made a pretend GitHub repository for ${url})`))
    out.push(`To ${url}`)
    if (p.has('--delete', '-d')) {
      const name = refspec ?? fail('fatal: --delete needs a branch name')
      await git.deleteRef({ fs: this.fs, gitdir: rdir, ref: `refs/heads/${name}` }).catch(() => fail(`error: unable to delete '${name}': remote ref does not exist`))
      await git.deleteRef({ fs: this.fs, dir, ref: `refs/remotes/${remote}/${name}` }).catch(() => {})
      out.push(` - [deleted]         ${name}`)
      return out.join('\n') + '\n'
    }
    let refs: [string, string][] = []
    if (p.has('--tags')) {
      await this.copyTree(dir + '/.git/objects', rdir + '/objects')
      for (const t of await git.listTags({ fs: this.fs, dir })) {
        const oid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/tags/${t}` })
        await git.writeRef({ fs: this.fs, gitdir: rdir, ref: `refs/tags/${t}`, value: oid, force: true })
        out.push(` * [new tag]         ${t} -> ${t}`)
      }
      return out.join('\n') + '\n'
    }
    if (p.has('--all')) refs = (await git.listBranches({ fs: this.fs, dir })).map(b => [b, b])
    else {
      const spec = refspec ?? branch ?? fail('fatal: You are not currently on a branch.')
      const [src, dst] = spec!.includes(':') ? spec!.split(':') : [spec!, spec!]
      refs = [[src, dst]]
    }
    await this.copyTree(dir + '/.git/objects', rdir + '/objects')
    const lines: string[] = []
    let rejected: string | null = null
    for (const [src, dst] of refs) {
      const local = await this.resolve(dir, src)
      let remoteOid: string | null = null
      try { remoteOid = await git.resolveRef({ fs: this.fs, gitdir: rdir, ref: `refs/heads/${dst}` }) } catch {}
      if (remoteOid === local) continue
      if (remoteOid && lease) {
        const seenOid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/remotes/${remote}/${dst}` }).catch(() => null)
        if (seenOid !== remoteOid) {
          lines.push(C.red(` ! [rejected]        ${src} -> ${dst} (stale info)`))
          rejected = rejected ?? ''
          continue
        }
      }
      if (remoteOid && !force) {
        // "fetch first" when we have never seen the remote's commit, else "non-fast-forward"
        const known = await git.readObject({ fs: this.fs, dir, oid: remoteOid }).then(() => true).catch(() => false)
        const seen = known && (await this.commitsFrom(dir, [local, ...(await this.allRefTips(dir))])).some(x => x.oid === remoteOid)
        if (!known || !(await this.isAncestor(dir, remoteOid, local))) {
          lines.push(C.red(` ! [rejected]        ${src} -> ${dst} (${seen ? 'non-fast-forward' : 'fetch first'})`))
          rejected = seen
            ? 'Updates were rejected because the tip of your current branch is behind\nits remote counterpart. If you want to integrate the remote changes,\nuse \'git pull\' before pushing again.'
            : 'Updates were rejected because the remote contains work that you do not\nhave locally. This is usually caused by another repository pushing to\nthe same ref. If you want to integrate the remote changes, use\n\'git pull\' before pushing again.'
          continue
        }
      }
      await git.writeRef({ fs: this.fs, gitdir: rdir, ref: `refs/heads/${dst}`, value: local, force: true })
      await git.writeRef({ fs: this.fs, dir, ref: `refs/remotes/${remote}/${dst}`, value: local, force: true })
      if (!remoteOid) lines.push(` * [new branch]      ${src} -> ${dst}`)
      else if (await this.isAncestor(dir, remoteOid, local)) lines.push(`   ${short(remoteOid)}..${short(local)}  ${src} -> ${dst}`)
      else lines.push(` + ${short(remoteOid)}...${short(local)} ${src} -> ${dst} (forced update)`)
      if (p.has('-u', '--set-upstream')) {
        await git.setConfig({ fs: this.fs, dir, path: `branch.${src}.remote`, value: remote })
        await git.setConfig({ fs: this.fs, dir, path: `branch.${src}.merge`, value: `refs/heads/${dst}` })
        lines.push(`branch '${src}' set up to track '${remote}/${dst}'.`)
      }
    }
    if (!lines.length) return [...out.slice(0, -1), 'Everything up-to-date'].join('\n') + '\n'
    out.push(...lines)
    if (rejected !== null) out.push(C.red(`error: failed to push some refs to '${url}'`), ...(rejected ? [hint(rejected + "\nSee the 'Note about fast-forwards' in 'git push --help' for details.")] : []))
    return out.join('\n') + '\n'
  }

  /** every branch, remote branch and tag tip */
  private async allRefTips(dir: string) {
    const tips: string[] = []
    for (const b of await git.listBranches({ fs: this.fs, dir })) tips.push(await this.resolve(dir, `refs/heads/${b}`))
    for (const r of await git.listRemotes({ fs: this.fs, dir })) for (const b of await git.listBranches({ fs: this.fs, dir, remote: r.remote })) { const o = await this.resolve(dir, `refs/remotes/${r.remote}/${b}`).catch(() => null); if (o) tips.push(o) }
    return tips
  }

  private async gFetch(dir: string, args: string[]) {
    const p = parseArgs(args)
    const remotes = p.has('--all') ? (await git.listRemotes({ fs: this.fs, dir })).map(r => r.remote) : [p.pos[0] ?? 'origin']
    const out: string[] = []
    for (const remote of remotes) {
      const url = (await this.remoteUrl(dir, remote)) ?? fail(`fatal: '${remote}' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.`)
      const rdir = await this.ensureRemoteRepo(url!, false)
      await this.copyTree(rdir + '/objects', dir + '/.git/objects')
      const lines: string[] = []
      const remoteBranches = await git.listBranches({ fs: this.fs, gitdir: rdir })
      for (const b of remoteBranches) {
        const oid = await git.resolveRef({ fs: this.fs, gitdir: rdir, ref: `refs/heads/${b}` })
        let old: string | null = null
        try { old = await git.resolveRef({ fs: this.fs, dir, ref: `refs/remotes/${remote}/${b}` }) } catch {}
        if (old === oid) continue
        await git.writeRef({ fs: this.fs, dir, ref: `refs/remotes/${remote}/${b}`, value: oid, force: true })
        lines.push(old ? `   ${short(old)}..${short(oid)}  ${b.padEnd(10)} -> ${remote}/${b}` : ` * [new branch]      ${b.padEnd(10)} -> ${remote}/${b}`)
      }
      // since Git 2.48 a fetch also records the remote's default branch (origin/HEAD) when it is missing
      const remoteHead = (await this.readText(rdir + '/HEAD').catch(() => '')).match(/^ref: refs\/heads\/(.+)$/m)?.[1]
      if (remoteHead && remoteBranches.includes(remoteHead) && !(await this.exists(`${dir}/.git/refs/remotes/${remote}/HEAD`))) {
        await this.writeText(`${dir}/.git/refs/remotes/${remote}/HEAD`, `ref: refs/remotes/${remote}/${remoteHead}\n`)
      }
      if (p.has('--prune', '-p')) {
        for (const b of await git.listBranches({ fs: this.fs, dir, remote })) {
          if (b !== 'HEAD' && !remoteBranches.includes(b)) { await git.deleteRef({ fs: this.fs, dir, ref: `refs/remotes/${remote}/${b}` }); lines.push(` - [deleted]         (none)     -> ${remote}/${b}`) }
        }
      }
      for (const t of await git.listTags({ fs: this.fs, gitdir: rdir })) {
        if (!(await git.listTags({ fs: this.fs, dir })).includes(t)) {
          await git.writeRef({ fs: this.fs, dir, ref: `refs/tags/${t}`, value: await git.resolveRef({ fs: this.fs, gitdir: rdir, ref: `refs/tags/${t}` }) })
          lines.push(` * [new tag]         ${t.padEnd(10)} -> ${t}`)
        }
      }
      if (lines.length) out.push(`From ${url}`, ...lines)
    }
    return out.length ? out.join('\n') + '\n' : ''
  }

  private async gPull(dir: string, args: string[]) {
    const p = parseArgs(args)
    const branch = (await this.branch(dir)) ?? fail('fatal: You are not currently on a branch.')
    let remote = p.pos[0] ?? (await this.getConfig(dir, `branch.${branch}.remote`))
    if (!remote) {
      // like git: fetch the only/origin remote first, then explain what is missing
      const remotes = (await git.listRemotes({ fs: this.fs, dir })).map(r => r.remote)
      if (!remotes.length) fail('There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\nSee git-pull(1) for details.\n\n    git pull <remote> <branch>\n\nIf you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=<remote>/<branch> ' + branch + '\n')
      const fetched = await this.gFetch(dir, [remotes.includes('origin') ? 'origin' : remotes[0]])
      fail(fetched + `There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\nSee git-pull(1) for details.\n\n    git pull <remote> <branch>\n\nIf you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=${remotes.includes('origin') ? 'origin' : remotes[0]}/<branch> ${branch}\n`)
    }
    const remoteBranch = p.pos[1] ?? (await this.getConfig(dir, `branch.${branch}.merge`))?.replace('refs/heads/', '') ?? branch
    let out = await this.gFetch(dir, [remote!])
    const target = `${remote}/${remoteBranch}`
    if (p.has('--rebase', '-r')) out += await this.gRebase(dir, [target])
    else {
      const url = await this.remoteUrl(dir, remote!)
      const into = branch !== 'main' && branch !== 'master' ? ` into ${branch}` : ''
      out += await this.gMerge(dir, [target, '-m', `Merge branch '${remoteBranch}' of ${url}${into}`, ...(p.has('--ff-only') ? ['--ff-only'] : [])])
    }
    return out
  }

  private async gClone(args: string[]) {
    const p = parseArgs(args)
    const url = p.pos[0] ?? fail('fatal: You must specify a repository to clone.')
    const name = p.pos[1] ?? basename(url!).replace(/\.git$/, '')
    const target = this.abs(name)
    if (await this.exists(target) && (await this.pfs.readdir(target)).length) fail(`fatal: destination path '${name}' already exists and is not an empty directory.`)
    const rdir = await this.ensureRemoteRepo(url!, false)
    await this.mkdirp(target)
    await git.init({ fs: this.fs, dir: target, defaultBranch: 'main' })
    await this.copyTree(rdir + '/objects', target + '/.git/objects')
    await git.addRemote({ fs: this.fs, dir: target, remote: 'origin', url: url! })
    const branches = await git.listBranches({ fs: this.fs, gitdir: rdir })
    for (const b of branches) await git.writeRef({ fs: this.fs, dir: target, ref: `refs/remotes/origin/${b}`, value: await git.resolveRef({ fs: this.fs, gitdir: rdir, ref: `refs/heads/${b}` }) })
    for (const t of await git.listTags({ fs: this.fs, gitdir: rdir })) await git.writeRef({ fs: this.fs, dir: target, ref: `refs/tags/${t}`, value: await git.resolveRef({ fs: this.fs, gitdir: rdir, ref: `refs/tags/${t}` }) })
    const def = branches.includes('main') ? 'main' : branches[0]
    let out = `Cloning into '${name}'...\n`
    if (def) {
      const oid = await git.resolveRef({ fs: this.fs, dir: target, ref: `refs/remotes/origin/${def}` })
      await git.writeRef({ fs: this.fs, dir: target, ref: `refs/heads/${def}`, value: oid })
      await this.writeText(`${target}/.git/HEAD`, `ref: refs/heads/${def}\n`)
      // origin/HEAD names the remote's default branch, like a real clone
      await this.writeText(`${target}/.git/refs/remotes/origin/HEAD`, `ref: refs/remotes/origin/${def}\n`)
      await git.setConfig({ fs: this.fs, dir: target, path: `branch.${def}.remote`, value: 'origin' })
      await git.setConfig({ fs: this.fs, dir: target, path: `branch.${def}.merge`, value: `refs/heads/${def}` })
      await git.checkout({ fs: this.fs, dir: target, ref: def, force: true })
      const prev = this.cwd
      this.cwd = target
      await this.logHead(target, `clone: from ${url}`)
      this.cwd = prev
    } else out += 'warning: You appear to have cloned an empty repository.\n'
    return out + 'done.\n'
  }

  /** a tree id from a tree id, or from anything that names a commit */
  private async resolveTree(dir: string, rev: string) {
    if (/^[0-9a-f]{40}$/.test(rev)) {
      const o = await git.readObject({ fs: this.fs, dir, oid: rev }).catch(() => undefined)
      if (o?.type === 'tree') return rev
    }
    const oid = await this.peel(dir, await this.resolveObject(dir, rev))
    const o = await git.readObject({ fs: this.fs, dir, oid })
    return o.type === 'tree' ? oid : (await git.readCommit({ fs: this.fs, dir, oid })).commit.tree
  }

  /* -------------------------------- clean and bisect --------------------- */

  private async gClean(dir: string, args: string[]) {
    const p = parseArgs(args)
    const dry = p.has('-n', '--dry-run')
    if (!dry && !p.has('-f', '--force')) fail('fatal: clean.requireForce is true and -f not given: refusing to clean')
    // -x also removes ignored files: then every file the index does not know is fair game
    let paths: string[]
    if (p.has('-x')) {
      const index = new Set(await git.listFiles({ fs: this.fs, dir }))
      const loose = (await this.walkFiles(dir)).filter(f => !index.has(f))
      paths = [...new Set(loose.map(f => {
        const parts = f.split('/')
        for (let i = 1; i < parts.length; i++) { const d = parts.slice(0, i).join('/') + '/'; if (![...index].some(t => t.startsWith(d))) return d }
        return f
      }))].sort()
    } else paths = (await this.statusData(dir)).untracked
    const only = p.pos.map(x => this.rel(dir, x))
    const out: string[] = []
    for (const f of paths) {
      if (only.length && !only.some(o => o === '.' || f === o || f.startsWith(o + '/') || f === o + '/')) continue
      // untracked folders are only removed with -d, like git
      if (f.endsWith('/') && !p.has('-d')) continue
      out.push(`${dry ? 'Would remove' : 'Removing'} ${f}`)
      if (!dry) await this.rmrf(dir + '/' + f.replace(/\/$/, ''))
    }
    return out.join('\n') + (out.length ? '\n' : '')
  }

  /* -------------------------------- rerere ------------------------------- */
  // With rerere.enabled, git remembers how you resolved a conflict
  // (.git/rr-cache/<id>/preimage and postimage) and resolves the same
  // conflict for you the next time a merge, rebase or cherry-pick hits it.

  private async rerereEnabled(dir: string) {
    const v = (await this.getConfig(dir, 'rerere.enabled'))?.toLowerCase()
    if (v !== undefined) return v === 'true' || v === 'yes' || v === 'on' || v === '1'
    return this.isDir(dir + '/.git/rr-cache')
  }

  /** after a command stopped on conflicts: reuse a recorded resolution, or record the preimage */
  private async rerereRecord(dir: string): Promise<string> {
    if (!(await this.rerereEnabled(dir))) return ''
    const s = await this.state(dir)
    const auto = (await this.getConfig(dir, 'rerere.autoUpdate'))?.toLowerCase() === 'true'
    s.rr = s.rr ?? {}; s.rrDone = s.rrDone ?? {}
    let out = ''
    for (const f of [...s.conflicts].sort()) {
      if ((s.kinds?.[f] ?? 'UU') !== 'UU' && s.kinds?.[f] !== 'AA') continue
      const text = await this.readText(dir + '/' + f).catch(() => null)
      const n = text === null ? null : normalizeConflicts(text)
      if (!n) continue
      const cache = `${dir}/.git/rr-cache/${n.id}`
      const post = await this.readText(cache + '/postimage').catch(() => null)
      if (post !== null) {
        const pre = await this.readText(cache + '/preimage').catch(() => n.normalized)
        const m = merge3(pre, post, n.normalized, '', '')
        if (m.conflict) continue
        await this.writeText(dir + '/' + f, m.text)
        s.rrDone[f] = n.id
        delete s.rr[f]
        if (auto) { await git.add({ fs: this.fs, dir, filepath: f }); this.resolved(s, f); out += `Staged '${f}' using previous resolution.\n` }
        else out += `Resolved '${f}' using previous resolution.\n`
        continue
      }
      await this.writeText(cache + '/preimage', n.normalized)
      s.rr[f] = n.id
      out += `Recorded preimage for '${f}'\n`
    }
    await this.saveState(dir, s)
    return out
  }

  /** before a commit concludes a conflict: remember how each recorded conflict was resolved */
  private async rerereResolve(dir: string, s: BossState): Promise<string> {
    if (!s.rr || !Object.keys(s.rr).length || !(await this.rerereEnabled(dir))) return ''
    let out = ''
    for (const f of Object.keys(s.rr).sort()) {
      const text = await this.readText(dir + '/' + f).catch(() => null)
      if (text === null) { delete s.rr[f]; continue }
      if (hasConflictMarkers(text)) continue
      await this.writeText(`${dir}/.git/rr-cache/${s.rr[f]}/postimage`, text)
      delete s.rr[f]
      out += `Recorded resolution for '${f}'.\n`
    }
    await this.saveState(dir, s)
    return out
  }

  /** a stopped operation ended (abort, skip, reset): its conflicts no longer wait for a resolution */
  private rerereClear(s: BossState) { s.rr = {}; s.rrDone = {} }

  private async gRerere(dir: string, args: string[]) {
    const [sub, ...rest] = args
    const s = await this.state(dir)
    const waiting = Object.keys(s.rr ?? {}).sort()
    if (!sub) return this.rerereResolve(dir, s)
    if (sub === 'status' || sub === 'remaining') return [...new Set([...waiting, ...(sub === 'remaining' ? s.conflicts : [])])].sort().map(f => f + '\n').join('')
    if (sub === 'diff') {
      let out = ''
      for (const f of waiting) {
        const pre = await this.readText(`${dir}/.git/rr-cache/${s.rr![f]}/preimage`).catch(() => '')
        const now = await this.readText(dir + '/' + f).catch(() => '')
        if (pre === now) continue
        out += C.bold(`--- a/${f}`) + '\n' + C.bold(`+++ b/${f}`) + '\n'
        for (const l of unifiedHunks(pre, now)) out += (l.startsWith('@@') ? C.cyan(l) : l[0] === '+' ? C.green(l) : l[0] === '-' ? C.red(l) : l) + '\n'
      }
      return out
    }
    if (sub === 'forget') {
      if (!rest.length) fail('usage: git rerere forget <pathspec>...')
      let out = ''
      s.rr = s.rr ?? {}; s.rrDone = s.rrDone ?? {}
      for (const spec of rest) {
        const f = this.rel(dir, spec)
        const id = s.rr[f] ?? s.rrDone[f]
        if (!id || !(await this.exists(`${dir}/.git/rr-cache/${id}/postimage`))) { out += `error: no remembered resolution for '${f}'\n`; continue }
        await this.pfs.unlink(`${dir}/.git/rr-cache/${id}/postimage`)
        s.rr[f] = id; delete s.rrDone[f]
        out += `Updated preimage for '${f}'\nForgot resolution for '${f}'\n`
      }
      await this.saveState(dir, s)
      return out
    }
    if (sub === 'clear') {
      for (const f of waiting) await this.rmrf(`${dir}/.git/rr-cache/${s.rr![f]}`)
      this.rerereClear(s); await this.saveState(dir, s)
      return ''
    }
    if (sub === 'gc') return ''
    return fail(`usage: git rerere [clear | forget <pathspec>... | diff | status | remaining | gc]`, 129)
  }

  /* -------------------------------- sparse checkout ---------------------- */
  // Cone mode, like git's default: the files in the top folder, plus every
  // folder that was listed (and the files directly inside its parents),
  // stay in the working folder. The rest stays in the index and in every
  // commit; it is just not written to disk.

  /** the folders a sparse checkout keeps, or null when sparse checkout is off */
  private async sparseDirs(dir: string): Promise<string[] | null> {
    if ((await this.getConfig(dir, 'core.sparseCheckout'))?.toLowerCase() !== 'true') return null
    return this.sparseFileDirs(dir)
  }
  /** the folders written in .git/info/sparse-checkout (cone mode) */
  private async sparseFileDirs(dir: string): Promise<string[]> {
    const lines = (await this.readText(dir + '/.git/info/sparse-checkout').catch(() => '')).split('\n').map(l => l.trim())
    // a folder kept whole is a "/x/" line without a matching "!/x/*/" line
    return lines.filter(l => /^\/.+\/$/.test(l) && !lines.includes('!' + l + '*/')).map(l => l.slice(1, -1)).sort()
  }
  private inCone(path: string, dirs: string[]) {
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
    return !parent || dirs.some(d => parent === d || parent.startsWith(d + '/') || d.startsWith(parent + '/'))
  }
  /** tracked files that a sparse checkout leaves out of the working folder */
  private async sparseSkipped(dir: string): Promise<Set<string>> {
    const dirs = await this.sparseDirs(dir)
    const out = new Set<string>()
    if (!dirs) return out
    for (const f of await git.listFiles({ fs: this.fs, dir })) if (!this.inCone(f, dirs) && !(await this.exists(dir + '/' + f))) out.add(f)
    return out
  }
  /** is this path left out by the sparse checkout and not on disk? then only the index gets it */
  private async sparseLeftOut(dir: string, f: string) {
    const dirs = await this.sparseDirs(dir)
    return !!dirs && !this.inCone(f, dirs) && !(await this.exists(dir + '/' + f))
  }
  /** put a file's text in the index without writing it to the working folder */
  private async stageText(dir: string, f: string, text: string) {
    const oid = await git.writeBlob({ fs: this.fs, dir, blob: new TextEncoder().encode(text) })
    await git.updateIndex({ fs: this.fs, dir, filepath: f, oid, add: true })
  }
  /** make the working folder match the sparse patterns (null: everything) */
  private async applySparse(dir: string, dirs: string[] | null) {
    const index = await this.indexFiles(dir)
    const rows = new Map((await git.statusMatrix({ fs: this.fs, dir })).map(r => [r[0], r]))
    const kept: string[] = []
    for (const [f, text] of index) {
      const inside = !dirs || this.inCone(f, dirs)
      const full = dir + '/' + f
      const there = await this.exists(full)
      if (inside && !there) await this.writeText(full, text)
      if (!inside && there) {
        const r = rows.get(f)
        // like git, a file with changes that are not committed stays where it is
        if (r && r[2] === r[3] && (r[1] === r[3] || r[3] === 2)) await this.rmrf(full)
        else kept.push(f)
      }
    }
    await this.pruneEmptyDirs(dir)
    return kept.length ? C.yellow(`warning: The following paths are not up to date and were left despite sparse patterns:\n${kept.map(f => '\t' + f).join('\n')}`) + '\n' : ''
  }

  private async gSparse(dir: string, args: string[]) {
    const [sub, ...rest] = args
    const usage = 'usage: git sparse-checkout (init | list | set | add | reapply | disable) [<options>]'
    if (!sub) fail('error: need a subcommand\n' + usage, 129)
    if (rest.includes('--no-cone')) fail(C.yellow('BossGit supports cone mode only (the default since Git 2.37):') + ' list folders, like\n  git sparse-checkout set src docs')
    const current = await this.sparseDirs(dir)
    // folder names as git keeps them: no ./ in front, no / at the end
    const folders = async (names: string[]) => {
      const tracked = new Set(await git.listFiles({ fs: this.fs, dir }))
      const out: string[] = []
      for (const n of names) {
        const rel = this.rel(dir, n)
        if (rel === '.') continue
        if (tracked.has(rel)) fail(`fatal: '${n}' is not a directory; to treat it as a directory anyway, rerun with --skip-checks`)
        out.push(rel)
      }
      return out
    }
    const write = async (dirs: string[]) => {
      // drop folders that are inside another listed folder
      const list = [...new Set(dirs)].sort().filter((d, _, all) => !all.some(o => o !== d && d.startsWith(o + '/')))
      const parents = new Set<string>()
      for (const d of list) { const parts = d.split('/'); for (let i = 1; i < parts.length; i++) parents.add(parts.slice(0, i).join('/')) }
      const lines = ['/*', '!/*/', ...[...parents].sort().flatMap(p => [`/${p}/`, `!/${p}/*/`]), ...list.map(d => `/${d}/`)]
      await this.writeText(dir + '/.git/info/sparse-checkout', lines.join('\n') + '\n')
      await this.setWorktreeConfig(dir, { 'core.sparseCheckout': 'true', 'core.sparseCheckoutCone': 'true', 'index.sparse': 'false' })
      return this.applySparse(dir, list)
    }
    const p = parseArgs(rest)
    switch (sub) {
      case 'init': return write(current ?? (await this.sparseFileDirs(dir)))
      case 'set': return write(await folders(p.pos))
      case 'add':
        if (!current) fail('fatal: no sparse-checkout to add to')
        return write([...current!, ...(await folders(p.pos))])
      case 'reapply':
        if (!current) fail('fatal: must be in a sparse-checkout to reapply sparsity patterns')
        return this.applySparse(dir, current)
      case 'list':
        if (!current) fail('fatal: this worktree is not sparse')
        return current!.map(d => d + '\n').join('')
      case 'disable':
        await this.setWorktreeConfig(dir, { 'core.sparseCheckout': 'false', 'core.sparseCheckoutCone': 'false', 'index.sparse': 'false' })
        return this.applySparse(dir, null)
    }
    return fail(`error: unknown subcommand: \`${sub}'\n${usage}`, 129)
  }

  /* -------------------------------- worktrees ---------------------------- */
  // A linked worktree is a second working folder for the same repository.
  // Its .git is a file pointing to <main>/.git/worktrees/<name>, where it
  // keeps its own HEAD and index; worktree-fs.ts sends everything else
  // (objects, refs, config) to the shared .git.

  /** every worktree of this repository: the main one first, then the linked ones by name */
  async worktrees(dir: string) {
    const common = await this.commonDir(dir)
    type Wt = { path: string; gitdir: string; name?: string; head: string | null; branch?: string; prunable: boolean; locked: boolean }
    const readHead = async (gitdir: string) => {
      const text = (await this.readText(gitdir + '/HEAD').catch(() => '')).trim()
      const m = text.match(/^ref: refs\/heads\/(.+)$/)
      if (!m) return { head: /^[0-9a-f]{40}$/.test(text) ? text : null }
      const head = await git.resolveRef({ fs: this.fs, gitdir: common, ref: `refs/heads/${m[1]}` }).catch(() => null)
      return { head, branch: m[1] }
    }
    const list: Wt[] = [{ path: dirname(common), gitdir: common, ...(await readHead(common)), prunable: false, locked: false }]
    const names = await this.pfs.readdir(common + '/worktrees').catch(() => [] as string[])
    for (const name of [...names].sort()) {
      const g = `${common}/worktrees/${name}`
      const dotgit = (await this.readText(g + '/gitdir').catch(() => '')).trim()
      if (!dotgit) continue
      list.push({ path: dirname(dotgit), gitdir: g, name, ...(await readHead(g)), prunable: !(await this.exists(dotgit)), locked: await this.exists(g + '/locked') })
    }
    return list
  }

  /** the other worktree that has this branch checked out (or is rebasing it), if any */
  private async branchUsedBy(dir: string, branch: string) {
    for (const wt of await this.worktrees(dir)) {
      if (wt.path === dir || wt.prunable) continue
      if (wt.branch === branch) return wt.path
      const op = JSON.parse(await this.readText(wt.gitdir + '/bossgit.json').catch(() => '{}')).op
      if (op?.kind === 'rebase' && op.branch === branch) return wt.path
    }
    return undefined
  }
  private async refuseUsedBranch(dir: string, branch: string) {
    const other = await this.branchUsedBy(dir, branch)
    if (other) fail(`fatal: '${branch}' is already used by worktree at '${other}'`)
  }

  private async gWorktree(dir: string, args: string[]) {
    const [sub, ...rest] = args
    const usage = 'usage: git worktree add [-f] [--detach] [(-b | -B) <new-branch>] <path> [<commit-ish>]\n   or: git worktree list [--porcelain]\n   or: git worktree lock [--reason <string>] <worktree>\n   or: git worktree move <worktree> <new-path>\n   or: git worktree prune [-n] [-v]\n   or: git worktree remove [-f] <worktree>\n   or: git worktree unlock <worktree>'
    const common = await this.commonDir(dir)
    const find = async (arg: string) => {
      const target = this.abs(arg)
      const all = await this.worktrees(dir)
      const wt = all.find(w => w.path === target) ?? all.find(w => w.name && w.name === arg)
      if (!wt) fail(`fatal: '${arg}' is not a working tree`)
      return { wt: wt!, main: wt === all[0] }
    }
    if (sub === 'add') {
      const p = parseArgs(rest, ['-b', '-B', '--reason'])
      const [path, commitish] = p.pos
      if (!path) fail(usage)
      const target = this.abs(path)
      const branches = await git.listBranches({ fs: this.fs, dir })
      const newBranch = p.get('-b', '-B')
      let branch: string | undefined, oid: string, prep: string
      if (newBranch) {
        prep = `Preparing worktree (new branch '${newBranch}')\n`
        if (branches.includes(newBranch) && !p.has('-B')) fail(prep + `fatal: a branch named '${newBranch}' already exists`)
        if (!/^[A-Za-z0-9._\/-]+$/.test(newBranch) || newBranch.endsWith('/') || newBranch.includes('..')) fail(`fatal: '${newBranch}' is not a valid branch name`)
        oid = await this.resolve(dir, commitish ?? 'HEAD').catch(() => fail(`fatal: invalid reference: ${commitish ?? 'HEAD'}`))
        branch = newBranch
      } else if (commitish && !p.has('--detach', '-d') && branches.includes(commitish)) {
        branch = commitish
        prep = `Preparing worktree (checking out '${branch}')\n`
        oid = await this.resolve(dir, `refs/heads/${branch}`)
      } else if (commitish || p.has('--detach', '-d')) {
        oid = await this.resolve(dir, commitish ?? 'HEAD').catch(() => fail(`fatal: invalid reference: ${commitish ?? 'HEAD'}`))
        prep = `Preparing worktree (detached HEAD ${short(oid)})\n`
      } else {
        // no branch named: use (or create) a branch named after the folder, like git
        branch = basename(target)
        if (branches.includes(branch)) { prep = `Preparing worktree (checking out '${branch}')\n`; oid = await this.resolve(dir, `refs/heads/${branch}`) }
        else { prep = `Preparing worktree (new branch '${branch}')\n`; oid = await this.resolve(dir, 'HEAD').catch(() => fail('fatal: invalid reference: HEAD')) }
      }
      if (await this.exists(target) && (!(await this.isDir(target)) || (await this.pfs.readdir(target)).length)) fail(prep + `fatal: '${path}' already exists`)
      if (branch && branches.includes(branch) && !p.has('-f', '--force')) {
        const other = (await this.worktrees(dir)).find(w => w.branch === branch && !w.prunable)
        if (other) fail(prep + `fatal: '${branch}' is already used by worktree at '${other.path}'`)
      }
      // the worktree's private folder: .git/worktrees/<name>, numbered if the name is taken
      const base = basename(target).replace(/[^A-Za-z0-9._-]/g, '-') || 'worktree'
      let name = base
      for (let i = 1; await this.exists(`${common}/worktrees/${name}`); i++) name = base + i
      const g = `${common}/worktrees/${name}`
      await this.mkdirp(target)
      await this.writeText(g + '/gitdir', target + '/.git\n')
      await this.writeText(g + '/commondir', '../..\n')
      if (branch && (newBranch || !branches.includes(branch))) await git.writeRef({ fs: this.fs, gitdir: common, ref: `refs/heads/${branch}`, value: oid!, force: true })
      await this.writeText(g + '/HEAD', branch ? `ref: refs/heads/${branch}\n` : oid! + '\n')
      await this.writeText(target + '/.git', `gitdir: ${g}\n`)
      if (p.has('--lock')) await this.writeText(g + '/locked', (p.get('--reason') ?? '') + '\n')
      // check out the files and fill the new worktree's own index
      for (const [f, text] of await this.treeFiles(dir, oid!)) {
        await this.writeText(target + '/' + f, text)
        await git.add({ fs: this.fs, dir: target, filepath: f })
      }
      await this.saveState(target, { reflog: [{ oid: oid!, msg: 'reset: moving to HEAD' }, { oid: oid!, msg: '' }], stash: [], conflicts: [] })
      return prep + `HEAD is now at ${short(oid!)} ${subjectOf((await this.readCommit(dir, oid!)).message)}\n`
    }
    if (sub === 'list') {
      const all = await this.worktrees(dir)
      if (rest.includes('--porcelain')) return all.map(w => [`worktree ${w.path}`, `HEAD ${w.head ?? '0'.repeat(40)}`, w.branch ? `branch refs/heads/${w.branch}` : 'detached', ...(w.locked ? ['locked'] : []), ...(w.prunable ? ['prunable gitdir file points to non-existent location'] : [])].join('\n') + '\n\n').join('')
      const width = Math.max(...all.map(w => w.path.length))
      return all.map(w => `${w.path.padEnd(width)} ${w.head ? C.yellow(short(w.head)) : '0000000'} ${w.branch ? `[${C.green(w.branch)}]` : '(detached HEAD)'}${w.locked ? ' locked' : ''}${w.prunable ? ' prunable' : ''}`).join('\n') + '\n'
    }
    if (sub === 'remove') {
      const p = parseArgs(rest)
      const arg = p.pos[0] ?? fail(usage)
      const { wt, main } = await find(arg!)
      if (main) fail(`fatal: '${arg}' is a main working tree`)
      const forced = rest.filter(a => a === '-f' || a === '--force').length
      if (wt.locked && forced < 2) fail(`fatal: cannot remove a locked working tree;\nuse 'remove -f -f' to override or unlock first`)
      if (!forced && (await this.exists(wt.path))) {
        const { entries, untracked, unmerged } = await this.statusData(wt.path)
        if (entries.length || untracked.length || unmerged.length) fail(`fatal: '${arg}' contains modified or untracked files, use --force to delete it`)
      }
      await this.rmrf(wt.path)
      await this.rmrf(wt.gitdir)
      await this.dropEmptyWorktreesDir(common)
      if (this.cwd === wt.path || this.cwd.startsWith(wt.path + '/')) this.cwd = dirname(wt.path)
      return ''
    }
    if (sub === 'prune') {
      const p = parseArgs(rest)
      let out = ''
      for (const wt of await this.worktrees(dir)) {
        if (!wt.name || !wt.prunable || wt.locked) continue
        if (p.has('-v', '--verbose', '-n', '--dry-run')) out += `Removing worktrees/${wt.name}: gitdir file points to non-existent location\n`
        if (!p.has('-n', '--dry-run')) await this.rmrf(wt.gitdir)
      }
      await this.dropEmptyWorktreesDir(common)
      return out
    }
    if (sub === 'lock' || sub === 'unlock') {
      const p = parseArgs(rest, ['--reason'])
      const arg = p.pos[0] ?? fail(usage)
      const { wt, main } = await find(arg!)
      if (main) fail('fatal: The main working tree cannot be locked or unlocked')
      if (sub === 'lock') {
        if (wt.locked) fail(`fatal: '${arg}' is already locked`)
        await this.writeText(wt.gitdir + '/locked', (p.get('--reason') ?? '') + '\n')
      } else {
        if (!wt.locked) fail(`fatal: '${arg}' is not locked`)
        await this.pfs.unlink(wt.gitdir + '/locked')
      }
      return ''
    }
    if (sub === 'move') {
      const [from, to] = parseArgs(rest).pos
      if (!from || !to) fail(usage)
      const { wt, main } = await find(from)
      if (main) fail(`fatal: '${from}' is a main working tree`)
      if (wt.locked) fail(`fatal: cannot move a locked working tree;\nuse 'move -f -f' to override or unlock first`)
      let target = this.abs(to)
      if (await this.isDir(target)) target = target + '/' + basename(wt.path)
      if (await this.exists(target)) fail(`fatal: '${to}' already exists`)
      await this.copyTree(wt.path, target, false)
      await this.rmrf(wt.path)
      await this.writeText(wt.gitdir + '/gitdir', target + '/.git\n')
      if (this.cwd === wt.path || this.cwd.startsWith(wt.path + '/')) this.cwd = target + this.cwd.slice(wt.path.length)
      return ''
    }
    return fail(sub ? `error: unknown subcommand: \`${sub}'\n${usage}` : usage)
  }
  private async dropEmptyWorktreesDir(common: string) {
    const left = await this.pfs.readdir(common + '/worktrees').catch(() => null)
    if (left && !left.length) await this.pfs.rmdir(common + '/worktrees')
  }

  private async gBisect(dir: string, args: string[]) {
    const [sub, ...revs] = args
    const s = await this.state(dir)
    const save = () => this.saveState(dir, s)
    if (sub === 'start') {
      if (!s.bisect) s.bisect = { orig: (await this.isDetached(dir)) ? (await this.headOid(dir))! : (await this.branch(dir))!, good: [] }
      s.bisect.good = []; s.bisect.bad = undefined; s.bisect.skip = []
      await save()
      const given = revs.filter(a => !a.startsWith('-'))
      if (!given.length) return "status: waiting for both 'good' and 'bad' commits\n"
      s.bisect.bad = await this.resolve(dir, given[0])
      for (const g of given.slice(1)) s.bisect.good.push(await this.resolve(dir, g))
      await save()
      return this.bisectNext(dir, s)
    }
    if (sub === 'reset') {
      const b = s.bisect
      if (!b) return 'We are not bisecting.\n'
      s.bisect = undefined; await save()
      return (await git.listBranches({ fs: this.fs, dir })).includes(b.orig) ? this.switchTo(dir, b.orig, false) : this.gSwitch(dir, ['--detach', b.orig])
    }
    const b = s.bisect ?? fail('You need to start by "git bisect start"')
    if (sub === 'log') return ['git bisect start', b!.bad && `# bad: [${b!.bad}]\ngit bisect bad ${b!.bad}`, ...b!.good.map(g => `# good: [${g}]\ngit bisect good ${g}`), ...(b!.skip ?? []).map(g => `# skip: [${g}]\ngit bisect skip ${g}`)].filter(Boolean).join('\n') + '\n'
    if (sub === 'run') return this.bisectRun(dir, revs)
    if (sub !== 'good' && sub !== 'bad' && sub !== 'new' && sub !== 'old' && sub !== 'skip') fail('usage: git bisect [start | good | bad | skip | run | reset | log]')
    for (const rev of revs.length ? revs : ['HEAD']) {
      const oid = await this.resolve(dir, rev)
      if (sub === 'bad' || sub === 'new') b!.bad = oid
      else if (sub === 'skip') b!.skip = [...new Set([...(b!.skip ?? []), oid])]
      else b!.good.push(oid)
    }
    await save()
    return this.bisectNext(dir, s)
  }

  /**
   * git bisect run <cmd...>: test each commit with a command. Exit status 0
   * means good, 125 means skip, 1 to 127 means bad, and 128 or more stops.
   */
  private async bisectRun(dir: string, cmd: string[]) {
    if (!cmd.length) fail('bisect run failed: no command provided.')
    const shown = cmd.map(a => `'${a.replace(/'/g, "'\\''")}'`).join(' ')
    const first = await this.bisectNext(dir, await this.state(dir))
    if (first.startsWith('status: ')) { this.cmdStatus = 1; return first }
    if (/is the first '?bad'? commit/.test(stripAnsi(first))) return first + 'bisect found first bad commit\n'
    let out = ''
    for (let i = 0; i < 100; i++) {
      out += `running ${shown}\n`
      const r = await this.runCommand([...cmd], 1)
      out += r.out
      if (r.status < 0 || r.status >= 128) { this.cmdStatus = 127; return out + `error: bisect run failed: exit code ${r.status} from ${shown} is < 0 or >= 128\n` }
      const step = await this.gBisect(dir, [r.status === 0 ? 'good' : r.status === 125 ? 'skip' : 'bad'])
      out += step
      const plain = stripAnsi(step)
      if (/is the first '?bad'? commit/.test(plain)) return out + 'bisect found first bad commit\n'
      if (/We cannot bisect more!/.test(plain)) { this.cmdStatus = 1; return out + 'error: bisect run cannot continue any more\n' }
    }
    return out
  }

  /** pick the next commit to test, the way git does: the one that splits the suspects most evenly */
  private async bisectNext(dir: string, s: BossState) {
    const b = s.bisect!
    if (!b.bad && !b.good.length) return "status: waiting for both 'good' and 'bad' commits\n"
    if (!b.good.length) return "status: waiting for 'good' commit(s), 'bad' commit known\n"
    if (!b.bad) return `status: waiting for 'bad' commit, ${plural(b.good.length, "'good' commit")} known\n`
    const goodSet = new Set((await this.commitsFrom(dir, b.good)).map(x => x.oid))
    const suspects = (await this.commitsFrom(dir, [b.bad])).filter(x => !goodSet.has(x.oid))
    if (!suspects.length) fail('Some good revs are not ancestors of the bad rev.\ngit bisect cannot work properly in this case.\nMaybe you mistook good and bad revs?')
    if (suspects.length === 1) {
      const c = suspects[0]
      return C.bold(`${c.oid} is the first 'bad' commit`) + '\n' + (await this.formatLog(dir, [c], parseArgs([]))) + '\n' +
        this.statText(await this.treeFiles(dir, c.commit.parent[0] ?? null), await this.treeFiles(dir, c.oid), true)
    }
    const inSet = new Set(suspects.map(x => x.oid))
    const all = suspects.length
    const skipped = new Set(b.skip ?? [])
    const testable = suspects.filter(x => x.oid !== b.bad && !skipped.has(x.oid))
    if (!testable.length) {
      // only skipped commits are left between good and bad: git cannot tell which one broke it
      return "There are only 'skip'ped commits left to test.\nThe first bad commit could be any of:\n" + suspects.map(x => x.oid + '\n').join('') + 'We cannot bisect more!\n'
    }
    // weight = how many suspects a commit reaches (itself included). Like git, take the
    // oldest commit that is about half way, but never one at the very bottom of the
    // suspects (git counts those first and does not check them); otherwise the one that splits best.
    const weights = new Map<string, number>()
    for (const x of suspects) weights.set(x.oid, (await this.commitsFrom(dir, [x.oid])).filter(y => inSet.has(y.oid)).length)
    let best = [...testable].reverse().find(x => x.commit.parent.some(p => inSet.has(p)) && Math.abs(2 * weights.get(x.oid)! - all) <= 1)
    if (!best) {
      let bestDist = -1
      for (const x of testable) { const w = weights.get(x.oid)!, d = Math.min(w, all - w); if (d > bestDist) { best = x; bestDist = d } }
    }
    const bestReach = weights.get(best!.oid)!
    await this.gSwitch(dir, ['--detach', best!.oid])
    // git's estimate of the steps left
    const n = Math.floor(Math.log2(all)), e = 2 ** n
    const steps = all < 3 ? 0 : e < 3 * (all - e) ? n : n - 1
    const left = all - bestReach - 1
    return `Bisecting: ${plural(left, 'revision')} left to test after this (roughly ${plural(steps, 'step')})\n[${best!.oid}] ${subjectOf(best!.commit.message)}\n`
  }

  /* -------------------------------- lesson helpers ----------------------- */
  // `bossgit ...` commands are used by lesson and mission setups to stage
  // a scene, for example a teammate pushing a commit to GitHub.

  private async bossgit(args: string[]): Promise<string> {
    const [sub, ...rest] = args
    if (sub === 'identity') {
      const g = await this.globalConfig()
      if (rest[0] === 'off') { delete g['user.name']; delete g['user.email'] }
      else { g['user.name'] = rest[0] ?? 'Learner'; g['user.email'] = rest[1] ?? 'learner@bossgit.dev' }
      await this.writeText(GLOBAL, JSON.stringify(g))
      return ''
    }
    if (sub === 'github') {
      // bossgit github <url>: create an empty pretend GitHub repository
      await this.ensureRemoteRepo(rest[0], true)
      return C.dim(`Created an empty repository at ${rest[0]}`) + '\n'
    }
    if (sub === 'teammate') {
      // bossgit teammate <url> <file> <text...> : someone else pushes a commit
      const [url, file, ...words] = rest
      const rdir = await this.ensureRemoteRepo(url, false)
      const tmp = '/.bossgit/teammate'
      await this.rmrf(tmp)
      const mate = new Shell(this.fs)
      await mate.mkdirp('/.bossgit')
      mate.cwd = '/.bossgit'
      await mate.run(`git clone ${url} teammate`)
      mate.cwd = tmp
      if (!(await this.headOid(tmp))) await mate.run('git switch -c main')
      const branch = words[0]?.startsWith('--branch=') ? words.shift()!.slice(9) : 'main'
      if (branch !== 'main') await mate.run(`git switch ${branch}`)
      const prev = await mate.readText(tmp + '/' + file).catch(() => '')
      await mate.writeText(tmp + '/' + file, prev + words.join(' ') + '\n')
      await git.add({ fs: this.fs, dir: tmp, filepath: file })
      const author = { name: 'Sam', email: 'sam@team.dev', timestamp: Math.floor(Date.now() / 1000) + 2, timezoneOffset: 0 }
      const oid = await git.commit({ fs: this.fs, dir: tmp, message: `Update ${file}`, author, committer: author })
      await this.copyTree(tmp + '/.git/objects', rdir + '/objects')
      await git.writeRef({ fs: this.fs, gitdir: rdir, ref: `refs/heads/${branch}`, value: oid, force: true })
      await this.rmrf(tmp)
      return C.dim(`Sam pushed a commit to ${branch} on ${url}`) + '\n'
    }
    return fail('bossgit: lesson helper. Try: bossgit identity <name> <email>')
  }

  /* -------------------------------- snapshot ----------------------------- */

  async snapshot(): Promise<Snapshot> {
    const empty: Snapshot = { repo: false, commits: [], branches: {}, remotes: {}, tags: {}, head: {}, staged: [], modified: [], untracked: [], conflicts: [], stash: 0 }
    const dir = await this.findRepo()
    if (!dir) return empty
    const snap = { ...empty, repo: true }
    const tips: string[] = []
    for (const br of await git.listBranches({ fs: this.fs, dir })) {
      const oid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/heads/${br}` }).catch(() => null)
      if (oid) { snap.branches[br] = oid; tips.push(oid) }
    }
    for (const r of await git.listRemotes({ fs: this.fs, dir }).catch(() => [])) {
      for (const br of await git.listBranches({ fs: this.fs, dir, remote: r.remote })) {
        if (br === 'HEAD') continue
        const oid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/remotes/${r.remote}/${br}` }).catch(() => null)
        if (oid) { snap.remotes[`${r.remote}/${br}`] = oid; tips.push(oid) }
      }
    }
    for (const t of await git.listTags({ fs: this.fs, dir })) {
      const oid = await this.resolve(dir, t).catch(() => null)
      if (oid) { snap.tags[t] = oid; tips.push(oid) }
    }
    const head = await this.headOid(dir)
    const detached = await this.isDetached(dir)
    snap.head = detached ? { oid: head ?? undefined } : { branch: await this.branch(dir), oid: head ?? undefined }
    if (head) tips.push(head)
    snap.commits = (await this.commitsFrom(dir, tips, 300)).map(({ oid, commit }) => ({ oid, parents: commit.parent, message: commit.message.split('\n')[0], time: commit.committer.timestamp, author: commit.author.name }))
    const s = await this.state(dir)
    snap.op = s.op?.kind
    snap.conflicts = s.conflicts
    snap.stash = s.stash.length
    for (const [f, h, w, st] of await this.matrix(dir)) {
      if (h === 0 && st === 0) { if (w) snap.untracked.push(f); continue }
      if (h === 1 && st === 0 && w) snap.untracked.push(f)
      if ((h === 0 && st !== 0) || (h === 1 && st !== 1)) snap.staged.push(f)
      if ((st === 1 && w === 2) || st === 3 || (st !== 0 && w === 0)) snap.modified.push(f)
    }
    return snap
  }

  /** path completion candidates for Tab */
  async complete(partial: string): Promise<string[]> {
    const slash = partial.lastIndexOf('/')
    const base = slash >= 0 ? partial.slice(0, slash + 1) : ''
    const dir = this.abs(base || '.')
    const names = await this.pfs.readdir(dir).catch(() => [] as string[])
    const pre = partial.slice(slash + 1)
    const out: string[] = []
    for (const n of names) if (n.startsWith(pre) && (pre.startsWith('.') || !n.startsWith('.'))) out.push(base + n + ((await this.isDir(dir + '/' + n)) ? '/' : ''))
    return out
  }

  async prompt(): Promise<string> {
    const home = this.cwd === HOME ? '~' : this.cwd.startsWith(HOME + '/') ? '~' + this.cwd.slice(HOME.length) : this.cwd
    const dir = await this.findRepo()
    let br = ''
    if (dir) {
      const s = await this.state(dir)
      const b = await this.branch(dir)
      const head = await this.headOid(dir)
      const name = (await this.isDetached(dir)) ? (head ? short(head) : '?') : b ?? 'main'
      br = ' ' + C.cyan(`(${name}${s.op ? '|' + s.op.kind.toUpperCase() : ''})`)
    }
    return `${C.green(home)}${br} ${C.dim('$')} `
  }
}

/** commands whose normal output -q hides */
const QUIET = new Set(['worktree', 'init', 'commit', 'merge', 'switch', 'checkout', 'stash', 'pull', 'push', 'fetch', 'clone', 'rebase', 'reset', 'cherry-pick', 'revert', 'rm', 'branch', 'tag'])

const HELP = `${C.bold('BossGit terminal')}
Files:   pwd  ls [-a]  cd <dir>  mkdir <dir>  touch <file>  cat <file>
         echo "text" > file   echo "more" >> file   rm [-r]  mv  cp  tree [-a]
Scripts: sh test.sh  ./test.sh  grep -q  test -f (or [ -f x ])  exit N  !  &&  ||  echo $?
Git:     type ${C.cyan('git help')} for every Git command BossGit understands.
Keys:    ↑ ↓ history,  Tab completes names,  Ctrl+L clears,  Ctrl+C cancels the line.
`

const GIT_HELP = `usage: git <command> [<args>]

${C.bold('start a working area')}
   init       Create an empty Git repository
   clone      Copy a repository into a new folder
${C.bold('work on the current change')}
   add        Add file contents to the staging area
   mv  rm     Move or remove files and tell Git
   restore    Restore files in the working folder or staging area
${C.bold('examine the history and state')}
   status     Show the working tree status
   log        Show commit logs (--oneline, --graph, --all, -n, -p, --stat, -S)
   show       Show a commit, or a file at a commit (git show HEAD:file)
   diff       Show changes (--staged for staged changes)
   blame      Show who last changed each line
   reflog     Show every place HEAD has been
   bisect     Find the commit that broke something (start, good, bad, skip, run, reset)
   ls-files   List the files Git is tracking
   clean      Delete untracked files (-n to preview, -f to do it)
${C.bold('grow, mark and tweak your history')}
   commit     Record changes (-m, -a, --amend)
   branch     List, create, rename (-m) or delete (-d) branches
   switch     Switch branches (-c to create)
   checkout   Switch branches or restore files (older command)
   merge      Join two histories together (--abort, --no-ff)
   rebase     Replay commits on top of another base (--continue, --abort)
   reset      Move HEAD (--soft, --mixed, --hard)
   revert     Make a new commit that undoes an old one
   cherry-pick  Copy a commit onto the current branch
   stash      Put changes aside (push, list, pop, apply, drop)
   worktree   More working folders for one repository (add, list, remove, prune)
   sparse-checkout  Keep only some folders on disk (set, add, list, disable)
   rerere     Reuse recorded conflict fixes (needs rerere.enabled; status, diff, forget)
   tag        Create, list or delete tags (-a -m for annotated)
${C.bold('collaborate')}
   remote     Manage remotes (add, -v, remove, rename)
   fetch      Download commits from a remote
   pull       Fetch and merge (--rebase to rebase)
   push       Upload commits (-u, --force-with-lease, --tags, --delete)
${C.bold('look inside')}
   cat-file   Show a raw Git object (-t type, -p print)
   hash-object  Show the id Git would give a file (-w to store it)
   ls-tree    List what is inside a tree or commit
   write-tree, commit-tree, update-ref, update-index   Plumbing: build commits by hand
   rev-parse  Turn a name like HEAD~2 into a commit id
   config     Get and set options (--global, --list)
`

const GIT_USAGE: Record<string, string> = {
  commit: 'usage: git commit -m "message"  [-a] [--amend]',
  log: 'usage: git log [--oneline] [--graph] [--all] [-n <number>] [<rev>] [-- <file>]',
  reset: 'usage: git reset [--soft | --mixed | --hard] [<commit>]',
  switch: 'usage: git switch <branch>   |   git switch -c <new-branch> [<start>]',
  merge: 'usage: git merge <branch> [--no-ff] | --abort | --continue',
  rebase: 'usage: git rebase <upstream> | --continue | --abort | --skip',
  stash: 'usage: git stash [push [-m <message>] [-u]] | list | pop | apply | drop | show',
}
