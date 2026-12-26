---
title: Skip one, fix the other
difficulty: Hard
tags: rebase, conflicts, skip
---

You have two commits on `feature`: a price fix and a new title. While you worked, `main` set the price to 15, which the team agreed on, and also changed the title. Your price fix is now out of date. Your title is still wanted.

```mission
goal: Rebase `feature` onto `main`. Drop your old price fix and keep main's `price=15`. Keep your title `Big Shop`. Only your title commit should sit on top of `main`.
setup: mkdir shop && cd shop && git init -q && echo "price=10" > price.txt && echo "Shop" > title.txt && git add . && git commit -q -m "Start"
setup: git switch -q -c feature && echo "price=12" > price.txt && git commit -q -a -m "Fix price" && echo "Big Shop" > title.txt && git commit -q -a -m "New title"
setup: git switch -q main && echo "price=15" > price.txt && echo "Shop!" > title.txt && git commit -q -a -m "Price and title update"
setup: git switch -q feature
check: head feature
check: nooperation
check: contains price.txt price=15
check: contains title.txt Big Shop
check: lacks title.txt <<<<<<<
check: same feature~1 main
check: linear
hint: Start with `git rebase main`. The first commit to conflict is your price fix.
hint: You do not want that commit at all, so do not fix it. `git rebase --skip` drops it.
hint: The title commit conflicts next. Write `Big Shop` into `title.txt`, `git add title.txt`, then `git rebase --continue`.
```

```solution
git rebase main
git rebase --skip
echo "Big Shop" > title.txt
git add title.txt
git rebase --continue
```
