import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { marked } from 'marked'
import { availableCards, type Card } from '../content/review'
import { reviewCard, REVIEW_XP, useProgress } from '../store/progress'
import { localDay, pickSession, shuffled, strongCount, SESSION_SIZE } from '../store/review'
import { safeHtml } from '../components/safeHtml'

const inline = (s: string) => safeHtml(marked.parseInline(s) as string)

export default function Gym() {
  const p = useProgress()
  const today = localDay()
  const cards = useMemo(() => availableCards(p), [p.lessons, p.quizzes]) // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards])
  // the session is picked once when the page opens, so answering does not reshuffle it
  const [session, setSession] = useState<string[] | null>(null)
  const [extra, setExtra] = useState(false)
  useEffect(() => {
    if (session === null) setSession(pickSession(p.review, cards.map(c => c.id), today, p.newCards[today] ?? 0))
  }, [session, cards]) // eslint-disable-line react-hooks/exhaustive-deps

  const dueNow = cards.filter(c => p.review[c.id] && p.review[c.id].due <= today).length
  const deckSize = Object.keys(p.review).length
  const nextDue = Object.values(p.review).map(c => c.due).filter(d => d > today).sort()[0]

  const practise = () => {
    const seen = cards.filter(c => p.review[c.id]).map(c => c.id)
    setExtra(true)
    setSession(shuffled(seen, today + Date.now()).slice(0, 5).map(x => x.item))
  }

  return (
    <div className="gutter max-w-[900px] mx-auto pt-14">
      <div className="eyebrow mb-3">Git gym · spaced review</div>
      <h1 className="font-display font-extrabold text-[clamp(2.4rem,5vw,4.2rem)] leading-[0.95] tracking-[-0.04em]">Five minutes a day, <span className="font-serif italic font-normal">so it sticks</span>.</h1>
      <p className="mt-5 font-serif text-xl text-ink-2 max-w-2xl">Questions and commands from lessons you have finished come back just before you would forget them. Get one right and it waits longer; miss it and it comes back tomorrow.</p>
      <dl className="mt-8 grid grid-cols-3 border-y border-line">
        {[[String(dueNow), 'due today'], [String(deckSize), 'cards learned'], [String(strongCount(p.review)), 'cards strong']].map(([n, l], i) => (
          <div key={l} className={`py-5 flex flex-col-reverse ${i ? 'pl-5 border-l border-line' : ''}`}>
            <dt className="text-ink-2 text-sm">{l}</dt>
            <dd className="font-display font-extrabold text-3xl tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-10">
        {session === null ? null
          : !cards.length ? <Empty />
          : session.length ? <Session key={session.join('|')} ids={session} byId={byId} practise={extra} onDone={() => { setExtra(false); setSession([]) }} />
          : (
            <div className="drawn p-8 text-center">
              <div className="text-4xl mb-3" aria-hidden="true">✓</div>
              <h2 className="text-2xl font-bold tracking-tight">All caught up for today.</h2>
              <p className="mt-2 text-ink-2">{nextDue ? `Next cards are due on ${new Date(nextDue + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}.` : 'Finish another lesson to add more cards.'}</p>
              <div className="mt-6 flex flex-wrap gap-3 justify-center">
                {deckSize > 0 && <button onClick={practise} className="btn-line">Practise 5 anyway</button>}
                <Link to="/learn" className="btn-ink">Continue the course →</Link>
              </div>
              {deckSize > 0 && <p className="mt-4 text-sm text-mute">Extra practice does not change when cards come back.</p>}
            </div>
          )}
      </div>
    </div>
  )
}

function Empty() {
  return (
    <div className="drawn p-8">
      <h2 className="text-2xl font-bold tracking-tight">Your gym is empty for now.</h2>
      <p className="mt-2 font-serif text-lg text-ink-2">Finish your first lesson and its questions move in here. From module 2 on, the commands you learn join them.</p>
      <Link to="/learn" className="mt-6 btn-ink">Start the course →</Link>
    </div>
  )
}

function Session({ ids, byId, practise, onDone }: { ids: string[]; byId: Map<string, Card>; practise: boolean; onDone: () => void }) {
  const [queue, setQueue] = useState(ids)
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState({ right: 0, total: 0 })
  const [missed] = useState(() => new Set<string>())
  const nextBtn = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const card = byId.get(queue[i])
  const options = useMemo(() => (card ? shuffled(card.options, card.id + queue.length) : []), [card, queue.length])

  useEffect(() => { heading.current?.focus() }, [i])

  const choose = (k: number) => {
    if (!card || picked !== null) return
    const right = options[k].from === card.answer
    setPicked(k)
    setScore(s => ({ right: s.right + (right ? 1 : 0), total: s.total + 1 }))
    // a missed card is shown once more at the end of today's session; only the first answer is recorded
    if (!practise && !missed.has(card.id)) reviewCard(card.id, right)
    if (!right && !missed.has(card.id)) { missed.add(card.id); setQueue(q => [...q, card.id]) }
    setTimeout(() => nextBtn.current?.focus(), 0)
  }
  const next = () => { if (i + 1 >= queue.length) { onDone(); return } setI(i + 1); setPicked(null) }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const n = Number(e.key)
      if (picked === null && n >= 1 && n <= options.length) { e.preventDefault(); choose(n - 1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!card) return null
  const correctAt = options.findIndex(o => o.from === card.answer)
  const right = picked !== null && picked === correctAt
  return (
    <section aria-labelledby="gym-q" className="rounded-2xl border-[1.5px] border-ink bg-card p-6 sm:p-8" style={{ boxShadow: '5px 5px 0 var(--ink)' }}>
      <div className="flex items-center justify-between font-mono text-xs text-mute">
        <span>{practise ? 'Practice' : 'Card'} {i + 1} of {queue.length}{i >= ids.length ? ' · second try' : ''}</span>
        <span>{score.right}/{score.total} right</span>
      </div>
      <div className="mt-2 h-1 rounded-full bg-paper-2 overflow-hidden" aria-hidden="true"><div className="h-full bg-signal transition-all" style={{ width: `${(i / queue.length) * 100}%` }} /></div>
      <div className="mt-6 eyebrow">{card.kind === 'command' ? 'Name the command' : 'From: ' + card.source.title}</div>
      <h2 id="gym-q" ref={heading} tabIndex={-1} className="mt-2 text-xl sm:text-2xl font-semibold leading-snug outline-none" dangerouslySetInnerHTML={{ __html: inline(card.q) }} />
      <ol className="mt-5 grid gap-2">
        {options.map((o, k) => {
          const state = picked === null ? 'hover:border-ink-2' : k === correctAt ? 'border-moss bg-moss/10' : k === picked ? 'border-signal bg-signal/10' : 'opacity-60'
          return (
            <li key={k}>
              <button onClick={() => choose(k)} disabled={picked !== null} aria-describedby={picked !== null && k === correctAt ? 'gym-why' : undefined}
                className={`w-full text-left flex items-start gap-3 rounded-lg border border-line px-3.5 py-3 transition ${state}`}>
                <kbd className="font-mono text-xs border border-line rounded px-1.5 py-0.5 mt-0.5 text-mute">{k + 1}</kbd>
                <span className="font-serif text-[1.08rem] flex-1" dangerouslySetInnerHTML={{ __html: inline(o.item) }} />
                {picked !== null && k === correctAt && <span className="text-moss font-mono text-xs mt-1">correct</span>}
                {picked === k && k !== correctAt && <span className="text-signal font-mono text-xs mt-1">your answer</span>}
              </button>
            </li>
          )
        })}
      </ol>
      <div aria-live="polite">
        {picked !== null && (
          <div className="mt-5">
            <p id="gym-why" className="font-serif text-ink-2"><span className="font-display font-semibold text-ink">{right ? `Yes.${practise ? '' : ` +${REVIEW_XP} XP.`} ` : 'Not quite. '}</span><span dangerouslySetInnerHTML={{ __html: inline(card.why || '') }} /></p>
            {!right && <p className="mt-2 text-sm text-mute">It comes back at the end of this session, and again tomorrow. <Link to={card.source.to} className="underline hover:text-signal">Read {card.kind === 'command' ? 'the cheat sheet' : 'the lesson'} again</Link>.</p>}
            <button ref={nextBtn} onClick={next} className="mt-5 btn-ink">{i + 1 >= queue.length ? 'Finish' : 'Next card'} →</button>
          </div>
        )}
      </div>
      {picked === null && <p className="mt-4 text-xs text-mute font-mono hidden sm:block">Press 1 to {options.length} to answer.</p>}
    </section>
  )
}

export { SESSION_SIZE }
