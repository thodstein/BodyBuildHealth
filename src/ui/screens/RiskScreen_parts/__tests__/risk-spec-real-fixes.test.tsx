/**
 * risk-spec-real-fixes.test.tsx — регрессии блока «Риски» (механизм-ориентированная
 * модель): реальные значения, длительность курса, женские пороги, нулевые дозы,
 * честный «нет данных» и 3D-вкладка с органами.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';

const box: { course: any[]; labs: any[]; profile: any } = {
  course: [],
  labs: [],
  profile: { settings: { personal: { sex: 'male' } } },
};

vi.mock('../../../../core/data-link', () => ({
  useDataLink: () => ({ course: box.course, labs: box.labs, profile: box.profile }),
  notifyDataChange: () => {},
}));

import { RiskSpecMethod, classifyCourseDrug } from '../RiskSpecMethod';
import { TZRisk3DModel } from '../TZRisk3DModel';
import { calculateTzSpecRisk } from '../../../../engines/risk-engine-tz-spec';
import { writeCalcSnapshot, courseSignature } from '../../../../engines/tz-snapshot';

const VALID = { id: '1', substanceId: 'test_enan', doseValue: 500, startWeek: 1, endWeek: 12 };
const UNKNOWN = { id: '2', substanceId: 'unknown_peptide_xyz', doseValue: 10, startWeek: 1, endWeek: 4 };

beforeEach(() => {
  localStorage.clear();
  box.course = [];
  box.labs = [];
  box.profile = { settings: { personal: { sex: 'male' } } };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('RiskSpecMethod: реальная длительность и женские пороги', () => {
  it('курс 1–12 недель — это 12 недель (было 11), хвост графика до 18-й', () => {
    box.course = [VALID];
    const { container } = render(<RiskSpecMethod />);
    fireEvent.click(container.querySelector('.risk-inputs [role="button"]') as Element);
    expect(container.textContent).toContain('12 нед');
    expect(container.textContent).not.toContain('11 нед');
    expect(container.textContent).toContain('Нед 18');
  });

  it('женский профиль включает женские лабораторные пороги (ALT 65: печень выше, чем у мужчины)', () => {
    box.course = [VALID];
    box.labs = [{ code: 'ALT', value: 65 }];

    box.profile = { settings: { personal: { sex: 'male' } } };
    const male = render(<RiskSpecMethod />);
    const maleHep = parseInt(male.container.querySelector('[data-organ-percent="hepatic"]')?.textContent || '0', 10);
    cleanup();

    box.profile = { settings: { personal: { sex: 'female' } } };
    const female = render(<RiskSpecMethod />);
    const femaleHep = parseInt(
      female.container.querySelector('[data-organ-percent="hepatic"]')?.textContent || '0',
      10,
    );
    expect(femaleHep).toBeGreaterThan(maleHep);
  });

  it('снапшот калькулятора без sex: женский профиль всё равно включает женские пороги', () => {
    box.course = [VALID];
    writeCalcSnapshot(
      {
        drugClass: 'aas',
        drugName: 'test_enan',
        dose: 500,
        duration: 12,
        form: 'inject',
        combinations: 1,
        labValues: { ALT: 65 },
        labCoverage: 0.34,
        supportSubstances: [],
      },
      courseSignature([{ id: 'test_enan', dose: 500 }]),
    );
    box.profile = { settings: { personal: { sex: 'male' } } };
    const male = render(<RiskSpecMethod />);
    const maleHep = parseInt(male.container.querySelector('[data-organ-percent="hepatic"]')?.textContent || '0', 10);
    cleanup();

    box.profile = { settings: { personal: { sex: 'female' } } };
    const female = render(<RiskSpecMethod />);
    const femaleHep = parseInt(
      female.container.querySelector('[data-organ-percent="hepatic"]')?.textContent || '0',
      10,
    );
    expect(femaleHep).toBeGreaterThan(maleHep);
  });

  it('нулевая доза длинного препарата не раздувает длительность курса (T)', () => {
    box.course = [
      { id: '1', substanceId: 'test_enan', doseValue: 500, startWeek: 1, endWeek: 8 },
      { id: '2', substanceId: 'tren_enan', doseValue: 0, startWeek: 1, endWeek: 24 },
    ];
    const { container } = render(<RiskSpecMethod />);
    fireEvent.click(container.querySelector('.risk-inputs [role="button"]') as Element);
    expect(container.querySelector('[data-invalid-dose-warning]')?.textContent).toContain('1');
    expect(container.textContent).toContain('8 нед');
    expect(container.textContent).not.toContain('24 нед');
  });

  it('classifyCourseDrug знает все 8 классов (клен/T3/GLP-1/SARM не становятся AAS)', () => {
    expect(classifyCourseDrug('clenbuterol')).toMatchObject({ drugClass: 'thermo', form: 'oral' });
    expect(classifyCourseDrug('t3')).toMatchObject({ drugClass: 'thyroid', form: 'oral' });
    expect(classifyCourseDrug('t4')).toMatchObject({ drugClass: 'thyroid', form: 'oral' });
    expect(classifyCourseDrug('semaglutide')).toMatchObject({ drugClass: 'glp1', form: 'inject' });
    expect(classifyCourseDrug('ostarine')).toMatchObject({ drugClass: 'sarm', form: 'oral' });
    expect(classifyCourseDrug('hgh')).toMatchObject({ drugClass: 'gh', form: 'inject' });
    expect(classifyCourseDrug('ins_short')).toMatchObject({ drugClass: 'insulin', form: 'inject' });
    expect(classifyCourseDrug('test_enan')).toMatchObject({ drugClass: 'aas', form: 'inject' });
  });
});

describe('RiskSpecMethod: честность значений риска', () => {
  it('нулевая доза не подменяется «250 мг»: курс без валидных доз не даёт 0%', () => {
    box.course = [{ id: '3', substanceId: 'test_enan', doseValue: 0, startWeek: 1, endWeek: 12 }];
    const { container } = render(<RiskSpecMethod />);
    expect(container.textContent).toContain('Риск не рассчитан');
    expect(container.querySelector('[data-risk-overall="raw"]')).toBeNull();
  });

  it('курс с валидной + нулевой дозой: предупреждение и цифры как без нулевой дозы', () => {
    box.course = [VALID, { id: '4', substanceId: 'tren_enan', doseValue: 0, startWeek: 1, endWeek: 12 }];
    const mixed = render(<RiskSpecMethod />);
    expect(mixed.container.querySelector('[data-invalid-dose-warning]')?.textContent).toContain('1');
    const mixedRaw = mixed.container.querySelector('[data-risk-overall="raw"]')?.textContent;
    cleanup();

    box.course = [VALID];
    const clean = render(<RiskSpecMethod />);
    expect(clean.container.querySelector('[data-risk-overall="raw"]')?.textContent).toBe(mixedRaw);
  });

  it('неизвестный препарат: «НЕ рассчитан» и «—» вместо ложного 0% / «Низкий»', () => {
    box.course = [UNKNOWN];
    const { container } = render(<RiskSpecMethod />);
    expect(container.textContent).toContain('НЕ рассчитан');
    expect(container.querySelector('[data-risk-overall="raw"]')?.textContent).toBe('—');
    expect(container.querySelector('[data-risk-overall="after"]')?.textContent).toBe('—');
    expect(container.querySelector('[data-organ-percent="cardio"]')?.textContent).toBe('—');
    expect(container.textContent).toContain('Нет данных · расчёт не выполнен');
    expect(container.textContent).not.toContain('Низкий · Kp');
    // График динамики тоже не показывает ложный ноль для нерассчитанного курса.
    expect(container.textContent).not.toContain('Динамика риска по неделям');
    // В раскрытой карточке системы механизмы тоже «—», а не «0% → 0%».
    fireEvent.click(container.querySelector('.risk-system-card [role="button"]') as Element);
    expect(container.textContent).not.toContain('0% → 0%');
  });
});

describe('RiskSpecMethod: 3D-вкладка с бодибилдером и органами', () => {
  it('вкладка tz_3d: кнопки органов, выбор органа и «Все органы» работают без WebGL', async () => {
    box.course = [VALID];
    const { container } = render(<RiskSpecMethod subTab="tz_3d" />);
    expect(container.textContent).toContain('3D-модель бодибилдера');
    await waitFor(() => expect(container.querySelectorAll('[data-organ-button]').length).toBe(7));
    // Без WebGL (jsdom) — честный fallback, а не пустой экран.
    expect(container.querySelector('[data-risk3d="fallback"]')).toBeTruthy();
    expect(container.textContent).toContain('3D недоступно в этом окружении');

    // выбор органа кнопкой → панель риска именно этого органа
    fireEvent.click(container.querySelector('[data-organ-button="cardio"]') as Element);
    const cardioPanel = container.querySelector('[data-risk3d-panel="cardio"]');
    expect(cardioPanel).toBeTruthy();
    expect(cardioPanel!.textContent).toContain('Сердце');
    expect(cardioPanel!.textContent).toMatch(/\d+%/);
    expect(cardioPanel!.textContent).toContain('мех.');

    // «Все органы» → сводка по всем 6 системам
    fireEvent.click(container.querySelector('[data-organ-button="all"]') as Element);
    const allPanel = container.querySelector('[data-risk3d-panel="all"]');
    expect(allPanel).toBeTruthy();
    expect(allPanel!.querySelectorAll('[data-organ-row]').length).toBe(6);

    // повторное нажатие снимает выбор
    fireEvent.click(container.querySelector('[data-organ-button="all"]') as Element);
    expect(container.querySelector('[data-risk3d-panel="all"]')).toBeNull();
    expect(container.querySelector('[data-risk3d-panel="hint"]')).toBeTruthy();
  });

  it('вкладка tz_3d без курса не рисует ложные проценты, а просит добавить препараты', () => {
    box.course = [];
    const { container } = render(<RiskSpecMethod subTab="tz_3d" />);
    expect(container.textContent).toContain('3D-модель доступна после расчёта риска');
    expect(container.textContent).toContain('Добавьте препараты с дозой');
  });

  it('женский профиль: 3D-модель подписана женскими органами', () => {
    const result = calculateTzSpecRisk({
      drugClass: 'aas',
      drugName: 'test_enan',
      dose: 500,
      duration: 12,
      form: 'inject',
      combinations: 1,
      labCoverage: 0.3,
      labValues: {},
      supportSubstances: [],
      drugs: [{ drugClass: 'aas', drugName: 'test_enan', dose: 500, form: 'inject' }],
      sex: 'female',
    });
    const { container } = render(<TZRisk3DModel tzResult={result} sex="female" />);
    expect(container.textContent).toContain('Матка и яичники');
    expect(container.textContent).toContain('Все органы');
    expect(container.querySelector('[data-risk3d="fallback"]')).toBeTruthy();
    expect(container.textContent ?? '').not.toMatch(
      /open-anatomy-3d|Open Anatomy|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY/i,
    );
  });
});
