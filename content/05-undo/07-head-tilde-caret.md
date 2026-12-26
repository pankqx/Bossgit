---
title: HEAD~ and HEAD^, and ORIG_HEAD
minutes: 9
setup: mkdir game && cd game && git init -q && echo "v1" > game.txt && git add . && git commit -q -m "Start the game" && echo "level 1" > levels.txt && git add . && git commit -q -m "Add level 1" && git switch -q -c music && echo "theme" > music.txt && git add . && git commit -q -m "Add theme music" && echo "boss theme" >> music.txt && git commit -q -am "Add boss music" && git switch -q main && echo "level 2" >> levels.txt && git commit -q -am "Add level 2" && git merge -q music -m "Merge branch music" && echo "v2" > game.txt && git commit -q -am "Release v2"
---

You have already used `HEAD~1` to mean "the commit before this one". Git has two little symbols for walking back through history: `~` (tilde) and `^` (caret). Most of the time they mean the same thing. On a **merge commit** they do not, and that is where people get confused.

Here is the history in this lab. The `music` branch was merged into `main`, then one more commit was made:

```try
git log --oneline --graph
```

## Every commit knows its parents

A **parent** is the commit that came just before. A normal commit has one parent. A **merge commit** has two: the commit you were on when you ran `git merge` (the **first parent**), and the tip of the branch you merged in (the **second parent**). You will make merge commits yourself in module 7.

## The tilde: go back, following first parents

`~` means "go back one generation, along the first parent". `~3` means "do that three times".

```try
git log --oneline -1 HEAD~1
git log --oneline -1 HEAD~2
git log --oneline -1 HEAD~3
```

`HEAD~1` is the merge. `HEAD~2` is "Add level 2", because the merge's first parent is the `main` side. `HEAD~3` is "Add level 1". The tilde never goes into the `music` branch.

## The caret: pick which parent

`^` means "the first parent", just like `~`. But you can put a number after it to choose **which** parent: `^2` is the second parent.

```try
git log --oneline -1 HEAD~1^1
git log --oneline -1 HEAD~1^2
git log --oneline -1 HEAD~1^2~1
```

`HEAD~1^2` reads as: go back one commit (to the merge), then take its second parent. That is "Add boss music", the tip of the `music` branch. Add `~1` and you are at "Add theme music".

| You write | Means |
|---|---|
| `HEAD~` or `HEAD^` | the first parent (same as `HEAD~1` and `HEAD^1`) |
| `HEAD~3` | three generations back, always along first parents |
| `HEAD^^^` | the same as `HEAD~3` |
| `HEAD^2` | the second parent. Only merge commits have one |
| `HEAD~1^2` | the second parent of the commit before HEAD |

```warn
`HEAD^3` is **not** the same as `HEAD~3`. `~3` walks back three commits. `^3` asks for the third parent of one commit, which almost never exists.
```

```tip
Some terminals treat `^` as a special character. In the Windows Command Prompt, write `"HEAD^"` in quotes, or just use `HEAD~1`, which works everywhere.
```

## ORIG_HEAD: where you were before a big move

Commands that move HEAD in a big way (`git reset`, `git merge`, `git rebase` and `git am`) first save where HEAD was in a special name: **ORIG_HEAD**. So if a merge or reset went wrong, and you have **not pushed it**, you can jump straight back:

```bash
git merge feature              # oops, wrong branch
git reset --hard ORIG_HEAD     # back to exactly where you were before the merge

git reset --hard HEAD~3        # oops, too far
git reset --hard ORIG_HEAD     # undo the reset
```

ORIG_HEAD only remembers **one** position. The next reset, merge or rebase overwrites it. For anything older, use the reflog.

The BossGit lab does not keep ORIG_HEAD yet, so practise the same idea with the reflog name `HEAD@{1}`, which means "where HEAD was one move ago":

```try
git reset --hard HEAD~2
git log --oneline -1
git reset --hard HEAD@{1}
git log --oneline -1
```

```quiz
q: On a normal commit (one parent), what is the difference between `HEAD~1` and `HEAD^1`?
- HEAD~1 goes back one commit, HEAD^1 goes forward one commit
- [x] There is no difference, both mean the first parent
- HEAD^1 only works on tags
why: Both ~ and ^ mean the first parent. They only differ when you add a number on a merge commit.

q: HEAD is a merge commit. What does `HEAD^2` mean?
- Two commits before HEAD
- [x] The second parent: the tip of the branch that was merged in
- The same as HEAD~2
why: ^2 picks the second parent of one commit. ~2 would walk back two commits along first parents.

q: Which name always means the same commit as `HEAD~3`?
- HEAD^3
- [x] HEAD^^^
- HEAD~1^3
why: ~3 is three steps back along first parents, which is ^ three times. HEAD^3 would be the third parent of HEAD.

q: You just ran `git reset --hard HEAD~2` by mistake and have not pushed. Which command undoes it?
- git revert ORIG_HEAD
- [x] git reset --hard ORIG_HEAD
- git merge HEAD~2
why: reset saved the old position in ORIG_HEAD before moving, so resetting to ORIG_HEAD jumps back.
```

```mission
title: Name them without IDs
goal: The `music` branch was deleted after it was merged. Using `~` and `^` from HEAD (no commit IDs needed), make a branch `before-music` at the commit main was on just before the merge, a branch `music-tip` at the last commit of the music work, and a tag `first-level` at "Add level 1". Stay on `main`.
setup: mkdir game && cd game && git init -q && echo "v1" > game.txt && git add . && git commit -q -m "Start the game" && echo "level 1" > levels.txt && git add . && git commit -q -m "Add level 1" && git switch -q -c music && echo "theme" > music.txt && git add . && git commit -q -m "Add theme music" && echo "boss theme" >> music.txt && git commit -q -am "Add boss music" && git switch -q main && echo "level 2" >> levels.txt && git commit -q -am "Add level 2" && git merge -q music -m "Merge branch music" && git branch -q -d music && echo "v2" > game.txt && git commit -q -am "Release v2"
check: head main
check: exactcommits 7
check: same before-music HEAD~2
check: same music-tip HEAD~1^2
check: same first-level HEAD~3
check: tag first-level
hint: Start with git log --oneline --graph. HEAD~1 is the merge commit.
hint: The merge's first parent is HEAD~2. Its second parent is HEAD~1^2.
hint: git branch before-music HEAD~2, git branch music-tip HEAD~1^2, git tag first-level HEAD~3
solve: git branch before-music HEAD~2
solve: git branch music-tip HEAD~1^2
solve: git tag first-level HEAD~3
```
