---
title: Fix a typo three commits back
difficulty: Hard
tags: history, rewrite, rebase, amend
---

The third newest commit on `main` says `Add serch page`. `--amend` only fixes the newest commit, and BossGit has no editor for an interactive rebase. You can still do it by hand. Nothing is pushed yet.

```mission
goal: Change the message `Add serch page` to `Add search page`. Every commit after it must stay, with its files, in the same order.
setup: mkdir shop && cd shop && git init -q && echo "# Shop" > README.md && git add . && git commit -q -m "Start"
setup: echo "find" > search.txt && git add . && git commit -q -m "Add serch page"
setup: echo "cart" > cart.txt && git add . && git commit -q -m "Add cart"
setup: echo "pay" > checkout.txt && git add . && git commit -q -m "Add checkout"
check: head main
check: run git log --oneline -1 HEAD~2 => Add search page
check: run git log --oneline -1 HEAD~1 => Add cart
check: run git log --oneline -1 => Add checkout
check: exactcommits 4
check: tracked search.txt
check: tracked checkout.txt
check: linear
check: nooperation
hint: Go to the commit with the typo: `git switch --detach HEAD~2`. Now `--amend` can fix it.
hint: After `git commit --amend -m "Add search page"`, give the fixed commit a name: `git branch fixed`.
hint: Back on `main`, replay the two later commits onto it: `git rebase --onto fixed main~2`. Then `git branch -d fixed`.
```

```solution
git switch --detach HEAD~2
git commit --amend -m "Add search page"
git branch fixed
git switch main
git rebase --onto fixed main~2
git branch -d fixed
```
