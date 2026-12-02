import type { MockedFunction } from 'vitest';
import * as os from 'os';
import { ContainerDetector } from '../../../src/detectors/container';
import type { ContainerInfo } from '../../../src/types';
import { useIsolatedEnv } from '../../helpers/env';
import { DIR, useVirtualFs } from '../../helpers/virtual-fs';
import type * as fs from 'fs';
import {
  DOCKER_CGROUP1,
  DOCKER_CGROUP2_CONTAINER,
  DOCKER_CGROUP2_HOST_NS,
  DOCKER_HOST,
  DOCKER_OVERLAY2_ROOT_MOUNT,
  HOST_UNIT_CGROUPS,
  KUBERNETES,
  PODMAN,
  PROC_VERSION,
  ROOT_MOUNTS,
} from '../../fixtures/signals';

vi.mock('fs', async (importOriginal) =>
  (await import('../../helpers/virtual-fs')).virtualFsModule(await importOriginal<typeof fs>()),
);
vi.mock('os', async (importOriginal) => ({
  ...(await importOriginal<typeof os>()),
  platform: vi.fn(() => 'linux'),
}));

describe('ContainerDetector on real /proc signals', () => {
  const setEnv = useIsolatedEnv();
  const setFs = useVirtualFs();
  const detect = (): ContainerInfo =>
    new ContainerDetector({ cache: false }).detect() as ContainerInfo;

  const platform = os.platform as MockedFunction<typeof os.platform>;

  beforeEach(() => {
    platform.mockReturnValue('linux');
  });

  describe('Docker', () => {
    it('detects /.dockerenv', () => {
      setFs({ '/.dockerenv': '' });
      expect(detect()).toMatchObject({
        isDocker: true,
        isContainer: true,
        containerType: 'docker',
      });
    });

    it('detects cgroup v1 docker paths', () => {
      setFs({ '/proc/self/cgroup': DOCKER_CGROUP1 });
      expect(detect().isDocker).toBe(true);
    });

    it('detects a cgroup v2 docker-<id>.scope (host cgroup namespace)', () => {
      setFs({ '/proc/self/cgroup': DOCKER_CGROUP2_HOST_NS });
      expect(detect().isDocker).toBe(true);
    });

    it('detects cgroup v2 + private namespace ("0::/") through Docker bind mounts', () => {
      setFs({
        '/proc/self/cgroup': DOCKER_CGROUP2_CONTAINER.cgroup,
        '/proc/1/cgroup': DOCKER_CGROUP2_CONTAINER.cgroup,
        '/proc/self/mountinfo': DOCKER_CGROUP2_CONTAINER.mountinfo,
      });
      expect(detect().isDocker).toBe(true);
    });

    it('detects an overlay2 root filesystem under /var/lib/docker', () => {
      setFs({ '/proc/self/cgroup': '0::/\n', '/proc/self/mountinfo': DOCKER_OVERLAY2_ROOT_MOUNT });
      expect(detect().isDocker).toBe(true);
    });

    it('does not report a Docker *host* as a container (regression)', () => {
      // A host lists its containers' overlay and netns mounts in its own mountinfo.
      setFs({
        '/proc/self/cgroup': DOCKER_HOST.cgroup,
        '/proc/1/cgroup': '0::/init.scope\n',
        '/proc/self/mountinfo': DOCKER_HOST.mountinfo,
        '/proc/version': PROC_VERSION.linux,
      });
      expect(detect()).toEqual({
        isContainer: false,
        isDocker: false,
        isPodman: false,
        isWSL: false,
        isKubernetes: false,
        containerType: undefined,
        wslVersion: undefined,
        wslDistro: undefined,
      });
    });
  });

  describe('WSL', () => {
    it('detects WSL 1 from /proc/version', () => {
      setFs({ '/proc/version': PROC_VERSION.wsl1 });
      expect(detect()).toMatchObject({ isWSL: true, wslVersion: 1, containerType: 'wsl' });
    });

    it('detects WSL 2 from /proc/version', () => {
      setFs({ '/proc/version': PROC_VERSION.wsl2 });
      expect(detect()).toMatchObject({ isWSL: true, wslVersion: 2 });
    });

    it('reports version 2 for early WSL 2 kernels (4.19-microsoft-standard) (regression)', () => {
      setFs({ '/proc/version': PROC_VERSION.wsl2Kernel419 });
      expect(detect()).toMatchObject({ isWSL: true, wslVersion: 2 });
    });

    it('uses WSL_DISTRO_NAME for the distribution', () => {
      setEnv({ WSL_DISTRO_NAME: 'Ubuntu-24.04' });
      setFs({ '/proc/version': PROC_VERSION.wsl2 });
      expect(detect()).toMatchObject({ isWSL: true, wslVersion: 2, wslDistro: 'Ubuntu-24.04' });
    });

    it('falls back to /etc/os-release NAME for the distribution', () => {
      setFs({
        '/proc/version': PROC_VERSION.wsl2,
        '/etc/os-release': 'NAME="Debian GNU/Linux"\nID=debian\n',
      });
      expect(detect().wslDistro).toBe('Debian GNU/Linux');
    });

    it('detects the WSL interop binfmt entry', () => {
      setFs({ '/proc/sys/fs/binfmt_misc/WSLInterop': 'enabled\n' });
      expect(detect().isWSL).toBe(true);
    });

    it('does not report WSL inside a Docker Desktop container on the WSL 2 kernel (regression)', () => {
      setFs({ '/.dockerenv': '', '/proc/version': PROC_VERSION.wsl2 });
      expect(detect()).toMatchObject({ isDocker: true, isWSL: false, containerType: 'docker' });
    });

    it.each([
      ['custom lowercase microsoft kernel', 'Linux version 5.10.16.3-microsoft-custom #1 SMP', 2],
      ['custom WSL kernel >= 5', 'Linux version 6.1.0-WSL-custom #1 SMP', 2],
      ['custom WSL kernel < 5', 'Linux version 4.9.0-WSL #1 SMP', 1],
      ['WSL kernel without a version number', 'Linux version WSL', 1],
      ['plain Linux kernel', PROC_VERSION.linux, undefined],
    ])('derives the WSL version from a %s', (_label, procVersion, version) => {
      setEnv({ WSL_DISTRO_NAME: 'Ubuntu' });
      setFs({ '/proc/version': procVersion });
      expect(detect()).toMatchObject({ isWSL: true, wslVersion: version });
    });

    it('leaves the WSL version undefined when /proc/version is unreadable', () => {
      setEnv({ WSLENV: 'PATH/l' });
      setFs({ '/proc/version': { error: 'EACCES' } });
      expect(detect()).toMatchObject({ isWSL: true, wslVersion: undefined });
    });

    it('is never WSL on native Windows', () => {
      platform.mockReturnValue('win32');
      setEnv({ WSL_DISTRO_NAME: 'Ubuntu' });
      expect(detect().isWSL).toBe(false);
    });
  });

  describe('Kubernetes', () => {
    it('detects the service account directory', () => {
      setFs({ '/var/run/secrets/kubernetes.io': DIR });
      expect(detect()).toMatchObject({ isKubernetes: true, containerType: 'kubernetes' });
    });

    it('detects KUBERNETES_SERVICE_HOST', () => {
      setEnv({ KUBERNETES_SERVICE_HOST: '10.0.0.1' });
      expect(detect().isKubernetes).toBe(true);
    });

    it('detects a service account token whose parent directory cannot be stat-ed', () => {
      setFs({
        '/var/run/secrets/kubernetes.io': { error: 'EACCES' },
        '/var/run/secrets/kubernetes.io/serviceaccount/token': 'jwt',
      });
      expect(detect().isKubernetes).toBe(true);
    });
  });

  describe('cgroup path structure', () => {
    it.each(HOST_UNIT_CGROUPS)('does not report a host process in %j as a container', (cgroup) => {
      setFs({ '/proc/self/cgroup': cgroup, '/proc/1/cgroup': '0::/init.scope\n' });
      expect(detect()).toMatchObject({ isContainer: false, isDocker: false, isPodman: false });
    });
  });

  describe('Podman', () => {
    it('detects /run/.containerenv written by Podman (private cgroup namespace)', () => {
      setFs({ '/run/.containerenv': PODMAN.containerenv, '/proc/self/cgroup': '0::/\n' });
      expect(detect()).toMatchObject({
        isContainer: true,
        isDocker: false,
        isPodman: true,
        containerType: 'podman',
      });
    });

    it.each([PODMAN.cgroup2HostNs, PODMAN.cgroup2Rootless, PODMAN.cgroup1])(
      'detects the libpod cgroup %j',
      (cgroup) => {
        setFs({ '/proc/self/cgroup': cgroup });
        expect(detect()).toMatchObject({ isPodman: true, containerType: 'podman' });
      },
    );

    it('detects container=podman', () => {
      setEnv({ container: 'podman' });
      expect(detect()).toMatchObject({ isPodman: true, containerType: 'podman' });
    });

    it('reports an empty /run/.containerenv (CRI-O, Buildah) as an unknown container', () => {
      setFs({ '/run/.containerenv': '' });
      expect(detect()).toMatchObject({
        isContainer: true,
        isPodman: false,
        containerType: 'unknown',
      });
    });
  });

  describe('Kubernetes runtimes', () => {
    it.each([
      ['containerd (systemd driver)', KUBERNETES.containerdSystemd],
      ['CRI-O (systemd driver)', KUBERNETES.crioSystemd],
      ['cgroupfs driver (cgroup v1)', KUBERNETES.cgroupfsV1],
    ])('reports a %s pod as a Kubernetes container, not Docker', (_name, cgroup) => {
      setFs({ '/proc/self/cgroup': cgroup });
      expect(detect()).toMatchObject({
        isContainer: true,
        isDocker: false,
        isKubernetes: true,
        containerType: 'kubernetes',
      });
    });

    it('still reports a pod on the Docker runtime as Docker', () => {
      setFs({ '/proc/self/cgroup': KUBERNETES.dockerSystemd });
      setEnv({ KUBERNETES_SERVICE_HOST: '10.96.0.1' });
      expect(detect()).toMatchObject({
        isDocker: true,
        isKubernetes: true,
        containerType: 'docker',
      });
    });
  });

  describe('root filesystem (private cgroup namespace)', () => {
    it.each([ROOT_MOUNTS.containersStorage, ROOT_MOUNTS.containerdSnapshotter])(
      'reports a containers/storage or containerd root as an unknown container',
      (mountinfo) => {
        setFs({ '/proc/self/cgroup': '0::/\n', '/proc/self/mountinfo': mountinfo });
        expect(detect()).toMatchObject({
          isContainer: true,
          isDocker: false,
          containerType: 'unknown',
        });
      },
    );
  });

  describe('unreadable or missing files', () => {
    it('reports nothing (and does not throw) when every probe fails with EACCES', () => {
      const denied = { error: 'EACCES' };
      setFs({
        '/.dockerenv': denied,
        '/.dockerinit': denied,
        '/proc/self/cgroup': denied,
        '/proc/1/cgroup': denied,
        '/proc/self/mountinfo': denied,
        '/proc/version': denied,
        '/proc/sys/fs/binfmt_misc/WSLInterop': denied,
        '/run/WSL': denied,
        '/var/run/secrets/kubernetes.io': denied,
        '/var/run/secrets/kubernetes.io/serviceaccount/token': denied,
      });
      expect(detect().isContainer).toBe(false);
    });

    it('reports nothing on systems without /proc (macOS)', () => {
      platform.mockReturnValue('darwin');
      setFs({});
      expect(detect().isContainer).toBe(false);
    });
  });
});
