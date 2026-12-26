---
title: Bring back a reverted feature
difficulty: Medium
tags: undo, revert
---

Last week dark mode was reverted because of a bug. The bug is fixed now and people want dark mode back. Since then someone also added a footer, and that must stay.

```mission
goal: Bring dark mode (`theme.txt`) back with a **new** commit. Keep the footer and do not rewrite or remove any commit.
setup: mkdir app && cd app && git init -q && echo "app" > app.txt && git add . && git commit -q -m "Start"
setup: echo "dark" > theme.txt && git add . && git commit -q -m "Add dark mode"
setup: git revert -q HEAD
setup: echo "footer" > footer.txt && git add . && git commit -q -m "Add footer"
check: contains theme.txt dark
check: tracked theme.txt
check: tracked footer.txt
check: exactcommits 5
check: run git log --oneline => Revert "Add dark mode"
check: clean
hint: A revert is a normal commit. You can undo it the same way you undo any commit.
hint: `git log --oneline` shows the revert commit. It is one before the footer.
hint: `git revert HEAD~1`.
```

```solution
git log --oneline
git revert HEAD~1
```
