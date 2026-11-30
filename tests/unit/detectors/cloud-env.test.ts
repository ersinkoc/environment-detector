import { CloudDetector } from '../../../src/detectors/cloud';
import type { CloudInfo } from '../../../src/types';
import { useIsolatedEnv } from '../../helpers/env';

describe('CloudDetector (documented platform variables)', () => {
  const setEnv = useIsolatedEnv();
  const detect = (): CloudInfo => new CloudDetector({ cache: false }).detect() as CloudInfo;

  it('reports no cloud in an empty environment', () => {
    expect(detect()).toMatchObject({ isCloud: false, isServerless: false, provider: undefined });
  });

  it('detects AWS Lambda (reserved runtime variables)', () => {
    setEnv({
      AWS_LAMBDA_FUNCTION_NAME: 'orders',
      AWS_EXECUTION_ENV: 'AWS_Lambda_nodejs20.x',
      AWS_LAMBDA_RUNTIME_API: '127.0.0.1:9001',
      LAMBDA_TASK_ROOT: '/var/task',
      AWS_REGION: 'eu-central-1',
    });
    expect(detect()).toEqual({
      isCloud: true,
      provider: 'aws-lambda',
      isServerless: true,
      functionName: 'orders',
      region: 'eu-central-1',
    });
  });

  it('reports ECS Fargate as aws-ecs, not a Lambda function (regression)', () => {
    setEnv({
      AWS_EXECUTION_ENV: 'AWS_ECS_FARGATE',
      ECS_CONTAINER_METADATA_URI_V4: 'http://169.254.170.2/v4/abc',
      AWS_REGION: 'us-east-1',
    });
    expect(detect()).toEqual({
      isCloud: true,
      provider: 'aws-ecs',
      isServerless: false,
      functionName: undefined,
      region: 'us-east-1',
    });
  });

  it('reports ECS on EC2 as aws-ecs', () => {
    setEnv({ AWS_EXECUTION_ENV: 'AWS_ECS_EC2' });
    expect(detect().provider).toBe('aws-ecs');
  });

  it('detects Cloud Run (K_SERVICE)', () => {
    setEnv({ K_SERVICE: 'api', K_REVISION: 'api-00001', PORT: '8080' });
    expect(detect()).toMatchObject({
      provider: 'google-cloud-functions',
      isServerless: true,
      functionName: 'api',
    });
  });

  it('detects Azure Functions', () => {
    setEnv({
      WEBSITE_SITE_NAME: 'fn-app',
      FUNCTIONS_EXTENSION_VERSION: '~4',
      REGION_NAME: 'West Europe',
    });
    expect(detect()).toMatchObject({
      provider: 'azure-functions',
      isServerless: true,
      functionName: 'fn-app',
      region: 'West Europe',
    });
  });

  it('does not treat a plain Azure App Service site as Azure Functions', () => {
    setEnv({ WEBSITE_SITE_NAME: 'web-app' });
    expect(detect().isCloud).toBe(false);
  });

  it('detects Vercel', () => {
    setEnv({ VERCEL: '1', VERCEL_ENV: 'production', VERCEL_REGION: 'fra1' });
    expect(detect()).toMatchObject({ provider: 'vercel', region: 'fra1' });
  });

  it('detects Netlify builds', () => {
    setEnv({ NETLIFY: 'true' });
    expect(detect().provider).toBe('netlify');
  });
});
