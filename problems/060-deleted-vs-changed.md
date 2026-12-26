---
title: Deleted here, changed there
difficulty: Medium
tags: merge, conflicts
---

The summer sale is over, so you deleted `promo.txt` on `main`. Meanwhile your teammate changed `promo.txt` on `promo-fix` and also fixed the menu. The merge stops: one side deleted the file, the other changed it.

```mission
goal: Merge `promo-fix` into `main`. Keep `promo.txt` deleted, keep the menu fix, and finish the merge.
setup: mkdir cafe && cd cafe && git init -q && echo "summer sale" > promo.txt && echo "soop" > menu.txt && git add . && git commit -q -m "Start"
setup: git switch -q -c promo-fix && echo "summer sale, 20 percent" > promo.txt && echo "soup" > menu.txt && git commit -q -a -m "Better promo, fix menu"
setup: git switch -q main && git rm -q promo.txt && git commit -q -m "End the summer sale"
check: nofile promo.txt
check: nottracked promo.txt
check: contains menu.txt soup
check: parents 2
check: nooperation
check: clean
hint: Start the merge and read the CONFLICT line. Git left the changed `promo.txt` in your folder.
hint: You decide the file should be gone, so remove it the Git way. That also marks it as solved.
hint: `git merge promo-fix`, then `git rm promo.txt`, then `git commit -m "Merge promo-fix"`.
```

```solution
git merge promo-fix
git rm promo.txt
git commit -m "Merge promo-fix"
```
