---
title: Branches that are already gone
difficulty: Medium
tags: remotes, fetch, branches, cleanup
---

A teammate deleted the `old-banner` branch on GitHub last week. Your laptop still lists `origin/old-banner`, and your own `old-banner` branch is still lying around. Its work is already in `main`.

```mission
goal: Remove the stale `origin/old-banner` from your list of remote branches, and delete your local `old-banner` too. Keep `main`.
setup: bossgit github https://github.com/you/site
setup: mkdir site && cd site && git init -q && echo "# Site" > README.md && git add . && git commit -q -m "Start"
setup: git remote add origin https://github.com/you/site && git push -q -u origin main
setup: git switch -q -c old-banner && echo "banner" > banner.txt && git add . && git commit -q -m "Banner" && git push -q -u origin old-banner
setup: git switch -q main && git merge -q old-banner && git push -q
setup: cd ~ && git clone -q https://github.com/you/site mate && cd mate && git push -q origin --delete old-banner && cd ~ && rm -rf mate && cd site
check: run git rev-parse origin/old-banner => unknown revision
check: nobranch old-banner
check: branch main
check: remote origin
hint: `git branch -a` still shows `remotes/origin/old-banner`, but GitHub does not have it any more.
hint: A normal fetch only adds and updates. One option makes it also remove remote branches that are gone.
hint: `git fetch --prune`, then `git branch -d old-banner`.
```

```solution
git fetch --prune
git branch -d old-banner
```
