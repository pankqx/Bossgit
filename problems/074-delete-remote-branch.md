---
title: Take a branch off GitHub
difficulty: Easy
tags: remotes, push, branches
---

The summer sale is over. You already deleted your local `old-sale` branch, but it is still on GitHub, and it confuses new teammates.

```mission
goal: Delete the `old-sale` branch from GitHub. Keep the remote `origin` and the `main` branch on it.
setup: bossgit github https://github.com/you/shop
setup: mkdir shop && cd shop && git init -q && echo "# Shop" > README.md && git add . && git commit -q -m "Start the shop"
setup: git remote add origin https://github.com/you/shop && git push -q -u origin main
setup: git switch -q -c old-sale && echo "50% off" > sale.txt && git add . && git commit -q -m "Summer sale" && git push -q -u origin old-sale
setup: git switch -q main && git branch -D old-sale
check: run git rev-parse origin/old-sale => unknown revision
check: remote origin
check: pushed main
hint: `git branch -r` shows the branches on GitHub.
hint: Deleting a branch on a remote is a kind of push.
hint: `git push origin --delete old-sale`.
```

```solution
git push origin --delete old-sale
```
