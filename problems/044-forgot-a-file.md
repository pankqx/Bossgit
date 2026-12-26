---
title: Forgot a file in the last commit
difficulty: Easy
tags: commit, amend
---

You committed level 2 of your game, but you forgot its map file. Nobody has seen the commit yet, so you can still fix it in place.

```mission
goal: Put `level2-map.txt` into the last commit. Do **not** make a new commit, and keep the message `Add level 2`.
setup: mkdir game && cd game && git init -q && echo "level 1" > level1.txt && git add . && git commit -q -m "Add level 1"
setup: echo "level 2" > level2.txt && git add level2.txt && git commit -q -m "Add level 2" && echo "map of level 2" > level2-map.txt
check: exactcommits 2
check: tracked level2-map.txt
check: tracked level2.txt
check: message Add level 2
check: clean
hint: First stage the forgotten file.
hint: `git commit --amend` replaces the last commit with a new version.
hint: `git add level2-map.txt`, then `git commit --amend --no-edit` keeps the message.
```

```solution
git add level2-map.txt
git commit --amend --no-edit
```
