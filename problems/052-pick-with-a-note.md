---
title: Copy a fix and say where it came from
difficulty: Easy
tags: cherry-pick
---

The `dev` branch has a price typo fix that main needs now. Your team likes every copied commit to say which commit it was copied from, so people can trace it later.

```mission
goal: Copy only the `Fix price typo` commit onto `main`, with a note in the message that says where it was picked from.
setup: mkdir shop && cd shop && git init -q && echo "shirt 2O" > prices.txt && git add . && git commit -q -m "Add prices"
setup: git switch -q -c dev && echo "chat" > chat.txt && git add . && git commit -q -m "Add chat"
setup: echo "shirt 20" > prices.txt && git commit -q -a -m "Fix price typo" && git switch -q main
check: head main
check: contains prices.txt shirt 20
check: nottracked chat.txt
check: message Fix price typo
check: run git log -1 => cherry picked from commit
hint: `git cherry-pick` copies one commit onto the branch you are on.
hint: The fix is the newest commit on `dev`, so `dev` names it. One extra flag adds the note.
hint: `git cherry-pick -x dev`.
```

```solution
git cherry-pick -x dev
```
