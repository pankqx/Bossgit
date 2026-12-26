---
title: A fix that does not fit
difficulty: Hard
tags: cherry-pick, conflicts
---

The `release-1` branch is what customers run. On `main` someone bumped the version, and right after that fixed a greeting typo. You want the typo fix on the release, but the version line next to it differs, so the cherry-pick stops with a conflict.

```mission
goal: Bring the `Fix greeting typo` commit onto `release-1`. The file must say `greeting hello` and still say `version 1`. Finish the cherry-pick.
setup: mkdir app && cd app && git init -q && echo "version 1" > app.txt && echo "greeting helo" >> app.txt && git add . && git commit -q -m "Start the app"
setup: git branch release-1
setup: echo "version 2" > app.txt && echo "greeting helo" >> app.txt && git commit -q -a -m "Bump to version 2"
setup: echo "version 2" > app.txt && echo "greeting hello" >> app.txt && git commit -q -a -m "Fix greeting typo"
check: head release-1
check: contains app.txt version 1
check: contains app.txt greeting hello
check: lacks app.txt version 2
check: lacks app.txt <<<<<<<
check: message Fix greeting typo
check: exactcommits 2
check: nooperation
check: clean
hint: Switch to `release-1` and cherry-pick `main` (the fix is its newest commit).
hint: When it stops, write the file the way the release needs it. Keep its version line.
hint: `echo "version 1" > app.txt`, `echo "greeting hello" >> app.txt`, `git add app.txt`, then `git cherry-pick --continue`.
```

```solution
git switch release-1
git cherry-pick main
echo "version 1" > app.txt
echo "greeting hello" >> app.txt
git add app.txt
git cherry-pick --continue
```
