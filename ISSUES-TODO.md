# What to build next

The 30 starter tasks that used to live here are all done: every lesson they asked for is written. This is the current list, from the December 2026 review. Pick one, make a branch, do it, run `npm run check`, `npm run verify` and `npm test`, open a pull request.

Sizes: **small** is about 30 minutes, **lesson** is about an hour, **weekend** is 2 to 3 hours, **big** is several days.

## Lessons to add

| # | Task | Size |
|---|---|---|
| 1 | Terminal basics: a lesson on `rm`, `mv` and `cp` (the lab already supports them). | lesson |
| 2 | ~~First repository: `git rm` and `git mv`, and how deletes and renames look in `git status`.~~ Done: lesson 03/07. | lesson |
| 3 | ~~What happens when `git commit` opens an editor, and setting `core.editor`.~~ Done: lesson 03/08. | lesson |
| 4 | ~~`HEAD~` vs `HEAD^`, and `ORIG_HEAD` after a merge or reset.~~ Done: lesson 05/07, and the lab now keeps ORIG_HEAD. | lesson |
| 5 | Setup: line endings and `core.autocrlf` for Windows users (link to M23 lesson 6). | small |
| 6 | ~~Undoing a merge with `git revert -m 1`.~~ Done: lesson 07/07, with two missions. | lesson |
| 7 | ~~Git internals II: reftable, the new way Git stores refs (default in Git 3.0).~~ Done: lesson 25/09 (concept only; the lab has no reftable). | lesson |
| 8 | `git notes`, `git replace` and bundles. | lesson |
| 9 | ~~`git verify-commit`, `verify-tag` and signed pushes.~~ Done: lesson 21/07 (the lab cannot sign, so the mission sets config). | lesson |
| 10 | Actions: `paths:` filters, a Dependabot config file and `actionlint`. | lesson |
| 11 | `gh auth status` and `gh auth switch` for people with two GitHub accounts. | small |
| 12 | 1aiml-style project ideas for M30 "Where to go next". | small |

## Practice problems

| # | Task | Size |
|---|---|---|
| 13 | ~~Write problems 042 to 060 (ideas are in ROADMAP.md). Aim for 100.~~ Done: there are 100 problems. | weekend each 5 |
| 14 | A `git fsck --lost-found` recovery problem. | small |
| 15 | ~~A `--force-with-lease` and `--force-if-includes` problem.~~ Done: problem 090. The lab now refuses a lease push when the remote moved; `--force-if-includes` still does nothing. | small |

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
| 26 | ~~A proper offline mode (service worker) so the course works with no network after the first visit.~~ Done: a service worker keeps the course for offline use after the first visit. | weekend |
| 27 | Translations, starting with Hindi. | big |

## Lab gaps found while writing the new lessons and problems (December 2026)

| # | Task | Size |
|---|---|---|
| 28 | `git fsck` and `git fsck --lost-found`, then the recovery problem from item 14. | weekend |
| 29 | `git verify-commit`, `git verify-tag` and `git tag -v` with a pretend signing key. | weekend |
| 30 | `git init --ref-format=reftable` makes a normal repository today; it should refuse or explain. `git refs migrate` is unknown. | small |
| 31 | Global config keys should ignore case (`push.gpgSign` and `push.gpgsign` are the same key). | small |
| 32 | Two `-m` flags on `git commit` should make a subject and a body. | small |
| 33 | `git log --first-parent`, `--format=%P` and `git show -s`. | small |
| 34 | `git branch --merged`, `--set-upstream-to`, and tracking when a branch starts from `origin/x`. | small |
| 35 | `git checkout --ours/--theirs` and `git restore --ours/--theirs` in a conflict. | small |
| 36 | `commit --author`, `--reset-author`, `stash branch`, `revert -n`, `tag -f`, `merge -s ours`, `pull.rebase`. | weekend |
| 37 | `git remote rename` should move the remote branches and `branch.*.remote`. | small |
| 38 | `--force-if-includes` should check that the remote tip is in your reflog. | small |
| 39 | `git show-ref` should show the tag object id for annotated tags. | small |
| 40 | The new lessons in modules 03, 05, 07, 21 and 25 sit after the boss lesson; move the boss mission to the last lesson. | small |

