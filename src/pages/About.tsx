import { Link } from 'react-router-dom'
import { modules, allLessons, missionCount, problemList, totalMinutes } from '../content/meta'

const FAQ: [string, string][] = [
  ['Is BossGit free?', 'Yes. Every lesson, mission, problem and the capstone are free, with no account.'],
  ['Do I need to install Git first?', 'No. A real Git repository runs inside your browser tab, so you can start on any computer or phone. Module 2 shows you how to install Git on your own computer when you are ready.'],
  ['Is the terminal really Git?', 'The objects, commits, trees and refs are real Git objects made by isomorphic-git, and the commands are checked against real Git in automated tests on every change. A few things are simpler, like having no text editor: commands that would open one take a message with -m instead.'],
  ['How long does it take?', `About ${Math.round(totalMinutes / 60)} hours of lessons and labs, plus practice problems and the capstone. One lesson a day gets you through in four to five months.`],
  ['Does it work offline?', 'Yes. After your first visit, your browser keeps a copy of the course, so lessons, problems and the lab work on a train or a plane with no internet. When you are online again, you get the newest version.'],
  ['What happens to my progress?', 'It stays in this browser. Use Export on the progress page to keep a backup or move to another device.'],
  ['I found a mistake. Where do I tell you?', 'Open an issue on GitHub, or fix it yourself: every lesson is a Markdown file and the guide shows how.'],
]

export default function About() {
  return (
    <div className="gutter max-w-[900px] mx-auto pt-14">
      <div className="eyebrow mb-3">About</div>
      <h1 className="font-display font-extrabold text-[clamp(2.4rem,5vw,4.2rem)] leading-[0.95] tracking-[-0.04em]">A Git course you <span className="font-serif italic font-normal">do</span>, not watch.</h1>
      <p className="mt-6 font-serif text-xl text-ink-2 leading-relaxed">BossGit teaches Git and GitHub from the very first terminal command to rebase, reflog, Git's internals and building your own Git and GitHub. Every lesson sits next to a lab with a real Git repository, and every mission checks your work by reading that repository.</p>
      <dl className="mt-10 grid grid-cols-2 sm:grid-cols-4 border-y border-line">
        {[[modules.length, 'modules'], [allLessons.length, 'lessons'], [missionCount + problemList.length, 'checked challenges'], [Math.round(totalMinutes / 60), 'hours of lessons']].map(([n, l], i) => (
          <div key={String(l)} className={`py-5 flex flex-col-reverse ${i ? 'sm:pl-5 sm:border-l border-line' : ''}`}>
            <dt className="text-ink-2 text-sm">{l}</dt>
            <dd className="font-display font-extrabold text-3xl tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <section className="mt-12">
        <h2 className="text-2xl font-bold tracking-tight">Who makes it</h2>
        <p className="mt-3 font-serif text-lg text-ink-2">BossGit is designed, developed and owned by K S Pankaj. The source is on <a className="underline hover:text-signal" href="https://github.com/pankqx/Bossgit" target="_blank" rel="noopener noreferrer">GitHub</a>.</p>
      </section>
      <section className="mt-12">
        <h2 className="text-2xl font-bold tracking-tight mb-4">Questions</h2>
        <div className="border-t-[1.5px] border-ink">
          {FAQ.map(([q, a]) => (
            <details key={q} className="border-b border-dashed border-ink/30 py-4 group">
              <summary className="cursor-pointer text-lg font-semibold list-none flex justify-between gap-4">{q}<span aria-hidden="true" className="font-mono text-mute group-open:rotate-45 transition-transform">+</span></summary>
              <p className="mt-3 font-serif text-lg text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </section>
      <div className="mt-12 flex flex-wrap gap-3">
        <Link to="/learn" className="btn-ink">Open the course →</Link>
        <Link to="/privacy" className="btn-line">Privacy</Link>
      </div>
    </div>
  )
}
