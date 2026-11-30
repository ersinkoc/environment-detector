import * as os from 'os';
import type { ContainerInfo } from '@/types';
import { BaseDetector } from '@/core/detector';
import { CONTAINER_FILES, WSL_INDICATORS } from '@/core/constants';
import { fileExists, readFile, isDirectory } from '@/utils/file';
import { getEnv, hasEnv } from '@/utils/process';

/** Files Docker bind-mounts into every container from /var/lib/docker/containers/<id>/. */
const DOCKER_BIND_MOUNTS = new Set(['/etc/hostname', '/etc/hosts', '/etc/resolv.conf']);

function cgroupMentionsDocker(content: string | null): boolean {
  return content !== null && (content.includes('docker') || content.includes('containerd'));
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
    const isDocker = this.detectDocker();
    const wslInfo = this.detectWSL(isDocker);
    const isKubernetes = this.detectKubernetes();
    const isContainer = isDocker || wslInfo.isWSL || isKubernetes;

    let containerType: ContainerInfo['containerType'];
    if (isDocker) {
      containerType = 'docker';
    } else if (wslInfo.isWSL) {
      containerType = 'wsl';
    } else if (isKubernetes) {
      containerType = 'kubernetes';
    }

    return {
      isContainer,
      isDocker,
      isWSL: wslInfo.isWSL,
      isKubernetes,
      containerType,
      wslVersion: wslInfo.version,
      wslDistro: wslInfo.distro,
    };
  }

  private detectDocker(): boolean {
    // Docker creates /.dockerenv in every container (/.dockerinit on very old releases).
    if (fileExists(CONTAINER_FILES.DOCKER_ENV) || fileExists(CONTAINER_FILES.DOCKER_INIT)) {
      return true;
    }

    // cgroup v1 (and cgroup v2 with the host cgroup namespace) shows the container path,
    // e.g. "12:cpu:/docker/<id>" or "0::/system.slice/docker-<id>.scope".
    if (cgroupMentionsDocker(readFile('/proc/self/cgroup'))) {
      return true;
    }
    if (cgroupMentionsDocker(readFile('/proc/1/cgroup'))) {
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
