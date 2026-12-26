---
title: Undo a merge that is already on GitHub
difficulty: Hard
tags: undo, revert, merge, push
---

The `chat` feature was merged into `main` and pushed. Then a teammate pushed a small typo fix on top. Now chat is crashing the live site. Everyone has already pulled, so you must not rewrite history.

```mission
goal: Undo the `chat` merge with a new commit, keep the typo fix, and push `main` to GitHub. The merge itself must stay in the history.
setup: bossgit github https://github.com/you/shop
setup: git init -q && echo "home" > index.html && echo "Welcom" > title.txt && git add . && git commit -q -m "Start the shop"
setup: git remote add origin https://github.com/you/shop && git push -q -u origin main
setup: git switch -q -c chat && echo "chat()" > chat.js && git add . && git commit -q -m "Add chat"
setup: git switch -q main && echo "cart" > cart.txt && git add . && git commit -q -m "Add cart"
setup: git merge -q chat && echo "Welcome" > title.txt && git commit -q -a -m "Fix title typo" && git push -q
check: nofile chat.js
check: nottracked chat.js
check: contains title.txt Welcome
check: tracked cart.txt
check: parents 1
check: message Revert
check: run git log --oneline => Merge branch 'chat'
check: pushed main
check: clean
hint: The merge is not the newest commit. Find it with `git log --oneline --graph`. It is `HEAD~1`.
hint: Reverting a merge needs `-m 1`: "keep parent 1, the main line, and undo what the other parent brought in".
hint: `git revert -m 1 HEAD~1`, then `git push`.
```

```solution
git log --oneline --graph
git revert -m 1 HEAD~1
git push
```
