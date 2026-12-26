---
title: Swap two commits
difficulty: Hard
tags: history, rewrite, cherry-pick, reset
---

Your team's rule is "the feature first, then its tests". You did it the other way round. Nothing is pushed, so you can fix the order.

```mission
goal: Reorder the last two commits so `Add feature` comes first and `Add tests` is the newest. Keep both files.
setup: mkdir app && cd app && git init -q && echo "# App" > README.md && git add . && git commit -q -m "Start"
setup: echo "test it" > tests.txt && git add . && git commit -q -m "Add tests"
setup: echo "do it" > feature.txt && git add . && git commit -q -m "Add feature"
check: run git log --oneline -1 => Add tests
check: run git log --oneline -1 HEAD~1 => Add feature
check: exactcommits 3
check: tracked tests.txt
check: tracked feature.txt
check: linear
check: nooperation
hint: First put a safety name on the current tip: `git branch backup`.
hint: Move `main` back two commits with `git reset --hard HEAD~2`. The commits still live on `backup`.
hint: Copy them back in the new order: `git cherry-pick backup backup~1`. Then delete `backup`.
```

```solution
git branch backup
git reset --hard HEAD~2
git cherry-pick backup backup~1
git branch -D backup
```
