---
title: A conflict in two files at once
difficulty: Hard
tags: merge, conflicts
---

The `summer` branch changed the menu and the prices. So did `main`. The merge stops with a conflict in **both** files, and each one needs a different answer.

```mission
goal: Merge `summer` into `main`. In `menu.txt` keep all three dishes (Soup, Pasta, Ice cream). In `prices.txt` take summer's price `soup 4`. Finish the merge.
setup: mkdir cafe && cd cafe && git init -q && echo "Soup" > menu.txt && echo "soup 5" > prices.txt && git add . && git commit -q -m "Start the menu"
setup: git switch -q -c summer && echo "Ice cream" >> menu.txt && echo "soup 4" > prices.txt && git commit -q -a -m "Summer menu"
setup: git switch -q main && echo "Pasta" >> menu.txt && echo "soup 6" > prices.txt && git commit -q -a -m "Add pasta, raise prices"
check: contains menu.txt Soup
check: contains menu.txt Pasta
check: contains menu.txt Ice cream
check: lacks menu.txt <<<<<<<
check: lacks menu.txt >>>>>>>
check: contains prices.txt soup 4
check: lacks prices.txt soup 6
check: lacks prices.txt <<<<<<<
check: parents 2
check: nooperation
check: clean
hint: Run the merge, then `git status` lists both conflicted files.
hint: Write the menu by hand with `echo`. For the prices, `git show summer:prices.txt > prices.txt` copies summer's version.
hint: Then `git add menu.txt prices.txt` and `git commit -m "Merge summer"`.
```

```solution
git merge summer
echo "Soup" > menu.txt
echo "Pasta" >> menu.txt
echo "Ice cream" >> menu.txt
git show summer:prices.txt > prices.txt
git add menu.txt prices.txt
git commit -m "Merge summer"
```
