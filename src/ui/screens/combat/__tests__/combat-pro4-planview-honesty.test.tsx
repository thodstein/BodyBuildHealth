/**
 * combat-pro4-planview-honesty.test.tsx — PRO-4: «Карта качества» считает
 * сеты тем же каноном, что финализатор (weekGroupSets), без подстрочных id;
 * экспорт при просмотре варианта выгружает показанный план, а не скрытый live.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { CbQualityMap } from '../CombatPlanView';
import { weekGroupSets } from '../../../../engines/combat/combat-groups';

/** Синтетический план: fat_bar_row — канон-хват, которого не видел старый inline-фильтр. */
const mkPlan = (): any => ({
  level: 'intermediate',
  weeksData: [
    {
      week: 1,
      sessions: [
        {
          exercises: [
            { id: 'neck_harness_ext', sets: 1 },
            { id: 'gi_grip_pullup', sets: 2 },
            { id: 'fat_bar_row', sets: 4 },
            { id: 'deadbug', sets: 3 },
            { id: 'pallof_rotation_press', sets: 5 },
            { id: 'suitcase_carry', sets: 2 },
          ],
        },
      ],
    },
  ],
});

const suitcaseSets = (plan: any) =>
  plan.weeksData[0].sessions.reduce(
    (a: number, s: any) =>
      a + s.exercises.filter((e: any) => e.id === 'suitcase_carry').reduce((x: number, e: any) => x + e.sets, 0),
    0,
  );

const SRC = () => readFileSync('src/ui/screens/combat/CombatPlanView.tsx', 'utf8');

describe('PRO-4 CbQualityMap: канон сетов', () => {
  it('хват и core совпадают с weekGroupSets (+ suitcase), а не с подстрочным фильтром', () => {
    const plan = mkPlan();
    const grip = weekGroupSets(plan.weeksData[0].sessions, 'grip');
    const core = weekGroupSets(plan.weeksData[0].sessions, 'core_anti') + suitcaseSets(plan);
    expect(grip).toBe(6); // 2 pullup + 4 fat_bar_row; старый inline видел только 2
    expect(core).toBe(5); // 3 deadbug + 2 suitcase; pallof — ротация, не core

    const html = renderToStaticMarkup(<CbQualityMap plan={plan} />);
    const gripSection = html.slice(html.indexOf('Хват'), html.indexOf('Core'));
    const coreSection = html.slice(html.indexOf('Core'));
    expect(gripSection).toContain(`>${grip}</span>`);
    expect(coreSection).toContain(`>${core}</span>`);
  });

  it('source-guard: инлайновых подстрочных фильтров больше нет', () => {
    const src = SRC();
    expect(src).not.toContain("e.id.includes('grip')");
    expect(src).not.toContain("e.id.includes('neck')");
    expect(src).toContain("weekGroupSets(wk.sessions, 'grip')");
  });
});

describe('PRO-4 PlanView: показанный план = выгружаемый', () => {
  it('экспорт и блокировка идут по `shown`, а не по live `plan`', () => {
    const src = SRC();
    expect(src).toContain('isCombatPlanBlocked(shown)');
    expect(src).toContain('buildCombatReport(shown)');
    expect(src).toContain('buildCombatPrintHtml(shown)');
    expect(src).toContain('downloadCombatCsv(shown)');
    expect(src).toContain('downloadCombatXlsx(shown)');
    expect(src).toContain('buildCombatPlanIcs(shown');
    expect(src).not.toContain('buildCombatReport(plan)');
    expect(src).not.toContain('downloadCombatCsv(plan)');
  });

  it('«Тапер-факт» выводится на экран, а не только в печать', () => {
    expect(SRC()).toContain("startsWith('Тапер-факт:')");
  });
});
