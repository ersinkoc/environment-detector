import { readFileSync } from 'fs';
import { join } from 'path';
import { runCli } from '../../src/cli/run';
import { EnvironmentDetector } from '../../src/index';
import type { EnvironmentInfo } from '../../src/types';
import type { Plugin } from '../../src/types/plugin';
import { useIsolatedEnv } from '../helpers/env';

const INFO: EnvironmentInfo = {
  os: {
    platform: 'linux',
    type: 'linux',
    version: '#1 SMP',
    release: '6.8.0',
    arch: 'x64',
    isWindows: false,
    isMacOS: false,
    isLinux: true,
  },
  container: {
    isContainer: true,
    isDocker: false,
    isWSL: true,
    isKubernetes: false,
    containerType: 'wsl',
    wslVersion: 2,
    wslDistro: 'Ubuntu',
  },
  ci: { isCI: true, name: 'GitHub Actions', provider: 'github-actions', isPR: true },
  cloud: {
    isCloud: true,
    provider: 'aws-lambda',
    isServerless: true,
    functionName: 'fn',
    region: 'eu-west-1',
  },
  node: { version: 'v20.0.0', major: 20, minor: 0, patch: 0, arch: 'x64', platform: 'linux' },
  privileges: {
    isElevated: false,
    isRoot: false,
    isAdmin: false,
    uid: 1000,
    gid: 1000,
    username: 'dev',
  },
  mode: 'test',
};

function harness(info: EnvironmentInfo = INFO): {
  out: string[];
  err: string[];
  run: (argv: string[], loadModule?: (url: string) => Promise<unknown>) => Promise<number>;
  detector: EnvironmentDetector;
} {
  const out: string[] = [];
  const err: string[] = [];
  const detector = new EnvironmentDetector({ cache: false });
  vi.spyOn(detector, 'getEnvironmentInfo').mockReturnValue(info);
  const run = (argv: string[], loadModule?: (url: string) => Promise<unknown>): Promise<number> =>
    runCli(argv, {
      io: { stdout: (l) => out.push(l), stderr: (l) => err.push(l) },
      detector,
      loadModule,
    });
  return { out, err, run, detector };
}

describe('CLI', () => {
  const setEnv = useIsolatedEnv();

  it('--version prints the package.json version', async () => {
    const { out, run } = harness();
    const manifest = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8')) as {
      version: string;
    };
    await expect(run(['--version'])).resolves.toBe(0);
    expect(out).toEqual([manifest.version]);
  });

  it('--help and -h print usage', async () => {
    const { out, run } = harness();
    await expect(run(['-h'])).resolves.toBe(0);
    expect(out.join('\n')).toContain('Usage: environment-detector [options]');
  });

  it.each([['--help'], ['--version'], ['-v']])('accepts %s', async (flag) => {
    const { run } = harness();
    await expect(run([flag])).resolves.toBe(0);
  });

  it('prints placeholders for missing optional fields', async () => {
    const { out, run } = harness({
      ...INFO,
      container: { isContainer: true, isDocker: false, isWSL: true, isKubernetes: false },
      ci: { isCI: true },
      cloud: { isCloud: true, isServerless: false },
    });
    await run([]);
    const text = out.join('\n');
    expect(text).toContain('Type: unknown');
    expect(text).toContain('WSL Version: unknown');
    expect(text).toContain('Provider: Unknown CI (unknown)');
    expect(text).toContain('Provider: unknown');
  });

  it('--list prints the detectors', async () => {
    const { out, run } = harness();
    await expect(run(['--list'])).resolves.toBe(0);
    expect(out[0]).toBe('Available detectors:');
    expect(out).toHaveLength(8);
  });

  it.each([
    [['--check'], 'Error: --check requires a value'],
    [['--check', '--json'], 'Error: --check requires a value'],
    [['--plugin'], 'Error: --plugin requires a path'],
    [['--nope'], 'Unknown option: --nope'],
  ])('rejects %j', async (argv, message) => {
    const { err, run } = harness();
    await expect(run(argv)).resolves.toBe(1);
    expect(err).toEqual([message]);
  });

  describe('--check', () => {
    it('exits 0 and prints true when the environment matches', async () => {
      setEnv({ CI: 'true' });
      const { out, run } = harness();
      await expect(run(['--check', 'CI'])).resolves.toBe(0);
      expect(out).toEqual(['true']);
    });

    it('exits 1 and prints false otherwise', async () => {
      const { out, run } = harness();
      await expect(run(['--check', 'ci'])).resolves.toBe(1);
      expect(out).toEqual(['false']);
    });

    it('supports --json and --verbose', async () => {
      const json = harness();
      await json.run(['--check', 'serverless', '--json']);
      expect(JSON.parse(json.out.join('\n'))).toEqual({ serverless: false });

      setEnv({ CI: 'true' });
      const verbose = harness();
      await verbose.run(['--check', 'ci', '--verbose']);
      expect(verbose.out).toEqual([
        'Checking for CI/CD environment...',
        '✓ CI/CD environment detected',
      ]);

      const negative = harness();
      await negative.run(['--check', 'cloud', '--verbose']);
      expect(negative.out[1]).toBe('✗ Cloud platform not detected');
    });

    it.each([
      'windows',
      'macos',
      'linux',
      'wsl',
      'docker',
      'podman',
      'kubernetes',
      'container',
      'cloud',
      'elevated',
      'root',
      'admin',
    ])('evaluates %s', async (name) => {
      const { out, run } = harness();
      const code = await run(['--check', name]);
      expect(out).toEqual([code === 0 ? 'true' : 'false']);
    });

    it('rejects unknown checks, including Object.prototype keys', async () => {
      for (const name of ['solaris', 'constructor', '__proto__']) {
        const { err, run } = harness();
        await expect(run(['--check', name])).resolves.toBe(1);
        expect(err).toEqual([`Unknown environment check: ${name}`]);
      }
    });
  });

  it('prints JSON', async () => {
    const { out, run } = harness();
    await expect(run(['--json'])).resolves.toBe(0);
    expect(JSON.parse(out.join('\n'))).toEqual(INFO);
  });

  it('prints a human readable report', async () => {
    const { out, run } = harness();
    await expect(run([])).resolves.toBe(0);
    const text = out.join('\n');
    expect(text).toContain('Type: wsl');
    expect(text).toContain('WSL Version: 2');
    expect(text).toContain('WSL Distribution: Ubuntu');
    expect(text).toContain('Provider: GitHub Actions (github-actions)');
    expect(text).toContain('Pull Request: Yes');
    expect(text).toContain('Function: fn');
    expect(text).toContain('Region: eu-west-1');
    expect(text).toContain('Username: dev');
    expect(text).toContain('UID: 1000');
    expect(text).toContain('Environment Mode: test');
  });

  it('prints the "not detected" branches', async () => {
    const { out, run } = harness({
      ...INFO,
      container: { isContainer: false, isDocker: false, isWSL: false, isKubernetes: false },
      ci: { isCI: false },
      cloud: { isCloud: false, isServerless: false },
      privileges: { isElevated: true, isRoot: true, isAdmin: true },
    });
    await run([]);
    const text = out.join('\n');
    expect(text).toContain('No container environment detected');
    expect(text).toContain('No CI/CD environment detected');
    expect(text).toContain('No cloud environment detected');
    expect(text).toContain('Elevated: Yes');
    expect(text).not.toContain('UID:');
  });

  it('runs the benchmark', async () => {
    const { out, run } = harness();
    await expect(run(['--benchmark'])).resolves.toBe(0);
    expect(out.join('\n')).toContain('Full Environment Info:');
    expect(out.join('\n')).toContain('Memory Usage:');
    // 6 x 1000 uncached detections (the privilege detector runs `groups` each time)
  }, 60_000);

  describe('--plugin', () => {
    const plugin: Plugin = {
      name: 'dev-env',
      version: '1.0.0',
      detectors: [{ name: 'ide', detect: () => ({ ide: 'vscode' }) }],
      install(context) {
        this.detectors.forEach((d) => context.registerDetector(d));
      },
    };

    it.each([
      ['export default plugin', { default: plugin }],
      ['transpiled exports.default', { default: { default: plugin } }],
    ])('loads %s by file URL and includes its results', async (_label, mod) => {
      const { out, run, detector } = harness();
      const urls: string[] = [];
      const code = await run(['--plugin', 'plugins/dev.js', '--json', '--verbose'], (url) => {
        urls.push(url);
        return Promise.resolve(mod);
      });
      expect(code).toBe(0);
      expect(urls[0]).toMatch(/^file:\/\/.*\/plugins\/dev\.js$/);
      expect(out[0]).toBe('Loaded plugin: dev-env');
      expect(JSON.parse(out.slice(1).join('\n')).plugins).toEqual({ ide: { ide: 'vscode' } });
      // The CLI uninstalls what it loaded.
      expect(detector.getPlugins()).toEqual([]);
    });

    it('includes plugin results in the human readable report', async () => {
      const { out, run } = harness();
      await run(['--plugin', 'dev.js'], () => Promise.resolve({ default: plugin }));
      expect(out.join('\n')).toContain('ide: {"ide":"vscode"}');
    });

    it('fails when the module has no plugin default export', async () => {
      const { err, run } = harness();
      await expect(run(['--plugin', 'x.js'], () => Promise.resolve({ named: 1 }))).resolves.toBe(1);
      expect(err[0]).toContain('Plugin must export a default plugin object');
    });

    it('fails when the module cannot be loaded', async () => {
      const { err, run } = harness();
      await expect(
        run(['--plugin', 'missing.js'], () => Promise.reject(new Error('Cannot find module'))),
      ).resolves.toBe(1);
      expect(err[0]).toBe('Failed to load plugin: Error: Cannot find module');
    });
  });

  it('writes to the console and creates its own detector by default', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(runCli(['--version'])).resolves.toBe(0);
      await expect(runCli(['--bogus'])).resolves.toBe(1);
      await expect(runCli(['--check', 'linux'])).resolves.toEqual(expect.any(Number));
      expect(log).toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith('Unknown option: --bogus');
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
  });

  it('reports a plugin path that cannot be loaded with the default loader', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(runCli(['--plugin', 'does-not-exist.js'])).resolves.toBe(1);
      expect(String(error.mock.calls[0]?.[0])).toContain('Failed to load plugin');
    } finally {
      error.mockRestore();
    }
  });
});
