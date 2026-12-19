/**
 * manual-mev-calibration-ui.test.tsx — карточка личного MEV (калибровка по дневнику)
 * в ручном редакторе:
 *  - пустое состояние + честный warning при пустом дневнике (ключ калибровки не пишется);
 *  - калибровка по дневнику (16 свежих сессий, ≥2 мезоцикла) → persisted, бейджи RU-мышц,
 *    статус ok, onChanged; «Сбросить» → null, бейджи исчезли, статус info, onChanged;
 *  - устаревший дневник (вне окна инференса) — warning «свежих тренировок: 0», не сохраняет;
 *  - ошибки storage (QuotaExceededError/SecurityError, в т.ч. отказ и записи, и чтения) —
 *    error-статус, без onChanged, существующая калибровка не скрывается; отказ чтения при
 *    проверке даёт «не удалось подтвердить» вместо ложных «не применена»/«используется сохранённая»;
 *  - существующая калибровка не меняется при нехватке данных; незавершённая — «в процессе»;
 *  - кнопки 44px, aria-label, нет select/checkbox;
 *  - ARM/COMBAT не применяют BB-калибровку (популяционные ориентиры в VolumeMiniBar/качестве);
 *  - MesoHeatmap: applyMevCalibration=false → популяционный MRV;
 *  - интеграция в ProgramEditorView: карточка на шаге «Недели», после калибровки qualityUi
 *    пересчитывается (QualityScorePanel меняет MEV-чип груди), после сброса возвращается;
 *    key={program.meta.id} у BBEditor сбрасывает локальный UI при замене BB→BB программы,
 *    а калибровка (calVersion, не входящая в key) не ремоунтит BBEditor и не сбрасывает неделю.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MevCalibrationCard } from '../MevCalibrationCard';
import { ProgramEditor } from '../ProgramEditorView';
import { MesoHeatmap } from '../MesoHeatmap';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import {
  isMEVCalibrationComplete,
  loadMEVCalibration,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../../../engines/bb/bb-mev-calibration.engine';
import { loadSessions, saveSessions } from '../../../../engines/workout-logger.engine';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

const qualityCalls = vi.hoisted(() => ({ count: 0 }));

vi.mock('../../../../engines/manual-constructor/manual-quality.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/manual-constructor/manual-quality.engine')>();
  return {
    ...actual,
    computePlanQualityFor: (...args: Parameters<typeof actual.computePlanQualityFor>) => {
      qualityCalls.count += 1;
      return actual.computePlanQualityFor(...args);
    },
  };
});

const MEV_KEY = 'he_bb_mev_calibration';
const LOG_KEY = 'he_workout_log_v2';

/** Дневник из 16 сессий (шаг 4 дня, ~2 мезоцикла): грудь/спина растут по e1RM.
 *  Даты относительные от Date.now(): последняя сессия — сегодня, все внутри окна инференса. */
function diarySessions(baseMs = Date.now() - 15 * 4 * 86400000) {
  return Array.from({ length: 16 }, (_, idx) => {
    const d = new Date(baseMs + idx * 4 * 86400000).toISOString().slice(0, 10);
    return {
      sessionId: `diary-${idx}`,
      date: d,
      exercises: [
        {
          exerciseId: 'bench_bar',
          name: 'Жим штанги лёжа',
          muscle: 'chest',
          sets: Array.from({ length: 4 }, () => ({
            weightKg: 80 + idx * 1.25,
            reps: 10,
            rir: 2,
          })),
        },
        {
          exerciseId: 'pulldown',
          name: 'Тяга верхнего блока',
          muscle: 'back',
          sets: Array.from({ length: 4 }, () => ({
            weightKg: 70 + idx,
            reps: 12,
            rir: 2,
          })),
        },
      ],
    };
  });
}

function makeBBProgram(id = 'mev-ui-bb'): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'MEV UI программа';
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

/** ARM/COMBAT-программа с 2 неделями и 6 сетами груди в день:
 *  6 < популяционного MEV 8 → «недобор», но 4 ≤ 6 < 7 при персональном MEV 4 → не проблема. */
function makeArmProgram(id: string, direction: 'arm' | 'combat'): UserProgram {
  const p = createBlank(direction);
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'MEV ARM/COMBAT программа';
  p.meta.weeks = 2;
  p.meta.daysPerWeek = 1;
  p.meta.level = 'intermediate';
  const weeks: UserWeek[] = [1, 2].map((week) => ({
    week,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [
      {
        id: `${direction}-s-${week}`,
        name: 'День 1',
        focus: 'TableHeavy',
        dayOfWeek: 0,
        blocks: [
          {
            id: `${direction}-b-${week}`,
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
  if (direction === 'combat') {
    (p.combat as any).weeks = weeks;
  } else {
    (p.arm as any).weeks = weeks;
  }
  return p;
}

function renderProgramEditor(program: UserProgram) {
  function Harness() {
    const [p, setP] = useState(program);
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={p}
          onChange={setP}
          onSave={() => true}
          onBack={() => undefined}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>
    );
  }
  return render(<Harness />);
}

beforeEach(() => {
  localStorage.removeItem(MEV_KEY);
  localStorage.removeItem(LOG_KEY);
  sessionStorage.removeItem(MANUAL_STORAGE_KEYS.EDITOR_STEP);
  qualityCalls.count = 0;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.removeItem(MEV_KEY);
  localStorage.removeItem(LOG_KEY);
  sessionStorage.removeItem(MANUAL_STORAGE_KEYS.EDITOR_STEP);
});

describe('MevCalibrationCard — состояние и кнопки', () => {
  it('пустое состояние: популяционные ориентиры, 44px-кнопки, aria-label, нет select/checkbox', () => {
    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);

    const card = container.querySelector('[data-manual-mev-calibration]') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Популяционные MEV/MAV/MRV (калибровка не пройдена)');
    expect(card.textContent).toContain('По дневнику тренировок (≥6 сессий)');

    const calibrateBtn = container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement;
    const resetBtn = container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement;
    expect(calibrateBtn).toBeTruthy();
    expect(calibrateBtn.textContent).toContain('Калибровать по дневнику');
    expect(calibrateBtn.getAttribute('aria-label')).toBeTruthy();
    expect(resetBtn).toBeTruthy();
    expect(resetBtn.getAttribute('aria-label')).toBeTruthy();
    expect(resetBtn.disabled).toBe(true);
    expect(calibrateBtn.style.minHeight).toBe('44px');
    expect(resetBtn.style.minHeight).toBe('44px');
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelectorAll('[data-manual-mev-badge]').length).toBe(0);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('пустой дневник: клик «Калибровать» → warning (role=alert), ключ не записан, бейджей нет', () => {
    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);

    fireEvent.click(container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Недостаточно данных дневника');
    expect(alert.textContent).toContain('Существующая калибровка не изменена');
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    expect(loadMEVCalibration()).toBeNull();
    expect(container.querySelectorAll('[data-manual-mev-badge]').length).toBe(0);
    expect(container.textContent).toContain('Популяционные MEV/MAV/MRV (калибровка не пройдена)');
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('MevCalibrationCard — калибровка по дневнику и сброс', () => {
  it('16 сессий: клик → persisted, бейджи RU-мышц, статус ok, onChanged; «Сбросить» → null + info', () => {
    saveSessions(diarySessions() as never);
    expect(loadSessions().length).toBe(16);

    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);

    fireEvent.click(container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    const cal = loadMEVCalibration();
    expect(cal).not.toBeNull();
    expect(isMEVCalibrationComplete(cal)).toBe(true);
    expect(localStorage.getItem(MEV_KEY)).not.toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(1);

    const ok = container.querySelector('[data-manual-mev-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('Личный MEV откалиброван');
    expect(ok.textContent).toContain('мезо:');
    expect(ok.textContent).toContain('достоверность:');

    const badges = Array.from(container.querySelectorAll('[data-manual-mev-badge]'));
    expect(badges.length).toBeGreaterThan(0);
    const chestBadge = container.querySelector('[data-manual-mev-badge="chest"]') as HTMLElement;
    expect(chestBadge).toBeTruthy();
    expect(chestBadge.textContent).toBe(`Грудь: ${cal!.userMevByMuscle!.chest}`);
    expect(container.querySelector('[data-manual-mev-badge="back"]')?.textContent).toContain('Спина:');
    expect(container.textContent).toContain('Персональные MEV применяются к оценке объёма/качества ББ');

    const resetBtn = container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(false);
    fireEvent.click(resetBtn);

    expect(loadMEVCalibration()).toBeNull();
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    expect(container.querySelectorAll('[data-manual-mev-badge]').length).toBe(0);
    expect(container.textContent).toContain('Популяционные MEV/MAV/MRV (калибровка не пройдена)');

    const info = container.querySelector('[data-manual-mev-status="info"]') as HTMLElement;
    expect(info).toBeTruthy();
    expect(info.getAttribute('role')).toBe('status');
    expect(info.textContent).toContain('сброшена');
    expect(onChanged).toHaveBeenCalledTimes(2);
    expect((container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('существующая калибровка не изменяется при пустом дневнике; незавершённая — «в процессе»', () => {
    const existing: MEVCalibration = {
      id: 'mev-existing',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6, back: 8 },
      weeks: [{ weekNumber: 1, completed: true, signal: { pump: 3, soreness: 2, performance: 3 } }],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 5, back: 9 },
    };
    saveMEVCalibration(existing);
    const first = render(<MevCalibrationCard level="intermediate" />);
    expect(first.container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');

    fireEvent.click(first.container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    expect(screen.getByRole('alert').textContent).toContain('Существующая калибровка не изменена');
    const after = loadMEVCalibration();
    expect(after?.id).toBe('mev-existing');
    expect(after?.resolvedAt).toBe(existing.resolvedAt);
    expect(after?.userMevByMuscle).toEqual({ chest: 5, back: 9 });
    expect(first.container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');
    first.unmount();

    const pending: MEVCalibration = {
      id: 'mev-pending',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [
        { weekNumber: 1, completed: true, signal: { pump: 3, soreness: 2, performance: 3 } },
        { weekNumber: 2, completed: true, signal: { pump: 3, soreness: 2, performance: 4 } },
      ],
    };
    saveMEVCalibration(pending);
    const second = render(<MevCalibrationCard level="intermediate" />);
    expect(second.container.textContent).toContain('Калибровка в процессе (нед 2) — пока популяционные ориентиры');
    expect(second.container.querySelectorAll('[data-manual-mev-badge]').length).toBe(0);
    expect((second.container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('MevCalibrationCard — устаревший дневник и ошибки storage', () => {
  it('устаревший дневник: warning «свежих тренировок: 0», ключ не записан; существующая калибровка не меняется', () => {
    saveSessions(diarySessions(Date.now() - 400 * 86400000) as never);
    expect(loadSessions().length).toBe(16);

    const onChanged = vi.fn();
    const first = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);
    fireEvent.click(first.container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    const alert = screen.getByRole('alert') as HTMLElement;
    expect(alert.getAttribute('data-manual-mev-status')).toBe('warning');
    expect(alert.textContent).toContain('Недостаточно данных дневника');
    expect(alert.textContent).toContain('свежих тренировок: 0');
    expect(alert.textContent).toContain('Существующая калибровка не изменена');
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    expect(loadMEVCalibration()).toBeNull();
    expect(first.container.querySelectorAll('[data-manual-mev-badge]').length).toBe(0);
    expect(onChanged).not.toHaveBeenCalled();
    first.unmount();

    const existing: MEVCalibration = {
      id: 'mev-stale-existing',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 5 },
    };
    saveMEVCalibration(existing);
    const second = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);
    fireEvent.click(second.container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    expect(screen.getByRole('alert').textContent).toContain('Существующая калибровка не изменена');
    const after = loadMEVCalibration();
    expect(after?.id).toBe('mev-stale-existing');
    expect(after?.userMevByMuscle).toEqual({ chest: 5 });
    expect(second.container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('ошибка записи storage (QuotaExceededError): калибровка не применена, alert, onChanged не вызван', () => {
    saveSessions(diarySessions() as never);
    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);

    // setup.ts подменяет localStorage plain-объектом с собственными методами — спай на него.
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    fireEvent.click(container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    const alert = screen.getByRole('alert') as HTMLElement;
    expect(alert.getAttribute('data-manual-mev-status')).toBe('error');
    expect(alert.textContent).toContain('Не удалось сохранить калибровку');
    expect(alert.textContent).toContain('локальное хранилище недоступно или переполнено');
    expect(loadMEVCalibration()).toBeNull();
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    expect(container.querySelectorAll('[data-manual-mev-badge]').length).toBe(0);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('ошибка записи и чтения одновременно (setItem и getItem бросают): error «не удалось подтвердить сохранение», существующая калибровка и бейджи не скрыты', () => {
    saveSessions(diarySessions() as never);
    const existing: MEVCalibration = {
      id: 'mev-write-read-existing',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 5 },
    };
    saveMEVCalibration(existing);

    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');

    const origGetItem = localStorage.getItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    // Дневник читается из того же localStorage: отказ getItem отдаём только для ключа калибровки,
    // иначе loadSessions вернул бы [] и клик ушёл бы в warning вместо проверки записи/чтения.
    vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === MEV_KEY) throw new DOMException('denied', 'SecurityError');
      return origGetItem(key);
    });

    fireEvent.click(container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    const alert = screen.getByRole('alert') as HTMLElement;
    expect(alert.getAttribute('data-manual-mev-status')).toBe('error');
    expect(alert.textContent).toContain('Не удалось подтвердить сохранение калибровки');
    expect(alert.textContent).not.toContain('калибровка не применена');
    // Cal не сброшен в null: существующая калибровка, которую не удалось прочитать, не скрыта.
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-state="calibrated"]')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect(loadMEVCalibration()?.id).toBe('mev-write-read-existing');
  });

  it('запись прошла, но getItem бросает (сохранение не подтверждено): error «не удалось подтвердить сохранение», старая калибровка в UI, onChanged не вызван', () => {
    saveSessions(diarySessions() as never);
    const existing: MEVCalibration = {
      id: 'mev-write-unconfirmed',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 5 },
    };
    saveMEVCalibration(existing);
    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');

    const origGetItem = localStorage.getItem.bind(localStorage);
    vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === MEV_KEY) throw new DOMException('denied', 'SecurityError');
      return origGetItem(key);
    });
    fireEvent.click(container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    const alert = screen.getByRole('alert') as HTMLElement;
    expect(alert.getAttribute('data-manual-mev-status')).toBe('error');
    expect(alert.textContent).toContain('Не удалось подтвердить сохранение калибровки');
    expect(alert.textContent).not.toContain('калибровка не применена');
    // cal не тронут: существующая калибровка и бейджи остаются в UI, пока нет подтверждения.
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-state="calibrated"]')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();

    // setItem прошёл: в хранилище уже новая калибровка, хотя подтвердить чтением не удалось.
    vi.restoreAllMocks();
    const stored = loadMEVCalibration();
    expect(stored?.id).toBeTruthy();
    expect(stored?.id).not.toBe('mev-write-unconfirmed');
  });

  it('ошибка сброса storage (SecurityError): сохранённая калибровка остаётся, alert, onChanged не вызван', () => {
    const existing: MEVCalibration = {
      id: 'mev-reset-existing',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 5 },
    };
    saveMEVCalibration(existing);
    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');

    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    fireEvent.click(container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement);

    const alert = screen.getByRole('alert') as HTMLElement;
    expect(alert.getAttribute('data-manual-mev-status')).toBe('error');
    expect(alert.textContent).toContain('Не удалось сбросить калибровку');
    expect(loadMEVCalibration()?.id).toBe('mev-reset-existing');
    expect(loadMEVCalibration()?.userMevByMuscle).toEqual({ chest: 5 });
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('ошибка сброса storage (removeItem и getItem оба бросают): error «не удалось подтвердить сброс», НЕ info «сброшена», калибровка не сброшена', () => {
    const existing: MEVCalibration = {
      id: 'mev-reset-both',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 5 },
    };
    saveMEVCalibration(existing);
    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');

    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    fireEvent.click(container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement);

    const alert = screen.getByRole('alert') as HTMLElement;
    expect(alert.getAttribute('data-manual-mev-status')).toBe('error');
    expect(alert.textContent).toContain('Не удалось подтвердить сброс калибровки');
    expect(alert.textContent).not.toContain('используется сохранённая калибровка');
    expect(container.querySelector('[data-manual-mev-status="info"]')).toBeNull();
    // cal не сброшен в null, reset остаётся активным, бейджи на месте.
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-state="calibrated"]')).toBeTruthy();
    expect((container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement).disabled).toBe(false);
    expect(onChanged).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    expect(loadMEVCalibration()?.id).toBe('mev-reset-both');
    expect(loadMEVCalibration()?.userMevByMuscle).toEqual({ chest: 5 });
  });

  it('getItem бросает, removeItem прошёл (сброс не подтверждён): error «не удалось подтвердить сброс», бейджи остались, onChanged не вызван', () => {
    const existing: MEVCalibration = {
      id: 'mev-reset-unconfirmed',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 5 },
    };
    saveMEVCalibration(existing);
    const onChanged = vi.fn();
    const { container } = render(<MevCalibrationCard level="intermediate" onChanged={onChanged} />);
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');

    const origGetItem = localStorage.getItem.bind(localStorage);
    vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === MEV_KEY) throw new DOMException('denied', 'SecurityError');
      return origGetItem(key);
    });
    fireEvent.click(container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement);

    const alert = screen.getByRole('alert') as HTMLElement;
    expect(alert.getAttribute('data-manual-mev-status')).toBe('error');
    expect(alert.textContent).toContain('Не удалось подтвердить сброс калибровки');
    expect(alert.textContent).not.toContain('используется сохранённая калибровка');
    expect(container.querySelector('[data-manual-mev-status="info"]')).toBeNull();
    // cal не тронут: бейджи и состояние остаются в UI, пока сброс не подтверждён.
    expect(container.querySelector('[data-manual-mev-badge="chest"]')?.textContent).toBe('Грудь: 5');
    expect(container.querySelector('[data-manual-mev-state="calibrated"]')).toBeTruthy();
    expect((container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement).disabled).toBe(false);
    expect(onChanged).not.toHaveBeenCalled();

    // removeItem прошёл: в хранилище калибровки уже нет — текст не должен это отрицать.
    vi.restoreAllMocks();
    expect(localStorage.getItem(MEV_KEY)).toBeNull();
    expect(loadMEVCalibration()).toBeNull();
  });
});

describe('ARM/COMBAT — BB-калибровка MEV не применяется', () => {
  const armCalibration: MEVCalibration = {
    id: 'mev-arm',
    level: 'intermediate',
    startedAt: '2026-01-01T00:00:00.000Z',
    startSetsByMuscle: { chest: 6 },
    weeks: [],
    resolvedAt: '2026-01-08T00:00:00.000Z',
    userMevByMuscle: { chest: 4 },
    userMrvByMuscle: { chest: 16 },
  };

  (['arm', 'combat'] as const).forEach((direction) => {
    it(`${direction}: с сохранённой BB-калибровкой рендер совпадает с рендером без калибровки (популяционный MEV 8)`, () => {
      const program = makeArmProgram(`mev-ui-${direction}`, direction);
      sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));

      const baseline = renderProgramEditor(program);
      const baselineText = baseline.container.textContent ?? '';
      expect(baselineText).toContain('недобор');
      expect(baselineText).toContain('6/20');
      baseline.unmount();

      saveMEVCalibration(armCalibration);
      expect(isMEVCalibrationComplete(loadMEVCalibration())).toBe(true);

      const withCal = renderProgramEditor(program);
      const withCalText = withCal.container.textContent ?? '';
      expect(withCalText).toBe(baselineText);
      expect(withCalText).toContain('недобор');
      expect(withCalText).toContain('6/20');
      expect(withCalText).not.toContain('6/16');
    });
  });
});

describe('MesoHeatmap — признак applyMevCalibration', () => {
  it('BB по умолчанию применяет личный MRV; applyMevCalibration=false → популяционный MRV', () => {
    const program = makeBBProgram('mev-ui-heatmap');
    saveMEVCalibration({
      id: 'mev-heatmap',
      level: 'intermediate',
      startedAt: '2026-01-01T00:00:00.000Z',
      startSetsByMuscle: { chest: 6 },
      weeks: [],
      resolvedAt: '2026-01-08T00:00:00.000Z',
      userMevByMuscle: { chest: 4 },
      userMrvByMuscle: { chest: 16 },
    });

    const withCal = render(<MesoHeatmap program={program} dir="bb" />);
    const chestCellCal = withCal.container.querySelector('rect[data-cell-m="0"][data-cell-w="0"]') as SVGRectElement;
    expect(chestCellCal.getAttribute('aria-label')).toContain('Грудь');
    expect(chestCellCal.getAttribute('aria-label')).toContain('MRV 16');
    withCal.unmount();

    const population = render(<MesoHeatmap program={program} dir="bb" applyMevCalibration={false} />);
    const chestCellPop = population.container.querySelector('rect[data-cell-m="0"][data-cell-w="0"]') as SVGRectElement;
    expect(chestCellPop.getAttribute('aria-label')).toContain('Грудь');
    expect(chestCellPop.getAttribute('aria-label')).toContain('MRV 20');
  });
});

describe('ProgramEditorView — интеграция карточки MEV и пересчёт качества', () => {
  it('шаг «Недели»: карточка видна; калибровка пересчитывает qualityUi (MEV-чип груди), сброс возвращает', () => {
    saveSessions(diarySessions() as never);
    const program = makeBBProgram('mev-ui-editor');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));

    function Harness() {
      const [p, setP] = useState(program);
      return (
        <ConfirmDialogProvider>
          <ProgramEditor
            program={p}
            onChange={setP}
            onSave={() => true}
            onBack={() => undefined}
            mode="standard"
            onMode={() => undefined}
          />
        </ConfirmDialogProvider>
      );
    }

    const { container } = render(<Harness />);
    expect(container.querySelector('[data-manual-mev-calibration]')).toBeTruthy();
    expect(screen.getByText(/Качество \(live PRO\)/)).toBeTruthy();

    const chestChip = () => container.querySelector('[data-muscle="chest"]') as HTMLElement | null;
    const beforeTitle = chestChip()?.getAttribute('title') ?? '';
    expect(beforeTitle).toMatch(/MEV\d+/);

    // Раскрываем 2-ю неделю: без ремоунта BBEditor она останется активной после калибровки.
    const week2Tab = () => container.querySelector('#week-tab-1') as HTMLElement | null;
    expect(week2Tab()).toBeTruthy();
    fireEvent.click(week2Tab()!);
    expect(week2Tab()?.getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('#week-tab-0')?.getAttribute('aria-selected')).toBe('false');

    const callsBefore = qualityCalls.count;
    fireEvent.click(container.querySelector('[data-manual-mev-calibrate]') as HTMLButtonElement);

    expect(isMEVCalibrationComplete(loadMEVCalibration())).toBe(true);
    expect(container.querySelectorAll('[data-manual-mev-badge]').length).toBeGreaterThan(0);
    expect(container.querySelector('[data-manual-mev-status="ok"]')).toBeTruthy();
    // key={program.meta.id} у BBEditor не включает mevCalVersion — активная неделя не сбросилась ремоунтом.
    expect(week2Tab()?.getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('#week-tab-0')?.getAttribute('aria-selected')).toBe('false');
    // qualityUi пересчитан (useMemo зависит от mevCalVersion), панель качества показывает новые ориентиры.
    expect(qualityCalls.count).toBeGreaterThan(callsBefore);
    const afterTitle = chestChip()?.getAttribute('title') ?? '';
    expect(afterTitle).toMatch(/MEV\d+/);
    expect(afterTitle).not.toBe(beforeTitle);

    const callsBeforeReset = qualityCalls.count;
    const resetBtn = container.querySelector('[data-manual-mev-reset]') as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(false);
    fireEvent.click(resetBtn);

    expect(loadMEVCalibration()).toBeNull();
    expect(container.querySelectorAll('[data-manual-mev-badge]').length).toBe(0);
    expect(container.querySelector('[data-manual-mev-status="info"]')).toBeTruthy();
    expect(qualityCalls.count).toBeGreaterThan(callsBeforeReset);
    expect(chestChip()?.getAttribute('title')).toBe(beforeTitle);
  });

  it('BB→BB замена программы сбрасывает локальный UI BBEditor: открытая 2-я неделя → 1-я', () => {
    const p1 = makeBBProgram('bb-replace-1');
    const p2 = makeBBProgram('bb-replace-2');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: p1.meta.id, step: 'weeks' }));

    const onChange = vi.fn();
    const editorProps = {
      onChange,
      onSave: () => true,
      onBack: () => undefined,
      mode: 'standard' as const,
      onMode: () => undefined,
    };
    const tree = (program: UserProgram, stepOverride: { step: 'weeks'; nonce: number } | null = null) => (
      <ConfirmDialogProvider>
        <ProgramEditor program={program} {...editorProps} stepOverride={stepOverride} />
      </ConfirmDialogProvider>
    );

    const { container, rerender } = render(tree(p1));

    const weekTab = (idx: number) => container.querySelector(`#week-tab-${idx}`) as HTMLElement | null;
    expect(weekTab(1)).toBeTruthy();
    fireEvent.click(weekTab(1)!);
    expect(weekTab(1)?.getAttribute('aria-selected')).toBe('true');
    expect(weekTab(0)?.getAttribute('aria-selected')).toBe('false');

    // stepOverride удерживает шаг «Недели» при смене id (иначе ProgramEditor уходит на «Профиль»
    // и BBEditor размонтируется сам, маскируя отсутствие key). key={program.meta.id} обязан
    // пересоздать BBEditor и сбросить его локальный UI (выбранную 2-ю неделю) на первую.
    rerender(tree(p2, { step: 'weeks', nonce: 1 }));

    expect(weekTab(0)).toBeTruthy();
    expect(weekTab(0)?.getAttribute('aria-selected')).toBe('true');
    expect(weekTab(1)?.getAttribute('aria-selected')).toBe('false');
  });
});
