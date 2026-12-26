---
title: Retire the old menu
difficulty: Easy
tags: basics, rm
---

The cafe stopped serving its winter menu. The file `old-menu.txt` should leave the project for good, and Git should know about it.

```mission
goal: Delete `old-menu.txt` from the folder **and** from Git, then commit the change. Keep `menu.txt`.
setup: mkdir cafe && cd cafe && git init -q && echo "pasta 10" > menu.txt && echo "winter soup 4" > old-menu.txt && git add . && git commit -q -m "Add menus"
check: nofile old-menu.txt
check: nottracked old-menu.txt
check: tracked menu.txt
check: exactcommits 2
check: clean
hint: Git has its own delete command that also stages the delete.
hint: `git rm FILE` removes the file and stages that.
hint: `git rm old-menu.txt`, then `git commit -m "Remove the old menu"`.
```

```solution
git rm old-menu.txt
git commit -m "Remove the old menu"
```
