---
title: Hide the new file too
difficulty: Easy
tags: stash
---

You are halfway through a banner: one changed file and one brand new file. Your boss wants a demo of the clean app right now.

```mission
goal: Put **all** your work away in the stash, including the new file `banner.js`. The folder must be clean afterwards.
setup: mkdir app && cd app && git init -q && echo "start()" > app.js && git add . && git commit -q -m "Start"
setup: echo "showBanner()" >> app.js && echo "banner code" > banner.js
check: stash 1
check: clean
check: nofile banner.js
check: run git stash show => banner.js
hint: A plain `git stash` skips files Git has never tracked.
hint: There is a flag that includes untracked files.
hint: `git stash -u`.
```

```solution
git stash -u
```
