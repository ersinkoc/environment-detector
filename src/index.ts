import type { EnvironmentInfo, DetectorOptions } from './types';
import { OSDetector } from './detectors/os';
import { ContainerDetector } from './detectors/container';
import { CIDetector } from './detectors/ci';
import { CloudDetector } from './detectors/cloud';
import { NodeDetector, EnvironmentModeDetector } from './detectors/node';
import { PrivilegeDetector } from './detectors/privileges';
import { PluginManagerImpl } from './plugins/manager';
import { Cache } from './core/cache';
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
        `${methodName} cannot be used in async mode. Use getEnvironmentInfoAsync() instead or create an instance without async option.`
      );
    }
  }

  public getEnvironmentInfo(): EnvironmentInfo {
    this.assertSyncMode('getEnvironmentInfo');
    return {
      os: this.osDetector.detect() as any,
      container: this.containerDetector.detect() as any,
      ci: this.ciDetector.detect() as any,
      cloud: this.cloudDetector.detect() as any,
      node: this.nodeDetector.detect() as any,
      privileges: this.privilegeDetector.detect() as any,
      mode: this.modeDetector.detect() as any,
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
    return (this.osDetector.detect() as any).isWindows;
  }

  public get isMacOS(): boolean {
    this.assertSyncMode('isMacOS getter');
    return (this.osDetector.detect() as any).isMacOS;
  }

  public get isLinux(): boolean {
    this.assertSyncMode('isLinux getter');
    return (this.osDetector.detect() as any).isLinux;
  }

  public get isWSL(): boolean {
    this.assertSyncMode('isWSL getter');
    return (this.containerDetector.detect() as any).isWSL;
  }

  public get isDocker(): boolean {
    this.assertSyncMode('isDocker getter');
    return (this.containerDetector.detect() as any).isDocker;
  }

  public get isKubernetes(): boolean {
    this.assertSyncMode('isKubernetes getter');
    return (this.containerDetector.detect() as any).isKubernetes;
  }

  public get isContainer(): boolean {
    this.assertSyncMode('isContainer getter');
    return (this.containerDetector.detect() as any).isContainer;
  }

  public get isCI(): boolean {
    this.assertSyncMode('isCI getter');
    return (this.ciDetector.detect() as any).isCI;
  }

  public get isCloud(): boolean {
    this.assertSyncMode('isCloud getter');
    return (this.cloudDetector.detect() as any).isCloud;
  }

  public get isServerless(): boolean {
    this.assertSyncMode('isServerless getter');
    return (this.cloudDetector.detect() as any).isServerless;
  }

  public get isElevated(): boolean {
    this.assertSyncMode('isElevated getter');
    return (this.privilegeDetector.detect() as any).isElevated;
  }

  public get isRoot(): boolean {
    this.assertSyncMode('isRoot getter');
    return (this.privilegeDetector.detect() as any).isRoot;
  }

  public get isAdmin(): boolean {
    this.assertSyncMode('isAdmin getter');
    return (this.privilegeDetector.detect() as any).isAdmin;
  }

  // Plugin system
  public async use(plugin: any): Promise<void> {
    await this.pluginManager.use(plugin);
  }

  public async removePlugin(pluginName: string): Promise<void> {
    await this.pluginManager.remove(pluginName);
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