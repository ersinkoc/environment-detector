import { appendFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

// CommonJS consumers get the default detector instance as `module.exports`, so
// `require('@oxog/environment-detector').isDocker` works as documented. The named
// exports (and `default`) are copied onto it for `require(...).EnvironmentDetector`
// and for TypeScript/Babel interop (`__esModule` + `default`).
// It is appended after the build because the CJS chunk-splitting output assigns
// `exports.*` after any tsup `footer`.
const cjsDefaultExport = `
(function () {
  var named = module.exports;
  var env = named && named.default;
  if (!env || typeof named.EnvironmentDetector !== 'function' || !(env instanceof named.EnvironmentDetector)) return;
  Object.keys(named).forEach(function (key) { env[key] = named[key]; });
  Object.defineProperty(env, '__esModule', { value: true });
  module.exports = env;
})();
`;

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      'plugins/index': 'src/plugins/index.ts',
    },
    format: ['cjs', 'esm'],
    target: 'node16',
    platform: 'node',
    dts: true,
    // One shared copy of the plugin manager / cache singletons for both entry points.
    splitting: true,
    sourcemap: false,
    clean: true,
    treeshake: true,
    onSuccess: async () => {
      appendFileSync('dist/index.js', cjsDefaultExport);
    },
  },
  {
    entry: { cli: 'src/cli/index.ts' },
    format: ['cjs'],
    target: 'node16',
    platform: 'node',
    sourcemap: false,
    clean: false,
  },
]);
