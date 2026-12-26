---
title: Commit every edit, skip the draft
difficulty: Easy
tags: basics, commit, staging
---

You fixed typos in two blog posts. You also started a new draft that is not ready. You want one commit with both fixes and nothing else.

```mission
goal: Make **one** new commit with the changes to `hello.md` and `about.md`. `draft.md` must stay untracked.
setup: mkdir blog && cd blog && git init -q && echo "Helo world" > hello.md && echo "I write abuot food" > about.md && git add . && git commit -q -m "First posts"
setup: echo "Hello world" > hello.md && echo "I write about food" > about.md && echo "Half an idea" > draft.md
check: exactcommits 2
check: run git show HEAD:hello.md => Hello world
check: run git show HEAD:about.md => I write about food
check: untracked draft.md
hint: There is a `git commit` option that stages every change to files Git already tracks.
hint: New files are not touched by it, so the draft stays out.
hint: `git commit -a -m "Fix typos"`.
```

```solution
git commit -a -m "Fix typos"
```
