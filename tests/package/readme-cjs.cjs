// README "Quick Start": the CommonJS default export is the detector instance.
const assert = require('node:assert/strict');
const env = require('@oxog/environment-detector');
const {
  EnvironmentDetector,
  BasePlugin,
  BaseDetector,
  VERSION,
} = require('@oxog/environment-detector');
const plugins = require('@oxog/environment-detector/plugins');

for (const flag of [
  'isWindows',
  'isMacOS',
  'isLinux',
  'isWSL',
  'isDocker',
  'isKubernetes',
  'isContainer',
  'isCI',
  'isCloud',
  'isServerless',
  'isElevated',
  'isRoot',
  'isAdmin',
]) {
  assert.equal(typeof env[flag], 'boolean', `env.${flag}`);
}
const info = env.getEnvironmentInfo();
assert.equal(typeof info.os.type, 'string');
assert.equal(env.default, env, 'require(...).default is the same instance');
assert.ok(env instanceof EnvironmentDetector);
assert.equal(typeof BaseDetector, 'function');
assert.equal(VERSION, require('@oxog/environment-detector/package.json').version);
// ./plugins shares the main entry's classes (one plugin manager per process)
assert.equal(plugins.BasePlugin, BasePlugin);
assert.equal(plugins.PluginManagerImpl.getInstance(), env.PluginManagerImpl.getInstance());
console.log('CJS README ok');
