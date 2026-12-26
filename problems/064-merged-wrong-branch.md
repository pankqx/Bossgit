---
title: Merged the wrong branch
difficulty: Medium
tags: merge, undo, reset
---

You meant to merge `release-notes` but you typed `experiment`. The merge is done but not pushed. You want it gone as if it never happened, then the right merge.

```mission
goal: Remove the `experiment` merge from `main` completely, then merge `release-notes` instead. Keep the `experiment` branch itself.
setup: mkdir app && cd app && git init -q && echo "app" > app.txt && git add . && git commit -q -m "Start"
setup: git switch -q -c experiment && echo "risky" > lab.txt && git add . && git commit -q -m "Risky lab work"
setup: git switch -q main && git switch -q -c release-notes && echo "v2 notes" > notes.txt && git add . && git commit -q -m "Write release notes"
setup: git switch -q main && echo "menu" > menu.txt && git add . && git commit -q -m "Update menu"
setup: git merge -q experiment
check: head main
check: neverin lab.txt
check: merged release-notes
check: tracked notes.txt
check: tracked menu.txt
check: branch experiment
check: clean
hint: The merge was not pushed, so you may move `main` back to before it.
hint: A merge commit's first parent (`HEAD~1`) is where `main` was before the merge.
hint: `git reset --hard HEAD~1`, then `git merge release-notes`.
```

```solution
git reset --hard HEAD~1
git merge release-notes
```
