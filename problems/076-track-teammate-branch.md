---
title: Work on a teammate's branch
difficulty: Easy
tags: remotes, branches, tracking
---

Sam pushed a `login` branch and asked you to finish it. You only have `main` on your laptop.

```mission
goal: Get a local `login` branch that tracks `origin/login`, and be on it.
setup: bossgit github https://github.com/team/app
setup: mkdir sam && cd sam && git init -q && echo "app" > app.txt && git add . && git commit -q -m "Start"
setup: git remote add origin https://github.com/team/app && git push -q -u origin main
setup: git switch -q -c login && echo "form" > login.txt && git add . && git commit -q -m "Login form" && git push -q -u origin login
setup: cd ~ && rm -rf sam && git clone -q https://github.com/team/app app && cd app
check: head login
check: same login origin/login
check: config branch.login.remote origin
hint: `git branch -a` shows `remotes/origin/login`.
hint: If a branch only exists on the remote, `git switch` can make a local one for you.
hint: `git switch login`.
```

```solution
git branch -a
git switch login
```
