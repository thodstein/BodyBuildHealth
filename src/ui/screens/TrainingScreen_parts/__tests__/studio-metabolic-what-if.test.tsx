/**
 * studio-metabolic-what-if.test.tsx — R-08: карточка «Что если (what-if)» в «Метаболике».
 *
 * Проверяем поведение как пользователь: таблица метрик, рычаги меняют Δ,
 * «Сбросить» возвращает нули, null честно показывает «—», в живом хабе
 * карточка встроена и пересчитывает те же формулы.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { StudioMetabolicWhatIfCard } from '../StudioMetabolicWhatIfCard';
import { MetabolicHub } from '../../Shared/MetabolicHub';
import { calcKBJU, type MetabolicInput } from '../../../../engines/metabolic-hub.engine';
import { computeMetabolicWhatIf } from '../../../../engines/studios/metabolic-what-if.engine';

function makeInput(patch: Partial<MetabolicInput> = {}): MetabolicInput {
  return {
    weight: 83,
    height: 180,
    age: 30,
    sex: 'male',
    bodyFat: 15,
    bodyFatAuthoritative: true,
    steps: 4000,
    cardioMin: 90,
    trainingDays: 4,
    trainingHours: 4.6,
    activityLevel: 'medium',
    profession: 'sedentary',
    goal: 'maintain',
    stress: 5,
    sleepHours: 7,
    sleepQuality: 3,
    alcoholG: 0,
    caffeineMg: 0,
    ...patch,
  };
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cleanup();
});

function deltaEl(key: string): HTMLElement {
  const el = document.querySelector(`[data-whatif-delta="${key}"]`) as HTMLElement | null;
  if (!el) throw new Error(`нет Δ для ${key}`);
  return el;
}
function baseEl(key: string): HTMLElement {
  const el = document.querySelector(`[data-whatif-base="${key}"]`) as HTMLElement | null;
  if (!el) throw new Error(`нет base для ${key}`);
  return el;
}
function nextEl(key: string): HTMLElement {
  const el = document.querySelector(`[data-whatif-next="${key}"]`) as HTMLElement | null;
  if (!el) throw new Error(`нет next для ${key}`);
  return el;
}
function deltaText(key: string): string {
  return (deltaEl(key).textContent || '').trim();
}
function setLever(label: string, value: number) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } });
}
/** Форматирование числа как в карточке (EA — 1 знак, LBM — целое, русская запятая). */
function uiText(key: 'ea' | 'lbmPreservePct', v: number | null): string {
  if (v == null) return '—';
  if (key === 'ea') {
    const rounded = Math.round(v * 10) / 10;
    return rounded
      .toFixed(1)
      .replace(/\.?0+$/, '')
      .replace('.', ',');
  }
  return String(Math.round(v));
}

describe('StudioMetabolicWhatIfCard — карточка what-if', () => {
  it('рисует заголовок, описание, 7 рычагов, таблицу метрик и Note «Ориентир»', () => {
    const { container } = render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    expect(screen.getByText('Что если (what-if)')).toBeTruthy();
    expect(screen.getByText(/Пересчёт тех же формул с изменёнными входами/)).toBeTruthy();
    for (const label of ['Сон', 'Стресс', 'Шаги', 'Дефицит', 'Алкоголь', 'Кофеин', 'Вес Δ']) {
      expect(screen.getByLabelText(label), `рычаг «${label}»`).toBeTruthy();
    }
    const table = screen.getByRole('table', { name: 'Что если — метрики' });
    for (const col of ['Метрика', 'Сейчас', 'Что если', 'Δ']) {
      expect(within(table).getByText(col), `колонка «${col}»`).toBeTruthy();
    }
    const rows = container.querySelectorAll('.tstudio-whatif-table tbody tr');
    expect(rows).toHaveLength(8); // TDEE, вода, ккал, белок, EA, Stress, %жира, LBM (без HCT)
    expect(screen.getByText(/Ориентир: это пересчёт тех же формул/)).toBeTruthy();
    expect(container.textContent || '').not.toMatch(/\bNaN\b|\bundefined\b/);
  });

  it('на исходных значениях все Δ = 0, кнопка «Сбросить» недоступна', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    for (const el of Array.from(document.querySelectorAll('[data-whatif-delta]'))) {
      expect((el.textContent || '').trim(), el.getAttribute('data-whatif-delta') || '').toBe('0');
    }
    expect(screen.getByRole('button', { name: /Сбросить/ })).toBeDisabled();
  });

  it('сон 7 → 5 ч повышает Stress Load (Δ +11, красный), остальные метрики не меняются', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    setLever('Сон', 5);
    expect(deltaText('stressLoad')).toBe('+11');
    expect((baseEl('stressLoad').textContent || '').trim()).toBe('50');
    expect((nextEl('stressLoad').textContent || '').trim()).toBe('61');
    const tag = deltaEl('stressLoad').closest('.tstudio-status-tag');
    expect(tag?.getAttribute('data-tone')).toBe('danger');
    expect(deltaText('tdeeKcal')).toBe('0');
    expect(deltaText('waterMl')).toBe('0');
    expect(screen.getByRole('button', { name: /Сбросить/ })).not.toBeDisabled();
  });

  it('стресс 5 → 8 и кофеин 0 → 500 меняют только Stress Load', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    setLever('Стресс', 8);
    expect(deltaText('stressLoad')).toBe('+14');
    expect(deltaText('lbmPreservePct')).toBe('0');
    cleanup();

    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    setLever('Кофеин', 500);
    expect(deltaText('stressLoad')).toBe('+4');
    expect(deltaText('kcal')).toBe('0');
  });

  it('алкоголь 0 → 60 г: Stress Load +5, цель КБЖУ не меняется (приём сверх плана)', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    setLever('Алкоголь', 60);
    expect(deltaText('stressLoad')).toBe('+5');
    expect(deltaText('kcal')).toBe('0');
  });

  it('вес Δ +5 поднимает TDEE, воду (+175 мл), калории и белок; ручной % жира не меняется', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    setLever('Вес Δ', 5);
    expect(deltaText('waterMl')).toBe('+175');
    for (const key of ['tdeeKcal', 'kcal', 'proteinG']) {
      expect(deltaText(key), key).toMatch(/^\+[1-9]/);
    }
    expect(deltaText('bodyFatPct')).toBe('0');
    expect(deltaEl('tdeeKcal').closest('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('ok');
  });

  it('шаги 4000 → 12000 поднимают TDEE и калории цели', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    setLever('Шаги', 12000);
    expect(deltaText('tdeeKcal')).toMatch(/^\+[1-9]/);
    expect(deltaText('kcal')).toMatch(/^\+[1-9]/);
    expect(deltaText('stressLoad')).toBe('0');
  });

  it('дефицит 0 → 500 ккал снижает сохранение LBM (Δ −14, красный)', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    setLever('Дефицит', 500);
    expect(deltaText('lbmPreservePct')).toBe('−14');
    expect(deltaEl('lbmPreservePct').closest('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('danger');
  });

  it('«Сбросить» возвращает нули и исходные значения рычагов', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    setLever('Сон', 5);
    setLever('Вес Δ', 5);
    setLever('Шаги', 12000);
    expect(deltaText('stressLoad')).not.toBe('0');
    expect(deltaText('waterMl')).toBe('+175');

    fireEvent.click(screen.getByRole('button', { name: /Сбросить/ }));
    for (const el of Array.from(document.querySelectorAll('[data-whatif-delta]'))) {
      expect((el.textContent || '').trim(), el.getAttribute('data-whatif-delta') || '').toBe('0');
    }
    expect((screen.getByLabelText('Сон') as HTMLInputElement).value).toBe('7');
    expect((screen.getByLabelText('Вес Δ') as HTMLInputElement).value).toBe('0');
    expect((screen.getByLabelText('Шаги') as HTMLInputElement).value).toBe('4000');
    expect(screen.getByRole('button', { name: /Сбросить/ })).toBeDisabled();
  });

  it('null-метрика честно показывает «—» (EA при FFM ≤30), без NaN', () => {
    const tiny = makeInput({ weight: 30, height: 150, bodyFat: 20, bodyFatAuthoritative: true, sex: 'female' });
    const { container } = render(<StudioMetabolicWhatIfCard input={tiny} />);
    expect((baseEl('ea').textContent || '').trim()).toBe('—');
    expect((nextEl('ea').textContent || '').trim()).toBe('—');
    const delta = deltaEl('ea');
    expect((delta.textContent || '').trim()).toBe('—');
    expect(delta.getAttribute('data-whatif-empty')).toBe('true');
    const text = container.textContent || '';
    expect(text).not.toMatch(/\bNaN\b|\bundefined\b|\bnull\b/);
  });

  it('HCT показывается только когда задан в инпуте (Δ 0 — лаба не зависит от рычагов)', () => {
    render(<StudioMetabolicWhatIfCard input={makeInput()} />);
    expect(document.querySelector('[data-whatif-metric="hctPct"]')).toBeNull();
    cleanup();

    render(<StudioMetabolicWhatIfCard input={makeInput({ hct: 47 })} />);
    expect(document.querySelector('[data-whatif-metric="hctPct"]')).not.toBeNull();
    expect((baseEl('hctPct').textContent || '').trim()).toBe('47');
    expect(deltaText('hctPct')).toBe('0');
  });

  it('intakeKcal=1800: «Сейчас» и «Что если» считаются от фактического приёма, а не от цели КБЖУ', () => {
    const input = makeInput();
    expect(calcKBJU(input).nat.kcal).not.toBe(1800);
    const withIntake = computeMetabolicWhatIf(input, {}, { intakeKcal: 1800 });
    const withoutIntake = computeMetabolicWhatIf(input, {});
    expect(withIntake.base.ea).not.toBe(withoutIntake.base.ea);
    expect(withIntake.base.lbmPreservePct).not.toBe(withoutIntake.base.lbmPreservePct);

    render(<StudioMetabolicWhatIfCard input={input} intakeKcal={1800} />);
    expect((baseEl('ea').textContent || '').trim()).toBe(uiText('ea', withIntake.base.ea));
    expect((baseEl('lbmPreservePct').textContent || '').trim()).toBe(
      uiText('lbmPreservePct', withIntake.base.lbmPreservePct),
    );
    expect((nextEl('ea').textContent || '').trim()).toBe(uiText('ea', withIntake.next.ea));
    expect((nextEl('lbmPreservePct').textContent || '').trim()).toBe(
      uiText('lbmPreservePct', withIntake.next.lbmPreservePct),
    );

    // рычаг пересчитывает next от той же базы 1800, база не меняется
    setLever('Вес Δ', 5);
    const edited = computeMetabolicWhatIf(input, { weightDeltaKg: 5 }, { intakeKcal: 1800 });
    expect((baseEl('ea').textContent || '').trim()).toBe(uiText('ea', edited.base.ea));
    expect((baseEl('lbmPreservePct').textContent || '').trim()).toBe(
      uiText('lbmPreservePct', edited.base.lbmPreservePct),
    );
    expect((nextEl('ea').textContent || '').trim()).toBe(uiText('ea', edited.next.ea));
    expect(edited.next.ea).not.toBe(edited.base.ea);
    cleanup();

    // без пропа — прежняя база от цели КБЖУ
    render(<StudioMetabolicWhatIfCard input={input} />);
    expect((baseEl('ea').textContent || '').trim()).toBe(uiText('ea', withoutIntake.base.ea));
    expect((baseEl('lbmPreservePct').textContent || '').trim()).toBe(
      uiText('lbmPreservePct', withoutIntake.base.lbmPreservePct),
    );
    expect((baseEl('ea').textContent || '').trim()).not.toBe(uiText('ea', withIntake.base.ea));
  });
});

describe('MetabolicHub — встроенная карточка what-if', () => {
  it('карточка есть в хабе, рычаг «Вес Δ» меняет Δ воды в живом расчёте', () => {
    const { container } = render(<MetabolicHub />);
    const card = container.querySelector('.tstudio-whatif-card') as HTMLElement | null;
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByRole('table', { name: 'Что если — метрики' })).toBeTruthy();

    const weightDelta = within(card as HTMLElement).getByLabelText('Вес Δ');
    fireEvent.change(weightDelta, { target: { value: '5' } });
    const waterDelta = card!.querySelector('[data-whatif-delta="waterMl"]') as HTMLElement | null;
    expect((waterDelta?.textContent || '').trim()).toBe('+175');
    const text = card!.textContent || '';
    expect(text).not.toMatch(/\bNaN\b|\bundefined\b|\bnull\b/);
  });

  it('с заполненным дневником база EA/LBM карточки считается от приёма дневника, как в хабе', () => {
    // Фиксируем вход хаба снапшотом, чтобы он совпал с makeInput() один-в-один.
    localStorage.setItem(
      'he_metabolic_snapshot_v6',
      JSON.stringify({
        weight: 83,
        height: 180,
        age: 30,
        sex: 'male',
        bodyFat: 15,
        bodyFatSource: 'user',
        neck: 39,
        waist: 84,
        hip: 96,
        steps: 4000,
        cardioMin: 90,
        trainingDays: 4,
        activityLevel: 'medium',
        profession: 'sedentary',
        goal: 'maintain',
        stress: 5,
        sleepHours: 7,
        sleepQuality: 3,
        onAAS: false,
        aasDose: 500,
        alcoholG: 0,
        caffeineMg: 0,
        proteinSource: 'mixed',
      }),
    );
    // 7 дней дневника по 1800 ккал → diaryAvgKcal = 1800 (заметно ниже цели КБЖУ)
    const today = Date.parse('2026-11-04T00:00:00Z');
    const day = (i: number) => new Date(today - i * 86400000).toISOString().slice(0, 10);
    const diary: Record<string, unknown> = {};
    for (let i = 6; i >= 0; i--) {
      diary[day(i)] = {
        meals: { breakfast: [{ name: 'тест', kcal: 1800, p: 120, f: 60, c: 200, qty: 1, micros: {} }] },
      };
    }
    localStorage.setItem('nutrition_diary_v2', JSON.stringify({ ...diary, __version: 2 }));

    const { container } = render(<MetabolicHub />);
    const card = container.querySelector('.tstudio-whatif-card') as HTMLElement | null;
    expect(card).not.toBeNull();
    const input = makeInput();
    const expected = computeMetabolicWhatIf(input, {}, { intakeKcal: 1800 });
    const fallback = computeMetabolicWhatIf(input, {});
    expect(expected.base.ea).not.toBe(fallback.base.ea);
    expect(expected.base.lbmPreservePct).not.toBe(fallback.base.lbmPreservePct);
    expect((card!.querySelector('[data-whatif-base="ea"]')?.textContent || '').trim()).toBe(
      uiText('ea', expected.base.ea),
    );
    expect((card!.querySelector('[data-whatif-base="lbmPreservePct"]')?.textContent || '').trim()).toBe(
      uiText('lbmPreservePct', expected.base.lbmPreservePct),
    );
  });
});
