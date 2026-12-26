---
title: Store a file without committing
difficulty: Easy
tags: internals, plumbing, objects
---

You are getting ready for an interview about Git internals. Git keeps every file version as a **blob** in `.git/objects`. Can you put one there by hand, with no `add` and no `commit`?

```mission
goal: Save `idea.txt` into Git's object store as a blob. Do not stage it and do not commit it.
setup: mkdir lab && cd lab && git init -q && echo "Git stores content, not files" > idea.txt
check: run git cat-file -t f8a5e7631644c55384fc14b010f56fa8791fdeb0 => blob
check: run git cat-file -p f8a5e7631644c55384fc14b010f56fa8791fdeb0 => Git stores content
check: untracked idea.txt
hint: There is a plumbing command that turns a file into an object id.
hint: `git hash-object idea.txt` only prints the id. You also need to **write** the object.
hint: `git hash-object -w idea.txt`.
```

```solution
git hash-object -w idea.txt
```
