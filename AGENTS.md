# AGENTS.md: BossGit — learn Git with a real Git terminal in the browser

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository. People can read it too.

## What this is
A free course from zero to rebase, reflog and Git internals. Every lesson has a lab with a real Git repository running in the browser.

## Stack
React + TypeScript + Vite, Tailwind, Framer Motion, React Router.

## Run it
```bash
npm install
npm run dev
npm run build
npm run check
npm run verify
```

## Deploy
GitHub Actions workflow in `.github/workflows`.

## Layout
- `.github/`: GitHub Actions (build / deploy)
- `capstone/`: capstone projects
- `content/`: course content
- `problems/`: practice problems
- `public/`: static files copied as-is
- `scripts/`: helper scripts
- `src/`: application source

## Project rules
- New lessons follow HOW-TO-ADD-A-LESSON.md.
- Roadmap and known issues live in ROADMAP.md and ISSUES-TODO.md.

## Owner rules (same in every one of Pankaj's repos)

### Git identity: hard rule
- Author every commit as the owner only:
  ```bash
  git config user.name "Pankaj"
  git config user.email "pankqx@gmail.com"
  ```
- Never commit with `17rhytms@gmail.com` or any other email.
- No `Co-Authored-By` lines, no "Generated with ..." lines, no AI or tool names and no session links in commit messages, PR titles or PR descriptions.
- Small commits with plain messages that say what changed. Never push a broken build to `main`.

### Safety
- Never commit secrets: `.env` files, API keys, tokens, service-role keys, passwords. Keep `.env.example` (if any) up to date with the names only.
- Do not commit `node_modules/`, build output, caches or editor junk.
- Do not add a dependency without saying what it does and why it is needed.

### Working with Pankaj
- Pankaj rebuilds and extends these projects himself with his private build guides. When he asks how something works or asks for help with a step, explain it in plain English and give a hint first. Write the full solution only when he asks for it.
- Prefer readable code over clever code. Add a short comment where the reason is not obvious.
- Update the README when setup or behaviour changes.
