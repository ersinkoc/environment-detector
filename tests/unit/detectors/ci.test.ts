import { CIDetector } from '../../../src/detectors/ci';
import type { CIInfo } from '../../../src/types';
import { useIsolatedEnv } from '../../helpers/env';

describe('CIDetector (documented provider variables)', () => {
  const setEnv = useIsolatedEnv();
  const detect = (): CIInfo => new CIDetector({ cache: false }).detect() as CIInfo;

  it('reports no CI in an empty environment', () => {
    expect(detect()).toEqual({ isCI: false });
  });

  describe('generic variables', () => {
    it.each([
      ['CI', 'true'],
      ['CI', '1'],
      ['CI', 'True'],
      ['CI', 'woodpecker'],
      ['CONTINUOUS_INTEGRATION', 'true'],
      ['BUILD_NUMBER', '42'],
      ['CI_NAME', 'codeship'],
    ])('%s=%s means CI', (name, value) => {
      setEnv({ [name]: value });
      const result = detect();
      expect(result.isCI).toBe(true);
      expect(result.provider).toBe('unknown');
    });

    it.each([['false'], ['0'], ['']])('CI=%j alone is not CI', (value) => {
      setEnv({ CI: value });
      expect(detect().isCI).toBe(false);
    });

    describe.each([['false'], ['0'], ['FALSE'], [' false ']])(
      'CI=%j is an explicit opt-out',
      (value) => {
        it.each<[string, Record<string, string>]>([
          ['GitHub Actions', { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request' }],
          ['Jenkins', { JENKINS_URL: 'https://ci.example/', BUILD_NUMBER: '3' }],
          ['Azure Pipelines', { TF_BUILD: 'True' }],
          ['CONTINUOUS_INTEGRATION', { CONTINUOUS_INTEGRATION: 'true' }],
          ['CI_NAME', { CI_NAME: 'codeship' }],
        ])('overrides %s', (_label, vars) => {
          setEnv({ ...vars, CI: value });
          expect(detect()).toEqual({ isCI: false });
        });
      },
    );

    it('an unset CI does not opt out of provider detection', () => {
      setEnv({ GITHUB_ACTIONS: 'true' });
      expect(detect()).toMatchObject({ isCI: true, provider: 'github-actions' });
    });

    it('an empty CI does not opt out of provider detection', () => {
      setEnv({ GITHUB_ACTIONS: 'true', CI: '' });
      expect(detect()).toMatchObject({ isCI: true, provider: 'github-actions' });
    });

    it('uses CI_NAME as the display name for unknown providers', () => {
      setEnv({ CI: 'true', CI_NAME: 'codeship' });
      expect(detect().name).toBe('codeship');
    });

    it('falls back to "Unknown CI"', () => {
      setEnv({ CI: 'true' });
      expect(detect().name).toBe('Unknown CI');
    });

    it.each([['PR_NUMBER'], ['PULL_REQUEST_ID'], ['PULL_REQUEST']])(
      'detects a pull request from %s for unknown providers',
      (name) => {
        setEnv({ CI: 'true', [name]: '7' });
        expect(detect().isPR).toBe(true);
      },
    );
  });

  describe.each<[string, Record<string, string>, CIInfo['provider'], string]>([
    ['GitHub Actions', { CI: 'true', GITHUB_ACTIONS: 'true' }, 'github-actions', 'GitHub Actions'],
    ['GitLab CI', { CI: 'true', GITLAB_CI: 'true' }, 'gitlab-ci', 'GitLab CI'],
    [
      'Travis CI',
      { CI: 'true', TRAVIS: 'true', TRAVIS_PULL_REQUEST: 'false' },
      'travis-ci',
      'Travis CI',
    ],
    ['CircleCI', { CI: 'true', CIRCLECI: 'true' }, 'circleci', 'CircleCI'],
    ['Jenkins', { JENKINS_URL: 'https://ci.example/', BUILD_NUMBER: '3' }, 'jenkins', 'Jenkins'],
    ['Azure Pipelines', { TF_BUILD: 'True' }, 'azure-pipelines', 'Azure Pipelines'],
    [
      'Bitbucket Pipelines',
      { CI: 'true', BITBUCKET_BUILD_NUMBER: '9' },
      'bitbucket-pipelines',
      'Bitbucket Pipelines',
    ],
    ['TeamCity', { TEAMCITY_VERSION: '2024.03' }, 'teamcity', 'TeamCity'],
    ['AppVeyor', { CI: 'True', APPVEYOR: 'True' }, 'appveyor', 'AppVeyor'],
    ['AWS CodeBuild', { CODEBUILD_BUILD_ID: 'proj:1234' }, 'codebuild', 'AWS CodeBuild'],
  ])('%s', (_label, vars, provider, name) => {
    it('is detected with its documented variables', () => {
      setEnv(vars);
      expect(detect()).toEqual({ isCI: true, provider, name, isPR: false });
    });
  });

  describe('pull request detection', () => {
    it.each<[string, Record<string, string>]>([
      ['GitHub pull_request', { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request' }],
      [
        'GitHub pull_request_target',
        { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request_target' },
      ],
      ['GitLab merge request', { GITLAB_CI: 'true', CI_MERGE_REQUEST_ID: '5' }],
      ['GitLab external PR', { GITLAB_CI: 'true', CI_EXTERNAL_PULL_REQUEST_IID: '5' }],
      ['Travis PR number', { TRAVIS: 'true', TRAVIS_PULL_REQUEST: '17' }],
      [
        'CircleCI PR URL',
        { CIRCLECI: 'true', CIRCLE_PULL_REQUEST: 'https://github.com/o/r/pull/1' },
      ],
      ['CircleCI PR number', { CIRCLECI: 'true', CIRCLE_PR_NUMBER: '1' }],
      ['Jenkins multibranch', { JENKINS_URL: 'x', CHANGE_ID: '12' }],
      ['Jenkins ghprb', { JENKINS_URL: 'x', ghprbPullId: '12' }],
      ['Azure Pipelines', { TF_BUILD: 'True', SYSTEM_PULLREQUEST_PULLREQUESTID: '99' }],
      ['Bitbucket', { BITBUCKET_BUILD_NUMBER: '1', BITBUCKET_PR_ID: '4' }],
      ['TeamCity', { TEAMCITY_VERSION: '1', TEAMCITY_PULL_REQUEST_NUMBER: '4' }],
      ['AppVeyor', { APPVEYOR: 'True', APPVEYOR_PULL_REQUEST_NUMBER: '4' }],
      ['CodeBuild', { CODEBUILD_BUILD_ID: 'p:1', CODEBUILD_WEBHOOK_TRIGGER: 'pr/42' }],
    ])('%s', (_label, vars) => {
      setEnv(vars);
      expect(detect().isPR).toBe(true);
    });

    it.each<[string, Record<string, string>]>([
      ['GitHub push', { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push' }],
      ['Travis push build', { TRAVIS: 'true', TRAVIS_PULL_REQUEST: 'false' }],
      // Regression: an unset TRAVIS_PULL_REQUEST used to be reported as a pull request.
      ['Travis without TRAVIS_PULL_REQUEST', { TRAVIS: 'true' }],
      // Regression: CODEBUILD_WEBHOOK_HEAD_REF is the source branch, never refs/pull/*.
      [
        'CodeBuild push webhook',
        {
          CODEBUILD_BUILD_ID: 'p:1',
          CODEBUILD_WEBHOOK_TRIGGER: 'branch/main',
          CODEBUILD_WEBHOOK_HEAD_REF: 'refs/heads/main',
        },
      ],
      ['CodeBuild manual build', { CODEBUILD_BUILD_ID: 'p:1' }],
    ])('%s is not a pull request', (_label, vars) => {
      setEnv(vars);
      expect(detect().isPR).toBe(false);
    });

    it('detects CodeBuild PR builds whose head ref is a branch (regression)', () => {
      setEnv({
        CODEBUILD_BUILD_ID: 'p:1',
        CODEBUILD_WEBHOOK_TRIGGER: 'pr/42',
        CODEBUILD_WEBHOOK_HEAD_REF: 'refs/heads/feature',
      });
      expect(detect().isPR).toBe(true);
    });
  });
});
