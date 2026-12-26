---
title: Mark a branch as merged, take nothing
difficulty: Hard
tags: internals, plumbing, merge, commit-tree
---

The `old-experiment` branch was a dead end. The team wants history to show it was looked at and closed, so it should count as merged into `main`. But none of its files may come into `main`.

```mission
goal: Make `main` end with a merge commit that has `old-experiment` as its second parent, while the files on `main` stay exactly as they are now.
setup: mkdir app && cd app && git init -q && echo "# App" > README.md && git add . && git commit -q -m "Start"
setup: git switch -q -c old-experiment && echo "wild idea" > experiment.txt && git add . && git commit -q -m "Experiment"
setup: git switch -q main && echo "real work" > work.txt && git add . && git commit -q -m "Real work"
check: head main
check: parents 2
check: merged old-experiment
check: branchlacks main experiment.txt
check: tracked work.txt
check: clean
hint: A merge commit is just a commit with two parents. `git commit-tree` lets you pick the parents and the tree.
hint: `HEAD^{tree}` names the tree of the commit you are on now.
hint: `git commit-tree HEAD^{tree} -p HEAD -p old-experiment -m "Close old experiment"`, then `git update-ref refs/heads/main ID`.
```

```solution
git commit-tree HEAD^{tree} -p HEAD -p old-experiment -m "Close old experiment"
git update-ref refs/heads/main $LAST
```
