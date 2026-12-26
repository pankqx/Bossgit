---
title: git bisect run
minutes: 9
setup: mkdir calc && cd calc && git init -q && echo "add=ok" > math.txt && git add . && git commit -q -m "Add addition" && echo "sub=ok" >> math.txt && git commit -q -am "Add subtraction" && echo "mul=ok" >> math.txt && git commit -q -am "Add multiplication" && echo "add=BROKEN" > math.txt && echo "sub=ok" >> math.txt && echo "mul=ok" >> math.txt && git commit -q -am "Refactor math" && echo "div=ok" >> math.txt && git commit -q -am "Add division" && echo "pow=ok" >> math.txt && git commit -q -am "Add power" && echo "mod=ok" >> math.txt && git commit -q -am "Add modulo" && printf '#!/bin/sh\n# good (0) while addition works, bad (1) once it is broken\n! grep -q add=BROKEN math.txt\n' > ~/check.sh
---

Answering "good" or "bad" by hand is boring. If you can write a **command** that tests a commit, Git can run the whole search alone.

```bash
git bisect start HEAD v2.3.0      # bad first, then good
git bisect run npm test           # or any script
git bisect reset
```

Git checks out the middle commit, runs the command, and reads the **exit code**:

| Exit code | Means |
|---|---|
| `0` | good |
| `1` to `127` (except 125) | bad |
| `125` | skip this commit (cannot test it) |
| `128` or more | stop the bisect |

## A focused test script

The whole test suite may fail for other reasons in old commits. Write a tiny script that checks **only your bug**:

```bash
#!/bin/sh
# test-add.sh
npm run build --silent || exit 125     # cannot build: skip this commit
node -e "process.exit(require('./dist/math').add(2,2) === 4 ? 0 : 1)"
```

```bash
chmod +x test-add.sh
git bisect run ./test-add.sh
```

## Try it

The lab has the `calc` repository from the last lesson, and a tiny test script in your home folder. `grep -q` finds text without printing it, and `!` turns "found" into a failure. So the script fails exactly when addition is broken.

```try
cat ~/check.sh
sh ~/check.sh; echo $?
git bisect start HEAD HEAD~6
git bisect run sh ~/check.sh
git bisect reset
```

The lab's shell is small: a script can use one command per line, `&&`, `||`, `!`, `test` (or `[ ]`), `grep` and `exit N`.

```warn
Keep the script **outside** the repo (or untracked), because bisect checks out old commits where your new script does not exist.
```

```story
A web team noticed their page load time had doubled over two months, with 600 commits since. One engineer wrote a 10-line script that built the site and failed if the bundle was over 300 KB, then ran git bisect run. Nine builds later, Git pointed at a commit that imported a whole charting library for one tiny icon. The fix took five minutes.
```

```quiz
q: Your test script cannot build an old commit. Which exit code should it return?
- 0
- 1
- [x] 125
why: 125 tells bisect to skip that commit.

q: Why put the test script outside the repository?
- It runs faster
- [x] Bisect checks out old commits where the script may not exist
why: Untracked or external files are not touched when Git checks out commits.
```

```mission
title: Let the script do the work
goal: Write a test script at `~/check.sh` that fails (exit code 1) when `math.txt` contains `add=BROKEN`. Then let `git bisect run` find the commit that broke addition. Tag that commit `culprit` and end the bisect.
setup: mkdir calc && cd calc && git init -q && echo "add=ok" > math.txt && git add . && git commit -q -m "Add addition" && echo "sub=ok" >> math.txt && git commit -q -am "Add subtraction" && echo "mul=ok" >> math.txt && git commit -q -am "Add multiplication" && echo "add=BROKEN" > math.txt && echo "sub=ok" >> math.txt && echo "mul=ok" >> math.txt && git commit -q -am "Refactor math" && echo "div=ok" >> math.txt && git commit -q -am "Add division" && echo "pow=ok" >> math.txt && git commit -q -am "Add power" && echo "mod=ok" >> math.txt && git commit -q -am "Add modulo"
check: file ~/check.sh
check: contains ~/check.sh math.txt
check: run sh ~/check.sh || echo FAILS => FAILS
check: tag culprit
check: same culprit main~3
check: head main
hint: printf '! grep -q add=BROKEN math.txt\n' > ~/check.sh writes the script. Test it with: sh ~/check.sh; echo $?
hint: git bisect start HEAD HEAD~6, then git bisect run sh ~/check.sh
hint: Git prints the id of the first bad commit. Tag that id (or refs/bisect/bad, where Git keeps it) before git bisect reset.
solve: printf '! grep -q add=BROKEN math.txt\n' > ~/check.sh
solve: git bisect start HEAD HEAD~6
solve: git bisect run sh ~/check.sh
solve: git tag culprit refs/bisect/bad
solve: git bisect reset
```
