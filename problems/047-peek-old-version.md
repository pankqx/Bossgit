---
title: Peek at an old version
difficulty: Easy
tags: history, show
---

The chef wants to compare today's sauce with the very first recipe. You do not want to change `sauce.txt` or go back in time. You just want a copy of the old one next to it.

```mission
goal: Save the **first** commit's version of `sauce.txt` into a new file `old-sauce.txt`. Do not change `sauce.txt` and make no commits.
setup: mkdir kitchen && cd kitchen && git init -q && echo "tomato and basil" > sauce.txt && git add . && git commit -q -m "First sauce"
setup: echo "tomato and garlic" > sauce.txt && git commit -q -a -m "More garlic"
setup: echo "tomato and chili" > sauce.txt && git commit -q -a -m "Spicy sauce"
check: contains old-sauce.txt tomato and basil
check: contains sauce.txt tomato and chili
check: untracked old-sauce.txt
check: exactcommits 3
hint: `git show REV:FILE` prints a file as it was in a commit.
hint: The first of three commits is `HEAD~2`. A `>` saves what a command prints into a file.
hint: `git show HEAD~2:sauce.txt > old-sauce.txt`.
```

```solution
git show HEAD~2:sauce.txt > old-sauce.txt
```
