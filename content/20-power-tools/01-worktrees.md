---
title: Worktrees
minutes: 10
setup: mkdir shop && cd shop && git init -q && echo "password check: off" > login.txt && echo "shop" > README.md && git add . && git commit -q -m "Start" && git branch feat/riya-search
---

You are deep in a feature with 20 changed files. A teammate asks you to review their PR, and you need to **run** it. Stash, switch, install, test, switch back, unstash... or use a **worktree**.

A worktree is **a second working folder attached to the same repository**. Each folder has its own branch checked out, but they share one `.git` with all the history.

```bash
git worktree add ../shop-review feat/riya-search    # new folder, on that branch
cd ../shop-review && npm ci && npm test
cd ../shop
git worktree list
git worktree remove ../shop-review
```

```flow
flowchart LR
  G[(one .git: all commits)] --- A["shop/ on feat/my-work"]
  G --- B["shop-review/ on feat/riya-search"]
  G --- C["shop-hotfix/ on hotfix/login"]
```

## Try it

The lab has a `shop` repository with a branch called `feat/riya-search`. Make a second folder for it, look around, and try to switch to the same branch in the first folder.

```try
git worktree add ../shop-review feat/riya-search
git worktree list
cat ../shop-review/.git
git switch feat/riya-search
git worktree remove ../shop-review
```

The new folder has a `.git` **file**, not a folder. It is one line that points back to `shop/.git/worktrees/shop-review`. That small folder keeps the worktree's own `HEAD` and staging area. Everything else (commits, branches, settings) is shared.

## Why seniors love it

- **No stashing.** Your half-done work stays exactly where it is.
- **Run two versions side by side**: the old and new build, for comparing performance.
- **Long builds** in one folder while you keep coding in another.
- **AI coding agents** and parallel tasks: each one gets its own worktree, so they do not step on each other.

## Rules

- A branch can be checked out in **only one** worktree at a time. Git refuses a second one, to keep you safe.
- `git worktree add -b hotfix/x ../shop-hotfix main` creates a new branch at the same time.
- Deleted the folder by hand? Run `git worktree prune`.

```tip
A tidy layout: keep the main clone in `~/code/shop/main` and add worktrees next to it: `~/code/shop/review`, `~/code/shop/hotfix`.
```

```quiz
q: How many copies of the history do two worktrees of one repo have?
- Two
- [x] One, shared
why: Worktrees share the same object database. Only the working folders are separate.

q: Can the same branch be checked out in two worktrees?
- Yes
- [x] No, Git refuses by default
why: Two folders moving one branch would overwrite each other's work.
```

```mission
title: Hotfix without stashing
goal: You are on `feat/search` with work you have not committed. A login bug needs a fix now. Add a worktree at `~/shop-hotfix` with a new branch `hotfix/login` that starts from `main`. In that folder, change `login.txt` to say `password check: on` and commit it. Leave your search work alone in `~/shop`, with no stash and no commit.
setup: mkdir shop && cd shop && git init -q && echo "password check: off" > login.txt && echo "v1" > app.txt && git add . && git commit -q -m "Start" && git switch -q -c feat/search && echo "search: half done" > search.txt && echo "v2" > app.txt
check: worktree ~/shop-hotfix hotfix/login
check: run git show hotfix/login:login.txt => password check: on
check: run git log --oneline -1 feat/search => Start
check: contains ~/shop/search.txt search: half done
check: contains ~/shop/app.txt v2
check: stash 0
hint: One command makes the folder and the branch: git worktree add -b <branch> <folder> <start>
hint: git worktree add -b hotfix/login ../shop-hotfix main
hint: cd ../shop-hotfix, then echo "password check: on" > login.txt and git commit -am "Fix login check"
solve: git worktree add -b hotfix/login ../shop-hotfix main
solve: cd ../shop-hotfix
solve: echo "password check: on" > login.txt
solve: git commit -q -am "Fix login check"
solve: cd ../shop
```

```mission
title: Tidy up the worktrees
goal: The review of `feat/riya-search` is done, so remove its worktree at `~/shop-review`. Someone also deleted the folder `~/old-try` by hand, but Git still lists it. Make Git forget it too. Keep both branches.
setup: mkdir shop && cd shop && git init -q && echo "shop" > README.md && git add . && git commit -q -m "Start" && git branch feat/riya-search && git worktree add -q ../shop-review feat/riya-search && git worktree add -q -b old-try ../old-try && rm -rf ../old-try
check: noworktree ~/shop-review
check: nofile ~/shop-review
check: noworktree ~/old-try
check: branch feat/riya-search
check: branch old-try
hint: Start with git worktree list. One line says prunable.
hint: git worktree remove ../shop-review deletes the folder and Git's notes about it.
hint: git worktree prune cleans up worktrees whose folder is gone.
solve: git worktree remove ../shop-review
solve: git worktree prune
```
