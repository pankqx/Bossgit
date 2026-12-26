---
title: Ship a patch release
difficulty: Hard
tags: tags, branches, cherry-pick
---

Version 1.0 has a checkout crash. `main` already has the fix, but also two new features that are not ready for customers. You need a 1.0.1 that is exactly 1.0 plus the fix.

```mission
goal: Make a branch `hotfix-1.0` from the tag `v1.0`, put only the `Fix checkout crash` commit on it, and mark the result with an annotated tag `v1.0.1` with the message `Patch release`.
setup: mkdir shop && cd shop && git init -q && echo "checkout crashes" > checkout.txt && git add . && git commit -q -m "Release 1.0" && git tag v1.0
setup: echo "wishlist" > wishlist.txt && git add . && git commit -q -m "Add wishlist"
setup: echo "checkout works" > checkout.txt && git commit -q -a -m "Fix checkout crash"
setup: echo "reviews" > reviews.txt && git add . && git commit -q -m "Add reviews"
check: branch hotfix-1.0
check: same hotfix-1.0~1 v1.0
check: run git show hotfix-1.0:checkout.txt => checkout works
check: branchlacks hotfix-1.0 wishlist.txt
check: branchlacks hotfix-1.0 reviews.txt
check: same v1.0.1 hotfix-1.0
check: run git cat-file -t v1.0.1 => tag
check: run git show v1.0.1 => Patch release
hint: Three steps: a branch from the tag, a cherry-pick, a tag.
hint: The fix is the second-newest commit on `main`, so `main~1` names it.
hint: `git switch -c hotfix-1.0 v1.0`, `git cherry-pick main~1`, `git tag -a v1.0.1 -m "Patch release"`.
```

```solution
git switch -c hotfix-1.0 v1.0
git cherry-pick main~1
git tag -a v1.0.1 -m "Patch release"
```
