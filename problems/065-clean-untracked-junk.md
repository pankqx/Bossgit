---
title: Sweep away the junk, keep the secrets
difficulty: Medium
tags: clean, gitignore
---

Your project is full of debug files and a `tmp` folder from old test runs. None of them were ever added to Git. Your `.env` file is ignored on purpose and must stay, because it holds your local settings.

```mission
goal: Delete every untracked file and folder in the project, but keep the ignored `.env` file.
setup: mkdir app && cd app && git init -q && echo ".env" > .gitignore && echo "start()" > app.js && git add . && git commit -q -m "Start"
setup: echo "KEY=local" > .env && echo "log" > debug-1.txt && echo "log" > debug-2.txt && mkdir tmp && echo "cache" > tmp/cache1.txt && echo "cache" > tmp/cache2.txt
check: nofile debug-1.txt
check: nofile debug-2.txt
check: nofile tmp
check: file .env
check: tracked app.js
check: clean
hint: `git clean` deletes untracked files. `-n` shows what it would delete without doing it.
hint: It needs `-f` to really delete, and `-d` to include folders. It leaves ignored files alone unless you add `-x`.
hint: `git clean -nd` to look, then `git clean -fd`.
```

```solution
git clean -nd
git clean -fd
```
