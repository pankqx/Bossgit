---
title: Introduce yourself to Git
difficulty: Easy
tags: config, basics
---

Asha just got a new laptop for the bakery. Git does not know who she is yet, so it refuses to commit.

```mission
goal: Set the name `Asha Rao` and the email `asha@bakery.dev` for **every** repository on this computer, then commit the staged file.
setup: bossgit identity off
setup: mkdir bakery && cd bakery && git init -q && echo "bread, buns" > list.txt && git add list.txt
check: run git config --global user.name => Asha Rao
check: run git config --global user.email => asha@bakery.dev
check: commits 1
check: run git log => Author: Asha Rao <asha@bakery.dev>
check: clean
hint: `git config --global` saves a setting for every repository.
hint: The two settings are `user.name` and `user.email`. Put the name in quotes because it has a space.
hint: `git config --global user.name "Asha Rao"`, the same for `user.email`, then `git commit -m "Add the bread list"`.
```

```solution
git config --global user.name "Asha Rao"
git config --global user.email asha@bakery.dev
git commit -m "Add the bread list"
```
