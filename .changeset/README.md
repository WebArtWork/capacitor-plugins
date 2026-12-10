# Changesets

Every pull request that changes a package adds one file here with `npm run changeset`: the packages it
changes, the bump (`major`, `minor` or `patch`) and one line for the changelog. On `master`, the release
workflow collects them into the "chore(release): publish" pull request. See
[changesets](https://github.com/changesets/changesets).
