/**
 * /proc contents used to test the container detector on real signals.
 * DOCKER_CGROUP2_CONTAINER and DOCKER_HOST were captured on a Linux host running
 * Docker 29 (lists shortened); the others follow the documented kernel formats.
 */

/** Docker 29 (containerd image store), cgroup v2, private cgroup namespace. */
export const DOCKER_CGROUP2_CONTAINER = {
  cgroup: '0::/\n',
  mountinfo: [
    '7323 7217 0:153 / / rw,relatime - overlay overlay rw,lowerdir=/var/lib/containerd/io.containerd.snapshotter.v1.overlayfs/snapshots/54297/fs,upperdir=/var/lib/containerd/io.containerd.snapshotter.v1.overlayfs/snapshots/54298/fs,workdir=/var/lib/containerd/io.containerd.snapshotter.v1.overlayfs/snapshots/54298/work',
    '7325 7323 0:183 / /proc rw,nosuid,nodev,noexec,relatime - proc proc rw',
    '7329 7328 0:30 / /sys/fs/cgroup ro,nosuid,nodev,noexec,relatime - cgroup2 cgroup rw,nsdelegate,memory_recursiveprot',
    '7422 7323 259:6 /var/lib/docker/containers/127318ae0de5cc69da0bea58ce40a0a0c1dd9b1c5aefc7691d2ef12f544bc0c3/hostname /etc/hostname rw,relatime - ext4 /dev/nvme0n1p6 rw',
    '7423 7323 259:6 /var/lib/docker/containers/127318ae0de5cc69da0bea58ce40a0a0c1dd9b1c5aefc7691d2ef12f544bc0c3/hosts /etc/hosts rw,relatime - ext4 /dev/nvme0n1p6 rw',
    '7424 7323 259:6 /var/lib/docker/containers/127318ae0de5cc69da0bea58ce40a0a0c1dd9b1c5aefc7691d2ef12f544bc0c3/resolv.conf /etc/resolv.conf rw,relatime - ext4 /dev/nvme0n1p6 rw',
  ].join('\n'),
};

/** Docker with the overlay2 storage driver: the root mount itself lives under /var/lib/docker. */
export const DOCKER_OVERLAY2_ROOT_MOUNT =
  '1205 1164 0:62 / / rw,relatime master:477 - overlay overlay rw,lowerdir=/var/lib/docker/overlay2/l/ABC:/var/lib/docker/overlay2/l/DEF,upperdir=/var/lib/docker/overlay2/0f1e/diff,workdir=/var/lib/docker/overlay2/0f1e/work\n';

/** Linux desktop host (not a container) that runs Docker containers. */
export const DOCKER_HOST = {
  cgroup:
    '0::/user.slice/user-1000.slice/user@1000.service/app.slice/ptyxis-spawn-6890f415.scope\n',
  mountinfo: [
    '44 1 259:6 / / rw,relatime shared:1 - ext4 /dev/nvme0n1p6 rw',
    '2477 44 0:85 / /var/lib/docker/rootfs/overlayfs/747bc77976df146de281689b5059800c4b100398223fc0371822fc004c3eb86d rw,relatime shared:1407 - overlay overlay rw,lowerdir=/var/lib/containerd/io.containerd.snapshotter.v1.overlayfs/snapshots/25559/fs,upperdir=/var/lib/containerd/io.containerd.snapshotter.v1.overlayfs/snapshots/25560/fs',
    '2499 34 0:5 net:[4026533324] /run/docker/netns/19d8e05c5128 rw shared:1428 - nsfs nsfs rw',
  ].join('\n'),
};

/** cgroup v1 inside Docker. */
export const DOCKER_CGROUP1 =
  '12:memory:/docker/3601745b3bd54d9780436faa5f0e4f72bb46231663bb99a6bb892764917832c2\n11:cpu,cpuacct:/docker/3601745b3bd54d9780436faa5f0e4f72bb46231663bb99a6bb892764917832c2\n';

/** cgroup v2 inside Docker started with --cgroupns=host (systemd driver). */
export const DOCKER_CGROUP2_HOST_NS =
  '0::/system.slice/docker-3601745b3bd54d9780436faa5f0e4f72bb46231663bb99a6bb892764917832c2.scope\n';

export const PROC_VERSION = {
  wsl1: 'Linux version 4.4.0-19041-Microsoft (Microsoft@Microsoft.com) (gcc version 5.4.0 (GCC) ) #1237-Microsoft Sat Sep 11 14:32:00 PST 2021\n',
  wsl2: 'Linux version 5.15.153.1-microsoft-standard-WSL2 (root@941d701f84f1) (gcc (GCC) 12.2.0, GNU ld (GNU Binutils) 2.40) #1 SMP Fri Mar 29 23:14:13 UTC 2024\n',
  wsl2Kernel419:
    'Linux version 4.19.128-microsoft-standard (oe-user@oe-host) (gcc version 8.2.0 (GCC)) #1 SMP Tue Jun 23 12:58:10 UTC 2020\n',
  linux:
    'Linux version 6.8.0-45-generic (buildd@lcy02-amd64-115) (x86_64-linux-gnu-gcc-13 (Ubuntu 13.2.0-23ubuntu4) 13.2.0) #45-Ubuntu SMP PREEMPT_DYNAMIC\n',
};

const CONTAINER_ID = '9d3fa1c0e5b2a4f6c8d7e9b1a3c5e7f9d1b3a5c7e9f1a3b5c7d9e1f3a5b7c9d1';

/** Host processes in systemd units whose names merely contain "docker"/"containerd" (not containers). */
export const HOST_UNIT_CGROUPS = [
  '0::/system.slice/docker-cleanup.service\n',
  '0::/system.slice/containerd.service\n',
  '0::/system.slice/docker.service\n',
  '0::/user.slice/user-1000.slice/user@1000.service/app.slice/app-docker\\x2ddesktop.scope\n',
  `0::/machine.slice/libpod-conmon-${CONTAINER_ID}.scope\n`,
  '12:memory:/system.slice/docker.socket\n11:cpu:/user.slice\n',
];

/** Podman: /run/.containerenv (always written by Podman) and its cgroup layouts. */
export const PODMAN = {
  containerenv: `engine="podman-4.9.3"\nname="web"\nid="${CONTAINER_ID}"\nimage="docker.io/library/node:22"\nimageid="1a2b"\nrootless=1\ngraphRootMounted=1\n`,
  cgroup2HostNs: `0::/machine.slice/libpod-${CONTAINER_ID}.scope/container\n`,
  cgroup2Rootless: `0::/user.slice/user-1000.slice/user@1000.service/user.slice/libpod-${CONTAINER_ID}.scope/container\n`,
  cgroup1: `12:memory:/libpod_parent/libpod-${CONTAINER_ID}\n11:cpu,cpuacct:/libpod_parent/libpod-${CONTAINER_ID}\n`,
};

/** Kubernetes pod containers on different runtimes and cgroup drivers. */
export const KUBERNETES = {
  containerdSystemd: `0::/kubepods.slice/kubepods-burstable.slice/kubepods-burstable-pod0f1e2d3c_1111_2222_3333_444455556666.slice/cri-containerd-${CONTAINER_ID}.scope\n`,
  crioSystemd: `0::/kubepods.slice/kubepods-besteffort.slice/kubepods-besteffort-pod0f1e2d3c_1111_2222_3333_444455556666.slice/crio-${CONTAINER_ID}.scope\n`,
  dockerSystemd: `0::/kubepods.slice/kubepods-pod0f1e2d3c_1111_2222_3333_444455556666.slice/docker-${CONTAINER_ID}.scope\n`,
  cgroupfsV1: `12:memory:/kubepods/besteffort/pod0f1e2d3c-1111-2222-3333-444455556666/${CONTAINER_ID}\n11:cpu,cpuacct:/kubepods/besteffort/pod0f1e2d3c-1111-2222-3333-444455556666/${CONTAINER_ID}\n`,
};

/** Root filesystem lines of /proc/self/mountinfo with a private cgroup namespace ("0::/"). */
export const ROOT_MOUNTS = {
  containersStorage:
    '1406 1325 0:105 / / rw,relatime - overlay overlay rw,lowerdir=/var/lib/containers/storage/overlay/l/ABC,upperdir=/var/lib/containers/storage/overlay/7f3e/diff,workdir=/var/lib/containers/storage/overlay/7f3e/work\n',
  containerdSnapshotter:
    '1120 1050 0:92 / / rw,relatime - overlay overlay rw,lowerdir=/var/lib/containerd/io.containerd.snapshotter.v1.overlayfs/snapshots/12/fs,upperdir=/var/lib/containerd/io.containerd.snapshotter.v1.overlayfs/snapshots/13/fs,workdir=/var/lib/containerd/io.containerd.snapshotter.v1.overlayfs/snapshots/13/work\n',
};
