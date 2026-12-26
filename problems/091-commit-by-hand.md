---
title: A commit without git commit
difficulty: Hard
tags: internals, plumbing, commit-tree
---

An interviewer asks: "What does `git commit` really do?" Show them. A commit is a tree (the snapshot), a parent, an author and a message. Then a branch name is moved to it.

```mission
goal: Turn what is staged into a commit on `main` with the message `Made by hand`, using only `git write-tree`, `git commit-tree` and `git update-ref`.
setup: mkdir lab && cd lab && git init -q && echo "v1" > notes.txt && git add . && git commit -q -m "Start"
setup: echo "v2" > notes.txt && git add notes.txt
check: head main
check: message Made by hand
check: exactcommits 2
check: run git show HEAD:notes.txt => v2
check: clean
hint: `git write-tree` saves the staged files as a tree and prints its id.
hint: `git commit-tree TREE -p HEAD -m "Made by hand"` makes a commit object and prints its id. No branch moves yet.
hint: `git update-ref refs/heads/main COMMIT` moves `main` to your new commit.
```

```solution
git write-tree
git commit-tree $LAST -p HEAD -m "Made by hand"
git update-ref refs/heads/main $LAST
```
