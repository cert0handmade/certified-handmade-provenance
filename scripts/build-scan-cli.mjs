#!/usr/bin/env node
// Bundles the offline scanner CLI so `npm run scan -- <args>` works without a
// separate TypeScript runtime. Rolldown is already a dev dependency.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

const outDir = fileURLToPath(new URL('../dist-cli/', import.meta.url));
mkdirSync(outDir, { recursive: true });

const build = await rolldown({
  input: fileURLToPath(new URL('../src/core/scanner/cli.ts', import.meta.url)),
  platform: 'node',
  logLevel: 'warn',
});
await build.write({
  file: `${outDir}chm-scan.mjs`,
  format: 'esm',
  sourcemap: false,
});
await build.close();
console.log('Built dist-cli/chm-scan.mjs');
