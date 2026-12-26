---
title: The level you built in thin air
difficulty: Hard
tags: reflog, detached, cherry-pick
---

You looked around an old commit, then built level 3 and a boss fight right there, without a branch. Then you switched back to `main` and fixed the title. Your two commits seem to have vanished. The reflog remembers them.

```mission
goal: Get the `Add level 3` and `Add boss fight` commits onto `main`, on top of the title fix. Stay on `main`.
setup: mkdir game && cd game && git init -q && echo "level 1" > level1.txt && echo "Gaem" > title.txt && git add . && git commit -q -m "Start the game"
setup: git switch -q --detach HEAD
setup: echo "level 3" > level3.txt && git add . && git commit -q -m "Add level 3"
setup: echo "boss" > boss.txt && git add . && git commit -q -m "Add boss fight"
setup: git switch -q main && echo "Game" > title.txt && git commit -q -a -m "Fix title"
check: head main
check: tracked level3.txt
check: tracked boss.txt
check: contains title.txt Game
check: commits 4
check: nooperation
check: clean
hint: `git reflog` lists every place HEAD has been, even commits no branch points at.
hint: Find the two lost commits in that list. `HEAD@{N}` names line N.
hint: `git cherry-pick HEAD@{3} HEAD@{2}` copies them in order (check the numbers in your reflog). `git merge HEAD@{2}` also works.
```

```solution
git reflog
# the lost commits are HEAD@{3} (Add level 3) and HEAD@{2} (Add boss fight)
git cherry-pick HEAD@{3} HEAD@{2}
```
