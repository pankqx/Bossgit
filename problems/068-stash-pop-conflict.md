---
title: The stash that would not pop
difficulty: Hard
tags: stash, conflicts
---

You stashed your green text colour, then pulled in a teammate's commit that made the text red. When you pop your stash, it clashes. Git keeps the stash after a clash, so a careless fix leaves an old copy behind.

```mission
goal: Get your stashed change back on top of the teammate's commit, with `color: green` winning. Commit it as `Make text green`. The stash must be empty at the end.
setup: mkdir site && cd site && git init -q && echo "color: blue" > style.css && git add . && git commit -q -m "Start"
setup: echo "color: green" > style.css && git stash -q
setup: bossgit identity Sam sam@team.dev && echo "color: red" > style.css && git commit -q -a -m "Red text for the sale" && bossgit identity
check: stash 0
check: message Make text green
check: run git show HEAD:style.css => color: green
check: lacks style.css <<<<<<<
check: run git log --oneline => Red text for the sale
check: nooperation
check: clean
hint: `git stash pop` brings the change back. Read what it says about the stash entry.
hint: Fix the file, mark it solved with `git add`. The entry is still in `git stash list`.
hint: `echo "color: green" > style.css`, `git add style.css`, `git stash drop`, then commit.
```

```solution
git stash pop
echo "color: green" > style.css
git add style.css
git stash drop
git commit -m "Make text green"
```
