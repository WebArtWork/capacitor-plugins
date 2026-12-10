# Contributing

## Local setup

1. Fork and clone the repository.
2. Install the dependencies (Node.js 24):

   ```shell
   npm install
   ```

3. For Android: JDK 21 and the Android SDK. For iOS: macOS with Xcode, CocoaPods, and SwiftLint
   (`brew install swiftlint`).

## Scripts

Run them from the repository root. Turborepo runs the same script in every package; the `affected:`
variants run it only in the packages changed since the base branch.

- `npm run build`: build the web assets of every package and generate the API docs in each README with
  [`@capacitor/docgen`](https://github.com/ionic-team/capacitor-docgen). TypeScript in
  `packages/<package>/src/` compiles to ESM in `dist/esm/`, and Rollup bundles `dist/plugin.js` for apps
  without a bundler.
- `npm run verify`: build and check the web, Android and iOS projects, as CI does.
- `npm run lint` / `npm run fmt`: check formatting and code quality with ESLint, Prettier and SwiftLint,
  or fix what can be fixed.
- `npm run swiftlint`: lint the Swift code of every package in one run.

## Changesets

Every pull request that changes a package adds a changeset:

```shell
npm run changeset
```

Pick the packages, the bump (`major` for breaking changes, `minor` for features, `patch` for fixes) and
write one line for the changelog. Breaking changes are also described in the package's `BREAKING.md`.

## Publishing

Packages are published by GitHub Actions with the [changesets action](https://github.com/changesets/action).
Changesets merged into `master` collect into one "chore(release): publish" pull request with the new versions
and changelogs. Merging it publishes the packages to npm through trusted publishing (OIDC, with
provenance) and creates the tags and GitHub releases.

The [`files`](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#files) array in
`packages/<package>/package.json` decides what is published. Update it when you add or move files.
