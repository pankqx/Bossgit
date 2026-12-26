---
title: Remove one commit from the middle
difficulty: Medium
tags: rebase, history, rewrite
---

Three commits ago you added a debug file by mistake. Then you made a good commit after it. Nothing is pushed yet, so you can rewrite history. Reverting would leave the debug file in the history, and you do not want that.

```mission
goal: Remove only the `Add debug logging` commit from `main`. Keep `Add menu` and `Add prices`, in that order.
setup: mkdir cafe && cd cafe && git init -q && echo "# Cafe" > README.md && git add . && git commit -q -m "Start"
setup: echo "coffee" > menu.txt && git add . && git commit -q -m "Add menu"
setup: echo "log everything" > debug.txt && git add . && git commit -q -m "Add debug logging"
setup: echo "coffee 3" > prices.txt && git add . && git commit -q -m "Add prices"
check: neverin debug.txt
check: tracked menu.txt
check: tracked prices.txt
check: exactcommits 3
check: run git log --oneline -1 => Add prices
check: nooperation
hint: `git rebase --onto NEWBASE OLDBASE` replays only the commits after OLDBASE, on top of NEWBASE.
hint: Here OLDBASE is the debug commit (`HEAD~1`), and NEWBASE is the commit just before it (`HEAD~2`).
hint: `git rebase --onto HEAD~2 HEAD~1`.
```

```solution
git log --oneline
git rebase --onto HEAD~2 HEAD~1
```
