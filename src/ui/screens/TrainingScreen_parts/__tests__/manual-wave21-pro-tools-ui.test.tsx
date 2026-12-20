/**
 * manual-wave21-pro-tools-ui.test.tsx — интеграция волны 21 в ProgramEditorView:
 *  - BB weeks: новые карточки (недельный протокол MEV, Prep-цикл, PRO-инструменты) видны;
 *    PL/ARM/COMBAT их не получают; дневниковая MEV-карточка на месте;
 *  - недельный протокол ↔ дневниковая карточка синхронизируются через mevCalVersion
 *    (start/finish → «калиброван» в обеих, qualityUi пересчитан; калибровка по дневнику →
 *    недельная карточка «calibrated»);
 *  - PRO-инструменты через ProgramEditor применяют коррекцию к неделям программы
 *    (onChange с тем же id, tempoSpec/сеты обновлены).
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import {
  clearMEVCalibration,
  isMEVCalibrationComplete,
  loadMEVCalibration,
  saveMEVCalibration,
} from '../../../../engines/bb/bb-mev-calibration.engine';
import { saveSessions } from '../../../../engines/workout-logger.engine';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

const MEV_KEY = 'he_bb_mev_calibration';
const LOG_KEY = 'he_workout_log_v2';

function makeBBProgram(id = 'wave21-bb'): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Wave 21 BB';
  p.meta.weeks = 2;
  p.meta.daysPerWeek = 1;
  p.meta.level = 'intermediate';
  p.meta.goal = 'hypertrophy';
  p.bb!.weeks = [1, 2].map((week) => ({
    week,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [
      {
        id: `s-${week}`,
        name: 'День 1',
        focus: 'chest',
        dayOfWeek: 0,
        blocks: [
          {
            id: `b-${week}`,
            type: 'compound' as const,
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary' as const,
            sets: Array.from({ length: 6 }, () => ({ reps: 8, rir: 2, weight: 60, restSec: 120 })),
          },
        ],
      },
    ],
  }));
  return p;
}

/** Дневник из 16 свежих сессий (шаг 4 дня, относительно Date.now): грудь/спина растут по e1RM. */
function diarySessions() {
  return Array.from({ length: 16 }, (_, idx) => {
    const baseMs = Date.now() - 15 * 4 * 86400000;
    const date = new Date(baseMs + idx * 4 * 86400000).toISOString().slice(0, 10);
    return {
      sessionId: `w21-diary-${idx}`,
      date,
      exercises: [
        {
          exerciseId: 'bench_bar',
          name: 'Жим штанги лёжа',
          muscle: 'chest',
          sets: Array.from({ length: 4 }, () => ({ weightKg: 80 + idx * 1.25, reps: 10, rir: 2 })),
        },
        {
          exerciseId: 'pulldown',
          name: 'Тяга верхнего блока',
          muscle: 'back',
          sets: Array.from({ length: 4 }, () => ({ weightKg: 70 + idx, reps: 12, rir: 2 })),
        },
      ],
    };
  });
}

function setWeeksStep(program: UserProgram) {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
}

function EditorHarness({ initial, onProgram }: { initial: UserProgram; onProgram?: (p: UserProgram) => void }) {
  const [p, setP] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <ProgramEditor
        program={p}
        onChange={(next) => {
          onProgram?.(next);
          setP(next);
        }}
        onSave={() => true}
        onBack={() => undefined}
        mode="standard"
        onMode={() => undefined}
      />
    </ConfirmDialogProvider>
  );
}

beforeEach(() => {
  localStorage.removeItem(MEV_KEY);
  localStorage.removeItem(LOG_KEY);
  sessionStorage.removeItem(MANUAL_STORAGE_KEYS.EDITOR_STEP);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  clearMEVCalibration();
  localStorage.removeItem(MEV_KEY);
  localStorage.removeItem(LOG_KEY);
  sessionStorage.removeItem(MANUAL_STORAGE_KEYS.EDITOR_STEP);
});

describe('ProgramEditorView — карточки волны 21', () => {
  it('BB weeks: недельный MEV-протокол, Prep-цикл и PRO-инструменты видны; ARM/PL/COMBAT их не получают', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bb = makeBBProgram('wave21-bb-cards');
    setWeeksStep(bb);
    const first = render(<EditorHarness initial={bb} />);
    expect(first.container.querySelector('[data-manual-mev-calibration]')).toBeTruthy();
    expect(first.container.querySelector('[data-manual-mev-weekly]')).toBeTruthy();
    expect(
      first.container.querySelector('[data-manual-mev-weekly-state]')?.getAttribute('data-manual-mev-weekly-state'),
    ).toBe('population');
    expect(first.container.querySelector('[data-manual-bb-prep]')).toBeTruthy();
    expect(first.container.querySelector('[data-manual-bb-pro-tools]')).toBeTruthy();
    // Сворачиваемые заголовки новых карточек — 44px.
    const weeklyToggle = first.container.querySelector('[data-manual-mev-weekly-toggle]') as HTMLElement;
    expect(weeklyToggle.style.minHeight).toBe('44px');
    first.unmount();

    for (const dir of ['arm', 'combat', 'pl'] as const) {
      const prog = createBlank(dir);
      prog.meta.id = `wave21-${dir}`;
      prog.meta.createdAt = '2026-01-01T00:00:00.000Z';
      prog.meta.level = 'intermediate';
      setWeeksStep(prog);
      const view = render(<EditorHarness initial={prog} />);
      expect(view.container.querySelector('[data-manual-mev-weekly]')).toBeNull();
      expect(view.container.querySelector('[data-manual-bb-prep]')).toBeNull();
      expect(view.container.querySelector('[data-manual-bb-pro-tools]')).toBeNull();
      view.unmount();
    }
    // Регресс-замок: у трёх новых карточек в одном Fragment — уникальные key-префиксы, без дублей.
    const reactErrors = errSpy.mock.calls.map((c) => c.map(String).join(' ')).join('\n');
    expect(reactErrors).not.toContain('same key');
    errSpy.mockRestore();
  });

  it('недельный протокол → дневниковая карточка: start/finish синхронизируют состояние и qualityUi', () => {
    const bb = makeBBProgram('wave21-bb-sync');
    setWeeksStep(bb);
    const { container } = render(<EditorHarness initial={bb} />);

    const chestTitle = () => container.querySelector('[data-muscle="chest"]')?.getAttribute('title') ?? '';
    const beforeTitle = chestTitle();
    expect(beforeTitle).toMatch(/MEV/);

    // Раскрываем недельный протокол и запускаем его.
    fireEvent.click(container.querySelector('[data-manual-mev-weekly-toggle]') as HTMLElement);
    const weekly = container.querySelector('[data-manual-mev-weekly]') as HTMLElement;
    fireEvent.click(weekly.querySelector('[data-manual-mev-weekly-start]') as HTMLElement);

    expect(loadMEVCalibration()).not.toBeNull();
    expect(isMEVCalibrationComplete(loadMEVCalibration())).toBe(false);
    expect(
      container
        .querySelector('[data-manual-mev-calibration]')
        ?.querySelector('[data-manual-mev-state]')
        ?.getAttribute('data-manual-mev-state'),
    ).toBe('in-progress');
    expect(weekly.querySelector('[data-manual-mev-weekly-state]')?.getAttribute('data-manual-mev-weekly-state')).toBe(
      'in-progress',
    );

    // Завершаем сейчас: MEV = стартовый (MEV−2), дневниковая карточка получает калибровку через refreshKey.
    fireEvent.click(weekly.querySelector('[data-manual-mev-weekly-finish]') as HTMLElement);
    expect(isMEVCalibrationComplete(loadMEVCalibration())).toBe(true);
    expect(loadMEVCalibration()?.userMevByMuscle?.chest).toBe(6); // intermediate chest 8 → start 6

    const diaryCard = container.querySelector('[data-manual-mev-calibration]') as HTMLElement;
    expect(diaryCard.querySelector('[data-manual-mev-state]')?.getAttribute('data-manual-mev-state')).toBe(
      'calibrated',
    );
    const badge = diaryCard.querySelector('[data-manual-mev-badge="chest"]') as HTMLElement | null;
    expect(badge).toBeTruthy();
    expect(badge!.textContent).toContain('Грудь: MEV 6');
    expect(weekly.querySelector('[data-manual-mev-weekly-state]')?.getAttribute('data-manual-mev-weekly-state')).toBe(
      'calibrated',
    );
    expect(weekly.querySelector('[data-manual-mev-weekly-badge="chest"]')).toBeTruthy();
    // qualityUi пересчитан (useMemo зависит от mevCalVersion): чип груди показывает персональный MEV.
    expect(chestTitle()).not.toBe(beforeTitle);
  });

  it('дневниковая калибровка → недельная карточка становится calibrated (refreshKey)', () => {
    saveSessions(diarySessions() as never);
    const bb = makeBBProgram('wave21-bb-diary');
    setWeeksStep(bb);
    const { container } = render(<EditorHarness initial={bb} />);

    expect(
      container.querySelector('[data-manual-mev-weekly-state]')?.getAttribute('data-manual-mev-weekly-state'),
    ).toBe('population');
    fireEvent.click(container.querySelector('[data-manual-mev-calibrate]') as HTMLElement);

    expect(isMEVCalibrationComplete(loadMEVCalibration())).toBe(true);
    expect(
      container.querySelector('[data-manual-mev-weekly-state]')?.getAttribute('data-manual-mev-weekly-state'),
    ).toBe('calibrated');
    expect(container.querySelector('[data-manual-mev-badge="chest"]')).toBeTruthy();
  });

  it('PRO-инструменты через редактор: коррекция выполнения применяется к неделям (tempoSpec/сеты), id сохранён', async () => {
    const bb = makeBBProgram('wave21-bb-corr');
    setWeeksStep(bb);
    let latest: UserProgram | null = null;
    const { container } = render(<EditorHarness initial={bb} onProgram={(p) => (latest = p)} />);

    fireEvent.click(container.querySelector('[data-manual-bb-correction-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-ex="Жим штанги лёжа"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-type="modifyTempo"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-manual-bb-correction-value]') as HTMLInputElement, {
      target: { value: '3-1-1-0' },
    });
    fireEvent.click(container.querySelector('[data-manual-bb-correction-apply]') as HTMLElement);

    await waitFor(() => {
      expect(latest?.bb?.weeks[0].sessions[0].blocks[0].tempoSpec).toBe('3-1-1-0');
    });
    const block = latest!.bb!.weeks[0].sessions[0].blocks[0];
    expect(latest!.meta.id).toBe('wave21-bb-corr');
    expect(block.sets.every((s) => s.tempo === '3-1-1-0')).toBe(true);
    expect(block.comment ?? '').toContain('PROF');
    // Вторая неделя тоже затронута (область «все недели» по умолчанию).
    expect(latest!.bb!.weeks[1].sessions[0].blocks[0].tempoSpec).toBe('3-1-1-0');
  });

  it('замена BB→BB сбрасывает локальные поля PRO-карточек, но не MEV-калибровку', () => {
    saveMEVCalibration({
      id: 'wave21-cal-persist',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 4 },
      userMrvByMuscle: { chest: 16 },
    });
    const p1 = makeBBProgram('wave21-bb-swap-1');
    const p2 = makeBBProgram('wave21-bb-swap-2');
    setWeeksStep(p1);

    function SwapHarness() {
      const [view, setView] = useState(p1);
      return (
        <>
          <button type="button" data-testid="swap-program" onClick={() => setView(p2)}>
            swap
          </button>
          <ConfirmDialogProvider>
            <ProgramEditor
              program={view}
              onChange={setView}
              onSave={() => true}
              onBack={() => undefined}
              mode="standard"
              onMode={() => undefined}
            />
          </ConfirmDialogProvider>
        </>
      );
    }

    const { container } = render(<SwapHarness />);
    expect(
      container
        .querySelector('[data-manual-mev-calibration] [data-manual-mev-state]')
        ?.getAttribute('data-manual-mev-state'),
    ).toBe('calibrated');
    expect(container.querySelector('[data-manual-mev-badge="chest"]')).toBeTruthy();

    // Вводим локальное значение в карточку калибровки весов.
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const weightInput = () =>
      container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement | null;
    const input1 = weightInput();
    expect(input1).toBeTruthy();
    fireEvent.focus(input1!);
    fireEvent.change(input1!, { target: { value: '100' } });
    expect(input1!.value).toBe('100');

    // Меняем программу (id новый, шаг «Недели» сохраняется по M-P1).
    fireEvent.click(container.querySelector('[data-testid="swap-program"]') as HTMLElement);
    // Карточка PRO-инструментов ремоунтится по key={program.meta.id} → снова свёрнута.
    const weightsToggle = container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement | null;
    expect(weightsToggle).toBeTruthy();
    if (weightsToggle!.getAttribute('aria-expanded') !== 'true') fireEvent.click(weightsToggle!);
    const input2 = weightInput();
    expect(input2).toBeTruthy();
    expect(input2).not.toBe(input1);
    expect(input2!.value).toBe('');
    // MEV-калибровка (общий localStorage) не сброшена.
    expect(
      container
        .querySelector('[data-manual-mev-calibration] [data-manual-mev-state]')
        ?.getAttribute('data-manual-mev-state'),
    ).toBe('calibrated');
    expect(container.querySelector('[data-manual-mev-badge="chest"]')).toBeTruthy();
  });
});
