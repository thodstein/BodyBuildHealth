import { describe, expect, it } from 'vitest';
import * as XLSXNS from 'xlsx';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildCombatExplanations, combatExerciseWhy, combatExplanationSummary } from '../combat-explanations';
import { buildCombatPlanIcs, buildCombatCsv, buildCombatPrintHtml } from '../combat-print.engine';
import { buildCombatXlsxBuffer, buildCombatXlsxHtml } from '../combat-xlsx.engine';
import { combatPlanToUserProgram } from '../combat-integration.engine';
import type { CombatInput, CombatPlan } from '../combat.types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

const SOURCE = {
  kind: 'ready_template' as const,
  templateId: 'cb-kick-cond-6',
  templateName: 'Кикбоксинг · кондиция 6 нед',
  author: 'Boxing Science · кондиция',
  mode: 'adapted' as const,
  notes: ['заметка "в кавычках", с запятой'],
};

const NEW_INPUT = {
  styleVariant: 'kickboxing_full',
  volumeGoal: 'mav',
  volumeRamp: 'linear',
  volumeWave: 'weekly',
  maxSessionMinutes: 75,
  progressionStrategy: 'double',
  deloadType: 'pump',
  pedPhase: 'on',
  sourceTemplate: { id: 'cb-kick-cond-6', mode: 'adapted', notes: ['заметка "в кавычках", с запятой'] },
  mevCalibration: {
    chest: { mev: 6, mav: 10, mrv: 14 },
    back: { mev: 8, mav: 12, mrv: 16 },
  },
  travelWeeks: [3, 4],
} as const;

function mkPlan(overrides: Partial<CombatInput> = {}): CombatPlan {
  const built = finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'kickboxing',
      goal: 'power',
      level: 'advanced',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      ...overrides,
    } as any),
  );
  return {
    ...built,
    source: SOURCE,
    inputSnapshot: {
      ...(built.inputSnapshot as any),
      ...NEW_INPUT,
      ...(overrides as any),
    },
  } as CombatPlan;
}

const NO_GARBAGE = /undefined|NaN|\[object Object\]/;

describe('combat-explanations · новые входы C-P1-1…C-P2-1', () => {
  it('объясняет styleVariant, объёмные стратегии, лимит, прогрессию, делод, PED-фазу, шаблон, калибровку и travelWeeks', () => {
    const plan = mkPlan();
    const items = buildCombatExplanations(plan).flatMap((g) => g.items);
    const byId = new Map(items.map((i) => [i.id, i]));

    for (const id of [
      'styleVariant',
      'sourceTemplate',
      'volumeGoal',
      'volumeRamp',
      'volumeWave',
      'maxSessionMinutes',
      'progressionStrategy',
      'deloadType',
      'pedPhase',
      'mevCalibration',
      'travelWeeks',
    ]) {
      expect(byId.has(id), `нет строки ${id}`).toBe(true);
      const it = byId.get(id)!;
      expect(`${it.label} ${it.value} ${it.effect} ${it.basis}`).not.toMatch(NO_GARBAGE);
    }

    expect(byId.get('styleVariant')!.value).toContain('Кикбоксинг');
    expect(byId.get('styleVariant')!.effect).toContain('Оговорка');
    expect(byId.get('sourceTemplate')!.value).toContain(SOURCE.templateName);
    expect(byId.get('sourceTemplate')!.value).toContain(SOURCE.templateId);
    expect(byId.get('sourceTemplate')!.value).toContain('адаптировано под атлета');
    expect(byId.get('volumeGoal')!.value).toBe('MAV');
    expect(byId.get('volumeGoal')!.effect).toContain('MEV');
    expect(byId.get('volumeRamp')!.effect).toContain('растёт');
    expect(byId.get('volumeWave')!.effect).toContain('чередуется');
    expect(byId.get('volumeWave')!.effect).toContain('нечётн');
    expect(byId.get('maxSessionMinutes')!.value).toBe('75 мин');
    expect(byId.get('progressionStrategy')!.effect).toContain('дневник');
    expect(byId.get('progressionStrategy')!.effect).toContain('RIR ≤2');
    expect(byId.get('deloadType')!.effect).toContain('объём');
    expect(byId.get('deloadType')!.effect).toContain('×0.7');
    expect(byId.get('deloadType')!.effect).toContain('RIR ≥3');
    expect(byId.get('deloadType')!.effect).toContain('×0.85');
    expect(byId.get('pedPhase')!.active).toBe(true);
    expect(byId.get('pedPhase')!.effect).toContain('капа');
    expect(byId.get('mevCalibration')!.value).toContain('групп: 2');
    expect(byId.get('mevCalibration')!.effect).toContain('не норматив');
    expect(byId.get('mevCalibration')!.effect).toMatch(/сумм/i);
    expect(byId.get('mevCalibration')!.effect).toMatch(/финализатор/i);
    expect(byId.get('travelWeeks')!.value).toBe('нед 3, 4');

    const summary = combatExplanationSummary(plan);
    for (const needle of [
      'Вариант стиля',
      'Источник программы',
      'Цель объёма',
      'Рампа объёма',
      'Волна объёма',
      'Лимит сессии',
      'Стратегия прогрессии',
      'Тип разгрузки',
      'Фаза ПЕД-контекста',
      'Калибровка объёма',
      'Недели поездки',
    ]) {
      expect(summary, needle).toContain(needle);
    }
    expect(summary).not.toMatch(NO_GARBAGE);
  });

  it('pedPhase pct/off — без PED-надбавки и с пометкой неприменённого пункта', () => {
    for (const phase of ['pct', 'off'] as const) {
      const plan = mkPlan({ pedPhase: phase } as any);
      const ped = buildCombatExplanations(plan).find((g) => g.id === 'ped')!;
      const item = ped.items.find((i) => i.id === 'pedPhase')!;
      expect(item.active, phase).toBe(false);
      expect(item.effect, phase).toContain('не применяется');
      expect(combatExplanationSummary(plan)).toContain('○ Фаза ПЕД-контекста');
    }
  });

  it('volumeWave=biweekly: эффект описывает двухнедельные блоки', () => {
    const plan = mkPlan({ volumeWave: 'biweekly' });
    const item = buildCombatExplanations(plan)
      .flatMap((g) => g.items)
      .find((i) => i.id === 'volumeWave')!;
    expect(item.effect).toMatch(/двухнедельн/i);
    expect(item.effect).toMatch(/блок/i);
  });
});

describe('combatExerciseWhy · библиотека C-P1-3', () => {
  it('добавляет мышцы, биомеханику, риски и доказательность без undefined', () => {
    const plan = mkPlan();
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    const why = combatExerciseWhy(ex, plan, 1);
    const labels = why.lines.map((l) => l.label);
    for (const l of [
      'Зачем',
      'Дозировка',
      'Почему так',
      'Мышцы',
      'Биомеханика',
      'Риски',
      'Доказательность',
      'Прогрессия',
      'Альтернативы',
    ]) {
      expect(labels, l).toContain(l);
    }
    for (const line of why.lines) {
      expect(`${line.label}: ${line.text}`).not.toMatch(NO_GARBAGE);
    }
    expect(why.lines.find((l) => l.label === 'Мышцы')!.text.length).toBeGreaterThan(2);
    expect(why.lines.find((l) => l.label === 'Риски')!.text.length).toBeGreaterThan(2);
    expect(why.lines.find((l) => l.label === 'Доказательность')!.text).toContain('S');
  });

  it('неизвестное упражнение получает обобщённую карточку с оговоркой', () => {
    const plan = mkPlan();
    const ex = {
      ...plan.weeksData[0].sessions[0].exercises[0],
      id: 'custom_unknown_ex',
      name: 'Неизвестное упражнение',
      technique: undefined,
    } as any;
    const why = combatExerciseWhy(ex, plan, 1);
    const dos = why.lines.find((l) => l.label === 'Доказательность')!;
    expect(dos.text).toContain('индивидуальная карточка не задана');
    for (const line of why.lines) expect(`${line.label}: ${line.text}`).not.toMatch(NO_GARBAGE);
  });
});

describe('C-P2-4 · экспорт источника и «Почему так»', () => {
  it('печать: секции «Источник программы» и «Почему так (пояснения)» с экранированием', () => {
    const plan = mkPlan();
    const html = buildCombatPrintHtml(plan);
    expect(html).toContain('Источник программы');
    expect(html).toContain(SOURCE.templateName);
    expect(html).toContain(SOURCE.author);
    expect(html).toContain('Почему так (пояснения)');
    expect(html).toContain('Дисциплина:');
    expect(html).toContain('Прогрессия');
    expect(html).not.toMatch(NO_GARBAGE);
    expect(html).toContain('Обоснование');
    expect(html).toContain('hash:');
  });

  it('CSV: шапка и строки сохранены, секции источника/пояснений добавлены с экранированием', () => {
    const plan = mkPlan();
    const csv = buildCombatCsv(plan);
    expect(csv.split('\n')[0].startsWith('week,phase,day')).toBe(true);
    expect(csv).toContain('# Источник программы');
    expect(csv).toContain(SOURCE.templateName);
    expect(csv).toContain('# Почему так (пояснения)');
    expect(csv).toContain('Дисциплина:');
    expect(csv).toContain('""в кавычках""');
    expect(csv).not.toMatch(NO_GARBAGE);
    // первая строка — прежняя шапка ровно из 14 колонок
    expect(csv.split('\n')[0].split(',')).toHaveLength(14);
  });

  it('XLSX HTML и бинарный лист «Мета» несут источник и пояснения', () => {
    const plan = mkPlan();
    const html = buildCombatXlsxHtml(plan);
    expect(html).toContain('Источник программы');
    expect(html).toContain(SOURCE.templateName);
    expect(html).toContain('Почему так (пояснения)');
    expect(html).toContain('Дисциплина:');
    expect(html).not.toMatch(NO_GARBAGE);

    const buf = buildCombatXlsxBuffer(plan);
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    const wb = XLSX.read(buf, { type: 'array' });
    expect(wb.SheetNames).toEqual(['План', 'Heatmap', 'Мета']);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['Мета'], { header: 1 }) as any[][];
    expect(rows.some((r) => r[0] === 'Источник программы' && String(r[1]).includes(SOURCE.templateName))).toBe(true);
    expect(rows.some((r) => r[0] === 'Почему так (пояснения)')).toBe(true);
    expect(rows.some((r) => String(r[1] || '').includes('Дисциплина:'))).toBe(true);
    for (const row of rows) {
      expect(row.join(' ')).not.toMatch(NO_GARBAGE);
    }
  });

  it('ручная программа: provenance плана в meta, ProgramSource не ломается', () => {
    const plan = mkPlan();
    const program = combatPlanToUserProgram(plan);
    expect(program.meta.source).toBe('from_build');
    expect(program.meta.combatSource).toEqual(plan.source);
    expect(program.meta.combatSource.templateId).toBe(SOURCE.templateId);
    expect(JSON.stringify(program.meta)).not.toMatch(NO_GARBAGE);

    const noSource = { ...plan, source: undefined } as CombatPlan;
    const program2 = combatPlanToUserProgram(noSource);
    expect(program2.meta.source).toBe('from_build');
    expect(program2.meta.combatSource).toBeNull();
  });

  it('ICS не затронут и остаётся валидным', () => {
    const plan = mkPlan();
    const ics = buildCombatPlanIcs(plan, '2027-01-04');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).not.toMatch(NO_GARBAGE);
  });
});
