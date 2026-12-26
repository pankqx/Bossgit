---
title: Undoing a merge with git revert -m 1
minutes: 10
setup: mkdir shop && cd shop && git init -q && echo "home" > index.html && git add . && git commit -q -m "Add home page" && git switch -q -c search && echo "search v1" > search.js && git add . && git commit -q -m "Add search" && echo "search box" >> index.html && git commit -q -am "Show the search box" && git switch -q main && echo "about" > about.html && git add . && git commit -q -m "Add about page" && git merge -q search -m "Merge branch search" && echo "contact" > contact.html && git add . && git commit -q -m "Add contact page"
---

The `search` branch was merged into `main`, pushed, and now the site crashes. Someone already added a commit on top. You cannot rewrite shared history, so you **revert** the merge. But a merge commit is special, and a plain `git revert` refuses it:

```try
git log --oneline --graph
git revert HEAD~1
```

## Why Git asks for -m

A normal commit has one parent, so "undo this commit" is clear: make the files look like the parent again. A merge commit has **two** parents. Undo it compared to which one? Git will not guess. You tell it with `-m` (short for `--mainline`) and a parent number:

- **Parent 1** is the branch you were on when you merged, here `main`.
- **Parent 2** is the branch that was merged in, here `search`.

`git revert -m 1 <merge>` means: "keep parent 1 as the main line, and undo everything the merge brought in from the other side". That is almost always what you want.

```try
git revert -m 1 HEAD~1
git log --oneline -3
ls
cat index.html
```

The search code is gone, and so is the search box line in `index.html`. The contact page, added after the merge, is still there. Nothing was deleted from history: the merge is still in the log, and a new commit undoes it.

```warn
`-m 2` would do the opposite: keep the `search` side and undo what `main` had done since the branch split. That is rarely what you mean. If you are unsure which number is which, run `git log --oneline --graph` or `git show <merge>`. The `Merge:` line lists the parents in order, parent 1 first.
```

## The trap: merging the branch again later

Now the team fixes the bug on the `search` branch and wants to merge it again. Here is the surprise. The revert undid the **changes**, but not the **history**. Git still sees the old search commits as already merged into `main`. So a new `git merge search` only brings in the commits made **after** the first merge, just the fix. The rest of the search feature does not come back. Sometimes you also get a confusing conflict.

The fix is to **revert the revert** first. That brings the original changes back, and then you merge the new commits on top:

```bash
git revert <id-of-the-revert-commit>   # Git calls the new commit: Reapply "Merge branch search"
git merge search                       # now brings in only the fix
```

```flow
flowchart LR
  M["Merge search"] --> R["Revert the merge"] --> RR["Revert the revert"] --> M2["Merge search again (with the fix)"]
```

```tip
If the bad merge is **only on your computer** (not pushed yet), you do not need any of this. `git reset --hard ORIG_HEAD` right after the merge, or `git reset --hard HEAD~1` while the merge is the newest commit, simply removes it. Revert is for merges other people already have.
```

```fact
On GitHub, a merged pull request has a **Revert** button. It opens a new pull request that reverts the merge, just like `git revert -m 1`. To bring the feature back later, revert that revert pull request too.
```

```quiz
q: Why does `git revert <merge-commit>` fail without `-m`?
- Merge commits cannot be undone
- [x] A merge has two parents, and Git needs to know which one to treat as the main line
- You must abort the merge first
why: -m picks the parent whose side is kept. The other side's changes are undone.

q: You merged `feature` into `main`. In `git revert -m 1 <merge>`, what is parent 1?
- feature, the branch that was merged in
- [x] main, the branch you were on when you merged
- The first commit in the repository
why: The first parent of a merge is always the branch you were on when you ran git merge.

q: You reverted a merge of `search`, fixed the bug on `search`, and ran `git merge search` again. Why is most of the search feature still missing?
- The fix commit was not pushed
- [x] Git still counts the old search commits as merged, so only the new fix comes in
- git merge never works twice
why: A revert undoes changes but not history. Revert the revert first, then merge the new commits.

q: The bad merge is only on your computer and you have not pushed it. What is the simplest undo?
- [x] git reset --hard ORIG_HEAD
- git revert -m 2 HEAD
- git merge --abort
why: Right after a merge, ORIG_HEAD is where you were before it. Resetting to it removes the merge. merge --abort only works while a merge is still unfinished.
```

```mission
title: Roll back the merge
goal: The merge of `search` broke the shop and is already pushed. Undo it **without removing any commit** from history. The contact page added after the merge must stay.
setup: mkdir shop && cd shop && git init -q && echo "home" > index.html && git add . && git commit -q -m "Add home page" && git switch -q -c search && echo "search v1" > search.js && git add . && git commit -q -m "Add search" && echo "search box" >> index.html && git commit -q -am "Show the search box" && git switch -q main && echo "about" > about.html && git add . && git commit -q -m "Add about page" && git merge -q search -m "Merge branch search" && echo "contact" > contact.html && git add . && git commit -q -m "Add contact page"
check: nofile search.js
check: lacks index.html search box
check: file contact.html
check: file about.html
check: message Revert
check: parents 1
check: clean
hint: The merge commit is HEAD~1.
hint: A merge needs -m 1 to say that main is the side to keep.
hint: git revert -m 1 HEAD~1
solve: git revert -m 1 HEAD~1
```

```mission
title: Bring it back, fixed
goal: Last week the `search` merge was reverted. Since then, the bug was fixed on the `search` branch. Get the **whole** search feature back into `main`, with the fix: `search.js` must say "fixed" and `index.html` must show the search box again. No conflicts left, nothing left to commit.
setup: mkdir shop && cd shop && git init -q && echo "home" > index.html && git add . && git commit -q -m "Add home page" && git switch -q -c search && echo "search v1" > search.js && git add . && git commit -q -m "Add search" && echo "search box" >> index.html && git commit -q -am "Show the search box" && git switch -q main && echo "about" > about.html && git add . && git commit -q -m "Add about page" && git merge -q search -m "Merge branch search" && echo "contact" > contact.html && git add . && git commit -q -m "Add contact page" && git revert -q -m 1 HEAD~1 && git switch -q search && echo "search v2 fixed" > search.js && git commit -q -am "Fix search crash" && git switch -q main
check: merged search
check: contains search.js fixed
check: contains index.html search box
check: file contact.html
check: nooperation
check: clean
hint: A plain git merge search only brings in the fix. Look at git log --oneline: the newest commit on main is the revert.
hint: Revert the revert first: git revert HEAD
hint: Then git merge search
solve: git revert HEAD
solve: git merge search -m "Merge the fixed search"
```
