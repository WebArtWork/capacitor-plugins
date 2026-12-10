// Runs the XCTest suite of the Swift package on the first available iPhone simulator.
import { execFileSync } from 'node:child_process';

const scheme = 'WawjsCapacitorSqlite';
const devices = JSON.parse(execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], { encoding: 'utf8' }));
const iphone = Object.entries(devices.devices)
  .filter(([runtime]) => runtime.includes('iOS'))
  .sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true }))
  .flatMap(([, list]) => list)
  .find(device => device.name.startsWith('iPhone'));
if (!iphone) {
  throw new Error('No iPhone simulator is available.');
}
console.log(`Testing on ${iphone.name} (${iphone.udid})`);
execFileSync(
  'xcodebuild',
  ['test', '-scheme', scheme, '-destination', `id=${iphone.udid}`, '-derivedDataPath', 'build/DerivedData'],
  { stdio: 'inherit' },
);
