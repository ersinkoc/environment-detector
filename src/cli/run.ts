import * as path from 'path';
import { pathToFileURL } from 'url';
import { EnvironmentDetector } from '../index';
import type { EnvironmentInfo } from '../types';
import type { Plugin } from '../types/plugin';
import { VERSION } from '../version';

export interface CliIO {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

export interface CliDeps {
  io?: CliIO;
  detector?: EnvironmentDetector;
  /** Loads a plugin module from a file URL (the bin passes native `import()`). */
  loadModule?: (url: string) => Promise<unknown>;
}

interface CLIOptions {
  json?: boolean;
  check?: string;
  list?: boolean;
  plugins: string[];
  verbose?: boolean;
  benchmark?: boolean;
  help?: boolean;
  version?: boolean;
}

class UsageError extends Error {}

const HELP = `
@oxog/environment-detector CLI

Usage: environment-detector [options]

Options:
  --json              Output full environment info as JSON
  --check <env>       Check specific environment (returns exit code)
  --list              List all available detectors
  --plugin <path>     Load custom plugin (its detector results are included in the output)
  --verbose           Detailed detection process
  --benchmark         Run performance benchmarks
  --help, -h          Show this help message
  --version, -v       Show version number

Examples:
  environment-detector --json
  environment-detector --check docker
  environment-detector --check wsl
  environment-detector --list
  environment-detector --plugin ./my-plugin.js
  environment-detector --benchmark

Check environment values:
  windows, macos, linux, wsl, docker, podman, kubernetes, container,
  ci, cloud, serverless, elevated, root, admin

Exit codes:
  0 - Success (environment detected or general success)
  1 - Failure (environment not detected or error)
`;

const DETECTORS = [
  'os - Operating system detection',
  'container - Container environment detection (Docker, WSL, Kubernetes)',
  'ci - CI/CD environment detection',
  'cloud - Cloud platform detection',
  'node - Node.js version and runtime info',
  'privileges - User privilege detection',
  'mode - Environment mode (development, production, etc.)',
];

const CHECKS: Record<string, { description: string; read: (env: EnvironmentDetector) => boolean }> =
  {
    windows: { description: 'Windows operating system', read: (env) => env.isWindows },
    macos: { description: 'macOS operating system', read: (env) => env.isMacOS },
    linux: { description: 'Linux operating system', read: (env) => env.isLinux },
    wsl: { description: 'Windows Subsystem for Linux', read: (env) => env.isWSL },
    docker: { description: 'Docker container', read: (env) => env.isDocker },
    podman: { description: 'Podman container', read: (env) => env.isPodman },
    kubernetes: { description: 'Kubernetes pod', read: (env) => env.isKubernetes },
    container: { description: 'Any container environment', read: (env) => env.isContainer },
    ci: { description: 'CI/CD environment', read: (env) => env.isCI },
    cloud: { description: 'Cloud platform', read: (env) => env.isCloud },
    serverless: { description: 'Serverless environment', read: (env) => env.isServerless },
    elevated: { description: 'Elevated privileges', read: (env) => env.isElevated },
    root: { description: 'Root user', read: (env) => env.isRoot },
    admin: { description: 'Administrator user', read: (env) => env.isAdmin },
  };

const defaultIO: CliIO = {
  // eslint-disable-next-line no-console -- the CLI prints its results to stdout
  stdout: (line) => console.log(line),
  stderr: (line) => console.error(line),
};

function parseArgs(args: string[]): CLIOptions {
  const options: CLIOptions = { plugins: [] };
  const value = (i: number, flag: string, what: string): string => {
    const next = args[i + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new UsageError(`Error: ${flag} requires ${what}`);
    }
    return next;
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case '--json':
        options.json = true;
        break;
      case '--check':
        options.check = value(i++, '--check', 'a value');
        break;
      case '--list':
        options.list = true;
        break;
      case '--plugin':
        options.plugins.push(value(i++, '--plugin', 'a path'));
        break;
      case '--verbose':
        options.verbose = true;
        break;
      case '--benchmark':
        options.benchmark = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      case '--version':
      case '-v':
        options.version = true;
        break;
      default:
        throw new UsageError(`Unknown option: ${String(arg)}`);
    }
  }
  return options;
}

function isPlugin(value: unknown): value is Plugin {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Plugin).name === 'string' &&
    Array.isArray((value as Plugin).detectors)
  );
}

/** Accepts `export default plugin`, `module.exports = plugin` and transpiled `exports.default`. */
function pluginFromModule(mod: unknown): Plugin | undefined {
  let candidate: unknown = (mod as { default?: unknown } | null)?.default;
  if (!isPlugin(candidate)) {
    candidate = (candidate as { default?: unknown } | null | undefined)?.default;
  }
  return isPlugin(candidate) ? candidate : undefined;
}

export async function runCli(argv: string[], deps: CliDeps = {}): Promise<number> {
  const io = deps.io ?? defaultIO;
  const env = deps.detector ?? new EnvironmentDetector();
  const loadModule = deps.loadModule ?? ((url: string): Promise<unknown> => import(url));

  let options: CLIOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    io.stderr((error as Error).message);
    return 1;
  }

  if (options.help) {
    io.stdout(HELP);
    return 0;
  }
  if (options.version) {
    io.stdout(VERSION);
    return 0;
  }
  if (options.list) {
    io.stdout('Available detectors:');
    DETECTORS.forEach((detector) => io.stdout(`  ${detector}`));
    return 0;
  }

  const loaded: Plugin[] = [];
  for (const pluginPath of options.plugins) {
    try {
      const plugin = pluginFromModule(
        await loadModule(pathToFileURL(path.resolve(pluginPath)).href),
      );
      if (!plugin) {
        throw new Error('Plugin must export a default plugin object');
      }
      await env.use(plugin);
      loaded.push(plugin);
      if (options.verbose) {
        io.stdout(`Loaded plugin: ${plugin.name}`);
      }
    } catch (error) {
      io.stderr(`Failed to load plugin: ${String(error)}`);
      return 1;
    }
  }

  try {
    if (options.benchmark) {
      runBenchmark(env, io);
      return 0;
    }
    if (options.check !== undefined) {
      return checkEnvironment(env, io, options.check, options);
    }
    const info = env.getEnvironmentInfo();
    const plugins = loaded.length > 0 ? await env.getPluginResults() : undefined;
    if (options.json) {
      io.stdout(JSON.stringify(plugins ? { ...info, plugins } : info, null, 2));
    } else {
      printHumanReadable(io, info, plugins);
    }
    return 0;
  } finally {
    for (const plugin of loaded) {
      await env.removePlugin(plugin.name);
    }
  }
}

function checkEnvironment(
  env: EnvironmentDetector,
  io: CliIO,
  requested: string,
  options: CLIOptions,
): number {
  const name = requested.toLowerCase();
  const check = Object.prototype.hasOwnProperty.call(CHECKS, name) ? CHECKS[name] : undefined;
  if (!check) {
    io.stderr(`Unknown environment check: ${requested}`);
    return 1;
  }

  if (options.verbose) {
    io.stdout(`Checking for ${check.description}...`);
  }
  const result = check.read(env);
  if (options.json) {
    io.stdout(JSON.stringify({ [name]: result }, null, 2));
  } else if (options.verbose) {
    io.stdout(result ? `✓ ${check.description} detected` : `✗ ${check.description} not detected`);
  } else {
    io.stdout(String(result));
  }
  return result ? 0 : 1;
}

function runBenchmark(env: EnvironmentDetector, io: CliIO): void {
  io.stdout('Running performance benchmarks...\n');
  const benchmarks: Array<{ name: string; fn: () => unknown }> = [
    { name: 'OS Detection', fn: () => env.isWindows },
    { name: 'Container Detection', fn: () => env.isContainer },
    { name: 'CI Detection', fn: () => env.isCI },
    { name: 'Cloud Detection', fn: () => env.isCloud },
    { name: 'Privilege Detection', fn: () => env.isElevated },
    { name: 'Full Environment Info', fn: () => env.getEnvironmentInfo() },
  ];

  for (const benchmark of benchmarks) {
    const iterations = 1000;
    const start = process.hrtime.bigint();
    for (let i = 0; i < iterations; i++) {
      benchmark.fn();
    }
    const totalMs = Number(process.hrtime.bigint() - start) / 1e6;
    const avgMs = totalMs / iterations;
    io.stdout(`${benchmark.name}:`);
    io.stdout(`  Total: ${totalMs.toFixed(2)}ms`);
    io.stdout(`  Average: ${avgMs.toFixed(4)}ms per call`);
    io.stdout(`  Rate: ${(1000 / avgMs).toFixed(0)} calls/second\n`);
  }

  const memUsage = process.memoryUsage();
  io.stdout('Memory Usage:');
  io.stdout(`  RSS: ${(memUsage.rss / 1024 / 1024).toFixed(2)} MB`);
  io.stdout(`  Heap Used: ${(memUsage.heapUsed / 1024 / 1024).toFixed(2)} MB`);
  io.stdout(`  Heap Total: ${(memUsage.heapTotal / 1024 / 1024).toFixed(2)} MB`);
}

function printHumanReadable(
  io: CliIO,
  info: EnvironmentInfo,
  plugins: Record<string, unknown> | undefined,
): void {
  const out = io.stdout;
  out('Environment Detection Results');
  out('============================\n');

  out('Operating System:');
  out(`  Platform: ${info.os.type} (${info.os.platform})`);
  out(`  Version: ${info.os.version}`);
  out(`  Architecture: ${info.os.arch}\n`);

  out('Container Environment:');
  if (info.container.isContainer) {
    out(`  Type: ${info.container.containerType ?? 'unknown'}`);
    if (info.container.isWSL) {
      out(`  WSL Version: ${info.container.wslVersion ?? 'unknown'}`);
      if (info.container.wslDistro) {
        out(`  WSL Distribution: ${info.container.wslDistro}`);
      }
    }
  } else {
    out('  No container environment detected');
  }
  out('');

  out('CI/CD Environment:');
  if (info.ci.isCI) {
    out(`  Provider: ${info.ci.name ?? 'Unknown CI'} (${info.ci.provider ?? 'unknown'})`);
    out(`  Pull Request: ${info.ci.isPR ? 'Yes' : 'No'}`);
  } else {
    out('  No CI/CD environment detected');
  }
  out('');

  out('Cloud Environment:');
  if (info.cloud.isCloud) {
    out(`  Provider: ${info.cloud.provider ?? 'unknown'}`);
    out(`  Serverless: ${info.cloud.isServerless ? 'Yes' : 'No'}`);
    if (info.cloud.functionName) {
      out(`  Function: ${info.cloud.functionName}`);
    }
    if (info.cloud.region) {
      out(`  Region: ${info.cloud.region}`);
    }
  } else {
    out('  No cloud environment detected');
  }
  out('');

  out('Node.js Runtime:');
  out(`  Version: ${info.node.version}`);
  out(`  Architecture: ${info.node.arch}`);
  out(`  Platform: ${info.node.platform}\n`);

  out('User Privileges:');
  out(`  Elevated: ${info.privileges.isElevated ? 'Yes' : 'No'}`);
  out(`  Root: ${info.privileges.isRoot ? 'Yes' : 'No'}`);
  out(`  Admin: ${info.privileges.isAdmin ? 'Yes' : 'No'}`);
  if (info.privileges.username) {
    out(`  Username: ${info.privileges.username}`);
  }
  if (info.privileges.uid !== undefined) {
    out(`  UID: ${info.privileges.uid}`);
  }
  out('');

  out(`Environment Mode: ${info.mode}`);

  if (plugins) {
    out('\nPlugin Detectors:');
    for (const [name, result] of Object.entries(plugins)) {
      out(`  ${name}: ${JSON.stringify(result)}`);
    }
  }
}
