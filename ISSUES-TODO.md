# What to build next

The 30 starter tasks that used to live here are all done: every lesson they asked for is written. This is the current list, from the December 2026 review. Pick one, make a branch, do it, run `npm run check`, `npm run verify` and `npm test`, open a pull request.

Sizes: **small** is about 30 minutes, **lesson** is about an hour, **weekend** is 2 to 3 hours, **big** is several days.

## Lessons to add

| # | Task | Size |
|---|---|---|
| 1 | Terminal basics: a lesson on `rm`, `mv` and `cp` (the lab already supports them). | lesson |
| 2 | First repository: `git rm` and `git mv`, and how deletes and renames look in `git status`. | lesson |
| 3 | What happens when `git commit` opens an editor, and setting `core.editor`. | lesson |
| 4 | `HEAD~` vs `HEAD^`, and `ORIG_HEAD` after a merge or reset. | lesson |
| 5 | Setup: line endings and `core.autocrlf` for Windows users (link to M23 lesson 6). | small |
| 6 | Undoing a merge with `git revert -m 1`. | lesson |
| 7 | Git internals II: reftable, the new way Git stores refs (default in Git 3.0). | lesson |
| 8 | `git notes`, `git replace` and bundles. | lesson |
| 9 | `git verify-commit`, `verify-tag` and signed pushes. | lesson |
| 10 | Actions: `paths:` filters, a Dependabot config file and `actionlint`. | lesson |
| 11 | `gh auth status` and `gh auth switch` for people with two GitHub accounts. | small |
| 12 | 1aiml-style project ideas for M30 "Where to go next". | small |

## Practice problems

| # | Task | Size |
|---|---|---|
| 13 | Write problems 042 to 060 (ideas are in ROADMAP.md). Aim for 100. | weekend each 5 |
| 14 | A `git fsck --lost-found` recovery problem. | small |
| 15 | A `--force-with-lease` and `--force-if-includes` problem. | small |

## The lab (engine)

| # | Task | Size |
|---|---|---|
| 16 | ~~`git worktree`, `git sparse-checkout` and `git rerere` in the lab, so module 20 can have missions.~~ Done: all three work, and module 20 has missions. | big |
| 17 | ~~`git bisect run` and `git log -L` in the lab.~~ Done, with a small `sh` for test scripts (exit codes, `grep`, `test`, `!`). | weekend |
| 18 | `git pull` on diverged branches should stop and ask for merge or rebase, like Git 2.27+. | small |
| 19 | ~~`git show --stat` and `git branch --list <pattern>`.~~ Done. | small |
| 20 | ~~`update-ref` should write a reflog entry.~~ Done. | small |
| 21 | A pretend editor for `rebase -i` and `commit` with no `-m`. | big |

## Product

| # | Task | Size |
|---|---|---|
| 22 | Choose a licence for the code and for the lessons (they can differ). | small |
| 23 | Optional accounts and sync, so progress follows you between devices. | big |
| 24 | Ask a working Git expert to review one track a month. | ongoing |
| 25 | Optional, privacy-friendly stats on where learners stop, with consent. | weekend |
| 26 | A proper offline mode (service worker) so the course works with no network after the first visit. | weekend |
| 27 | Translations, starting with Hindi. | big |
