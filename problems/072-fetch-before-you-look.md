---
title: Look before you mix
difficulty: Easy
tags: remotes, fetch
---

Sam says they pushed a new item to the menu. You want to see it first, before it mixes into your own work.

```mission
goal: Download Sam's new commit so `origin/main` has it. Your own `main` and your files must stay as they are.
setup: bossgit github https://github.com/you/cafe
setup: mkdir cafe && cd cafe && git init -q && echo "Coffee" > menu.txt && git add . && git commit -q -m "Menu"
setup: git remote add origin https://github.com/you/cafe && git push -q -u origin main
setup: bossgit teammate https://github.com/you/cafe menu.txt Tea
check: run git log --oneline origin/main => Update menu.txt
check: exactcommits 1
check: lacks menu.txt Tea
check: clean
hint: `git pull` would download **and** merge. You only want the first half.
hint: The first half of a pull has its own command.
hint: `git fetch`, then look with `git log --oneline origin/main`.
```

```solution
git fetch
git log --oneline origin/main
```
