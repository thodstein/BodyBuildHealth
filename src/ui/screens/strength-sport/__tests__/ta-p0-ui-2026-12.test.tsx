/**
 * ta-p0-ui-2026-12.test.tsx — P0 UI-гейты конструктора ТА/стронга (docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §5.1):
 *  P0-2: «☁ В облако» показывает честный статус синка (очередь / недоступно), а не безусловное «запущена».
 *  P0-3: баннер демо-ПМ (usedPlaceholderWorkMax) + подтверждение перед печатью/экспортом в конструкторе и PlanView.
 *  P0-4: весогонка из UI → weightCutKg/weightCutProtocolSS в снимке плана, предупреждения/дисклеймер,
 *        мёртвый ключ he_strength_weightcut_payload удалён, нутрициолог-пейлоад получает контекст.
 *  P0-6: «✦ Сезон 2 пика» только для стронга; в handleBuildSeason ранний guard по mode.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';

const { syncToCloudMock } = vi.hoisted(() => ({ syncToCloudMock: vi.fn() }));

vi.mock('../../../../engines/strength-sport/strength-sport-storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/strength-sport/strength-sport-storage')>();
  return { ...actual, syncStrengthSportToCloud: syncToCloudMock };
});

const PLAN_KEY = 'he_strength_sport_plan_v1';
const originalOpen = window.open;

beforeEach(() => {
  localStorage.clear();
  syncToCloudMock.mockReset();
  syncToCloudMock.mockResolvedValue({ status: 'unavailable', reason: 'no-account' });
});

afterEach(() => {
  window.open = originalOpen;
  vi.restoreAllMocks();
});

function makePlan(mode: 'weightlifting' | 'strongman' | 'hybrid' = 'weightlifting'): any {
  return buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    bodyweight: 80,
    sex: 'male',
    workMax: {
      backSquat: 140,
      deadlift: 180,
      snatch: 80,
      cleanJerk: 100,
      frontSquat: 120,
      overheadPress: 70,
      yokeWalk: 220,
      farmersWalk: 150,
      atlasStone: 110,
    },
  } as any) as any;
}

function stepBtn(container: HTMLElement, id: string): HTMLButtonElement | null {
  return container.querySelector(`[data-ss="steps"] button[data-step="${id}"]`) as HTMLButtonElement | null;
}

async function openExport(container: HTMLElement) {
  await waitFor(
    () => {
      const b = stepBtn(container, 'export');
      expect(b).toBeTruthy();
      expect(b!.disabled).toBe(false);
    },
    { timeout: 5000 },
  );
  fireEvent.click(stepBtn(container, 'export')!);
  await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
}

async function openPlan(container: HTMLElement) {
  await waitFor(
    () => {
      const b = stepBtn(container, 'plan');
      expect(b).toBeTruthy();
      expect(b!.disabled).toBe(false);
    },
    { timeout: 5000 },
  );
  fireEvent.click(stepBtn(container, 'plan')!);
  await screen.findByText('Сводка плана', {}, { timeout: 10000 });
}

describe('P0-2: «☁ В облако» — честный статус синка', () => {
  it('unavailable → «недоступно» (+причина not-configured), queued → «очередь»', async () => {
    localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('weightlifting')));
    const { container } = render(<StrengthSportConstructor />);
    await openExport(container);

    const cloudBtn = screen.getByText(/В облако/);
    fireEvent.click(cloudBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toMatch(/Облако недоступно/i),
    );
    expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toMatch(/Telegram|привяжите/i);
    expect(syncToCloudMock).toHaveBeenCalledTimes(1);

    syncToCloudMock.mockResolvedValue({ status: 'unavailable', reason: 'not-configured' });
    fireEvent.click(cloudBtn);
    await waitFor(() => expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toMatch(/не настроено/i));

    syncToCloudMock.mockResolvedValue({ status: 'queued' });
    fireEvent.click(cloudBtn);
    await waitFor(() =>
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toMatch(/очередь|Поставлено/i),
    );
    expect(container.querySelector('[data-ss="msg"]')?.textContent || '').not.toMatch(/недоступно/i);
    expect(syncToCloudMock).toHaveBeenCalledTimes(3);
  });
});

describe('P0-3: демо-ПМ — баннер и подтверждение печати/экспорта', () => {
  it('экспорт: устаревшее поле при полном ПМ — баннера нет; неполный workMax — баннер, кнопки (вкл. пакет тренеру) disabled до ChipToggle', async () => {
    // Полный workMax + устаревшее usedPlaceholderWorkMax: список считается по фактическим упражнениям.
    const stale = makePlan('weightlifting');
    stale.usedPlaceholderWorkMax = ['snatch'];
    localStorage.setItem(PLAN_KEY, JSON.stringify(stale));
    const staleRender = render(<StrengthSportConstructor />);
    await openExport(staleRender.container);
    expect(staleRender.container.querySelector('[data-ss="demo-banner"]')).toBeNull();
    const staleCoach = staleRender.container.querySelector('[data-ss="export-coach"]') as HTMLButtonElement;
    expect(staleCoach).toBeTruthy();
    expect(staleCoach.disabled).toBe(false);
    expect((screen.getByRole('button', { name: /🖨 Печать/ }) as HTMLButtonElement).disabled).toBe(false);
    staleRender.unmount();

    // Поле пустое, но workMax без рывка → баннер по фактическим упражнениям.
    localStorage.clear();
    const plan = makePlan('weightlifting');
    delete (plan as any).usedPlaceholderWorkMax;
    delete (plan as any).workMax.snatch;
    if ((plan as any).inputSnapshot?.workMax) delete (plan as any).inputSnapshot.workMax.snatch;
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));

    const openSpy = vi.fn(() => ({
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
    }));
    window.open = openSpy as any;

    const second = render(<StrengthSportConstructor />);
    await openExport(second.container);

    const banner = second.container.querySelector('[data-ss="demo-banner"]');
    expect(banner).toBeTruthy();
    expect(banner!.textContent).toContain('Демо-веса');
    expect(banner!.textContent).toContain('snatch');

    const printBtn = screen.getByRole('button', { name: /🖨 Печать/ }) as HTMLButtonElement;
    const progBtn = screen.getByRole('button', { name: /В программу/ }) as HTMLButtonElement;
    const coachBtn = second.container.querySelector('[data-ss="export-coach"]') as HTMLButtonElement;
    expect(coachBtn).toBeTruthy();
    expect(printBtn.disabled).toBe(true);
    expect(progBtn.disabled).toBe(true);
    expect(coachBtn.disabled).toBe(true);
    expect(printBtn.getAttribute('title')).toMatch(/Подтвердите демо-веса/);
    expect(progBtn.getAttribute('title')).toMatch(/Подтвердите демо-веса/);
    expect(coachBtn.getAttribute('title')).toMatch(/Подтвердите демо-веса/);

    fireEvent.click(printBtn);
    fireEvent.click(progBtn);
    fireEvent.click(coachBtn);
    expect(openSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Понимаю, что план на демо-весах/ }));
    await waitFor(() => expect(printBtn.disabled).toBe(false));
    expect(progBtn.disabled).toBe(false);
    expect(coachBtn.disabled).toBe(false);
    fireEvent.click(printBtn);
    expect(openSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(coachBtn);
    expect(openSpy).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(second.container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('Пакет тренеру'),
    );
    second.unmount();
  }, 30000);

  it('PlanView: баннер по фактическим ПМ (поле устарело → нет; workMax без рывка → есть) и подтверждение', async () => {
    const stale = makePlan('weightlifting');
    stale.usedPlaceholderWorkMax = ['snatch'];
    localStorage.setItem(PLAN_KEY, JSON.stringify(stale));
    const staleView = render(<StrengthSportConstructor />);
    await openPlan(staleView.container);
    expect(staleView.container.querySelector('[data-ss="demo-banner"]')).toBeNull();
    staleView.unmount();

    localStorage.clear();
    const plan = makePlan('weightlifting');
    delete (plan as any).usedPlaceholderWorkMax;
    delete (plan as any).workMax.snatch;
    if ((plan as any).inputSnapshot?.workMax) delete (plan as any).inputSnapshot.workMax.snatch;
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));

    const { container } = render(<StrengthSportConstructor />);
    await openPlan(container);

    const banner = container.querySelector('[data-ss="demo-banner"]');
    expect(banner).toBeTruthy();
    expect(banner!.textContent).toContain('Демо-веса');
    expect(banner!.textContent).toContain('snatch');

    const exportTitle = screen.getByText('Экспорт и шаринг');
    const exportSection = exportTitle.closest('section') as HTMLElement | null;
    expect(exportSection).toBeTruthy();
    const head = exportSection!.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
    if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);

    const printBtn = within(exportSection!).getByRole('button', { name: /🖨 Печать/ }) as HTMLButtonElement;
    const progBtn = within(exportSection!).getByRole('button', { name: /В программу/ }) as HTMLButtonElement;
    expect(printBtn.disabled).toBe(true);
    expect(progBtn.disabled).toBe(true);

    fireEvent.click(within(exportSection!).getByRole('button', { name: /Понимаю, что план на демо-весах/ }));
    await waitFor(() => expect(printBtn.disabled).toBe(false));
    expect(progBtn.disabled).toBe(false);
  }, 30000);
});

describe('P0-4: весогонка в UI конструктора', () => {
  it('ввод 4 кг → weightCutProtocolSS.weighInType=same_day_2h, без мёртвого ключа, с предупреждениями и дисклеймером', async () => {
    const { container, unmount } = render(<StrengthSportConstructor />);
    fireEvent.click(screen.getByText(/Далее → 2 Атлет/));

    const wcInput = (await screen.findByLabelText('Весогонка: целевая потеря, кг')) as HTMLInputElement;
    fireEvent.change(wcInput, { target: { value: '4' } });
    expect(wcInput.value).toBe('4');
    expect(container.textContent).toContain('Взвешивание за 2 ч до старта (IWF TCRR 2025)');
    expect(container.textContent).toContain('Цель: ~76');

    fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
    fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
    fireEvent.click(screen.getByText(/Собрать план/));

    await waitFor(
      () => {
        const raw = localStorage.getItem(PLAN_KEY);
        expect(raw).toBeTruthy();
        const saved = JSON.parse(raw!);
        expect(saved.inputSnapshot?.weightCutKg).toBe(4);
        expect(saved.inputSnapshot?.weightCutProtocolSS?.weighInType).toBe('same_day_2h');
      },
      { timeout: 15000 },
    );
    await screen.findByText('Сводка плана', {}, { timeout: 15000 });

    expect(localStorage.getItem('he_strength_weightcut_payload')).toBeNull();
    const nut = JSON.parse(localStorage.getItem('he_strength_nutrition_payload') || '{}');
    expect(nut.weightCutKg).toBe(4);
    expect(nut.weighInType).toBe('same_day_2h');

    const proto = container.querySelector('[data-ss="weight-cut-protocol"]');
    expect(proto).toBeTruthy();
    expect(proto!.textContent || '').toContain('2 ч');
    expect(proto!.textContent || '').toMatch(/не медицинская рекомендация/i);
    expect(proto!.textContent || '').toMatch(/Same-day >3кг/);

    // Значение восстанавливается из снимка плана после ремаунта
    unmount();
    const second = render(<StrengthSportConstructor />);
    // Волна 5: шаг переживает remount (черновик → «5 План»), открываем «2 Атлет» пилюлей.
    await waitFor(() => {
      const b = stepBtn(second.container, 'athlete');
      expect(b).toBeTruthy();
      expect(b!.disabled).toBe(false);
    });
    fireEvent.click(stepBtn(second.container, 'athlete')!);
    const restored = (await screen.findByLabelText('Весогонка: целевая потеря, кг')) as HTMLInputElement;
    expect(restored.value).toBe('4');
  }, 30000);
});

describe('P0-6: «Сезон 2 пика» — только стронг', () => {
  it('ТА-план: кнопки нет (подсказка про год/сезон); стронг-план: кнопка есть', async () => {
    localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('weightlifting')));
    const first = render(<StrengthSportConstructor />);
    await openExport(first.container);
    expect(screen.queryByRole('button', { name: /Сезон 2 пика/ })).toBeNull();
    expect(first.container.querySelector('[data-ss="season-hint"]')?.textContent || '').toContain('Два пика');
    expect(first.container.querySelector('[data-ss="season-hint-flow"]')?.textContent || '').toContain('Сезон 2 пика');
    first.unmount();

    localStorage.clear();
    localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('strongman')));
    const second = render(<StrengthSportConstructor />);
    await openExport(second.container);
    expect(screen.getByRole('button', { name: /Сезон 2 пика/ })).toBeTruthy();
  }, 30000);

  it('source-guard: handleBuildSeason проверяет mode !== strongman до сборки p2', () => {
    // Сезонный контроллер вынесен в strength-sport-season-controller.ts.
    const src = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/strength-sport/strength-sport-season-controller.ts'),
      'utf8',
    );
    const start = src.indexOf('const handleBuildSeason');
    expect(start).toBeGreaterThan(-1);
    const end = src.indexOf('const handleBuildAnnualFromCycles', start);
    const body = src.slice(start, end > start ? end : undefined);
    const guardAt = body.search(/mode\s*!==\s*'strongman'/);
    const p2At = body.indexOf('const p2');
    expect(guardAt).toBeGreaterThan(-1);
    expect(p2At).toBeGreaterThan(guardAt);
  });
});
