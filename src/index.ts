import type { EnvironmentInfo, DetectorOptions, Detector } from './types';
import type { Plugin } from './types/plugin';
import { OSDetector } from './detectors/os';
import { ContainerDetector } from './detectors/container';
import { CIDetector } from './detectors/ci';
import { CloudDetector } from './detectors/cloud';
import { NodeDetector, EnvironmentModeDetector } from './detectors/node';
import { PrivilegeDetector } from './detectors/privileges';
import { PluginManagerImpl } from './plugins/manager';
import { Cache } from './core/cache';
import type { BaseDetector } from './core/detector';
import { VERSION } from './version';

class EnvironmentDetector {
  private osDetector = new OSDetector();
  private containerDetector = new ContainerDetector();
  private ciDetector = new CIDetector();
  private cloudDetector = new CloudDetector();
  private nodeDetector = new NodeDetector();
  private modeDetector = new EnvironmentModeDetector();
  private privilegeDetector = new PrivilegeDetector();
  private pluginManager = PluginManagerImpl.getInstance();
  private cache = Cache.getInstance();
  private isAsyncMode = false;

  constructor(options?: DetectorOptions) {
    if (options) {
      this.isAsyncMode = options.async === true;
      this.osDetector = new OSDetector(options);
      this.containerDetector = new ContainerDetector(options);
      this.ciDetector = new CIDetector(options);
      this.cloudDetector = new CloudDetector(options);
      this.nodeDetector = new NodeDetector(options);
      this.modeDetector = new EnvironmentModeDetector(options);
      this.privilegeDetector = new PrivilegeDetector(options);

      // NOTE: We don't globally disable cache here because Cache is a singleton
      // shared across all instances. Each detector respects its own options.cache
      // setting, so global cache control is not needed per-instance.
    }
  }

  private assertSyncMode(methodName: string): void {
    if (this.isAsyncMode) {
      throw new Error(
        `${methodName} cannot be used in async mode. Use getEnvironmentInfoAsync() instead or create an instance without async option.`,
      );
    }
  }

  /** Runs a built-in detector; only called after assertSyncMode(), so the result is not a Promise. */
  private run<T>(detector: BaseDetector<T>): T {
    return detector.detect() as T;
  }

  public getEnvironmentInfo(): EnvironmentInfo {
    this.assertSyncMode('getEnvironmentInfo');
    return {
      os: this.run(this.osDetector),
      container: this.run(this.containerDetector),
      ci: this.run(this.ciDetector),
      cloud: this.run(this.cloudDetector),
      node: this.run(this.nodeDetector),
      privileges: this.run(this.privilegeDetector),
      mode: this.run(this.modeDetector),
    };
  }

  public async getEnvironmentInfoAsync(): Promise<EnvironmentInfo> {
    const [os, container, ci, cloud, node, privileges, mode] = await Promise.all([
      Promise.resolve(this.osDetector.detect()),
      Promise.resolve(this.containerDetector.detect()),
      Promise.resolve(this.ciDetector.detect()),
      Promise.resolve(this.cloudDetector.detect()),
      Promise.resolve(this.nodeDetector.detect()),
      Promise.resolve(this.privilegeDetector.detect()),
      Promise.resolve(this.modeDetector.detect()),
    ]);

    return { os, container, ci, cloud, node, privileges, mode };
  }

  // Convenience getters for individual detections
  public get isWindows(): boolean {
    this.assertSyncMode('isWindows getter');
    return this.run(this.osDetector).isWindows;
  }

  public get isMacOS(): boolean {
    this.assertSyncMode('isMacOS getter');
    return this.run(this.osDetector).isMacOS;
  }

  public get isLinux(): boolean {
    this.assertSyncMode('isLinux getter');
    return this.run(this.osDetector).isLinux;
  }

  public get isWSL(): boolean {
    this.assertSyncMode('isWSL getter');
    return this.run(this.containerDetector).isWSL;
  }

  public get isDocker(): boolean {
    this.assertSyncMode('isDocker getter');
    return this.run(this.containerDetector).isDocker;
  }

  public get isPodman(): boolean {
    this.assertSyncMode('isPodman getter');
    return this.run(this.containerDetector).isPodman === true;
  }

  public get isKubernetes(): boolean {
    this.assertSyncMode('isKubernetes getter');
    return this.run(this.containerDetector).isKubernetes;
  }

  public get isContainer(): boolean {
    this.assertSyncMode('isContainer getter');
    return this.run(this.containerDetector).isContainer;
  }

  public get isCI(): boolean {
    this.assertSyncMode('isCI getter');
    return this.run(this.ciDetector).isCI;
  }

  public get isCloud(): boolean {
    this.assertSyncMode('isCloud getter');
    return this.run(this.cloudDetector).isCloud;
  }

  public get isServerless(): boolean {
    this.assertSyncMode('isServerless getter');
    return this.run(this.cloudDetector).isServerless;
  }

  /**
   * True when the process runs with administrator rights: effective uid 0 on Unix, an
   * elevated process on Windows. Membership of the sudo/wheel/admin group is not enough
   * (see `isAdmin`).
   */
  public get isElevated(): boolean {
    this.assertSyncMode('isElevated getter');
    return this.run(this.privilegeDetector).isElevated;
  }

  public get isRoot(): boolean {
    this.assertSyncMode('isRoot getter');
    return this.run(this.privilegeDetector).isRoot;
  }

  public get isAdmin(): boolean {
    this.assertSyncMode('isAdmin getter');
    return this.run(this.privilegeDetector).isAdmin;
  }

  // Plugin system (plugins are registered process-wide, shared by every instance)
  public async use(plugin: Plugin): Promise<void> {
    await this.pluginManager.use(plugin);
  }

  public async removePlugin(pluginName: string): Promise<void> {
    await this.pluginManager.remove(pluginName);
  }

  /** Installed plugins. */
  public getPlugins(): Plugin[] {
    return this.pluginManager.getAll();
  }

  /** A detector registered by an installed plugin, looked up by its `name`. */
  public getPluginDetector<T = unknown>(name: string): Detector<T> | undefined {
    return this.pluginManager.getContext().getDetector(name) as Detector<T> | undefined;
  }

  /** Runs every plugin-registered detector and returns the results keyed by detector name. */
  public async getPluginResults(): Promise<Record<string, unknown>> {
    const results: Record<string, unknown> = {};
    for (const detector of this.pluginManager.getContext().getAllDetectors()) {
      results[detector.name] = await detector.detect();
    }
    return results;
  }

  // Cache management
  public clearCache(): void {
    this.cache.clear();
  }

  public enableCache(): void {
    this.cache.enable();
  }

  public disableCache(): void {
    this.cache.disable();
  }

  // Reset all detectors
  public reset(): void {
    this.osDetector.reset();
    this.containerDetector.reset();
    this.ciDetector.reset();
    this.cloudDetector.reset();
    this.nodeDetector.reset();
    this.modeDetector.reset();
    this.privilegeDetector.reset();
  }

  // Get version information
  public getVersion(): string {
    return VERSION;
  }

  // Get detailed package information
  public getPackageInfo(): { version: string; detectors: string[]; cacheEnabled: boolean } {
    return {
      version: VERSION,
      detectors: ['os', 'container', 'ci', 'cloud', 'node', 'privileges', 'mode'],
      cacheEnabled: this.cache.isEnabled(),
    };
  }

  // Quick environment summary
  public getEnvironmentSummary(): string {
    const info = this.getEnvironmentInfo();
    const parts: string[] = [info.os.type];

    if (info.container.isContainer) {
      parts.push(info.container.containerType || 'container');
    }

    if (info.ci.isCI) {
      parts.push('ci');
    }

    if (info.cloud.isCloud) {
      parts.push('cloud');
    }

    if (info.privileges.isElevated) {
      parts.push('elevated');
    }

    return parts.join('+');
  }
}

// Create default instance
const env = new EnvironmentDetector();

// Export default instance and class
export default env;
export { EnvironmentDetector };

// Export types
export type * from './types';
export type * from './types/plugin';

// Export plugin system
export * from './plugins';

// Export core classes for advanced usage
export { BaseDetector } from './core/detector';
export { Cache } from './core/cache';

// Export version
export { VERSION } from './version';
