import * as os from 'os';
import type { PrivilegeInfo } from '@/types';
import { BaseDetector } from '@/core/detector';
import { getUID, getGID, getUsername, isRoot, execSync } from '@/utils/process';

const UNIX_ADMIN_GROUPS = new Set(['admin', 'sudo', 'wheel', 'root']);

export class PrivilegeDetector extends BaseDetector<PrivilegeInfo> {
  public readonly name = 'privileges';

  protected performDetection(): PrivilegeInfo {
    const platform = os.platform();
    const uid = getUID();
    const gid = getGID();
    const username = getUsername();
    const isRootUser = isRoot();
    const isAdminUser = this.isAdmin(platform);
    const isElevated = isRootUser || isAdminUser;

    return {
      isElevated,
      isRoot: isRootUser,
      isAdmin: isAdminUser,
      uid,
      gid,
      username,
    };
  }

  private isAdmin(platform: NodeJS.Platform): boolean {
    switch (platform) {
      case 'win32':
        return this.isWindowsAdmin();
      case 'darwin':
      case 'linux':
        return this.isUnixAdmin();
      default:
        return false;
    }
  }

  private isWindowsAdmin(): boolean {
    // `net session` only succeeds in an elevated (administrator) process.
    return execSync('net session 2>nul') !== null;
  }

  private isUnixAdmin(): boolean {
    // On Unix systems, check if user is root (UID 0)
    if (isRoot()) {
      return true;
    }

    // Check whether the user belongs to an administrative group. Group names are matched
    // exactly: "lpadmin" (printer admins) or "sudoers-audit" are not administrative groups.
    const groups = execSync('groups');
    if (!groups) {
      return false;
    }
    return groups.split(/\s+/).some((group) => UNIX_ADMIN_GROUPS.has(group.toLowerCase()));
  }
}
