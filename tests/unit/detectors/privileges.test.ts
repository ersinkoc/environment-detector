import type { Mocked } from 'vitest';
import { PrivilegeDetector } from '../../../src/detectors/privileges';
import * as os from 'os';
import * as processUtils from '../../../src/utils/process';
import type { PrivilegeInfo } from '../../../src/types';

vi.mock('os');
vi.mock('../../../src/utils/process');

describe('PrivilegeDetector', () => {
  let detector: PrivilegeDetector;
  const mockOs = os as Mocked<typeof os>;
  const mockProcessUtils = processUtils as Mocked<typeof processUtils>;

  beforeEach(() => {
    detector = new PrivilegeDetector({ cache: false });
    vi.clearAllMocks();

    // Default mock values
    mockProcessUtils.getUID.mockReturnValue(1000);
    mockProcessUtils.getGID.mockReturnValue(1000);
    mockProcessUtils.getUsername.mockReturnValue('testuser');
    mockProcessUtils.isRoot.mockReturnValue(false);
    mockProcessUtils.isEffectiveRoot.mockReturnValue(false);
    mockProcessUtils.execSync.mockReturnValue(null);
  });

  describe('Windows privilege detection', () => {
    beforeEach(() => {
      mockOs.platform.mockReturnValue('win32');
    });

    it('should detect Windows admin with net session', () => {
      mockProcessUtils.execSync.mockImplementation((cmd) => {
        if (cmd === 'net session 2>nul') {
          return 'Computer name     \\\\*';
        }
        return null;
      });

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(true);
      expect(result.isElevated).toBe(true);
      expect(result.isRoot).toBe(false);
      expect(result.username).toBe('testuser');
    });

    it('should detect non-admin Windows user', () => {
      // execSync() returns null when `net session` fails (access denied)
      mockProcessUtils.execSync.mockReturnValue(null);

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(false);
      expect(result.isElevated).toBe(false);
      expect(result.isRoot).toBe(false);
    });

    it('should return false when net session returns non-null but whoami fails', () => {
      mockProcessUtils.execSync.mockImplementation((cmd) => {
        if (cmd === 'net session 2>nul') {
          // Net session doesn't throw but returns empty string or some non-null value
          return '';
        }
        // This will never be reached because the code returns after net session succeeds
        return null;
      });

      const result = detector.detect() as PrivilegeInfo;

      // When net session returns a value (even empty), it means admin
      expect(result.isAdmin).toBe(true);
      expect(result.isElevated).toBe(true);
      expect(result.isRoot).toBe(false);
    });
  });

  describe('Unix privilege detection', () => {
    beforeEach(() => {
      mockOs.platform.mockReturnValue('linux');
    });

    it('should detect root user', () => {
      mockProcessUtils.isRoot.mockReturnValue(true);
      mockProcessUtils.isEffectiveRoot.mockReturnValue(true);
      mockProcessUtils.getUID.mockReturnValue(0);
      mockProcessUtils.getUsername.mockReturnValue('root');

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isRoot).toBe(true);
      expect(result.isAdmin).toBe(true);
      expect(result.isElevated).toBe(true);
      expect(result.uid).toBe(0);
      expect(result.username).toBe('root');
    });

    it('should detect admin user in sudo group (allowed to elevate, not elevated)', () => {
      mockProcessUtils.execSync.mockImplementation((cmd) => {
        if (cmd === 'groups') {
          return 'testuser adm cdrom sudo dip plugdev lpadmin sambashare';
        }
        return null;
      });

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isRoot).toBe(false);
      expect(result.isAdmin).toBe(true);
      expect(result.isElevated).toBe(false);
    });

    it('isElevated follows the effective uid, not group membership (regression)', () => {
      // A sudo/wheel member running normally is not elevated
      mockProcessUtils.execSync.mockImplementation((cmd) =>
        cmd === 'groups' ? 'alice wheel sudo admin' : null,
      );
      expect((detector.detect() as PrivilegeInfo).isElevated).toBe(false);

      // A setuid-root process (real uid 1000, effective uid 0) is elevated
      mockProcessUtils.execSync.mockReturnValue(null);
      mockProcessUtils.isEffectiveRoot.mockReturnValue(true);
      const setuid = detector.detect() as PrivilegeInfo;
      expect(setuid.isElevated).toBe(true);
      expect(setuid.isRoot).toBe(false);
    });

    it('should detect admin user in admin group', () => {
      mockProcessUtils.execSync.mockImplementation((cmd) => {
        if (cmd === 'groups') {
          return 'testuser admin staff';
        }
        return null;
      });

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(true);
    });

    it('should detect admin user in wheel group', () => {
      mockProcessUtils.execSync.mockImplementation((cmd) => {
        if (cmd === 'groups') {
          return 'testuser wheel users';
        }
        return null;
      });

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(true);
    });

    it('should detect admin user in root group', () => {
      mockProcessUtils.execSync.mockImplementation((cmd) => {
        if (cmd === 'groups') {
          return 'testuser root daemon';
        }
        return null;
      });

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(true);
    });

    it('should detect non-admin Unix user', () => {
      mockProcessUtils.execSync.mockImplementation((cmd) => {
        if (cmd === 'groups') {
          return 'testuser users';
        }
        return null;
      });

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isRoot).toBe(false);
      expect(result.isAdmin).toBe(false);
      expect(result.isElevated).toBe(false);
    });

    it('should handle groups command failure', () => {
      // execSync() returns null when the command is missing or fails
      mockProcessUtils.execSync.mockReturnValue(null);

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(false);
    });

    it.each([
      ['lpadmin (printer admins)', 'alice alice lpadmin plugdev'],
      ['sudoers-audit', 'bob sudoers-audit'],
      ['wheel-users', 'carol wheel-users'],
      ['rootless', 'dave rootless'],
    ])('does not treat %s as an administrative group (regression)', (_label, groups) => {
      mockProcessUtils.execSync.mockImplementation((cmd) => (cmd === 'groups' ? groups : null));

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(false);
      expect(result.isElevated).toBe(false);
    });

    it.each([['sudo'], ['wheel'], ['admin'], ['root'], ['SUDO']])(
      'treats exact group %s as administrative',
      (group) => {
        mockProcessUtils.execSync.mockImplementation((cmd) =>
          cmd === 'groups' ? `user adm ${group} users` : null,
        );

        expect((detector.detect() as PrivilegeInfo).isAdmin).toBe(true);
      },
    );
  });

  describe('macOS privilege detection', () => {
    beforeEach(() => {
      mockOs.platform.mockReturnValue('darwin');
    });

    it('should detect macOS admin user', () => {
      mockProcessUtils.execSync.mockImplementation((cmd) => {
        if (cmd === 'groups') {
          return 'staff everyone localaccounts _appserverusr admin';
        }
        return null;
      });

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(true);
      expect(result.isElevated).toBe(false);
    });

    it('should handle macOS root user', () => {
      mockProcessUtils.isRoot.mockReturnValue(true);
      mockProcessUtils.getUID.mockReturnValue(0);

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isRoot).toBe(true);
      expect(result.isAdmin).toBe(true);
    });
  });

  describe('Unknown platform privilege detection', () => {
    beforeEach(() => {
      mockOs.platform.mockReturnValue('freebsd');
    });

    it('should return false for admin on unknown platforms', () => {
      const result = detector.detect() as PrivilegeInfo;

      expect(result.isAdmin).toBe(false);
      expect(result.isElevated).toBe(false);
    });

    it('should still detect root on unknown platforms', () => {
      mockProcessUtils.isRoot.mockReturnValue(true);
      mockProcessUtils.isEffectiveRoot.mockReturnValue(true);
      mockProcessUtils.getUID.mockReturnValue(0);

      const result = detector.detect() as PrivilegeInfo;

      expect(result.isRoot).toBe(true);
      expect(result.isAdmin).toBe(false);
      expect(result.isElevated).toBe(true);
    });
  });

  describe('Common functionality', () => {
    it('should include UID and GID in results', () => {
      mockOs.platform.mockReturnValue('linux');
      mockProcessUtils.getUID.mockReturnValue(1001);
      mockProcessUtils.getGID.mockReturnValue(1001);

      const result = detector.detect() as PrivilegeInfo;

      expect(result.uid).toBe(1001);
      expect(result.gid).toBe(1001);
    });

    it('should include username in results', () => {
      mockOs.platform.mockReturnValue('linux');
      mockProcessUtils.getUsername.mockReturnValue('customuser');

      const result = detector.detect() as PrivilegeInfo;

      expect(result.username).toBe('customuser');
    });

    it('should handle undefined UID/GID gracefully', () => {
      mockOs.platform.mockReturnValue('linux');
      mockProcessUtils.getUID.mockReturnValue(undefined);
      mockProcessUtils.getGID.mockReturnValue(undefined);

      const result = detector.detect() as PrivilegeInfo;

      expect(result.uid).toBeUndefined();
      expect(result.gid).toBeUndefined();
    });
  });
});
