import { EnvironmentDetector, BaseDetector, BasePlugin } from '../../src/index';
import type { Plugin } from '../../src/index';

class CustomDetector extends BaseDetector<{ isCustom: boolean }> {
  public readonly name = 'custom';

  protected performDetection(): { isCustom: boolean } {
    return { isCustom: process.env['CUSTOM_ENV'] === 'true' };
  }
}

class CustomPlugin extends BasePlugin {
  public readonly name = 'custom-plugin';
  public readonly version = '1.0.0';
  public readonly detectors = [new CustomDetector({ cache: false })];
}

describe('plugin detectors are reachable from EnvironmentDetector (README plugin example)', () => {
  const detector = new EnvironmentDetector();

  afterEach(async () => {
    if (detector.getPlugins().length > 0) {
      await detector.removePlugin('custom-plugin');
    }
    delete process.env['CUSTOM_ENV'];
  });

  it('exposes installed plugins, their detectors and their results', async () => {
    process.env['CUSTOM_ENV'] = 'true';
    await detector.use(new CustomPlugin());

    expect(detector.getPlugins().map((p: Plugin) => p.name)).toEqual(['custom-plugin']);
    expect(detector.getPluginDetector<{ isCustom: boolean }>('custom')?.detect()).toEqual({
      isCustom: true,
    });
    await expect(detector.getPluginResults()).resolves.toEqual({ custom: { isCustom: true } });
  });

  it('awaits async plugin detectors', async () => {
    const plugin: Plugin = {
      name: 'custom-plugin',
      version: '1.0.0',
      detectors: [{ name: 'later', detect: () => Promise.resolve(42) }],
      install(context) {
        this.detectors.forEach((d) => context.registerDetector(d));
      },
    };
    await detector.use(plugin);
    await expect(detector.getPluginResults()).resolves.toEqual({ later: 42 });
  });

  it('forgets plugin detectors after removal', async () => {
    await detector.use(new CustomPlugin());
    await detector.removePlugin('custom-plugin');
    expect(detector.getPluginDetector('custom')).toBeUndefined();
    await expect(detector.getPluginResults()).resolves.toEqual({});
  });
});
