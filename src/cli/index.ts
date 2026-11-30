#!/usr/bin/env node
import { runCli } from './run';

runCli(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error('CLI Error:', error);
    process.exitCode = 1;
  },
);
