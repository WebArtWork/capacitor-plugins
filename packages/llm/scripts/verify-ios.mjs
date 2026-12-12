// Builds the Swift package for iOS and runs its XCTest suite on the first available iPhone simulator.
//
// Every build product goes under build/ in this package. -derivedDataPath alone is not enough: a Mac
// with a custom build location in Xcode's settings still writes products and intermediates to that
// shared place, where another project's Capacitor module breaks this build. SYMROOT and OBJROOT on the
// command line win over that setting.
//
// -packageAuthorizationProvider netrc: by default SwiftPM looks in the login keychain for a password
// of the host before it downloads a binary target. When the keychain holds a github.com password (git
// keeps one there), macOS waits for someone to approve that on screen, and a CI job on the Mac hangs
// (it happened with SQLCipher in the sqlite package). netrc skips the keychain; downloads are public.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const scheme = 'WawjsCapacitorLlm';
const build = resolve('build');
const privatePaths = [
  '-derivedDataPath',
  resolve(build, 'DerivedData'),
  `SYMROOT=${resolve(build, 'Products')}`,
  `OBJROOT=${resolve(build, 'Intermediates')}`,
  '-packageAuthorizationProvider',
  'netrc',
];

function xcodebuild(args) {
  execFileSync('xcodebuild', [...args, ...privatePaths], { stdio: 'inherit' });
}

xcodebuild([
  'build',
  '-scheme',
  scheme,
  '-destination',
  'generic/platform=iOS',
]);

const devices = JSON.parse(
  execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], {
    encoding: 'utf8',
  }),
);
const iphone = Object.entries(devices.devices)
  .filter(([runtime]) => runtime.includes('iOS'))
  .sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true }))
  .flatMap(([, list]) => list)
  .find(device => device.name.startsWith('iPhone'));
if (!iphone) {
  throw new Error('No iPhone simulator is available.');
}
console.log(`Testing on ${iphone.name} (${iphone.udid})`);
xcodebuild(['test', '-scheme', scheme, '-destination', `id=${iphone.udid}`]);
