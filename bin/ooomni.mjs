#!/usr/bin/env node
import { run } from '../src/cli.mjs';
import { CMD } from '../src/workspace.mjs';

run(process.argv.slice(2)).catch((err) => {
  console.error(`[${CMD}] ${err?.message ?? err}`);
  process.exit(1);
});
