---
title: Fix a typo in a remote name
difficulty: Easy
tags: remotes
---

You added your GitHub repository as a remote, but you typed `orgin` instead of `origin`. Every tutorial says `origin`, so let's fix it.

```mission
goal: Rename the remote `orgin` to `origin`. It must still point to the same address.
setup: bossgit github https://github.com/you/notes
setup: mkdir notes && cd notes && git init -q && echo "Ideas" > ideas.txt && git add . && git commit -q -m "Ideas"
setup: git remote add orgin https://github.com/you/notes
check: remote origin
check: run git remote get-url origin => https://github.com/you/notes
check: run git remote get-url orgin => No such remote
hint: `git remote -v` lists your remotes and their addresses.
hint: You do not need to remove and add it again. `git remote` has a sub-command for this.
hint: `git remote rename orgin origin`.
```

```solution
git remote -v
git remote rename orgin origin
```
