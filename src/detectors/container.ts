import * as os from 'os';
import type { ContainerInfo } from '@/types';
import { BaseDetector } from '@/core/detector';
import { CONTAINER_FILES, WSL_INDICATORS } from '@/core/constants';
import { fileExists, readFile, isDirectory } from '@/utils/file';
import { getEnv, hasEnv } from '@/utils/process';

/** Files Docker bind-mounts into every container from /var/lib/docker/containers/<id>/. */
const DOCKER_BIND_MOUNTS = new Set(['/etc/hostname', '/etc/hosts', '/etc/resolv.conf']);

/** Container runtime identified from a cgroup path. */
type CgroupRuntime = 'docker' | 'podman' | 'containerd' | 'cri-o' | 'unknown';

interface CgroupSignal {
  runtime?: CgroupRuntime;
  kubernetes: boolean;
}

const CONTAINER_ID = /^[0-9a-f]{12,64}$/;
const HEX_ID = /^[0-9a-f]+$/;

/**
 * systemd scope units that runtimes create for a container (cgroup v2, and cgroup v1
 * with the systemd driver). `libpod-conmon-<id>` and `crio-conmon-<id>` hold the host-side
 * monitor process, not the container, and do not match.
 */
const SCOPE_RUNTIMES: ReadonlyArray<readonly [RegExp, CgroupRuntime]> = [
  [/^docker-[0-9a-f]{12,64}\.scope$/, 'docker'],
  [/^libpod-[0-9a-f]{12,64}(?:\.scope)?$/, 'podman'],
  [/^cri-containerd-[0-9a-f]{12,64}\.scope$/, 'containerd'],
  [/^crio-[0-9a-f]{12,64}\.scope$/, 'cri-o'],
];

/**
 * Reads the container runtime from /proc/<pid>/cgroup by path structure, not by substring,
 * so host processes in units such as `docker-cleanup.service` or `containerd.service` are
 * not mistaken for containers. Recognised layouts:
 * - Docker cgroupfs driver: `/docker/<id>`; systemd driver: `/system.slice/docker-<id>.scope`
 * - Podman: `/machine.slice/libpod-<id>.scope`, rootless `.../user.slice/libpod-<id>.scope/container`,
 *   cgroupfs `/libpod_parent/libpod-<id>`
 * - containerd: `/containerd/<id>`, Kubernetes `cri-containerd-<id>.scope`; CRI-O: `crio-<id>.scope`
 * - Kubernetes pods: any `kubepods` level (`/kubepods/<qos>/pod<uid>/<id>`, `kubepods.slice/...`)
 */
function readCgroupSignal(content: string | null): CgroupSignal | undefined {
  if (!content) {
    return undefined;
  }
  let runtime: CgroupRuntime | undefined;
  let kubernetes = false;
  for (const line of content.split('\n')) {
    // Format: hierarchy-id:controllers:path ("0::/path" on cgroup v2)
    const firstColon = line.indexOf(':');
    const secondColon = firstColon === -1 ? -1 : line.indexOf(':', firstColon + 1);
    if (secondColon === -1) {
      continue;
    }
    const segments = line
      .slice(secondColon + 1)
      .trim()
      .split('/')
      .filter((segment) => segment !== '');
    segments.forEach((segment, index) => {
      const next = segments[index + 1];
      if (
        segment === 'kubepods' ||
        segment.startsWith('kubepods.') ||
        segment.startsWith('kubepods-')
      ) {
        kubernetes = true;
      } else if (segment === 'docker' && next !== undefined) {
        runtime ??= 'docker';
      } else if (segment === 'containerd' && next !== undefined && HEX_ID.test(next)) {
        runtime ??= 'containerd';
      } else {
        const match = SCOPE_RUNTIMES.find(([pattern]) => pattern.test(segment));
        if (match) {
          runtime ??= match[1];
        }
      }
    });
    // cgroupfs-driver pod containers are a bare id below the pod level.
    const leaf = segments[segments.length - 1];
    if (kubernetes && runtime === undefined && leaf !== undefined && CONTAINER_ID.test(leaf)) {
      runtime = 'unknown';
    }
  }
  return runtime !== undefined || kubernetes ? { runtime, kubernetes } : undefined;
}

/** Root filesystem of the container from containers/storage (Podman, CRI-O) or containerd. */
function mountInfoShowsContainerRoot(content: string | null): boolean {
  if (!content) {
    return false;
  }
  return content
    .split('\n')
    .some(
      (line) =>
        line.split(' ')[4] === '/' &&
        (line.includes('/containers/storage/overlay') ||
          line.includes('/io.containerd.snapshotter.')),
    );
}

/**
 * Inspects /proc/self/mountinfo of the current mount namespace. Only the root
 * filesystem and Docker's per-container bind mounts are considered: a Docker
 * *host* also lists `/var/lib/docker/...` overlay and netns mounts for its
 * running containers, which must not make the host look like a container.
 */
function mountInfoShowsDocker(content: string | null): boolean {
  if (!content) {
    return false;
  }
  for (const line of content.split('\n')) {
    // Format: id parent major:minor root mount-point options ... - fstype source super-options
    const fields = line.split(' ');
    const root = fields[3];
    const mountPoint = fields[4];
    if (root === undefined || mountPoint === undefined) {
      continue;
    }
    if (mountPoint === '/' && line.includes('/docker/')) {
      return true;
    }
    if (DOCKER_BIND_MOUNTS.has(mountPoint) && root.includes('/docker/containers/')) {
      return true;
    }
  }
  return false;
}

export class ContainerDetector extends BaseDetector<ContainerInfo> {
  public readonly name = 'container';

  protected performDetection(): ContainerInfo {
    // cgroup v1 (and cgroup v2 with the host cgroup namespace) shows the container path,
    // e.g. "12:cpu:/docker/<id>" or "0::/system.slice/docker-<id>.scope".
    const cgroup =
      readCgroupSignal(readFile('/proc/self/cgroup')) ??
      readCgroupSignal(readFile('/proc/1/cgroup'));
    const containerEnv = readFile(CONTAINER_FILES.CONTAINER_ENV);

    const isDocker = this.detectDocker(cgroup);
    // Podman writes engine="podman-<version>" to /run/.containerenv and sets container=podman.
    const isPodman =
      !isDocker &&
      (cgroup?.runtime === 'podman' ||
        (containerEnv?.includes('engine="podman') ?? false) ||
        getEnv('container') === 'podman');
    // Other runtimes: CRI-O/Buildah (/run/.containerenv), containerd, Kubernetes pod cgroups.
    const isOtherContainer =
      !isDocker &&
      !isPodman &&
      (cgroup !== undefined ||
        containerEnv !== null ||
        fileExists(CONTAINER_FILES.CONTAINER_ENV) ||
        mountInfoShowsContainerRoot(readFile('/proc/self/mountinfo')));
    const wslInfo = this.detectWSL(isDocker || isPodman || isOtherContainer);
    const isKubernetes = (cgroup?.kubernetes ?? false) || this.detectKubernetes();
    const isContainer = isDocker || isPodman || isOtherContainer || wslInfo.isWSL || isKubernetes;

    let containerType: ContainerInfo['containerType'];
    if (isDocker) {
      containerType = 'docker';
    } else if (isPodman) {
      containerType = 'podman';
    } else if (wslInfo.isWSL) {
      containerType = 'wsl';
    } else if (isKubernetes) {
      containerType = 'kubernetes';
    } else if (isContainer) {
      containerType = 'unknown';
    }

    return {
      isContainer,
      isDocker,
      isPodman,
      isWSL: wslInfo.isWSL,
      isKubernetes,
      containerType,
      wslVersion: wslInfo.version,
      wslDistro: wslInfo.distro,
    };
  }

  private detectDocker(cgroup: CgroupSignal | undefined): boolean {
    // Docker creates /.dockerenv in every container (/.dockerinit on very old releases).
    if (fileExists(CONTAINER_FILES.DOCKER_ENV) || fileExists(CONTAINER_FILES.DOCKER_INIT)) {
      return true;
    }

    if (cgroup?.runtime === 'docker') {
      return true;
    }

    // cgroup v2 with a private cgroup namespace only shows "0::/", so fall back to mounts.
    return mountInfoShowsDocker(readFile('/proc/self/mountinfo'));
  }

  private detectWSL(insideContainer: boolean): {
    isWSL: boolean;
    version?: number;
    distro?: string;
  } {
    // Windows doesn't have WSL when running natively
    if (os.platform() === 'win32') {
      return { isWSL: false };
    }

    // Check environment variable
    const wslDistro = getEnv(WSL_INDICATORS.ENV_VAR);
    if (wslDistro) {
      return {
        isWSL: true,
        version: this.getWSLVersion(),
        distro: wslDistro,
      };
    }

    // A container started by Docker Desktop's WSL 2 backend shares the WSL kernel, so the
    // kernel-level signals below are also visible there. That is not a WSL distribution.
    if (insideContainer) {
      return { isWSL: false };
    }

    // Check /proc/version for Microsoft
    const procVersion = readFile('/proc/version');
    if (
      procVersion &&
      procVersion.toLowerCase().includes(WSL_INDICATORS.PROC_VERSION.toLowerCase())
    ) {
      return {
        isWSL: true,
        version: this.getWSLVersion(),
        distro: this.getWSLDistro(),
      };
    }

    // Check for WSL interop file
    if (fileExists(WSL_INDICATORS.PROC_SYS) || isDirectory(CONTAINER_FILES.WSL_INTEROP)) {
      return {
        isWSL: true,
        version: this.getWSLVersion(),
        distro: this.getWSLDistro(),
      };
    }

    // Check for WSL-specific environment variables
    if (hasEnv('WSLENV') || hasEnv('WSL_INTEROP')) {
      return {
        isWSL: true,
        version: this.getWSLVersion(),
        distro: this.getWSLDistro(),
      };
    }

    return { isWSL: false };
  }

  private detectKubernetes(): boolean {
    // Check for Kubernetes service account
    if (isDirectory(CONTAINER_FILES.KUBERNETES_SERVICE)) {
      return true;
    }

    // Check for Kubernetes environment variables
    if (hasEnv('KUBERNETES_SERVICE_HOST') || hasEnv('KUBERNETES_PORT')) {
      return true;
    }

    // Service account token mounted without a readable parent directory
    return fileExists('/var/run/secrets/kubernetes.io/serviceaccount/token');
  }

  private getWSLVersion(): number | undefined {
    const procVersion = readFile('/proc/version');
    if (!procVersion) {
      return undefined;
    }
    // WSL 2 kernels are built by Microsoft as "<ver>-microsoft-standard[-WSL2]" (lowercase),
    // WSL 1 reports the Windows build as "4.4.0-<build>-Microsoft" (capitalised).
    if (/WSL2|microsoft-standard/i.test(procVersion)) {
      return 2;
    }
    if (procVersion.includes('Microsoft')) {
      return 1;
    }
    if (procVersion.includes('microsoft')) {
      return 2;
    }
    if (procVersion.includes('WSL')) {
      const kernelMatch = procVersion.match(/(\d+)\.\d+\.\d+/);
      return parseInt(kernelMatch?.[1] ?? '0', 10) >= 5 ? 2 : 1;
    }
    return undefined;
  }

  private getWSLDistro(): string | undefined {
    // First check environment variable
    const envDistro = getEnv(WSL_INDICATORS.ENV_VAR);
    if (envDistro) {
      return envDistro;
    }

    // Try to read from /etc/os-release
    const osRelease = readFile('/etc/os-release');
    if (osRelease) {
      const nameMatch = osRelease.match(/^NAME="?(.+?)"?$/m);
      if (nameMatch) {
        return nameMatch[1];
      }
    }

    return undefined;
  }
}
