---
title: Push with a different name
difficulty: Medium
tags: remotes, push, upstream
---

Your team has a rule: hotfix branches on GitHub must be called `hotfix-` and the ticket number. Your branch is just called `fix`, and the ticket is 42. You like the short name on your laptop.

```mission
goal: Push your `fix` branch to GitHub as `hotfix-42`, and make it the upstream of `fix`, so a plain `git push` works next time. Do not create `fix` on GitHub.
setup: bossgit github https://github.com/you/shop
setup: mkdir shop && cd shop && git init -q && echo "total = price" > cart.txt && git add . && git commit -q -m "Cart"
setup: git remote add origin https://github.com/you/shop && git push -q -u origin main
setup: git switch -q -c fix && echo "total = price + tax" > cart.txt && git commit -q -a -m "Add tax to the total"
check: same origin/hotfix-42 fix
check: config branch.fix.remote origin
check: config branch.fix.merge refs/heads/hotfix-42
check: run git rev-parse origin/fix => unknown revision
hint: A push can name the local branch and the remote branch separately.
hint: The form is `LOCAL:REMOTE`, for example `git push origin fix:hotfix-42`.
hint: Add `-u` to remember it: `git push -u origin fix:hotfix-42`.
```

```solution
git push -u origin fix:hotfix-42
```
