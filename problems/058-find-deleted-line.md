---
title: Who deleted free shipping?
difficulty: Medium
tags: history, log, search, revert
---

The line `free shipping over 50` was in `prices.txt` once. Now it is gone and customers are angry. Find the commit that removed it, then undo just that commit.

```mission
goal: Undo **only** the commit that removed `free shipping over 50`, with a new commit. The hat and socks prices added later must stay.
setup: mkdir shop && cd shop && git init -q && echo "shirt 20" > prices.txt && echo "free shipping over 50" >> prices.txt && echo "cap 10" >> prices.txt && git add . && git commit -q -m "Add prices"
setup: echo "jeans" > stock.txt && git add . && git commit -q -m "Add stock list"
setup: echo "shirt 20" > prices.txt && echo "cap 10" >> prices.txt && git commit -q -a -m "Tidy prices"
setup: echo "hat 15" >> prices.txt && git commit -q -a -m "Add hats"
setup: echo "socks 5" >> prices.txt && git commit -q -a -m "Add socks"
check: contains prices.txt free shipping over 50
check: contains prices.txt hat 15
check: contains prices.txt socks 5
check: exactcommits 6
check: run git log --oneline => Tidy prices
check: clean
hint: `git log -S "TEXT"` lists commits that added or removed TEXT.
hint: It shows two commits. The newer one is the one that removed the line.
hint: `git log -S "free shipping" --oneline`, then `git revert HASH` with the newer hash (it is `HEAD~2`).
```

```solution
git log -S "free shipping" --oneline
# the newer of the two commits is Tidy prices, HEAD~2
git revert HEAD~2
```
