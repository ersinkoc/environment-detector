import { oxogConfig } from './eslint.base.mjs';

export default [
  ...oxogConfig(),
  {
    // Repo policy kept from the 1.x config.
    files: ['src/**/*.ts'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
];
