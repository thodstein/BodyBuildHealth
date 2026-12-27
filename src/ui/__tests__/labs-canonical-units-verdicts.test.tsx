/**
 * labs-canonical-units-verdicts.test.tsx — регрессии экрана «Анализы»:
 *  1) TZ-карта и верификация читают анализы тем же путём, что «Риски»
 *     (`readFlatLabs` + `canonicalLabValues`): TT 600 нг/дл ≈ 20.8 нмоль/л, а не 600;
 *  2) чипы обязательных анализов переводят единицу бланка и учитывают знак границы
 *     (HGB 150 г/л — норма, а не 1500 > 170; «<150» не выдаётся за ↑);
 *  3) lab-pharma корреляция получает фазу движка (`course` → `on_cycle`);
 *  4) вердикт отчёта/копии/CSV — по каждой записи (ALT 30 + ALT 80), а не по коду;
 *  5) `getNoLabsSystems()` отдаёт стабильный массив при неизменном localStorage
 *     (2-секундный опрос в RiskScreen больше не меняет state-идентичность).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const state = vi.hoisted(() => ({
  labs: [] as any[],
  course: [] as any[],
  profile: { settings: {} } as any,
}));

vi.mock('../../core/db', () => ({
  db: {
    init: vi.fn(async () => {}),
    put: vi.fn(async () => {}),
    delete: vi.fn(async () => {}),
    getByIndex: vi.fn(async () => []),
    getAll: vi.fn(async () => []),
  },
}));

vi.mock('../../core/data-link', async () => {
  const actual = await vi.importActual<typeof import('../../core/data-link')>('../../core/data-link');
  return {
    ...actual,
    notifyDataChange: vi.fn(),
    useDataLink: () => ({ labs: state.labs, profile: state.profile, course: state.course }),
  };
});

import { LabsScreen, computeLabReportVerdicts, getNoLabsSystems, setNoLabsSystems } from '../screens/LabsScreen';

const lab = (code: string, value: number, extra: Record<string, unknown> = {}) => ({
  id: `${code}-${value}-${String(extra.date ?? '')}`,
  code,
  name: code,
  value,
  unit: '',
  phase: 'baseline',
  date: '2026-11-01',
  ...extra,
});

const openLab = () => {
  const { container } = render(<LabsScreen />);
  const card = container.querySelector('.labs-hero-card[data-id="lab"]') as HTMLElement | null;
  expect(card).not.toBeNull();
  fireEvent.click(card!);
  return container;
};

const openRisks = () => {
  const { container } = render(<LabsScreen />);
  const card = container.querySelector('.labs-hero-card[data-id="risks"]') as HTMLElement | null;
  expect(card).not.toBeNull();
  fireEvent.click(card!);
  return container;
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  state.labs = [];
  state.course = [];
  state.profile = { settings: {} };
});

afterEach(cleanup);

describe('TZ-карта/верификация: единицы как в «Рисках» (#1)', () => {
  it('TT 600 нг/дл в верификации — 20.803 нмоль/л, а не 600 нмоль/л', () => {
    state.labs = [lab('TT', 600, { unit: 'ng/dL' })];
    const container = openRisks();
    fireEvent.click(screen.getByRole('button', { name: /Верификация рисков/ }));
    const markers = Array.from(container.querySelectorAll('[title^="Тестостерон общий:"]'));
    expect(markers.length).toBeGreaterThan(0);
    for (const el of markers) {
      expect(el.textContent).toContain('20.803');
      expect(el.textContent).not.toContain('600');
    }
  });
});

describe('чипы обязательных анализов: канон единиц и знак границы (#2)', () => {
  it('HGB 150 г/л — норма (✓), а не 1500 > 170 (↑)', () => {
    state.labs = [lab('HGB', 150, { unit: 'g/L' })];
    const container = openLab();
    const chip = container.querySelector('[data-lab-chip="HGB"]') as HTMLElement | null;
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute('data-lab-chip-status')).toBe('normal');
    expect(chip!.textContent).toContain('✓');
    expect(chip!.textContent).not.toContain('↑');
  });

  it('HGB 15 г/дл — та же норма после перевода единицы', () => {
    state.labs = [lab('HGB', 15, { unit: 'g/dL' })];
    const container = openLab();
    const chip = container.querySelector('[data-lab-chip="HGB"]') as HTMLElement | null;
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute('data-lab-chip-status')).toBe('normal');
  });

  it('HGB <150 г/л — без вывода (?), не ↑', () => {
    state.labs = [lab('HGB', 150, { unit: 'g/L', bound: '<' })];
    const container = openLab();
    const chip = container.querySelector('[data-lab-chip="HGB"]') as HTMLElement | null;
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute('data-lab-chip-status')).toBe('unknown');
    expect(chip!.textContent).toContain('?');
    expect(chip!.textContent).not.toContain('↑');
  });

  it('Ферритин >5 — без вывода, не ↓', () => {
    state.labs = [lab('FERRITIN', 5, { bound: '>' })];
    const container = openLab();
    const chip = container.querySelector('[data-lab-chip="FERRITIN"]') as HTMLElement | null;
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute('data-lab-chip-status')).toBe('unknown');
    expect(chip!.textContent).not.toContain('↓');
  });

  it('Ферритин >1000 — доказанно выше нормы (↑)', () => {
    state.labs = [lab('FERRITIN', 1000, { bound: '>' })];
    const container = openLab();
    const chip = container.querySelector('[data-lab-chip="FERRITIN"]') as HTMLElement | null;
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute('data-lab-chip-status')).toBe('high');
    expect(chip!.textContent).toContain('↑');
    expect(chip!.textContent).toContain('>1000');
  });
});

describe('lab-pharma: фаза профиля переводится в фазу движка (#3)', () => {
  it('course → on_cycle: HCT 50% на курсе даёт алерт (порог 49.4)', () => {
    state.profile = {
      settings: { pharma: { phase: 'course' }, personal: { sex: 'male', age: 30 } },
    };
    state.labs = [lab('HCT', 50, { unit: '%', phase: 'on_cycle' })];
    state.course = [
      {
        id: 'c1',
        substanceId: 'testosterone',
        name: 'Тестостерон',
        doseValue: 500,
        unit: 'mg',
        startWeek: 1,
        endWeek: 12,
        frequency: 'weekly',
      },
    ];
    const container = openRisks();
    expect(container.textContent).toMatch(/HCT\s*↑\s*50%/);
  });
});

describe('вердикт отчёта/копии/CSV — по каждой записи (#4)', () => {
  it('ALT 30 янв и ALT 80 мар получают разные вердикты', () => {
    const labs = [lab('ALT', 30, { date: '2026-01-30' }), lab('ALT', 80, { date: '2026-03-01' })];
    const r = computeLabReportVerdicts(labs, 'male');
    expect(r.verdicts).toEqual(['в норме', 'выше нормы']);
    expect(r.deviationCount).toBe(1);
    expect(r.unprovenCount).toBe(0);

    const reversed = computeLabReportVerdicts([...labs].reverse(), 'male');
    expect(reversed.verdicts).toEqual(['выше нормы', 'в норме']);
  });

  it('недоказанная граница и норма того же кода не перезаписывают друг друга', () => {
    const labs = [lab('FERRITIN', 5, { bound: '>' }), lab('FERRITIN', 100), lab('ALT', 30), lab('ALT', 80)];
    const r = computeLabReportVerdicts(labs, 'male');
    expect(r.verdicts).toEqual(['без вывода', 'в норме', 'в норме', 'выше нормы']);
    expect(r.unprovenCount).toBe(1);
    expect(r.deviationCount).toBe(1);
  });

  it('архив отчёта хранит вердикт каждой записи (ALT 30 и ALT 80)', () => {
    state.labs = [lab('ALT', 30, { date: '2026-01-30' }), lab('ALT', 80, { date: '2026-03-01' })];
    render(<LabsScreen initialSubTab="reports" />);
    fireEvent.click(screen.getByRole('button', { name: /Сгенерировать отчёт/ }));
    const saved = JSON.parse(localStorage.getItem('he_lab_reports') || '[]');
    expect(saved[0].labs.map((x: any) => x.verdict)).toEqual(['в норме', 'выше нормы']);
  });

  it('копия/CSV/архив берут вердикт по индексу записи, а не по коду', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/LabsScreen.tsx'), 'utf8');
    expect(src).toContain('verdict: labVerdict(index)');
    expect(src).toContain('const verdict = labVerdict(index)');
    expect(src).toContain(';${labVerdict(index)}');
    expect(src).not.toContain('labVerdict(l.code)');
  });
});

describe('getNoLabsSystems: стабильный снимок для 2-секундного опроса (#5)', () => {
  it('при неизменном localStorage возвращает ту же ссылку', () => {
    setNoLabsSystems(['cardio', 'hepatic']);
    const a = getNoLabsSystems();
    const b = getNoLabsSystems();
    expect(b).toBe(a);
    expect(b).toEqual(['cardio', 'hepatic']);

    setNoLabsSystems(['cardio']);
    const c = getNoLabsSystems();
    expect(c).not.toBe(a);
    expect(c).toEqual(['cardio']);

    localStorage.setItem('he_no_labs_systems', '[]');
    const d1 = getNoLabsSystems();
    const d2 = getNoLabsSystems();
    expect(d2).toBe(d1);
    expect(d1).toEqual([]);
  });

  it('битый JSON не создаёт новый массив на каждый вызов', () => {
    localStorage.setItem('he_no_labs_systems', '{bad');
    const a = getNoLabsSystems();
    const b = getNoLabsSystems();
    expect(a).toEqual([]);
    expect(b).toBe(a);
  });
});

describe('исходники: канон вместо legacy-коэффициента', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/LabsScreen.tsx'), 'utf8');

  it('чипы больше не умножают значение на info.coeff', () => {
    expect(src).not.toMatch(/value\s*\*\s*\(info\.coeff/);
    expect(src).toContain('computeMarkerDeviations([latest]');
  });

  it('TZ-значения читаются через readFlatLabs', () => {
    expect(src).toContain('readFlatLabs(currentLabs)');
  });

  it('lab-pharma получает labs-фазу через PROFILE_PHASE_TO_LABS_PHASE', () => {
    expect(src).toContain('PROFILE_PHASE_TO_LABS_PHASE[profilePhase]');
  });
});
