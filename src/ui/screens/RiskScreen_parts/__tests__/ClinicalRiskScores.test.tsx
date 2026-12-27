/**
 * ClinicalRiskScores.test.tsx — UI доказательного клинического слоя:
 * 5 карточек с data-clinical-score / data-clinical-status, дисклеймер,
 * evidence-строки; пустые анализы → «нет данных» (cvd всё равно показывает
 * популяционный контекст), нормальные → «в норме», unmount чистый.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';

interface LinkedBox {
  labs: any[];
  course: any[];
  profile: any;
}

const linked: { current: LinkedBox } = {
  current: {
    labs: [],
    course: [],
    profile: { settings: { personal: { age: 50, sex: 'male' } } },
  },
};

vi.mock('../../../../core/data-link', () => ({
  useDataLink: () => ({
    labs: linked.current.labs,
    course: linked.current.course,
    profile: linked.current.profile,
  }),
}));

import { ClinicalRiskScores, clinicalStatusLabel } from '../ClinicalRiskScores';

const card = (container: HTMLElement, id: string): HTMLElement => {
  const el = container.querySelector(`[data-clinical-score="${id}"]`) as HTMLElement | null;
  if (!el) throw new Error(`card ${id} missing`);
  return el;
};

const cards = (container: HTMLElement): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>('[data-clinical-score]'));

const profile = (age: number, sex: 'male' | 'female') => ({
  settings: { personal: { age, sex } },
});

beforeEach(() => {
  linked.current = {
    labs: [],
    course: [],
    profile: profile(50, 'male'),
  };
});

afterEach(() => {
  cleanup();
});

describe('ClinicalRiskScores: шапка и дисклеймер', () => {
  it('заголовок, подзаголовок, роль note и дисклеймер движка', () => {
    const { container } = render(<ClinicalRiskScores />);
    expect(container.querySelector('.clinical-risk-scores')).not.toBeNull();
    expect(container.textContent).toContain('🩺 Клиническая оценка (доказательные шкалы)');
    expect(container.textContent).toContain('Не диагноз и не назначение; интерпретация — с врачом.');

    const note = container.querySelector('[data-clinical-disclaimer]');
    expect(note).not.toBeNull();
    expect(note!.getAttribute('role')).toBe('note');
    expect(note!.textContent).toContain('не диагноз, не назначение и не замена врачу');
    expect(note!.textContent).toContain('У пользователей ААС валидированных прогнозных шкал нет');

    // Только отображение: никаких интерактивных контролов.
    expect(container.querySelector('button, select, input, textarea, a')).toBeNull();
  });

  it('clinicalStatusLabel: все 4 статуса', () => {
    expect(clinicalStatusLabel('ok')).toBe('в норме');
    expect(clinicalStatusLabel('attention')).toBe('внимание');
    expect(clinicalStatusLabel('high')).toBe('отклонение');
    expect(clinicalStatusLabel('unknown')).toBe('нет данных');
  });
});

describe('ClinicalRiskScores: пустые анализы → «нет данных»', () => {
  it('5 карточек unknown, каждая называет «нет данных»; cvd показывает контекст', () => {
    const { container } = render(<ClinicalRiskScores />);
    const list = cards(container);
    expect(list.map((el) => el.getAttribute('data-clinical-score'))).toEqual([
      'cvd',
      'hepatic',
      'renal',
      'hematocrit',
      'hpg',
    ]);
    for (const el of list) {
      expect(el.getAttribute('data-clinical-status')).toBe('unknown');
      expect(el.textContent).toContain('нет данных'); // бейдж и summary
      expect(el.textContent).not.toContain('NaN');
      expect(el.textContent).not.toContain('Infinity');
    }

    const cvd = card(container, 'cvd');
    expect(cvd.textContent).toContain('39945117');
    expect(cvd.textContent).toContain('3.00');
    expect(cvd.textContent).toContain('8.90');
    expect(cvd.textContent).toContain('не индивидуальный прогноз');
    expect(cvd.textContent).toContain('SCORE2/PREVENT не рассчитаны');
    // у cvd нет значения-процента, только честное «нет данных»
    expect(cvd.textContent).toContain('SCORE2/PREVENT: нет данных');

    // references footer
    const sources = container.querySelector('[data-clinical-sources]');
    expect(sources).not.toBeNull();
    expect(sources!.textContent).toContain('34971806');
    expect(sources!.textContent).toContain('38490803');
  });
});

describe('ClinicalRiskScores: отклонения и evidence в карточках', () => {
  it('LDL 3.5, FIB-4 1.41 + oxan, G3b·A3, HCT 55%, TT 8 + LH 20 → attention/high', () => {
    linked.current = {
      labs: [
        { code: 'LDL', value: 3.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'AST', value: 40, unit: 'U/L', date: '2026-09-01' },
        { code: 'ALT', value: 50, unit: 'U/L', date: '2026-09-01' },
        { code: 'PLT', value: 200, unit: '10^9/L', date: '2026-09-01' },
        { code: 'EGFR', value: 40, unit: 'mL/min', date: '2026-09-01' },
        { code: 'UACR', value: 500, unit: 'мг/г', date: '2026-09-01' },
        { code: 'HCT', value: 55, unit: '%', date: '2026-09-01' },
        { code: 'TT', value: 8, unit: 'nmol/L', date: '2026-09-01' },
        { code: 'LH', value: 20, unit: 'mIU/mL', date: '2026-09-01' },
        { code: 'FSH', value: 4, unit: 'mIU/mL', date: '2026-09-01' },
      ],
      course: [{ substanceId: 'oxan' }],
      profile: profile(50, 'male'),
    };

    const { container } = render(<ClinicalRiskScores />);
    const cvd = card(container, 'cvd');
    const hepatic = card(container, 'hepatic');
    const renal = card(container, 'renal');
    const hematocrit = card(container, 'hematocrit');
    const hpg = card(container, 'hpg');

    expect(cvd.getAttribute('data-clinical-status')).toBe('attention');
    expect(hepatic.getAttribute('data-clinical-status')).toBe('attention');
    expect(renal.getAttribute('data-clinical-status')).toBe('high');
    expect(hematocrit.getAttribute('data-clinical-status')).toBe('high');
    expect(hpg.getAttribute('data-clinical-status')).toBe('high');

    // Бейджи статусов
    expect(cvd.textContent).toContain('внимание');
    expect(renal.textContent).toContain('отклонение');
    expect(hematocrit.textContent).toContain('отклонение');
    expect(hpg.textContent).toContain('отклонение');

    // Значения, summary, evidence
    expect(cvd.textContent).toContain('ЛПНП 3.5 ммоль/л');
    expect(cvd.textContent).toContain('39945117');
    expect(cvd.textContent).toContain('SCORE2/PREVENT не рассчитаны');

    expect(hepatic.textContent).toContain('FIB-4 1.41');
    expect(hepatic.textContent).toContain('В курсе оральный ААС (17α-алкилированный)');
    expect(hepatic.textContent).toContain('34971806');
    expect(hepatic.textContent).toContain('29521706');

    expect(renal.textContent).toContain('G3b · A3 · риск очень высокий');
    expect(renal.textContent).toContain('38490803');
    expect(renal.textContent).toContain('не валидировано у пользователей ААС');

    expect(hematocrit.textContent).toContain('55%');
    expect(hematocrit.textContent).toContain('порог коррекции/флеботомии (54%)');
    expect(hematocrit.textContent).toContain('35050717');
    expect(hematocrit.textContent).toContain('38077826');

    expect(hpg.textContent).toContain('TT 8 нмоль/л');
    expect(hpg.textContent).toContain('ЛГ 20 mIU/mL');
    expect(hpg.textContent).toContain('паттерн первичного гипогонадизма');
    expect(hpg.textContent).toContain('33887077');
    expect(hpg.textContent).toContain('26908067');

    for (const el of [cvd, hepatic, renal, hematocrit, hpg]) {
      expect(el.textContent).not.toContain('NaN');
      expect(el.textContent).not.toContain('Infinity');
    }
  });
});

describe('ClinicalRiskScores: нормальные анализы → «в норме»', () => {
  it('все 5 карточек ok, значения и бейджи «в норме»', () => {
    linked.current = {
      labs: [
        { code: 'LDL', value: 2.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'TG', value: 1.0, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'GLU', value: 5.0, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HbA1c', value: 5.2, unit: '%', date: '2026-09-01' },
        { code: 'AST', value: 20, unit: 'U/L', date: '2026-09-01' },
        { code: 'ALT', value: 20, unit: 'U/L', date: '2026-09-01' },
        { code: 'PLT', value: 300, unit: '10^9/L', date: '2026-09-01' },
        { code: 'EGFR', value: 95, unit: 'mL/min', date: '2026-09-01' },
        { code: 'UACR', value: 10, unit: 'мг/г', date: '2026-09-01' },
        { code: 'HCT', value: 45, unit: '%', date: '2026-09-01' },
        { code: 'TT', value: 20, unit: 'nmol/L', date: '2026-09-01' },
      ],
      course: [],
      profile: profile(30, 'male'),
    };

    const { container } = render(<ClinicalRiskScores />);
    const list = cards(container);
    expect(list).toHaveLength(5);
    for (const el of list) {
      expect(el.getAttribute('data-clinical-status')).toBe('ok');
      expect(el.textContent).toContain('в норме');
    }
    expect(card(container, 'hepatic').textContent).toContain('FIB-4 0.45');
    expect(card(container, 'renal').textContent).toContain('G1 · A1 · риск низкий');
    expect(card(container, 'hematocrit').textContent).toContain('45%');
    expect(card(container, 'hpg').textContent).toContain('тестостерон в пределах нормы (по канону)');
  });
});

describe('ClinicalRiskScores: unmount', () => {
  it('размонтирование убирает DOM и не бросает', () => {
    const { container, unmount } = render(<ClinicalRiskScores />);
    expect(document.querySelector('.clinical-risk-scores')).not.toBeNull();
    expect(() => unmount()).not.toThrow();
    expect(document.querySelector('.clinical-risk-scores')).toBeNull();
    expect(container.innerHTML).toBe('');
  });
});
