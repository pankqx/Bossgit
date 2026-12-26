// The scripts the differential test plays in BossGit and in real git.
// Line prefixes are explained in harness.ts.
import type { Scenario } from './harness'

// a repository with one commit, used by most scenarios
const START = ['git init -q project', 'cd project', 'echo "one" > a.txt', 'git add a.txt', 'git commit -q -m "First"']
// main and feature both changed a.txt on the same line
const FORK = [...START, 'git switch -q -c feature', 'echo "feature" > a.txt', 'git commit -q -am "Feature change"', 'git switch -q main', 'echo "main" > a.txt', 'git commit -q -am "Main change"']
// main and feature changed different files
const SPLIT = [...START, 'git switch -q -c feature', 'echo "f" > f.txt', 'git add f.txt', 'git commit -q -m "Add f"', 'git switch -q main', 'echo "m" > m.txt', 'git add m.txt', 'git commit -q -m "Add m"']
const REMOTE = ['bossgit github https://github.com/me/proj', ...START, 'git remote add origin https://github.com/me/proj', 'git push -q -u origin main']

export const scenarios: Scenario[] = [
  /* ---------------- first steps ---------------- */
  { name: 'init prints the repository path', script: ['= git init project', '= git init project'] },
  { name: 'status in a new repository', script: ['git init -q project', 'cd project', '= git status', 'echo "hi" > a.txt', '= git status', '= git status --short'] },
  { name: 'add and first commit', script: ['git init -q project', 'cd project', 'echo "hi" > a.txt', 'git add a.txt', '= git status', '= git commit -m "First"', '= git status'] },
  { name: 'commit with nothing staged', script: [...START, '= git commit -m "Again"', 'echo "two" >> a.txt', '= git commit -m "Again"', 'echo "x" > new.txt', '= git status'] },
  { name: 'commit -a stages tracked files only', script: [...START, 'echo "two" >> a.txt', 'echo "u" > u.txt', '= git commit -am "Second"', '= git status --short'] },
  { name: 'add . with new, changed and deleted files', script: [...START, 'echo "b" > b.txt', 'echo "two" >> a.txt', 'git add .', '@state', 'git commit -q -m "Two"', 'rm b.txt', 'git add .', '= git status --short', 'git commit -q -m "Three"'] },
  { name: 'add a file that does not exist', script: [...START, '= git add nope.txt', '= git add'] },
  { name: 'status short with staged and unstaged parts', script: [...START, 'echo "two" >> a.txt', 'git add a.txt', 'echo "three" >> a.txt', 'echo "n" > n.txt', 'git add n.txt', 'echo "u" > u.txt', '= git status --short', '= git status'] },
  { name: 'untracked folder', script: [...START, 'mkdir src', 'echo "x" > src/x.txt', 'echo "y" > src/y.txt', '= git status --short', '= git status', 'git add src', '= git status --short'] },
  { name: 'files in sub folders', script: [...START, 'mkdir -p src/lib', 'echo "x" > src/lib/x.txt', 'git add .', 'git commit -q -m "Lib"', 'cd src', 'echo "y" >> lib/x.txt', 'git add lib/x.txt', 'git commit -q -m "Lib again"', 'cd ..'] },

  /* ---------------- history ---------------- */
  { name: 'log --oneline and -n', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Second"', 'echo "3" >> a.txt', 'git commit -q -am "Third"', '= git log --oneline', '= git log --oneline -2', '= git log --oneline -n 1'] },
  { name: 'log --oneline --all --graph after a merge', script: [...SPLIT, 'git merge -q --no-edit feature', '= git log --oneline --graph --all', '= git log --oneline --all'] },
  { name: 'log of a range', script: [...SPLIT, '= git log --oneline main..feature', '= git log --oneline feature..main'] },
  { name: 'diff and diff --staged', script: [...START, 'echo "two" >> a.txt', '= git diff', 'git add a.txt', '= git diff', '= git diff --staged', '= git diff --cached'] },
  { name: 'show a file at a commit', script: [...START, 'echo "two" >> a.txt', 'git commit -q -am "Second"', '= git show HEAD~1:a.txt', '= git show HEAD:a.txt'] },
  { name: 'rev-parse and HEAD~/^ names', script: [...SPLIT, 'git merge -q --no-edit feature', '= git log --oneline -1 HEAD^2', '= git log --oneline -1 HEAD~1', '= git log --oneline -1 HEAD^1'] },

  /* ---------------- undo ---------------- */
  { name: 'restore a changed file', script: [...START, 'echo "oops" > a.txt', 'git restore a.txt', '= git status --short'] },
  { name: 'restore --staged keeps the change', script: [...START, 'echo "two" >> a.txt', 'echo "n" > n.txt', 'git add .', 'git restore --staged a.txt n.txt', '= git status --short'] },
  { name: 'reset --soft', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Second"', 'git reset --soft HEAD~1', '= git status --short'] },
  { name: 'reset --mixed', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Second"', '= git reset HEAD~1', '= git status --short'] },
  { name: 'reset --hard', script: [...START, 'echo "2" >> a.txt', 'echo "b" > b.txt', 'git add b.txt', 'git commit -q -am "Second"', 'echo "junk" > junk.txt', '= git reset --hard HEAD~1'] },
  { name: 'reset a file unstages it', script: [...START, 'echo "2" >> a.txt', 'git add a.txt', 'git reset a.txt', '= git status --short'] },
  { name: 'revert a commit', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Second"', 'echo "b" > b.txt', 'git add b.txt', 'git commit -q -m "Add b"', 'git revert --no-edit HEAD~1', '= git log --oneline'] },
  { name: 'revert with a conflict', script: [...START, 'echo "2" > a.txt', 'git commit -q -am "Second"', 'echo "3" > a.txt', 'git commit -q -am "Third"', '~ git revert --no-edit HEAD~1', '@state', '= git status --short', 'echo "fixed" > a.txt', 'git add a.txt', 'git revert --continue'] },
  { name: 'commit --amend with a new message and file', script: [...START, 'echo "b" > b.txt', 'git add b.txt', 'git commit -q --amend -m "First, better"', '= git log --oneline'] },
  { name: 'commit --amend --no-edit', script: [...START, 'echo "2" >> a.txt', 'git add a.txt', 'git commit -q --amend --no-edit', '= git log --oneline'] },
  { name: 'squash with reset --soft', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'echo "3" >> a.txt', 'git commit -q -am "Three"', 'git reset --soft HEAD~2', 'git commit -q -m "Two and three"', '= git log --oneline'] },

  /* ---------------- branches ---------------- */
  { name: 'branch create, list, rename, delete', script: [...START, 'git branch feature', 'git branch old', '= git branch', 'git branch -m old newer', '= git branch', '= git branch -d newer', '= git branch'] },
  { name: 'branch -d refuses an unmerged branch', script: [...START, 'git switch -q -c feature', 'echo "f" > f.txt', 'git add f.txt', 'git commit -q -m "Add f"', 'git switch -q main', '~ git branch -d feature', '@state', '= git branch -D feature'] },
  { name: 'branch -d the current branch', script: [...START, '~ git branch -d main'] },
  { name: 'branch that already exists, and -f', script: [...START, 'git branch feature', '= git branch feature', 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'git branch -f feature', '= git log --oneline -1 feature'] },
  { name: 'rename the current branch', script: [...START, 'git branch -m trunk', '= git status'] },
  { name: 'switch, switch -c and switch -', script: [...START, '= git switch -c feature', '= git switch main', '= git switch -', '= git switch feature', '= git switch nope'] },
  { name: 'switch with uncommitted changes that would be lost', script: [...FORK, 'echo "dirty" > a.txt', '~ git switch feature', '@state'] },
  { name: 'switch carries changes that do not clash', script: [...SPLIT, 'echo "carry" > m.txt', 'echo "two" >> a.txt', 'git switch -q feature', '@state', '= git status --short'] },
  { name: 'checkout a branch and checkout -b', script: [...START, '= git checkout -b feature', '= git checkout main', 'echo "x" > a.txt', 'git checkout -- a.txt', '= git status --short'] },
  { name: 'detached HEAD and back', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', '~ git checkout HEAD~1', '@state', '^ git status', 'echo "exp" > exp.txt', 'git add exp.txt', 'git commit -q -m "Experiment"', 'git switch -q -c saved', 'git switch -q main'] },
  { name: 'switch --detach', script: [...START, '= git switch --detach HEAD', '= git switch HEAD~0'] },

  /* ---------------- merge ---------------- */
  { name: 'fast-forward merge', script: [...START, 'git switch -q -c feature', 'echo "f" > f.txt', 'git add f.txt', 'git commit -q -m "Add f"', 'git switch -q main', '~ git merge feature', '= git merge feature'] },
  { name: 'three-way merge without conflicts', script: [...SPLIT, '~ git merge --no-edit feature', '= git log --oneline --graph'] },
  { name: 'merge --no-ff', script: [...START, 'git switch -q -c feature', 'echo "f" > f.txt', 'git add f.txt', 'git commit -q -m "Add f"', 'git switch -q main', 'git merge -q --no-ff --no-edit feature'] },
  { name: 'merge conflict, resolve and commit', script: [...FORK, '~ git merge feature', '@state', '= git status --short', '~ git commit -m "Too soon"', 'echo "both" > a.txt', 'git add a.txt', '= git status --short', 'git commit -q'] },
  { name: 'merge conflict file content and status text', script: [...FORK, 'git merge feature', '= cat a.txt', '= git status'] },
  { name: 'merge --abort', script: [...FORK, 'git merge feature', '= git merge --abort', '= git status', '= git merge --abort'] },
  { name: 'merge with a dirty working folder', script: [...FORK, 'echo "dirty" > a.txt', '~ git merge feature', '@state'] },
  { name: 'merge -m message', script: [...SPLIT, 'git merge -q -m "Bring in feature" feature', '= git log --oneline -1'] },
  { name: 'merge into a feature branch names it', script: [...SPLIT, 'git switch -q feature', 'git merge -q --no-edit main', '= git log --oneline -1'] },
  { name: 'merge conflict when a file is deleted on one side', script: [...START, 'git switch -q -c feature', 'git rm -q a.txt', 'git commit -q -m "Remove a"', 'git switch -q main', 'echo "more" >> a.txt', 'git commit -q -am "Edit a"', 'git merge feature', '@state', 'git add a.txt', 'git commit -q'] },

  /* ---------------- rebase ---------------- */
  { name: 'rebase without conflicts', script: [...SPLIT, 'git switch -q feature', '~ git rebase main', '= git log --oneline'] },
  { name: 'rebase when already up to date', script: [...SPLIT, '= git rebase feature~1'] },
  { name: 'rebase with a conflict, then --continue', script: [...FORK, 'git switch -q feature', '~ git rebase main', '@state', '= git status --short', '~ git rebase --continue', 'echo "both" > a.txt', 'git add a.txt', 'git rebase --continue', '= git log --oneline'] },
  { name: 'rebase with a conflict, then --abort', script: [...FORK, 'git switch -q feature', 'git rebase main', 'git rebase --abort', '= git status', '~ git rebase --abort'] },
  { name: 'rebase --onto', script: [...START, 'git switch -q -c a', 'echo "a" > x.txt', 'git add x.txt', 'git commit -q -m "A1"', 'git switch -q -c b', 'echo "b" > y.txt', 'git add y.txt', 'git commit -q -m "B1"', 'echo "b2" >> y.txt', 'git commit -q -am "B2"', 'git rebase -q --onto main a b', '= git log --oneline'] },
  { name: 'rebase a branch with several commits', script: [...SPLIT, 'git switch -q feature', 'echo "f2" >> f.txt', 'git commit -q -am "More f"', 'git rebase -q main', '= git log --oneline'] },
  { name: 'pull --rebase style: rebase onto a moved main', script: [...SPLIT, 'echo "m2" >> m.txt', 'git commit -q -am "More m"', 'git switch -q feature', 'git rebase -q main', 'git switch -q main', '~ git merge feature'] },

  /* ---------------- cherry-pick ---------------- */
  { name: 'cherry-pick a commit', script: [...SPLIT, 'git cherry-pick feature', '= git log --oneline'] },
  { name: 'cherry-pick with a conflict and --abort', script: [...FORK, '~ git cherry-pick feature', '@state', 'git cherry-pick --abort', '@state'] },
  { name: 'cherry-pick with a conflict and --continue', script: [...FORK, 'git cherry-pick feature', 'echo "both" > a.txt', 'git add a.txt', 'git cherry-pick --continue', '= git log --oneline'] },

  /* ---------------- stash ---------------- */
  { name: 'stash push, list and pop', script: [...START, 'echo "wip" >> a.txt', '= git stash', '= git status --short', '= git stash list', '~ git stash pop', '= git stash list'], finally: ['git stash list'] },
  { name: 'stash -m, apply and drop', script: [...START, 'echo "wip" >> a.txt', 'git stash push -q -m "half done"', 'echo "b" > b.txt', '= git stash list', 'git stash apply -q', '@state', '= git stash list', '= git stash drop', '= git stash list'] },
  { name: 'stash keeps staged changes', script: [...START, 'echo "s" > s.txt', 'git add s.txt', 'echo "w" >> a.txt', 'git stash -q', '@state', 'git stash pop -q'] },
  { name: 'stash -u takes untracked files', script: [...START, 'echo "u" > u.txt', 'git stash -q -u', '@state', 'git stash pop -q'] },
  { name: 'stash with nothing to save', script: [...START, '= git stash', '= git stash pop'] },
  { name: 'two stashes in order', script: [...START, 'echo "1" >> a.txt', 'git stash -q -m one', 'echo "2" >> a.txt', 'git stash -q -m two', '= git stash list', 'git stash pop -q stash@{1}', '= git stash list'] },

  /* ---------------- tags ---------------- */
  { name: 'lightweight and annotated tags', script: [...START, 'git tag v1', 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'git tag -a v2 -m "Version 2"', '= git tag', '= git tag v1', '= git log --oneline --decorate -1'] },
  { name: 'tag an older commit and delete a tag', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'git tag old HEAD~1', '= git tag -d old', '= git tag'] },

  /* ---------------- recovery ---------------- */
  { name: 'reflog recovery after reset --hard', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'git reset -q --hard HEAD~1', '= git reflog', 'git reset -q --hard HEAD@{1}', '= git log --oneline'] },
  { name: 'reflog shows checkouts', script: [...START, 'git switch -q -c feature', 'git switch -q main', '= git reflog'] },
  { name: 'recover a deleted branch from its id', script: [...START, 'git switch -q -c feature', 'echo "f" > f.txt', 'git add f.txt', 'git commit -q -m "Add f"', 'git switch -q main', 'git branch -q -D feature', 'git branch feature HEAD@{1}'] },

  /* ---------------- files ---------------- */
  { name: 'clean -n and -f', script: [...START, 'echo "u" > u.txt', 'echo "v" > v.txt', '= git clean', '= git clean -n', '= git clean -f', '= git status --short'] },
  { name: 'git rm and git rm --cached', script: [...START, 'echo "b" > b.txt', 'git add b.txt', 'git commit -q -m "Add b"', '= git rm a.txt', '= git rm --cached b.txt', '= git status --short'] },
  { name: 'git mv', script: [...START, 'git mv a.txt b.txt', '= git status --short', 'git commit -q -m "Rename"'] },
  { name: '.gitignore hides files', script: [...START, 'echo "*.log" > .gitignore', 'echo "x" > debug.log', 'echo "y" > keep.txt', '= git status --short', 'git add .', '= git status --short'] },
  { name: '.gitignore folder', script: [...START, 'echo "build/" > .gitignore', 'mkdir build', 'echo "x" > build/out.js', '= git status --short', 'git add .', 'git commit -q -m "Ignore build"'] },

  /* ---------------- bisect ---------------- */
  {
    name: 'bisect finds the first bad commit',
    script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'echo "bug" >> a.txt', 'git commit -q -am "Bug"', 'echo "4" >> a.txt', 'git commit -q -am "Four"', 'echo "5" >> a.txt', 'git commit -q -am "Five"',
      'git bisect start', 'git bisect bad', '~ git bisect good HEAD~4', '@state', 'git bisect good', '~ git bisect bad', 'git bisect reset', '@state'],
  },

  /* ---------------- remotes ---------------- */
  { name: 'push -u to an empty remote', repos: ['project', 'remote:https://github.com/me/proj'], script: ['bossgit github https://github.com/me/proj', ...START, 'git remote add origin https://github.com/me/proj', '= git remote -v', '~ git push -u origin main', '= git status'] },
  { name: 'push without an upstream', script: [...START, 'git remote add origin https://github.com/me/proj', 'bossgit github https://github.com/me/proj', '~ git push'] },
  { name: 'ahead of origin', script: [...REMOTE, 'echo "2" >> a.txt', 'git commit -q -am "Two"', '= git status', 'git push -q', '= git status'] },
  { name: 'clone and see origin branches', repos: ['copy'], script: [...REMOTE, 'git switch -q -c feature', 'git push -q origin feature', 'cd ~', '^ git clone https://github.com/me/proj copy', 'cd copy', '= git branch -a', '= git status', '= git switch feature'] },
  { name: 'fetch then status says behind, then pull', script: [...REMOTE, 'bossgit teammate https://github.com/me/proj a.txt hello', 'git fetch -q', '= git status', '~ git pull', '= git status'] },
  { name: 'push rejected when the remote moved, then pull and push', repos: ['project', 'remote:https://github.com/me/proj'], script: [...REMOTE, 'bossgit teammate https://github.com/me/proj sam.txt hi', 'echo "mine" > mine.txt', 'git add mine.txt', 'git commit -q -m "Mine"', '~ git push', 'git pull -q --no-edit', 'git push -q'] },
  { name: 'pull --rebase keeps history straight', repos: ['project', 'remote:https://github.com/me/proj'], script: [...REMOTE, 'bossgit teammate https://github.com/me/proj sam.txt hi', 'echo "mine" > mine.txt', 'git add mine.txt', 'git commit -q -m "Mine"', 'git pull -q --rebase', 'git push -q', '= git log --oneline'] },
  { name: 'push --force after rewriting', repos: ['project', 'remote:https://github.com/me/proj'], script: [...REMOTE, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'git push -q', 'git commit -q --amend -m "Two, fixed"', '~ git push', 'git push -q --force'] },
  { name: 'delete a remote branch and push tags', repos: ['project', 'remote:https://github.com/me/proj'], script: [...REMOTE, 'git push -q origin main:old', 'git push -q origin --delete old', 'git tag v1', 'git push -q --tags'] },
]


// Second wave: whole-output comparisons of the messages learners read most.
scenarios.push(
  { name: 'merge conflict: full output and status', script: [...FORK, '= git merge feature', '= git status', '= git diff'] },
  { name: 'merge with an untracked file in the way', script: [...START, 'git switch -q -c feature', 'echo "f" > f.txt', 'git add f.txt', 'git commit -q -m "Add f"', 'git switch -q main', 'echo "mine" > f.txt', '= git merge feature'] },
  { name: 'merge keeps unrelated local changes', script: [...SPLIT, 'echo "local" >> a.txt', '= git merge --no-edit feature', '= git status --short'] },
  { name: 'merge refuses with staged changes', script: [...SPLIT, 'echo "local" >> a.txt', 'git add a.txt', '= git merge --no-edit feature', '@state'] },
  { name: 'merge: both changed the file in different places', script: [...START, 'echo "two" >> a.txt', 'echo "three" >> a.txt', 'git commit -q -am "Lines"', 'git switch -q -c feature', 'echo "ONE" > a.txt', 'echo "two" >> a.txt', 'echo "three" >> a.txt', 'git commit -q -am "Upper"', 'git switch -q main', 'echo "two" > a.txt', 'echo "three" >> a.txt', 'echo "four" >> a.txt', 'git commit -q -am "Four"', '= git merge --no-edit feature'] },
  { name: 'merge modify/delete conflict status', script: [...START, 'git switch -q -c feature', 'git rm -q a.txt', 'git commit -q -m "Remove a"', 'git switch -q main', 'echo "more" >> a.txt', 'git commit -q -am "Edit a"', '= git merge feature', '= git status', '= git status --short', 'git rm -q a.txt', '= git status'] },
  { name: 'merge --squash', script: [...SPLIT, '= git merge --squash feature', '= git status --short', 'git commit -q -m "Squashed"', '= git log --oneline --graph'] },
  { name: 'fast-forward merge output', script: [...START, 'git switch -q -c feature', 'echo "f" > f.txt', 'echo "two" >> a.txt', 'git add .', 'git commit -q -m "Work"', 'git switch -q main', '= git merge feature'] },
  { name: 'all conflicts fixed but still merging', script: [...FORK, 'git merge feature', 'echo "both" > a.txt', 'git add a.txt', '= git status', '= git commit -m "Merged"'] },
  { name: 'rebase conflict: full output and status', script: [...FORK, 'git switch -q feature', 'echo "f2" > g.txt', 'git add g.txt', 'git commit -q -m "Add g"', '= git rebase main', '= git status', '= git rebase --continue', 'echo "both" > a.txt', 'git add a.txt', '= git status', '= git rebase --continue', '= git log --oneline --graph --all'] },
  { name: 'rebase --skip', script: [...FORK, 'git switch -q feature', 'git rebase main', '= git rebase --skip', '= git log --oneline'] },
  { name: 'rebase with local changes', script: [...SPLIT, 'git switch -q feature', 'echo "x" >> f.txt', '= git rebase main', 'git add f.txt', '= git rebase main'] },
  { name: 'rebase drops a commit that is already upstream', script: [...SPLIT, 'git switch -q feature', 'echo "f2" >> f.txt', 'git commit -q -am "More f"', 'git switch -q main', 'git cherry-pick feature~1', 'git switch -q feature', '~ git rebase main', '= git log --oneline'] },
  { name: 'rebase main feature switches first', script: [...SPLIT, '= git rebase main feature', '= git branch'] },
  { name: 'cherry-pick: full outputs', script: [...SPLIT, '= git cherry-pick feature', 'git reset -q --hard HEAD~1', 'git switch -q feature', 'echo "a2" > a.txt', 'git commit -q -am "Change a"', 'git switch -q main', 'echo "a3" > a.txt', 'git commit -q -am "Other a"', '= git cherry-pick feature', '= git status', '= git cherry-pick --continue', 'echo "fixed" > a.txt', 'git add a.txt', '= git cherry-pick --continue', '= git cherry-pick --abort'] },
  { name: 'cherry-pick a range', script: [...START, 'git switch -q -c feature', 'echo "1" > x.txt', 'git add x.txt', 'git commit -q -m "X1"', 'echo "2" >> x.txt', 'git commit -q -am "X2"', 'echo "3" >> x.txt', 'git commit -q -am "X3"', 'git switch -q main', 'git cherry-pick feature~3..feature', '= git log --oneline'] },
  { name: 'cherry-pick with local changes in the way', script: [...SPLIT, 'echo "dirty" > f.txt', '= git cherry-pick feature'] },
  { name: 'revert: output and reverting a revert', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Second"', '= git revert --no-edit HEAD', '= git revert --no-edit HEAD', '= git log --oneline'] },
  { name: 'revert conflict status', script: [...START, 'echo "2" > a.txt', 'git commit -q -am "Second"', 'echo "3" > a.txt', 'git commit -q -am "Third"', '= git revert --no-edit HEAD~1', '= git status', '= git revert --abort', '= git status'] },
  { name: 'commit output: modes, renames and amend', script: [...START, 'echo "b" > b.txt', 'git add b.txt', '= git commit -m "Add b"', 'git mv b.txt c.txt', '= git status', '= git commit -m "Rename b"', 'git rm -q c.txt', '= git commit -m "Remove c"', 'echo "x" >> a.txt', '= git commit -am "Edit a"', '= git commit --amend -m "Edit a, again"'] },
  { name: 'commit in an empty repository with nothing staged', script: ['git init -q project', 'cd project', '= git commit -m "x"', 'echo "u" > u.txt', '= git commit -m "x"'] },
  { name: 'status: deleted, staged and untracked mix', script: [...START, 'echo "b" > b.txt', 'git add b.txt', 'git commit -q -m "Add b"', 'rm a.txt', 'echo "n" > n.txt', 'git add n.txt', 'echo "more" >> n.txt', 'mkdir docs', 'echo "d" > docs/d.txt', '= git status', '= git status -s', '= git status -sb', '= git status -uall --short'] },
  { name: 'diff: new, deleted and no newline', script: [...START, 'echo "n" > n.txt', 'git add n.txt', 'git rm -q a.txt', '= git diff --staged', 'git commit -q -m "Swap"', 'echo -n "tail" >> n.txt', '= git diff', '= git diff HEAD'] },
  { name: 'diff between commits and branches', script: [...SPLIT, '= git diff main feature', '= git diff HEAD~1 HEAD', '= git diff main..feature'] },
  { name: 'show a commit', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Second"', '= git show', '= git show --stat HEAD'] },
  { name: 'log -p and --stat', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Second"', '= git log -p -1', '= git log --stat'] },
  { name: 'log --graph with full format', script: [...SPLIT, 'git merge -q --no-edit feature', '= git log --graph'] },
  { name: 'log --graph --all with two open branches', script: [...SPLIT, 'git switch -q -c other', 'echo "o" > o.txt', 'git add o.txt', 'git commit -q -m "Add o"', '= git log --oneline --graph --all'] },
  { name: 'detached HEAD: advice, commit and leaving', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', '= git checkout HEAD~1', '= git status', '= git branch', 'echo "e" > e.txt', 'git add e.txt', '= git commit -m "Experiment"', '= git status', '= git switch main', '= git checkout HEAD~1', '= git switch main'] },
  { name: 'switch with upstream prints tracking info', script: [...REMOTE, 'git switch -q -c feature', 'echo "2" >> a.txt', 'git commit -q -am "Two"', '= git switch main', 'git merge -q feature', '= git switch feature', '= git switch main'] },
  { name: 'switch blocked by an untracked file', script: [...SPLIT, 'echo "mine" > f.txt', '= git switch feature'] },
  { name: 'switch -c from a remote branch tracks it', script: [...REMOTE, 'git push -q origin main:dev', 'git fetch -q', '= git switch -c dev2 origin/dev', '= git status'] },
  { name: 'stash: full outputs', script: [...START, 'echo "wip" >> a.txt', 'echo "n" > n.txt', 'git add n.txt', '= git stash', '= git stash list', '= git stash show', '= git stash pop', '= git stash pop', '= git stash drop'] },
  { name: 'stash pop after switching branches merges', script: [...SPLIT, 'echo "wip" >> a.txt', 'git stash -q', 'git switch -q feature', '= git stash pop', '= git status --short'] },
  { name: 'stash pop conflict keeps the entry', script: [...START, 'echo "wip" > a.txt', 'git stash -q', 'echo "other" > a.txt', 'git commit -q -am "Other"', '= git stash pop', '@state', '= git stash list'] },
  { name: 'stash a single path', script: [...START, 'echo "b" > b.txt', 'git add b.txt', 'git commit -q -m "Add b"', 'echo "1" >> a.txt', 'echo "2" >> b.txt', 'git stash push -q a.txt', '= git status --short', '= git stash list'] },
  { name: 'stash with a deleted file', script: [...START, 'rm a.txt', 'git stash -q', '@state', 'git stash pop -q', '= git status --short'] },
  { name: 'reset --mixed lists changes', script: [...START, 'echo "b" > b.txt', 'git add b.txt', 'git commit -q -m "Add b"', 'echo "2" >> a.txt', 'rm b.txt', 'git add -A', '= git reset', '= git status --short'] },
  { name: 'rm safety checks', script: [...START, 'echo "x" >> a.txt', '= git rm a.txt', 'git add a.txt', '= git rm a.txt', 'echo "y" >> a.txt', '= git rm a.txt', '= git rm --cached a.txt', 'git reset -q --hard', 'mkdir d', 'echo "1" > d/1.txt', 'git add d', 'git commit -q -m "d"', '= git rm d', '= git rm -r d'] },
  { name: 'mv a folder and mistakes', script: [...START, 'mkdir src', 'echo "1" > src/1.txt', 'echo "2" > src/2.txt', 'git add .', 'git commit -q -m "src"', 'git mv src lib', '= git status --short', 'echo "u" > u.txt', '= git mv u.txt v.txt', '= git mv a.txt lib/1.txt', 'mkdir out', 'git mv a.txt out', '= git status --short'] },
  { name: 'add an ignored file', script: [...START, 'echo "*.log" > .gitignore', 'echo "x" > debug.log', '= git add debug.log', 'git add -f debug.log', '= git status --short'] },
  { name: 'clean -d and -x', script: [...START, 'echo "*.log" > .gitignore', 'git add .gitignore', 'git commit -q -m "Ignore"', 'echo "x" > debug.log', 'mkdir tmp', 'echo "t" > tmp/t.txt', 'echo "u" > u.txt', '= git clean -n', '= git clean -nd', '= git clean -nx', '= git clean -fd', '= git status --short'] },
  { name: 'tags: list pattern, duplicates, delete', script: [...START, 'git tag v1.0', 'git tag v1.1', 'git tag v2.0', '= git tag -l "v1*"', '= git tag v1.0', '= git tag -d v1.0 v1.1', '= git tag -d nope', '= git tag', '= git log --oneline --decorate'] },
  { name: 'branch -v and -a after clone', repos: ['copy'], script: [...REMOTE, 'cd ~', 'git clone -q https://github.com/me/proj copy', 'cd copy', 'git branch dev', '= git branch -v', '= git branch -a', '= git log --oneline'] },
  { name: 'pull fast-forward output', script: [...REMOTE, 'bossgit teammate https://github.com/me/proj a.txt hello', '~ git pull', '= git log --oneline', '= git status'] },
  { name: 'push up to date and rejected wording', script: [...REMOTE, '= git push', 'bossgit teammate https://github.com/me/proj sam.txt hi', 'echo "mine" > mine.txt', 'git add mine.txt', 'git commit -q -m "Mine"', '= git push', 'git fetch -q', '= git status', '= git push'] },
  { name: 'fetch output and status after it', script: [...REMOTE, 'bossgit teammate https://github.com/me/proj a.txt hello', '= git status', '~ git fetch', '= git status', '= git log --oneline --all'] },
  { name: 'bisect: full outputs', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'echo "3" >> a.txt', 'git commit -q -am "Three"', 'echo "bug" >> a.txt', 'git commit -q -am "Bug"', 'echo "5" >> a.txt', 'git commit -q -am "Five"', 'echo "6" >> a.txt', 'git commit -q -am "Six"',
    '= git bisect start', '= git bisect bad', '= git bisect good HEAD~5', '= git status', '= git bisect bad', '= git bisect good', '@state', '= git bisect reset', '@state'] },
  { name: 'unborn branch and first switch', script: ['git init -q project', 'cd project', '= git switch -c trunk', '= git status', '= git log', '= git branch'] },
  { name: 'switch - after a detached checkout', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'git checkout -q HEAD~1', '= git switch -', '= git checkout -'] },
  { name: 'reset --hard during a merge clears it', script: [...FORK, 'git merge feature', '= git reset --hard', '= git status'] },
)

// Third wave: plumbing used in the internals lessons, and common mistakes.
scenarios.push(
  { name: 'plumbing: cat-file, ls-tree, hash-object, rev-parse', script: [...START, 'mkdir src', 'echo "x" > src/x.txt', 'git add .', 'git commit -q -m "Src"', 'git tag -a v1 -m "Version one"',
    '= git cat-file -t HEAD', '= git cat-file -t HEAD^{tree}', '= git cat-file -p HEAD^{tree}', '= git cat-file -t v1', '= git cat-file -p HEAD:a.txt', '= git cat-file -s HEAD:a.txt',
    '= git ls-tree HEAD', '= git ls-tree -r HEAD', '= git hash-object a.txt', '= git rev-parse --short HEAD~1', '= git ls-files', '= git show-ref', '= git symbolic-ref HEAD', '= git rev-parse --abbrev-ref HEAD'] },
  { name: 'plumbing: build a commit by hand', script: [...START, 'echo "b" > b.txt', 'git update-index --add b.txt', 'git write-tree', '= git ls-files -s', '= git cat-file -p HEAD'] },
  { name: 'annotated tag in git show', script: [...START, 'git tag -a v1 -m "First release"', '= git show v1', '= git tag -n'] },
  { name: 'mistakes: names that do not exist', script: [...START, '= git switch nope', '= git checkout nope', '= git log nope', '= git branch -d nope', '= git restore nope.txt', '= git merge nope', '= git show nope', '= git rebase nope', '= git cherry-pick nope', '= git tag v1 nope'] },
  { name: 'mistakes: outside a repository', script: ['= git status', '= git log', 'mkdir project', 'cd project', '= git add .'] },
  { name: 'mistakes: empty repository', script: ['git init -q project', 'cd project', '= git log', '= git branch feature', '= git switch -c feature', '= git branch', '= git status'] },
  { name: 'mistakes: bad branch names and duplicates', script: [...START, '= git branch "bad name"', '= git branch -m main', '= git branch feature', '= git switch -c feature', '= git branch -m feature main'] },
  { name: 'mistakes: remotes', script: [...START, '= git push', '= git push origin main', 'bossgit github https://github.com/me/proj', 'git remote add origin https://github.com/me/proj', '= git remote add origin https://github.com/me/other', '= git remote -v', '= git pull', 'git remote rename origin up', '= git remote', 'git remote remove up', '= git remote'] },
  { name: 'log filters: path, author, grep and -S', script: [...START, 'echo "b" > b.txt', 'git add b.txt', 'git commit -q -m "Add b"', 'echo "needle" >> a.txt', 'git commit -q -am "Find me"', '= git log --oneline -- b.txt', '= git log --oneline --author=Learner', '= git log --oneline --grep="find"', '= git log --oneline -S needle', '= git log --oneline -i --grep="find"'] },
  { name: 'stash -u and pop restores untracked', script: [...START, 'echo "u" > u.txt', 'echo "w" >> a.txt', '= git stash -u', '= git status --short', '= git stash pop', '= git status --short'] },
  { name: 'amend with nothing new keeps the commit', script: [...START, 'git commit -q --amend -m "Renamed"', '= git log --oneline', '= git reflog'] },
  { name: 'switch -c with a start point', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', '= git switch -c old HEAD~1', '= git log --oneline', '= cat a.txt'] },
  { name: 'reset to a tag and to ORIG-like reflog', script: [...START, 'git tag start', 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'echo "3" >> a.txt', 'git commit -q -am "Three"', '= git reset --hard start', '= git reflog -3', '= git reset --hard HEAD@{1}', '= git log --oneline'] },
)

// Fourth wave: the power tools of module 20 (worktrees, sparse checkout,
// rerere) and the detective tools of module 18 (bisect run, log -L).
const WT = [...START, 'git worktree add -q ../hotfix']
scenarios.push(
  { name: 'worktree add, list and commit in the linked folder', repos: ['project', 'hotfix'], script: [...START, '~ git worktree add ../hotfix', '= git worktree list', '= cat ../hotfix/a.txt', 'cd ../hotfix', '= git status', 'echo "fix" > fix.txt', 'git add fix.txt', '= git status --short', 'git commit -q -m "Fix"', '@state', '= git log --oneline', 'cd ../project', '= git status', '= git branch', '= git log --oneline --all'] },
  { name: 'worktree add -b from a start point, and a detached one', repos: ['project', 'urgent', 'look'], script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', '~ git worktree add -b fix/urgent ../urgent HEAD~1', '~ git worktree add --detach ../look', '= git worktree list', '= git branch'] },
  { name: 'worktree add checks out an existing branch', repos: ['project', 'feature'], script: [...SPLIT, '~ git worktree add ../feature', '= cat ../feature/f.txt', '~ git worktree add ../other feature', '~ git worktree add ../hotfix', '~ git worktree add ../hotfix', '~ git worktree add -b feature ../x'] },
  { name: 'a branch checked out in another worktree is locked', repos: ['project', 'hotfix'], script: [...WT, '~ git switch hotfix', '~ git checkout hotfix', '~ git branch -d hotfix', '~ git branch -D hotfix', '~ git branch -f hotfix HEAD', 'cd ../hotfix', '~ git switch main', '= git switch -c other', '= git branch', '@state'] },
  { name: 'worktree remove refuses changes, prune cleans a deleted folder', repos: ['project', 'hotfix', 'spare'], script: [...WT, 'git worktree add -q ../spare', 'echo "wip" >> ../hotfix/a.txt', '~ git worktree remove ../hotfix', '~ git worktree remove ../project', 'git worktree remove --force ../hotfix', 'rm -rf ../spare', '= git worktree list', '= git worktree prune -v', '= git worktree list', '= git branch'] },
  { name: 'worktrees share branches and commits', repos: ['project', 'hotfix'], script: [...WT, 'cd ../hotfix', 'echo "hot" > hot.txt', 'git add hot.txt', 'git commit -q -m "Hot fix"', 'cd ../project', 'git merge -q hotfix', '= git log --oneline', 'git branch -m hotfix done', 'cd ../hotfix', '= git status', 'echo "2" >> a.txt', '= git commit -q -am "More"', 'cd ../project', '= git log --oneline done'] },
)

// six commits; "Bug" (the fourth) adds the word bug to a.txt
const BUGGY = [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'echo "3" >> a.txt', 'git commit -q -am "Three"', 'echo "bug" >> a.txt', 'git commit -q -am "Bug"', 'echo "5" >> a.txt', 'git commit -q -am "Five"', 'echo "6" >> a.txt', 'git commit -q -am "Six"']
scenarios.push(
  { name: 'bisect run with a test script', script: [...BUGGY, "printf '#!/bin/sh\\n! grep -q bug a.txt\\n' > ../test.sh", '~ git bisect start HEAD HEAD~5', '~ git bisect run sh ../test.sh', '@state', '= git status', 'git tag culprit refs/bisect/bad', 'git bisect reset', '@state'] },
  { name: 'bisect run with a one-line command', script: [...BUGGY, 'git bisect start', 'git bisect bad', 'git bisect good HEAD~5', '~ git bisect run sh -c "! grep -q bug a.txt"', '@state', 'git bisect reset'] },
  { name: 'bisect run stops on exit code 128 or more', script: [...BUGGY, 'git bisect start HEAD HEAD~5', '~ git bisect run sh -c "exit 129"', '@state', '~ git bisect reset'] },
  { name: 'bisect run before start, and with an executable script', script: [...BUGGY, "printf 'grep -q bug a.txt && exit 1\\nexit 0\\n' > ../check.sh", 'chmod +x ../check.sh', 'git bisect start HEAD HEAD~5', '~ git bisect run ../check.sh', '@state'] },
  { name: 'shell exit codes for test scripts', script: [...START, '= grep -q one a.txt; echo $?', '= grep -q two a.txt; echo $?', '= ! grep -q two a.txt; echo $?', '= test -f a.txt && echo yes', '= [ -f b.txt ] || echo no', '= grep one a.txt', '= grep -c e a.txt', '= sh -c "exit 3"; echo $?', '= false || echo saved', '= true && echo fine', '= echo "a\\tb" "c\\"d"', "= printf 'x\\ny %s\\n' z"] },
)

// a small monorepo: files in the top folder, src (with a sub folder), docs and tests
const MONO = ['git init -q project', 'cd project', 'mkdir -p src/lib docs tests', 'echo "r" > readme.md', 'echo "s" > src/s.txt', 'echo "l" > src/lib/l.txt', 'echo "d" > docs/d.txt', 'echo "t" > tests/t.txt', 'git add .', 'git commit -q -m "First"']
scenarios.push(
  { name: 'sparse-checkout set, add, list and disable', script: [...MONO, '~ git sparse-checkout list', '~ git sparse-checkout add docs', 'git sparse-checkout set src', '@state', '= git sparse-checkout list', '= cat .git/info/sparse-checkout', '= git status', '= git config core.sparseCheckout', 'git sparse-checkout add docs', '@state', '= git sparse-checkout list', '= git ls-files -t', 'git sparse-checkout set src/lib', '@state', '= cat .git/info/sparse-checkout', '= git sparse-checkout list', 'git sparse-checkout disable', '@state', '= git status', '= git config core.sparseCheckout'] },
  { name: 'sparse-checkout init --cone keeps only the top folder', script: [...MONO, 'git sparse-checkout init --cone', '@state', '= cat .git/info/sparse-checkout', '= git status', '~ git sparse-checkout set readme.md', 'git sparse-checkout set ./docs/', '= git sparse-checkout list', '@state'] },
  { name: 'work inside a sparse checkout: commit, switch and merge', script: [...MONO, 'git switch -q -c tests-work', 'echo "t2" >> tests/t.txt', 'git commit -q -am "More tests"', 'git switch -q main', 'git sparse-checkout set src', 'git switch -q -c feature', 'echo "s2" >> src/s.txt', 'echo "n" > src/new.txt', 'git add .', '= git status --short', 'git commit -q -m "Src work"', '@state', 'git switch -q main', '@state', 'git merge -q --no-edit tests-work', '@state', 'git merge -q --no-edit feature', '@state', '= git status', '= git diff', '= git log --oneline --graph'] },
  { name: 'sparse checkout with reset --hard and rebase', script: [...MONO, 'git switch -q -c side', 'echo "t2" >> tests/t.txt', 'git commit -q -am "Tests"', 'git switch -q main', 'echo "s2" >> src/s.txt', 'git commit -q -am "Src"', 'git sparse-checkout set src', 'git switch -q side', '@state', 'git rebase -q main', '@state', 'git reset -q --hard HEAD~1', '@state', 'git sparse-checkout reapply', '@state'] },
)

// FORK with rerere on, and one merge conflict already resolved and committed (so it is recorded)
const RERERE = [...FORK, 'git config rerere.enabled true', 'git merge feature', 'echo "both" > a.txt', 'git add a.txt', 'git commit -q', 'git reset -q --hard HEAD~1']
scenarios.push(
  { name: 'rerere records a resolution and reuses it in the next merge', script: [...FORK, 'git config rerere.enabled true', '= git merge feature', '= git rerere status', '= git rerere diff', 'echo "both" > a.txt', '= git rerere diff', 'git add a.txt', '= git commit', 'git reset -q --hard HEAD~1', '= git merge feature', '= cat a.txt', '@state', '= git status --short', '= git rerere status', 'git add a.txt', 'git commit -q', '@state'] },
  { name: 'rerere reuses a resolution in rebase and cherry-pick', script: [...RERERE, 'git cherry-pick feature', '= cat a.txt', '@state', 'git cherry-pick --abort', 'git switch -q feature', '~ git rebase main', '= cat a.txt', '@state', 'git add a.txt', 'git rebase --continue', '@state'] },
  { name: 'rerere off by default, autoUpdate stages, forget', script: [...FORK, 'git merge feature', '= git rerere status', 'git merge --abort', 'git config rerere.enabled true', 'git config rerere.autoUpdate true', 'git merge feature', 'echo "both" > a.txt', 'git add a.txt', 'git commit -q', 'git reset -q --hard HEAD~1', '= git merge feature', '@state', '= git status --short', '= git rerere forget a.txt', '= git rerere status', '= git commit', '@state'] },
)

// small ones: show --stat, branch --list, update-ref and its reflog, log -L
const LINES = ['git init -q project', 'cd project', "printf 'a\\nb\\nc\\nd\\ne\\n' > f.txt", 'echo "x" > o.txt', 'git add .', 'git commit -q -m "One"', "printf 'a\\nB\\nc\\nd\\ne\\n' > f.txt", 'git commit -q -am "Two"', 'echo "y" >> o.txt', 'git commit -q -am "Other"', "printf 'a\\nB\\nc\\nD\\ne\\nf\\n' > f.txt", 'git commit -q -am "Three"', "printf 'z\\na\\nB\\nC\\nD\\ne\\nf\\n' > f.txt", 'git commit -q -am "Four"']
scenarios.push(
  { name: 'show --stat and branch --list with a pattern', script: [...SPLIT, '= git show --stat', '= git show --stat feature', 'git branch fix/a', 'git branch fix/b', '= git branch --list "fix/*"', '= git branch --list "m*" "f*"', '= git branch -l "nope*"', '= git branch --list'] },
  { name: 'update-ref moves a branch and writes the reflog', script: [...START, 'echo "2" >> a.txt', 'git commit -q -am "Two"', 'git update-ref refs/heads/main HEAD~1', '@state', 'git update-ref -m "move back" refs/heads/main HEAD@{1}', '@state', '= git log --oneline', 'git update-ref refs/heads/side HEAD~1', '= git branch', 'git update-ref -d refs/heads/side', '= git branch'], finally: ['git reflog -3'] },
  { name: 'ORIG_HEAD after reset, merge and rebase', script: [...SPLIT, 'git reset -q --hard HEAD~1', '= git rev-parse ORIG_HEAD', 'git reset -q --hard ORIG_HEAD', '= git log --oneline', 'git merge -q --no-edit feature', '= git log --oneline -1 ORIG_HEAD', 'git reset -q --hard ORIG_HEAD', '@state', 'git switch -q feature', 'git rebase -q main', '= git log --oneline -1 ORIG_HEAD'] },
  { name: 'force-with-lease refuses to overwrite work it has not seen', repos: ['project', 'other'], script: [...REMOTE, 'cd ..', 'git clone -q https://github.com/me/proj other', 'cd other', 'echo "sam" > sam.txt', 'git add sam.txt', 'git commit -q -m "Sam"', 'git push -q', 'cd ../project', 'git commit -q --amend -m "Rewritten"', '~ git push --force-with-lease', '@state', 'git fetch -q', 'git push -q --force-with-lease', '@state'] },
  { name: 'log -L follows a range of lines back', script: [...LINES, '= git log -L 3,4:f.txt', '= git log --oneline -L 1,2:f.txt', '= git log --oneline -L 2,2:f.txt', '= git log --oneline -L 2,+2:f.txt', '= git log --oneline -L 6:f.txt', '~ git log -L 9,10:f.txt'] },
)
scenarios.push(
  { name: 'the stash is shared by all worktrees', repos: ['project', 'hotfix'], script: [...WT, 'echo "wip" >> a.txt', 'git stash -q', 'cd ../hotfix', '= git stash list', 'git stash pop -q', '@state', '= git status --short', 'cd ../project', '= git stash list'] },
)
