---
title: You forgot to stop bisecting
difficulty: Easy
tags: bisect, detective
---

Yesterday you used `git bisect` to hunt a bug, then went home. Today your terminal says HEAD is detached on some old commit.

```mission
goal: End the bisect session and get back to `main`.
setup: mkdir game && cd game && git init -q && echo "level 1" > game.txt && git add . && git commit -q -m "Level 1"
setup: echo "level 2" >> game.txt && git commit -q -a -m "Level 2"
setup: echo "level 3" >> game.txt && git commit -q -a -m "Level 3"
setup: echo "level 4" >> game.txt && git commit -q -a -m "Level 4"
setup: echo "level 5" >> game.txt && git commit -q -a -m "Level 5"
setup: git bisect start HEAD HEAD~4
check: head main
check: run git bisect log => You need to start
check: clean
hint: `git switch main` takes you home, but Git still thinks you are bisecting.
hint: Bisect has a sub-command that ends the hunt and goes back to where you started.
hint: `git bisect reset`.
```

```solution
git bisect reset
```
