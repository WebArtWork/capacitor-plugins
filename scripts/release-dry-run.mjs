// Shows what the next release would publish, without publishing. CI runs it after `npm run changeset:version`
// has applied the pending changesets and the packages are built.
//
// For each package whose version is not on npm yet, `npm publish --dry-run` packs it and runs npm's publish
// checks, so a broken `files` list or package.json fails the pull request instead of the release. Packages
// whose version is already on npm are skipped: the release skips them too, and npm refuses a dry run over a
// published version.
//
//   node scripts/release-dry-run.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (args, cwd) =>
  execFileSync(npm, args, {
    cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

function isPublished(name, version) {
  try {
    return run(['view', `${name}@${version}`, 'version']).trim() === version;
  } catch {
    // npm view fails for a package that was never published.
    return false;
  }
}

let failed = false;
const packages = readdirSync('packages', { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => join('packages', entry.name))
  .filter(dir => existsSync(join(dir, 'package.json')));

for (const dir of packages) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  if (pkg.private) {
    continue;
  }
  const label = `${pkg.name}@${pkg.version}`;
  if (isPublished(pkg.name, pkg.version)) {
    console.log(`${label}: already on npm, not released`);
    continue;
  }
  if (!existsSync(join(dir, 'dist'))) {
    console.error(`${label}: dist/ is missing; build the packages first`);
    failed = true;
    continue;
  }
  try {
    // --ignore-scripts: the packages are already built, and prepublishOnly would build them again.
    const output = run(
      ['publish', '--dry-run', '--ignore-scripts', '--provenance=false'],
      dir,
    );
    console.log(`${label}: would be published`);
    console.log(output);
  } catch (error) {
    console.error(`${label}: npm publish --dry-run failed`);
    console.error(String(error.stderr || error.message));
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}
