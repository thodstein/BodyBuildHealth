/**
 * use-strength-sport-wizard.test.tsx — паритет декомпозиции: хук несёт тот же
 * стейт и тот же bridge-приём, что инлайн-версия конструктора до разреза.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useStrengthSportWizard } from '../useStrengthSportWizard';
import { applyToPlanner, clearPlannerApply } from '../../TrainingScreen_parts/planner-bridge';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  try {
    clearPlannerApply();
  } catch {}
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {}
  try {
    clearPlannerApply();
  } catch {}
});

describe('useStrengthSportWizard', () => {
  it('дефолты как у конструктора: params/weightlifting/8нед/3дня, план пуст', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    expect(result.current.step).toBe('params');
    expect(result.current.mode).toBe('weightlifting');
    expect(result.current.goal).toBe('strength');
    expect(result.current.level).toBe('intermediate');
    expect(result.current.weeks).toBe(8);
    expect(result.current.days).toBe(3);
    expect(result.current.plan).toBeNull();
    expect(result.current.building).toBe(false);
    expect(result.current.expandedWeek).toBe(0);
    expect(result.current.taperWeeks).toBe(1);
    expect(result.current.contestStrategy).toBe('balanced');
    expect(typeof result.current.tick).toBe('function');
  });

  it('мост ss_cycle: валидный цикл ставит id/сроки и ведёт на сплит', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      applyToPlanner({ kind: 'ss_cycle', label: 't', data: { cycleId: 'ss-ta-general-8' } as any });
    });
    expect(result.current.cycleId).toBe('ss-ta-general-8');
    expect(result.current.step).toBe('split');
    expect(result.current.weeks).toBe(8);
    expect(result.current.msg).toMatch(/библиотеки/);
  });

  it('мост ss_cycle: битый id — честное предупреждение, шаг не меняется', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      applyToPlanner({ kind: 'ss_cycle', label: 't', data: { cycleId: 'no-such-cycle' } as any });
    });
    expect(result.current.cycleId).toBe('');
    expect(result.current.step).toBe('params');
    expect(result.current.msg).toMatch(/не найден/);
  });

  it('мост weakpoints: контест/стратегия/sway из хаба доходят до стейта', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      applyToPlanner({
        kind: 'weakpoints',
        label: 't',
        data: {
          smWeakPoints: ['farmers_grip', 'core_brace'],
          groups: [],
          wlWeakPoints: [],
          weakPoints: [],
          contest: { name: 'test', events: [{ id: 'yoke_walk', format: 'max', weight: 200 }] },
          velocityLossPct: 18,
          velocityHistory: { yoke_walk: [1.5, 1.2] },
          swayCm: 4.2,
          strategy: 'aggressive',
          level: 'warn',
        } as any,
      });
    });
    expect(result.current.mode).toBe('strongman');
    expect(result.current.contest).not.toBeNull();
    expect(result.current.contestStrategy).toBe('aggressive');
    expect(result.current.swayCmBridge).toBe(4.2);
    expect(result.current.weakPoints.length).toBeGreaterThan(0);
  });

  it('мост VBT-only: скорость больше не попадает в стейт (поля плана убраны), sway — да', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      applyToPlanner({
        kind: 'weakpoints',
        label: 't',
        data: {
          velocityLossPct: 22,
          velocityHistory: { snatch: [1.6, 1.2] },
          swayCm: 3.5,
          level: 'warn',
        } as any,
      });
    });
    // VBT из хаба парсится движком, но визард его больше не хранит
    // (решение 2026-09-27) — новый план не получает velocity-полей.
    expect('velocityLoss' in result.current).toBe(false);
    expect('hubVelocity' in result.current).toBe(false);
    expect(result.current.swayCmBridge).toBe(3.5);
    expect(result.current.diagnosticLevel).toBe('warn');
    expect(result.current.weakPoints).toEqual([]);
    expect(result.current.mode).toBe('weightlifting');
  });

  it('мост ТА: заявки/Sinclair/спец-блок доходят до taBridge вне гейта слабых', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      applyToPlanner({
        kind: 'weakpoints',
        label: 't',
        data: {
          wlWeakPoints: [],
          taAttempts: { snatch: [90, 96, 102], cj: [112, 120, 127] },
          taSinclair: { total: 229, value: 260.5, cycle: '2025-2028', q: 281.3 },
          taSpecBlock: { totalWeeks: 6 },
        } as any,
      });
    });
    expect(result.current.taBridge.attempts).toEqual({ snatch: [90, 96, 102], cj: [112, 120, 127] });
    expect(result.current.taBridge.sinclair?.value).toBe(260.5);
    expect(result.current.taBridge.sinclair?.q).toBe(281.3);
    expect(result.current.taBridge.specWeeks).toBe(6);
    expect(result.current.weakPoints).toEqual([]);
  });
  it('V5-П4: qm доходит до taBridge', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      applyToPlanner({
        kind: 'weakpoints',
        label: 't',
        data: {
          wlWeakPoints: [],
          taSinclair: { total: 229, value: 260.5, cycle: '2025-2028', q: 281.3, qm: 312.7 },
        } as any,
      });
    });
    expect(result.current.taBridge.sinclair?.qm).toBe(312.7);
  });

  it('C9: мост ТА: correctiveDetail доходит до taBridge', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      applyToPlanner({
        kind: 'weakpoints',
        label: 't',
        data: {
          wlWeakPoints: ['snatch_mid'],
          taCorrectiveDetail: ['Рывок с паузой — 3×3 @65% · Замри · Everett halting'],
        } as any,
      });
    });
    expect(result.current.taBridge.correctiveDetail).toEqual(['Рывок с паузой — 3×3 @65% · Замри · Everett halting']);
    expect(result.current.weakPoints).toEqual(['snatch_mid']);
  });

  it('мост ТА: specTargets доходят до taBridge', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      applyToPlanner({
        kind: 'weakpoints',
        label: 't',
        data: {
          wlWeakPoints: ['snatch_mid'],
          taSpecBlock: { totalWeeks: 2, weeks: [{ targetSets: 3 }, { targetSets: 5 }] },
        } as any,
      });
    });
    expect(result.current.taBridge.specTargets).toEqual([3, 5]);
    expect(result.current.taBridge.specWeeks).toBe(2);
    expect(result.current.weakPoints).toEqual(['snatch_mid']);
  });

  it('смена режима: неподходящий цикл/фокус сбрасываются, outside синхронизируется с дефолтом режима', () => {
    const { result } = renderHook(() => useStrengthSportWizard());
    act(() => {
      result.current.setCycleId('ss-ta-general-8');
      result.current.setFocus('snatch' as any);
    });
    expect(result.current.cycleId).toBe('ss-ta-general-8');
    expect(result.current.outside).toMatchObject({ sessionsPerWeek: 1, avgDurationMin: 60 });
    act(() => {
      result.current.setMode('strongman');
    });
    expect(result.current.cycleId).toBe('');
    expect(localStorage.getItem('he_ss_cycle_v1')).toBeNull();
    expect(result.current.focus).toBeNull();
    expect(result.current.outside).toMatchObject({ sessionsPerWeek: 1, avgDurationMin: 90, avgSRPE: 6 });
  });

  it('ACWR/diaryLoad из he_workout_log_v2: 10 дней по 80кг×2 → нагрузка 7д и ACWR optimal', () => {
    const sessions = Array.from({ length: 10 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      exercises: [{ exerciseName: 'Snatch', sets: [{ weightKg: 80, reps: 2 }] }],
    }));
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));
    const { result } = renderHook(() => useStrengthSportWizard());
    // Тоннаж записи 80×2 = 160; 7 календарных дней = 1120; 28-дневное календарное окно
    // (18 нулевых дней до 10 тренировочных) → EWMA ratio 160/151 ≈ 1.06 (optimal).
    expect(result.current.diaryLoad).toBe(1120);
    expect(result.current.acwr).toEqual({ ratio: 1.06, zone: 'optimal' });
  });

  it('ACWR/diaryLoad с пропусками: 3 тренировки/нед × 4 нед → 7д-окно календарное (480), ACWR не null', () => {
    // Пн/Ср/Пт 4 недели: 2026-11-23 … 2026-12-18 (последняя дата — Пт 18 дек).
    const dates = [
      '2026-11-23',
      '2026-11-25',
      '2026-11-27',
      '2026-11-30',
      '2026-12-02',
      '2026-12-04',
      '2026-12-07',
      '2026-12-09',
      '2026-12-11',
      '2026-12-14',
      '2026-12-16',
      '2026-12-18',
    ];
    const sessions = dates.map((date) => ({
      date,
      exercises: [{ exerciseName: 'Snatch', sets: [{ weightKg: 80, reps: 2 }] }],
    }));
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));
    const { result } = renderHook(() => useStrengthSportWizard());
    // 7 календарных дней (12–18 дек) содержат только 3 тренировки: 3×160 = 480,
    // а не последние 7 тренировочных дней (1120). В окне 12 дней с нагрузкой (≥7) → ACWR есть.
    expect(result.current.diaryLoad).toBe(480);
    expect(result.current.acwr).not.toBeNull();
    expect(result.current.acwr!.ratio).toBeGreaterThan(0);
    expect(['undertrained', 'optimal', 'caution', 'dangerous']).toContain(result.current.acwr!.zone);
  });

  it('ACWR: <7 дней с нагрузкой в окне → null, 7д-сумма всё равно считается по календарю', () => {
    const sessions = ['2026-12-14', '2026-12-16', '2026-12-18'].map((date) => ({
      date,
      exercises: [{ exerciseName: 'Snatch', sets: [{ weightKg: 80, reps: 2 }] }],
    }));
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));
    const { result } = renderHook(() => useStrengthSportWizard());
    expect(result.current.diaryLoad).toBe(480);
    expect(result.current.acwr).toBeNull();
  });

  it('персист: cycleId/cycleMode переживают перемонтирование', () => {
    const h1 = renderHook(() => useStrengthSportWizard());
    act(() => {
      h1.result.current.setCycleId('ss-ta-general-8');
    });
    act(() => {
      h1.result.current.setCycleMode('adapt');
    });
    expect(localStorage.getItem('he_ss_cycle_v1')).toBe('ss-ta-general-8');
    expect(localStorage.getItem('he_ss_cycle_mode_v1')).toBe('adapt');
    h1.unmount();
    const h2 = renderHook(() => useStrengthSportWizard());
    expect(h2.result.current.cycleId).toBe('ss-ta-general-8');
    expect(h2.result.current.cycleMode).toBe('adapt');
  });

  it('B-2: boot-оборудование нормализуется уже на первом рендере (legacy-алиасы → канон)', () => {
    localStorage.setItem('he_ss_wizard_state_v1', JSON.stringify({ equipment: ['barbell', 'kettlebell', 'sled'] }));
    const { result } = renderHook(() => useStrengthSportWizard());
    expect(result.current.equipment).toEqual(['barbell', 'other']);
  });

  it('B-2: boot [kettlebell] → [other] на первом рендере', () => {
    localStorage.setItem('he_ss_wizard_state_v1', JSON.stringify({ equipment: ['kettlebell'] }));
    const { result } = renderHook(() => useStrengthSportWizard());
    expect(result.current.equipment).toEqual(['other']);
  });

  it('B-2: boot [bodyweight]/неизвестные токены не затираются пустым набором', () => {
    localStorage.setItem('he_ss_wizard_state_v1', JSON.stringify({ equipment: ['bodyweight'] }));
    const h1 = renderHook(() => useStrengthSportWizard());
    expect(h1.result.current.equipment).toEqual(['bodyweight']);
    h1.unmount();

    localStorage.setItem('he_ss_wizard_state_v1', JSON.stringify({ equipment: ['bodyweight', 'unknown_token'] }));
    const h2 = renderHook(() => useStrengthSportWizard());
    expect(h2.result.current.equipment).toEqual(['bodyweight', 'unknown_token']);
    h2.unmount();

    localStorage.removeItem('he_ss_wizard_state_v1');
    const h3 = renderHook(() => useStrengthSportWizard());
    expect(h3.result.current.equipment).toEqual([]);
  });

  it('HRV: валидный he_hrv_log → отчёт; очистка/мало значений/битый JSON сбрасывают stale hrv', () => {
    const samples = Array.from({ length: 10 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      hrvMs: 50 + i,
    }));
    localStorage.setItem('he_hrv_log', JSON.stringify(samples));
    const { result } = renderHook(() => useStrengthSportWizard());
    expect(result.current.hrv).not.toBeNull();
    expect(result.current.hrv.last).toBe(59);
    expect(['optimal', 'caution', 'dangerous']).toContain(result.current.hrv.zone);

    // Ключ удалён → смена плана пересчитывает и сбрасывает stale hrv.
    localStorage.removeItem('he_hrv_log');
    act(() => {
      result.current.setPlan({ id: 'p-w16-hrv-1', mode: 'weightlifting' } as any);
    });
    expect(result.current.hrv).toBeNull();

    // Меньше 7 значений → тоже null.
    localStorage.setItem('he_hrv_log', JSON.stringify(samples.slice(0, 3)));
    act(() => {
      result.current.setPlan({ id: 'p-w16-hrv-2', mode: 'weightlifting' } as any);
    });
    expect(result.current.hrv).toBeNull();

    // Битый JSON → null, не падаем и не держим старый отчёт.
    localStorage.setItem('he_hrv_log', '{"broken":');
    act(() => {
      result.current.setPlan({ id: 'p-w16-hrv-3', mode: 'weightlifting' } as any);
    });
    expect(result.current.hrv).toBeNull();

    // Снова валидные значения подхватываются (поведение не сломано).
    localStorage.setItem('he_hrv_log', JSON.stringify(samples));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_hrv_log' }));
    });
    expect(result.current.hrv).not.toBeNull();
    expect(result.current.hrv.last).toBe(59);
  });
});
