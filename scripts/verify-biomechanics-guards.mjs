#!/usr/bin/env node
// Legacy entrypoint kept for docs/skills compatibility.
// The real guard is the Rust CLI in tools/he-verify (run: `npm run verify:biomechanics`).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const res = spawnSync(process.execPath, [join(here, 'he-verify.mjs'), 'biomechanics'], {
  stdio: 'inherit',
});
process.exit(res.status ?? 1);
