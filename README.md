# @oxog/environment-detector

[![npm version](https://badge.fury.io/js/@oxog%2Fenvironment-detector.svg)](https://badge.fury.io/js/@oxog%2Fenvironment-detector)
[![TypeScript](https://badges.aleen42.io/src/typescript.svg)](https://badges.aleen42.io/src/typescript.svg)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A comprehensive, zero-dependency environment detection library for Node.js that combines the functionality of `is-wsl`, `is-docker`, `is-windows`, and similar packages into a single, performant solution.

## Features

- 🚀 **Zero Dependencies** - No external dependencies, only Node.js built-ins
- 🎯 **Comprehensive Detection** - OS, containers, CI/CD, cloud platforms, and more
- ⚡ **High Performance** - Lazy evaluation and intelligent caching
- 🔌 **Plugin System** - Extensible architecture for custom detectors
- 📦 **Dual Package Support** - Works with both CommonJS and ES modules
- 🛡️ **Type Safe** - Full TypeScript support with strict typing
- 🏃‍♂️ **CLI Interface** - Command-line tool for quick environment checks

## Installation

```bash
npm install @oxog/environment-detector
```

## Quick Start

```javascript
const env = require('@oxog/environment-detector');

// Simple boolean checks
console.log(env.isWindows);    // true/false
console.log(env.isDocker);     // true/false
console.log(env.isWSL);        // true/false
console.log(env.isCI);         // true/false

// Get detailed information
const info = env.getEnvironmentInfo();
console.log(info);
```

## TypeScript Usage

```typescript
import env, { EnvironmentDetector, type EnvironmentInfo } from '@oxog/environment-detector';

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
```

## Detection Capabilities

### Operating System
- **Windows** (`isWindows`) - Detects Windows operating system
- **macOS** (`isMacOS`) - Detects macOS/Darwin
- **Linux** (`isLinux`) - Detects Linux distributions

### Container Environments
- **Docker** (`isDocker`) - Detects Docker containers via `/.dockerenv`, cgroups (v1 `/docker/<id>`, v2 `docker-<id>.scope`), and the container's own root/bind mounts (a Docker *host*, or a host process in a unit such as `docker-cleanup.service`, is not reported as a container)
- **Podman** (`isPodman`, `containerType: 'podman'`) - Detects Podman containers via `/run/.containerenv`, `libpod-<id>` cgroups and `container=podman`
- **WSL** (`isWSL`) - Detects Windows Subsystem for Linux (v1 and v2) via `WSL_DISTRO_NAME`, `/proc/version` and WSL interop (containers running on Docker Desktop's WSL 2 kernel are reported as Docker, not WSL)
- **Kubernetes** (`isKubernetes`) - Detects Kubernetes pods via service accounts, env vars and `kubepods` cgroups. Pods on containerd or CRI-O are containers with `containerType: 'kubernetes'`; `isDocker` is only set for the Docker runtime
- Other runtimes (plain containerd, CRI-O, Buildah) set `isContainer` with `containerType: 'unknown'`

### CI/CD Platforms
- **GitHub Actions** - `GITHUB_ACTIONS`
- **GitLab CI** - `GITLAB_CI`
- **Jenkins** - `JENKINS_URL`
- **CircleCI** - `CIRCLECI`
- **Travis CI** - `TRAVIS`
- **Azure Pipelines** - `TF_BUILD`
- **Bitbucket Pipelines** - `BITBUCKET_BUILD_NUMBER`
- **AppVeyor** - `APPVEYOR`
- **AWS CodeBuild** - `CODEBUILD_BUILD_ID`
- **TeamCity** - `TEAMCITY_VERSION`
- **Other providers** - any non-empty `CI` other than `false`/`0` (e.g. `CI=woodpecker`), `CONTINUOUS_INTEGRATION`, `BUILD_NUMBER` or `CI_NAME` (reported as provider `unknown`)

**Opting out:** `CI=false` or `CI=0` (case-insensitive) means "not CI" and overrides every other variable, provider-specific ones included, so `CI=false npm start` inside a GitHub Actions job reports `isCI: false` (as with [ci-info](https://github.com/watson/ci-info), which honours `CI=false`). Only `CI` opts out; when it is unset or empty, the variables above still detect CI.

`isPR` uses each provider's documented pull request variables (e.g. `GITHUB_EVENT_NAME` `pull_request`/`pull_request_target`, `CODEBUILD_WEBHOOK_TRIGGER=pr/<n>`).

### Cloud Platforms
- **AWS Lambda** - `AWS_LAMBDA_FUNCTION_NAME`, `AWS_EXECUTION_ENV=AWS_Lambda_*`, Lambda runtime variables
- **AWS ECS / Fargate** (`aws-ecs`, not serverless) - ECS metadata endpoint variables, `AWS_EXECUTION_ENV=AWS_ECS_*`
- **Google Cloud Functions/Run** - `FUNCTION_NAME`, `K_SERVICE`
- **Azure Functions** - `WEBSITE_SITE_NAME` + function indicators
- **Vercel** - `VERCEL`, `VERCEL_ENV`
- **Netlify** - `NETLIFY` environment
- **Cloudflare Workers** - Runtime-specific detection

### User Privileges
- **Elevated Privileges** (`isElevated`) - the process runs with administrator rights right
  now: effective UID 0 on Unix (run as root, with `sudo`, or as a setuid-root binary), an
  elevated process on Windows. Being a member of the `sudo`/`wheel`/`admin` group is not
  enough: an ordinary process of such a user is not elevated.
- **Root User** (`isRoot`) - Unix root user (real UID 0)
- **Administrator** (`isAdmin`) - Windows elevated administrator, or on Unix root or a member
  of the `sudo`, `wheel`, `admin` or `root` group (allowed to elevate, not necessarily
  elevated)

## API Reference

### Default Instance

```javascript
const env = require('@oxog/environment-detector');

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
```

Results are cached for `cacheTimeout` ms (default 60 s) in a cache shared by all
instances; each instance only accepts cached results younger than its own
`cacheTimeout`. Call `env.clearCache()` after changing `process.env` if you need
fresh results immediately.

### EnvironmentInfo Object

```typescript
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
```

### Custom Instance

```typescript
import { EnvironmentDetector } from '@oxog/environment-detector';

const detector = new EnvironmentDetector({
  cache: true,           // Enable caching (default: true)
  cacheTimeout: 60000,   // Cache timeout in ms (default: 60000)
  async: false           // Enable async mode (default: false)
});
```

## CLI Usage

Install globally for CLI access:

```bash
npm install -g @oxog/environment-detector
```

### Basic Usage

```bash
# Show all environment information
environment-detector

# Output as JSON
environment-detector --json

# Check specific environment (exit code 0/1)
environment-detector --check docker
environment-detector --check wsl
environment-detector --check ci

# List available detectors
environment-detector --list

# Run performance benchmark
environment-detector --benchmark

# Load custom plugin
environment-detector --plugin ./my-plugin.js

# Verbose output
environment-detector --verbose

# Show help
environment-detector --help
```

### Available Check Values

- `windows`, `macos`, `linux` - Operating systems
- `wsl`, `docker`, `podman`, `kubernetes`, `container` - Container environments
- `ci`, `cloud`, `serverless` - Platform types
- `elevated`, `root`, `admin` - Privilege levels

### Exit Codes

- `0` - Environment detected or command succeeded
- `1` - Environment not detected or error occurred

## Plugin System

Create custom detectors using the plugin system:

```typescript
import { BasePlugin, BaseDetector, EnvironmentDetector } from '@oxog/environment-detector';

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
```

The CLI loads plugin files (ESM or CommonJS, default export) with `--plugin` and adds
their detector results to its output (under `plugins` with `--json`).

## Performance

Environment detection is optimized for performance:

- **First detection**: < 10ms
- **Cached detection**: < 0.1ms  
- **Full environment scan**: < 50ms
- **Memory footprint**: < 5MB

The library uses intelligent caching and lazy evaluation to minimize overhead.

## Comparison with Other Packages

| Package | Size | Dependencies | Detections | TypeScript | CLI |
|---------|------|--------------|------------|------------|-----|
| @oxog/environment-detector | ~50KB | 0 | 20+ | ✅ | ✅ |
| is-wsl | ~5KB | 1 | 1 | ❌ | ❌ |
| is-docker | ~3KB | 0 | 1 | ❌ | ❌ |
| is-windows | ~2KB | 0 | 1 | ❌ | ❌ |
| ci-info | ~15KB | 0 | 1 | ✅ | ❌ |

## Migration Guide

### From `is-wsl`
```javascript
// Before
const isWsl = require('is-wsl');

// After  
const env = require('@oxog/environment-detector');
const isWsl = env.isWSL;
```

### From `is-docker`
```javascript
// Before
const isDocker = require('is-docker');

// After
const env = require('@oxog/environment-detector');  
const isDocker = env.isDocker;
```

### From `ci-info`
```javascript
// Before
const { isCI, name } = require('ci-info');

// After
const env = require('@oxog/environment-detector');
const info = env.getEnvironmentInfo();
const isCI = info.ci.isCI;
const name = info.ci.name;
```

## Examples

See the [`examples/`](./examples) directory for:

- [Basic JavaScript usage](./examples/basic-usage/)
- [TypeScript usage](./examples/typescript-usage/)  
- [Advanced usage](./examples/advanced-usage/)
- [Custom plugin development](./examples/plugin-example/)

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes and add tests
4. Ensure tests pass: `npm test`
5. Commit your changes: `git commit -am 'Add feature'`
6. Push to the branch: `git push origin feature-name`
7. Submit a pull request

### Development Setup

```bash
# Clone the repository
git clone https://github.com/ersinkoc/environment-detector.git
cd environment-detector

# Install dependencies
npm install

# Run tests
npm test

# Run tests with coverage
npm run test:coverage

# Verify the packed package (ESM, CommonJS, types, bin)
npm run build && npm run test:package

# Build the package
npm run build

# Run linting
npm run lint

# Format code
npm run format
```

## License

MIT © [Ersin Koc](https://github.com/ersinkoc)

## Support

- 🐛 [Issues](https://github.com/ersinkoc/environment-detector/issues)
- 💬 [Discussions](https://github.com/ersinkoc/environment-detector/discussions)

---

**Zero dependencies. Maximum compatibility. Comprehensive detection.**