---
title: Stash just the experiment
difficulty: Medium
tags: stash
---

You have two changes going. One fixes a price bug and is ready. The other is a messy experiment in `checkout.js`. You want to commit the fix and park only the experiment.

```mission
goal: Commit only the `price.js` fix with a message that starts `Fix price`. Put the `checkout.js` experiment in the stash. End with a clean folder and one stash entry.
setup: mkdir shop && cd shop && git init -q && echo "price = 10" > price.js && echo "checkout()" > checkout.js && git add . && git commit -q -m "Start"
setup: echo "price = 12" > price.js && echo "tryNewCheckout()" >> checkout.js
check: stash 1
check: clean
check: message Fix price
check: run git show HEAD:price.js => price = 12
check: lacks checkout.js tryNewCheckout
check: run git stash show => checkout.js
hint: `git stash push FILE` stashes only the files you name.
hint: After that only the price change is left. Commit it.
hint: `git stash push checkout.js`, then `git commit -a -m "Fix price"`.
```

```solution
git stash push checkout.js
git commit -a -m "Fix price"
```
