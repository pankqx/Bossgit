---
title: Throw away two bad commits
difficulty: Easy
tags: undo, reset
---

You tried neon colours for the shop and made two commits. They look awful. You never pushed them, so you want them gone, files and all.

```mission
goal: Remove the last **two** commits completely. The files must go back to how they were after `Add cart`.
setup: mkdir shop && cd shop && git init -q && echo "color: white" > style.css && git add . && git commit -q -m "Start the shop"
setup: echo "cart" > cart.txt && git add . && git commit -q -m "Add cart"
setup: echo "color: neon green" > style.css && git commit -q -a -m "Try neon colours"
setup: echo "border: neon pink" >> style.css && git commit -q -a -m "More neon"
check: exactcommits 2
check: message Add cart
check: lacks style.css neon
check: clean
hint: `git reset` moves the branch back. Which mode also changes the files?
hint: `HEAD~2` means "two commits before HEAD".
hint: `git reset --hard HEAD~2`.
```

```solution
git reset --hard HEAD~2
```
