// A lab is one terminal + repository the learner plays with. The playground
// keeps its disk in the browser (IndexedDB), so it survives a reload. Lesson
// and problem labs start fresh every time, so their disk lives only in memory:
// two labs can never write over each other's files, and nothing is left behind.
import LightningFS from '@isomorphic-git/lightning-fs'
import { Shell } from './shell'

/** LightningFS storage that lives in memory only (same methods as its IndexedDB store) */
class MemoryBackend {
  private store = new Map<string | number, unknown>()
  async saveSuperblock(sb: unknown) { this.store.set('!root', sb) }
  async loadSuperblock() { return this.store.get('!root') }
  async readFile(inode: number) { return this.store.get(inode) }
  async writeFile(inode: number, data: unknown) { this.store.set(inode, data) }
  async unlink(inode: number) { this.store.delete(inode) }
  async wipe() { this.store.clear() }
  async close() {}
}

let labCount = 0
/** a disk for a lab: IndexedDB when it should survive a reload, memory otherwise */
function makeDisk(name: string, keep: boolean) {
  if (keep) return new LightningFS(`bossgit-${name}`, { wipe: false } as any) as any
  // a unique name keeps each lab's lock separate too
  return new LightningFS(`bossgit-${name}-${++labCount}-${Math.random().toString(36).slice(2, 8)}`, { db: new MemoryBackend() } as any) as any
}

export class Lab {
  readonly name: string
  readonly shell: Shell
  private keep: boolean
  ready: Promise<void>
  private typer?: (cmd: string, focus: boolean) => Promise<void>
  private resetListeners = new Set<() => void>()

  constructor(name: string, setup: string[] = [], keep = false) {
    this.name = name
    this.keep = keep
    this.shell = new Shell(makeDisk(name, keep))
    this.ready = this.prepare(setup, keep)
  }

  private async prepare(setup: string[], keep: boolean) {
    const sh = this.shell
    const fresh = !(await sh.exists('/.bossgit/global.json'))
    await sh.boot()
    if (!keep || fresh) {
      await sh.run('bossgit identity')
      await sh.script(setup)
    } else {
      const repo = await sh.findRepo(sh.cwd + '/project')
      if (repo) sh.cwd = repo
    }
    sh.history = []
  }

  /** wipe the disk and run the setup again */
  async reset(setup: string[] = []) {
    this.shell.useFs(this.keep ? new LightningFS(`bossgit-${this.name}`, { wipe: true } as any) as any : makeDisk(this.name, false))
    this.ready = this.prepare(setup, false)
    await this.ready
    this.resetListeners.forEach(f => f())
  }

  onReset(fn: () => void) { this.resetListeners.add(fn); return () => { this.resetListeners.delete(fn) } }

  /** the terminal registers itself so lesson buttons can type into it */
  attachTyper(fn: (cmd: string, focus: boolean) => Promise<void>) { this.typer = fn; return () => { if (this.typer === fn) this.typer = undefined } }

  private typeListeners = new Set<() => void>()
  onType(fn: () => void) { this.typeListeners.add(fn); return () => { this.typeListeners.delete(fn) } }

  /** run a command as if typed; `focus: false` keeps the phone keyboard closed */
  async type(cmd: string, opts: { focus?: boolean } = {}) {
    this.typeListeners.forEach(f => f())
    await this.ready
    if (this.typer) await this.typer(cmd, opts.focus ?? !matchMedia('(pointer: coarse)').matches)
    else await this.shell.run(cmd)
  }
}
