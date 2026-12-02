// Runs the installed `environment-detector` bin.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { version } = createRequire(import.meta.url)('@oxog/environment-detector/package.json');
const bin = join(
  process.cwd(),
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'environment-detector.cmd' : 'environment-detector',
);
const run = (args, env = {}) =>
  spawnSync(bin, args, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, ...env },
  });

let r = run(['--version']);
assert.equal(r.status, 0, r.stderr);
assert.equal(r.stdout.trim(), version);

r = run(['--help']);
assert.equal(r.status, 0, r.stderr);
assert.match(r.stdout, /Usage: environment-detector/);

r = run(['--check', 'ci'], { CI: 'true' });
assert.equal(r.status, 0, r.stderr);
assert.equal(r.stdout.trim(), 'true');

r = run(['--json']);
assert.equal(r.status, 0, r.stderr);
assert.equal(typeof JSON.parse(r.stdout).os.type, 'string');

r = run(['--bogus']);
assert.equal(r.status, 1);
assert.match(r.stderr, /Unknown option: --bogus/);

// --plugin loads ESM and CommonJS plugin files and reports their detectors
writeFileSync(
  'plugin-esm.mjs',
  "export default { name: 'esm-plugin', version: '1.0.0', detectors: [{ name: 'esm', detect: () => 'yes' }], install(c) { this.detectors.forEach((d) => c.registerDetector(d)); } };\n",
);
writeFileSync(
  'plugin-cjs.cjs',
  "module.exports = { name: 'cjs-plugin', version: '1.0.0', detectors: [{ name: 'cjs', detect: async () => 42 }], install(c) { this.detectors.forEach((d) => c.registerDetector(d)); } };\n",
);
r = run(['--plugin', 'plugin-esm.mjs', '--plugin', 'plugin-cjs.cjs', '--json']);
assert.equal(r.status, 0, r.stderr);
assert.deepEqual(JSON.parse(r.stdout).plugins, { esm: 'yes', cjs: 42 });
console.log('bin ok');
