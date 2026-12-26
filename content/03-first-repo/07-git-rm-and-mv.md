---
title: Deleting and renaming files with git rm and git mv
minutes: 8
setup: mkdir blog && cd blog && git init -q && echo "My first post" > post1.txt && echo "Old draft" > draft.txt && echo "Ideas for later" > notes.txt && git add . && git commit -q -m "Start the blog"
---

You know how to add files. But projects also lose files and rename them. Git has two commands for that: `git rm` deletes a file, and `git mv` renames or moves one. Both do the change **and** stage it in one step.

```try
git rm draft.txt
git mv notes.txt ideas.txt
git status
```

Look at what `git status` says now:

```bash
Changes to be committed:
	deleted:    draft.txt
	renamed:    notes.txt -> ideas.txt
```

Both changes are already in the staging area. One `git commit` saves them.

```try
git commit -m "Remove the old draft and rename notes"
ls
```

## git rm is a shortcut

`git rm draft.txt` does two things: it deletes the file from your folder, and it stages the deletion. You could also do it by hand:

```bash
rm draft.txt        # delete the file from your folder
git add draft.txt   # stage the deletion (git rm draft.txt works here too)
```

If you only run `rm`, Git notices the file is gone, but the deletion is **not staged** yet. `git status` shows it as `deleted:` under "Changes not staged for commit".

To delete a whole folder, add `-r` (for "recursive", meaning everything inside it): `git rm -r old-folder`.

```warn
`git rm` refuses to delete a file that has changes you have not committed, because that work would be lost forever. Git tells you to use `--cached` to keep the file, or `-f` (force) to delete it anyway. Only use `-f` if you are sure.
```

## git mv is a shortcut too

`git mv notes.txt ideas.txt` renames the file and stages the rename. By hand it would be:

```bash
mv notes.txt ideas.txt   # rename the file in your folder
git add -A               # stage everything: the old name gone, the new name added
```

Here is a surprise: **Git does not store renames**. A commit only stores which files exist and what is inside them. When `git status` or `git log` shows `renamed:`, Git worked it out by noticing that a file disappeared and a file with the same (or very similar) content appeared.

```fact
If you rename a file **and** change most of its content in the same commit, Git may not recognise it as a rename. It shows a `deleted:` file and a `new file:` instead. Rename in one commit and edit in the next, and the history stays easy to follow.
```

## Stop tracking a file, but keep it

Sometimes a file should never have been committed, like a log file or your personal settings. You want Git to forget it, but you still want the file on your computer. That is `git rm --cached`:

```try
echo "debug output" > debug.log
git add debug.log
git commit -m "Add debug log by mistake"
git rm --cached debug.log
git status
ls
```

`--cached` means "only remove it from the staging area". The file is still in your folder. `git status` now shows it twice: as `deleted:` (the next commit removes it from the repository) and as an untracked file (because it is still on your disk). Add `debug.log` to `.gitignore` so it stays untracked.

```quiz
q: What does `git rm notes.txt` do?
- Only removes the file from your folder
- [x] Deletes the file from your folder and stages the deletion
- Removes the file from every old commit
why: git rm deletes the file and stages the change. Old commits still have the file, so you can always get it back.

q: You want Git to stop tracking `settings.local` but keep the file on your computer. Which command?
- git rm settings.local
- [x] git rm --cached settings.local
- git mv settings.local
why: --cached removes the file only from the staging area, so the next commit drops it from the repository and your copy stays on disk.

q: How does `git status` show a staged rename of `a.txt` to `b.txt`?
- new file: b.txt
- [x] renamed: a.txt -> b.txt
- moved: a.txt b.txt
why: Git compares contents, sees that a.txt is gone and b.txt has the same content, and reports it as renamed.

q: Does Git store renames inside commits?
- Yes, every commit has a list of renames
- [x] No, Git works them out by comparing file contents
why: A commit only stores files and their contents. Renames are detected when you look at the history.
```

```mission
title: Spring cleaning
goal: Tidy the project in **one** new commit. Delete `old-plan.txt`. Rename `notes.txt` to `README.md`. Stop tracking `debug.log`, but keep the file on your computer.
setup: mkdir garden && cd garden && git init -q && echo "Plant tomatoes" > notes.txt && echo "Plant cactus" > old-plan.txt && echo "error at line 4" > debug.log && git add . && git commit -q -m "Start the garden"
check: exactcommits 2
check: nofile old-plan.txt
check: nottracked old-plan.txt
check: nofile notes.txt
check: contains README.md tomatoes
check: tracked README.md
check: file debug.log
check: nottracked debug.log
hint: git rm old-plan.txt deletes the file and stages that.
hint: git mv notes.txt README.md renames it.
hint: git rm --cached debug.log stops tracking it but keeps the file. Then commit.
solve: git rm old-plan.txt
solve: git mv notes.txt README.md
solve: git rm --cached debug.log
solve: git commit -m "Tidy up the garden"
```
