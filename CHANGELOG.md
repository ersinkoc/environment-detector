# Changelog

## [Unreleased]

## [1.3.3] - 2026-12-04

### Fixed

- **`CI=false` opts out of CI detection**: setting `CI` to `false`, `0` or an empty value only stopped `CI` itself from counting, so inside a CI job (`GITHUB_ACTIONS`, `JENKINS_URL`, `BUILD_NUMBER`, …) `CI=false npm start` still reported `isCI: true` and `--check ci` still passed. `CI=false` and `CI=0` are now an explicit opt-out that overrides every other CI variable, as in ci-info. An unset or empty `CI` changes nothing.

## [1.3.2] - 2026-12-04

### Changed

- **`isElevated` on Unix means the process runs as root**: it was also `true` for any member of the `sudo`, `wheel`, `admin` or `root` group, so an ordinary process of most desktop users (Ubuntu's `sudo` group, macOS's `admin` group) reported elevated privileges and the `elevated` CLI check passed without `sudo`. On Unix it is now `true` only when the effective UID is 0 (`process.geteuid()`, falling back to `process.getuid()`), which also covers setuid-root processes; on Windows it is still an elevated process. `isAdmin` still reports the group membership (allowed to elevate).

### Fixed

- **Environment variables with surrounding whitespace**: `mode` was `'development'` when `NODE_ENV` was `production ` (Windows `set NODE_ENV=production && node app` keeps the space) or `production\r` (an env file with CRLF line endings, e.g. `docker run --env-file`), and CI providers detected from a boolean variable (`GITHUB_ACTIONS`, `GITLAB_CI`, `TRAVIS`, `CIRCLECI`, `TF_BUILD`, `APPVEYOR`) were reported as `unknown` for values such as `true\r`. Values are now trimmed before they are compared.

## [1.3.1] - 2026-12-02

### Documentation

- README: the Plugin System example used `EnvironmentDetector` without importing it (TS2304: Cannot find name 'EnvironmentDetector'); it is now imported with `BasePlugin` and `BaseDetector`. The TypeScript Usage example imports `EnvironmentInfo` with `type`, as projects with `verbatimModuleSyntax` require (TS1484), and the plugin's detector reads `process.env['CUSTOM_ENV']`, which also compiles under `noPropertyAccessFromIndexSignature`.

### Internal

- Every TypeScript/JavaScript example of the README runs as a test (`tests/readme/`) against a faked host (empty `process.env`, a virtual file system, a fixed Linux `os`, uid and Node.js version), with a drift guard that fails when a README example changes without the test and checks that every name the README imports is exported.

## [1.3.0] - 2026-12-02

### Added

- Podman detection: `container.isPodman`, `env.isPodman`, `containerType: 'podman'` and `--check podman`, from `/run/.containerenv`, `libpod-<id>` cgroups and `container=podman`.
- Containers of other runtimes (plain containerd, CRI-O, Buildah) and Kubernetes pods recognised only from their `kubepods` cgroup now set `isContainer` (`containerType: 'unknown'` or `'kubernetes'`).

### Fixed

- Docker was detected by the substrings "docker" and "containerd" anywhere in `/proc/self/cgroup`, so a host process in a systemd unit such as `docker-cleanup.service` or `containerd.service` was reported as a Docker container. Container runtimes are now recognised by cgroup path structure (`/docker/<id>`, `docker-<id>.scope`, `libpod-<id>`, `cri-containerd-<id>.scope`, `crio-<id>.scope`, `kubepods/...`).
- Kubernetes pods on containerd (`cri-containerd-<id>.scope`) were reported as Docker (`isDocker: true`, `containerType: 'docker'`). They are now Kubernetes containers with `isDocker: false`; pods on the Docker runtime are still Docker.

## [1.2.1] - 2026-12-02

### Fixed

- `use()` / `env.use()`: when a plugin's install failed after its detectors were registered (for example a `BasePlugin` whose `onInstall` throws), the plugin was not installed but its detectors stayed registered, so `getPluginResults()` and `getPluginDetector()` still ran them. They are now unregistered, and a detector of the same name that they replaced is restored.
- `removePlugin()` also removed a detector of the same name that another, still installed plugin had registered later. Only the removed plugin's own detectors are unregistered now.

## [1.2.0] - 2026-12-02

### Changed

- The package is now `"type": "module"`. ESM files are `dist/*.js` (types `dist/*.d.ts`) and CommonJS files `dist/*.cjs` (types `dist/*.d.cts`); in 1.1.0 they were `dist/*.mjs`/`*.d.mts` and `dist/*.js`/`*.d.ts`. `import` and `require()` of `@oxog/environment-detector` and `@oxog/environment-detector/plugins` resolve through `exports` as before, with the same exports; `require()` still returns the default detector.
- `main` is now `./dist/index.cjs`, `module` `./dist/index.js` and `types` `./dist/index.d.cts`.
- The `/plugins` subpath now has types under TypeScript's `moduleResolution: "node"` too (`typesVersions`).
- The `environment-detector` bin (`dist/cli.js`) is now an ES module; its options and output are unchanged.
- `Cache.name` and `PluginManagerImpl.name` are now `'Cache'` and `'PluginManagerImpl'` (were `'_Cache'` and `'_PluginManagerImpl'`).
- The errors thrown by `use()`/`removePlugin()` when a plugin's `install`/`uninstall` fails now carry the original error as `cause` (the message is unchanged).
- `engines.node` is now `>=18` (was `>=16.0.0`; Node 16 is end-of-life and was not tested).
- `"sideEffects": false` is declared, so bundlers can drop unused exports.

### Internal

- Tooling: adopted oxog-standard (managed CI and Trusted Publishing release workflow, ESLint 10 flat config with typescript-eslint recommended-type-checked, packed-archive checks with publint and Are The Types Wrong).
- Tests run on vitest 4 instead of jest (same 515 tests, same coverage thresholds).
- The CommonJS benchmark and example were renamed to `.cjs`; `.prettierrc.js` to `.prettierrc.cjs`.

## 1.1.0 - 2026-11-30

### Fixed

- **CommonJS**: `require('@oxog/environment-detector')` now returns the default detector, so the documented `env.isDocker` / `env.getEnvironmentInfo()` work. In 1.0.0 it returned a namespace object and every README example gave `undefined`. `require(...).default` and the named exports (`EnvironmentDetector`, `BasePlugin`, ...) still work.
- **CLI**: the `environment-detector` bin in 1.0.0 crashed on startup with a `SyntaxError` (it had a broken second shebang line). It now runs.
- **`@oxog/environment-detector/plugins`**: this subpath was listed in `exports` but 1.0.0 shipped no files for it, so importing it failed. It now works and shares the plugin manager with the main entry.
- **ESM**: the ESM build is now `.mjs`. The 1.0.0 `.js` ESM files only loaded on Node versions that detect module syntax (Node 20.19+/22.7+).
- **TypeScript**: the published declarations referenced unresolved `@/…` path aliases, so plugin and detector types fell back to `any`. ESM consumers using `moduleResolution: NodeNext` also got CommonJS-shaped types, which made `env.isWindows` a type error. Declarations are now bundled and split per format (`.d.mts` / `.d.ts`).
- **Docker**: a Linux host that *runs* Docker containers was reported as `isDocker: true`, because its mount table lists the containers' `/var/lib/docker` mounts. The mountinfo check now looks only at the process's own root filesystem and at Docker's per-container `/etc/hostname`/`/etc/hosts`/`/etc/resolv.conf` bind mounts. This also covers cgroup v2 containers whose cgroup file only shows `0::/`.
- **WSL**: containers on Docker Desktop's WSL 2 backend share the WSL kernel and were reported as both Docker and WSL. They are now Docker only, unless `WSL_DISTRO_NAME` is set. Early WSL 2 kernels (`4.19.x-microsoft-standard`) now report `wslVersion: 2` instead of `undefined`.
- **AWS**: ECS/Fargate tasks (`AWS_EXECUTION_ENV=AWS_ECS_*`, ECS metadata variables) were reported as `aws-lambda` with `isServerless: true`. Any Xen virtual machine (`/sys/hypervisor/uuid`) was also reported as AWS Lambda.
- **CI pull requests**: GitHub `pull_request_target` events now count as PRs. Travis builds without `TRAVIS_PULL_REQUEST` are no longer reported as PRs. AWS CodeBuild PRs are detected from `CODEBUILD_WEBHOOK_TRIGGER=pr/<n>`; the old check looked at `CODEBUILD_WEBHOOK_HEAD_REF`, which never starts with `refs/pull/`, so PRs were never detected.
- **CI detection**: any non-empty `CI` value other than `false`/`0` (for example Woodpecker's `CI=woodpecker`) now means CI.
- **Privileges**: Unix admin groups are now matched by exact name. Members of groups such as `lpadmin` (Ubuntu's printer admins), `sudoers-audit` or `wheel-users` were reported as `isAdmin`/`isElevated`.
- **Cache**: an instance created with a short `cacheTimeout` could get results cached by another instance with a longer timeout, so it saw stale values for up to 60 s. Each instance now only accepts entries younger than its own `cacheTimeout`.

### Added

- `getPlugins()`, `getPluginDetector(name)` and `getPluginResults()` on `EnvironmentDetector`. In 1.0.0, detectors registered by plugins could not be reached through any public API.
- CLI `--plugin` accepts ESM and CommonJS plugin files, can be repeated, and adds the plugin detector results to its output (`plugins` in `--json`).
- `'aws-ecs'` in the `CloudProvider` union.

### Changed

- Build switched to tsup. The files are now `dist/index.{js,mjs,d.ts,d.mts}`, `dist/plugins/index.*` and `dist/cli.js`. Deep imports of the old `dist/cjs`, `dist/esm` and `dist/types` paths, which `exports` never allowed, no longer exist. Source maps are no longer published.
- `use()` now takes a `Plugin` instead of `any`.
- The CLI sets `process.exitCode` instead of calling `process.exit()`.
- Behaviour changes you may notice: on Docker hosts, `isDocker`/`isContainer` become `false`; on ECS, `cloud.provider` is `'aws-ecs'` and `isServerless` is `false`; on Xen VMs, `isCloud` becomes `false`; users in look-alike groups are no longer `isAdmin`.
