---
title: When did the page get slow?
difficulty: Medium
tags: bisect, detective
---

`load.txt` holds how many milliseconds the home page takes. It must stay under 100. Today it says 150. Every commit changed that one line, so `git blame` only points at the newest commit. You need a smarter search.

```mission
goal: Tag the **first** commit where the load time went over 100 as `slow`. Then finish the search, so you end on `main`.
setup: mkdir site && cd site && git init -q && echo "load=50" > load.txt && git add . && git commit -q -m "First page"
setup: echo "load=60" > load.txt && git commit -q -a -m "Add header"
setup: echo "load=70" > load.txt && git commit -q -a -m "Add footer"
setup: echo "load=80" > load.txt && git commit -q -a -m "Add menu"
setup: echo "load=120" > load.txt && git commit -q -a -m "Add big photo"
setup: echo "load=130" > load.txt && git commit -q -a -m "Add news"
setup: echo "load=140" > load.txt && git commit -q -a -m "Add shop link"
setup: echo "load=150" > load.txt && git commit -q -a -m "Add contact form"
check: tag slow
check: same slow HEAD~3
check: head main
check: run git bisect log => You need to start
hint: `git bisect start HEAD HEAD~7` says: the newest commit is bad, the first one was good.
hint: At each step run `cat load.txt`. Over 100? `git bisect bad`. Otherwise `git bisect good`.
hint: Bisect prints the first bad commit's id. `git tag slow ID`, then `git bisect reset`.
```

```solution
git bisect start HEAD HEAD~7
# Git checks out "Add menu": load=80, so it is good
cat load.txt
git bisect good
# Git checks out "Add news": load=130, so it is bad
cat load.txt
git bisect bad
# Git checks out "Add big photo": load=120, so it is bad
cat load.txt
git bisect bad
# bisect names "Add big photo" as the first bad commit
git tag slow HEAD
git bisect reset
```
