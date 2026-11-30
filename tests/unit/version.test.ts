import { readFileSync } from 'fs';
import { join } from 'path';
import { VERSION } from '../../src/version';

describe('Version module', () => {
  it('matches the version in package.json', () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8')) as {
      version: string;
    };
    expect(VERSION).toBe(manifest.version);
  });

  it('is a semantic version', () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+(-[\w.]+)?(\+[\w.]+)?$/);
  });
});
