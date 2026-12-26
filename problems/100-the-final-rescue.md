---
title: Boss: The final rescue
difficulty: Hard
tags: boss, rescue, reflog, rebase, push
---

Late last night you ran `git reset --hard HEAD~2` on your `profile` branch and lost two commits you never pushed. This morning Sam pushed a new commit to `main`. Your team wants `profile` up on GitHub today, on top of the newest `main`, as a straight line.

```mission
goal: Get both lost commits back on `profile`, rebase `profile` onto the newest `origin/main`, and push it to GitHub with tracking set.
setup: bossgit github https://github.com/team/social
setup: mkdir social && cd social && git init -q && echo "# Social" > README.md && git add . && git commit -q -m "Start"
setup: git remote add origin https://github.com/team/social && git push -q -u origin main
setup: git switch -q -c profile && echo "photo" > photo.txt && git add . && git commit -q -m "Profile photo" && echo "bio" > bio.txt && git add . && git commit -q -m "Profile bio"
setup: git reset -q --hard HEAD~2
setup: bossgit teammate https://github.com/team/social feed.txt The news feed
check: head profile
check: branchhas profile photo.txt
check: branchhas profile bio.txt
check: branchhas profile feed.txt
check: same profile~2 origin/main
check: linear
check: pushed profile
check: config branch.profile.remote origin
check: nooperation
hint: `git reflog` still knows the commit you were on before the reset. Here it is `HEAD@{1}`.
hint: `git reset --hard HEAD@{1}` brings both commits back. Then `git fetch` to see Sam's new `main`.
hint: `git rebase origin/main`, then `git push -u origin profile`.
```

```solution
git reflog
git reset --hard HEAD@{1}
git fetch
git rebase origin/main
git push -u origin profile
```
