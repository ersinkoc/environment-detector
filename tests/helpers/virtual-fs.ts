import type * as fs from 'fs';

/**
 * Deterministic stand-in for the parts of `fs` the detectors use. Paths map to
 * file contents, `DIR` for directories, or an errno code to throw (e.g. EACCES).
 * Anything not listed does not exist (ENOENT), independent of the host machine.
 *
 * Usage (vi.mock is hoisted, so the factory must import this module):
 *   vi.mock('fs', async (importOriginal) =>
 *     (await import('../../helpers/virtual-fs')).virtualFsModule(await importOriginal()),
 *   );
 */
export const DIR = 'virtual-fs:directory';
export type VirtualEntry = string | { error: string };
export type VirtualTree = Record<string, VirtualEntry>;

let tree: VirtualTree = {};

function lookup(path: fs.PathLike): string {
  const key = String(path);
  const entry = tree[key];
  if (entry === undefined) {
    throw Object.assign(new Error(`ENOENT: no such file or directory, '${key}'`), {
      code: 'ENOENT',
    });
  }
  if (typeof entry === 'object') {
    throw Object.assign(new Error(`${entry.error}: '${key}'`), { code: entry.error });
  }
  return entry;
}

export function setVirtualFs(next: VirtualTree): void {
  tree = next;
}

export function virtualFsModule(actual: typeof fs): typeof fs {
  return {
    ...actual,
    accessSync: (path: fs.PathLike): void => {
      lookup(path);
    },
    readFileSync: (path: fs.PathLike): string => {
      const entry = lookup(path);
      if (entry === DIR) {
        throw Object.assign(new Error('EISDIR'), { code: 'EISDIR' });
      }
      return entry;
    },
    statSync: (path: fs.PathLike): fs.Stats => {
      const entry = lookup(path);
      return { isDirectory: () => entry === DIR, isFile: () => entry !== DIR } as fs.Stats;
    },
  } as unknown as typeof fs;
}

/** Resets the virtual tree before each test and returns its setter. */
export function useVirtualFs(): (next: VirtualTree) => void {
  beforeEach(() => {
    tree = {};
  });
  return setVirtualFs;
}
