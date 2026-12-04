export interface EnvironmentInfo {
  os: OSInfo;
  container: ContainerInfo;
  ci: CIInfo;
  cloud: CloudInfo;
  node: NodeInfo;
  privileges: PrivilegeInfo;
  mode: EnvironmentMode;
}

export interface OSInfo {
  platform: NodeJS.Platform;
  type: 'windows' | 'macos' | 'linux' | 'unknown';
  version: string;
  release: string;
  arch: string;
  isWindows: boolean;
  isMacOS: boolean;
  isLinux: boolean;
}

export interface ContainerInfo {
  isContainer: boolean;
  isDocker: boolean;
  /**
   * Podman container (`/run/.containerenv` from Podman, `libpod-<id>` cgroup, `container=podman`).
   * Always set by the built-in detector; optional so objects built against 1.2.x still type-check.
   */
  isPodman?: boolean;
  isWSL: boolean;
  isKubernetes: boolean;
  containerType?: 'docker' | 'podman' | 'wsl' | 'kubernetes' | 'unknown';
  wslVersion?: number;
  wslDistro?: string;
}

export interface CIInfo {
  isCI: boolean;
  name?: string;
  isPR?: boolean;
  provider?: CIProvider;
}

export type CIProvider =
  | 'github-actions'
  | 'gitlab-ci'
  | 'jenkins'
  | 'circleci'
  | 'travis-ci'
  | 'azure-pipelines'
  | 'bitbucket-pipelines'
  | 'teamcity'
  | 'appveyor'
  | 'codebuild'
  | 'unknown';

export interface CloudInfo {
  isCloud: boolean;
  provider?: CloudProvider;
  isServerless: boolean;
  functionName?: string;
  region?: string;
}

export type CloudProvider =
  | 'aws-lambda'
  | 'google-cloud-functions'
  | 'azure-functions'
  | 'vercel'
  | 'netlify'
  | 'cloudflare-workers'
  | 'aws-ecs'
  | 'unknown';

export interface NodeInfo {
  version: string;
  major: number;
  minor: number;
  patch: number;
  arch: string;
  platform: NodeJS.Platform;
}

export interface PrivilegeInfo {
  /**
   * The process runs with administrator rights right now: on Unix its effective uid is 0
   * (root, `sudo`, a setuid binary); on Windows it is an elevated process. Merely belonging
   * to the sudo/wheel/admin group does not count.
   */
  isElevated: boolean;
  /** The process's real uid is 0 (Unix). */
  isRoot: boolean;
  /**
   * Unix: root, or a member of the `sudo`, `wheel`, `admin` or `root` group (allowed to
   * elevate, not necessarily elevated). Windows: an elevated administrator process.
   */
  isAdmin: boolean;
  uid?: number;
  gid?: number;
  username?: string;
}

export type EnvironmentMode = 'development' | 'production' | 'test' | 'staging';

export interface DetectorOptions {
  cache?: boolean;
  cacheTimeout?: number;
  async?: boolean;
}

export interface Detector<T = unknown> {
  name: string;
  detect(): T | Promise<T>;
  reset?(): void;
}

export interface CacheEntry<T = unknown> {
  value: T;
  timestamp: number;
  timeout: number;
}
