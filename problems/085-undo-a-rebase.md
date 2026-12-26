---
title: Undo a rebase
difficulty: Medium
tags: rescue, reflog, rebase
---

You rebased `feature` onto `main` to tidy it up. Then your reviewer said: "Please don't, I already reviewed it on the old base." The rebase finished, so `--abort` is too late.

```mission
goal: Put `feature` back exactly where it was before the rebase. It must not contain main's new commit.
setup: mkdir app && cd app && git init -q && echo "# App" > README.md && git add . && git commit -q -m "Start"
setup: git switch -q -c feature && echo "one" > f1.txt && git add . && git commit -q -m "Feature part 1" && echo "two" > f2.txt && git add . && git commit -q -m "Feature part 2"
setup: git switch -q main && echo "main work" > main2.txt && git add . && git commit -q -m "Main work"
setup: git switch -q feature && git rebase -q main
check: head feature
check: branchlacks feature main2.txt
check: branchhas feature f2.txt
check: exactcommits 3
check: clean
check: nooperation
hint: The reflog remembers every place HEAD has been, even before a rebase.
hint: Run `git reflog` and find the line just before `rebase (start)`.
hint: Here that is `HEAD@{4}`: `git reset --hard HEAD@{4}`.
```

```solution
git reflog
git reset --hard HEAD@{4}
```
