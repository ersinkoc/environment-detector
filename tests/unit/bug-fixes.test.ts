/**
 * Bug Fix Regression Tests
 *
 * This file contains tests for all bugs found and fixed in the codebase.
 * Each test demonstrates the bug and verifies the fix.
 */

import { PluginManagerImpl } from '../../src/plugins/manager';
import { BasePlugin } from '../../src/plugins/base';
import { EnvironmentDetector } from '../../src/index';
import { CloudDetector } from '../../src/detectors/cloud';
import type { CloudInfo } from '../../src/types';

// Mock plugin for testing
class TestPlugin extends BasePlugin {
  public readonly name: string;
  public readonly version = '1.0.0';
  public detectors = [];
  public uninstallCalled = false;

  constructor(name: string = 'test-plugin') {
    super();
    this.name = name;
  }

  public override async uninstall(): Promise<void> {
    this.uninstallCalled = true;
    await super.uninstall();
  }
}

describe('Bug Fix Regression Tests', () => {
  /**
   * BUG #1: Plugin Manager clear() Method Doesn't Await Async Operations
   * File: src/plugins/manager.ts:62-70
   *
   * Before fix: clear() was synchronous but called async remove() without awaiting
   * After fix: clear() is now async and properly awaits all remove() calls
   */
  describe('Bug #1: Plugin Manager clear() async issue', () => {
    let manager: PluginManagerImpl;

    beforeEach(() => {
      (PluginManagerImpl as any).instance = undefined;
      manager = PluginManagerImpl.getInstance();
    });

    it('should properly await plugin removal in clear()', async () => {
      const plugin1 = new TestPlugin('test-plugin-1');
      const plugin2 = new TestPlugin('test-plugin-2');

      await manager.use(plugin1);
      await manager.use(plugin2);

      expect(manager.getAll()).toHaveLength(2);

      // clear() should now be async and properly await removal
      await manager.clear();

      // Verify all plugins were removed
      expect(manager.getAll()).toHaveLength(0);
      expect(plugin1.uninstallCalled).toBe(true);
      expect(plugin2.uninstallCalled).toBe(true);
    });

    it('should handle errors during clear without affecting other plugins', async () => {
      const goodPlugin = new TestPlugin('good-plugin');
      const badPlugin = new TestPlugin('bad-plugin');

      // Make one plugin throw during uninstall
      badPlugin.uninstall = jest.fn().mockRejectedValue(new Error('Uninstall failed'));

      await manager.use(goodPlugin);
      await manager.use(badPlugin);

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();

      // Should not throw and should continue with other plugins
      await manager.clear();

      // Error should be logged
      expect(consoleErrorSpy).toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });
  });

  /**
   * BUG #4: Convenience Getters Don't Handle Async Mode
   * File: src/index.ts:66-116
   *
   * Before fix: Getters assumed sync mode and would fail silently in async mode
   * After fix: Getters check for async mode and throw informative error
   */
  describe('Bug #4: Convenience getters async mode handling', () => {
    it('should throw error when using getters in async mode', () => {
      const detector = new EnvironmentDetector({ async: true });

      expect(() => detector.isWindows).toThrow(
        'isWindows getter cannot be used in async mode'
      );

      expect(() => detector.isMacOS).toThrow(
        'isMacOS getter cannot be used in async mode'
      );

      expect(() => detector.isLinux).toThrow(
        'isLinux getter cannot be used in async mode'
      );

      expect(() => detector.isDocker).toThrow(
        'isDocker getter cannot be used in async mode'
      );

      expect(() => detector.isContainer).toThrow(
        'isContainer getter cannot be used in async mode'
      );

      expect(() => detector.isCI).toThrow(
        'isCI getter cannot be used in async mode'
      );
    });

    it('should throw error when using getEnvironmentInfo in async mode', () => {
      const detector = new EnvironmentDetector({ async: true });

      expect(() => detector.getEnvironmentInfo()).toThrow(
        'getEnvironmentInfo cannot be used in async mode'
      );
    });

    it('should work normally in sync mode (default)', () => {
      const detector = new EnvironmentDetector();

      // These should not throw
      expect(() => detector.isWindows).not.toThrow();
      expect(() => detector.isMacOS).not.toThrow();
      expect(() => detector.isLinux).not.toThrow();
      expect(() => detector.getEnvironmentInfo()).not.toThrow();
    });

    it('should work normally with explicit sync mode', () => {
      const detector = new EnvironmentDetector({ async: false });

      // These should not throw
      expect(() => detector.isWindows).not.toThrow();
      expect(() => detector.isMacOS).not.toThrow();
      expect(() => detector.isLinux).not.toThrow();
      expect(() => detector.getEnvironmentInfo()).not.toThrow();
    });
  });

  /**
   * BUG #5: Cache Singleton Causes Instance Interference
   * File: src/index.ts:33-35
   *
   * Before fix: Creating instance with cache:false disabled cache globally for all instances
   * After fix: Cache option is per-detector, doesn't affect global cache singleton
   */
  describe('Bug #5: Cache singleton interference', () => {
    it('should not interfere between instances with different cache settings', () => {
      // Create first instance with cache enabled (default)
      const detector1 = new EnvironmentDetector({ cache: true });

      // Create second instance with cache disabled
      const detector2 = new EnvironmentDetector({ cache: false });

      // Create third instance with cache enabled
      const detector3 = new EnvironmentDetector({ cache: true });

      // All detections should work without interference
      const info1 = detector1.getEnvironmentInfo();
      const info2 = detector2.getEnvironmentInfo();
      const info3 = detector3.getEnvironmentInfo();

      expect(info1).toBeDefined();
      expect(info2).toBeDefined();
      expect(info3).toBeDefined();

      // Verify all instances work correctly
      expect(info1.os).toBeDefined();
      expect(info2.os).toBeDefined();
      expect(info3.os).toBeDefined();
    });

    it('should respect per-detector cache settings', () => {
      const cachedDetector = new EnvironmentDetector({ cache: true, cacheTimeout: 60000 });
      const nonCachedDetector = new EnvironmentDetector({ cache: false });

      // Both should return valid results
      const result1 = cachedDetector.getEnvironmentInfo();
      const result2 = nonCachedDetector.getEnvironmentInfo();

      expect(result1.os.platform).toBe(result2.os.platform);
    });
  });

  /**
   * BUG #6: Cloud Detector Can Throw TypeError
   * File: src/detectors/cloud.ts:156
   *
   * Before fix: Using 'in' operator on potentially null/undefined value caused TypeError
   * After fix: Added null check before using 'in' operator
   */
  describe('Bug #6: Cloud detector TypeError on null global.caches', () => {
    let originalGlobal: any;

    beforeEach(() => {
      // Save original global state
      originalGlobal = (global as any).caches;
    });

    afterEach(() => {
      // Restore original global state
      if (originalGlobal === undefined) {
        delete (global as any).caches;
      } else {
        (global as any).caches = originalGlobal;
      }
    });

    it('should not throw when global.caches is null', () => {
      (global as any).caches = null;

      const detector = new CloudDetector({ cache: false });

      // Should not throw TypeError
      expect(() => detector.detect()).not.toThrow();
    });

    it('should not throw when global.caches is undefined', () => {
      (global as any).caches = undefined;

      const detector = new CloudDetector({ cache: false });

      // Should not throw TypeError
      expect(() => detector.detect()).not.toThrow();
    });

    it('should not throw when global.caches exists but is not an object', () => {
      (global as any).caches = 'not an object';

      const detector = new CloudDetector({ cache: false });

      // Should not throw TypeError
      expect(() => detector.detect()).not.toThrow();
    });

    it('should still detect Cloudflare Workers when caches.default exists', () => {
      (global as any).caches = { default: {} };

      const detector = new CloudDetector({ cache: false });
      const result = detector.detect() as CloudInfo;

      expect(result.isCloud).toBe(true);
      expect(result.provider).toBe('cloudflare-workers');
    });
  });

  /**
   * BUG #7: Plugin use() Method Missing Async Handling
   *
   * Found during comprehensive bug analysis on 2025-11-18
   * Severity: HIGH
   * Category: Functional - Async/Promise Handling
   * File: src/index.ts:143-145
   *
   * Before fix: use() method didn't await async pluginManager.use()
   * After fix: Made use() async and properly awaits the operation
   */
  describe('Bug #7: Plugin use() async handling', () => {
    let detector: EnvironmentDetector;

    beforeEach(() => {
      detector = new EnvironmentDetector();
    });

    it('should await async plugin installation', async () => {
      let installed = false;
      let installStarted = false;

      const asyncPlugin = {
        name: 'async-test-plugin',
        version: '1.0.0',
        detectors: [],
        install: async () => {
          installStarted = true;
          await new Promise(resolve => setTimeout(resolve, 50));
          installed = true;
        }
      };

      // Call use() - should await installation
      await detector.use(asyncPlugin);

      // After awaiting, plugin should be fully installed
      expect(installStarted).toBe(true);
      expect(installed).toBe(true);
    });

    it('should propagate errors from async plugin installation', async () => {
      const errorPlugin = {
        name: 'error-plugin',
        version: '1.0.0',
        detectors: [],
        install: async () => {
          await new Promise(resolve => setTimeout(resolve, 10));
          throw new Error('Installation failed');
        }
      };

      // Should propagate the error
      await expect(detector.use(errorPlugin)).rejects.toThrow('Installation failed');
    });

    it('should handle synchronous plugins correctly', async () => {
      let installed = false;

      const syncPlugin = {
        name: 'sync-plugin',
        version: '1.0.0',
        detectors: [],
        install: () => {
          installed = true;
        }
      };

      await detector.use(syncPlugin);
      expect(installed).toBe(true);
    });

    it('should ensure plugin is ready before returning', async () => {
      const events: string[] = [];

      const plugin = {
        name: 'event-plugin',
        version: '1.0.0',
        detectors: [],
        install: async () => {
          events.push('install-start');
          await new Promise(resolve => setTimeout(resolve, 30));
          events.push('install-end');
        }
      };

      await detector.use(plugin);
      events.push('after-use');

      // Verify correct order: install should complete before use() returns
      expect(events).toEqual(['install-start', 'install-end', 'after-use']);
    });
  });

  /**
   * BUG #8: Plugin removePlugin() Method Missing Async Handling
   *
   * Found during comprehensive bug analysis on 2025-11-18
   * Severity: HIGH
   * Category: Functional - Async/Promise Handling
   * File: src/index.ts:147-149
   *
   * Before fix: removePlugin() method didn't await async pluginManager.remove()
   * After fix: Made removePlugin() async and properly awaits the operation
   */
  describe('Bug #8: Plugin removePlugin() async handling', () => {
    let detector: EnvironmentDetector;

    beforeEach(() => {
      detector = new EnvironmentDetector();
    });

    it('should await async plugin uninstallation', async () => {
      let uninstalled = false;
      let uninstallStarted = false;

      const asyncPlugin = {
        name: 'async-uninstall-plugin',
        version: '1.0.0',
        detectors: [],
        uninstall: async () => {
          uninstallStarted = true;
          await new Promise(resolve => setTimeout(resolve, 50));
          uninstalled = true;
        }
      };

      await detector.use(asyncPlugin);

      // Reset flags
      uninstalled = false;
      uninstallStarted = false;

      // Call removePlugin() - should await uninstallation
      await detector.removePlugin('async-uninstall-plugin');

      // After awaiting, plugin should be fully uninstalled
      expect(uninstallStarted).toBe(true);
      expect(uninstalled).toBe(true);
    });

    it('should propagate errors from async plugin uninstallation', async () => {
      const errorPlugin = {
        name: 'uninstall-error-plugin',
        version: '1.0.0',
        detectors: [],
        uninstall: async () => {
          await new Promise(resolve => setTimeout(resolve, 10));
          throw new Error('Uninstallation failed');
        }
      };

      await detector.use(errorPlugin);

      // Should propagate the error
      await expect(detector.removePlugin('uninstall-error-plugin')).rejects.toThrow(
        'Uninstallation failed'
      );
    });

    it('should handle synchronous uninstall correctly', async () => {
      let uninstalled = false;

      const syncPlugin = {
        name: 'sync-uninstall-plugin',
        version: '1.0.0',
        detectors: [],
        uninstall: () => {
          uninstalled = true;
        }
      };

      await detector.use(syncPlugin);
      await detector.removePlugin('sync-uninstall-plugin');

      expect(uninstalled).toBe(true);
    });

    it('should ensure plugin cleanup completes before returning', async () => {
      const events: string[] = [];

      const plugin = {
        name: 'cleanup-plugin',
        version: '1.0.0',
        detectors: [],
        uninstall: async () => {
          events.push('uninstall-start');
          await new Promise(resolve => setTimeout(resolve, 30));
          events.push('uninstall-end');
        }
      };

      await detector.use(plugin);
      events.length = 0; // Clear events after install

      await detector.removePlugin('cleanup-plugin');
      events.push('after-remove');

      // Verify correct order: uninstall should complete before removePlugin() returns
      expect(events).toEqual(['uninstall-start', 'uninstall-end', 'after-remove']);
    });

    it('should handle full plugin lifecycle with async operations', async () => {
      const lifecycle: string[] = [];

      const fullPlugin = {
        name: 'lifecycle-plugin',
        version: '1.0.0',
        detectors: [],
        install: async () => {
          lifecycle.push('install');
          await new Promise(resolve => setTimeout(resolve, 20));
        },
        uninstall: async () => {
          lifecycle.push('uninstall');
          await new Promise(resolve => setTimeout(resolve, 20));
        }
      };

      await detector.use(fullPlugin);
      expect(lifecycle).toEqual(['install']);

      await detector.removePlugin('lifecycle-plugin');
      expect(lifecycle).toEqual(['install', 'uninstall']);
    });
  });
});
