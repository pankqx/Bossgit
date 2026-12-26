---
title: Split a mixed-up branch
difficulty: Hard
tags: branches, cherry-pick, history
---

On `work` you did two things at once: a login page and a search box, one commit after the other. The reviewers want two small pull requests, one per feature.

```mission
goal: Make a branch `login` with only the two login commits, and a branch `search` with only the two search commits. Both must start at `main`.
setup: mkdir app && cd app && git init -q && echo "# App" > README.md && git add . && git commit -q -m "Start"
setup: git switch -q -c work && echo "form" > login.txt && git add . && git commit -q -m "Login form"
setup: echo "box" > search.txt && git add . && git commit -q -m "Search box"
setup: echo "button" >> login.txt && git commit -q -a -m "Login button"
setup: echo "results" >> search.txt && git commit -q -a -m "Search results"
setup: git switch -q main
check: same login~2 main
check: same search~2 main
check: branchhas login login.txt
check: branchlacks login search.txt
check: branchhas search search.txt
check: branchlacks search login.txt
check: nooperation
hint: `git log --oneline work` shows the four commits. Counting from the tip, login is `work~3` and `work~1`.
hint: `git switch -c login main`, then `git cherry-pick work~3 work~1`.
hint: Do the same for search: `git switch -c search main`, then `git cherry-pick work~2 work`.
```

```solution
git log --oneline work
git switch -c login main
git cherry-pick work~3 work~1
git switch -c search main
git cherry-pick work~2 work
```
