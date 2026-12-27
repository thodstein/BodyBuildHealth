/**
 * ClinicalRiskScores.test.tsx — UI доказательного клинического слоя:
 * 5 карточек с data-clinical-score / data-clinical-status, дисклеймер,
 * evidence-строки; пустые анализы → «нет данных» (cvd всё равно показывает
 * популяционный контекст), нормальные → «в норме», unmount чистый.
 * Входы SCORE2 (2 селекта: регион ESC и курение сейчас), САД из дневника АД
 * (мок `getAvgBp`), персистентность prefs в localStorage `he_score2_prefs_v1`.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';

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

const bpAvg: { current: { systolic: number; diastolic: number; hr: number } | null } = { current: null };
const bpThrow = { current: false };

vi.mock('../../../../core/data-link', () => ({
  useDataLink: () => ({
    labs: linked.current.labs,
    course: linked.current.course,
    profile: linked.current.profile,
  }),
}));

vi.mock('../../../../core/bp-hr-data', () => ({
  getAvgBp: () => {
    if (bpThrow.current) throw new Error('bp diary unavailable');
    return bpAvg.current;
  },
}));

import { ClinicalRiskScores, clinicalStatusLabel } from '../ClinicalRiskScores';

const SCORE2_PREFS_KEY = 'he_score2_prefs_v1';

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
  bpAvg.current = null;
  bpThrow.current = false;
  localStorage.removeItem(SCORE2_PREFS_KEY);
});

afterEach(() => {
  cleanup();
  localStorage.removeItem(SCORE2_PREFS_KEY);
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

    // Результаты — только отображение: интерактивны ровно 4 селекта входов SCORE2/SCORE2-OP/PREVENT.
    const selects = container.querySelectorAll('select');
    expect(selects).toHaveLength(4);
    expect(container.querySelector('select[aria-label="Регион риска SCORE2"]')).not.toBeNull();
    expect(container.querySelector('select[aria-label="Курение сейчас"]')).not.toBeNull();
    expect(container.querySelector('select[aria-label="Терапия АГ"]')).not.toBeNull();
    expect(container.querySelector('select[aria-label="Статины"]')).not.toBeNull();
    expect(container.querySelector('button, input, textarea, a')).toBeNull();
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

describe('ClinicalRiskScores: входы SCORE2 (регион ESC, курение, САД)', () => {
  const regionSelect = (container: HTMLElement): HTMLSelectElement =>
    container.querySelector('select[aria-label="Регион риска SCORE2"]') as HTMLSelectElement;
  const smokerSelect = (container: HTMLElement): HTMLSelectElement =>
    container.querySelector('select[aria-label="Курение сейчас"]') as HTMLSelectElement;

  it('пустые prefs + lifestyle.smoke:false → SCORE2 не рассчитан, селекты «не указан»/«не указано»', () => {
    linked.current = {
      labs: [],
      course: [],
      profile: { settings: { personal: { age: 50, sex: 'male' }, lifestyle: { smoke: false } } },
    };
    const { container } = render(<ClinicalRiskScores />);
    const inputs = container.querySelector('[data-score2-inputs]') as HTMLElement | null;
    expect(inputs).not.toBeNull();
    // Ряд входов — сразу после дисклеймера и до карточек.
    expect(container.querySelector('[data-clinical-disclaimer]')!.nextElementSibling).toBe(inputs);
    expect(inputs!.compareDocumentPosition(cards(container)[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(regionSelect(container).value).toBe('');
    expect(smokerSelect(container).value).toBe('');
    expect(Array.from(regionSelect(container).options).map((o) => [o.value, o.textContent])).toEqual([
      ['', 'не указан'],
      ['low', 'низкий'],
      ['moderate', 'умеренный'],
      ['high', 'высокий'],
      ['very_high', 'очень высокий'],
    ]);
    expect(Array.from(smokerSelect(container).options).map((o) => [o.value, o.textContent])).toEqual([
      ['', 'не указано'],
      ['no', 'нет'],
      ['yes', 'да'],
    ]);

    expect(inputs!.textContent).toContain(
      'САД — среднее АД за 7 дней (дневник АД); ОХС и ЛПВП — из анализов; ИМТ — из профиля (рост/вес), eGFR — из анализов или CKD-EPI 2021.',
    );
    expect(inputs!.textContent).toContain(
      'SCORE2: 40–69 лет без ССЗ и диабета, не валидирована у пользователей ААС; SCORE2-OP — с 70 лет; PREVENT — 30–79 лет.',
    );
    expect(inputs!.textContent).toContain('SCORE2-OP — с 70 лет; PREVENT — 30–79 лет.');
    expect(inputs!.textContent).toContain('САД: нет данных');
    expect(inputs!.textContent).toContain('ИМТ: нет данных (укажите рост и вес в профиле)');

    const cvd = card(container, 'cvd');
    expect(cvd.textContent).toContain('SCORE2/PREVENT: нет данных');
    expect(cvd.textContent).not.toContain('SCORE2 5.9%');
  });

  it('lifestyle.smoke:true в профиле → селект курения «да»; регион не задан → SCORE2 не рассчитан', () => {
    linked.current = {
      labs: [],
      course: [],
      profile: { settings: { personal: { age: 50, sex: 'male' }, lifestyle: { smoke: true } } },
    };
    const { container } = render(<ClinicalRiskScores />);
    expect(smokerSelect(container).value).toBe('yes');
    expect(regionSelect(container).value).toBe('');
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
  });

  it('50 ♂, ОХС 5.5 и ЛПВП 1.3 ммоль/л, САД 140: low + «да» → SCORE2 5.9% / высокий риск; very_high → ~14% / очень высокий риск', () => {
    linked.current = {
      labs: [
        { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
      ],
      course: [],
      profile: profile(50, 'male'),
    };
    bpAvg.current = { systolic: 140, diastolic: 90, hr: 70 };
    const { container } = render(<ClinicalRiskScores />);
    const inputs = container.querySelector('[data-score2-inputs]') as HTMLElement;
    expect(inputs.textContent).toContain('САД: 140 мм рт. ст.');
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');

    const region = regionSelect(container);
    const smoker = smokerSelect(container);
    fireEvent.change(region, { target: { value: 'low' } });
    fireEvent.change(smoker, { target: { value: 'yes' } });

    const cvdLow = card(container, 'cvd').textContent || '';
    expect(cvdLow).toContain('SCORE2 5.9%');
    expect(cvdLow).toContain('высокий риск');
    expect(JSON.parse(localStorage.getItem(SCORE2_PREFS_KEY) || 'null')).toEqual({ region: 'low', smoker: true });

    fireEvent.change(region, { target: { value: 'very_high' } });
    const cvdHigh = card(container, 'cvd').textContent || '';
    expect(cvdHigh).toMatch(/SCORE2 1[34]\.\d%/);
    expect(cvdHigh).toContain('очень высокий риск');
    expect(JSON.parse(localStorage.getItem(SCORE2_PREFS_KEY) || 'null')).toEqual({
      region: 'very_high',
      smoker: true,
    });
  });

  it('выбор курения «нет» сохраняет smoker:false; регион и выбор читаются из localStorage после перемонтирования', () => {
    linked.current = {
      labs: [],
      course: [],
      profile: { settings: { personal: { age: 50, sex: 'male' }, lifestyle: { smoke: true } } },
    };
    const first = render(<ClinicalRiskScores />);
    expect(smokerSelect(first.container).value).toBe('yes');
    fireEvent.change(smokerSelect(first.container), { target: { value: 'no' } });
    fireEvent.change(regionSelect(first.container), { target: { value: 'moderate' } });
    expect(JSON.parse(localStorage.getItem(SCORE2_PREFS_KEY) || 'null')).toEqual({
      region: 'moderate',
      smoker: false,
    });
    first.unmount();

    const second = render(<ClinicalRiskScores />);
    expect(smokerSelect(second.container).value).toBe('no');
    expect(regionSelect(second.container).value).toBe('moderate');
  });

  it('сброс курения в «не указано» сохраняет null и не подставляет профиль обратно', () => {
    linked.current = {
      labs: [
        { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
      ],
      course: [],
      profile: { settings: { personal: { age: 50, sex: 'male' }, lifestyle: { smoke: true } } },
    };
    bpAvg.current = { systolic: 140, diastolic: 90, hr: 70 };
    const { container } = render(<ClinicalRiskScores />);
    expect(smokerSelect(container).value).toBe('yes');
    fireEvent.change(regionSelect(container), { target: { value: 'low' } });
    expect(card(container, 'cvd').textContent).toContain('SCORE2 5.9%');

    fireEvent.change(smokerSelect(container), { target: { value: '' } });
    expect(smokerSelect(container).value).toBe('');
    expect(JSON.parse(localStorage.getItem(SCORE2_PREFS_KEY) || 'null')).toEqual({ region: 'low', smoker: null });
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
    expect(card(container, 'cvd').textContent).not.toContain('SCORE2 5.9%');
  });

  it('битый JSON в localStorage he_score2_prefs_v1 игнорируется (селекты пустые)', () => {
    localStorage.setItem(SCORE2_PREFS_KEY, '{not json');
    const { container } = render(<ClinicalRiskScores />);
    expect(regionSelect(container).value).toBe('');
    expect(smokerSelect(container).value).toBe('');
  });

  it('getAvgBp бросает → «САД: нет данных», SCORE2 не рассчитан без падения', () => {
    bpThrow.current = true;
    linked.current = {
      labs: [
        { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
      ],
      course: [],
      profile: profile(50, 'male'),
    };
    const { container } = render(<ClinicalRiskScores />);
    expect(container.querySelector('[data-score2-sbp]')!.textContent).toBe('САД: нет данных');
    fireEvent.change(regionSelect(container), { target: { value: 'low' } });
    fireEvent.change(smokerSelect(container), { target: { value: 'yes' } });
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
    expect(card(container, 'cvd').textContent).not.toContain('SCORE2 5.9%');
  });

  it('САД вне диапазона 60–260 (мок 300) → SCORE2 не рассчитан, причина в карточке', () => {
    linked.current = {
      labs: [
        { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
      ],
      course: [],
      profile: profile(50, 'male'),
    };
    bpAvg.current = { systolic: 300, diastolic: 90, hr: 70 };
    const { container } = render(<ClinicalRiskScores />);
    fireEvent.change(regionSelect(container), { target: { value: 'low' } });
    fireEvent.change(smokerSelect(container), { target: { value: 'yes' } });
    const cvd = card(container, 'cvd');
    expect(cvd.textContent).toContain('SCORE2/PREVENT: нет данных');
    expect(cvd.textContent).not.toContain('SCORE2 5.9%');
    expect(cvd.textContent).toContain('вне допустимого диапазона 60–260');
  });

  it('сохранённый smoker:null переживает перемонтирование (профиль smoke:true не подставляется)', () => {
    localStorage.setItem(SCORE2_PREFS_KEY, JSON.stringify({ region: 'low', smoker: null }));
    linked.current = {
      labs: [
        { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
      ],
      course: [],
      profile: { settings: { personal: { age: 50, sex: 'male' }, lifestyle: { smoke: true } } },
    };
    bpAvg.current = { systolic: 140, diastolic: 90, hr: 70 };
    const { container } = render(<ClinicalRiskScores />);
    expect(smokerSelect(container).value).toBe('');
    expect(regionSelect(container).value).toBe('low');
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
  });

  it('диабет или установленные ССЗ в профиле → SCORE2 не рассчитывается (причина в карточке)', () => {
    const labs = [
      { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-09-01' },
      { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
    ];
    bpAvg.current = { systolic: 140, diastolic: 90, hr: 70 };
    localStorage.setItem(SCORE2_PREFS_KEY, JSON.stringify({ region: 'low', smoker: true }));

    linked.current = {
      labs,
      course: [],
      profile: {
        settings: {
          personal: { age: 55, sex: 'male' },
          lifestyle: { smoke: false },
          health: { contraindications: { diabetes: true, cvd: false }, previousCVD: false },
        },
      },
    };
    const diabetes = render(<ClinicalRiskScores />);
    expect(card(diabetes.container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
    expect(card(diabetes.container, 'cvd').textContent).toContain('SCORE2-Diabetes не рассчитана');
    expect(card(diabetes.container, 'cvd').textContent).toContain('возраст диагностики диабета');
    // При диабете появляется поле возраста диагностики (одно числовое поле).
    expect(diabetes.container.querySelector('input[aria-label="Возраст диагностики диабета"]')).not.toBeNull();
    diabetes.unmount();

    linked.current = {
      labs,
      course: [],
      profile: {
        settings: {
          personal: { age: 55, sex: 'male' },
          lifestyle: { smoke: false },
          health: { contraindications: { diabetes: false, cvd: false }, previousCVD: true },
        },
      },
    };
    const cvdHist = render(<ClinicalRiskScores />);
    expect(card(cvdHist.container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
    expect(card(cvdHist.container, 'cvd').textContent).toContain('при установленных ССЗ');
  });

  it('источник: селекты SCORE2 minHeight 44, aria-label совпадает с видимой подписью', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/RiskScreen_parts/ClinicalRiskScores.tsx'), 'utf8');
    expect(src).toMatch(/SCORE2_SELECT_STYLE[\s\S]*?minHeight:\s*44/);
    expect(src).toContain('aria-label="Регион риска SCORE2"');
    expect(src).toContain('aria-label="Курение сейчас"');
    expect(src).toContain('aria-label="Терапия АГ"');
    expect(src).toContain('aria-label="Статины"');
    expect(src).not.toContain('Курение для SCORE2');
    expect(src).toContain('SCORE2: 40–69 лет без ССЗ и диабета');
  });

  it('PREVENT: ИМТ из профиля (рост/вес), EGFR, терапия АГ и статины → PREVENT в карточке cvd; выборы в he_score2_prefs_v1', () => {
    linked.current = {
      labs: [
        { code: 'CHOL', value: 5.0, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.2, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'EGFR', value: 90, unit: 'mL/min', date: '2026-09-01' },
      ],
      course: [],
      profile: { settings: { personal: { age: 55, sex: 'male', height: 175, weight: 76.6 } } },
    };
    bpAvg.current = { systolic: 130, diastolic: 80, hr: 70 };
    const { container } = render(<ClinicalRiskScores />);
    const inputs = container.querySelector('[data-score2-inputs]') as HTMLElement;
    expect(inputs.querySelector('[data-prevent-bmi]')!.textContent).toBe('ИМТ: 25 кг/м²');
    // Регион/курение/терапия АГ/статины не указаны → PREVENT не рассчитан (нет догадок).
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');

    const selectByLabel = (label: string): HTMLSelectElement =>
      container.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
    fireEvent.change(selectByLabel('Курение сейчас'), { target: { value: 'no' } });
    fireEvent.change(selectByLabel('Терапия АГ'), { target: { value: 'no' } });
    fireEvent.change(selectByLabel('Статины'), { target: { value: 'no' } });

    const cvd = card(container, 'cvd');
    expect(cvd.textContent).toContain('PREVENT 10 лет 4.8% · 30 лет 25.2%');
    expect(cvd.textContent).toContain('PREVENT (базовая)');
    expect(cvd.textContent).toContain('ИМТ 25 кг/м²');
    expect(JSON.parse(localStorage.getItem(SCORE2_PREFS_KEY) || 'null')).toEqual({
      smoker: false,
      bpTx: false,
      statin: false,
    });

    // Явный сброс терапии АГ в «не указано» → null и PREVENT снова не рассчитан.
    fireEvent.change(selectByLabel('Терапия АГ'), { target: { value: '' } });
    expect(JSON.parse(localStorage.getItem(SCORE2_PREFS_KEY) || 'null')).toEqual({
      smoker: false,
      bpTx: null,
      statin: false,
    });
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
  });

  it('SCORE2-Diabetes: диабет 2 типа в профиле + поле возраста диагностики → «SCORE2-Diabetes 11.0% · высокий риск»; значение в he_score2_prefs_v1', () => {
    const hba1cPct = 0.09148 * 50 + 2.152;
    linked.current = {
      labs: [
        { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HbA1c', value: hba1cPct, unit: '%', date: '2026-09-01' },
        { code: 'EGFR', value: 90, unit: 'mL/min', date: '2026-09-01' },
      ],
      course: [],
      profile: {
        settings: {
          personal: { age: 60, sex: 'male' },
          health: { contraindications: { diabetes: true, cvd: false }, previousCVD: false },
        },
      },
    };
    bpAvg.current = { systolic: 140, diastolic: 90, hr: 70 };
    const { container } = render(<ClinicalRiskScores />);
    const dmBox = container.querySelector('[data-score2dm-inputs]') as HTMLElement | null;
    expect(dmBox).not.toBeNull();
    const dmInput = container.querySelector('input[aria-label="Возраст диагностики диабета"]') as HTMLInputElement;
    expect(dmInput).not.toBeNull();
    expect(dmInput.value).toBe('');
    // Без возраста диагностики — «нет данных», без процента.
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
    expect(card(container, 'cvd').textContent).toContain('возраст диагностики диабета');

    fireEvent.change(regionSelect(container), { target: { value: 'moderate' } });
    fireEvent.change(smokerSelect(container), { target: { value: 'no' } });
    fireEvent.change(dmInput, { target: { value: '60' } });
    const cvd = card(container, 'cvd');
    expect(cvd.textContent).toContain('SCORE2-Diabetes 11.0%');
    expect(cvd.textContent).toContain('высокий риск');
    expect(cvd.textContent).toContain('диабет 2 типа да (возраст диагностики 60)');
    expect(JSON.parse(localStorage.getItem(SCORE2_PREFS_KEY) || 'null')).toEqual({
      region: 'moderate',
      smoker: false,
      dmAge: 60,
    });

    // Очистка поля → null и снова «нет данных».
    fireEvent.change(dmInput, { target: { value: '' } });
    expect(JSON.parse(localStorage.getItem(SCORE2_PREFS_KEY) || 'null')).toMatchObject({ dmAge: null });
    expect(card(container, 'cvd').textContent).toContain('SCORE2/PREVENT: нет данных');
  });

  it('SCORE2-OP: 75 ♂, регион low, курение «да», диабет false из профиля → SCORE2-OP 13.3% (high)', () => {
    linked.current = {
      labs: [
        { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-09-01' },
        { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-09-01' },
      ],
      course: [],
      profile: {
        settings: {
          personal: { age: 75, sex: 'male' },
          health: { contraindications: { diabetes: false, cvd: false }, previousCVD: false },
        },
      },
    };
    bpAvg.current = { systolic: 140, diastolic: 90, hr: 70 };
    const { container } = render(<ClinicalRiskScores />);
    fireEvent.change(regionSelect(container), { target: { value: 'low' } });
    fireEvent.change(smokerSelect(container), { target: { value: 'no' } });
    const cvd = card(container, 'cvd');
    expect(cvd.textContent).toContain('SCORE2-OP 13.3%');
    expect(cvd.textContent).toContain('высокий риск');
    expect(cvd.textContent).toContain('диабет нет');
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
