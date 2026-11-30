import type { CloudInfo, CloudProvider } from '@/types';
import { BaseDetector } from '@/core/detector';
import { CLOUD_ENV_VARS } from '@/core/constants';
import { getEnv, hasEnv } from '@/utils/process';

export class CloudDetector extends BaseDetector<CloudInfo> {
  public readonly name = 'cloud';

  protected performDetection(): CloudInfo {
    const provider = this.detectCloudProvider();
    const isCloud = provider !== undefined;
    const isServerless = this.isServerlessEnvironment(provider);
    const functionName = this.getFunctionName(provider);
    const region = this.getRegion(provider);

    return {
      isCloud,
      provider,
      isServerless,
      functionName,
      region,
    };
  }

  private detectCloudProvider(): CloudProvider | undefined {
    // AWS Lambda
    if (this.detectAWSLambda()) {
      return 'aws-lambda';
    }

    // Google Cloud Functions / Cloud Run
    if (hasEnv(CLOUD_ENV_VARS.FUNCTION_NAME) || hasEnv(CLOUD_ENV_VARS.K_SERVICE)) {
      return 'google-cloud-functions';
    }

    // Azure Functions
    if (hasEnv(CLOUD_ENV_VARS.WEBSITE_SITE_NAME) && hasEnv('FUNCTIONS_EXTENSION_VERSION')) {
      return 'azure-functions';
    }

    // Vercel
    if (hasEnv(CLOUD_ENV_VARS.VERCEL) || hasEnv(CLOUD_ENV_VARS.VERCEL_ENV)) {
      return 'vercel';
    }

    // Netlify
    if (hasEnv(CLOUD_ENV_VARS.NETLIFY) || hasEnv('NETLIFY_BUILD_BASE')) {
      return 'netlify';
    }

    // Cloudflare Workers
    if (hasEnv(CLOUD_ENV_VARS.CF_WORKER) || this.detectCloudflareWorkers()) {
      return 'cloudflare-workers';
    }

    // AWS ECS / Fargate containers (not functions)
    if (this.detectAWSECS()) {
      return 'aws-ecs';
    }

    return undefined;
  }

  private isServerlessEnvironment(provider?: CloudProvider): boolean {
    if (!provider) {
      return false;
    }

    switch (provider) {
      case 'aws-lambda':
      case 'google-cloud-functions':
      case 'azure-functions':
      case 'cloudflare-workers':
        return true;
      case 'vercel':
      case 'netlify':
        // These can be serverless or edge functions
        return (
          hasEnv('VERCEL_FUNCTION') || hasEnv('NETLIFY_FUNCTION_NAME') || hasEnv('NETLIFY_DEV')
        );
      default:
        return false;
    }
  }

  private getFunctionName(provider?: CloudProvider): string | undefined {
    if (!provider) {
      return undefined;
    }

    switch (provider) {
      case 'aws-lambda':
        return getEnv(CLOUD_ENV_VARS.AWS_LAMBDA_FUNCTION_NAME);
      case 'google-cloud-functions':
        return getEnv(CLOUD_ENV_VARS.FUNCTION_NAME) || getEnv(CLOUD_ENV_VARS.K_SERVICE);
      case 'azure-functions':
        return getEnv(CLOUD_ENV_VARS.WEBSITE_SITE_NAME);
      case 'vercel':
        return getEnv('VERCEL_FUNCTION');
      case 'netlify':
        return getEnv('NETLIFY_FUNCTION_NAME');
      case 'cloudflare-workers':
        return getEnv('CF_WORKER_NAME') || getEnv('WORKER_NAME');
      default:
        return undefined;
    }
  }

  private getRegion(provider?: CloudProvider): string | undefined {
    if (!provider) {
      return undefined;
    }

    switch (provider) {
      case 'aws-lambda':
      case 'aws-ecs':
        return getEnv(CLOUD_ENV_VARS.AWS_REGION) || getEnv('AWS_DEFAULT_REGION');
      case 'google-cloud-functions':
        return getEnv('FUNCTION_REGION') || getEnv('GCP_REGION');
      case 'azure-functions':
        return getEnv('REGION_NAME') || getEnv('AZURE_REGION');
      case 'vercel':
        return getEnv('VERCEL_REGION');
      case 'cloudflare-workers':
        return getEnv('CF_REGION');
      default:
        return undefined;
    }
  }

  private detectAWSLambda(): boolean {
    // AWS_EXECUTION_ENV is also set on ECS ("AWS_ECS_FARGATE", "AWS_ECS_EC2"), so only
    // its Lambda form ("AWS_Lambda_nodejs20.x") identifies a Lambda runtime.
    return (
      hasEnv(CLOUD_ENV_VARS.AWS_LAMBDA_FUNCTION_NAME) ||
      (getEnv(CLOUD_ENV_VARS.AWS_EXECUTION_ENV)?.startsWith('AWS_Lambda_') ?? false) ||
      hasEnv('AWS_LAMBDA_RUNTIME_API') ||
      hasEnv('_HANDLER') ||
      hasEnv('LAMBDA_TASK_ROOT') ||
      hasEnv('LAMBDA_RUNTIME_DIR')
    );
  }

  private detectAWSECS(): boolean {
    return (
      hasEnv('ECS_CONTAINER_METADATA_URI') ||
      hasEnv('ECS_CONTAINER_METADATA_URI_V4') ||
      (getEnv(CLOUD_ENV_VARS.AWS_EXECUTION_ENV)?.startsWith('AWS_ECS_') ?? false)
    );
  }

  private detectCloudflareWorkers(): boolean {
    try {
      const globals = globalThis as {
        caches?: unknown;
        CloudflareWorker?: unknown;
        MINIFLARE?: unknown;
        navigator?: { userAgent?: unknown } | null;
      };
      // Workers expose the default Cache API instance as `caches.default`.
      if (globals.caches && typeof globals.caches === 'object' && 'default' in globals.caches) {
        return true;
      }
      return Boolean(
        globals.CloudflareWorker ||
          globals.MINIFLARE ||
          globals.navigator?.userAgent === 'Cloudflare-Workers',
      );
    } catch {
      // Exotic globals (getters that throw) mean "not detected".
      return false;
    }
  }
}
