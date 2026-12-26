---
title: Pick the right stash
difficulty: Medium
tags: stash
---

You stashed two ideas: dark mode first, then a bigger font. Now you want to keep working on dark mode. The font idea should wait in the stash.

```mission
goal: Bring back only the `dark mode` stash and remove it from the stash list. The `big font` stash must stay.
setup: mkdir app && cd app && git init -q && echo "theme: light" > theme.css && echo "font: 12px" > font.css && git add . && git commit -q -m "Start"
setup: echo "theme: dark" > theme.css && git stash push -q -m "dark mode"
setup: echo "font: 20px" > font.css && git stash push -q -m "big font"
check: stash 1
check: contains theme.css theme: dark
check: contains font.css font: 12px
check: run git stash list => big font
check: modified theme.css
hint: `git stash list` shows every entry. The newest one is `stash@{0}`.
hint: `pop` takes an entry name, like `stash@{1}`.
hint: `git stash pop stash@{1}`.
```

```solution
git stash list
git stash pop stash@{1}
```
