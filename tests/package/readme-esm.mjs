// README "TypeScript Usage" and plugin example, run as native ESM.
import assert from 'node:assert/strict';
import env, {
  EnvironmentDetector,
  BaseDetector,
  BasePlugin,
  PluginManagerImpl,
  VERSION,
} from '@oxog/environment-detector';
import * as plugins from '@oxog/environment-detector/plugins';
import { createRequire } from 'node:module';

assert.ok(env instanceof EnvironmentDetector);
assert.equal(typeof env.isContainer, 'boolean');
assert.equal(
  VERSION,
  createRequire(import.meta.url)('@oxog/environment-detector/package.json').version,
);
assert.equal(plugins.BasePlugin, BasePlugin);
assert.equal(plugins.PluginManagerImpl, PluginManagerImpl);

class CustomDetector extends BaseDetector {
  name = 'custom';
  performDetection() {
    return { isCustom: process.env.CUSTOM_ENV === 'true' };
  }
}
class CustomPlugin extends BasePlugin {
  name = 'custom-plugin';
  version = '1.0.0';
  detectors = [new CustomDetector({ cache: false })];
}

process.env.CUSTOM_ENV = 'true';
const detector = new EnvironmentDetector({ cache: true, cacheTimeout: 30000 });
await detector.use(new CustomPlugin());
assert.deepEqual(await detector.getPluginResults(), { custom: { isCustom: true } });
assert.deepEqual(detector.getPluginDetector('custom').detect(), { isCustom: true });
await detector.removePlugin('custom-plugin');

const async = new EnvironmentDetector({ async: true });
const info = await async.getEnvironmentInfoAsync();
assert.equal(typeof info.ci.isCI, 'boolean');
console.log('ESM README ok');
