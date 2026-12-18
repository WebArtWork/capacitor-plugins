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

## From pull request to release

Every change reaches npm the same way. Apps that use a plugin then find each change in the package's
`CHANGELOG.md` and in its GitHub Release, with a link to the pull request that made it.

1. **Branch** from `master` (`fix/<package>-<topic>`, `feat/<package>-<topic>`).
2. **Change and test.** `npm run build`, `npm run lint`, `npm run verify:android`; iOS builds in CI on our Mac.
3. **Add a changeset:** `npm run changeset`, pick the packages and the bump, write the summary (see below), and
   commit the file in `.changeset/` with the change. A pull request that releases nothing but touches package
   files gets `npx changeset --empty`.
4. **Open the pull request** and fill in the template: what changes for apps, packages, platforms, migration,
   testing. The title is a conventional commit (`fix(example): ...`).
5. **CI** builds the affected packages on Android, iOS and web, lints them, checks that a changeset is there
   and shows it in the run summary. pkg.pr.new publishes preview packages an app can try before the release,
   and a release dry run runs npm's publish checks on every package the release would publish.
6. **Review and merge** (squash). Codex reviews every pull request; a developer approves and merges. The
   changesets wait on `master`.
7. **Release pull request.** The Release workflow opens or updates "chore(release): publish". It bumps the
   versions and writes each package's `CHANGELOG.md`, every entry with its pull request link and author.
8. **Release.** Merging the release pull request publishes the packages to npm (trusted publishing, with
   provenance), tags them (`@wawjs/capacitor-example@9.1.0`) and creates a GitHub Release per package.

### Writing the summary

The summary is the changelog entry app developers read:

- Say what changes for the app in one or two sentences, platform first when only one is affected:
  `Android: getToken(...) no longer rejects when the network is metered.`
- Name options, methods and error codes in backticks, and say what apps must do, if anything.
- Leave out internal details (class names, refactors) unless they matter to apps.

The changelog adds the pull request link and the author by itself.

## Versions

The major version of every package is the Capacitor major it supports: packages start at `9.0.0` for
Capacitor 9. When Capacitor releases a new major, all packages are updated and released together as that
major (`10.0.0` for Capacitor 10), with the changes described in each package's `BREAKING.md`. Between
Capacitor majors there are no breaking releases; `major` changesets are used only for the Capacitor
upgrade.

## Publishing

Only the release pull request publishes. The [`files`](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#files)
array in `packages/<package>/package.json` decides what is published; update it when you add or move files.

A new package's first version is published by hand (npm only allows trusted publishing on a package that
exists). Its trusted publisher is then set to this repository and `release.yml`.
