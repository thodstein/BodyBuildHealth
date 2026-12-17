/**
 * ss-e2e-strongman-contest-annual-2026-12.test.tsx — сквозные e2e-сценарии:
 * стронг-контест (пресет → вес ивента → план → печать HTML) и интеракции
 * годового плана в UI (год из циклов → карточка блоков → перемещение ▶ → ремаунт).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { loadAnnualSS } from '../../../../engines/strength-sport/strength-sport-annual';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';
import { CONTEST_PRESETS } from '../../../../engines/strength-sport/strength-sport-contest.types';

const USS = CONTEST_PRESETS.uss_105;

let originalOpen: typeof window.open;

beforeEach(() => {
  localStorage.clear();
  originalOpen = window.open;
});

afterEach(() => {
  window.open = originalOpen;
  vi.restoreAllMocks();
});

function goToSplit() {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
}

async function switchModeToStrongman() {
  fireEvent.click(screen.getByLabelText('Режим'));
  const modeDialog = await screen.findByRole('dialog', { name: 'Режим' });
  fireEvent.click(within(modeDialog).getByText(/Стронг/));
}

async function pickUssPreset(container: HTMLElement): Promise<HTMLElement> {
  const head = screen.getByRole('button', { name: /Контест — пакет ивентов/ });
  expect(head.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(head);
  expect(head.getAttribute('aria-expanded')).toBe('true');

  const presets = container.querySelector('[data-ss="presets"]') as HTMLElement | null;
  expect(presets).toBeTruthy();
  fireEvent.click(within(presets!).getByRole('button', { name: USS.name! }));

  return waitFor(() => {
    const el = container.querySelector('[data-ss="contest"]') as HTMLElement | null;
    expect(el).toBeTruthy();
    return el!;
  });
}

async function buildStrongmanContestPlan(opts?: { firstWeight?: number }) {
  const view = render(<StrengthSportConstructor />);
  const { container } = view;
  await switchModeToStrongman();
  goToSplit();
  const contestEl = await pickUssPreset(container);

  if (opts?.firstWeight != null) {
    const weightInput = contestEl.querySelector('input[placeholder="кг"]') as HTMLInputElement | null;
    expect(weightInput).toBeTruthy();
    fireEvent.change(weightInput!, { target: { value: String(opts.firstWeight) } });
    const updated = contestEl.querySelector('input[placeholder="кг"]') as HTMLInputElement;
    expect(updated.value).toBe(String(opts.firstWeight));
  }

  fireEvent.click(screen.getByText(/Собрать план/));
  await screen.findByText('Сводка плана', {}, { timeout: 15000 });
  await waitFor(() => expect(loadStrengthSportPlan()?.mode).toBe('strongman'), { timeout: 15000 });
  return view;
}

async function buildCyclePlan() {
  const view = render(<StrengthSportConstructor />);
  const { container } = view;
  goToSplit();
  fireEvent.click(screen.getByLabelText('Цикл'));
  const dialog = await screen.findByRole('dialog', { name: 'Цикл' });
  fireEvent.click(within(dialog).getByText(/общая база/));
  await waitFor(() => expect(container.textContent).toContain('Дословно'), { timeout: 5000 });
  fireEvent.click(screen.getByText(/Собрать план/));
  await waitFor(() => expect(loadStrengthSportPlan()?.patternId).toBe('cycle:ss-ta-general-8'), {
    timeout: 15000,
  });
  await screen.findByText('Сводка плана', {}, { timeout: 15000 });
  return view;
}

async function buildYearFromCycles() {
  const view = await buildCyclePlan();
  const { container } = view;
  const yearBtn = await screen.findByText(/📚 Год из циклов \(/, {}, { timeout: 5000 });
  fireEvent.click(yearBtn);
  await waitFor(() => expect(container.textContent).toContain('Год из циклов:'), { timeout: 10000 });
  await waitFor(
    () => {
      const annual = loadAnnualSS();
      expect(annual).toBeTruthy();
      expect(annual!.blocks.length).toBeGreaterThanOrEqual(2);
    },
    { timeout: 10000 },
  );
  return view;
}

function annualCardFor(title: string): HTMLElement {
  const titleEl = screen.getByText(title);
  const card = titleEl.closest('section') as HTMLElement | null;
  expect(card, `карточка «${title}»`).toBeTruthy();
  return card!;
}

function annualChipTexts(card: HTMLElement): string[] {
  return Array.from(card.querySelectorAll('span'))
    .map((el) => (el.textContent || '').trim())
    .filter((t) => t.startsWith('Нед ') && t.includes('×'));
}

function cycleMark(block: any): string {
  return String(block?.plan?.inputSnapshot?.cycleId || '').replace(/^ss-/, '');
}

describe('Стронг e2e: контест-пресет → план → печать', () => {
  it('пресет контеста попадает в сохранённый план, UI показывает стронг-карточки', async () => {
    const { container } = await buildStrongmanContestPlan();

    const plan = loadStrengthSportPlan();
    expect(plan).toBeTruthy();
    expect(plan!.mode).toBe('strongman');
    const snap = plan!.inputSnapshot as any;
    expect(snap.contest).toBeTruthy();
    expect(snap.contest.name).toBe(USS.name);
    expect(snap.contest.events.length).toBeGreaterThanOrEqual(2);
    expect(snap.contest.events.map((e: any) => e.id)).toEqual(USS.events.map((e) => e.id));

    // UI плана: стронг-карточки попыток и контест-пакет
    const smCard = container.querySelector('[data-ss="sm-event-plans"]') as HTMLElement | null;
    expect(smCard).toBeTruthy();
    expect(container.textContent).toContain('Попытки стронг + Medley');
    expect(container.textContent).toContain('Контест-пакет');
    const smText = smCard!.textContent || '';
    for (const label of ['Лог-пресс', 'Йок', 'Фермер', 'Атлас-камень']) {
      expect(smText, label).toContain(label);
    }
    expect(smText).toContain('Medley');
  }, 30000);

  it('в [data-ss="contest"] показаны ивенты пресета (≥2) и их можно редактировать', async () => {
    const view = render(<StrengthSportConstructor />);
    const { container } = view;
    await switchModeToStrongman();
    goToSplit();
    const contestEl = await pickUssPreset(container);

    expect(contestEl.textContent).toContain(`${USS.name} · ${USS.events.length}`);
    const weightInputs = contestEl.querySelectorAll('input[placeholder="кг"]');
    expect(weightInputs.length).toBeGreaterThanOrEqual(2);
    for (const label of ['Лог-пресс', 'Йок', 'Фермер', 'Атлас-камень']) {
      expect(contestEl.textContent, label).toContain(label);
    }
    const firstWeight = weightInputs[0] as HTMLInputElement;
    fireEvent.change(firstWeight, { target: { value: '120' } });
    expect(firstWeight.value).toBe('120');
  }, 30000);

  it('вес ивента из контеста сохраняется в план и отражается в UI без падения', async () => {
    const { container } = await buildStrongmanContestPlan({ firstWeight: 120 });

    const plan = loadStrengthSportPlan();
    expect(plan).toBeTruthy();
    const contest = (plan!.inputSnapshot as any).contest;
    expect(contest.events[0].id).toBe('log_press');
    expect(contest.events[0].weight).toBe(120);

    // Сводка и контест-пакет отрисованы, изменённый вес виден в карточке пакета
    expect(container.textContent).toContain('Сводка плана');
    const contestSection = screen.getByText('Контест-пакет').closest('section') as HTMLElement | null;
    expect(contestSection).toBeTruthy();
    expect(contestSection!.textContent).toContain('120кг');
  }, 30000);

  it('печать плана с контестом: попытки по ивентам, методика, why, контест в HTML', async () => {
    const { container } = await buildStrongmanContestPlan();

    const exportPill = container.querySelector('[data-step="export"]') as HTMLButtonElement | null;
    expect(exportPill).toBeTruthy();
    fireEvent.click(exportPill!);
    await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });

    let writtenHtml = '';
    const write = vi.fn((s: string) => {
      writtenHtml += s;
    });
    const close = vi.fn();
    const print = vi.fn();
    window.open = vi.fn(() => ({ document: { write, close }, print }) as any) as any;

    const printBtn = screen.getAllByRole('button', { name: /🖨 Печать/ })[0];
    fireEvent.click(printBtn);

    await waitFor(() => expect(write).toHaveBeenCalled(), { timeout: 5000 });
    expect(window.open).toHaveBeenCalledWith('', '_blank');
    expect(close).toHaveBeenCalled();
    expect(print).toHaveBeenCalled();

    expect(writtenHtml).toContain('Стронг: попытки по ивентам');
    expect(writtenHtml).toContain('Методика тренинга');
    expect(writtenHtml).toContain('Зачем в плане');
    expect(writtenHtml).toContain('Контест:');
    expect(writtenHtml).toContain('log_press + yoke_walk');
    const escapedName = USS.name!.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    expect(writtenHtml).toContain(escapedName);
  }, 30000);
});

describe('ТА e2e: год из циклов → блоки в UI и перемещение', () => {
  it('«Год из циклов» пишет ≥2 блока, карточка «Годовой план» показывает недели и режим', async () => {
    await buildYearFromCycles();

    const annual = loadAnnualSS();
    expect(annual).toBeTruthy();
    expect(annual!.blocks.length).toBeGreaterThanOrEqual(2);

    const raw = JSON.parse(localStorage.getItem('he_strength_annual_v1') || 'null');
    expect(raw).toBeTruthy();
    expect(raw.totalWeeks).toBe(annual!.totalWeeks);
    expect(raw.blocks.length).toBe(annual!.blocks.length);

    const card = annualCardFor('Годовой план');
    const cardText = card.textContent || '';
    expect(cardText).toContain(`${annual!.totalWeeks} нед`);

    const chips = annualChipTexts(card);
    for (const b of annual!.blocks) {
      const prefix = `Нед ${b.startWeek}-${b.startWeek + b.weeks - 1}:`;
      const chip = chips.find((t) => t.startsWith(prefix));
      expect(chip, `чип блока ${b.id}`).toBeTruthy();
      expect(chip!).toContain(`Тяжёлая атлетика ×${b.weeks}`);
    }
    expect(within(card).getAllByRole('button', { name: /Переместить блок \d+ позже/ }).length).toBe(
      annual!.blocks.length,
    );
  }, 30000);

  it('перемещение блока года ▶ меняет порядок в localStorage, UI и переживает ремаунт', async () => {
    const { container, unmount } = await buildYearFromCycles();

    const before = loadAnnualSS();
    expect(before).toBeTruthy();
    expect(before!.blocks.length).toBeGreaterThanOrEqual(2);
    const oldFirst = before!.blocks[0];
    const oldSecond = before!.blocks[1];
    expect(cycleMark(oldFirst)).not.toBe('');
    expect(cycleMark(oldSecond)).not.toBe('');
    expect(cycleMark(oldFirst)).not.toBe(cycleMark(oldSecond));

    const card = annualCardFor('Годовой план');
    const head = within(card).getByRole('button', { name: /Годовой план/ });
    if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');

    const rightBtns = within(card).getAllByRole('button', { name: /Переместить блок \d+ позже/ });
    expect(rightBtns.length).toBe(before!.blocks.length);
    expect((rightBtns[0] as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(rightBtns[0]);

    // Сообщение о перемещении (doMsg в PlanView)
    expect(container.textContent).toContain('▶ блок 1 → 2');

    await waitFor(
      () => {
        const after = loadAnnualSS()!;
        expect(after.blocks.length).toBe(before!.blocks.length);
        expect(after.blocks[0].id).toBe(oldSecond.id);
        expect(after.blocks[1].id).toBe(oldFirst.id);
        expect(after.blocks[0].startWeek).toBe(1);
        expect(after.blocks[1].startWeek).toBe(1 + after.blocks[0].weeks);
        expect(after.totalWeeks).toBe(before!.totalWeeks);
      },
      { timeout: 5000 },
    );

    // UI: чипы блоков переставились в том же порядке
    const chipsAfter = annualChipTexts(card);
    expect(chipsAfter[0]).toContain(cycleMark(oldSecond));
    expect(chipsAfter[1]).toContain(cycleMark(oldFirst));

    // Ремаунт: порядок года восстановлен из персиста
    unmount();
    const second = render(<StrengthSportConstructor />);
    const planPill = second.container.querySelector('[data-step="plan"]') as HTMLElement | null;
    expect(planPill).toBeTruthy();
    fireEvent.click(planPill!);
    await screen.findByText('Сводка плана', {}, { timeout: 15000 });

    const restored = loadAnnualSS();
    expect(restored).toBeTruthy();
    expect(restored!.blocks[0].id).toBe(oldSecond.id);
    expect(restored!.blocks[1].id).toBe(oldFirst.id);

    const restoredCard = annualCardFor('Годовой план');
    const chipsRestored = annualChipTexts(restoredCard);
    expect(chipsRestored[0]).toContain(cycleMark(oldSecond));
    expect(chipsRestored[1]).toContain(cycleMark(oldFirst));
  }, 30000);
});
