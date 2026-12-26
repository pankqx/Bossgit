---
title: Restore a file from a blob id
difficulty: Medium
tags: internals, plumbing, cat-file
---

The server crashes since someone changed `config.txt`. In the review, a teammate wrote: "The good config is blob `9ff9b170ad3f4955afdaef1ddc85a2b45506d07e`." That id names the exact file content, so you do not need to know which commit it came from.

```mission
goal: Make `config.txt` hold the content of blob `9ff9b170ad3f4955afdaef1ddc85a2b45506d07e`, and commit it with a message that says `Restore good config`.
setup: mkdir server && cd server && git init -q && echo "timeout=30" > config.txt && git add . && git commit -q -m "Config"
setup: echo "port=80" > port.txt && git add . && git commit -q -m "Port"
setup: echo "timeout=0" > config.txt && git commit -q -a -m "Tune config"
setup: echo "users=10" > users.txt && git add . && git commit -q -m "User limit"
check: contains config.txt timeout=30
check: lacks config.txt timeout=0
check: message Restore good config
check: run git rev-parse HEAD:config.txt => 9ff9b170ad3f4955afdaef1ddc85a2b45506d07e
check: clean
hint: `git cat-file -t 9ff9b17` tells you what kind of object it is.
hint: `git cat-file -p ID` prints the content of an object. A `>` sends that into a file.
hint: `git cat-file -p 9ff9b170ad3f4955afdaef1ddc85a2b45506d07e > config.txt`, then add and commit.
```

```solution
git cat-file -t 9ff9b170ad3f4955afdaef1ddc85a2b45506d07e
git cat-file -p 9ff9b170ad3f4955afdaef1ddc85a2b45506d07e > config.txt
git add config.txt
git commit -m "Restore good config"
```
