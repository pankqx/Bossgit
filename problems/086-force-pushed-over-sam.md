---
title: You force pushed over Sam
difficulty: Medium
tags: rescue, reflog, force push, team
---

This morning you pulled Sam's commit, then ran `git reset --hard HEAD~1` to undo something, made your own commit, and pushed with `--force`. Now Sam's commit is gone from your branch **and** from GitHub. Sam is not happy. Luckily, your reflog saw Sam's commit.

```mission
goal: Put Sam's `Update prices.txt` commit back into `main`, keep your own commit, and push so GitHub has both. No more force pushing.
setup: bossgit github https://github.com/team/cafe
setup: mkdir cafe && cd cafe && git init -q && echo "coffee" > menu.txt && git add . && git commit -q -m "Menu"
setup: git remote add origin https://github.com/team/cafe && git push -q -u origin main
setup: bossgit teammate https://github.com/team/cafe prices.txt coffee 3
setup: git pull -q && git reset -q --hard HEAD~1
setup: echo "open at 8" > hours.txt && git add . && git commit -q -m "Opening hours" && git push -q --force
check: pushed main
check: branchhas main prices.txt
check: branchhas main hours.txt
check: run git log --oneline => Update prices.txt
check: nooperation
hint: `git reflog` lists every commit HEAD has been on. The line from your pull (`merge origin/main: Fast-forward`) is Sam's commit.
hint: Here it is `HEAD@{2}`. `git cherry-pick HEAD@{2}` copies it on top of your commit.
hint: Now your branch only adds to GitHub's, so a normal `git push` works.
```

```solution
git reflog
git cherry-pick HEAD@{2}
git push
```
