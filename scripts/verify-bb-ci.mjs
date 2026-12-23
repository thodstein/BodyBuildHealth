#!/usr/bin/env node
/**
 * verify-bb-ci.mjs — локальный гейт проверки кода ББ-авто (паритет с .github/workflows/ci.yml).
 * Запускает строго последовательно (безопасно для 8 GB RAM):
 *   1) npm run type-check
 *   2) npm run verify:apk-design
 *   3) npm run verify:apk-ci
 *   4) все 31 CI-регрессионных теста ББ-авто + 4 новых/UI теста (single-fork Vitest)
 *   5) при флаге --e2e: E2E_USE_DIST=1 npm run e2e:bb-auto
 */
import { spawnSync } from 'node:child_process';

const isWin = process.platform === 'win32';
const runE2E = process.argv.includes('--e2e');

const BB_CI_TESTS = [
  'src/engines/bb/__tests__/bb-auto-audit-2026-10-p0.test.ts',
  'src/engines/bb/__tests__/bb-taper-pro3-e6.test.ts',
  'src/engines/bb/__tests__/bb-taper-pro3-e8.test.ts',
  'src/engines/bb/__tests__/bb-taper-pro3-e9.test.ts',
  'src/engines/bb/__tests__/bb-taper-pro3-e12b.test.ts',
  'src/engines/bb/__tests__/bb-zero-defects-audit-2026-11.test.ts',
  'src/engines/bb/__tests__/bb-critical-audit-2026-12.test.ts',
  'src/engines/bb/__tests__/bb-critical-audit-pass2-2026-12.test.ts',
  'src/engines/bb/__tests__/bb-audit-pass3-regressions.test.ts',
  'src/engines/bb/__tests__/bb-pro-evolution.test.ts',
  'src/engines/bb/__tests__/bb-methodology-wiring.test.ts',
  'src/engines/bb/__tests__/bb-ped-gates.test.ts',
  'src/engines/bb/__tests__/bb-parameter-propagation.test.ts',
  'src/engines/bb/__tests__/bb-program-passthrough.test.ts',
  'src/engines/bb/__tests__/bb-plan-matrix-coverage.test.ts',
  'src/engines/bb/__tests__/bb-catalog-consistency.test.ts',
  'src/engines/bb/__tests__/bb-deterministic-properties.test.ts',
  'src/engines/bb/__tests__/bb-deterministic-cycle-program.test.ts',
  'src/engines/bb/__tests__/bb-exercise-count-benchmark.test.ts',
  'src/engines/bb/__tests__/bb-bb-auto-evidence-provenance.test.ts',
  'src/engines/bb/__tests__/bb-standalone-workout.test.ts',
  'src/engines/bb/__tests__/bb-reminders-share-image.test.ts',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-pro-evolution-ui.test.tsx',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-auto-wiring.test.ts',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-auto-nav.test.ts',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-a11y-dialogs.test.ts',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-auto-apk-controls.test.ts',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-zero-defects-ui-2026-11.test.tsx',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-wave-2026-12-21.test.tsx',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-interactive-2026-12-21.test.tsx',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-d10-2026-12-21.test.tsx',
  // Дополнительные гейты новых волн
  'src/engines/bb/__tests__/bb-wave-audit-fixes.test.ts',
  'src/engines/bb/__tests__/bb-wave5-pro-autoreg.test.ts',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-auto-state-store.test.ts',
  'src/ui/screens/TrainingScreen_parts/__tests__/bb-corrective-ui.test.tsx',
];

function runStep(label, cmd, args, extraEnv = {}) {
  console.log(`\n[verify:bb-ci] ▶ ${label}`);
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell: isWin && cmd === 'npm',
    env: { ...process.env, ...extraEnv },
  });
  if (res.status !== 0) {
    console.error(`[verify:bb-ci] ✖ FAIL: ${label} (exit=${res.status ?? 1})`);
    process.exit(res.status ?? 1);
  }
  console.log(`[verify:bb-ci] ✔ OK: ${label}`);
}

runStep('TypeScript type-check', 'npm', ['run', 'type-check']);
runStep('APK design markers', 'npm', ['run', 'verify:apk-design']);
runStep('APK CI workflow', 'npm', ['run', 'verify:apk-ci']);
runStep('BB-Auto CI regression tests (35 files, single-fork)', process.execPath, [
  '--max-old-space-size=4096',
  './node_modules/vitest/vitest.mjs',
  'run',
  '--pool=forks',
  '--poolOptions.forks.maxForks=1',
  '--poolOptions.forks.minForks=1',
  ...BB_CI_TESTS,
]);
if (runE2E) {
  runStep('Playwright E2E BB-Auto smoke', 'npm', ['run', 'e2e:bb-auto'], { E2E_USE_DIST: '1' });
}
console.log('\n[verify:bb-ci] ✅ ALL CHECKS PASSED');
