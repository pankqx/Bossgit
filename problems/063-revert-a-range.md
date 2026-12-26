---
title: Call off the whole sale
difficulty: Medium
tags: undo, revert
---

Marketing launched a sale in three commits: a banner, new prices and an email. The sale is cancelled. The commits are already shared, so you must undo them with new commits, not by rewriting history.

```mission
goal: Undo all three sale commits with new revert commits. Keep the menu from before the sale and keep the sale commits in the history.
setup: mkdir shop && cd shop && git init -q && echo "shirt 20" > prices.txt && echo "menu" > menu.txt && git add . && git commit -q -m "Start the shop"
setup: echo "SALE" > banner.txt && git add . && git commit -q -m "Add sale banner"
setup: echo "shirt 15 sale" > prices.txt && git commit -q -a -m "Sale prices"
setup: echo "Big sale!" > email.txt && git add . && git commit -q -m "Sale email"
check: nofile banner.txt
check: nofile email.txt
check: contains prices.txt shirt 20
check: lacks prices.txt sale
check: tracked menu.txt
check: exactcommits 7
check: run git log --oneline => Add sale banner
check: clean
hint: `git revert` can take more than one commit, or a range like `A..B`.
hint: `HEAD~3..HEAD` means the three newest commits.
hint: `git revert HEAD~3..HEAD`.
```

```solution
git revert HEAD~3..HEAD
```
