/**
 * README examples, verbatim. Every ```typescript / ```javascript block of README.md is
 * reproduced below between `README` markers (imports and `require()` of the package
 * omitted: they are hoisted to the top of this file and point at the package source)
 * and run. Names the examples take for granted (`plugin`, `name`) are declared just
 * before each block.
 *
 * The host is faked at the package's own seams, so the results do not depend on the
 * machine running the tests: `process.env` starts empty, `fs` is a virtual tree
 * (tests/helpers/virtual-fs), `os` reports a fixed Linux x64 host, `child_process`
 * answers `groups`, and the process has a fixed uid/gid and Node.js version.
 *
 * The drift guard at the bottom fails when the README changes without this file, and
 * checks that every name a README block imports is exported by the entry it is
 * imported from.
 */
/* eslint-disable @typescript-eslint/no-unused-expressions, @typescript-eslint/no-floating-promises -- README examples log results and list getters and methods as bare expressions */
import { resolve } from 'node:path';
import type * as fs from 'fs';
import type * as os from 'os';
import type * as childProcess from 'child_process';
import env, {
  EnvironmentDetector,
  BasePlugin,
  BaseDetector,
  type EnvironmentInfo,
} from '../../src/index';
import type { EnvironmentInfo as PackageEnvironmentInfo } from '../../src/index';
import { DEFAULT_CACHE_TIMEOUT } from '../../src/core/constants';
import { useIsolatedEnv } from '../helpers/env';
import { useVirtualFs } from '../helpers/virtual-fs';

vi.mock('fs', async (importOriginal) =>
  (await import('../helpers/virtual-fs')).virtualFsModule(await importOriginal<typeof fs>()),
);
vi.mock('os', async (importOriginal) => ({
  ...(await importOriginal<typeof os>()),
  platform: vi.fn(() => 'linux'),
  release: vi.fn(() => '6.8.0-45-generic'),
  version: vi.fn(() => '#45-Ubuntu SMP PREEMPT_DYNAMIC'),
  arch: vi.fn(() => 'x64'),
  userInfo: vi.fn(() => ({ username: 'dev', uid: 1000, gid: 1000, shell: '/bin/sh', homedir: '/home/dev' })),
}));
vi.mock('child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof childProcess>()),
  execSync: vi.fn((command: string) => {
    if (command === 'groups') return 'dev users\n';
    throw new Error(`unexpected command: ${command}`);
  }),
}));

const setEnv = useIsolatedEnv();
const setFs = useVirtualFs();
const realVersion = process.version;

beforeEach(() => {
  vi.spyOn(process, 'getuid').mockReturnValue(1000);
  vi.spyOn(process, 'getgid').mockReturnValue(1000);
  Object.defineProperty(process, 'version', { value: 'v20.11.1', configurable: true });
  env.clearCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(process, 'version', { value: realVersion, configurable: true });
  env.clearCache();
});

function captureLogs(): unknown[][] {
  const logs: unknown[][] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    logs.push(args);
  });
  return logs;
}

/** The faked host as the README's EnvironmentInfo describes it (no container, CI or cloud). */
const HOST: EnvironmentInfo = {
  os: {
    platform: 'linux',
    type: 'linux',
    version: '#45-Ubuntu SMP PREEMPT_DYNAMIC',
    release: '6.8.0-45-generic',
    arch: 'x64',
    isWindows: false,
    isMacOS: false,
    isLinux: true,
  },
  container: {
    isContainer: false,
    isDocker: false,
    isPodman: false,
    isWSL: false,
    isKubernetes: false,
  },
  ci: { isCI: false },
  cloud: { isCloud: false, isServerless: false },
  node: { version: 'v20.11.1', major: 20, minor: 11, patch: 1, arch: 'x64', platform: 'linux' },
  privileges: { isElevated: false, isRoot: false, isAdmin: false, uid: 1000, gid: 1000, username: 'dev' },
  mode: 'development',
};

describe('README examples', () => {
  it('Quick Start (in Docker, on GitHub Actions)', () => {
    setFs({ '/.dockerenv': '' });
    setEnv({ GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request', NODE_ENV: 'test' });
    const logs = captureLogs();
    // README:begin
    // Simple boolean checks
    console.log(env.isWindows);    // true/false
    console.log(env.isDocker);     // true/false
    console.log(env.isWSL);        // true/false
    console.log(env.isCI);         // true/false

    // Get detailed information
    const info = env.getEnvironmentInfo();
    console.log(info);
    // README:end
    expect(logs.slice(0, 4)).toEqual([[false], [true], [false], [true]]);
    expect(logs[4]).toEqual([info]);
    expect(info).toMatchObject({
      os: HOST.os,
      container: { isContainer: true, isDocker: true, isWSL: false, containerType: 'docker' },
      ci: { isCI: true, provider: 'github-actions', isPR: true },
      cloud: HOST.cloud,
      node: HOST.node,
      privileges: HOST.privileges,
      mode: 'test',
    });
  });

  it('Quick Start (a plain Linux host)', () => {
    const logs = captureLogs();
    console.log(env.isWindows);
    console.log(env.isDocker);
    console.log(env.isWSL);
    console.log(env.isCI);
    expect(logs).toEqual([[false], [false], [false], [false]]);
    expect(env.getEnvironmentInfo()).toEqual(HOST);
  });

  it('TypeScript Usage', () => {
    const logs = captureLogs();
    const run = () => {
      // README:begin
      // Use default instance
      if (env.isContainer) {
        console.log(`Running in ${env.isDocker ? 'Docker' : 'other container'}`);
      }

      // Create custom instance with options
      const detector = new EnvironmentDetector({
        cache: true,
        cacheTimeout: 30000
      });

      const info: EnvironmentInfo = detector.getEnvironmentInfo();
      // README:end
      return info;
    };
    expect(run()).toEqual(HOST);
    expect(logs).toEqual([]);

    env.clearCache();
    setFs({ '/.dockerenv': '' });
    expect(run().container.containerType).toBe('docker');

    env.clearCache();
    setFs({ '/run/.containerenv': '' });
    setEnv({ container: 'podman' });
    expect(run().container.containerType).toBe('podman');

    expect(logs).toEqual([['Running in Docker'], ['Running in other container']]);
  });

  it('API Reference: Default Instance', async () => {
    class ReadmePlugin extends BasePlugin {
      public readonly name = 'readme-plugin';
      public readonly version = '1.0.0';
      public readonly detectors = [
        new (class extends BaseDetector<string> {
          public readonly name = 'readme-plugin';
          protected performDetection(): string {
            return 'ok';
          }
        })(),
      ];
    }
    const plugin = new ReadmePlugin();
    const name = plugin.name;
    const use = vi.spyOn(env, 'use');
    const removePlugin = vi.spyOn(env, 'removePlugin');
    // README:begin
    // Boolean getters
    env.isWindows      // Windows OS
    env.isMacOS        // macOS
    env.isLinux        // Linux
    env.isWSL          // Windows Subsystem for Linux
    env.isDocker       // Docker container
    env.isPodman       // Podman container
    env.isKubernetes   // Kubernetes pod
    env.isContainer    // Any container environment
    env.isCI           // CI/CD environment
    env.isCloud        // Cloud platform
    env.isServerless   // Serverless environment
    env.isElevated     // Running elevated (Unix: effective UID 0; Windows: elevated process)
    env.isRoot         // Root user (real UID 0)
    env.isAdmin        // Administrator (Unix: root or sudo/wheel/admin/root group member)

    // Methods
    env.getEnvironmentInfo()      // Get complete info object
    env.getEnvironmentInfoAsync() // Async version
    env.clearCache()              // Clear detection cache
    env.enableCache()             // Enable caching
    env.disableCache()            // Disable caching
    env.reset()                   // Reset all detectors

    // Plugins
    await env.use(plugin)         // Install a plugin (plugins are shared process-wide)
    await env.removePlugin(name)  // Uninstall it
    env.getPlugins()              // Installed plugins
    env.getPluginDetector(name)   // A detector registered by a plugin
    await env.getPluginResults()  // { [detectorName]: result } for all plugin detectors
    // README:end
    env.enableCache();
    expect(use).toHaveBeenCalledWith(plugin);
    expect(removePlugin).toHaveBeenCalledWith(name);
    expect(env.getPlugins()).toEqual([]);

    // The getters on the faked host
    const getters = {
      isWindows: env.isWindows,
      isMacOS: env.isMacOS,
      isLinux: env.isLinux,
      isWSL: env.isWSL,
      isDocker: env.isDocker,
      isPodman: env.isPodman,
      isKubernetes: env.isKubernetes,
      isContainer: env.isContainer,
      isCI: env.isCI,
      isCloud: env.isCloud,
      isServerless: env.isServerless,
      isElevated: env.isElevated,
      isRoot: env.isRoot,
      isAdmin: env.isAdmin,
    };
    expect(getters).toEqual({
      isWindows: false,
      isMacOS: false,
      isLinux: true,
      isWSL: false,
      isDocker: false,
      isPodman: false,
      isKubernetes: false,
      isContainer: false,
      isCI: false,
      isCloud: false,
      isServerless: false,
      isElevated: false,
      isRoot: false,
      isAdmin: false,
    });
    await expect(env.getEnvironmentInfoAsync()).resolves.toEqual(HOST);

    // The plugin methods while the plugin is installed
    await env.use(plugin);
    try {
      expect(env.getPlugins()).toEqual([plugin]);
      expect(env.getPluginDetector(name)).toBe(plugin.detectors[0]);
      await expect(env.getPluginResults()).resolves.toEqual({ 'readme-plugin': 'ok' });
    } finally {
      await env.removePlugin(name);
    }
    expect(env.getPluginDetector(name)).toBeUndefined();
    await expect(env.getPluginResults()).resolves.toEqual({});
  });

  it('API Reference: privileges (root, admin group)', () => {
    vi.spyOn(process, 'getuid').mockReturnValue(0);
    vi.spyOn(process, 'geteuid').mockReturnValue(0);
    expect([env.isRoot, env.isAdmin, env.isElevated]).toEqual([true, true, true]);
  });

  it('API Reference: caching (the prose after the Default Instance block)', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    expect(env.isCI).toBe(false);
    setEnv({ CI: 'true' });
    // Cached: process.env changes are not seen ...
    expect(env.isCI).toBe(false);
    // ... until clearCache()
    env.clearCache();
    expect(env.isCI).toBe(true);

    // Results are cached for cacheTimeout ms (default 60 s) ...
    expect(DEFAULT_CACHE_TIMEOUT).toBe(60_000);
    delete process.env['CI'];
    now.mockReturnValue(1_000_000 + 60_000);
    expect(env.isCI).toBe(true);
    now.mockReturnValue(1_000_000 + 60_001);
    expect(env.isCI).toBe(false);

    // ... and an instance only accepts cached results younger than its own cacheTimeout
    setEnv({ CI: 'true' });
    const short = new EnvironmentDetector({ cacheTimeout: 1_000 });
    now.mockReturnValue(1_000_000 + 60_001 + 1_000);
    expect(short.isCI).toBe(false); // the entry written above is 1 s old
    now.mockReturnValue(1_000_000 + 60_001 + 1_001);
    expect(short.isCI).toBe(true);
  });

  it('EnvironmentInfo Object', () => {
    // README:begin
    interface EnvironmentInfo {
      os: {
        platform: NodeJS.Platform;
        type: 'windows' | 'macos' | 'linux' | 'unknown';
        version: string;
        release: string;
        arch: string;
        isWindows: boolean;
        isMacOS: boolean;
        isLinux: boolean;
      };

      container: {
        isContainer: boolean;
        isDocker: boolean;
        isPodman?: boolean; // always set by the detector
        isWSL: boolean;
        isKubernetes: boolean;
        containerType?: string;
        wslVersion?: number;
        wslDistro?: string;
      };

      ci: {
        isCI: boolean;
        name?: string;
        provider?: string;
        isPR?: boolean;
      };

      cloud: {
        isCloud: boolean;
        provider?: string;
        isServerless: boolean;
        functionName?: string;
        region?: string;
      };

      node: {
        version: string;
        major: number;
        minor: number;
        patch: number;
        arch: string;
        platform: NodeJS.Platform;
      };

      privileges: {
        isElevated: boolean;
        isRoot: boolean;
        isAdmin: boolean;
        uid?: number;
        gid?: number;
        username?: string;
      };

      mode: 'development' | 'production' | 'test' | 'staging';
    }
    // README:end
    type Package = PackageEnvironmentInfo;
    // Every EnvironmentInfo the package returns has the documented shape (the README
    // writes the provider and containerType unions as `string`) ...
    expectTypeOf<Package>().toExtend<EnvironmentInfo>();
    // ... with the same keys at every level
    expectTypeOf<keyof Package>().toEqualTypeOf<keyof EnvironmentInfo>();
    expectTypeOf<keyof Package['os']>().toEqualTypeOf<keyof EnvironmentInfo['os']>();
    expectTypeOf<keyof Package['container']>().toEqualTypeOf<keyof EnvironmentInfo['container']>();
    expectTypeOf<keyof Package['ci']>().toEqualTypeOf<keyof EnvironmentInfo['ci']>();
    expectTypeOf<keyof Package['cloud']>().toEqualTypeOf<keyof EnvironmentInfo['cloud']>();
    expectTypeOf<keyof Package['node']>().toEqualTypeOf<keyof EnvironmentInfo['node']>();
    expectTypeOf<keyof Package['privileges']>().toEqualTypeOf<
      keyof EnvironmentInfo['privileges']
    >();
    expectTypeOf<Package['mode']>().toEqualTypeOf<EnvironmentInfo['mode']>();
    // "isPodman: always set by the detector"
    setFs({ '/run/.containerenv': '' });
    setEnv({ container: 'podman' });
    expect(env.getEnvironmentInfo().container.isPodman).toBe(true);
    env.clearCache();
    setFs({});
    delete process.env['container'];
    expect(env.getEnvironmentInfo().container.isPodman).toBe(false);
  });

  it('Custom Instance', () => {
    // README:begin
    const detector = new EnvironmentDetector({
      cache: true,           // Enable caching (default: true)
      cacheTimeout: 60000,   // Cache timeout in ms (default: 60000)
      async: false           // Enable async mode (default: false)
    });
    // README:end
    expect(detector.getEnvironmentInfo()).toEqual(HOST);
    expect(new EnvironmentDetector().getEnvironmentInfo()).toEqual(HOST);
    expect(DEFAULT_CACHE_TIMEOUT).toBe(60000);
    // async mode: the sync API throws, getEnvironmentInfoAsync() works
    const asyncDetector = new EnvironmentDetector({ async: true });
    expect(() => asyncDetector.isLinux).toThrow(/async mode/);
    return expect(asyncDetector.getEnvironmentInfoAsync()).resolves.toEqual(HOST);
  });

  it('Plugin System', async () => {
    setEnv({ CUSTOM_ENV: 'true' });
    try {
      // README:begin
      class CustomDetector extends BaseDetector<{ isCustom: boolean }> {
        public readonly name = 'custom';

        protected performDetection() {
          return { isCustom: process.env['CUSTOM_ENV'] === 'true' };
        }
      }

      class CustomPlugin extends BasePlugin {
        public readonly name = 'custom-plugin';
        public readonly version = '1.0.0';
        public readonly detectors = [new CustomDetector()];
      }

      // Use the plugin
      const detector = new EnvironmentDetector();
      await detector.use(new CustomPlugin());

      detector.getPluginDetector('custom')?.detect(); // { isCustom: true | false }
      await detector.getPluginResults();              // { custom: { isCustom: ... } }
      // README:end
      expect(detector.getPluginDetector('custom')?.detect()).toEqual({ isCustom: true });
      await expect(detector.getPluginResults()).resolves.toEqual({ custom: { isCustom: true } });
      // Plugins are shared process-wide: the default instance sees it too
      expect(env.getPlugins().map((p) => p.name)).toEqual(['custom-plugin']);
    } finally {
      await env.removePlugin('custom-plugin');
    }
  });

  it('Migration Guide (the "After" lines; the blocks are fragments, see the drift guard)', () => {
    setEnv({ WSL_DISTRO_NAME: 'Ubuntu' });
    setFs({ '/proc/version': 'Linux version 5.15.153.1-microsoft-standard-WSL2' });
    expect(env.isWSL).toBe(true);
    expect(env.isDocker).toBe(false);
    env.clearCache();
    setEnv({ GITLAB_CI: 'true' });
    const info = env.getEnvironmentInfo();
    expect(info.ci.isCI).toBe(true);
    expect(info.ci.name).toBe('GitLab CI');
  });
});

describe('README drift guard', () => {
  // `fs` is the virtual tree in this file: read README.md and this file with the real one
  let readme = '';
  let source = '';
  let blocks: string[] = [];
  beforeAll(async () => {
    const { readFileSync } = await vi.importActual<typeof fs>('fs');
    readme = readFileSync(resolve(process.cwd(), 'README.md'), 'utf8');
    source = readFileSync(resolve(process.cwd(), 'tests/readme/readme-examples.test.ts'), 'utf8');
    blocks = [...readme.matchAll(/```(?:typescript|ts|tsx|js|javascript)\n([\s\S]*?)```/g)].map(
      (m) => m[1]!,
    );
  });
  /** Lines that load the package (they are hoisted to the top of this file). */
  const isImport = (line: string) =>
    line.startsWith('import ') ||
    /^const env = require\('@oxog\/environment-detector'\);\s*$/.test(line);
  const normalize = (text: string) =>
    text
      .split('\n')
      .filter((line) => !isImport(line))
      .join('\n')
      .replace(/\s+/g, ' ')
      .trim();
  const MIGRATION = 'Migration before/after: requires the replaced package and declares the same name twice';
  /** README blocks that are not code to run, each with the reason. */
  const FRAGMENTS = new Map([
    [
      normalize(`// Before
const isWsl = require('is-wsl');

// After
const isWsl = env.isWSL;`),
      MIGRATION,
    ],
    [
      normalize(`// Before
const isDocker = require('is-docker');

// After
const isDocker = env.isDocker;`),
      MIGRATION,
    ],
    [
      normalize(`// Before
const { isCI, name } = require('ci-info');

// After
const info = env.getEnvironmentInfo();
const isCI = info.ci.isCI;
const name = info.ci.name;`),
      MIGRATION,
    ],
  ]);
  /** Every line of the README that loads the package, in order. */
  const README_IMPORTS = [
    "const env = require('@oxog/environment-detector');",
    "import env, { EnvironmentDetector, type EnvironmentInfo } from '@oxog/environment-detector';",
    "const env = require('@oxog/environment-detector');",
    "import { EnvironmentDetector } from '@oxog/environment-detector';",
    "import { BasePlugin, BaseDetector, EnvironmentDetector } from '@oxog/environment-detector';",
    "const env = require('@oxog/environment-detector');",
    "const env = require('@oxog/environment-detector');",
    "const env = require('@oxog/environment-detector');",
  ];

  it('every README example is reproduced verbatim in this file', () => {
    const reproduced = [
      ...source.matchAll(/\/\/ README:begin\n([\s\S]*?)\/\/ README:end/g),
    ].map((m) => normalize(m[1]!));
    const code = blocks.map(normalize).filter((text) => text !== '');
    expect(code.filter((text) => FRAGMENTS.has(text))).toEqual([...FRAGMENTS.keys()]);
    for (const text of code) {
      if (!FRAGMENTS.has(text)) expect(reproduced, text.slice(0, 60)).toContain(text);
    }
    expect(reproduced).toHaveLength(code.length - FRAGMENTS.size);
  });

  it('README lines that load the package are the recorded ones', () => {
    const imports = blocks.flatMap((block) =>
      block
        .split('\n')
        .filter(isImport)
        .map((line) => line.trimEnd()),
    );
    expect(imports).toEqual(README_IMPORTS);
  });

  it('every name a README block imports is exported by that entry point', async () => {
    const entry = (await import('../../src/index')) as Record<string, unknown>;
    const imports = blocks.flatMap((block) => [
      ...block.matchAll(/^import (?:(\w+), )?\{([^}]*)\} from '([^']+)';$/gm),
    ]);
    expect(imports).toHaveLength(3);
    for (const [, defaultName, names, from] of imports) {
      expect(from).toBe('@oxog/environment-detector');
      if (defaultName) expect(entry['default'], defaultName).toBeInstanceOf(EnvironmentDetector);
      for (const name of names!.split(',').map((n) => n.trim())) {
        if (name === '' || name.startsWith('type ')) continue;
        expect(entry, name).toHaveProperty(name);
      }
    }
    // `require()` returns the default instance (checked on the packed CommonJS build
    // by tests/package/readme-cjs.cjs)
    expect(entry['default']).toBe(env);
  });
});
