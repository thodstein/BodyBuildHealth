/**
 * motion-gauntlet.test.ts — VX-05: офлайн-gauntlet проверки motion-контента.
 *
 * Проверяем: независимые числовые проверки (фазы 0..100 без разрывов, кривые в minDeg..maxDeg,
 * lineOfAction=PULL, FULL_BODY bodyCoverage 8/8), проверки данных Booca (start<end, в пределах
 * frames/fps, покрытие с 0 без разрывов/перехлёстов, ссылки на паки/постеры), CLI `--json`
 * (exit 0, 24/24 спеки, 375 движений / 8 паков, 0 ошибок), `--report <path>` (markdown в temp,
 * не в репо), `--help` и ошибочный флаг.
 */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildMarkdownReport,
  evaluateBoocaData,
  evaluateSpecNumbers,
  PROCESS_DOC,
} from '../../../../scripts/motion-gauntlet.mjs';

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'motion-gauntlet.mjs');
const REGIONS = ['head_neck', 'trunk', 'pelvis', 'shoulder_girdle', 'upper_limb', 'hand', 'lower_limb', 'foot'];

function validSpec(overrides: Record<string, unknown> = {}) {
  return {
    phases: [
      { labelRu: 'Стойка', phasePct: 0 },
      { labelRu: 'Середина', phasePct: 50 },
      { labelRu: 'Конец', phasePct: 100 },
    ],
    modelScope: 'FULL_BODY',
    bodyCoverage: [...REGIONS],
    joints: [
      {
        joint: 'KNEE',
        dof: 'flexion_extension',
        minDeg: 0,
        maxDeg: 120,
        curve: {
          keys: [
            { phasePct: 0, deg: 0 },
            { phasePct: 50, deg: 90 },
            { phasePct: 100, deg: 10 },
          ],
        },
      },
    ],
    muscles: [{ bundleId: 'rectus_femoris', lineOfAction: 'PULL' }],
    ...overrides,
  };
}

function validBooca() {
  return {
    packs: [
      {
        id: 'fitness_x',
        file: 'app/a/pakete/fitness_x.bin',
        frames: 120,
        fps: 60,
        durationSec: 2,
        phases: [
          { label: 'ab', startSec: 0, endSec: 1 },
          { label: 'auf', startSec: 1, endSec: 2 },
        ],
      },
    ],
    groups: [
      {
        id: 'legs',
        label: 'Ноги',
        motions: [{ name: 'Squat', slug: 'squat', tier: 'verified', pack: 'fitness_x' }],
      },
    ],
  };
}

describe('motion-gauntlet: evaluateSpecNumbers (независимые числовые проверки)', () => {
  it('валидная спека: фазы 0..100, кривые в min..max, PULL, покрытие 8/8 — без ошибок', () => {
    const res = evaluateSpecNumbers(validSpec(), 'spec.json', REGIONS);
    expect(res.ok).toBe(true);
    expect(res.findings).toEqual([]);
    expect(res.summary).toContain('фазы 0..100 OK (3)');
    expect(res.summary).toContain('кривые в min..max OK (3 точек)');
    expect(res.summary).toContain('PULL OK (1 мышц)');
    expect(res.summary).toContain('покрытие тела 8/8 OK');
  });

  it('фазы: первая не 0, последняя не 100, дубль/убывание → ошибки area=phases (разрыв покрытия)', () => {
    const badStart = evaluateSpecNumbers(
      validSpec({
        phases: [
          { labelRu: 'a', phasePct: 10 },
          { labelRu: 'b', phasePct: 100 },
        ],
      }),
      'spec.json',
      REGIONS,
    );
    expect(badStart.ok).toBe(false);
    expect(
      badStart.findings.some((f: { area: string; message: string }) => f.area === 'phases' && /0%/.test(f.message)),
    ).toBe(true);

    const badEnd = evaluateSpecNumbers(
      validSpec({
        phases: [
          { labelRu: 'a', phasePct: 0 },
          { labelRu: 'b', phasePct: 90 },
        ],
      }),
      'spec.json',
      REGIONS,
    );
    expect(badEnd.ok).toBe(false);
    expect(
      badEnd.findings.some((f: { area: string; message: string }) => f.area === 'phases' && /100%/.test(f.message)),
    ).toBe(true);

    const dup = evaluateSpecNumbers(
      validSpec({
        phases: [
          { labelRu: 'a', phasePct: 0 },
          { labelRu: 'b', phasePct: 50 },
          { labelRu: 'c', phasePct: 50 },
          { labelRu: 'd', phasePct: 100 },
        ],
      }),
      'spec.json',
      REGIONS,
    );
    expect(dup.ok).toBe(false);
    expect(dup.findings.some((f: { message: string }) => /не больше предыдущей/.test(f.message))).toBe(true);

    const onePhase = evaluateSpecNumbers(validSpec({ phases: [{ labelRu: 'a', phasePct: 0 }] }), 'spec.json', REGIONS);
    expect(onePhase.ok).toBe(false);
    expect(onePhase.findings.some((f: { message: string }) => /минимум 2 фазы/.test(f.message))).toBe(true);
  });

  it('кривые: ключ/start-bottom-end вне minDeg..maxDeg или нечисло → ошибки area=curves', () => {
    const outOfRange = evaluateSpecNumbers(
      validSpec({
        joints: [
          {
            joint: 'KNEE',
            dof: 'flexion_extension',
            minDeg: 0,
            maxDeg: 120,
            curve: {
              keys: [
                { phasePct: 0, deg: 0 },
                { phasePct: 50, deg: 140 },
                { phasePct: 100, deg: -5 },
              ],
            },
          },
        ],
      }),
      'spec.json',
      REGIONS,
    );
    expect(outOfRange.ok).toBe(false);
    const curveErrors = outOfRange.findings.filter((f: { area: string }) => f.area === 'curves');
    expect(curveErrors.some((f: { message: string }) => /выше maxDeg=120/.test(f.message))).toBe(true);
    expect(curveErrors.some((f: { message: string }) => /ниже minDeg=0/.test(f.message))).toBe(true);

    const startEnd = evaluateSpecNumbers(
      validSpec({
        joints: [
          {
            joint: 'ELBOW',
            dof: 'flexion_extension',
            minDeg: 0,
            maxDeg: 150,
            curve: { startDeg: 10, bottomDeg: 160, endDeg: 20 },
          },
        ],
      }),
      'spec.json',
      REGIONS,
    );
    expect(startEnd.ok).toBe(false);
    expect(startEnd.findings.some((f: { message: string }) => /bottomDeg=160 выше maxDeg=150/.test(f.message))).toBe(
      true,
    );

    const nonNumber = evaluateSpecNumbers(
      validSpec({
        joints: [
          {
            joint: 'ELBOW',
            dof: 'flexion_extension',
            minDeg: 0,
            maxDeg: 150,
            curve: { startDeg: 10, bottomDeg: 'oops', endDeg: 20 },
          },
        ],
      }),
      'spec.json',
      REGIONS,
    );
    expect(nonNumber.ok).toBe(false);
    expect(nonNumber.findings.some((f: { message: string }) => /bottomDeg не число/.test(f.message))).toBe(true);
  });

  it('мышцы: lineOfAction !== PULL → ошибка area=pull-only', () => {
    const res = evaluateSpecNumbers(
      validSpec({
        muscles: [
          { bundleId: 'a', lineOfAction: 'PULL' },
          { bundleId: 'b', lineOfAction: 'PUSH' },
        ],
      }),
      'spec.json',
      REGIONS,
    );
    expect(res.ok).toBe(false);
    const pullErrors = res.findings.filter((f: { area: string }) => f.area === 'pull-only');
    expect(pullErrors).toHaveLength(1);
    expect(pullErrors[0].message).toMatch(/b: lineOfAction=PUSH/);
  });

  it('FULL_BODY: bodyCoverage без региона/с дублем/неизвестным → ошибки area=body-coverage', () => {
    const missing = evaluateSpecNumbers(validSpec({ bodyCoverage: REGIONS.slice(0, 7) }), 'spec.json', REGIONS);
    expect(missing.ok).toBe(false);
    expect(
      missing.findings.some(
        (f: { area: string; message: string }) =>
          f.area === 'body-coverage' && /не хватает регионов foot/.test(f.message),
      ),
    ).toBe(true);

    const dup = evaluateSpecNumbers(
      validSpec({ bodyCoverage: [...REGIONS.slice(0, 7), 'foot', 'foot'] }),
      'spec.json',
      REGIONS,
    );
    expect(dup.ok).toBe(false);
    expect(dup.findings.some((f: { message: string }) => /дубликаты регионов/.test(f.message))).toBe(true);

    const unknown = evaluateSpecNumbers(
      validSpec({ bodyCoverage: [...REGIONS.slice(0, 7), 'tail'] }),
      'spec.json',
      REGIONS,
    );
    expect(unknown.ok).toBe(false);
    expect(unknown.findings.some((f: { message: string }) => /неизвестный регион tail/.test(f.message))).toBe(true);

    const regional = evaluateSpecNumbers(
      validSpec({ modelScope: 'REGIONAL', bodyCoverage: undefined, phases: validSpec().phases }),
      'spec.json',
      REGIONS,
    );
    expect(regional.ok).toBe(true);
    expect(regional.summary).toContain('scope=REGIONAL');
  });
});

describe('motion-gauntlet: evaluateBoocaData (паки/фазы/тиры/постеры)', () => {
  it('валидные данные — 0 ошибок, stats {motions:1, groups:1, packs:1, packsOk:1}', () => {
    const res = evaluateBoocaData(validBooca(), { checkImages: true });
    expect(res.findings).toEqual([]);
    expect(res.stats).toEqual({ motions: 1, groups: 1, packs: 1, packsOk: 1 });
  });

  it('фазы пака: отрицательная, start>=end, выход за duration, разрыв, старт не с 0, durationSec mismatch', () => {
    const make = (phases: unknown[], packOverrides: Record<string, unknown> = {}) => {
      const data = validBooca();
      data.packs[0] = { ...data.packs[0], ...packOverrides, phases } as never;
      return evaluateBoocaData(data, { checkImages: false });
    };
    const negative = make([
      { label: 'a', startSec: -0.1, endSec: 1 },
      { label: 'b', startSec: 1, endSec: 2 },
    ]);
    expect(negative.findings.some((f: { message: string }) => /отрицательное время/.test(f.message))).toBe(true);

    const badOrder = make([
      { label: 'a', startSec: 0, endSec: 1 },
      { label: 'b', startSec: 1, endSec: 1 },
    ]);
    expect(badOrder.findings.some((f: { message: string }) => /нужно start < end/.test(f.message))).toBe(true);

    const overDuration = make([
      { label: 'a', startSec: 0, endSec: 1 },
      { label: 'b', startSec: 1, endSec: 2.5 },
    ]);
    expect(overDuration.findings.some((f: { message: string }) => /duration=2\.000/.test(f.message))).toBe(true);

    const gap = make([
      { label: 'a', startSec: 0, endSec: 1 },
      { label: 'b', startSec: 1.2, endSec: 2 },
    ]);
    expect(gap.findings.some((f: { message: string }) => /разрыв\/перехлёст/.test(f.message))).toBe(true);

    const notFromZero = make([{ label: 'a', startSec: 0.5, endSec: 2 }]);
    expect(notFromZero.findings.some((f: { message: string }) => /не с 0/.test(f.message))).toBe(true);

    const mismatch = make(
      [
        { label: 'a', startSec: 0, endSec: 1 },
        { label: 'b', startSec: 1, endSec: 2 },
      ],
      { durationSec: 3 },
    );
    expect(mismatch.findings.some((f: { message: string }) => /durationSec=3/.test(f.message))).toBe(true);

    const zeroFrames = make([{ label: 'a', startSec: 0, endSec: 0.5 }], { frames: 0, durationSec: 0 });
    expect(zeroFrames.findings.some((f: { message: string }) => /frames должно быть > 0/.test(f.message))).toBe(true);
    expect(zeroFrames.stats.packsOk).toBe(0);
  });

  it('группы/тиры/slug/пак/постер: ошибки area=booca и booca-media; checkImages=false не проверяет файл', () => {
    const data = validBooca();
    data.groups[0].motions = [
      { name: '', slug: 'bad slug', tier: 'bogus', pack: 'missing_pack' },
      { name: 'Dup', slug: 'dup', tier: 'verified', pack: 'fitness_x' },
      { name: 'Dup2', slug: 'dup', tier: 'partly', pack: 'fitness_x' },
      { name: 'Img', slug: 'img', tier: 'calculated', pack: 'fitness_x', image: 'img/nope.webp' },
    ];
    const res = evaluateBoocaData(data, { posterRoot: os.tmpdir(), checkImages: true });
    const messages = res.findings.map((f: { message: string }) => f.message).join('\n');
    expect(messages).toMatch(/пустое name/);
    expect(messages).toMatch(/некорректный slug/);
    expect(messages).toMatch(/неизвестный tier bogus/);
    expect(messages).toMatch(/несуществующий пак missing_pack/);
    expect(messages).toMatch(/дубликат slug/);
    expect(messages).toMatch(/постер img\/nope\.webp указан, но файла нет/);
    expect(res.findings.some((f: { area: string }) => f.area === 'booca-media')).toBe(true);

    const noImages = evaluateBoocaData(data, { posterRoot: os.tmpdir(), checkImages: false });
    expect(noImages.findings.some((f: { area: string }) => f.area === 'booca-media')).toBe(false);

    const badPath = evaluateBoocaData({
      ...validBooca(),
      groups: [
        {
          id: 'legs',
          label: 'Ноги',
          motions: [{ name: 'X', slug: 'x', tier: 'verified', image: 'http://evil/x.webp' }],
        },
      ],
    });
    expect(badPath.findings.some((f: { message: string }) => /небезопасный путь постера/.test(f.message))).toBe(true);

    expect(evaluateBoocaData(null).findings[0].message).toMatch(/объектом/);
    expect(
      evaluateBoocaData({ packs: [], groups: [] }).findings.some((f: { message: string }) =>
        /нет паков/.test(f.message),
      ),
    ).toBe(true);
  });
});

describe('motion-gauntlet: CLI (офлайн)', () => {
  it('--json --report <temp>: exit 0, 24/24 спеки, Booca 375/8/8, 0 ошибок; markdown-отчёт пишется по пути', () => {
    const reportPath = path.join(os.tmpdir(), `motion-gauntlet-test-${process.pid}.md`);
    try {
      fs.rmSync(reportPath, { force: true });
      const res = spawnSync(process.execPath, [SCRIPT, '--json', '--report', reportPath], {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 90000,
        maxBuffer: 20 * 1024 * 1024,
      });
      expect(res.status).toBe(0);
      const parsed = JSON.parse(res.stdout);
      expect(parsed.ok).toBe(true);
      expect(parsed.summary.specsTotal).toBe(24);
      expect(parsed.summary.specsPassed).toBe(24);
      expect(parsed.summary.specsFailed).toBe(0);
      expect(parsed.summary.errors).toBe(0);
      expect(parsed.summary.warnings).toBe(0);
      expect(parsed.summary.boocaMotions).toBe(375);
      expect(parsed.summary.boocaGroups).toBe(8);
      expect(parsed.summary.boocaPacks).toBe(8);
      expect(parsed.booca.packsOk).toBe(8);
      expect(parsed.specs).toHaveLength(24);
      expect(parsed.specs.every((s: { status: string }) => s.status === 'ok')).toBe(true);
      expect(parsed.findings.some((f: { area: string }) => f.area === 'visual')).toBe(true);
      expect(parsed.findings.some((f: { area: string }) => f.area === 'examiner')).toBe(true);
      // JSON детерминирован (повторный вызов не нужен: нет Date.now/случайности — проверяем структуру находок).
      for (const f of parsed.findings as Array<{ severity: string; area: string; message: string; target: string }>) {
        expect(['error', 'warn', 'info']).toContain(f.severity);
        expect(f.area.length).toBeGreaterThan(0);
        expect(f.message.length).toBeGreaterThan(0);
        expect(f.target.length).toBeGreaterThan(0);
      }
      // Отчёт записан ТОЛЬКО по явному пути (в temp, не в репо).
      expect(fs.existsSync(reportPath)).toBe(true);
      const report = fs.readFileSync(reportPath, 'utf8');
      expect(report).toBe(buildMarkdownReport(parsed));
      expect(report).toContain('# Motion Gauntlet — отчёт экзаменатора (VX-05)');
      expect(report).toContain('## Спецификации движения');
      expect(report).toContain('## Findings экзаменатора');
      expect(report).toContain('## Что НЕ автоматизировано');
      expect(report).toContain(PROCESS_DOC);
      expect(report).toMatch(/24 \(прошли 24, с ошибками 0\)/);
      expect(report).toMatch(/Booca: 375 движений, 8 групп, 8 паков/);
    } finally {
      fs.rmSync(reportPath, { force: true });
    }
  }, 120000);

  it('--help: exit 0; неизвестный флаг → exit 1', () => {
    const help = spawnSync(process.execPath, [SCRIPT, '--help'], { cwd: ROOT, encoding: 'utf8', timeout: 20000 });
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('--json');
    expect(help.stdout).toContain('--report');
    const bad = spawnSync(process.execPath, [SCRIPT, '--nope'], { cwd: ROOT, encoding: 'utf8', timeout: 20000 });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('FAILED');
    const noValue = spawnSync(process.execPath, [SCRIPT, '--report'], { cwd: ROOT, encoding: 'utf8', timeout: 20000 });
    expect(noValue.status).toBe(1);
    expect(noValue.stderr).toMatch(/не указан путь/);
  });
});
