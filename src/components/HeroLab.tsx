import { useEffect, useMemo, useRef, useState } from 'react'
import { Lab } from '../engine/lab'
import { useSnapshot, Areas } from './LabPanel'
import Terminal from './Terminal'
import GitGraph from './GitGraph'

const DEMO = [
  'git init',
  'echo "# My first project" > README.md',
  'git add README.md',
  'git commit -m "Start my project"',
  'git switch -c idea',
  'echo "a bold idea" > idea.txt',
  'git add . && git commit -m "Try a bold idea"',
  'git switch main',
  'echo "Made with BossGit" >> README.md',
  'git commit -am "Polish the readme"',
  'git merge idea -m "Keep the idea"',
  'git log --oneline',
]

export default function HeroLab() {
  const lab = useMemo(() => new Lab('hero', ['mkdir project', 'cd project']), [])
  const snap = useSnapshot(lab)
  const [phase, setPhase] = useState<'idle' | 'playing' | 'yours'>('idle')
  const box = useRef<HTMLDivElement>(null)

  const play = async () => {
    setPhase('playing')
    for (const c of DEMO) {
      await lab.type(c)
      await new Promise(r => setTimeout(r, 380))
    }
    setPhase('yours')
  }
  useEffect(() => {
    const el = box.current
    if (!el) return
    let started = false
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !started) { started = true; setTimeout(play, 700) }
    }, { threshold: 0.4 })
    io.observe(el)
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div ref={box} className="drawn overflow-hidden">
      <div className="flex items-center gap-2 px-4 h-10 border-b-[1.5px] border-ink">
        <span className="w-3 h-3 rounded-full border-[1.5px] border-ink bg-signal" />
        <span className="w-3 h-3 rounded-full border-[1.5px] border-ink" />
        <span className="w-3 h-3 rounded-full border-[1.5px] border-ink" />
        <span className="ml-3 font-mono text-[11px] text-mute truncate">~/project · real Git, running in this tab</span>
        {phase === 'yours' && (
          <button onClick={async () => { await lab.reset(['mkdir project', 'cd project']); play() }} className="ml-auto font-mono text-[11px] text-mute hover:text-ink">replay</button>
        )}
      </div>
      <div className="px-2 pt-2 min-h-[176px]">{snap && <GitGraph snap={snap} compact />}</div>
      {snap?.repo && <div className="px-3 pb-3"><Areas snap={snap} /></div>}
      <Terminal lab={lab} height={typeof window !== "undefined" && window.innerWidth < 640 ? 200 : 240} />
      <div className="px-4 py-2.5 text-[13px] border-t-[1.5px] border-ink flex items-center gap-2 min-h-[42px]">
        {phase === 'yours'
          ? <><span className="w-1.5 h-1.5 rounded-full bg-signal animate-pulse" /><span>Your turn. Click the terminal and type <code className="font-mono text-signal">git log --oneline --all</code></span></>
          : <span className="text-mute">Watch a branch leave main and merge back…</span>}
      </div>
    </div>
  )
}

