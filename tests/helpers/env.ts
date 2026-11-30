/**
 * Runs detectors against a controlled process.env: every test starts from an
 * empty environment (so the CI/cloud variables of the machine running the tests
 * cannot leak in) and the real environment is restored afterwards.
 */
export function useIsolatedEnv(): (vars: Record<string, string>) => void {
  const original = process.env;

  beforeEach(() => {
    process.env = {};
  });

  afterEach(() => {
    process.env = original;
  });

  return (vars) => {
    Object.assign(process.env, vars);
  };
}
