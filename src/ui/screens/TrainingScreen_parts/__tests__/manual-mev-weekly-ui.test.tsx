/**
 * manual-mev-weekly-ui.test.tsx — карточка недельного протокола личного MEV (RP-сигналы)
 * в ручном редакторе:
 *  - пустое состояние: stateless при рендере (ключ не пишется), свёрнута, population,
 *    reset disabled, кнопки 44px/aria-label, нет select/checkbox;
 *  - start: протокол на 10 мышц со стартом MEV−2, weeks=0, in-progress, onChanged 1 раз;
 *    повторный start поверх — замена (новый id, weeks=0, предупреждение над кнопкой);
 *  - record: дефолтный сигнал без деградации → неделя 1, in-progress, info, onChanged;
 *    деградация 2 недели подряд → авто-фиксация (resolvedAt, userMevByMuscle = start,
 *    calibrated, бейджи «Грудь: N», статус ok);
 *  - finish без недель → MEV = start = MEV−2, статус с оговоркой; finish после недели → start+1;
 *  - reset после start/finish → подтверждение в ConfirmDialog → ключ удалён, population, бейджи
 *    исчезли, info, onChanged; отмена/Escape ничего не меняют;
 *  - повторный start поверх существующей калибровки подтверждается диалогом;
 *  - ошибки storage (quota/security, в т.ч. отказ записи и чтения) — error-статус, без
 *    onChanged, существующая калибровка/бейджи не скрываются; «не удалось подтвердить»
 *    вместо ложных «не применена» / «используется сохранённая»;
 *  - внешняя синхронизация (focus, storage, visibilitychange, refreshKey, кастомное
 *    событие manual-mev-calibration-changed между соседними карточками) — без onChanged;
 *  - карточка не занимает селекторы дневниковой MevCalibrationCard (data-manual-mev-*).
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MevWeeklyProtocolCard } from '../MevWeeklyProtocolCard';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import {
  allCalibrationMuscles,
  buildMEVCalibration,
  clearMEVCalibration,
  isMEVCalibrationComplete,
  loadMEVCalibration,
  resolveMEVAfterCalibration,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../../../engines/bb/bb-mev-calibration.engine';
import { getVolumeLandmarks } from '../../../../engines/volume-landmarks.engine';

const MEV_KEY = 'he_bb_mev_calibration';
const LOG_KEY = 'he_workout_log_v2';

beforeEach(() => {
  localStorage.removeItem(MEV_KEY);
  localStorage.removeItem(LOG_KEY);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.removeItem(MEV_KEY);
  localStorage.removeItem(LOG_KEY);
});

function expand(container: HTMLElement) {
  const toggle = container.querySelector('[data-manual-mev-weekly-toggle]') as HTMLButtonElement;
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
}

function startBtn(container: HTMLElement) {
  return container.querySelector('[data-manual-mev-weekly-start]') as HTMLButtonElement | null;
}

function recordBtn(container: HTMLElement) {
  return container.querySelector('[data-manual-mev-weekly-record]') as HTMLButtonElement;
}

function finishBtn(container: HTMLElement) {
  return container.querySelector('[data-manual-mev-weekly-finish]') as HTMLButtonElement;
}

function resetBtn(container: HTMLElement) {
  return container.querySelector('[data-manual-mev-weekly-reset]') as HTMLButtonElement;
}

function slider(container: HTMLElement, key: 'pump' | 'soreness' | 'performance') {
  return container.querySelector(`[data-manual-mev-weekly-slider="${key}"]`) as HTMLInputElement;
}

function renderCard(props: React.ComponentProps<typeof MevWeeklyProtocolCard>) {
  return render(
    <ConfirmDialogProvider>
      <MevWeeklyProtocolCard {...props} />
    </ConfirmDialogProvider>,
  );
}

async function openConfirmDialog(btn: HTMLButtonElement | null): Promise<HTMLElement> {
  fireEvent.click(btn as HTMLButtonElement);
  return screen.findByRole('dialog');
}

async function confirmAction(btn: HTMLButtonElement | null, confirmLabel: string): Promise<HTMLElement> {
  const dialog = await openConfirmDialog(btn);
  fireEvent.click(within(dialog).getByRole('button', { name: confirmLabel }));
  return dialog;
}

function makeCompleteCal(id = 'mev-external', chestMev = 5): MEVCalibration {
  return {
    id,
    level: 'intermediate',
    startedAt: '2026-01-01T00:00:00.000Z',
    startSetsByMuscle: { chest: 6, back: 8 },
    weeks: [],
    resolvedAt: '2026-01-08T00:00:00.000Z',
    userMevByMuscle: { chest: chestMev, back: 9 },
  };
}

function expectLegacySelectorsUnused(container: HTMLElement) {
  expect(container.querySelectorAll('[data-manual-mev-calibration]').length).toBe(0);
  expect(container.querySelectorAll('[data-manual-mev-badge]').length).toBe(0);
  expect(container.querySelectorAll('[data-manual-mev-calibrate]').length).toBe(0);
  expect(container.querySelectorAll('[data-manual-mev-reset]').length).toBe(0);
  expect(container.querySelectorAll('[data-manual-mev-state]').length).toBe(0);
  expect(container.querySelectorAll('[data-manual-mev-status]').length).toBe(0);
}

function expectAllButtons44(container: HTMLElement) {
  for (const btn of Array.from(container.querySelectorAll('button'))) {
    expect(btn.style.minHeight).toBe('44px');
    expect(btn.getAttribute('aria-label')).toBeTruthy();
    expect(btn.getAttribute('type')).toBe('button');
  }
}

describe('MevWeeklyProtocolCard — пустое состояние и доступность', () => {
  it('stateless при рендере: population, свёрнута, reset disabled, start 44px/aria-label, нет select/checkbox', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });

    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    const card = container.querySelector('[data-manual-mev-weekly]') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.getAttribute('aria-label')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-state="population"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBe(0);
    expectLegacySelectorsUnused(container);

    const toggle = container.querySelector('[data-manual-mev-weekly-toggle]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.style.minHeight).toBe('44px');
    expect(toggle.getAttribute('aria-label')).toBeTruthy();
    // Свёрнута по умолчанию — содержимое не рендерится до клика.
    expect(startBtn(container)).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const start = startBtn(container);
    expect(start).toBeTruthy();
    expect(start!.textContent).toContain('Запустить калибровку');
    const reset = resetBtn(container);
    expect(reset).toBeTruthy();
    expect(reset.disabled).toBe(true);

    expectAllButtons44(container);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.textContent).toContain('Популяционные MEV/MAV/MRV (протокол не начат)');
    expect(container.textContent).toContain('Протокол RP');
    expect(onChanged).not.toHaveBeenCalled();
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
  });
});

describe('MevWeeklyProtocolCard — запуск протокола', () => {
  it('start: сохраняет протокол (10 мышц, старт MEV−2), in-progress, onChanged 1 раз, событие', () => {
    const onChanged = vi.fn();
    const events: Event[] = [];
    const onEvent = (e: Event) => events.push(e);
    window.addEventListener('manual-mev-calibration-changed', onEvent);
    try {
      const { container } = renderCard({ level: 'intermediate', onChanged });
      expand(container);
      fireEvent.click(startBtn(container)!);

      const cal = loadMEVCalibration();
      expect(cal).not.toBeNull();
      expect(localStorage.getItem(MEV_KEY)).not.toBeNull();
      expect(cal!.level).toBe('intermediate');
      expect(cal!.weeks).toEqual([]);
      expect(isMEVCalibrationComplete(cal)).toBe(false);
      expect(Object.keys(cal!.startSetsByMuscle).sort()).toEqual([...allCalibrationMuscles('intermediate')].sort());
      const tableMev = getVolumeLandmarks('intermediate', 'chest')!.mev;
      expect(cal!.startSetsByMuscle.chest).toBe(Math.max(2, tableMev - 2));
      // intermediate chest mev=8 → старт MEV−2 = 6 (volume-landmarks.engine.ts).
      expect(cal!.startSetsByMuscle.chest).toBe(6);

      expect(container.querySelector('[data-manual-mev-weekly-state="in-progress"]')).toBeTruthy();
      const ok = container.querySelector('[data-manual-mev-weekly-status="ok"]') as HTMLElement;
      expect(ok).toBeTruthy();
      expect(ok.getAttribute('role')).toBe('status');
      expect(ok.textContent).toContain('Протокол запущен');
      expect(ok.textContent).toContain('MEV−2');
      expect(container.textContent).toContain('Калибровка в процессе (нед 0) — пока популяционные ориентиры.');
      expect(onChanged).toHaveBeenCalledTimes(1);
      expect(events.length).toBe(1);
      expect(resetBtn(container).disabled).toBe(false);
      expect(container.querySelector('[data-manual-mev-weekly-record]')).toBeTruthy();
      expect(finishBtn(container)).toBeTruthy();

      // Слайдеры сигнала этой недели: range 0..5 с aria-label и 44px-высотой.
      for (const key of ['pump', 'soreness', 'performance'] as const) {
        const el = slider(container, key);
        expect(el).toBeTruthy();
        expect(el.getAttribute('type')).toBe('range');
        expect(el.getAttribute('min')).toBe('0');
        expect(el.getAttribute('max')).toBe('5');
        expect(el.getAttribute('step')).toBe('1');
        expect(el.getAttribute('aria-label')).toBeTruthy();
        expect(el.style.minHeight).toBe('44px');
      }
      expectAllButtons44(container);
      expect(container.querySelector('select')).toBeNull();
      expect(container.querySelector('input[type="checkbox"]')).toBeNull();
      expectLegacySelectorsUnused(container);
    } finally {
      window.removeEventListener('manual-mev-calibration-changed', onEvent);
    }
  });

  it('повторный start поверх существующей калибровки: подтверждение → честное предупреждение и замена (новый id, weeks=0)', async () => {
    saveMEVCalibration(makeCompleteCal('mev-existing', 5));
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.textContent).toContain(
      'Новый протокол заменит текущую калибровку (включая результат по дневнику)',
    );
    const restart = startBtn(container)!;
    expect(restart).toBeTruthy();
    expect(restart.textContent).toContain('Начать новый протокол');

    const dialog = await openConfirmDialog(restart);
    expect(dialog.textContent).toContain('Начать новый протокол MEV?');
    expect(dialog.textContent).toContain('включая результат по дневнику');
    // До подтверждения старая калибровка на месте.
    expect(loadMEVCalibration()?.id).toBe('mev-existing');
    expect(onChanged).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Начать заново' }));

    await waitFor(() => expect(loadMEVCalibration()?.id).not.toBe('mev-existing'));
    const cal = loadMEVCalibration();
    expect(cal).not.toBeNull();
    expect(cal!.id).not.toBe('mev-existing');
    expect(cal!.weeks).toEqual([]);
    expect(isMEVCalibrationComplete(cal)).toBe(false);
    expect(container.querySelector('[data-manual-mev-weekly-state="in-progress"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBe(0);
    expect(container.querySelector('[data-manual-mev-weekly-status="ok"]')?.textContent).toContain('Протокол запущен');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('отмена/Escape в диалоге нового протокола: старая калибровка не изменена, onChanged не вызван', async () => {
    const existing = makeCompleteCal('mev-restart-cancel', 5);
    saveMEVCalibration(existing);
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');

    // «Отмена»
    const dialog = await openConfirmDialog(startBtn(container));
    expect(dialog.textContent).toContain('Начать новый протокол MEV?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(loadMEVCalibration()).toEqual(existing);
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-status]')).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();

    // Escape
    const dialog2 = await openConfirmDialog(startBtn(container));
    expect(dialog2.textContent).toContain('Начать новый протокол MEV?');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(loadMEVCalibration()).toEqual(existing);
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-status]')).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('MevWeeklyProtocolCard — сигналы недель и авто-фиксация', () => {
  it('запись недели с дефолтным сигналом (без деградации): weeks=1, weekNumber=1, in-progress, onChanged', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    fireEvent.click(startBtn(container)!);
    expect(onChanged).toHaveBeenCalledTimes(1);

    // Дефолт { pump: 4, soreness: 2, performance: 4 } — не деградация.
    expect(slider(container, 'pump').value).toBe('4');
    expect(slider(container, 'soreness').value).toBe('2');
    expect(slider(container, 'performance').value).toBe('4');
    expect(container.querySelector('[data-manual-mev-weekly-degradation]')).toBeNull();

    fireEvent.click(recordBtn(container));

    const cal = loadMEVCalibration()!;
    expect(cal.weeks.length).toBe(1);
    expect(cal.weeks[0].weekNumber).toBe(1);
    expect(cal.weeks[0].completed).toBe(true);
    expect(cal.weeks[0].signal).toEqual({ pump: 4, soreness: 2, performance: 4 });
    expect(isMEVCalibrationComplete(cal)).toBe(false);
    expect(container.querySelector('[data-manual-mev-weekly-state="in-progress"]')).toBeTruthy();
    expect(container.textContent).toContain('нед 1');
    const info = container.querySelector('[data-manual-mev-weekly-status="info"]') as HTMLElement;
    expect(info).toBeTruthy();
    expect(info.getAttribute('role')).toBe('status');
    expect(info.textContent).toContain('Неделя 1 записана');
    expect(info.textContent).toContain('деградация: нет');
    expect(info.textContent).toContain('Всего недель: 1');
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('деградация 2 недели подряд → авто-фиксация: calibrated, бейджи, MEV = start, статус ok', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    fireEvent.click(startBtn(container)!);
    const startChest = buildMEVCalibration('intermediate', allCalibrationMuscles('intermediate')).startSetsByMuscle
      .chest;

    fireEvent.change(slider(container, 'soreness'), { target: { value: '4' } });
    fireEvent.change(slider(container, 'performance'), { target: { value: '2' } });
    expect(slider(container, 'soreness').value).toBe('4');
    expect(slider(container, 'performance').value).toBe('2');
    expect(container.querySelector('[data-manual-mev-weekly-value="soreness"]')?.textContent).toBe('4');
    expect(container.querySelector('[data-manual-mev-weekly-value="performance"]')?.textContent).toBe('2');
    const degradation = container.querySelector('[data-manual-mev-weekly-degradation]') as HTMLElement;
    expect(degradation).toBeTruthy();
    expect(degradation.getAttribute('role')).toBe('alert');
    expect(degradation.textContent).toContain('Сигнал деградации');

    // Неделя 1 с деградацией — ещё in-progress.
    fireEvent.click(recordBtn(container));
    let cal = loadMEVCalibration()!;
    expect(cal.weeks.length).toBe(1);
    expect(cal.weeks[0].weekNumber).toBe(1);
    expect(cal.weeks[0].signal.soreness).toBe(4);
    expect(cal.weeks[0].signal.performance).toBe(2);
    expect(isMEVCalibrationComplete(cal)).toBe(false);
    expect(container.querySelector('[data-manual-mev-weekly-state="in-progress"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBe(0);

    // Неделя 2 с деградацией подряд — движок авто-фиксирует MEV.
    fireEvent.click(recordBtn(container));
    cal = loadMEVCalibration()!;
    expect(cal.weeks.length).toBe(2);
    expect(cal.weeks[1].weekNumber).toBe(2);
    expect(isMEVCalibrationComplete(cal)).toBe(true);
    expect(typeof cal.resolvedAt).toBe('string');
    expect(cal.userMevByMuscle).toBeTruthy();
    // Первая же неделя — деградация → resolveMEVAfterCalibration останавливается сразу: MEV = start.
    const engineCheck = resolveMEVAfterCalibration({ ...cal, resolvedAt: undefined, userMevByMuscle: undefined });
    expect(engineCheck.userMevByMuscle!.chest).toBe(startChest);
    expect(cal.userMevByMuscle!.chest).toBe(startChest);
    expect(cal.userMevByMuscle!.chest).toBe(cal.startSetsByMuscle.chest);

    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    const chestBadge = container.querySelector('[data-manual-mev-weekly-badge="chest"]') as HTMLElement;
    expect(chestBadge).toBeTruthy();
    expect(chestBadge.textContent).toBe(`Грудь: ${startChest}`);
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBeGreaterThan(0);
    expect(container.textContent).toContain('Персональные MEV применяются к оценке объёма/качества ББ');
    const ok = container.querySelector('[data-manual-mev-weekly-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('MEV зафиксирован');
    expect(ok.textContent).toContain('2 недели деградации подряд');
    expect(ok.textContent).toContain('нед: 2');
    // После фиксации сигнальный блок скрыт; старые data-атрибуты не заняты.
    expect(container.querySelector('[data-manual-mev-weekly-slider]')).toBeNull();
    expectLegacySelectorsUnused(container);
    expect(onChanged).toHaveBeenCalledTimes(3); // start + неделя 1 + неделя 2
  });
});

describe('MevWeeklyProtocolCard — фиксация вручную (finish)', () => {
  it('finish без недель: MEV = start = MEV−2, статус с оговоркой, бейджи', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    fireEvent.click(startBtn(container)!);
    fireEvent.click(finishBtn(container));

    const cal = loadMEVCalibration()!;
    expect(isMEVCalibrationComplete(cal)).toBe(true);
    expect(cal.weeks).toEqual([]);
    expect(typeof cal.resolvedAt).toBe('string');
    expect(cal.userMevByMuscle!.chest).toBe(cal.startSetsByMuscle.chest);
    expect(cal.startSetsByMuscle.chest).toBe(getVolumeLandmarks('intermediate', 'chest')!.mev - 2);
    // intermediate chest mev=8 → личный MEV без недель = 6.
    expect(cal.userMevByMuscle!.chest).toBe(6);
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 6');
    expect(container.textContent).toContain('Персональные MEV применяются к оценке объёма/качества ББ');
    const ok = container.querySelector('[data-manual-mev-weekly-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('MEV зафиксирован вручную');
    expect(ok.textContent).toContain('без записанных недель');
    expect(ok.textContent).toContain('MEV−2');
    expect(onChanged).toHaveBeenCalledTimes(2);
    expectLegacySelectorsUnused(container);
  });

  it('finish после недели без деградации: MEV = start + 1, статус «недель: 1»', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    fireEvent.click(startBtn(container)!);
    fireEvent.click(recordBtn(container));
    fireEvent.click(finishBtn(container));

    const cal = loadMEVCalibration()!;
    expect(isMEVCalibrationComplete(cal)).toBe(true);
    expect(cal.userMevByMuscle!.chest).toBe(cal.startSetsByMuscle.chest + 1);
    const ok = container.querySelector('[data-manual-mev-weekly-status="ok"]') as HTMLElement;
    expect(ok.textContent).toContain('MEV зафиксирован вручную (недель: 1)');
    expect(onChanged).toHaveBeenCalledTimes(3);
  });
});

describe('MevWeeklyProtocolCard — сброс', () => {
  it('reset после finish: подтверждение → ключ удалён, population, бейджи исчезли, info, onChanged', async () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    fireEvent.click(startBtn(container)!);
    fireEvent.click(finishBtn(container));
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBeGreaterThan(0);
    expect(resetBtn(container).disabled).toBe(false);

    const dialog = await openConfirmDialog(resetBtn(container));
    expect(dialog.textContent).toContain('Сбросить личный MEV?');
    expect(dialog.textContent).toContain('вернутся популяционные MEV/MAV/MRV');
    // До подтверждения калибровка на месте, reset ещё не отработал.
    expect(loadMEVCalibration()).not.toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(2); // start + finish
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сбросить' }));

    await waitFor(() => expect(loadMEVCalibration()).toBeNull());
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    expect(container.querySelector('[data-manual-mev-weekly-state="population"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBe(0);
    const info = container.querySelector('[data-manual-mev-weekly-status="info"]') as HTMLElement;
    expect(info).toBeTruthy();
    expect(info.getAttribute('role')).toBe('status');
    expect(info.textContent).toContain('Калибровка сброшена');
    expect(info.textContent).toContain('популяционные MEV/MAV/MRV');
    expect(resetBtn(container).disabled).toBe(true);
    expect(onChanged).toHaveBeenCalledTimes(3); // start + finish + reset
  });

  it('reset при cal без недель (после start): подтверждение → удаляет протокол, population, onChanged', async () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    fireEvent.click(startBtn(container)!);
    expect(container.querySelector('[data-manual-mev-weekly-state="in-progress"]')).toBeTruthy();
    expect(resetBtn(container).disabled).toBe(false);

    await confirmAction(resetBtn(container), 'Сбросить');
    await waitFor(() => expect(loadMEVCalibration()).toBeNull());

    expect(container.querySelector('[data-manual-mev-weekly-state="population"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-status="info"]')).toBeTruthy();
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('отмена/Escape в диалоге сброса: калибровка/бейджи/ключ остались, onChanged не вызван, info нет', async () => {
    const existing = makeCompleteCal('mev-reset-cancel', 5);
    saveMEVCalibration(existing);
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();

    // «Отмена»
    const dialog = await openConfirmDialog(resetBtn(container));
    expect(dialog.textContent).toContain('Сбросить личный MEV?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(loadMEVCalibration()).toEqual(existing);
    expect(localStorage.getItem(MEV_KEY)).not.toBeNull();
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-status]')).toBeNull();
    expect(container.querySelector('[data-manual-mev-weekly-status="info"]')).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();

    // Escape
    const dialog2 = await openConfirmDialog(resetBtn(container));
    expect(dialog2.textContent).toContain('Сбросить личный MEV?');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(loadMEVCalibration()).toEqual(existing);
    expect(localStorage.getItem(MEV_KEY)).not.toBeNull();
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-status]')).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('MevWeeklyProtocolCard — ошибки storage', () => {
  it('setItem бросает QuotaExceededError на start: alert «Не удалось сохранить калибровку», ключ null, population, onChanged не вызван', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });

    fireEvent.click(startBtn(container)!);

    const alert = container.querySelector('[data-manual-mev-weekly-status="error"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Не удалось сохранить калибровку');
    expect(alert.textContent).toContain('локальное хранилище недоступно или переполнено');
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    expect(loadMEVCalibration()).toBeNull();
    expect(container.querySelector('[data-manual-mev-weekly-state="population"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBe(0);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('setItem и getItem оба бросают на start: «Не удалось подтвердить сохранение», существующая калибровка и бейджи не скрыты, без onChanged', async () => {
    saveMEVCalibration(makeCompleteCal('mev-existing', 5));
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();

    const origGetItem = localStorage.getItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === MEV_KEY) throw new DOMException('denied', 'SecurityError');
      return origGetItem(key);
    });

    // Запуск поверх существующей калибровки подтверждается диалогом.
    await confirmAction(startBtn(container), 'Начать заново');
    await waitFor(() => expect(container.querySelector('[data-manual-mev-weekly-status="error"]')).toBeTruthy());

    const alert = container.querySelector('[data-manual-mev-weekly-status="error"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Не удалось подтвердить сохранение калибровки');
    expect(alert.textContent).not.toContain('калибровка не применена');
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect(loadMEVCalibration()?.id).toBe('mev-existing');
    expect(loadMEVCalibration()?.userMevByMuscle).toEqual({ chest: 5, back: 9 });
  });

  it('record при отказе setItem: «Не удалось сохранить калибровку», неделя не добавлена, in-progress, onChanged не растёт', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    fireEvent.click(startBtn(container)!);
    expect(onChanged).toHaveBeenCalledTimes(1);

    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    fireEvent.click(recordBtn(container));

    const alert = container.querySelector('[data-manual-mev-weekly-status="error"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.textContent).toContain('Не удалось сохранить калибровку');
    expect(alert.textContent).not.toContain('Не удалось подтвердить');
    expect(loadMEVCalibration()?.weeks.length).toBe(0);
    expect(container.querySelector('[data-manual-mev-weekly-state="in-progress"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-status="ok"]')).toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('reset: removeItem и getItem бросают → «Не удалось подтвердить сброс калибровки», не info, бейджи/cal остались, onChanged не вызван', async () => {
    saveMEVCalibration(makeCompleteCal('mev-reset-both', 5));
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');

    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    await confirmAction(resetBtn(container), 'Сбросить');
    await waitFor(() => expect(container.querySelector('[data-manual-mev-weekly-status="error"]')).toBeTruthy());

    const alert = container.querySelector('[data-manual-mev-weekly-status="error"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Не удалось подтвердить сброс калибровки');
    expect(alert.textContent).not.toContain('используется сохранённая калибровка');
    expect(container.querySelector('[data-manual-mev-weekly-status="info"]')).toBeNull();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(resetBtn(container).disabled).toBe(false);
    expect(onChanged).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect(loadMEVCalibration()?.id).toBe('mev-reset-both');
    expect(loadMEVCalibration()?.userMevByMuscle).toEqual({ chest: 5, back: 9 });
  });

  it('reset: removeItem прошёл, getItem бросает (сброс не подтверждён) → error, бейджи остались, onChanged не вызван', async () => {
    saveMEVCalibration(makeCompleteCal('mev-reset-unconfirmed', 5));
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');

    const origGetItem = localStorage.getItem.bind(localStorage);
    vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === MEV_KEY) throw new DOMException('denied', 'SecurityError');
      return origGetItem(key);
    });
    await confirmAction(resetBtn(container), 'Сбросить');
    await waitFor(() => expect(container.querySelector('[data-manual-mev-weekly-status="error"]')).toBeTruthy());

    const alert = container.querySelector('[data-manual-mev-weekly-status="error"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.textContent).toContain('Не удалось подтвердить сброс калибровки');
    expect(container.querySelector('[data-manual-mev-weekly-status="info"]')).toBeNull();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    expect(loadMEVCalibration()).toBeNull();
  });

  it('reset: removeItem бросает, getItem работает → «Не удалось сбросить калибровку», используется сохранённая, onChanged не вызван', async () => {
    saveMEVCalibration(makeCompleteCal('mev-reset-existing', 5));
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');

    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    await confirmAction(resetBtn(container), 'Сбросить');
    await waitFor(() => expect(container.querySelector('[data-manual-mev-weekly-status="error"]')).toBeTruthy());

    const alert = container.querySelector('[data-manual-mev-weekly-status="error"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.textContent).toContain('Не удалось сбросить калибровку');
    expect(alert.textContent).toContain('используется сохранённая калибровка');
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(resetBtn(container).disabled).toBe(false);
    expect(onChanged).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect(loadMEVCalibration()?.id).toBe('mev-reset-existing');
  });
});

describe('MevWeeklyProtocolCard — внешняя синхронизация', () => {
  it('focus/storage: внешняя запись → calibrated/бейджи без onChanged; внешний сброс → population', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-state="population"]')).toBeTruthy();

    act(() => {
      saveMEVCalibration(makeCompleteCal('mev-external', 5));
      window.dispatchEvent(new Event('focus'));
    });
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.textContent).toContain('Персональные MEV применяются к оценке объёма/качества ББ');
    expect(onChanged).not.toHaveBeenCalled();

    act(() => {
      clearMEVCalibration();
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_some_other_key' }));
    });
    expect(container.querySelector('[data-manual-mev-weekly-state="population"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBe(0);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('visibilitychange (document) подхватывает внешнюю запись без onChanged', () => {
    const onChanged = vi.fn();
    const { container } = renderCard({ level: 'intermediate', onChanged });
    expand(container);
    act(() => {
      saveMEVCalibration(makeCompleteCal('mev-visibility', 5));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('смена refreshKey подхватывает внешнюю запись и сброс без onChanged', () => {
    const onChanged = vi.fn();
    function RefreshHarness() {
      const [refreshKey, setRefreshKey] = useState(0);
      return (
        <ConfirmDialogProvider>
          <div>
            <button type="button" data-test-refresh="" onClick={() => setRefreshKey((v) => v + 1)}>
              refresh
            </button>
            <MevWeeklyProtocolCard level="intermediate" refreshKey={refreshKey} onChanged={onChanged} />
          </div>
        </ConfirmDialogProvider>
      );
    }
    const { container } = render(<RefreshHarness />);
    const refresh = () => fireEvent.click(container.querySelector('[data-test-refresh]') as HTMLButtonElement);
    expand(container);
    expect(container.querySelector('[data-manual-mev-weekly-state="population"]')).toBeTruthy();

    saveMEVCalibration(makeCompleteCal('mev-refresh', 5));
    refresh();
    expect(container.querySelector('[data-manual-mev-weekly-state="calibrated"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-mev-weekly-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(onChanged).not.toHaveBeenCalled();

    clearMEVCalibration();
    refresh();
    expect(container.querySelector('[data-manual-mev-weekly-state="population"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-manual-mev-weekly-badge]').length).toBe(0);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('соседняя карточка: start на первой синхронизирует вторую через manual-mev-calibration-changed без её onChanged', () => {
    const onChangedA = vi.fn();
    const onChangedB = vi.fn();
    const { container } = render(
      <ConfirmDialogProvider>
        <MevWeeklyProtocolCard level="intermediate" onChanged={onChangedA} />
        <MevWeeklyProtocolCard level="intermediate" onChanged={onChangedB} />
      </ConfirmDialogProvider>,
    );
    const toggles = Array.from(container.querySelectorAll('[data-manual-mev-weekly-toggle]')) as HTMLButtonElement[];
    expect(toggles.length).toBe(2);
    fireEvent.click(toggles[0]);
    fireEvent.click(startBtn(container)!);

    const states = Array.from(container.querySelectorAll('[data-manual-mev-weekly-state]')).map((el) =>
      el.getAttribute('data-manual-mev-weekly-state'),
    );
    expect(states).toEqual(['in-progress', 'in-progress']);
    expect(onChangedA).toHaveBeenCalledTimes(1);
    expect(onChangedB).not.toHaveBeenCalled();
  });
});
