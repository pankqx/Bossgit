---
title: Boss: Hotfix on release day
difficulty: Hard
tags: boss, branches, cherry-pick, pull, push, team
---

Customers on the `release` branch are charged without tax. The fix must go into `main` **and** into `release`. The new dashboard on `main` is not ready, so it must not reach `release`. Also, Sam pushed a translation to `release` this morning, and you have not pulled it yet.

```mission
goal: Fix `app.txt` to say `total=price+tax` on `main`. Bring only that fix to `release`, keep Sam's translation there, and push both branches.
setup: bossgit github https://github.com/you/shop
setup: mkdir shop && cd shop && git init -q && echo "total=price" > app.txt && git add . && git commit -q -m "Version 1.0"
setup: git remote add origin https://github.com/you/shop && git push -q -u origin main
setup: git switch -q -c release && git push -q -u origin release && git switch -q main
setup: echo "charts" > dashboard.txt && git add . && git commit -q -m "New dashboard (not ready)" && git push -q
setup: bossgit teammate https://github.com/you/shop lang.txt --branch=release Hindi and Kannada
check: run git show main:app.txt => total=price+tax
check: run git show release:app.txt => total=price+tax
check: branchhas release lang.txt
check: branchlacks release dashboard.txt
check: branchhas main dashboard.txt
check: pushed main
check: pushed release
check: nooperation
hint: Fix it on `main` first: write the new line into `app.txt`, commit, and push.
hint: `git switch release`, then `git pull` to get Sam's translation. `git cherry-pick main` copies just your fix.
hint: `git push` from `release`. Check both branches with `git log --oneline --all`.
```

```solution
echo "total=price+tax" > app.txt
git commit -a -m "Add tax to the total"
git push
git switch release
git pull
git cherry-pick main
git push
```
