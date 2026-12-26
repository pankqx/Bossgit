---
title: Use your work email in one project
difficulty: Medium
tags: config
---

Your laptop uses your personal email for Git. This one project is for a client of your agency, so its commits must show your work email. Your other projects must keep the personal one.

```mission
goal: Set the email `you@agency.dev` for **this repository only**, then commit the staged file. The global email must stay `learner@bossgit.dev`.
setup: mkdir client-site && cd client-site && git init -q && echo "<h1>Client</h1>" > index.html && git add index.html
check: config user.email you@agency.dev
check: run git config --global user.email => learner@bossgit.dev
check: run git log => <you@agency.dev>
check: commits 1
check: clean
hint: Without `--global`, `git config` saves a setting in the current repository only.
hint: The local setting wins over the global one for commits made here.
hint: `git config user.email you@agency.dev`, then `git commit -m "Start the client site"`.
```

```solution
git config user.email you@agency.dev
git commit -m "Start the client site"
```
