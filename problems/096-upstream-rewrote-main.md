---
title: Someone rewrote main under you
difficulty: Hard
tags: rebase, onto, remotes, force push
---

The team lead replaced the `Config draft` commit on GitHub with a better `Config` commit and force pushed `main`. Your `feature` branch was built on the old draft. A plain `git rebase origin/main` would try to replay the old draft too, and crash into a conflict.

```mission
goal: Make your `main` match `origin/main`. Move `feature` so it has only your `My feature` commit, directly on top of `origin/main`.
setup: bossgit github https://github.com/team/app
setup: mkdir app && cd app && git init -q && echo "v1" > app.txt && git add . && git commit -q -m "Start" && echo "wip" > config.txt && git add . && git commit -q -m "Config draft"
setup: git remote add origin https://github.com/team/app && git push -q -u origin main
setup: git switch -q -c feature && echo "shiny" > feature.txt && git add . && git commit -q -m "My feature"
setup: cd ~ && git clone -q https://github.com/team/app lead && cd lead && echo "final" > config.txt && git commit -q -a --amend -m "Config" && git push -q -f && cd ~ && rm -rf lead && cd app
setup: git fetch -q
check: same main origin/main
check: same feature~1 origin/main
check: branchhas feature feature.txt
check: run git show feature:config.txt => final
check: nooperation
hint: Your old `main` still points at the old draft. That makes it the perfect "old base".
hint: `git rebase --onto NEW OLD BRANCH` replays only the commits of BRANCH after OLD: `git rebase --onto origin/main main feature`.
hint: Then fix `main` itself: `git branch -f main origin/main`.
```

```solution
git log --oneline --all
git rebase --onto origin/main main feature
git branch -f main origin/main
```
