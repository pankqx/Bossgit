---
title: Every new project starts on trunk
difficulty: Easy
tags: config, init
---

Your game studio calls its main branch `trunk`. You are tired of renaming it in every new project.

```mission
goal: Make Git start **every** new repository on a branch called `trunk`. Then turn the `puzzle` folder into a repository.
setup: mkdir puzzle
check: run git config --global init.defaultBranch => trunk
check: cwd puzzle
check: repo
check: head trunk
hint: The setting is `init.defaultBranch`. Save it for every repository.
hint: `git config --global init.defaultBranch trunk`.
hint: Then `cd puzzle` and `git init`.
```

```solution
git config --global init.defaultBranch trunk
cd puzzle
git init
```
