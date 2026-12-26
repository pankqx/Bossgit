---
title: Start a fix from the release
difficulty: Easy
tags: branches, tags
---

A customer found a bug in version 1.0. Main has moved on since then, so the fix must start from exactly what was released.

```mission
goal: Create a branch `fix-1.0` that starts at the tag `v1.0`, and switch to it.
setup: mkdir app && cd app && git init -q && echo "v1" > app.txt && git add . && git commit -q -m "Release 1.0" && git tag v1.0
setup: echo "search" > search.txt && git add . && git commit -q -m "Add search"
setup: echo "chat" > chat.txt && git add . && git commit -q -m "Add chat"
check: head fix-1.0
check: same fix-1.0 v1.0
hint: `git switch -c NAME` makes a branch and switches to it.
hint: You can add a starting point after the name: a commit, a branch or a tag.
hint: `git switch -c fix-1.0 v1.0`.
```

```solution
git switch -c fix-1.0 v1.0
```
