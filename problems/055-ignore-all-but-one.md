---
title: Ignore a folder, keep one file
difficulty: Medium
tags: gitignore
---

Your build tool fills `build/` with files you never want in Git. But the folder must exist for the tool to work, so the team keeps one small file in it: `build/keep.txt`.

```mission
goal: Make Git ignore everything in `build/` **except** `build/keep.txt`. Commit `.gitignore`, `src/main.js` and `build/keep.txt`. The other build files stay on disk.
setup: mkdir tool && cd tool && git init -q && mkdir src build && echo "main()" > src/main.js && echo "keep" > build/keep.txt && echo "minified" > build/app.js && echo "css" > build/app.css
check: tracked .gitignore
check: tracked src/main.js
check: tracked build/keep.txt
check: nottracked build/app.js
check: nottracked build/app.css
check: file build/app.js
check: clean
hint: A line that starts with `!` in `.gitignore` un-ignores a file.
hint: Ignore the folder's contents with `build/*`, not the folder itself, or the `!` line cannot reach inside it.
hint: `echo "build/*" > .gitignore`, then `echo "!build/keep.txt" >> .gitignore`, then add everything and commit.
```

```solution
echo "build/*" > .gitignore
echo "!build/keep.txt" >> .gitignore
git add .
git commit -m "Ignore build output"
```
