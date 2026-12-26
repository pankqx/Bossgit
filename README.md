# BossGit

**Learn Git and GitHub from zero to mastery, with a real Git terminal in your browser.**

BossGit is a free course for people who have never used Git, all the way up to rebase, reflog and Git's internals. Every lesson has a lab beside it: a real Git repository running inside the browser tab, with a live picture of your commits. Missions check your work by reading that real repository.

**Live:** https://pankqx.github.io/Bossgit/

- No account, no install, no server. Progress is saved in your browser, with export and import.
- 31 modules and 203 lessons in 7 tracks: Before Git, Foundations, Branching, GitHub, Automation, Advanced, Mastery.
- 207 checked challenges: 107 missions inside lessons and 100 practice problems (36 Easy, 40 Medium, 24 Hard), every one played for real by `npm run verify`.
- The Git gym: five minutes of spaced review a day. Questions and commands from lessons you finished come back just before you would forget them.
- A capstone where you build your own Git and a mini GitHub (see `capstone/`).
- The lab's Git engine is tested against real Git: 172 scenarios run in both and must end in the same state.
- Works with a keyboard, a screen reader (text view of the history, labelled terminal) and on phones (a command box with one-tap commands).
- About 120 to 150 hours from zero to the end for an average computer science student: roughly 60 hours of lessons and labs, 30 of practice problems, and 30 to 50 for the capstone and boss rush. One hour a day is about 4 to 5 months.
- Lessons are plain Markdown files. Anyone can add one.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173).

| Command | What it does |
|---|---|
| `npm run dev` | Start the site on your computer. Changes show up instantly. |
| `npm run check` | Check every lesson and problem file for mistakes. |
| `npm run verify` | Play every mission and problem for real, with its answer, to prove each one can be solved. A mission with no answer fails. |
| `npm test` | Unit tests, page tests with accessibility checks, and the engine compared with real Git (needs `git` installed). |
| `npm run roadmap` | Rebuild the course list in ROADMAP.md after you write a lesson or problem. |
| `npm run build` | Build the finished site into `dist/`. |

## Add a lesson

Read **[HOW-TO-ADD-A-LESSON.md](HOW-TO-ADD-A-LESSON.md)**. It is one Markdown file, and the guide has a template you can copy.

What to work on next is in **[ROADMAP.md](ROADMAP.md)** and **[ISSUES-TODO.md](ISSUES-TODO.md)**.

## How it works

| Folder | What is inside |
|---|---|
| `content/` | The course. One folder per module, one `.md` file per lesson. |
| `problems/` | Practice problems. One `.md` file each, like `042-rebase-onto.md`. |
| `src/engine/shell.ts` | The terminal and every Git command. Uses [isomorphic-git](https://isomorphic-git.org) for real Git objects. |
| `src/engine/worktree-fs.ts` | Lets linked worktrees (`git worktree add`) share one `.git` on the browser disk, like real Git. |
| `src/engine/rerere.ts` | Conflict names and the normal form `git rerere` records. |
| `src/engine/checker.ts` | Mission checks, like `branch feature` or `clean`. |
| `src/store/` | Progress (local storage) and the Git gym's spaced review scheduler. |
| `src/content/meta.ts` | A small summary of the course made at build time, so the home page loads fast. |
| `tests/` | Engine-versus-real-Git scenarios, checker, parser, review and page tests. |
| `src/components/` | The terminal (xterm.js), the commit graph, lesson blocks. |
| `src/pages/` | Landing page, course map, lessons, problems, Git gym, playground, cheat sheet, rescue guide, progress, about, privacy. |
| `src/content/cheatsheet.ts` | The cheat sheet entries. |
| `src/styles.css` | Colours and fonts for the whole site. |

Built with React, Vite, TypeScript, Tailwind CSS, Framer Motion, isomorphic-git, LightningFS, xterm.js, Mermaid and DOMPurify. Tested with Vitest, jsdom and axe-core.

## Deploying

Every push to `main` checks the lessons, plays every mission, runs the tests, builds the site and publishes it to GitHub Pages (see `.github/workflows/deploy.yml`). Pull requests run the same checks. One-time setup: in the repository on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
