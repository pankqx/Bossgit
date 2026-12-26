---
title: One tidy commit for a messy branch
difficulty: Medium
tags: merge, squash
---

Your `about` branch has three commits called things like `wip` and `more wip`. The team wants the work on `main` as **one** clean commit, with no merge commit.

```mission
goal: Put all the work from `about` onto `main` as a single new commit called `Add about page`. The history of `main` must stay a straight line.
setup: mkdir site && cd site && git init -q && echo "home" > index.html && git add . && git commit -q -m "Start the site"
setup: git switch -q -c about && echo "about us" > about.html && git add . && git commit -q -m "wip"
setup: echo "our team" >> about.html && git commit -q -a -m "more wip" && echo "contact" >> about.html && git commit -q -a -m "wip again"
setup: git switch -q main && echo "news" > news.html && git add . && git commit -q -m "Add news"
check: head main
check: exactcommits 3
check: linear
check: message Add about page
check: contains about.html our team
check: contains about.html contact
check: clean
hint: `git merge` has an option that brings the changes in but does not make a merge commit.
hint: `git merge --squash about` stages everything. Then you commit it yourself.
hint: `git merge --squash about`, then `git commit -m "Add about page"`.
```

```solution
git merge --squash about
git commit -m "Add about page"
```
