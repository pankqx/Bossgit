---
title: Ready a pull request from your fork
difficulty: Hard
tags: remotes, forks, upstream, open source, team
---

You forked `maker/docs` to `you/docs` a while ago and cloned your fork. Since then the original project got a new chapter. You want to add an FAQ, and maintainers like pull requests that start from their newest `main`.

```mission
goal: Add the original project `https://github.com/maker/docs` as `upstream`. Make a branch `add-faq` that starts at the newest `upstream/main`, add one commit with a new file `faq.txt`, and push `add-faq` to **your fork** (`origin`) with tracking set.
setup: bossgit github https://github.com/maker/docs && bossgit github https://github.com/you/docs
setup: mkdir maker && cd maker && git init -q && echo "Guide" > guide.txt && git add . && git commit -q -m "Guide"
setup: git remote add origin https://github.com/maker/docs && git push -q -u origin main && git remote add fork https://github.com/you/docs && git push -q fork main
setup: cd ~ && rm -rf maker
setup: bossgit teammate https://github.com/maker/docs guide.txt Chapter two
setup: git clone -q https://github.com/you/docs docs && cd docs
check: remote upstream
check: run git remote get-url upstream => https://github.com/maker/docs
check: same add-faq~1 upstream/main
check: branchhas add-faq faq.txt
check: run git show add-faq:guide.txt => Chapter two
check: pushed add-faq
check: config branch.add-faq.remote origin
hint: `git remote add upstream https://github.com/maker/docs`, then `git fetch upstream`.
hint: `git switch -c add-faq upstream/main` starts the branch at the newest upstream work. Then create `faq.txt` and commit it.
hint: Careful: the branch now tracks `upstream`, which you cannot push to. `git push -u origin add-faq` sends it to your fork and tracks that instead.
```

```solution
git remote add upstream https://github.com/maker/docs
git fetch upstream
git switch -c add-faq upstream/main
echo "Q: Where do I start? A: Read guide.txt" > faq.txt
git add faq.txt
git commit -m "Add FAQ"
git push -u origin add-faq
```
