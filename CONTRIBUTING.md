# Contributing to vigilia

Thanks for your interest. Small, focused changes are the easiest to review.

## Flow

1. Open an issue first for anything larger than a small fix, so the approach can be agreed.
2. Create a branch from `master`: `feature/<short-name>` or `fix/<short-name>`.
3. Make the change with tests, and update the README or docs if behavior changes.
4. Open a pull request against `master`. It needs the CI checks green before it can merge.

## Run the checks locally

```sh
for f in web/js/*.js; do node --check "$f"; done
python -m unittest discover -s tests
node --test tests/js/*.test.js
```

Enable the versioned git hooks once per clone. They scan staged files for secrets and run a quick build check before each commit:

```sh
git config core.hooksPath .githooks
```

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`. Keep the subject under about 72 characters and say why in the body when it is not obvious.

## Reporting problems

Bugs and ideas go in [issues](https://github.com/Lantieridev/vigilia/issues). Security problems go through the private process in [SECURITY.md](SECURITY.md).

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
