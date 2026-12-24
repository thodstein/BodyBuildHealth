/**
 * Замок проводки конструктора ТА/стронга (паритет с BB-Auto: bb-auto-wiring.test.ts).
 *
 * Проверяет, что движковые хелперы и UI-кит реально вызваны из конструктора и
 * карточки плана, а не лежат мёртвым кодом. Полный jsdom-рендер тяжёлый,
 * поэтому guard по исходнику.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '..');
const CTOR = readFileSync(resolve(DIR, 'StrengthSportConstructor.tsx'), 'utf8');
const QUALITY = readFileSync(resolve(DIR, 'StrengthSportQualityStep.tsx'), 'utf8');
const EXPORT = readFileSync(resolve(DIR, 'StrengthSportExportStep.tsx'), 'utf8');
const ACTIONS = readFileSync(resolve(DIR, 'StrengthExportActions.tsx'), 'utf8');
const VIEW = readFileSync(resolve(DIR, 'StrengthSportPlanView.tsx'), 'utf8');
const KIT = readFileSync(resolve(DIR, 'StrengthUI.tsx'), 'utf8');

const count = (src: string, needle: string) => src.split(needle).length - 1;

/** Срез от `from` до ближайшего `to` (исключая `to`). Бросает, если якоря нет. */
function between(src: string, from: string, to: string): string {
  const i = src.indexOf(from);
  if (i < 0) throw new Error(`якорь не найден: ${from}`);
  const j = src.indexOf(to, i + from.length);
  if (j < 0) throw new Error(`второй якорь не найден: ${to}`);
  return src.slice(i, j);
}

describe('конструктор ТА/стронга: сборка, сохранение и экспорт', () => {
  const buildBody = between(CTOR, 'const build = async () => {', 'const handleApplySpecBlock =');

  it('finalizeStrengthSportPlan вызывается до setPlan(p)', () => {
    expect(buildBody).toContain('finalizeStrengthSportPlan(');
    expect(buildBody).toContain('setPlan(p)');
    expect(buildBody.indexOf('finalizeStrengthSportPlan(')).toBeLessThan(buildBody.indexOf('setPlan(p)'));
  });

  it('план сохраняется через saveStrengthSportPlan, отказ хранилища — честный текст', () => {
    expect(buildBody).toContain('const saved = saveStrengthSportPlan(p)');
    // Прямые записи в localStorage в сборке (nutrition/weightcut payload) — под try/catch.
    const persist = between(buildBody, 'const saved = saveStrengthSportPlan(p);', 'let annualFailed = false;');
    expect(persist).toContain('try {');
    expect(persist).toContain("localStorage.setItem('he_strength_nutrition_payload'");
    expect(persist).toContain('} catch {}');
    // При отказе записи пользователь видит «НЕ сохранён», а не ложное «готово».
    const finalMsg = buildBody.slice(buildBody.indexOf('if (saved)'));
    expect(finalMsg).toContain('НЕ сохранён');
  });

  it('правка сета/упражнения сохраняется эффектом с честным текстом при отказе', () => {
    expect(CTOR).toContain('const ok = saveStrengthSportPlan(plan);');
    expect(CTOR).toContain('Правка не сохранена');
  });

  it('buildStrengthSportReport вызывается в экспорте', () => {
    const exportPane = between(CTOR, "{step === 'export' && (", "{step === 'plan' && plan && (");
    expect(exportPane).toContain('<StrengthSportExportStep');
    expect(EXPORT).toContain('buildStrengthSportReport(plan)');
    expect(EXPORT).toContain('onClick={exportToUserProgram}');
    // Сам вызов отчёта живёт в едином StrengthExportActions (в комментарии ExportStep — только якорь).
    expect(ACTIONS).toContain('buildStrengthSportReport(plan)');
  });

  it('StrengthSportPlanView получает plan и onExportProgram + колбэки правок', () => {
    const planPane = between(CTOR, "{step === 'plan' && plan && (", '<TaReferencePanel');
    expect(planPane).toContain('<StrengthSportPlanView');
    expect(planPane).toContain('plan={plan}');
    expect(planPane).toContain('onExportProgram={exportToUserProgram}');
    expect(planPane).toContain('onUpdateEx={updateEx}');
    expect(planPane).toContain('onUpdateSet={updateSet}');
    expect(planPane).toContain('onMoveEx={moveEx}');
  });

  it('kit-контролы реально используются в UI-исходниках', () => {
    expect(KIT).toContain('export const StrengthPopupSelect');
    expect(KIT).toContain('export const ChipToggle');
    expect(count(CTOR, '<StrengthPopupSelect')).toBeGreaterThan(0);
    expect(count(CTOR, '<ChipToggle')).toBeGreaterThan(0);
    expect(count(VIEW, '<ChipToggle')).toBeGreaterThan(0);
  });
});

describe('PlanView: почему упражнение и методика ТА', () => {
  it('exerciseWhy и taMethodologyRows импортированы и вызваны', () => {
    expect(VIEW).toContain('exerciseWhy(ex.id)');
    expect(VIEW).toContain('taMethodologyRows(');
  });

  it('маркеры объяснений и методики присутствуют', () => {
    expect(VIEW).toContain('data-ss="ex-why"');
    expect(VIEW).toContain('data-ss="ex-why-short"');
    expect(VIEW).toContain('data-ss="methodology"');
  });
});

describe('PlanView: правки упражнений и сетов реально привязаны к контролам', () => {
  it('карточка упражнения и строка сета имеют data-ss-маркеры', () => {
    expect(VIEW).toContain('data-ss="exercise"');
    expect(VIEW).toContain('data-ss="set-row"');
  });

  it('onUpdateEx привязан к полям веса, повторов и RIR', () => {
    const weightField = between(VIEW, 'value={ex.weight}', 'placeholder="кг"');
    const repsField = between(VIEW, 'value={ex.reps}', 'placeholder="повт"');
    const rirField = between(VIEW, 'value={ex.rir}', 'placeholder="RIR"');
    expect(weightField).toContain('onUpdateEx(');
    expect(repsField).toContain('onUpdateEx(');
    expect(rirField).toContain('onUpdateEx(');
  });

  it('onMoveEx привязан к кнопкам ↑ и ↓ (с occurrence для дублей)', () => {
    const upIdx = VIEW.search(/onMoveEx\([^)]*-1(?:,\s*\w+)?\)/);
    expect(upIdx).toBeGreaterThan(-1);
    expect(VIEW.slice(upIdx, VIEW.indexOf('</button>', upIdx))).toContain('↑');
    const downIdx = VIEW.search(/onMoveEx\([^)]*,\s*1(?:,\s*\w+)?\)/);
    expect(downIdx).toBeGreaterThan(-1);
    expect(VIEW.slice(downIdx, VIEW.indexOf('</button>', downIdx))).toContain('↓');
  });

  it('onUpdateSet привязан к инпутам внутри ex.workSets.map', () => {
    const setsBlock = between(VIEW, 'ex.workSets.map((s, si) => (', '{annual && (');
    expect(setsBlock).toContain('data-ss="set-row"');
    expect(count(setsBlock, 'onUpdateSet(')).toBeGreaterThanOrEqual(3);
  });

  it('волна 7: 6 контентных карточек смонтированы в plan/quality, свёрнуты, sm-* скрыты для ТА', () => {
    // Шаг «Качество» вынесен в StrengthSportQualityStep.tsx — проверяем владельца каждой карточки.
    for (const [name, src, host] of [
      ['Constructor', CTOR, 'ta-rules-pro-host'],
      ['Constructor', CTOR, 'sm-event-book-host'],
      ['Constructor', CTOR, 'sm-cue-pack-host'],
      ['QualityStep', QUALITY, 'glossary-pro-host'],
      ['QualityStep', QUALITY, 'methodology-guide-host'],
      ['QualityStep', QUALITY, 'cycles-guide-host'],
    ] as const) {
      expect(src, `${name}: host ${host}`).toContain(`data-ss="${host}"`);
    }
    for (const [src, card] of [
      [CTOR, 'StrengthTaRulesCard'],
      [CTOR, 'StrengthSmEventPlaybookCard'],
      [CTOR, 'StrengthSmCuePackCard'],
      [QUALITY, 'StrengthGlossaryProCard'],
      [QUALITY, 'StrengthMethodologyGuideCard'],
      [QUALITY, 'StrengthCyclesGuideCard'],
    ] as const) {
      expect(src, `${card}: import`).toContain(`import { ${card} } from './${card}'`);
      expect(src, `${card}: mount`).toContain(`<${card} defaultOpen={false} />`);
    }
    const smBlock = between(CTOR, "{(plan?.mode ?? mode) !== 'weightlifting' && (", '</>');
    expect(smBlock).toContain('<StrengthSmEventPlaybookCard defaultOpen={false} />');
    expect(smBlock).toContain('<StrengthSmCuePackCard defaultOpen={false} />');
  });

  it('волна 8: plan-coach и log-progress смонтированы (свёрнуты), строки-якоря экспорта сохранены', () => {
    expect(CTOR).toContain("import { StrengthPlanCoachCard } from './StrengthPlanCoachCard'");
    expect(CTOR).toContain('data-ss="plan-coach-host"');
    expect(CTOR).toMatch(
      /<StrengthPlanCoachCard\s+plan=\{plan\}[\s\S]{0,160}refreshTick=\{coachRefreshTick\}[\s\S]{0,160}onOpenStep=\{goStep\}[\s\S]{0,120}defaultOpen=\{false\}\s*\/>/,
    );
    expect(CTOR).toContain('onLogChange={() => setCoachRefreshTick((t) => t + 1)}');
    expect(VIEW).toContain("import { StrengthLogProgressCard } from './StrengthLogProgressCard'");
    expect(VIEW).toContain(
      `<StrengthLogProgressCard
        plan={plan}
        logs={sessionLogs}
        onRefresh={bumpLogs}
        onOpenRunner={() => {
          setRunnerFromLog(true);
          setRunnerOpen(true);
        }}
        defaultOpen={false}
      />`,
    );
    // Строка-якорь source-guard'а экспорта не должна меняться.
    expect(VIEW).toContain('<StrengthTrendsCard plan={plan} />');
  });

  it('волна 10: plan-intensity смонтирован в PlanView, недельный прогресс показывает тоннаж и make%', () => {
    expect(VIEW).toContain("import { StrengthPlanIntensityCard } from './StrengthPlanIntensityCard'");
    expect(VIEW).toContain('data-ss="plan-intensity-host"');
    expect(VIEW).toContain('<StrengthPlanIntensityCard plan={plan} logs={sessionLogs} defaultOpen={false} />');
    expect(VIEW).toContain('тоннаж');
    expect(VIEW).toContain('prog.tonnageDoneKg}/{prog.tonnagePlannedKg} кг');
  });
});
