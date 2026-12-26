---
title: Start over from GitHub
difficulty: Easy
tags: undo, reset, remotes
---

You played around on your laptop: two silly commits and a messy file. None of it was pushed. You want your `main` to be exactly what is on GitHub again.

```mission
goal: Make your local `main` match `origin/main` exactly. Throw away the local commits and the unsaved edit.
setup: bossgit github https://github.com/you/zine
setup: git init -q && echo "# Zine" > README.md && git add . && git commit -q -m "Start the zine"
setup: git remote add origin https://github.com/you/zine && git push -q -u origin main
setup: echo "lol" > joke.txt && git add . && git commit -q -m "Test" && echo "lol 2" >> joke.txt && git commit -q -a -m "Test again"
setup: echo "random stuff" >> README.md
check: same main origin/main
check: exactcommits 1
check: nofile joke.txt
check: clean
hint: `origin/main` is your copy of what GitHub has. You can reset to it like to any commit.
hint: You also want the files to change, not just the branch.
hint: `git reset --hard origin/main`.
```

```solution
git reset --hard origin/main
```
