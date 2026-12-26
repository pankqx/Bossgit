---
title: Reftable, the new way Git stores refs
minutes: 9
setup: mkdir app && cd app && git init -q && echo "v1" > app.txt && git add . && git commit -q -m "v1" && git branch feature && git tag v1.0
---

Branches, tags and remote-tracking branches are all **refs**: names that point at a commit. Every repository needs a place to keep them. For most of Git's life, that place has been plain files. A newer format called **reftable** stores them very differently, and the Git project plans to make it the default for new repositories in **Git 3.0**. When this lesson was written, Git 3.0 had no release date yet.

## The classic format: files

The format you have used so far is called **files**. Each ref is a tiny text file inside `.git/refs/` that holds a commit id. The lab uses this format, so you can look:

```try
cat .git/HEAD
ls .git/refs/heads
cat .git/refs/heads/main
git show-ref
```

When a repository has thousands of refs, one file per ref gets slow. So `git pack-refs` (also run by `git gc`) gathers them into one big text file, `.git/packed-refs`. A ref can then live in two places: as a **loose** file in `.git/refs/`, or as a line in `packed-refs`. Git checks both.

This has worked for twenty years, but it has real problems:

- **Upper and lower case.** On Windows and macOS, the file system treats `Fix` and `fix` as the same name. So two branches called `Fix` and `fix` cannot both exist as files.
- **Deleting is slow in big repositories.** Deleting one ref can mean rewriting the whole `packed-refs` file, which can be dozens of megabytes.
- **Not atomic.** When one command updates several refs, another Git command reading at the same moment can see some refs updated and some not.
- **Writing many refs is slow,** because each one is a separate file.

## The new format: reftable

A **reftable** repository has no ref files. All refs, and their reflogs, live in a few **binary** files in `.git/reftable/`. Here is the idea:

- Each update writes a small new table file and adds its name to a list called `tables.list`. The tables are never edited, only added.
- To read a ref, Git looks in the newest table first, then older ones.
- A deleted ref gets a **tombstone**, a marker that says "gone", so nothing big has to be rewritten.
- After writes, Git **compacts** small tables into bigger ones, so the stack stays short.

What you gain: names that differ only in case work everywhere, updates of many refs are atomic, deleting is cheap, writing many refs is much faster, and the files take less space.

```fact
A reftable repository still has a `.git/HEAD` file and a `.git/refs` entry, but they are dummies. They exist only so that older Git versions still recognise the folder as a repository. HEAD contains `ref: refs/heads/.invalid`.
```

## Trying it on your computer

The BossGit lab only knows the files format, so try these in a real terminal with a recent Git:

```bash
git init --ref-format=reftable demo     # a new repository that uses reftable
cd demo
git rev-parse --show-ref-format         # prints reftable (or files)
ls .git/reftable                        # tables.list and the table files
git config extensions.refStorage        # prints reftable
```

To convert an existing repository:

```bash
git refs migrate --ref-format=reftable --dry-run   # practice run: writes the result to a separate folder
git refs migrate --ref-format=reftable             # the real migration
```

And to make every **new** repository use reftable:

```bash
git config --global init.defaultRefFormat reftable
```

```tip
The newest Git manual calls these options `--ref-storage-format`, `--show-ref-storage-format` and `init.defaultRefStorageFormat`, and keeps the shorter names above as older aliases that still work.
```

```warn
`git refs migrate` cannot convert a repository that has extra worktrees. It also cannot stop other programs from writing while it runs, so close your editor's Git integration and pause any scheduled maintenance first.
```

## Why it matters to you

You do not need to change anything today. Git commands work the same in both formats. What breaks is **tools and scripts that read `.git/refs/` directly**, for example `cat .git/refs/heads/main` in a script. In a reftable repository that file does not exist. Use Git commands instead, because they work with both formats:

| Instead of | Use |
|---|---|
| `cat .git/refs/heads/main` | `git rev-parse main` |
| listing files in `.git/refs/` | `git show-ref` or `git for-each-ref` |
| writing a file in `.git/refs/` | `git update-ref` |

```quiz
q: In the classic "files" format, where can a branch be stored?
- Only in .git/config
- [x] As a loose file in .git/refs/, or as a line in .git/packed-refs
- Inside the commit object
why: Each ref starts as its own small file. git pack-refs and git gc move many of them into the single packed-refs file.

q: Which problem does reftable fix?
- Commits being too big
- [x] Two branch names that differ only in case cannot both exist on Windows or macOS
- Merge conflicts in text files
why: reftable does not store each ref as a file, so the file system's case rules no longer matter.

q: Which command creates a new repository that uses reftable?
- git init --reftable
- [x] git init --ref-format=reftable
- git gc --reftable
why: --ref-format picks the ref storage format when the repository is created. Newer Git also calls it --ref-storage-format.

q: Your script reads a branch with `cat .git/refs/heads/main`. What should it use so it works with reftable too?
- cat .git/packed-refs
- [x] git rev-parse main
- ls .git/reftable
why: Git commands read refs through whichever format the repository uses. Reftable files are binary, so reading them by hand does not work.
```
