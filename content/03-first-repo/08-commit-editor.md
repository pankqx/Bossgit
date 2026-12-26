---
title: When git commit opens an editor
minutes: 8
setup: mkdir recipes && cd recipes && git init -q && echo "Add rice, then water" > rice.txt && git add .
---

So far you have always written `git commit -m "message"`. Sooner or later you will type plain `git commit` and forget the `-m`. On a real computer, Git then opens a **text editor** and waits for you to write the message there. If you have never seen it, it can feel like you are stuck.

This lab has no text editor, so here it prints a short note instead:

```try
git commit
nano rice.txt
```

## What you see on a real computer

Git opens a file that looks like this:

```bash

# Please enter the commit message for your changes. Lines starting
# with '#' will be ignored, and an empty message aborts the commit.
#
# On branch main
# Changes to be committed:
#	new file:   rice.txt
#
```

1. Type your message on the first, empty line.
2. **Save** the file and **close** the editor.
3. Git makes the commit with what you wrote.

The lines that start with `#` are only help for you. Git throws them away. If you close the editor without writing anything, Git stops and says `Aborting commit due to empty commit message.` Nothing is lost: your changes are still staged, so just try again.

## Why use the editor at all?

The editor makes it easy to write a longer message. The first line is a short **subject**. Then leave one empty line, and write a **body** that explains why you made the change:

```bash
Fix crash when the cart is empty

The total was divided by the number of items, which is zero
for an empty cart. Show "Your cart is empty" instead.
```

You can also do this without an editor: each `-m` becomes its own paragraph, so `git commit -m "Subject" -m "Body text"` gives a subject and a body.

Other commands open the editor too: `git commit --amend` (to change the last message), `git merge` (for the merge commit's message), `git revert`, `git tag -a` without `-m`, and `git rebase -i`. Add `--no-edit` to `commit --amend`, `merge` or `revert` to accept the message Git suggests without opening the editor.

## Choose your editor with core.editor

Git does not pick an editor at random. It looks in this order, and uses the first one it finds:

1. the `GIT_EDITOR` environment variable,
2. the `core.editor` setting,
3. the `VISUAL` and then the `EDITOR` environment variables,
4. a default chosen when Git was built, which is usually **vi** (or vim).

That last step is why so many beginners land in vim by surprise. Set the editor you like once, for every repository, with `--global`:

```bash
git config --global core.editor "code --wait"   # VS Code
git config --global core.editor "nano"          # nano, a simple terminal editor
git config --global core.editor "vim"           # vim
```

For VS Code, `--wait` matters. Without it, VS Code opens the file and returns straight away, so Git sees an empty message and aborts. With `--wait`, Git waits until you close the message tab.

The setting is just text, so you can practise it here:

```try
git config --global core.editor nano
git config --global core.editor
git commit -m "Add rice recipe"
```

To use a different editor just once, set `GIT_EDITOR` for one command, like `GIT_EDITOR=nano git commit` on Mac or Linux. To see which editor Git will use, run `git var GIT_EDITOR`.

```tip
On Windows, the Git installer asks which editor you want. You can always change it later with `git config --global core.editor`.
```

## Help, I am stuck in vim

vim has **modes**. When it opens, you are not typing text yet. Here is all you need:

| You want to | Press |
|---|---|
| Start typing the message | `i` (for "insert") |
| Stop typing | `Esc` |
| Save and quit, so the commit is made | `Esc`, then type `:wq` and press Enter |
| Quit without saving, so the commit is aborted | `Esc`, then type `:q!` and press Enter |

In **nano**, the keys are shown at the bottom of the screen. `Ctrl+O` then Enter saves, and `Ctrl+X` quits.

```quiz
q: You ran `git commit` without `-m` and an editor opened. How do you finish the commit?
- Press Ctrl+C
- [x] Write the message, save the file and close the editor
- Run git commit -m in another window
why: Git waits for the editor to close, then uses the saved text as the message. Lines starting with # are ignored.

q: What happens if you close the commit editor without writing a message?
- Git uses "No message" as the message
- [x] Git aborts the commit, and your changes stay staged
- Git deletes your staged changes
why: An empty message aborts the commit. Nothing is lost, you can run git commit again.

q: Which command makes VS Code the editor for all your repositories?
- git config core.editor code
- [x] git config --global core.editor "code --wait"
- git editor vscode
why: --global sets it for every repository, and --wait makes Git wait until you close the tab.

q: You are in vim and want to save the message and finish the commit. What do you type?
- Ctrl+X
- [x] Esc, then :wq and Enter
- Esc, then :q! and Enter
why: :wq means write (save) and quit. :q! quits without saving, which aborts the commit.

q: Which wins if both are set: the `GIT_EDITOR` environment variable or the `core.editor` setting?
- [x] GIT_EDITOR
- core.editor
- Whichever was set last
why: Git checks GIT_EDITOR first, then core.editor, then VISUAL and EDITOR.
```

```mission
title: Pick your editor
goal: Make VS Code the editor Git opens in **every** repository (remember that VS Code needs `--wait`). Then commit the staged file `soup.txt`. The lab has no editor, so give the message with `-m`.
setup: mkdir kitchen && cd kitchen && git init -q && echo "Boil water, add vegetables" > soup.txt && git add .
check: config core.editor code --wait
check: tracked soup.txt
check: clean
hint: git config --global core.editor "code --wait"
hint: Then git commit -m "Add soup recipe"
solve: git config --global core.editor "code --wait"
solve: git commit -m "Add soup recipe"
```
