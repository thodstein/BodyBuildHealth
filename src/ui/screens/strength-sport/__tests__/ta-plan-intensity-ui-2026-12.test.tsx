/**
 * ta-plan-intensity-ui-2026-12.test.tsx — UI профиля интенсивности плана ТА/стронга (волна 10):
 * недели/зоны/итог/note, summary, пустое состояние, lazyBody и APK-контракт
 * (kit/div/span, тап-цели ≥44px, без select/checkbox/hostile-API).
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrengthPlanIntensityCard } from '../StrengthPlanIntensityCard';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthPlanIntensityCard.tsx'), 'utf8');

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function ex(workSets: Array<{ pct?: number }>) {
  return {
    id: 'snatch',
    name: 'Рывок',
    group: 'olympic',
    pattern: 'snatch',
    role: 'primary' as const,
    character: 'тяж' as const,
    sets: workSets.length,
    reps: '3',
    rir: 2,
    weight: 80,
    workSets: workSets.map((ws) => ({ reps: 3, rir: 2, weight: 80, ...ws })),
  };
}

function planFixture(): StrengthSportPlan {
  return {
    id: 'ui-plan-intensity',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        taper: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [ex([{ pct: 65 }, { pct: 75 }, { pct: 85 }, { pct: 95 }])],
          },
        ],
      },
      {
        week: 2,
        phase: 'deload',
        deload: true,
        taper: true,
        sessions: [
          {
            day: 1,
            week: 2,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [ex([{ pct: 60 }, {}])],
          },
        ],
      },
    ],
  };
}

function unknownOnlyPlan(): StrengthSportPlan {
  return {
    id: 'ui-plan-intensity-unknown',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [ex([{}, {}])],
          },
        ],
      },
    ],
  };
}

function uiLog(over: Record<string, any> = {}) {
  return {
    id: 'ui-log',
    planId: 'ui-plan-intensity',
    date: '2026-03-02',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1772400000000,
    ...over,
  };
}

afterEach(() => cleanup());

describe('StrengthPlanIntensityCard: структура и данные', () => {
  it('рендер defaultOpen: root, недели, зоны, итог, note, summary', () => {
    const { container } = render(<StrengthPlanIntensityCard plan={planFixture()} defaultOpen />);
    expect(container.querySelector('[data-ss="plan-intensity"]')).toBeTruthy();

    const total = container.querySelector('[data-ss="plan-intensity-total"]');
    expect(total).toBeTruthy();
    expect(textOf(total)).toContain('Ср. % 76 · max 95% · сетов 6 (с pct 5)');

    const weeks = container.querySelectorAll('[data-ss="plan-intensity-week"]');
    expect(weeks.length).toBe(2);
    expect(weeks[0].getAttribute('data-week')).toBe('1');
    expect(weeks[1].getAttribute('data-week')).toBe('2');
    expect(textOf(weeks[0])).toContain('Нед 1 · accumulation');
    expect(textOf(weeks[0])).toContain('4 сетов · ср. % 80 · max 95%');
    expect(textOf(weeks[1])).toContain('Нед 2 · deload · разгрузка · тапер');
    expect(textOf(weeks[1])).toContain('2 сетов · ср. % 60 · max 60%');

    // Зоны в итоге и по неделям (только ненулевые)
    const totalBands = Array.from(total!.querySelectorAll('[data-ss="plan-intensity-band"]'));
    expect(totalBands.map((el) => el.getAttribute('data-band')).sort()).toEqual(
      ['<70', '70-80', '80-90', '>=90', 'unknown'].sort(),
    );
    for (const band of totalBands) {
      const id = band.getAttribute('data-band')!;
      const n = Number(textOf(band).replace(/^.*:\s*/, ''));
      expect(n).toBeGreaterThan(0);
    }
    const totalLow = total!.querySelector('[data-ss="plan-intensity-band"][data-band="<70"]');
    expect(textOf(totalLow)).toBe('<70: 2');
    const total90 = total!.querySelector('[data-ss="plan-intensity-band"][data-band=">=90"]');
    expect(textOf(total90)).toBe('>=90: 1');
    const totalUnknown = total!.querySelector('[data-ss="plan-intensity-band"][data-band="unknown"]');
    expect(textOf(totalUnknown)).toBe('unknown: 1');

    expect(weeks[0].querySelector('[data-ss="plan-intensity-band"][data-band="<70"]')).toBeTruthy();
    expect(weeks[0].querySelector('[data-ss="plan-intensity-band"][data-band="unknown"]')).toBeNull();
    expect(weeks[1].querySelector('[data-ss="plan-intensity-band"][data-band="<70"]')).toBeTruthy();
    expect(weeks[1].querySelector('[data-ss="plan-intensity-band"][data-band="unknown"]')).toBeTruthy();

    const note = container.querySelector('[data-ss="plan-intensity-note"]');
    expect(note).toBeTruthy();
    expect(textOf(note)).toContain('Плановые % ПМ');
    expect(textOf(note)).toContain('Ориентир методики, не норматив.');
    expect(textOf(note)).toContain('unknown');

    expect(container.querySelector('[data-ss="plan-intensity-empty"]')).toBeNull();
  });

  it('sets>0, но все pct неизвестны → недели показываются честно (unknown)', () => {
    const { container } = render(<StrengthPlanIntensityCard plan={unknownOnlyPlan()} defaultOpen />);
    expect(container.querySelector('[data-ss="plan-intensity-empty"]')).toBeNull();
    expect(container.querySelectorAll('[data-ss="plan-intensity-week"]').length).toBe(1);
    const total = container.querySelector('[data-ss="plan-intensity-total"]');
    expect(textOf(total)).toContain('Ср. % — · max —% · сетов 2 (с pct 0)');
    expect(textOf(total!.querySelector('[data-band="unknown"]'))).toBe('unknown: 2');
    expect(textOf(container.querySelector('[data-ss="plan-intensity-week"]'))).toContain('ср. % — · max —%');
  });
});

describe('StrengthPlanIntensityCard: summary, lazyBody, пустое состояние', () => {
  it('defaultOpen=false + lazyBody: тела нет в DOM до клика, summary виден; после клика тело появляется', () => {
    const { container } = render(<StrengthPlanIntensityCard plan={planFixture()} />);
    const head = container.querySelector('.ss-sec-head') as HTMLButtonElement | null;
    expect(head).toBeTruthy();
    expect(head!.getAttribute('type')).toBe('button');
    expect(parseFloat(head!.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(head!.getAttribute('aria-expanded')).toBe('false');

    expect(textOf(container.querySelector('.ss-sec-sum'))).toBe('2 нед · ср. % 76 · max 95%');
    expect(container.querySelector('[data-ss="plan-intensity-week"]')).toBeNull();
    expect(container.querySelector('[data-ss="plan-intensity-total"]')).toBeNull();
    expect(container.querySelector('[data-ss="plan-intensity-note"]')).toBeNull();
    expect(container.querySelector('[data-ss="plan-intensity-empty"]')).toBeNull();

    fireEvent.click(head!);
    expect(head!.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelectorAll('[data-ss="plan-intensity-week"]').length).toBe(2);
    expect(container.querySelector('[data-ss="plan-intensity-total"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="plan-intensity-note"]')).toBeTruthy();
  });

  it('plan=null и план без workSets → пустое состояние role=status и summary «нет данных»', () => {
    const nullView = render(<StrengthPlanIntensityCard plan={null} defaultOpen />);
    const empty = nullView.container.querySelector('[data-ss="plan-intensity-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toContain('Нет данных о плановых % ПМ — соберите план.');
    expect(nullView.container.querySelectorAll('[data-ss="plan-intensity-week"]').length).toBe(0);
    nullView.unmount();

    const emptyPlan: StrengthSportPlan = {
      ...planFixture(),
      weeksData: [{ week: 1, phase: 'accumulation', sessions: [] }],
    };
    const closed = render(<StrengthPlanIntensityCard plan={emptyPlan} />);
    expect(textOf(closed.container.querySelector('.ss-sec-sum'))).toBe('нет данных');
    fireEvent.click(closed.container.querySelector('.ss-sec-head') as HTMLButtonElement);
    expect(closed.container.querySelector('[data-ss="plan-intensity-empty"]')).toBeTruthy();
    expect(closed.container.querySelectorAll('[data-ss="plan-intensity-week"]').length).toBe(0);
  });

  it('кнопки (если есть) — type=button и minHeight ≥44px; select/checkbox отсутствуют', () => {
    const { container } = render(<StrengthPlanIntensityCard plan={planFixture()} defaultOpen />);
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
    for (const btn of buttons) {
      expect(btn.getAttribute('type')).toBe('button');
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });
});

describe('StrengthPlanIntensityCard: факт по журналу', () => {
  it('с logs: факт-итог, факт-зоны, недели 1/2, факт-нот; план-часть не сломана', () => {
    const logs = [
      uiLog({ id: 'w1-s0', setIndex: 0, made: true }),
      uiLog({ id: 'w1-s1', setIndex: 1, made: false }),
      uiLog({ id: 'w1-s2', setIndex: 2, made: true }),
      uiLog({ id: 'w1-s3', setIndex: 3, made: true }),
    ];
    const { container } = render(<StrengthPlanIntensityCard plan={planFixture()} logs={logs} defaultOpen />);
    const factTotal = container.querySelector('[data-ss="plan-intensity-fact-total"]');
    expect(factTotal).toBeTruthy();
    expect(textOf(factTotal)).toContain('Факт по журналу: 3/4 сетов · make 75%');
    expect(textOf(factTotal)).not.toContain('нет записей');

    const factBands = Array.from(factTotal!.querySelectorAll('[data-ss="plan-intensity-fact-band"]'));
    expect(factBands.map((el) => el.getAttribute('data-band'))).toEqual(['<70', '70-80', '80-90', '>=90']);
    expect(textOf(factTotal!.querySelector('[data-ss="plan-intensity-fact-band"][data-band="<70"]'))).toBe(
      '<70: 1/1 · 100%',
    );
    expect(textOf(factTotal!.querySelector('[data-ss="plan-intensity-fact-band"][data-band="70-80"]'))).toBe(
      '70-80: 0/1 · 0%',
    );
    expect(factTotal!.querySelector('[data-ss="plan-intensity-fact-band"][data-band="unknown"]')).toBeNull();

    const weeks = container.querySelectorAll('[data-ss="plan-intensity-week"]');
    expect(weeks.length).toBe(2);
    const week1Fact = weeks[0].querySelector('[data-ss="plan-intensity-week-fact"]');
    expect(textOf(week1Fact)).toBe('Факт: 3/4 · make 75% · <70: 1/1 · 70-80: 0/1 · 80-90: 1/1 · >=90: 1/1');
    const week2Fact = weeks[1].querySelector('[data-ss="plan-intensity-week-fact"]');
    expect(textOf(week2Fact)).toBe('Факт: нет записей в журнале');

    const factNote = container.querySelector('[data-ss="plan-intensity-fact-note"]');
    expect(textOf(factNote)).toContain('Факт — из локального журнала сессий');
    expect(textOf(factNote)).toContain('эвристика приложения, не норматив.');
    expect(container.querySelector('[data-ss="plan-intensity-note"]')).toBeTruthy();
    expect(textOf(container.querySelector('[data-ss="plan-intensity-total"]'))).toContain(
      'Ср. % 76 · max 95% · сетов 6 (с pct 5)',
    );
  });

  it('logs={[]} и без logs при пустом localStorage: «нет записей в журнале», факт-нота и факт-зон нет', () => {
    localStorage.clear();
    const empty = render(<StrengthPlanIntensityCard plan={planFixture()} logs={[]} defaultOpen />);
    const emptyFact = empty.container.querySelector('[data-ss="plan-intensity-fact-total"]');
    expect(textOf(emptyFact)).toBe('Факт по журналу: нет записей в журнале');
    expect(empty.container.querySelector('[data-ss="plan-intensity-fact-band"]')).toBeNull();
    expect(empty.container.querySelector('[data-ss="plan-intensity-fact-note"]')).toBeNull();
    for (const w of Array.from(empty.container.querySelectorAll('[data-ss="plan-intensity-week-fact"]'))) {
      expect(textOf(w)).toBe('Факт: нет записей в журнале');
    }
    empty.unmount();

    const noProp = render(<StrengthPlanIntensityCard plan={planFixture()} defaultOpen />);
    expect(textOf(noProp.container.querySelector('[data-ss="plan-intensity-fact-total"]'))).toBe(
      'Факт по журналу: нет записей в журнале',
    );
    expect(noProp.container.querySelector('[data-ss="plan-intensity-fact-note"]')).toBeNull();
    noProp.unmount();
  });

  it('logs не передан: читает localStorage журнала (loadSessionLog)', () => {
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([uiLog({ id: 'ls-1' })]));
    try {
      const { container } = render(<StrengthPlanIntensityCard plan={planFixture()} defaultOpen />);
      expect(textOf(container.querySelector('[data-ss="plan-intensity-fact-total"]'))).toContain(
        'Факт по журналу: 1/1 сетов · make 100%',
      );
      expect(container.querySelector('[data-ss="plan-intensity-fact-note"]')).toBeTruthy();
    } finally {
      localStorage.clear();
    }
  });
});

describe('StrengthPlanIntensityCard: APK-контракт исходника', () => {
  it('без select/checkbox/hostile-API и опасных подстрок', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toContain('navigator.clipboard');
    expect(SOURCE).not.toContain('clipboard.writeText');
    expect(SOURCE).not.toMatch(/URL\.createObjectURL/);
  });
});
