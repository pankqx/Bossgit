---
title: As clean as a fresh clone
difficulty: Medium
tags: clean, ignore, cleanup
---

Your build acts strange, and you suspect old build output. You want the folder to look exactly like a fresh clone: only the files Git tracks. That includes removing ignored files, which a normal clean keeps.

```mission
goal: Delete every file and folder Git does not track, ignored ones too. Keep every tracked file.
setup: mkdir app && cd app && git init -q && mkdir src && echo "run()" > src/app.js && echo "dist/" > .gitignore && echo "*.log" >> .gitignore && git add . && git commit -q -m "Start"
setup: mkdir dist && echo "min" > dist/app.min.js && echo "oops" > debug.log && echo "todo" > scratch.txt
check: nofile dist
check: nofile debug.log
check: nofile scratch.txt
check: file src/app.js
check: file .gitignore
check: clean
hint: `git clean -n` shows what would go, without deleting. Try it first.
hint: `-d` also removes untracked folders, and `-x` also removes ignored files.
hint: `git clean -fdx`.
```

```solution
git clean -ndx
git clean -fdx
```
