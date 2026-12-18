/**
 * ta-pro-ui-2026-11.test.tsx — UI-часть аудита ТА: справочник IWF, карточки
 * аудита и переключатели готовности/женского скрининга в конструкторе.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { TaReferencePanel } from '../TaReferencePanel';
import { TaAuditCards } from '../TaAuditCards';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

beforeEach(() => {
  localStorage.clear();
});

function auditPlan(): StrengthSportPlan {
  return {
    id: 'audit-plan',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    workMax: { snatch: 100, cleanJerk: 125, backSquat: 170 },
    rationale: [],
    ratioWarnings: [
      {
        id: 'snatch_cj',
        label: 'Рывок / толчок',
        value: 0.7,
        band: [0.75, 0.9],
        text: 'Рывок / толчок: 70.0% — ниже коридора 75–90%. Мягкая проверка, ПМ не автокорректируется.',
        source: 'Everett 2013',
      },
    ],
    volumeAudit: {
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          snatchReps: 18,
          cleanReps: 8,
          jerkReps: 8,
          squatSets: 9,
          pullSets: 6,
          totalSets: 38,
          avgPct: 81.2,
          pct70_80: 18,
          pct80_90: 20,
          pct90plus: 8,
          exposures90: 4,
        },
      ],
      highWeeks: [],
      lowWeeks: [],
      note: 'относительные high/low',
    },
    forecast: {
      projectedMax: { snatch: 104, cleanJerk: 130 },
      totalRange: [228, 240],
      noisePct: 2.5,
      note: 'прогноз — эвристика, не гарантия',
      source: 'McGuigan 2004',
    },
    readiness: {
      assessed: true,
      unlocked: false,
      stage: 'power_only',
      missing: ['Силовой толчок (power jerk)'],
      note: 'Пока power-варианты; это скрининг, не допуск к соревнованиям.',
    },
    masters: { ageGroup: '40-44', frequencyCap: 4, note: 'больше восстановления', source: 'IMWA' },
    female: {
      flags: ['pelvic_floor'],
      prompts: ['Тазовое дно: скрининг'],
      note: 'не диагноз',
      source: 'PMID 39650568',
    },
    mockMeet: {
      strategy: 'balanced',
      snatch: [92, 97, 102],
      cleanJerk: [115, 121, 127],
      total: 229,
      warnings: ['IWF 20-кг правило: проверьте opener'],
      note: 'Mock-старт: 3+3',
      snatchWarmup: [
        { pct: 0.5, weight: 46, reps: 3 },
        { pct: 0.9, weight: 83, reps: 1 },
      ],
      cleanJerkWarmup: [
        { pct: 0.5, weight: 58, reps: 3 },
        { pct: 0.9, weight: 104, reps: 1 },
      ],
    },
    autoregulation: {
      level: 'caution',
      flags: ['ACWR caution (1.4)', 'VBT потеря 25%'],
      advice: ['ACWR caution: объём ×0.85, RIR+1 — правило билдера.'],
      note: 'Слой только советует.',
      source: 'Pareja-Blanco 2017',
    },
  } as any;
}

/** Волна 13: свёрнутые секции TaAuditCards ленивые (lazyBody) — раскрываем перед проверкой тела. */
function openAllSections(container: HTMLElement) {
  for (let pass = 0; pass < 4; pass++) {
    const collapsed = Array.from(container.querySelectorAll<HTMLButtonElement>('button.ss-sec-head')).filter(
      (h) => h.getAttribute('aria-expanded') === 'false',
    );
    if (!collapsed.length) break;
    for (const h of collapsed) fireEvent.click(h);
  }
}

describe('Та-аудит UI', () => {
  it('TaReferencePanel показывает категории, Sinclair и 20-кг правило', () => {
    render(<TaReferencePanel />);
    const text = document.body.textContent || '';
    expect(text).toContain('2026');
    expect(text).toContain('Sinclair');
    expect(text).toContain('20-кг');
    expect(text).toContain('GAMX');
  });

  it('TaAuditCards рендерит соотношения, объём, прогноз, готовность, masters, female, mock', () => {
    const { container } = render(<TaAuditCards plan={auditPlan()} />);
    expect(container.querySelector('[data-ss="ta-audit"]')).not.toBeNull();
    // В свёрнутом виде видны summary секций (в т.ч. «power/hang-блок»).
    expect(container.textContent || '').toContain('power/hang-блок');
    openAllSections(container);
    const text = document.body.textContent || '';
    expect(text).toContain('Соотношения лифтов');
    expect(text).toContain('70.0%');
    expect(text).toContain('Объём и интенсивность');
    expect(text).toContain('рывок 18');
    expect(text).toContain('Прогноз пика');
    expect(text).toContain('228–240');
    expect(text).toContain('Авторегуляция');
    expect(text).toContain('ACWR caution');
    expect(text).toContain('Пока power-варианты');
    expect(text).toContain('Masters 40-44');
    expect(text).toContain('Тазовое дно');
    expect(text).toContain('Mock-старт');
    expect(text).toContain('GAMX в отчёте и карточке вариантов считается от ПМ');
    expect(text).toContain('Разминка: рывок');
  });

  it('TaAuditCards без плана — пусто', () => {
    const { container } = render(<TaAuditCards plan={null} />);
    expect(container.querySelector('[data-ss="ta-audit"]')).toBeNull();
  });

  it('женский скрининг виден и без флагов (подсказки, не только жалобы)', () => {
    const p = {
      ...auditPlan(),
      female: {
        flags: [],
        prompts: ['Восстановление: после 5×5 женщины восстанавливаются медленнее.'],
        note: 'не диагноз',
        source: 'PMID 30405436',
      },
    };
    const { container } = render(<TaAuditCards plan={p} />);
    expect(container.textContent || '').toContain('Женский скрининг');
    expect(container.textContent || '').toContain('без флагов');
    openAllSections(container);
    const text = document.body.textContent || '';
    expect(text).toContain('Женский скрининг');
    expect(text).toContain('Восстановление');
  });

  it('конструктор: новичок видит чек-лист готовности, женщина — скрининг', () => {
    render(<StrengthSportConstructor />);
    // params → уровень «Новичок»
    fireEvent.click(screen.getByLabelText('Уровень'));
    fireEvent.click(screen.getByText('Новичок'));
    fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
    expect(document.body.textContent).toContain('Готовность новичка (IWF L1)');
    expect(document.body.textContent).toContain('Силовое взятие (power clean)');
    expect(document.body.textContent).toContain('Entry total');
    expect(document.body.textContent).toContain('Заявки от прогноза пика');
    // пол → женский
    fireEvent.click(screen.getByLabelText('Пол'));
    fireEvent.click(screen.getByText('Женский'));
    expect(document.body.textContent).toContain('Женский скрининг');
    expect(document.body.textContent).toContain('Тазовое дно');
  });
});
