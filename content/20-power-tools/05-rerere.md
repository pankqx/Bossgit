---
title: "git rerere: let Git remember conflict fixes"
minutes: 9
setup: mkdir app && cd app && git init -q && echo "port=3000" > config.txt && git add . && git commit -q -m "Start" && git switch -q -c feature && echo "port=8080" > config.txt && git commit -q -am "Use port 8080" && git switch -q main && echo "port=4000" > config.txt && git commit -q -am "Use port 4000"
---

**rerere** means **re**use **re**corded **re**solution. When it is on, Git records how you resolved each conflict. If the **same** conflict appears again, Git applies your fix automatically.

```bash
git config --global rerere.enabled true
git config --global rerere.autoUpdate true    # also stage the auto-fixed files
```

## When it saves you

- You rebase a long branch onto `main` every day and fix the same conflict every day.
- You test-merge a feature, abort, and merge again later.
- You resolve conflicts while rebasing, abort, and start the rebase again.

## What it looks like

```
CONFLICT (content): Merge conflict in checkout.js
Resolved 'checkout.js' using previous resolution.
```

You still review the result and run the tests, then `git add` (unless autoUpdate is on) and continue.

```bash
git rerere status       # files rerere is tracking right now
git rerere diff         # what it would apply
git rerere forget checkout.js   # it learned a bad fix; forget it
```

The recordings live in `.git/rr-cache/`, so they are local to your clone.

## Try it

In the lab, `main` and `feature` both changed the port in `config.txt`. Turn rerere on, fix the conflict once, undo the merge, and merge again.

```try
git config rerere.enabled true
git merge feature
git rerere status
echo "port=8080" > config.txt
git add config.txt
git commit -m "Merge feature"
git reset --hard HEAD~1
git merge feature
cat config.txt
```

The second merge still stops, because Git wants you to check its work. But the file is already fixed. Look at it, `git add` it and commit. Each conflict gets a name made from its two sides, so `ls .git/rr-cache` shows one folder for it, with a `preimage` (the conflict) and a `postimage` (your fix).

```quiz
q: What does rerere do?
- Rebases automatically
- [x] Replays your earlier conflict resolution when the same conflict happens again
why: It records resolutions and reuses them.

q: rerere learned a wrong resolution. What do you do?
- Delete the repository
- [x] git rerere forget FILE, then resolve it correctly
why: forget removes the recorded resolution for that path.
```

```mission
title: Teach Git the fix
goal: Turn rerere on for this repository. Then merge `feature`, fix the conflict so `config.txt` says only `port=8080`, and commit the merge. Git should now remember your fix.
setup: mkdir app && cd app && git init -q && echo "port=3000" > config.txt && git add . && git commit -q -m "Start" && git switch -q -c feature && echo "port=8080" > config.txt && git commit -q -am "Use port 8080" && git switch -q main && echo "port=4000" > config.txt && git commit -q -am "Use port 4000"
check: config rerere.enabled true
check: parents 2
check: contains config.txt port=8080
check: lacks config.txt port=4000
check: lacks config.txt <<<<<<<
check: nooperation
check: run cat .git/rr-cache/a97915e2868fb0b1f7580ae1984ced64194cdbd4/postimage => port=8080
hint: Turn rerere on before you merge, or there is nothing for it to record.
hint: git config rerere.enabled true, then git merge feature
hint: echo "port=8080" > config.txt, git add config.txt, git commit -m "Merge feature"
solve: git config rerere.enabled true
solve: git merge feature
solve: echo "port=8080" > config.txt
solve: git add config.txt
solve: git commit -q -m "Merge feature"
```

```mission
title: Rebase without the pain
goal: Rerere already remembers how you fixed this conflict, and the merge was undone. Now rebase `feature` onto `main` instead. The same conflict comes back, and rerere fixes it for you. Check the file, then finish the rebase.
setup: mkdir app && cd app && git init -q && echo "port=3000" > config.txt && git add . && git commit -q -m "Start" && git switch -q -c feature && echo "port=8080" > config.txt && git commit -q -am "Use port 8080" && git switch -q main && echo "port=4000" > config.txt && git commit -q -am "Use port 4000"
setup: git config rerere.enabled true && git merge feature
setup: echo "port=8080" > config.txt && git add config.txt && git commit -q -m "Merge feature" && git reset -q --hard HEAD~1
check: head feature
check: linear
check: same feature~1 main
check: contains config.txt port=8080
check: nooperation
check: clean
hint: git switch feature, then git rebase main
hint: Git says it resolved config.txt using the previous resolution. cat config.txt to check it.
hint: git add config.txt, then git rebase --continue
solve: git switch feature
solve: git rebase main
solve: git add config.txt
solve: git rebase --continue
```
