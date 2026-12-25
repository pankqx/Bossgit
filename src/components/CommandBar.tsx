import { useRef, useState } from 'react'
import type { Lab } from '../engine/lab'

const DEFAULTS = ['git status', 'git log --oneline --all', 'git branch', 'ls', 'git diff']

/**
 * A plain text box and one-tap command chips under the terminal. On phones it
 * is far easier than typing into the terminal, and screen reader users get a
 * normal labelled field. Up and down arrows walk through earlier commands.
 */
export default function CommandBar({ lab, suggestions = [] }: { lab: Lab; suggestions?: string[] }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const back = useRef(-1)
  const chips = [...new Set([...suggestions, ...DEFAULTS])].slice(0, 10)
  const run = async (cmd: string) => {
    const c = cmd.trim()
    if (!c || busy) return
    setBusy(true)
    try { await lab.type(c, { focus: false }) } finally { setBusy(false); back.current = -1 }
  }
  return (
    <div className="flex flex-col gap-2">
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); const c = value; setValue(''); run(c) }}>
        <label htmlFor={`cmd-${lab.name}`} className="sr-only">Type a command to run in the lab</label>
        <div className="flex-1 flex items-center gap-2 rounded-lg border-[1.5px] border-ink bg-card px-3 min-w-0">
          <span className="font-mono text-signal" aria-hidden="true">$</span>
          <input
            id={`cmd-${lab.name}`} value={value} onChange={e => setValue(e.target.value)}
            onKeyDown={e => {
              const h = lab.shell.history
              if (e.key === 'ArrowUp' && h.length) { e.preventDefault(); back.current = back.current < 0 ? h.length - 1 : Math.max(0, back.current - 1); setValue(h[back.current]) }
              if (e.key === 'ArrowDown' && back.current >= 0) { e.preventDefault(); back.current++; if (back.current >= h.length) { back.current = -1; setValue('') } else setValue(h[back.current]) }
            }}
            placeholder="git status" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="go"
            className="flex-1 min-w-0 bg-transparent py-2.5 font-mono text-[15px] outline-none placeholder:text-mute"
          />
        </div>
        <button type="submit" disabled={busy || !value.trim()} className="px-4 rounded-lg bg-ink text-paper font-semibold disabled:opacity-40">Run</button>
      </form>
      <ul className="flex flex-wrap gap-1.5" aria-label="Quick commands">
        {chips.map(c => (
          <li key={c}>
            <button type="button" onClick={() => run(c)} disabled={busy} className="font-mono text-[12.5px] px-2.5 py-1.5 rounded-full border border-line bg-card hover:border-ink-2 disabled:opacity-50">{c}</button>
          </li>
        ))}
      </ul>
    </div>
  )
}
