import env, { EnvironmentDetector } from '../../src/index';
import { useIsolatedEnv } from '../helpers/env';

describe('shared detection cache', () => {
  const setEnv = useIsolatedEnv();

  beforeEach(() => {
    env.clearCache();
    jest.useFakeTimers({ now: 1_000_000 });
  });

  afterEach(() => {
    jest.useRealTimers();
    env.clearCache();
  });

  it("honours each instance's cacheTimeout for entries written by another instance (regression)", () => {
    // The default instance caches "not CI" for its 60 s default timeout...
    expect(env.isCI).toBe(false);

    setEnv({ CI: 'true' });
    jest.advanceTimersByTime(1_000);

    // ...an instance configured with a 500 ms timeout must not be served that 1 s old entry.
    const shortLived = new EnvironmentDetector({ cacheTimeout: 500 });
    expect(shortLived.isCI).toBe(true);
  });

  it('still serves fresh entries from the shared cache', () => {
    expect(env.isCI).toBe(false);
    setEnv({ CI: 'true' });
    jest.advanceTimersByTime(100);
    expect(new EnvironmentDetector({ cacheTimeout: 500 }).isCI).toBe(false);
  });

  it('re-detects after clearCache()', () => {
    expect(env.isCI).toBe(false);
    setEnv({ CI: 'true' });
    env.clearCache();
    expect(env.isCI).toBe(true);
  });
});
