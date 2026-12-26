---
title: Force push without losing Sam's work
difficulty: Hard
tags: remotes, force push, force-with-lease, team
---

You squashed your two pushed `feature` commits into one, so now you must force push. But Sam pushed a test commit to `feature` an hour ago, and you never fetched it. A blind `git push --force` would delete Sam's work. `--force-with-lease` only overwrites what you have already seen, so first you must see it, and take it in.

```mission
goal: Publish your squashed `feature` to GitHub with `--force-with-lease`. Sam's `tests.txt` commit must survive on top of your squashed commit, so `feature` has exactly 3 commits.
setup: bossgit github https://github.com/you/shop
setup: mkdir shop && cd shop && git init -q && echo "# Shop" > README.md && git add . && git commit -q -m "Start"
setup: git remote add origin https://github.com/you/shop && git push -q -u origin main
setup: git switch -q -c feature && echo "form v1" > login.txt && git add . && git commit -q -m "Login form" && echo "form v2" > login.txt && git commit -q -a -m "Fix form" && git push -q -u origin feature
setup: bossgit teammate https://github.com/you/shop tests.txt --branch=feature Tests for the login form
setup: git reset -q --soft HEAD~2 && git commit -q -m "Add login form"
check: head feature
check: pushed feature
check: branchhas feature tests.txt
check: branchhas feature login.txt
check: exactcommits 3
check: run git log --oneline -1 HEAD~1 => Add login form
check: nooperation
hint: `git fetch`, then `git log --oneline origin/feature` shows Sam's commit on top of your old two.
hint: You want Sam's one commit on top of your new squashed one. `git cherry-pick origin/feature` copies it.
hint: Now your branch has everything. `git push --force-with-lease`.
```

```solution
git fetch
git log --oneline origin/feature
git cherry-pick origin/feature
git push --force-with-lease
```
