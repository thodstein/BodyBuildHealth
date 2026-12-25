/**
 * arm-constructor-wave14-2026-12.test.tsx — wave 14 (ARM-конструктор):
 *  - загрузка варианта и импорт JSON проходят normalizeImportedArmPlan +
 *    refreshArmPlanSnapshot: без валидации план не применяется/не персистится;
 *  - импорт сырого плана без repsRange не роняет рендер, repsRange не выдумывается
 *    (UI показывает «—»), sets === workSets.length;
 *  - restoreUiFromSnapshot сбрасывает stale-поля формы, если снимок отсутствует;
 *  - source-guards: planDash в useMemo, нет swallow ошибки refresh в импорте.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor, normalizeImportedArmPlan } from '../ArmAutoConstructor';
import { armPlanExportBlockReasons } from '../../../../engines/arm/arm-export.engine';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
});

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, `секция ${re}`).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

function flashText(): string {
  return document.querySelector('[data-arm="msg"]')?.textContent || '';
}

function storedPlan(): any {
  const raw = localStorage.getItem('he_arm_last_plan');
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  return parsed.plan || parsed;
}

function minimalPlan(name = 'Baseline'): any {
  return {
    pattern: { id: 'arm_4_upper_lower', name },
    level: 'intermediate',
    discipline: 'armwrestling',
    technique: 'balanced',
    goal: 'strength',
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            sessionTag: 'A',
            character: 'тяж',
            exercises: [
              {
                name: 'Сгибание кисти',
                muscle: 'wrist_flexors',
                sets: 3,
                repsRange: [6, 8],
                rir: 2,
                workSets: [
                  { weight: 20, reps: 6, rir: 2 },
                  { weight: 20, reps: 6, rir: 2 },
                  { weight: 20, reps: 6, rir: 2 },
                ],
              },
            ],
          },
        ],
      },
    ],
    rationale: [],
    safetyWarnings: [],
  };
}

describe('ARM wave 14: source-guard', () => {
  it('нормализация/снимок общие для импорта и варианта, ошибка refresh не проглатывается', () => {
    expect(SRC).toContain('export function normalizeImportedArmPlan(');
    expect(SRC).toContain('const prepareArmPlanForApply = (rawPlan: any)');
    expect(SRC).toContain('applyImportedArmPlan(normalized.plan, fileName)');

    const importJsonStart = SRC.indexOf('const importArmPlanJson');
    const importJsonEnd = SRC.indexOf('const handleArmPlanJsonFile');
    expect(importJsonStart).toBeGreaterThan(0);
    const importJsonSrc = SRC.slice(importJsonStart, importJsonEnd);
    expect(importJsonSrc).toContain('normalizeImportedArmPlan(candidate)');
    expect(importJsonSrc).toContain('applyImportedArmPlan(normalized.plan, fileName)');

    const applyStart = SRC.indexOf('const applyImportedArmPlan');
    const applyEnd = SRC.indexOf('const importArmPlanJson');
    expect(applyStart).toBeGreaterThan(0);
    const applySrc = SRC.slice(applyStart, applyEnd);
    expect(applySrc).toContain('prepareArmPlanForApply(plan)');
    expect(applySrc).toContain('Не удалось проверить импортированный план');
    expect(applySrc).not.toMatch(/refreshArmPlanSnapshot[\s\S]{0,240}catch[\s\S]{0,80}next\s*=\s*plan/);

    const prepStart = SRC.indexOf('const snapshotArmPlanForApply');
    const prepEnd = SRC.indexOf('const applyValidatedArmPlan');
    expect(prepStart).toBeGreaterThan(0);
    const prepSrc = SRC.slice(prepStart, prepEnd);
    expect(prepSrc).toContain('refreshArmPlanSnapshot(');
    expect(prepSrc).toMatch(/catch\s*\(e: any\)\s*\{\s*return\s*\{\s*ok: false/);
    expect(prepSrc).not.toContain('next = plan');

    const variantLoadIdx = SRC.indexOf('const normalized = normalizeImportedArmPlan(v.plan)');
    expect(variantLoadIdx).toBeGreaterThan(0);
    expect(SRC).toContain('const prepared = snapshotArmPlanForApply(normalized.plan)');
    expect(SRC).toContain('applyValidatedArmPlan(prepared.plan)');

    expect(SRC).not.toMatch(/ex\.repsRange\[/);
    expect(SRC).toContain("ex.repsRange?.[0] ?? '—'");
  });

  it('planDash мемоизирован по viewPlan', () => {
    expect(SRC).toContain('const planDash = useMemo(() => {');
    expect(SRC).not.toContain('const planDash = (() => {');
    const start = SRC.indexOf('const planDash = useMemo');
    const end = SRC.indexOf('// Саммари аккордеонов', start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const dashSrc = SRC.slice(start, end);
    expect(dashSrc).toContain('}, [viewPlan]);');
  });
});

describe('ARM wave 14: normalizeImportedArmPlan', () => {
  it('чинит sets/workSets/safetyWarnings/rationale, не выдумывает repsRange и отбрасывает непригодное', () => {
    const bad = normalizeImportedArmPlan({
      pattern: { name: 'N' },
      weeks: [
        {
          week: 'x',
          sessions: [
            {
              exercises: [{ name: 'X', sets: 3, workSets: [], muscle: 123, movementPattern: { a: 1 } }],
            },
          ],
        },
      ],
      safetyWarnings: { broken: true },
      rationale: 'not-array',
    });
    expect(bad.ok).toBe(true);
    if (bad.ok) {
      const ex = bad.plan.weeks[0].sessions[0].exercises[0];
      expect(bad.plan.weeks[0].week).toBe(1);
      // Wave 21 (P3 #19): отсутствующий repsRange не заменяется дефолтом [6,8].
      expect(ex.repsRange).toBeUndefined();
      expect(ex.sets).toBe(3);
      expect(ex.workSets).toHaveLength(3);
      expect(ex.sets).toBe(ex.workSets.length);
      expect(ex.muscle).toBe('123');
      expect(ex.movementPattern).toBe('[object Object]');
      expect(bad.plan.safetyWarnings).toEqual([]);
      expect(bad.plan.rationale).toEqual([]);
    }
    expect(normalizeImportedArmPlan({ pattern: { name: 'N' }, weeks: [] }).ok).toBe(false);
    expect(normalizeImportedArmPlan({ pattern: { name: 'N' }, weeks: 'nope' }).ok).toBe(false);
    expect(normalizeImportedArmPlan({ pattern: { name: 'N' }, weeks: [null] }).ok).toBe(false);
    expect(normalizeImportedArmPlan({ pattern: { name: 'N' }, weeks: [{ week: 1, sessions: null }] }).ok).toBe(false);
    expect(
      normalizeImportedArmPlan({
        pattern: { name: 'N' },
        weeks: [{ week: 1, sessions: [{ exercises: null }] }],
      }).ok,
    ).toBe(false);
    const noPattern = normalizeImportedArmPlan({ weeks: [{ week: 1, sessions: [] }] });
    expect(noPattern.ok).toBe(true);
    if (noPattern.ok) expect(noPattern.plan.pattern?.name).toBeTruthy();
  });

  it('гигантские sets/workSets ограничиваются 200 с предупреждением (не вешают WebView), >52 недель отклоняется', () => {
    const huge = normalizeImportedArmPlan({
      pattern: { name: 'Huge' },
      weeks: [
        {
          week: 1,
          sessions: [{ exercises: [{ name: 'X', sets: 1_000_000_000, workSets: [] }] }],
        },
      ],
    });
    expect(huge.ok).toBe(true);
    if (huge.ok) {
      const ex = huge.plan.weeks[0].sessions[0].exercises[0];
      expect(ex.sets).toBe(200);
      expect(ex.workSets).toHaveLength(200);
      expect(huge.plan.safetyWarnings.join(' ')).toMatch(/ограничено до 200/);
    }
    const manyWeeks = Array.from({ length: 53 }, (_, i) => ({ week: i + 1, sessions: [] }));
    const tooMany = normalizeImportedArmPlan({ pattern: { name: 'Many' }, weeks: manyWeeks });
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.error).toMatch(/много недель/);
  });

  it('P3 #19 регрессия: repsRange не выдумывается (частичный/битый/изометрия), 80 сетов не режется до 50', () => {
    const r = normalizeImportedArmPlan({
      pattern: { name: 'Honest' },
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                { name: 'NoRange', sets: 1 },
                { name: 'IsoNoRange', sets: 1, isStatic: true },
                { name: 'BadRange', sets: 1, repsRange: 'oops' },
                { name: 'ZeroRange', sets: 1, repsRange: [0, 0] },
                { name: 'OneBound', sets: 1, repsRange: [10] },
                { name: 'Reversed', sets: 1, repsRange: [12, 8] },
                { name: 'Pair', sets: 1, repsRange: ['6', '8'] },
                { name: 'Eighty', sets: 80, workSets: [] },
              ],
            },
          ],
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ex = r.plan.weeks[0].sessions[0].exercises;
    expect(ex[0].repsRange).toBeUndefined();
    expect(ex[1].repsRange).toBeUndefined();
    expect(ex[2].repsRange).toBeUndefined();
    expect(ex[3].repsRange).toBeUndefined();
    expect(ex[4].repsRange).toEqual([10, 10]);
    expect(ex[5].repsRange).toEqual([12, 12]);
    expect(ex[6].repsRange).toEqual([6, 8]);
    expect(ex[7].sets).toBe(80);
    expect(ex[7].workSets).toHaveLength(80);
    expect(r.plan.safetyWarnings).toEqual([]);
  });

  it('строковые списки: null/объекты/бросающий toString не дают «null» и не роняют', () => {
    const r = normalizeImportedArmPlan({
      pattern: { name: 'Lines' },
      weeks: [{ week: 1, sessions: [] }],
      rationale: [
        null,
        undefined,
        'ок',
        {
          toString() {
            throw new Error('boom');
          },
        },
      ],
      safetyWarnings: [{ a: 1 }, 'варн'],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.plan.rationale).toEqual(['ок']);
      expect(r.plan.safetyWarnings).toEqual(['варн']);
    }
  });
});

describe('ARM wave 14: загрузка варианта', () => {
  it('валидирует снимок при загрузке и не обходит export gate', () => {
    localStorage.setItem('he_arm_last_plan', JSON.stringify(minimalPlan('Baseline')));
    localStorage.setItem(
      'he_arm_plan_variants',
      JSON.stringify([
        {
          id: 'v1',
          name: 'V',
          dateIso: '2026-12-18T00:00:00.000Z',
          plan: {
            pattern: { name: 'VariantX' },
            weeks: [{ week: 1, sessions: [{ exercises: [{ name: 'X', sets: 3 }] }] }],
          },
        },
        {
          id: 'v2',
          name: 'Blocked',
          dateIso: '2026-12-18T00:00:00.000Z',
          plan: {
            pattern: { name: 'BlockedX' },
            weeks: [
              {
                week: 1,
                sessions: [
                  {
                    exercises: [{ name: 'Y', muscle: 'wrist_flexors', sets: 3, repsRange: [6, 8], rir: 9 }],
                  },
                ],
              },
            ],
          },
        },
      ]),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    openSec(/Варианты плана/);

    fireEvent.click(screen.getByLabelText('Загрузить V'));
    expect(flashText()).toContain('Вариант загружен: V');
    const loaded = storedPlan();
    expect(loaded.pattern.name).toBe('VariantX');
    expect(loaded.validation).toBeTruthy();
    expect(loaded.validation.status).toBeTruthy();
    expect(Array.isArray(loaded.validation.errors)).toBe(true);
    expect(Array.isArray(loaded.validation.blocked)).toBe(true);
    expect(loaded.report).toBeTruthy();
    expect(loaded.metrics).toBeTruthy();
    expect(loaded.planSnapshotId).toBeTruthy();
    const ex = loaded.weeks[0].sessions[0].exercises[0];
    expect(ex.repsRange).toBeUndefined();
    expect(ex.sets).toBe(ex.workSets.length);
    expect(document.body.textContent || '').toContain('VariantX');
    expect(document.body.textContent || '').toContain('3×—-—');

    // blocked-вариант: снимок строится при загрузке → export gate реально блокирует.
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    openSec(/Варианты плана/);
    fireEvent.click(screen.getByLabelText('Загрузить Blocked'));
    const blocked = storedPlan();
    expect(blocked.pattern.name).toBe('BlockedX');
    expect(blocked.validation.status).toBe('blocked');
    expect(blocked.validation.errors.join(' ')).toMatch(/RIR 9/);
    expect(armPlanExportBlockReasons(blocked).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    const banner = document.querySelector('[data-arm="export-blocked"]');
    expect(banner, 'баннер блокировки экспорта').toBeTruthy();
    expect(banner!.textContent || '').toContain('Экспорт заблокирован');
    const printBtn = screen.getByRole('button', { name: '🖨 Печать' }) as HTMLButtonElement;
    expect(printBtn.disabled).toBe(true);
  }, 30000);

  it('битый вариант (weeks не массив / sessions null) отклоняется честно, план не перезаписывается', () => {
    const baseline = JSON.stringify(minimalPlan('Baseline'));
    localStorage.setItem('he_arm_last_plan', baseline);
    localStorage.setItem(
      'he_arm_plan_variants',
      JSON.stringify([
        {
          id: 'bad-weeks',
          name: 'BadWeeks',
          dateIso: '2026-12-18T00:00:00.000Z',
          plan: { pattern: { name: 'BadWeeks' }, weeks: 'oops' },
        },
        {
          id: 'bad-sessions',
          name: 'BadSessions',
          dateIso: '2026-12-18T00:00:00.000Z',
          plan: { pattern: { name: 'BadSessions' }, weeks: [{ week: 1, sessions: null }] },
        },
      ]),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    openSec(/Варианты плана/);

    fireEvent.click(screen.getByLabelText('Загрузить BadWeeks'));
    expect(flashText()).toContain('Не удалось загрузить вариант');
    expect(flashText()).toContain('нет недель');
    expect(localStorage.getItem('he_arm_last_plan')).toBe(baseline);

    fireEvent.click(screen.getByLabelText('Загрузить BadSessions'));
    expect(flashText()).toContain('Не удалось загрузить вариант');
    expect(flashText()).toContain('повреждены');
    expect(localStorage.getItem('he_arm_last_plan')).toBe(baseline);
    expect(screen.getByRole('button', { name: '📤 Экспорт' })).toBeTruthy();
    expect(document.querySelector('[data-arm="week-pills"]')).toBeNull();
  }, 30000);
});

describe('ARM wave 14: импорт JSON-плана', () => {
  it('план без repsRange импортируется, рендерится без падения и синхронизирует workSets', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    const input = document.querySelector('input[aria-label="Импорт плана JSON"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const raw = {
      pattern: { id: 'raw_pat', name: 'RawPat' },
      weeks: [
        {
          week: 1,
          sessions: [{ sessionTag: 'A', character: 'тяж', exercises: [{ name: 'X', sets: 3 }] }],
        },
      ],
    };
    fireEvent.change(input, {
      target: {
        files: [new File([JSON.stringify(raw)], 'raw-plan.json', { type: 'application/json' })],
      },
    });
    await screen.findByText(/Импортировано: RawPat · 1 нед/);
    const plan = storedPlan();
    expect(plan.pattern.name).toBe('RawPat');
    expect(plan.validation).toBeTruthy();
    expect(plan.planSnapshotId).toBeTruthy();
    const ex = plan.weeks[0].sessions[0].exercises[0];
    expect(ex.repsRange).toBeUndefined();
    expect(ex.sets).toBe(ex.workSets.length);
    expect(ex.workSets).toHaveLength(3);
    expect(document.body.textContent || '').toContain('RawPat');
    expect(document.body.textContent || '').toContain('3×—-—');
  }, 30000);

  it('структурно непригодный план отклоняется, хранилище не тронуто', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    const input = document.querySelector('input[aria-label="Импорт плана JSON"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [
          new File([JSON.stringify({ pattern: { name: 'Bad' }, weeks: [{ week: 1, sessions: null }] })], 'bad.json', {
            type: 'application/json',
          }),
        ],
      },
    });
    await screen.findByText(/Не удалось прочитать план: недели\/сессии повреждены/);
    expect(localStorage.getItem('he_arm_last_plan')).toBeNull();
    expect(document.querySelector('[data-arm="week-pills"]')).toBeNull();
  }, 30000);
});

describe('ARM wave 14: restoreUiFromSnapshot сбрасывает stale-форму', () => {
  it('вариант без inputSnapshot очищает выбранные слабые зоны и именной цикл', () => {
    localStorage.setItem('he_arm_last_plan', JSON.stringify(minimalPlan('Baseline')));
    localStorage.setItem(
      'he_arm_plan_variants',
      JSON.stringify([
        {
          id: 'v-raw',
          name: 'RawVariant',
          dateIso: '2026-12-18T00:00:00.000Z',
          plan: {
            pattern: { id: 'arm_5_specialized', name: 'RawVariant' },
            weeks: [{ week: 1, sessions: [{ exercises: [{ name: 'X', sets: 3 }] }] }],
          },
        },
      ]),
    );
    render(<ArmAutoConstructor />);

    // Выбираем слабую зону.
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/Слабые зоны/);
    fireEvent.click(screen.getByRole('button', { name: 'Сгибатели кисти (cup)' }));
    expect(screen.getByRole('button', { name: 'Сгибатели кисти (cup)' }).getAttribute('aria-pressed')).toBe('true');

    // Выбираем именной цикл.
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    openSec(/Именной цикл/);
    const picker = document.querySelector('[data-arm="cycle-picker"]') as HTMLElement | null;
    expect(picker, 'cycle-picker').toBeTruthy();
    const cycleItem = picker!.querySelector<HTMLElement>('button[aria-label^="Цикл "]');
    expect(cycleItem, 'элемент цикла').toBeTruthy();
    fireEvent.click(cycleItem!);
    expect(cycleItem!.getAttribute('aria-pressed')).toBe('true');

    // Загружаем вариант без inputSnapshot.
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    openSec(/Варианты плана/);
    fireEvent.click(screen.getByLabelText('Загрузить RawVariant'));
    expect(flashText()).toContain('Вариант загружен: RawVariant');
    expect(storedPlan().pattern.name).toBe('RawVariant');
    expect(storedPlan().validation).toBeTruthy();

    // Форма сброшена к дефолтам, а не осталась от прошлого плана.
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/Слабые зоны/);
    expect(screen.getByRole('button', { name: 'Сгибатели кисти (cup)' }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    openSec(/Именной цикл/);
    const pickerAfter = document.querySelector('[data-arm="cycle-picker"]') as HTMLElement | null;
    expect(pickerAfter, 'cycle-picker после загрузки').toBeTruthy();
    expect(pickerAfter!.querySelector('[aria-pressed="true"]')).toBeNull();
  }, 30000);

  it('stale weeksInput сбрасывается при загрузке варианта; недели берутся из плана без снимка', () => {
    localStorage.setItem('he_arm_last_plan', JSON.stringify(minimalPlan('Baseline')));
    const threeWeeks = [1, 2, 3].map((n) => ({
      week: n,
      sessions: [{ exercises: [{ name: 'X', sets: 3 }] }],
    }));
    localStorage.setItem(
      'he_arm_plan_variants',
      JSON.stringify([
        {
          id: 'v3',
          name: 'ThreeWeeks',
          dateIso: '2026-12-18T00:00:00.000Z',
          plan: { pattern: { id: 'arm_4_upper_lower', name: 'ThreeWeeks' }, weeks: threeWeeks },
        },
      ]),
    );
    render(<ArmAutoConstructor />);
    const weeksField = () => screen.getByLabelText('Недель') as HTMLInputElement;
    fireEvent.change(weeksField(), { target: { value: '99' } });
    expect(weeksField().value).toBe('99');

    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    openSec(/Варианты плана/);
    fireEvent.click(screen.getByLabelText('Загрузить ThreeWeeks'));
    expect(flashText()).toContain('Вариант загружен: ThreeWeeks');

    fireEvent.click(screen.getByRole('button', { name: '1 Параметры' }));
    expect(weeksField().value).toBe('3');
  }, 30000);
});

describe('ARM wave 14: авто-пик из прошедшей даты', () => {
  it('прошедшая дата не даёт кнопку «Н1 (1 нед)» и не показывает «null нед»', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/PRO: старт WAF/);
    fireEvent.change(screen.getByLabelText(/Дата старта/), { target: { value: '2020-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    const head = screen
      .getAllByRole('button', { name: /Периодизация и старты/ })
      .find((b) => b.getAttribute('aria-expanded') != null);
    if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
    expect(document.querySelector('[data-arm="auto-peak"]')).toBeNull();
    expect(document.body.textContent).toContain('уже прошла или сегодня');
    expect(document.body.textContent || '').not.toContain('null нед');
    expect(document.body.textContent || '').not.toMatch(/Н1 \(1 нед\)/);
  }, 30000);
});
