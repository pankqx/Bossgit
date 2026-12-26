---
title: Checking signatures, and signed pushes
minutes: 9
setup: mkdir release && cd release && git init -q && echo "v1" > app.txt && git add . && git commit -q -m "Release 1.0" && git tag -a v1.0 -m "Version 1.0"
---

In the lesson on signed commits you learned to **sign** your work, so GitHub shows a Verified badge. This lesson is about the other side: **checking** signatures yourself, on your own computer, without trusting any website. And at the end, a less known feature: signing a **push**.

## See signatures in the log

`git log --show-signature` checks the signature of every commit it shows and prints the result above it. The lab cannot sign, so here you only see the normal log:

```try
git log --show-signature -1
```

On your computer, a commit signed with a key you trust shows a line like `Good "git" signature for you@example.com` (SSH) or `gpg: Good signature from ...` (GPG). An unsigned commit shows no signature line at all.

For a quick overview of many commits, the `%G?` placeholder prints one letter per commit:

```bash
git log --format="%h %G? %an %s"
```

| Letter | Means |
|---|---|
| `G` | good, valid signature |
| `B` | bad signature: the commit was changed after signing |
| `U` | good signature, but Git does not know if the key can be trusted |
| `E` | cannot check, for example the public key is missing |
| `N` | no signature |

There are also `X`, `Y` and `R` for expired signatures, expired keys and revoked keys.

```tip
To check SSH signatures, Git needs a list of keys you trust: the `gpg.ssh.allowedSignersFile` setting from the signed commits lesson. For GPG, the signer's public key must be in your keyring. Without that, you get `E` or "No public key", even for a real signature.
```

## Check one commit or tag

```bash
git verify-commit HEAD        # check the signature on one commit
git verify-commit -v HEAD     # also print the commit itself first
git verify-tag v1.0           # check the signature on a signed tag
git tag -v v1.0               # the same check as verify-tag
```

These commands print the result and **fail** when the signature is missing or bad. That makes them handy in scripts and CI: "only deploy if `git verify-tag` passes".

When is each one useful?

- **`git verify-tag`** before you build or install a release you downloaded. Projects like Git itself sign their release tags, so you can check that the code is really what the maintainers tagged.
- **`git verify-commit`** in a CI job or release script that must refuse unsigned work.
- **`git log --show-signature`** when you review history and want to see who really signed what.

## Signed pushes

A signed commit proves **who wrote** the commit. It does not prove **who pushed it, or where**. Someone with write access could take an old, properly signed commit and push it to `main`, rolling the project back. Every commit would still show as Verified.

A **signed push** closes that gap. With `git push --signed`, Git signs a small **push certificate** that says which refs to update, and from which commit to which commit. The server can check it before accepting the push, and keep it as a record of who asked for each update.

```bash
git push --signed origin main          # fail if the server does not support signed pushes
git push --signed=if-asked origin main # sign only if the server supports it
git config push.gpgSign if-asked       # do that on every push in this repository
```

The server has to switch this on. On a server you run yourself, you set `receive.certNonceSeed` to a long secret string in the receiving repository:

```bash
git config receive.certNonceSeed "a-long-random-secret"
```

The server then sends a **nonce** (a one-time value) with each push. The client puts it in the certificate, so an old certificate cannot be replayed later. A `pre-receive` hook can then read the environment variable `GIT_PUSH_CERT_STATUS` (the same letters as `%G?`, so `G` means good) and `GIT_PUSH_CERT_NONCE_STATUS` (`OK` means the nonce matches), and reject the push if either is wrong.

```warn
Not every server accepts signed pushes: it only works where someone switched it on. Where it is not, plain `--signed` makes the push fail. Use `--signed=if-asked` if you push to several kinds of servers.
```

```quiz
q: Which command fails when a tag's signature is missing or bad, so a release script can stop?
- git tag --list
- [x] git verify-tag v1.0
- git log --oneline v1.0
why: verify-tag (and git tag -v) checks the signature on the tag object and fails if it is not valid.

q: In `git log --format="%G?"`, what does `N` mean?
- The signature is new
- [x] The commit has no signature
- The key was revoked
why: N is no signature, G is good, B is bad, E means it could not be checked.

q: Your commits are all signed. What extra thing does a signed push prove?
- That the code has no bugs
- [x] Who asked to update which branch, and from which commit to which commit
- That the commits were written by you
why: Commit signatures cover the commits. A push certificate covers the ref update itself, so an old signed commit cannot be quietly pushed to the wrong place.

q: `git log --show-signature` shows "No public key" for a commit. What is the most likely reason?
- The commit was never signed
- [x] Git does not have the signer's public key, so it cannot check the signature
- The commit was pushed with --signed
why: A missing key means "cannot check" (E). An unsigned commit shows no signature line at all.
```

```mission
title: Trust, but verify
goal: In this repository, make `git log` always show signatures by setting `log.showSignature` to `true`, and make every push signed when the server supports it by setting `push.gpgSign` to `if-asked`.
setup: mkdir vault && cd vault && git init -q && echo "secrets stay out" > README.md && git add . && git commit -q -m "Start the vault"
check: config log.showSignature true
check: config push.gpgSign if-asked
hint: Both are normal git config settings for this repository, so no --global.
hint: git config log.showSignature true
hint: git config push.gpgSign if-asked
solve: git config log.showSignature true
solve: git config push.gpgSign if-asked
```
