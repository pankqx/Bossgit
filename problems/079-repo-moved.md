---
title: The repository moved
difficulty: Medium
tags: remotes, push
---

Your shop's code moved from the `oldco` account to the new company account. The old address will be switched off soon, and you have a commit nobody has seen yet.

```mission
goal: Point `origin` at `https://github.com/newco/shop`, then push `main` there.
setup: bossgit github https://github.com/oldco/shop && bossgit github https://github.com/newco/shop
setup: mkdir shop && cd shop && git init -q && echo "# Shop" > README.md && git add . && git commit -q -m "Start the shop"
setup: git remote add origin https://github.com/oldco/shop && git push -q -u origin main
setup: echo "tea 3" > prices.txt && git add . && git commit -q -m "Add prices"
check: run git remote get-url origin => https://github.com/newco/shop
check: pushed main
check: branchhas origin/main prices.txt
hint: `git remote -v` shows where `origin` points now.
hint: You can change a remote's address without removing it: `git remote set-url`.
hint: `git remote set-url origin https://github.com/newco/shop`, then `git push`.
```

```solution
git remote set-url origin https://github.com/newco/shop
git push
```
