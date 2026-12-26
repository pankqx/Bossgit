---
title: Boss: Monday morning
difficulty: Hard
tags: boss, stash, pull, rebase, conflicts, push, team
---

Monday, 9 a.m. You have one commit nobody has seen yet, and an unsaved edit in `notes.txt`. Over the weekend Sam pushed a change to `menu.txt`, the same file your commit touches. Your team wants a straight-line history, so no merge commits.

```mission
goal: Put your `Add cake` commit on top of Sam's commit as a straight line, with both `tea` and `cake` in `menu.txt`. Then commit your `notes.txt` edit too, and push `main`. Leave no stash and nothing uncommitted.
setup: bossgit github https://github.com/team/cafe
setup: mkdir cafe && cd cafe && git init -q && echo "coffee" > menu.txt && echo "todo" > notes.txt && git add . && git commit -q -m "Start"
setup: git remote add origin https://github.com/team/cafe && git push -q -u origin main
setup: bossgit teammate https://github.com/team/cafe menu.txt tea
setup: echo "cake" >> menu.txt && git commit -q -a -m "Add cake"
setup: echo "call the baker" >> notes.txt
check: pushed main
check: linear
check: contains menu.txt tea
check: contains menu.txt cake
check: lacks menu.txt <<<<<<<
check: run git show HEAD:notes.txt => call the baker
check: run git log --oneline => Add cake
check: stash 0
check: clean
check: nooperation
hint: `git pull --rebase` refuses while you have an unsaved edit. `git stash` puts it aside first.
hint: The rebase stops on `menu.txt`. Write all three lines (`coffee`, `tea`, `cake`), `git add menu.txt`, then `git rebase --continue`.
hint: `git stash pop` brings your notes back. Commit them, then `git push`.
```

```solution
git stash
git pull --rebase
echo "coffee" > menu.txt
echo "tea" >> menu.txt
echo "cake" >> menu.txt
git add menu.txt
git rebase --continue
git stash pop
git commit -am "Note to call the baker"
git push
```
