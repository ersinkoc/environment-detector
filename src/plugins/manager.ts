import type { Detector } from '@/types';
import type { Plugin, PluginManager } from '@/types/plugin';
import { PluginContextImpl } from './base';

export class PluginManagerImpl implements PluginManager {
  private static instance: PluginManagerImpl;
  private plugins = new Map<string, Plugin>();
  private context = new PluginContextImpl();

  private constructor() {}

  public static getInstance(): PluginManagerImpl {
    if (!PluginManagerImpl.instance) {
      PluginManagerImpl.instance = new PluginManagerImpl();
    }
    return PluginManagerImpl.instance;
  }

  public async use(plugin: Plugin): Promise<void> {
    if (this.plugins.has(plugin.name)) {
      throw new Error(`Plugin '${plugin.name}' is already installed`);
    }

    // Detectors that this plugin's detectors may replace, so a failed install can be rolled back.
    const detectors: Detector[] = Array.isArray(plugin.detectors) ? plugin.detectors : [];
    const replaced = new Map(
      detectors.map((detector) => [detector.name, this.context.getDetector(detector.name)]),
    );

    try {
      await plugin.install?.(this.context);
      this.plugins.set(plugin.name, plugin);
      this.context.emit('plugin:installed', { plugin });
    } catch (error) {
      this.rollbackDetectors(detectors, replaced);
      this.context.emit('plugin:error', { plugin, error });
      throw new Error(`Failed to install plugin '${plugin.name}': ${String(error)}`, {
        cause: error,
      });
    }
  }

  public async remove(pluginName: string): Promise<void> {
    const plugin = this.plugins.get(pluginName);
    if (!plugin) {
      throw new Error(`Plugin '${pluginName}' is not installed`);
    }

    try {
      // Unregister this plugin's detectors, but not a detector of the same name that
      // another plugin registered since (it replaced this plugin's one).
      for (const detector of plugin.detectors) {
        if (this.context.getDetector(detector.name) === detector) {
          this.context.unregisterDetector(detector.name);
        }
      }

      await plugin.uninstall?.();
      this.plugins.delete(pluginName);
      this.context.emit('plugin:removed', { plugin });
    } catch (error) {
      this.context.emit('plugin:error', { plugin, error });
      throw new Error(`Failed to remove plugin '${pluginName}': ${String(error)}`, {
        cause: error,
      });
    }
  }

  /**
   * Undoes the registrations of a plugin whose install failed: each of its detectors that
   * is still registered is removed, and a detector it replaced is registered again.
   * Registrations made meanwhile by other plugins are left alone.
   */
  private rollbackDetectors(
    detectors: Detector[],
    replaced: Map<string, Detector | undefined>,
  ): void {
    for (const detector of detectors) {
      if (this.context.getDetector(detector.name) !== detector) {
        continue;
      }
      const previous = replaced.get(detector.name);
      if (previous && previous !== detector) {
        this.context.registerDetector(previous);
      } else {
        this.context.unregisterDetector(detector.name);
      }
    }
  }

  public get(pluginName: string): Plugin | undefined {
    return this.plugins.get(pluginName);
  }

  public getAll(): Plugin[] {
    return Array.from(this.plugins.values());
  }

  public async clear(): Promise<void> {
    // Create array from keys to avoid modifying map during iteration
    const pluginNames = Array.from(this.plugins.keys());
    for (const pluginName of pluginNames) {
      try {
        await this.remove(pluginName);
      } catch (error) {
        console.error(`Error removing plugin '${pluginName}':`, error);
      }
    }
  }

  public getContext(): PluginContextImpl {
    return this.context;
  }
}
