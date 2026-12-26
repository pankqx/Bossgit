---
title: Borrow one file from a branch
difficulty: Medium
tags: restore, branches
---

The `redesign` branch has a lovely new logo, but its new colours are not ready. The boss wants the logo on `main` today, and only the logo.

```mission
goal: On `main`, make one new commit that brings in `logo.svg` from `redesign`. Do not merge, and leave `style.css` as it is on `main`.
setup: mkdir site && cd site && git init -q && echo "old logo" > logo.svg && echo "color: white" > style.css && git add . && git commit -q -m "Start the site"
setup: git switch -q -c redesign && echo "new round logo" > logo.svg && git commit -q -a -m "New logo"
setup: echo "color: dark" > style.css && git commit -q -a -m "Dark colours" && git switch -q main
check: head main
check: exactcommits 2
check: parents 1
check: contains logo.svg new round logo
check: contains style.css color: white
check: clean
hint: You can copy a single file out of another branch without switching to it.
hint: `git restore --source BRANCH FILE` (or `git checkout BRANCH -- FILE`) puts that version in your folder.
hint: `git restore --source redesign logo.svg`, then `git add logo.svg` and commit.
```

```solution
git restore --source redesign logo.svg
git add logo.svg
git commit -m "Use the new logo"
```
