---
title: Find the refund commit
difficulty: Easy
tags: history, log, search
---

Accounting says refunds were right for a while and then broke again. First you need to find the commit that fixed them, so you can study it.

```mission
goal: Put a tag `refund-fix` on the commit whose message talks about refunds.
setup: mkdir shop && cd shop && git init -q && echo "shop" > shop.txt && git add . && git commit -q -m "Start the shop"
setup: echo "cart" >> shop.txt && git commit -q -a -m "Add the cart"
setup: echo "round 2 digits" >> shop.txt && git commit -q -a -m "Fix refund rounding"
setup: echo "blue" >> shop.txt && git commit -q -a -m "New colours"
setup: echo "faq" >> shop.txt && git commit -q -a -m "Add FAQ page"
setup: echo "fast" >> shop.txt && git commit -q -a -m "Speed up search"
check: tag refund-fix
check: same refund-fix HEAD~3
hint: `git log` can filter commits by a word in the message.
hint: `git log --oneline --grep refund`.
hint: Then `git tag refund-fix HASH` with the hash it shows.
```

```solution
git log --oneline --grep refund
# the hash it shows is the commit HEAD~3
git tag refund-fix HEAD~3
```
