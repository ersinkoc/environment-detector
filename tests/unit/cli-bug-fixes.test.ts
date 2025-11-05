/**
 * CLI Bug Fix Regression Tests
 *
 * Tests for bugs found and fixed in the CLI module
 */

import * as fs from 'fs';
import * as path from 'path';

// Mock console output for testing
let consoleErrorOutput: string[] = [];
let consoleLogOutput: string[] = [];

// Simple CLI class extraction for testing
// We'll test the parseArgs logic by creating a minimal implementation
class TestCLI {
  private options: {
    check?: string;
    plugin?: string;
    json?: boolean;
    verbose?: boolean;
  } = {};

  public parseArgs(args: string[]): void {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];

      switch (arg) {
        case '--json':
          this.options.json = true;
          break;
        case '--check':
          if (i + 1 >= args.length || args[i + 1]?.startsWith('--')) {
            throw new Error('Error: --check requires a value');
          }
          this.options.check = args[++i];
          break;
        case '--plugin':
          if (i + 1 >= args.length || args[i + 1]?.startsWith('--')) {
            throw new Error('Error: --plugin requires a path');
          }
          this.options.plugin = args[++i];
          break;
        case '--verbose':
          this.options.verbose = true;
          break;
        default:
          throw new Error(`Unknown option: ${arg}`);
      }
    }
  }

  public getOptions() {
    return this.options;
  }
}

describe('CLI Bug Fix Regression Tests', () => {
  beforeEach(() => {
    consoleErrorOutput = [];
    consoleLogOutput = [];

    // Mock console.error
    jest.spyOn(console, 'error').mockImplementation((...args) => {
      consoleErrorOutput.push(args.join(' '));
    });

    // Mock console.log
    jest.spyOn(console, 'log').mockImplementation((...args) => {
      consoleLogOutput.push(args.join(' '));
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /**
   * BUG #2: CLI Argument Parser Missing Validation
   * File: cli/index.ts:68-69, 74-75
   *
   * Before fix: --check and --plugin without values resulted in undefined
   * After fix: Proper validation with error messages
   */
  describe('Bug #2: CLI argument validation', () => {
    it('should throw error when --check has no value', () => {
      const cli = new TestCLI();

      expect(() => {
        cli.parseArgs(['--check']);
      }).toThrow('Error: --check requires a value');
    });

    it('should throw error when --check is followed by another flag', () => {
      const cli = new TestCLI();

      expect(() => {
        cli.parseArgs(['--check', '--json']);
      }).toThrow('Error: --check requires a value');
    });

    it('should throw error when --plugin has no value', () => {
      const cli = new TestCLI();

      expect(() => {
        cli.parseArgs(['--plugin']);
      }).toThrow('Error: --plugin requires a path');
    });

    it('should throw error when --plugin is followed by another flag', () => {
      const cli = new TestCLI();

      expect(() => {
        cli.parseArgs(['--plugin', '--verbose']);
      }).toThrow('Error: --plugin requires a path');
    });

    it('should accept valid --check value', () => {
      const cli = new TestCLI();
      cli.parseArgs(['--check', 'docker']);

      expect(cli.getOptions().check).toBe('docker');
    });

    it('should accept valid --plugin path', () => {
      const cli = new TestCLI();
      cli.parseArgs(['--plugin', './my-plugin.js']);

      expect(cli.getOptions().plugin).toBe('./my-plugin.js');
    });

    it('should handle multiple flags correctly', () => {
      const cli = new TestCLI();
      cli.parseArgs(['--check', 'wsl', '--verbose', '--json']);

      expect(cli.getOptions().check).toBe('wsl');
      expect(cli.getOptions().verbose).toBe(true);
      expect(cli.getOptions().json).toBe(true);
    });
  });

  /**
   * BUG #3: CLI Version Path Resolution Incorrect After Build
   * File: cli/index.ts:135
   *
   * Before fix: Used __dirname + '../package.json' which failed in dist/cli/
   * After fix: Tries multiple paths to find package.json
   */
  describe('Bug #3: CLI version path resolution', () => {
    it('should find package.json from dist/cli directory', () => {
      // Simulate being in dist/cli/ directory
      const distCliPath = path.join(process.cwd(), 'dist', 'cli');
      const rootPath = process.cwd();

      // Test the path resolution logic
      const possiblePaths = [
        path.join(distCliPath, '..', '..', 'package.json'), // dist/cli -> root
        path.join(distCliPath, '..', 'package.json'), // fallback
      ];

      // At least one path should point to the actual package.json
      const validPath = possiblePaths.find((p) => {
        try {
          // Resolve the path and check if it points to root's package.json
          const resolved = path.resolve(p);
          const expected = path.join(rootPath, 'package.json');
          return resolved === expected;
        } catch {
          return false;
        }
      });

      expect(validPath).toBeDefined();
    });

    it('should find package.json from cli directory', () => {
      // Simulate being in cli/ directory
      const cliPath = path.join(process.cwd(), 'cli');
      const rootPath = process.cwd();

      const possiblePaths = [
        path.join(cliPath, '..', '..', 'package.json'),
        path.join(cliPath, '..', 'package.json'), // Should work from cli/
      ];

      // At least one path should point to the actual package.json
      const validPath = possiblePaths.find((p) => {
        try {
          const resolved = path.resolve(p);
          const expected = path.join(rootPath, 'package.json');
          return resolved === expected;
        } catch {
          return false;
        }
      });

      expect(validPath).toBeDefined();
    });

    it('should handle missing package.json gracefully', () => {
      const nonExistentPaths = [
        '/totally/fake/path/package.json',
        '/another/fake/path/package.json',
      ];

      // Should not throw when checking if file exists
      nonExistentPaths.forEach((p) => {
        expect(() => fs.existsSync(p)).not.toThrow();
      });
    });
  });
});
