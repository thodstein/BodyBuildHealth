/**
 * Замок проводки ARM-планировщика (паритет с bb-auto-wiring.test.ts).
 *
 * Проверяет, что ключевые ARM-хелперы реально вызваны из UI, а не лежат
 * мёртвым кодом: калибровка из тестовой недели, consent хаба, гейт экспорта,
 * годовая сборка, массовая дисциплина/профиль в MacrocyclePanel и test-week.
 * Полный jsdom-рендер god-компонента тяжёлый, поэтому guard по исходнику;
 * проверки устойчивы к форматированию (регулярки/contains, без номеров строк).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '..');
const read = (...parts: string[]) => readFileSync(resolve(...parts), 'utf8');

const CTOR = read(DIR, 'ArmAutoConstructor.tsx');
const HUB = read(DIR, 'ArmDiagnosticsHub.tsx');
const LIFT = read(DIR, 'ArmliftingDiagnosticsHub.tsx');
const MACRO = read(DIR, '..', 'SRCBBScreen_parts', 'MacrocyclePanel.tsx');
const EXPORT_ENGINE = read(DIR, '../../../engines/arm/arm-export.engine.ts');
const ARM_BUILDER = read(DIR, '../../../engines/arm/arm-builder.engine.ts');
const ARM_FINALIZE = read(DIR, '../../../engines/arm/arm-finalize.engine.ts');

const countRe = (src: string, re: RegExp): number =>
  (src.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)) ?? []).length;

describe('ARM: калибровка и тестовая неделя', () => {
  it('кнопка «Взять из тестовой недели» подключена к calibrationFromTestWeek', () => {
    expect(CTOR).toMatch(/data-arm=["']calibration-from-test["']/);
    expect(CTOR).toMatch(/calibrationFromTestWeek\s*\(/);
    expect(CTOR).toContain('arm-calibration.engine');
    expect(CTOR).toContain('workMaxPatch');
  });

  it('testWeekEvery доезжает и в сборку плана, и в годовой блок', () => {
    expect(countRe(CTOR, /\btestWeekEvery\s*:/)).toBeGreaterThanOrEqual(2);
    expect(ARM_BUILDER).toContain('injectArmTestWeek');
    expect(ARM_FINALIZE).toContain('injectArmTestWeek');
  });
});

describe('ARM: consent диагностического хаба', () => {
  it('хуки arm-consent / arm-consent-toggle / arm-consent-wipe на месте', () => {
    expect(HUB).toMatch(/data-arm=["']arm-consent["']/);
    expect(HUB).toMatch(/data-arm=["']arm-consent-toggle["']/);
    expect(HUB).toMatch(/data-arm=["']arm-consent-wipe["']/);
    expect(HUB).toMatch(/engines\/arm\/arm-consent/);
    expect(HUB).toContain('ARM_CONSENT_KEY');
  });

  it('смена/отзыв согласия реально подключены (onClick у хуков)', () => {
    const handlerAfter = (hook: string): boolean => {
      const m = new RegExp(`data-arm=["']${hook}["']`).exec(HUB);
      if (!m) return false;
      return /onClick=/.test(HUB.slice(m.index, m.index + 600));
    };
    expect(handlerAfter('arm-consent-toggle')).toBe(true);
    expect(handlerAfter('arm-consent-wipe')).toBe(true);
  });
});

describe('ARM: гейт экспорта (arm-export)', () => {
  it('движок экспортирует helper блокировки armPlanExportBlockReasons', () => {
    expect(EXPORT_ENGINE).toContain('export function armPlanExportBlockReasons');
  });

  it('хаб проверяет armPlanExportBlockReasons перед выгрузкой .ics', () => {
    expect(HUB).toMatch(/armPlanExportBlockReasons\s*\(/);
    expect(HUB).toContain('arm-export.engine');
  });

  it('хаб переприменяет return-to-load капы после инъекции коррекций', () => {
    const capIdx = HUB.indexOf('applyArmReturnToLoadCapsToPlan(');
    const refreshIdx = HUB.indexOf('refreshArmPlanSnapshot(working', capIdx);
    expect(capIdx).toBeGreaterThan(0);
    expect(refreshIdx).toBeGreaterThan(capIdx);
  });

  it('конструктор гейтит экспорт движковым helper-ом (без локального status===blocked)', () => {
    expect(CTOR).toMatch(/armPlanExportBlockReasons\s*\(/);
    // Локальный гейт по validation.status блокировал MRV-overflow — не возвращаем.
    expect(CTOR).not.toMatch(/validation\?\.status\s*===\s*['"]blocked['"]/);
    expect(CTOR).toMatch(/assertArmPlanExportable\(/);
    expect(CTOR).toMatch(/data-arm=["']export-actions["']/);
    expect(CTOR).toMatch(/arm-export\.engine|buildArmPrintHtml|buildArmIcs|buildArmPlanCsv/);
    expect(CTOR).toMatch(/disabled=\{[^}]*exportBlocked[^}]*\}/);
    expect(CTOR).toMatch(/ArmPlanExportBlockedError/);
  });
});

describe('ARM: годовая сборка', () => {
  it('конструктор собирает блоки года через buildArmYearAsync (worker+fallback) и пишет общий годовой план', () => {
    expect(CTOR).toContain('buildArmYearAsync(');
    const handler = readFileSync(
      resolve(process.cwd(), 'src', 'engines', 'arm', 'arm-build-worker-handler.ts'),
      'utf8',
    );
    expect(handler).toContain('buildArmBlock(');
    expect(CTOR).toContain('armYearBlocksToMacro(');
    expect(CTOR).toContain('annualPlanFromMacro(');
    expect(CTOR).toContain('saveAnnualTrainingPlan(');
    expect(CTOR).toMatch(/data-arm=["']year-blocks["']/);
    expect(CTOR).toMatch(/data-arm=["']year-result["']/);
    expect(CTOR).toMatch(/data-arm=["']annual-workmax["']/);
  });

  it('армлифтинг-хаб: годовой overlay собран и сохранён из UI', () => {
    expect(LIFT).toMatch(/data-arm=["']lift-annual["']/);
    expect(LIFT).toContain('buildArmliftAnnualOverlay(');
    expect(LIFT).toContain('saveArmliftAnnualOverlay(');
  });
});

describe('ARM: MacrocyclePanel — массовая дисциплина и профиль', () => {
  it('bulk arm-discipline-all через PopupSelect и applyArmDisciplineAll', () => {
    expect(MACRO).toMatch(/data-arm=["']arm-discipline-all["']/);
    expect(MACRO).toContain('ARM_DISCIPLINE_ALL_OPTIONS');
    expect(MACRO).toContain('applyArmDisciplineAll(');
    expect(MACRO).toMatch(/applyArmDisciplineAll\s*\(\s*v/);
  });

  it('arm-profile берёт снимок профиля через armProfileSnapshot', () => {
    expect(MACRO).toMatch(/data-arm=["']arm-profile["']/);
    expect(MACRO).toContain('armProfileSnapshot');
    expect(MACRO).toMatch(/currentArmProfile\s*\(\s*\)/);
  });
});
