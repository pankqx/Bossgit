---
title: Pushed to the wrong remote
difficulty: Medium
tags: remotes, push, branches
---

Your project has two remotes: `public` (open source) and `private` (company only). You just pushed the `secret-plan` branch to `public` by mistake. Act fast.

```mission
goal: Remove `secret-plan` from `public`, and put it on `private` instead.
setup: bossgit github https://github.com/you/tool && bossgit github https://github.com/company/tool
setup: mkdir tool && cd tool && git init -q && echo "tool" > tool.txt && git add . && git commit -q -m "Start"
setup: git remote add public https://github.com/you/tool && git remote add private https://github.com/company/tool
setup: git push -q public main && git push -q private main
setup: git switch -q -c secret-plan && echo "launch in May" > plan.txt && git add . && git commit -q -m "Plan" && git push -q public secret-plan
check: run git rev-parse public/secret-plan => unknown revision
check: same private/secret-plan secret-plan
check: remote public
check: remote private
hint: Two steps: delete the branch from one remote, push it to the other.
hint: `git push public --delete secret-plan`.
hint: Then `git push private secret-plan`.
```

```solution
git push public --delete secret-plan
git push private secret-plan
```
