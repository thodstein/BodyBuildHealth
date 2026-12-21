/**
 * ta-cycles-guide-ui-2026-12.test.tsx — UI-гид по 47 циклам ТА/стронга (Волна 7 + W2C/PAR-1):
 * все записи, поиск (регистр/ё→е), фильтры режима/уровня, статус и пустое состояние,
 * пометка «источник не указан», раскрытие деталей, сравнение 2 циклов и очистка,
 * APK-контракт: kit-контролы ≥44px, без нативных селектов/чекбоксов/диалогов.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import {
  CYCLES_GUIDE,
  compareCyclesGuide,
  cyclesGuideSummary,
  filterCyclesGuide,
  getCyclesGuide,
} from '../../../../engines/strength-sport/strength-sport-cycles-guide.engine';
import { StrengthCyclesGuideCard } from '../StrengthCyclesGuideCard';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthCyclesGuideCard.tsx'), 'utf8');

// W2C/PAR-1: 47 циклов (было 32 → 47): ТА 19 / стронг 19 / гибрид 9, 342 недели.
const TOTAL = CYCLES_GUIDE.length;
const BY_MODE = cyclesGuideSummary().byMode;

const NOT_STATED_IDS = [
  'ss-hb-mix-8',
  'ss-hb-transit-2',
  'ss-sm-peak-4',
  'ss-sm-press-6',
  'ss-ta-base-6',
  'ss-ta-peak-4',
  // W2C/PAR-1: новые циклы без выдуманного источника.
  'ss-ta-tech-start-4',
  'ss-ta-strength-4d-6',
  'ss-ta-peak-5d-4',
  'ss-ta-female-base-6',
  'ss-ta-masters-3d-8',
  'ss-sm-start-3d-6',
  'ss-sm-static-4d-8',
  'ss-sm-moving-5d-8',
  'ss-sm-peak-5',
  'ss-sm-cond-4d-6',
  'ss-hb-start-3d-4',
  'ss-hb-strength-4d-8',
  'ss-hb-power-5d-8',
  'ss-hb-peak-3d-5',
  'ss-hb-tech-4d-6',
];

afterEach(() => {
  cleanup();
});

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

function restoreClipboard(orig: PropertyDescriptor | undefined) {
  if (orig) Object.defineProperty(navigator, 'clipboard', orig);
  else {
    try {
      delete (navigator as any).clipboard;
    } catch {
      /* noop */
    }
  }
}

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function entryIds(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('[data-cycle-id]')).map((el) => el.getAttribute('data-cycle-id') || '');
}

function entryEl(container: HTMLElement, id: string): HTMLElement {
  const el = container.querySelector(`[data-cycle-id="${id}"]`) as HTMLElement | null;
  expect(el, `запись ${id}`).toBeTruthy();
  return el!;
}

describe('StrengthCyclesGuideCard: структура и контент', () => {
  it('рендер без пропсов: корень, заголовок, все 47 циклов в порядке CYCLES_GUIDE, статус', () => {
    const { container } = render(<StrengthCyclesGuideCard />);
    expect(container.querySelector('[data-ss="cycles-guide"]')).toBeTruthy();

    const head = container.querySelector('.ss-sec-head') as HTMLButtonElement;
    expect(head).toBeTruthy();
    expect(head.getAttribute('type')).toBe('button');
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(TOTAL).toBe(47);
    expect(BY_MODE).toEqual({ weightlifting: 19, strongman: 19, hybrid: 9 });
    expect(textOf(container)).toContain('Гид по 47 циклам');
    expect(textOf(container)).toContain('сравнение · происхождение · выбор по режиму/уровню/неделям/оборудованию');

    expect(entryIds(container)).toEqual(CYCLES_GUIDE.map((e) => e.id));
    expect(entryIds(container).length).toBe(TOTAL);

    const status = container.querySelector('[data-ss="cycles-guide-status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.getAttribute('role')).toBe('status');
    expect(textOf(status)).toBe(`Показано ${TOTAL} из ${TOTAL} циклов`);

    const first = entryEl(container, 'ss-ta-general-8');
    const general = getCyclesGuide('ss-ta-general-8')!;
    expect(first.getAttribute('data-cycle-mode')).toBe('weightlifting');
    expect(textOf(first)).toContain(general.title);
    expect(textOf(first)).toContain('8 нед · 5 д/нед · База');
    expect(textOf(first)).toContain('уровень: Новичок / Средний / Продвинутый');
    expect(textOf(first)).toContain('Оборудование: Штанга');
    expect(textOf(first)).toContain(general.description);
    expect(textOf(first)).toContain('ТА');

    expect(textOf(entryEl(container, 'ss-ta-bulgarian'))).toContain('болгарский daily-max');
    expect(textOf(entryEl(container, 'ss-sm-531-4'))).toContain('TM 90%');
    expect(textOf(entryEl(container, 'ss-sm-press-6'))).toContain('нужны спец-снаряды');
    expect(textOf(entryEl(container, 'ss-sm-start-12'))).toContain('3→4 д/нед');

    const input = container.querySelector('[data-ss="cycles-guide-search"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.getAttribute('type')).toBe('search');
    expect(input.getAttribute('aria-label')).toBe('Поиск по циклам');
    expect(input.style.fontSize).toBe('16px');
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);
  });

  it('сворачиваемая: defaultOpen=false показывает summary, клик открывает; defaultOpen=true открыта', () => {
    const { container } = render(<StrengthCyclesGuideCard defaultOpen={false} />);
    const head = container.querySelector('.ss-sec-head') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    const s = cyclesGuideSummary();
    expect(textOf(container)).toContain(
      `${s.total} циклов · ТА ${s.byMode.weightlifting} · стронг ${s.byMode.strongman} · гибрид ${s.byMode.hybrid}`,
    );
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(entryIds(container).length).toBe(CYCLES_GUIDE.length);
  });
});

describe('StrengthCyclesGuideCard: поиск и фильтры', () => {
  it('поиск «болгар»/«cube»/«объем» (регистр/ё→е) и «zzzz» → пустое состояние', () => {
    const { container } = render(<StrengthCyclesGuideCard />);
    const input = container.querySelector('[data-ss="cycles-guide-search"]') as HTMLInputElement;
    const status = () => textOf(container.querySelector('[data-ss="cycles-guide-status"]'));

    fireEvent.change(input, { target: { value: 'БОЛГАР' } });
    const bolgar = entryIds(container);
    expect(bolgar).toContain('ss-ta-bulgarian');
    expect(bolgar).toContain('ss-ta-complete-12');
    expect(bolgar).not.toContain('ss-sm-press-6');
    expect(status()).toBe(`Показано ${bolgar.length} из ${TOTAL} циклов`);
    expect(container.querySelector('[data-ss="cycles-guide-empty"]')).toBeNull();

    fireEvent.change(input, { target: { value: 'cube' } });
    expect(entryIds(container)).toEqual(['ss-sm-cube-12']);
    expect(status()).toBe(`Показано 1 из ${TOTAL} циклов`);

    fireEvent.change(input, { target: { value: 'объём' } });
    const withYo = entryIds(container);
    expect(withYo.length).toBeGreaterThan(0);
    fireEvent.change(input, { target: { value: 'объем' } });
    expect(entryIds(container)).toEqual(withYo);

    fireEvent.change(input, { target: { value: 'zzzz' } });
    expect(entryIds(container)).toEqual([]);
    expect(status()).toBe(`Показано 0 из ${TOTAL} циклов`);
    const empty = container.querySelector('[data-ss="cycles-guide-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toBe('Ничего не найдено — измените фильтр или запрос.');

    fireEvent.change(input, { target: { value: '' } });
    expect(entryIds(container).length).toBe(TOTAL);
    expect(container.querySelector('[data-ss="cycles-guide-empty"]')).toBeNull();
  });

  it('фильтр режима «Все / ТА / Стронг / Гибрид» меняет выдачу и статус; сочетается с поиском', () => {
    const { container } = render(<StrengthCyclesGuideCard />);
    const modeBtn = (mode: string) =>
      container.querySelector(`[data-ss="cycles-guide-mode"][data-mode="${mode}"]`) as HTMLButtonElement;
    const status = () => textOf(container.querySelector('[data-ss="cycles-guide-status"]'));
    const input = container.querySelector('[data-ss="cycles-guide-search"]') as HTMLInputElement;

    expect(modeBtn('all').getAttribute('aria-pressed')).toBe('true');
    expect(modeBtn('all').getAttribute('type')).toBe('button');

    fireEvent.click(modeBtn('strongman'));
    expect(modeBtn('strongman').getAttribute('aria-pressed')).toBe('true');
    expect(modeBtn('all').getAttribute('aria-pressed')).toBe('false');
    expect(entryIds(container).length).toBe(BY_MODE.strongman);
    for (const id of entryIds(container)) {
      expect(entryEl(container, id).getAttribute('data-cycle-mode')).toBe('strongman');
    }
    expect(status()).toBe(`Показано ${BY_MODE.strongman} из ${TOTAL} циклов`);

    fireEvent.change(input, { target: { value: 'cube' } });
    expect(entryIds(container)).toEqual(['ss-sm-cube-12']);
    expect(status()).toBe(`Показано 1 из ${TOTAL} циклов`);

    fireEvent.change(input, { target: { value: 'болгар' } });
    expect(entryIds(container)).toEqual([]);
    expect(container.querySelector('[data-ss="cycles-guide-empty"]')).toBeTruthy();

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(modeBtn('weightlifting'));
    expect(entryIds(container).length).toBe(BY_MODE.weightlifting);
    expect(
      entryIds(container).every((id) => entryEl(container, id).getAttribute('data-cycle-mode') === 'weightlifting'),
    ).toBe(true);
    expect(status()).toBe(`Показано ${BY_MODE.weightlifting} из ${TOTAL} циклов`);

    fireEvent.click(modeBtn('hybrid'));
    expect(entryIds(container).length).toBe(BY_MODE.hybrid);
    expect(status()).toBe(`Показано ${BY_MODE.hybrid} из ${TOTAL} циклов`);

    fireEvent.click(modeBtn('all'));
    expect(entryIds(container).length).toBe(TOTAL);
    expect(status()).toBe(`Показано ${TOTAL} из ${TOTAL} циклов`);
  });

  it('фильтры периода/недель/оборудования совпадают с filterCyclesGuide и сбрасываются', () => {
    const { container } = render(<StrengthCyclesGuideCard />);
    const periodBtn = (period: string) =>
      container.querySelector(`[data-ss="cycles-guide-period"][data-period="${period}"]`) as HTMLButtonElement;
    const weeksBtn = (id: string) =>
      container.querySelector(`[data-ss="cycles-guide-weeks"][data-max-weeks="${id}"]`) as HTMLButtonElement;
    const equipBtn = (eq: string) =>
      container.querySelector(`[data-ss="cycles-guide-equip"][data-equipment="${eq}"]`) as HTMLButtonElement;
    const status = () => textOf(container.querySelector('[data-ss="cycles-guide-status"]'));

    expect(periodBtn('all').getAttribute('aria-pressed')).toBe('true');
    expect(weeksBtn('all').getAttribute('aria-pressed')).toBe('true');
    expect(equipBtn('barbell')).toBeTruthy();
    expect(equipBtn('dumbbell')).toBeTruthy();

    fireEvent.click(periodBtn('peak'));
    let expected = filterCyclesGuide({ period: 'peak' }).map((e) => e.id);
    expect(expected.length).toBeGreaterThan(0);
    expect(entryIds(container)).toEqual(expected);
    expect(status()).toBe(`Показано ${expected.length} из ${TOTAL} циклов`);

    fireEvent.click(weeksBtn('8'));
    expected = filterCyclesGuide({ period: 'peak', maxWeeks: 8 }).map((e) => e.id);
    expect(entryIds(container)).toEqual(expected);
    expect(status()).toBe(`Показано ${expected.length} из ${TOTAL} циклов`);

    fireEvent.click(weeksBtn('all'));
    fireEvent.click(periodBtn('all'));
    fireEvent.click(equipBtn('barbell'));
    expect(equipBtn('barbell').getAttribute('aria-pressed')).toBe('true');
    expected = filterCyclesGuide({ equipment: ['barbell'] }).map((e) => e.id);
    expect(expected.length).toBeGreaterThan(0);
    expect(entryIds(container)).toEqual(expected);
    fireEvent.click(equipBtn('dumbbell'));
    expected = filterCyclesGuide({ equipment: ['barbell', 'dumbbell'] }).map((e) => e.id);
    expect(entryIds(container)).toEqual(expected);
    expect(status()).toBe(`Показано ${expected.length} из ${TOTAL} циклов`);

    fireEvent.click(equipBtn('barbell'));
    fireEvent.click(equipBtn('dumbbell'));
    expect(entryIds(container).length).toBe(TOTAL);
    expect(status()).toBe(`Показано ${TOTAL} из ${TOTAL} циклов`);
  });

  it('фильтр уровня kit-чипами: «Новичок» совпадает с filterCyclesGuide({level})', () => {
    const { container } = render(<StrengthCyclesGuideCard />);
    const levelBtn = (level: string) =>
      container.querySelector(`[data-ss="cycles-guide-level"][data-level="${level}"]`) as HTMLButtonElement;
    expect(levelBtn('all').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(levelBtn('beginner'));
    const expected = filterCyclesGuide({ level: 'beginner' }).map((e) => e.id);
    expect(expected.length).toBeGreaterThan(0);
    expect(entryIds(container)).toEqual(expected);
    expect(textOf(container.querySelector('[data-ss="cycles-guide-status"]'))).toBe(
      `Показано ${expected.length} из ${TOTAL} циклов`,
    );

    fireEvent.click(levelBtn('all'));
    expect(entryIds(container).length).toBe(TOTAL);
  });
});

describe('StrengthCyclesGuideCard: происхождение и раскрытие', () => {
  it('у 21 not_stated записи видна пометка «источник не указан»; 26 explicit — из шапки', () => {
    const { container } = render(<StrengthCyclesGuideCard />);

    expect(NOT_STATED_IDS.length).toBe(21);
    expect(container.querySelectorAll('[data-ss="cycle-source"]').length).toBe(TOTAL);
    expect(container.querySelectorAll('[data-ss="cycle-source-not-stated"]').length).toBe(NOT_STATED_IDS.length);
    expect(container.querySelectorAll('[data-ss="cycle-source"][data-source-status="explicit"]').length).toBe(26);

    for (const id of NOT_STATED_IDS) {
      const marker = entryEl(container, id).querySelector('[data-ss="cycle-source-not-stated"]') as HTMLElement | null;
      expect(marker, id).toBeTruthy();
      expect(textOf(marker).toLowerCase()).toContain('источник не указан');
    }

    expect(entryEl(container, 'ss-ta-general-8').querySelector('[data-ss="cycle-source-not-stated"]')).toBeNull();
    const source = entryEl(container, 'ss-ta-general-8').querySelector('[data-ss="cycle-source"]') as HTMLElement;
    expect(textOf(source)).toContain('из шапки файла цикла');
    expect(textOf(source)).toContain('Catalyst-style general 8-week');
  });

  it('кнопка «Подробнее» ≥44px, type=button, aria-expanded: раскрывает howItWorks/conditions', () => {
    const { container } = render(<StrengthCyclesGuideCard />);
    const entry = entryEl(container, 'ss-ta-general-8');
    const toggle = entry.querySelector('[data-ss="cycle-toggle"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(parseFloat(toggle.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(entry.querySelector('[data-ss="cycle-details"]')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const details = entry.querySelector('[data-ss="cycle-details"]') as HTMLElement | null;
    expect(details).toBeTruthy();
    const general = getCyclesGuide('ss-ta-general-8')!;
    expect(textOf(details)).toContain(general.howItWorks);
    expect(textOf(details)).toContain(general.conditions[0]);
    expect(textOf(details)).toContain('Делоды:');
    expect(textOf(details)).toContain('Тейпер:');
    expect(textOf(details)).toContain('Mock:');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(entry.querySelector('[data-ss="cycle-details"]')).toBeNull();
  });
});

describe('StrengthCyclesGuideCard: сравнение двух циклов', () => {
  it('2 выбранных → таблица отличий из compareCyclesGuide, подпись «не рекомендация», очистка', () => {
    const { container } = render(<StrengthCyclesGuideCard />);
    const pick = (id: string) => entryEl(container, id).querySelector('[data-ss="cycle-pick"]') as HTMLButtonElement;

    for (const id of ['ss-ta-general-8', 'ss-ta-peak-4']) {
      const btn = pick(id);
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.getAttribute('aria-pressed')).toBe('false');
      expect(textOf(btn)).toBe('В сравнение');
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    }

    fireEvent.click(pick('ss-ta-general-8'));
    expect(pick('ss-ta-general-8').getAttribute('aria-pressed')).toBe('true');
    expect(textOf(pick('ss-ta-general-8'))).toBe('Убрать из сравнения');
    expect(container.querySelector('[data-ss="cycles-compare"]')).toBeNull();
    const pickedMsg = container.querySelector('[data-ss="cycles-guide-picked"]') as HTMLElement | null;
    expect(pickedMsg).toBeTruthy();
    expect(pickedMsg!.getAttribute('role')).toBe('status');
    expect(textOf(pickedMsg)).toContain('1 из 2');

    fireEvent.click(pick('ss-ta-peak-4'));
    expect(container.querySelector('[data-ss="cycles-guide-picked"]')).toBeNull();
    const compare = container.querySelector('[data-ss="cycles-compare"]') as HTMLElement | null;
    expect(compare).toBeTruthy();

    const cmp = compareCyclesGuide('ss-ta-general-8', 'ss-ta-peak-4')!;
    expect(textOf(compare)).toContain(cmp.a.title);
    expect(textOf(compare)).toContain(cmp.b.title);
    expect(textOf(compare!.querySelector('[data-ss="cycles-compare-note"]'))).toBe(
      'Сравнение параметров шаблонов, не рекомендация: выбор цикла — по уровню/доступности/цели; план строится в конструкторе.',
    );

    const rows = Array.from(compare!.querySelectorAll('[data-ss="compare-row"]'));
    expect(rows.map((r) => r.getAttribute('data-metric'))).toEqual([
      'weeks',
      'sessionsPerWeek',
      'levels',
      'period',
      'equipment',
      'deloadWeeks',
      'taperWeeks',
      'phasesCount',
      'source',
    ]);
    const row = (metric: string) =>
      compare!.querySelector(`[data-ss="compare-row"][data-metric="${metric}"]`) as HTMLElement;
    const cell = (metric: string, which: 'a' | 'b' | 'delta') =>
      textOf(row(metric).querySelector(`[data-ss="compare-${which}"]`));

    expect(cell('weeks', 'a')).toBe('8');
    expect(cell('weeks', 'b')).toBe('4');
    expect(cell('weeks', 'delta')).toBe('−4');
    expect(cell('sessionsPerWeek', 'a')).toBe('5 д/нед');
    expect(cell('sessionsPerWeek', 'b')).toBe('5 д/нед');
    expect(cell('sessionsPerWeek', 'delta')).toBe('0');
    expect(cell('levels', 'a')).toBe('Новичок · Средний · Продвинутый');
    expect(cell('levels', 'b')).toBe('Средний · Продвинутый · На курсе');
    expect(cell('levels', 'delta')).toBe('отличается');
    expect(cell('period', 'a')).toBe('База');
    expect(cell('period', 'b')).toBe('Пик');
    expect(cell('period', 'delta')).toBe('отличается');
    expect(cell('equipment', 'a')).toBe('Штанга');
    expect(cell('equipment', 'b')).toBe('Штанга');
    expect(cell('equipment', 'delta')).toBe('совпадает');
    expect(cell('deloadWeeks', 'a')).toBe('—');
    expect(cell('deloadWeeks', 'b')).toBe('4');
    expect(cell('deloadWeeks', 'delta')).toBe('отличается');
    expect(cell('taperWeeks', 'a')).toBe('—');
    expect(cell('taperWeeks', 'b')).toBe('—');
    expect(cell('taperWeeks', 'delta')).toBe('совпадает');
    expect(cell('phasesCount', 'a')).toBe('3');
    expect(cell('phasesCount', 'b')).toBe('3');
    expect(cell('phasesCount', 'delta')).toBe('0');
    expect(cell('source', 'a')).toBe('из шапки файла');
    expect(cell('source', 'b')).toBe('не указан');
    expect(cell('source', 'delta')).toBe('отличается');

    const sources = compare!.querySelector('[data-ss="cycles-compare-source"]') as HTMLElement | null;
    expect(sources).toBeTruthy();
    expect(textOf(sources)).toContain(cmp.a.sourceLine);
    expect(textOf(sources)).toContain(cmp.b.sourceLine);

    const clear = compare!.querySelector('[data-ss="cycles-compare-clear"]') as HTMLButtonElement;
    expect(clear).toBeTruthy();
    expect(clear.getAttribute('type')).toBe('button');
    expect(parseFloat(clear.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(textOf(clear)).toBe('Очистить');
    fireEvent.click(clear);

    expect(container.querySelector('[data-ss="cycles-compare"]')).toBeNull();
    expect(pick('ss-ta-general-8').getAttribute('aria-pressed')).toBe('false');
    expect(pick('ss-ta-peak-4').getAttribute('aria-pressed')).toBe('false');
    expect(textOf(container.querySelector('[data-ss="cycles-guide-status"]'))).toBe(
      `Показано ${TOTAL} из ${TOTAL} циклов`,
    );
  });

  it('третий выбор заменяет первый: сравнение обновляется на B vs C', () => {
    const { container } = render(<StrengthCyclesGuideCard />);
    const pick = (id: string) => entryEl(container, id).querySelector('[data-ss="cycle-pick"]') as HTMLButtonElement;

    fireEvent.click(pick('ss-ta-general-8'));
    fireEvent.click(pick('ss-ta-peak-4'));
    fireEvent.click(pick('ss-sm-press-6'));

    expect(pick('ss-ta-general-8').getAttribute('aria-pressed')).toBe('false');
    expect(pick('ss-ta-peak-4').getAttribute('aria-pressed')).toBe('true');
    expect(pick('ss-sm-press-6').getAttribute('aria-pressed')).toBe('true');

    const compare = container.querySelector('[data-ss="cycles-compare"]') as HTMLElement | null;
    expect(compare).toBeTruthy();
    const cmp = compareCyclesGuide('ss-ta-peak-4', 'ss-sm-press-6')!;
    expect(textOf(compare)).toContain(cmp.a.title);
    expect(textOf(compare)).toContain(cmp.b.title);
    const weeksRow = compare!.querySelector('[data-ss="compare-row"][data-metric="weeks"]') as HTMLElement;
    expect(textOf(weeksRow.querySelector('[data-ss="compare-a"]'))).toBe('4');
    expect(textOf(weeksRow.querySelector('[data-ss="compare-b"]'))).toBe('6');
    expect(textOf(weeksRow.querySelector('[data-ss="compare-delta"]'))).toBe('+2');
  });
});

describe('StrengthCyclesGuideCard: APK-контракт', () => {
  it('kit-контролы ≥44px, type=button, без нативных селектов/чекбоксов/диалогов/clipboard', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/type=\{\s*["']checkbox["']\s*\}/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/setAttribute\(\s*['"]download['"]/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);

    const { container } = render(<StrengthCyclesGuideCard />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();

    fireEvent.click(entryEl(container, 'ss-ta-general-8').querySelector('[data-ss="cycle-pick"]') as HTMLButtonElement);
    fireEvent.click(entryEl(container, 'ss-ta-peak-4').querySelector('[data-ss="cycle-pick"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="cycles-compare-clear"]')).toBeTruthy();

    const controls = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(controls.length).toBeGreaterThan(20);
    for (const el of controls) {
      const label = el.getAttribute('aria-label') || textOf(el).slice(0, 40);
      expect(parseFloat(el.style.minHeight || '0'), `tap target ${el.tagName} ${label}`).toBeGreaterThanOrEqual(44);
      if (el.tagName === 'BUTTON') {
        expect(el.getAttribute('type'), `type=button ${label}`).toBe('button');
      }
    }
  });
});

describe('StrengthCyclesGuideCard: честное копирование', () => {
  it('кнопка copy у каждой записи: resolve → «Скопировано: …», reject → ошибка буфера; ≥44px, type=button', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard({ writeText });
      const { container } = render(<StrengthCyclesGuideCard />);
      const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="cycles-guide-copy"]'));
      expect(buttons.length).toBe(CYCLES_GUIDE.length);
      for (const b of buttons) {
        expect(b.getAttribute('type'), b.getAttribute('data-copy-id') || '').toBe('button');
        expect(parseFloat(b.style.minHeight), b.getAttribute('data-copy-id') || '').toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-label') || '').toMatch(/^Скопировать: /);
      }

      const general = getCyclesGuide('ss-ta-general-8')!;
      const entry = entryEl(container, 'ss-ta-general-8');
      const btn = entry.querySelector('[data-ss="cycles-guide-copy"]') as HTMLButtonElement;
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('data-copy-id')).toBe('ss-ta-general-8');
      expect(btn.getAttribute('aria-label')).toBe(`Скопировать: ${general.title}`);
      fireEvent.click(btn);
      await waitFor(() => {
        const st = container.querySelector('[data-ss="cycles-guide-copy-status"]');
        expect(st?.textContent).toBe(`Скопировано: ${general.title}`);
      });
      expect(writeText).toHaveBeenCalledTimes(1);
      const copied = String(writeText.mock.calls[0][0]);
      expect(copied).toContain(general.title);
      expect(copied).toContain(general.id);
      expect(copied).toContain('Режим: ТА');
      expect(copied).toContain(general.sourceLine);
      const okStatus = container.querySelector('[data-ss="cycles-guide-copy-status"]') as HTMLElement;
      expect(okStatus.getAttribute('role')).toBe('status');
      expect(okStatus.getAttribute('aria-live')).toBe('polite');
      expect(okStatus.getAttribute('data-copy-ok')).toBe('ok');

      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      fireEvent.click(btn);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="cycles-guide-copy-status"]')?.textContent).toBe(
          'Не удалось скопировать — буфер недоступен',
        );
      });
      const failStatus = container.querySelector('[data-ss="cycles-guide-copy-status"]') as HTMLElement;
      expect(failStatus.getAttribute('data-copy-ok')).toBe('fail');
      expect(failStatus.getAttribute('role')).toBe('status');
    } finally {
      restoreClipboard(orig);
    }
  });
});
