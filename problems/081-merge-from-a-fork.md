---
title: Take a post from a friend's fork
difficulty: Medium
tags: remotes, forks, merge
---

Your blog lives at `https://github.com/you/blog`. Sam forked it to `https://github.com/sam/blog` and wrote a guest post there. Sam asks you to take it.

```mission
goal: Add Sam's fork as a remote called `sam`, and bring Sam's `main` into your `main`.
setup: bossgit github https://github.com/you/blog && bossgit github https://github.com/sam/blog
setup: mkdir blog && cd blog && git init -q && echo "Welcome" > home.txt && git add . && git commit -q -m "Home page"
setup: git remote add origin https://github.com/you/blog && git push -q -u origin main
setup: cd ~ && git clone -q https://github.com/you/blog copy && cd copy && git remote add fork https://github.com/sam/blog && git push -q fork main && cd ~ && rm -rf copy && cd blog
setup: bossgit teammate https://github.com/sam/blog post.txt A guest post by Sam
check: remote sam
check: run git remote get-url sam => https://github.com/sam/blog
check: tracked post.txt
check: contains post.txt guest post
check: head main
hint: A repository can have many remotes, not just `origin`.
hint: `git remote add sam https://github.com/sam/blog`, then `git fetch sam`.
hint: Now `sam/main` exists. `git merge sam/main`.
```

```solution
git remote add sam https://github.com/sam/blog
git fetch sam
git merge sam/main
```
