/**
 * bb-wave-2026-12-21.test.tsx — замки волн 0–4 ББ-авто (2026-12-21):
 * режимы Про/Обычный/Быстрый, «Почему и источники» + глоссарий, safety-карточки,
 * PED без скрытых дефолтов, пикер 2.0, экспорт 2.0 (CSV/XLSX-данные), guards UI.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { BbWorkModeBar, BbQuickModePanel } from '../BbWorkModePanel';
import { BbWhySourcesCard } from '../BbWhySourcesCard';
import { buildBBPlan } from '../../../../engines/bb/bb-builder.engine';
import { buildBBPlanCsvContent, buildBBPlanXlsxSheets } from '../bb-auto-plan-utils';

const DIR = resolve(__dirname, '..');
const read = (name: string) => readFileSync(resolve(DIR, name), 'utf8');
const SRC = read('BbAutoConstructor.tsx');

function samplePlan() {
  return buildBBPlan({
    patternId: 'upper_lower_4',
    level: 'intermediate',
    goal: 'mass',
    weeks: 2,
    workMax: {
      chest: 100,
      back: 120,
      quads: 140,
      hamstrings: 100,
      glutes: 120,
      shoulders: 70,
      biceps: 50,
      triceps: 60,
      forearms: 35,
      calves: 80,
      abs: 40,
    },
    equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
    planStartWeek: '2026-12-21',
  });
}

describe('D-04: режимы Быстрый / Обычный / Про', () => {
  it('панель режимов рендерит 3 кнопки, быстрый экран — «что будет собрано» и сборку', () => {
    const bar = renderToStaticMarkup(React.createElement(BbWorkModeBar, { workMode: 'quick', onChange: () => {} }));
    expect(bar).toContain('data-bb="workmode-quick"');
    expect(bar).toContain('data-bb="workmode-normal"');
    expect(bar).toContain('data-bb="workmode-pro"');
    const quick = renderToStaticMarkup(
      React.createElement(BbQuickModePanel, {
        planMode: 'generic_split',
        setPlanMode: () => {},
        bbGoal: 'mass',
        setBbGoal: () => {},
        bbDays: 4,
        setBbDays: () => {},
        bbLevel: 'intermediate',
        setBbLevel: () => {},
        bbWeeks: 8,
        setBbWeeks: () => {},
        programName: null,
        isBuilding: false,
        onBuild: () => {},
      }),
    );
    expect(quick).toContain('data-bb="quick-mode-panel"');
    expect(quick).toContain('data-bb="quick-changes-preview"');
    expect(quick).toContain('data-bb="quick-mode-build"');
    expect(quick).toContain('те же числа');
    expect(quick).not.toMatch(/<select\b/i);
  });

  it('конструктор использует workMode, сохраняет его и не передаёт его в движок как параметр плана', () => {
    expect(SRC).toContain('BbWorkModeBar');
    expect(SRC).toContain('BbQuickModePanel');
    expect(SRC).toContain('setWorkMode(state.workMode)');
    expect(SRC).toMatch(/workMode,\s*\n\s*injuries/);
    expect(SRC).toContain('quickProgramOverrideRef');
    // БЫСТРЫЙ РЕЖИМ ведёт в тот же buildBb (одни и те же числа/валидация).
    expect(SRC).toContain('onQuickBuild={handleQuickBuild}');
    expect(SRC).not.toMatch(/workMode\s*===?\s*['"]pro['"]\s*\?\s*1/);
  });
});

describe('D-05: «Почему и источники» + глоссарий', () => {
  it('BbWhySourcesCard рендерит объяснения L0–L3, провенанс и глоссарий', () => {
    const plan = samplePlan();
    const html = renderToStaticMarkup(React.createElement(BbWhySourcesCard, { plan }));
    expect(html).toContain('data-bb="why-sources-card"');
    expect(html).toContain('data-bb-explanation-level="L0"');
    expect(html).toContain('data-bb-explanation-level="L1"');
    expect(html).toContain('data-bb="provenance-lines"');
    expect(html).toContain('Провенанс плана');
    expect(html).toContain('Глоссарий');
    expect(html).toContain('ID плана');
    expect(html).toMatch(/PMID|эвристика/i);
  });
});

describe('M-03/M-08 + P0-2: safety-карточки и PED-гигиена', () => {
  it('карточки присутствуют в UI-файлах шагов', () => {
    expect(read('bb-step-ped.tsx')).toContain('data-bb="ped-safety-note"');
    expect(read('bb-step-params.tsx')).toContain('data-bb="science-defaults-card"');
    expect(read('bb-contest-prep-sections.tsx')).toContain('data-bb="prep-safety-card"');
    expect(read('bb-step-params.tsx')).toContain('data-bb="cycle-optin"');
  });

  it('PED-дефолтов больше нет: initialState pedDoses не содержит числовых доз', () => {
    const idx = SRC.indexOf('const [pedDoses, setPedDoses] = useState');
    expect(idx).toBeGreaterThan(0);
    const chunk = SRC.slice(idx, idx + 260);
    expect(chunk).not.toMatch(/AAS\s*:\s*500/);
    expect(chunk).not.toMatch(/GH\s*:\s*4\b/);
    expect(chunk).toContain('...(prof.pedDoses || {})');
  });

  it('контест-преп содержит предупреждения про дегидратацию/электролиты/РПП и «нет данных»', () => {
    const prep = read('bb-contest-prep-sections.tsx');
    expect(prep).toMatch(/Дегидратация, электролитные манипуляции/);
    expect(prep).toMatch(/расстройств пищевого поведения/);
    expect(prep).toMatch(/нет данных/);
    expect(prep).toContain('PMID 24864135');
    expect(read('bb-step-ped.tsx')).toMatch(/Pope 2014, PMID 24423981/);
    expect(read('bb-step-params.tsx')).toMatch(/Tsartsapakis 2026, PMID 43081354/);
  });
});

describe('D-03/P1-7: пикер 2.0 и UI-фиксы', () => {
  it('пикер: избранное, focus-trap, 44px, полное описание', () => {
    const picker = read('BbProgramLibraryPicker.tsx');
    expect(picker).toContain('data-bb="lib-fav"');
    expect(picker).toContain('data-bb="lib-fav-filter"');
    expect(picker).toContain('onKeyDown={trapTab}');
    expect(picker).toContain('he_bb_lib_favs_v1');
    expect(picker).not.toContain('p.description.slice(0, 140)');
    expect(picker).toContain('minHeight: 44');
  });

  it('UI-фиксы: workSets guard, календарь-кнопка, подтверждение удаления, персист шага 7, единый CSV', () => {
    const planStep = read('bb-step-plan.tsx');
    expect(planStep).not.toMatch(/e\.workSets\[0\]/);
    expect(planStep).toContain('aria-pressed={active}');
    expect(planStep).toMatch(/<button[\s\S]{0,200}type="button"[\s\S]{0,120}key=\{w\.week\}/);
    const adjust = read('bb-step-adjust.tsx');
    expect(adjust).toContain('data-bb="variant-delete-confirm"');
    expect(adjust).toContain('BbWhySourcesCard');
    expect(SRC).toMatch(/persistPlanAndRuntime\(finalNext\)/);
    expect(SRC).toMatch(/persistPlanAndRuntime\(nextPlan\)/);
    expect(SRC).toContain('buildBBPlanCsvContent(plan)');
  });
});

describe('Остаток волн 2–4 (2026-12-21): standalone, ROM, guardrails, библиотека', () => {
  it('быстрый экран содержит «Разовую тренировку» с фокусами, конструктор умеет её собрать и отправить в плеер', () => {
    const quick = renderToStaticMarkup(
      React.createElement(BbQuickModePanel, {
        planMode: 'generic_split',
        setPlanMode: () => {},
        bbGoal: 'mass',
        setBbGoal: () => {},
        bbDays: 4,
        setBbDays: () => {},
        bbLevel: 'intermediate',
        setBbLevel: () => {},
        bbWeeks: 8,
        setBbWeeks: () => {},
        programName: null,
        isBuilding: false,
        onBuild: () => {},
        onStandalone: () => {},
      }),
    );
    expect(quick).toContain('data-bb="standalone-section"');
    expect(quick).toContain('data-bb="standalone-build"');
    expect(quick).toContain('data-bb="standalone-focus-upper"');
    expect(SRC).toContain('handleStandaloneWorkout');
    expect(SRC).toContain('buildBBStandaloneWorkout');
    expect(SRC).toContain('onStandalone={handleStandaloneWorkout}');
    expect(SRC).toMatch(/training-exit-constructor[\s\S]{0,80}runtime/);
  });

  it('ROM-профиль в шаге 1 и guardrails в шаге 7', () => {
    const params = read('bb-step-params.tsx');
    expect(params).toContain('data-bb="rom-profile-card"');
    expect(params).toContain('data-bb={`rom-profile-${id}`}');
    expect(params).toMatch(/Полная амплитуда — дефолт/);
    expect(SRC).toContain('setRomProfile(state.romProfile)');
    expect(SRC).toMatch(/romProfile:\s*romProfile !== 'full' \? romProfile : undefined/);
    const adjust = read('bb-step-adjust.tsx');
    expect(adjust).toContain('BbGuardrailsCard');
    expect(adjust).toContain('onSendToNutrition={handleSendToNutrition}');
    const card = read('BbGuardrailsCard.tsx');
    expect(card).toContain('data-bb="bodycomp-guardrails-card"');
    expect(card).toContain('data-bb="guardrails-to-nutrition"');
  });
});

describe('D-07/D-08/D-09/D-10: токены, EN-слой, иллюстрация, шеринг', () => {
  it('в BB-UI не осталось «голых» hex-цветов вне var(--token, #fallback)', () => {
    const files = [
      'BbAutoConstructor.tsx',
      'PlanExportCard.tsx',
      'BbProgramLibraryPicker.tsx',
      'BbWhySourcesCard.tsx',
      'BbWorkModePanel.tsx',
      'BbGuardrailsCard.tsx',
      'BbExerciseIllustration.tsx',
      'PlanFeedbackCard.tsx',
      ...[
        'bb-step-adjust.tsx',
        'bb-step-params.tsx',
        'bb-step-ped.tsx',
        'bb-step-plan.tsx',
        'bb-step-prep-cycle.tsx',
        'bb-contest-prep-sections.tsx',
        'bb-contest-prep-post-sections.tsx',
        'bb-quality-sections.tsx',
        'bb-quality-load-sections.tsx',
        'bb-auto-plan-utils.ts',
      ],
    ];
    const offenders: string[] = [];
    for (const f of files) {
      const src = read(f).replace(/var\(--[a-z0-9-]+,\s*#[0-9a-fA-F]{3,6}\)/g, 'VAR');
      const m = src.match(/#[0-9a-fA-F]{3,6}\b/g);
      if (m) offenders.push(`${f}:${m.length}`);
    }
    expect(offenders).toEqual([]);
  });

  it('иллюстрация, шеринг и переход в редактор программ встроены', () => {
    const planStep = read('bb-step-plan.tsx');
    expect(planStep).toContain('<ExerciseMedia exerciseName={e.name}');
    const media = read('ExerciseMedia.tsx');
    expect(media).toContain("import { BbExerciseIllustration } from './BbExerciseIllustration'");
    expect(media).toContain('data-bb="exercise-media"');
    expect(media).not.toMatch(/https?:\/\//);
    const ill = read('BbExerciseIllustration.tsx');
    expect(ill).toContain('data-bb="exercise-illustration"');
    expect(ill).toContain('role="img"');
    expect(ill).not.toMatch(/https?:\/\//);
    const why = read('BbWhySourcesCard.tsx');
    expect(why).toContain('data-bb="why-share"');
    expect(why).toContain('data-bb="why-open-programs"');
    expect(why).toContain("dispatchTrainingOpenTab({ tab: 'programs' })");
    expect(why).toContain('buildBBPlanExplanationEn');
    expect(read('BbGuardrailsCard.tsx')).toContain('buildBBGuardrailsEn');
    expect(read('PlanExportCard.tsx')).toContain('TRAINING PLAN — PRO EXPORT');
  });
});

describe('D-06: экспорт 2.0 (CSV/XLSX-данные)', () => {
  it('CSV включает провенанс и «Почему и источники», таблица не сломана', () => {
    const plan = samplePlan();
    const csv = buildBBPlanCsvContent(plan);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Неделя";"День";"Упражнение"');
    expect(csv).toContain('ПРОВЕНАНС');
    expect(csv).toContain('ID плана');
    expect(csv).toContain('ПОЧЕМУ И ИСТОЧНИКИ');
  });

  it('XLSX-данные содержат 4 листа и заполнены', () => {
    const plan = samplePlan();
    const sheets = buildBBPlanXlsxSheets(plan);
    expect(sheets.map((s) => s.name)).toEqual(['План', 'Объём', 'Почему и источники', 'Провенанс']);
    expect(sheets[0].rows.length).toBeGreaterThan(3);
    expect(sheets[0].rows[0]).toContain('Упражнение');
    expect(sheets[2].rows.some((r) => String(r[0]).startsWith('L0'))).toBe(true);
    expect(sheets[3].rows.some((r) => String(r[1]).includes('ID плана'))).toBe(true);
    const card = read('PlanExportCard.tsx');
    expect(card).toContain('data-bb="export-xlsx"');
    expect(card).toContain('saveBlobApk');
  });
});

describe('Шаг 4: шапка дня на 390px без вертикального текста (2026-12-22)', () => {
  it('шапка дня переносит вторичную кнопку на новую строку, бейдж фазы и кнопка не ломаются по буквам', () => {
    const planStep = read('bb-step-plan.tsx');
    // Заголовок дня: flex-wrap + левый блок с basis, иначе длинная кнопка «Уложить в время»
    // сжимает «День N · Верх» и мета-строку в вертикальные столбцы на узком экране.
    expect(planStep).toMatch(/width: '100%',\s*display: 'flex',\s*flexWrap: 'wrap',/);
    expect(planStep).toMatch(/flex: '1 1 220px'/);
    expect(planStep).toMatch(/whiteSpace: 'nowrap'/);
    expect(planStep).toMatch(/overflowWrap: 'break-word'/);
    expect(planStep).toContain("marginLeft: 'auto'");
  });
});
