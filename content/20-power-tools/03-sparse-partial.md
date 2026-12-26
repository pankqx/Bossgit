---
title: Sparse checkout and partial clone
minutes: 9
setup: mkdir monorepo && cd monorepo && git init -q && mkdir -p apps/web apps/api docs tools && echo "# Monorepo" > README.md && echo "web" > apps/web/index.html && echo "api" > apps/api/server.js && echo "user gide" > docs/guide.md && echo "build" > tools/build.sh && git add . && git commit -q -m "Start"
---

Big companies have huge repositories: millions of files, hundreds of gigabytes of history. You only work on one small part. Two features make that fast.

## Partial clone: download less history

```bash
git clone --filter=blob:none https://github.com/acme/monorepo     # all commits and trees, file contents on demand
git clone --filter=tree:0 https://github.com/acme/monorepo        # even trees on demand (good for CI)
git clone --depth 1 https://github.com/acme/monorepo              # shallow: only the newest commit
```

`blob:none` is the best default for developers: `git log` works fully, and old file contents download only when you look at them.

## Sparse checkout: put fewer files on disk

```bash
git clone --filter=blob:none --sparse https://github.com/acme/monorepo
cd monorepo
git sparse-checkout set apps/web packages/ui      # only these folders appear
git sparse-checkout add docs
git sparse-checkout list
git sparse-checkout disable                       # everything again
```

The history is all there. Only the **working folder** is smaller, so `git status` and your editor are fast.

Try it on the small monorepo in the lab. Watch the folders disappear and come back.

```try
git sparse-checkout set apps/web
ls apps
git status
git sparse-checkout add docs
git sparse-checkout list
cat .git/info/sparse-checkout
git sparse-checkout disable
```

The files you hide are still in every commit and in the staging area. You can still commit, switch branches and merge. Git just does not write those files to your folder. This is called **cone mode**: you list folders, and Git always keeps the files at the top too.

| | Saves | Use when |
|---|---|---|
| Shallow (`--depth`) | download time | CI builds that only need the latest code |
| Partial (`--filter`) | download time and disk | daily work in big repos |
| Sparse checkout | files on disk, status speed | you only need some folders |

```warn
Shallow clones break commands that need history: `git log` stops early, `merge-base` can fail, and some CI tools (like changelog generators) need `fetch-depth: 0` in `actions/checkout`.
```

```quiz
q: You need full git log, but want a fast clone of a 20 GB repo. What fits best?
- --depth 1
- [x] --filter=blob:none
why: Partial clone keeps all commits, fetching file contents only when needed.

q: What does sparse checkout change?
- Which commits you have
- [x] Which files appear in your working folder
why: History is untouched; only the checked-out files are limited.
```

```mission
title: Only what you need
goal: You work only on the web app and the docs. Make only `apps/web` and `docs` (and the files at the top) appear in your folder. Nothing may be deleted from Git.
setup: mkdir monorepo && cd monorepo && git init -q && mkdir -p apps/web apps/api docs tools && echo "# Monorepo" > README.md && echo "web" > apps/web/index.html && echo "api" > apps/api/server.js && echo "user gide" > docs/guide.md && echo "build" > tools/build.sh && git add . && git commit -q -m "Start"
check: config core.sparseCheckout true
check: file apps/web/index.html
check: file docs/guide.md
check: file README.md
check: nofile apps/api/server.js
check: nofile tools/build.sh
check: tracked apps/api/server.js
check: tracked tools/build.sh
check: clean
hint: Do not use rm. Ask Git to hide the folders.
hint: git sparse-checkout set takes the folders you want to keep.
hint: git sparse-checkout set apps/web docs
solve: git sparse-checkout set apps/web docs
```

```mission
title: A fix outside your folders
goal: Your sparse checkout shows only `apps/web`. A teammate reports a typo: `docs/guide.md` should say `user guide`. Add `docs` to your sparse checkout, fix the file and commit. Keep `apps/api` hidden.
setup: mkdir monorepo && cd monorepo && git init -q && mkdir -p apps/web apps/api docs tools && echo "# Monorepo" > README.md && echo "web" > apps/web/index.html && echo "api" > apps/api/server.js && echo "user gide" > docs/guide.md && echo "build" > tools/build.sh && git add . && git commit -q -m "Start"
setup: git sparse-checkout set apps/web
check: run git sparse-checkout list => docs
check: run git show HEAD:docs/guide.md => user guide
check: nofile apps/api/server.js
check: tracked apps/api/server.js
check: clean
hint: git sparse-checkout add puts one more folder back.
hint: git sparse-checkout add docs, then echo "user guide" > docs/guide.md
hint: git commit -am "Fix typo in the guide"
solve: git sparse-checkout add docs
solve: echo "user guide" > docs/guide.md
solve: git commit -q -am "Fix typo in the guide"
```
