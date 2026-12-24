/**
 * ta-meet-session-2026-12.test.ts — P1-2: режим соревновательного дня «Старт».
 * Движок: сессия 3+3 из плана, good/no-lift, авто-переход, 2 изменения веса
 * (IWF TCRR 2025 §6.6.10/6.6.12), таймер 1/2 мин + последний вызов 30 с,
 * подсказка следующего веса, attempt sheet и сохранение сессии.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StrengthSportPlan } from '../strength-sport.types';
import {
  MEET_SESSION_KEY,
  advanceMeetAttempt,
  buildAttemptSheetText,
  emptyMeetSession,
  loadMeetSession,
  markMeetResult,
  meetAttemptsFromPlan,
  meetTimerState,
  meetTotalKg,
  saveMeetSession,
  setMeetAttemptWeight,
  suggestNextMeetWeight,
  type MeetSessionState,
} from '../strength-sport-ta-meet-day.engine';

function planWithMeet(): StrengthSportPlan {
  return {
    id: 'plan-1',
    mode: 'weightlifting',
    goal: 'peaking',
    wlMeetPlan: {
      strategy: 'balanced',
      snatch: { opener: 80, second: 85, third: 90, target: 90, warmup: [] },
      cleanJerk: { opener: 100, second: 105, third: 110, target: 110, warmup: [] },
      total: 200,
    },
  } as unknown as StrengthSportPlan;
}

function planWithoutMeet(): StrengthSportPlan {
  return { id: 'plan-2', mode: 'weightlifting', goal: 'strength' } as unknown as StrengthSportPlan;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
});

describe('meetAttemptsFromPlan / emptyMeetSession', () => {
  it('берёт opener/second/third из wlMeetPlan', () => {
    const p = planWithMeet();
    expect(meetAttemptsFromPlan(p)).toEqual({
      snatch: [80, 85, 90],
      cleanJerk: [100, 105, 110],
    });
    const s = emptyMeetSession(p);
    expect(s.planId).toBe('plan-1');
    expect(s.snatch.map((a) => a.weightKg)).toEqual([80, 85, 90]);
    expect(s.cleanJerk.map((a) => a.weightKg)).toEqual([100, 105, 110]);
    expect(s.snatch.every((a) => a.result === 'pending')).toBe(true);
    expect(s.cleanJerk.every((a) => a.result === 'pending')).toBe(true);
    expect(s.currentLift).toBe('snatch');
    expect(s.currentAttempt).toBe(0);
    expect(s.changesUsed).toBe(0);
    expect(s.timerRunning).toBe(false);
    expect(s.timerElapsedSec).toBe(0);
    expect(s.setupCountdownSec).toBe(90);
  });

  it('без wlMeetPlan — нули (веса не выдумываются)', () => {
    const p = planWithoutMeet();
    expect(meetAttemptsFromPlan(p)).toEqual({ snatch: [0, 0, 0], cleanJerk: [0, 0, 0] });
    const s = emptyMeetSession(p);
    expect(s.snatch.map((a) => a.weightKg)).toEqual([0, 0, 0]);
    expect(s.cleanJerk.map((a) => a.weightKg)).toEqual([0, 0, 0]);
  });
});

describe('markMeetResult иммутабельно', () => {
  it('ставит good/no_lift/pending, не меняя исходный state и веса', () => {
    const s = emptyMeetSession(planWithMeet());
    const good = markMeetResult(s, 'snatch', 0, 'good');
    expect(good).not.toBe(s);
    expect(good.snatch[0]).toEqual({ weightKg: 80, result: 'good' });
    expect(good.snatch[1]).toEqual({ weightKg: 85, result: 'pending' });
    expect(s.snatch[0]).toEqual({ weightKg: 80, result: 'pending' });
    expect(good.cleanJerk).toEqual(s.cleanJerk);

    const miss = markMeetResult(good, 'cleanJerk', 2, 'no_lift');
    expect(miss.cleanJerk[2]).toEqual({ weightKg: 110, result: 'no_lift' });
    expect(miss.snatch[0].result).toBe('good');
    expect(good.cleanJerk[2].result).toBe('pending');

    const reset = markMeetResult(miss, 'cleanJerk', 2, 'pending');
    expect(reset.cleanJerk[2].result).toBe('pending');
  });

  it('невалидный индекс/вид — без изменений', () => {
    const s = emptyMeetSession(planWithMeet());
    expect(markMeetResult(s, 'snatch', 5, 'good')).toBe(s);
    expect(markMeetResult(s, 'cleanJerk', -1, 'good')).toBe(s);
  });
});

describe('advanceMeetAttempt: 1→2→3 и переход рывок → толчок', () => {
  it('после 3-й рывка → cleanJerk 0; после 3-й толчка остаётся на последней', () => {
    let s: MeetSessionState = emptyMeetSession(planWithMeet());
    expect([s.currentLift, s.currentAttempt]).toEqual(['snatch', 0]);
    s = advanceMeetAttempt(s);
    expect([s.currentLift, s.currentAttempt]).toEqual(['snatch', 1]);
    s = advanceMeetAttempt(s);
    expect([s.currentLift, s.currentAttempt]).toEqual(['snatch', 2]);
    s = advanceMeetAttempt(s);
    expect([s.currentLift, s.currentAttempt]).toEqual(['cleanJerk', 0]);
    s = advanceMeetAttempt(s);
    s = advanceMeetAttempt(s);
    expect([s.currentLift, s.currentAttempt]).toEqual(['cleanJerk', 2]);
    s = advanceMeetAttempt(s);
    expect([s.currentLift, s.currentAttempt]).toEqual(['cleanJerk', 2]);
  });
});

describe('setMeetAttemptWeight: правила карточки IWF (2 изменения, уменьшение до старта таймера)', () => {
  it('увеличение при changesUsed=0 → ok, changesUsed=1', () => {
    const s = emptyMeetSession(planWithMeet());
    const res = setMeetAttemptWeight(s, 'snatch', 0, 82);
    expect(res.ok).toBe(true);
    expect(res.warning).toBeUndefined();
    expect(res.state).not.toBe(s);
    expect(res.state.snatch[0].weightKg).toBe(82);
    expect(res.state.changesUsed).toBe(1);
    expect(s.snatch[0].weightKg).toBe(80);
    expect(s.changesUsed).toBe(0);
    expect(res.guide.maxChanges).toBe(2);
    expect(res.guide.changesLeft).toBe(2);
  });

  it('два изменения разрешены, третье отклонено с warning', () => {
    let s = emptyMeetSession(planWithMeet());
    const r1 = setMeetAttemptWeight(s, 'snatch', 0, 82);
    expect(r1.ok).toBe(true);
    s = r1.state;
    const r2 = setMeetAttemptWeight(s, 'cleanJerk', 1, 107);
    expect(r2.ok).toBe(true);
    expect(r2.state.changesUsed).toBe(2);
    s = r2.state;

    const r3 = setMeetAttemptWeight(s, 'snatch', 2, 92);
    expect(r3.ok).toBe(false);
    expect(r3.state).toBe(s);
    expect(r3.state.changesUsed).toBe(2);
    expect(r3.state.snatch[2].weightKg).toBe(90);
    expect(r3.warning).toBeTruthy();
    expect(r3.warning).toMatch(/оба изменения|автопрогрессия/i);
    expect(r3.guide.canChange).toBe(false);
  });

  it('уменьшение при запущенном таймере отклонено (TCRR 6.6.10)', () => {
    const s = emptyMeetSession(planWithMeet());
    const res = setMeetAttemptWeight(s, 'snatch', 0, 78, { timerStarted: true });
    expect(res.ok).toBe(false);
    expect(res.state).toBe(s);
    expect(res.state.snatch[0].weightKg).toBe(80);
    expect(res.state.changesUsed).toBe(0);
    expect(res.warning).toMatch(/уменьшение/i);
    expect(res.guide.canDecrease).toBe(false);
  });

  it('уменьшение до старта таймера разрешено и расходует изменение', () => {
    const s = emptyMeetSession(planWithMeet());
    const res = setMeetAttemptWeight(s, 'snatch', 0, 78, { timerStarted: false });
    expect(res.ok).toBe(true);
    expect(res.state.snatch[0].weightKg).toBe(78);
    expect(res.state.changesUsed).toBe(1);
    expect(res.guide.canDecrease).toBe(true);
  });

  it('значение <= 0 / невалидное — отказ без изменения state', () => {
    const s = emptyMeetSession(planWithMeet());
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = setMeetAttemptWeight(s, 'snatch', 0, bad);
      expect(res.ok).toBe(false);
      expect(res.state).toBe(s);
      expect(res.state.changesUsed).toBe(0);
      expect(res.warning).toBeTruthy();
    }
  });

  it('тот же вес — ok без расхода изменения', () => {
    const s = emptyMeetSession(planWithMeet());
    const res = setMeetAttemptWeight(s, 'snatch', 1, 85);
    expect(res.ok).toBe(true);
    expect(res.state).toBe(s);
    expect(res.state.changesUsed).toBe(0);
  });

  it('шаг веса — 1 кг: 82.5 отклоняется с предупреждением (TCRR 6.6.2)', () => {
    const s = emptyMeetSession(planWithMeet());
    const res = setMeetAttemptWeight(s, 'snatch', 0, 82.5);
    expect(res.ok).toBe(false);
    expect(res.state).toBe(s);
    expect(res.state.snatch[0].weightKg).toBe(80);
    expect(res.state.changesUsed).toBe(0);
    expect(res.warning).toMatch(/1 кг/);
    expect(res.warning).toMatch(/6\.6\.2/);
  });

  it('2-минутный подход без декларации в первые 30 с: изменение отклонено (TCRR 6.6.12)', () => {
    const s: MeetSessionState = {
      ...emptyMeetSession(planWithMeet()),
      followingSelf: true,
      declaredWithin30s: false,
    };
    const res = setMeetAttemptWeight(s, 'snatch', 0, 82, { declaredWithin30s: false });
    expect(res.ok).toBe(false);
    expect(res.state).toBe(s);
    expect(res.state.snatch[0].weightKg).toBe(80);
    expect(res.state.changesUsed).toBe(0);
    expect(res.guide.lostChanges).toBe(true);
    expect(res.warning).toMatch(/6\.6\.12/);
    expect(res.warning).toMatch(/потеряно|декларац/i);

    // opts.declaredWithin30s=false тоже даёт отказ, даже если в state не записано
    const noFlag = { ...emptyMeetSession(planWithMeet()), followingSelf: true };
    const res2 = setMeetAttemptWeight(noFlag, 'snatch', 0, 82, { declaredWithin30s: false });
    expect(res2.ok).toBe(false);
    expect(res2.warning).toMatch(/6\.6\.12/);
  });

  it('2-минутный подход с декларацией ≤30 с: два изменения работают, третье отклонено', () => {
    let s: MeetSessionState = {
      ...emptyMeetSession(planWithMeet()),
      followingSelf: true,
      declaredWithin30s: true,
    };
    const r1 = setMeetAttemptWeight(s, 'snatch', 0, 82, { declaredWithin30s: true });
    expect(r1.ok).toBe(true);
    expect(r1.warning).toBeUndefined();
    expect(r1.guide.lostChanges).toBe(false);
    s = r1.state;
    const r2 = setMeetAttemptWeight(s, 'cleanJerk', 1, 107, { declaredWithin30s: true });
    expect(r2.ok).toBe(true);
    s = r2.state;
    expect(s.changesUsed).toBe(2);

    const r3 = setMeetAttemptWeight(s, 'snatch', 2, 92, { declaredWithin30s: true });
    expect(r3.ok).toBe(false);
    expect(r3.state).toBe(s);
    expect(r3.state.changesUsed).toBe(2);
    expect(r3.warning).toMatch(/оба изменения|автопрогрессия/i);
  });
});

describe('meetTotalKg и suggestNextMeetWeight', () => {
  it('тотал — только good, лучший вес по рывку и толчку; без good → 0', () => {
    let s = emptyMeetSession(planWithMeet());
    expect(meetTotalKg(s)).toBe(0);
    s = markMeetResult(s, 'snatch', 0, 'good');
    expect(meetTotalKg(s)).toBe(80);
    s = markMeetResult(s, 'snatch', 1, 'good');
    s = markMeetResult(s, 'snatch', 2, 'no_lift');
    expect(meetTotalKg(s)).toBe(85);
    s = markMeetResult(s, 'cleanJerk', 1, 'good');
    s = markMeetResult(s, 'cleanJerk', 0, 'no_lift');
    expect(meetTotalKg(s)).toBe(85 + 105);
    // только промахи и ожидания
    const bad = emptyMeetSession(planWithMeet());
    const onlyMiss = markMeetResult(bad, 'snatch', 0, 'no_lift');
    expect(meetTotalKg(onlyMiss)).toBe(0);
  });

  it('подсказка: opener → текущий вес; после good +1 кг; после no_lift повтор; pending → текущий', () => {
    let s = emptyMeetSession(planWithMeet());
    expect(suggestNextMeetWeight(s, 'snatch', 0)).toBe(80);
    expect(suggestNextMeetWeight(s, 'cleanJerk', 0)).toBe(100);

    // pending у предыдущей → текущий вес этой попытки
    expect(suggestNextMeetWeight(s, 'snatch', 1)).toBe(85);
    expect(suggestNextMeetWeight(s, 'snatch', 2)).toBe(90);

    s = markMeetResult(s, 'snatch', 0, 'good');
    expect(suggestNextMeetWeight(s, 'snatch', 1)).toBe(81);

    s = markMeetResult(s, 'snatch', 1, 'no_lift');
    expect(suggestNextMeetWeight(s, 'snatch', 2)).toBe(85);

    s = markMeetResult(s, 'cleanJerk', 0, 'no_lift');
    expect(suggestNextMeetWeight(s, 'cleanJerk', 1)).toBe(100);
  });
});

describe('meetTimerState: 1/2 мин, последний вызов 30 с, сигналы', () => {
  it('60 с: старт 1:00, последний вызов на 30 с, истечение на 60 с', () => {
    const t0 = meetTimerState(0);
    expect(t0).toMatchObject({
      allowanceSec: 60,
      remainingSec: 60,
      finalCallSec: 30,
      isFinalCall: false,
      expired: false,
      signalsAtSec: [30],
      nextSignalInSec: 30,
      label: '1:00',
    });

    const t29 = meetTimerState(29);
    expect(t29.remainingSec).toBe(31);
    expect(t29.isFinalCall).toBe(false);
    expect(t29.nextSignalInSec).toBe(30);
    expect(t29.label).toBe('0:31');

    const t30 = meetTimerState(30);
    expect(t30).toMatchObject({
      remainingSec: 30,
      isFinalCall: true,
      expired: false,
      nextSignalInSec: null,
      label: '0:30',
    });

    const t60 = meetTimerState(60);
    expect(t60).toMatchObject({ remainingSec: 0, isFinalCall: true, expired: true, label: '0:00' });
    const over = meetTimerState(999);
    expect(over).toMatchObject({ remainingSec: 0, expired: true, label: '0:00' });
  });

  it('2-минутная ситуация (followingSelf): 120 с, сигналы 30 и 90', () => {
    const t0 = meetTimerState(0, { followingSelf: true });
    expect(t0).toMatchObject({
      allowanceSec: 120,
      remainingSec: 120,
      isFinalCall: false,
      expired: false,
      signalsAtSec: [30, 90],
      nextSignalInSec: 30,
      label: '2:00',
    });

    const t45 = meetTimerState(45, { followingSelf: true });
    expect(t45.remainingSec).toBe(75);
    expect(t45.isFinalCall).toBe(false);
    expect(t45.nextSignalInSec).toBe(90);

    const t90 = meetTimerState(90, { followingSelf: true });
    expect(t90).toMatchObject({
      remainingSec: 30,
      isFinalCall: true,
      expired: false,
      nextSignalInSec: null,
      label: '0:30',
    });

    const t120 = meetTimerState(120, { followingSelf: true });
    expect(t120).toMatchObject({ remainingSec: 0, expired: true, label: '0:00' });
  });
});

describe('buildAttemptSheetText: табличный протокол старта', () => {
  it('заголовок, строки 1..3, успех/промах/—, тотал, изменения и источник', () => {
    let s = emptyMeetSession(planWithMeet());
    s = markMeetResult(s, 'snatch', 0, 'good');
    s = markMeetResult(s, 'snatch', 1, 'no_lift');
    s = markMeetResult(s, 'cleanJerk', 0, 'good');
    const text = buildAttemptSheetText(s, {
      athlete: 'Иван',
      date: '2026-12-20',
      planTitle: 'ТА-старт',
    });
    expect(text).toContain('Атлет: Иван');
    expect(text).toContain('Дата: 2026-12-20');
    expect(text).toContain('План: ТА-старт');
    expect(text).toContain('Попытка;Рывок;Результат;Толчок;Результат');
    expect(text).toContain('1;80;успех;100;успех');
    expect(text).toContain('2;85;промах;105;—');
    expect(text).toContain('3;90;—;110;—');
    expect(text).toContain('Тотал: 180 кг');
    expect(text).toContain('0/2');
    expect(text).toContain('IWF TCRR 2025 §6.6.2-6.6.12');
  });

  it('changesUsed отражается в протоколе', () => {
    let s = emptyMeetSession(planWithMeet());
    const r = setMeetAttemptWeight(s, 'snatch', 0, 82);
    s = r.state;
    const text = buildAttemptSheetText(s);
    expect(text).toContain('1/2');
    expect(text).toContain('1;82;—;100;—');
  });
});

describe('persistence: saveMeetSession / loadMeetSession', () => {
  it('round-trip сохраняет состояние и проверяет planId', () => {
    let s = emptyMeetSession(planWithMeet());
    s = markMeetResult(s, 'snatch', 0, 'good');
    s = {
      ...s,
      timerElapsedSec: 42,
      timerRunning: true,
      followingSelf: true,
      setupCountdownSec: 33,
      declaredWithin30s: true,
    };
    expect(saveMeetSession(s)).toBe(true);
    expect(localStorage.getItem(MEET_SESSION_KEY)).toBeTruthy();

    expect(loadMeetSession('plan-1')).toEqual(s);
    expect(loadMeetSession()).toEqual(s);
    expect(loadMeetSession('plan-other')).toBeNull();
    expect(loadMeetSession('plan-1')?.declaredWithin30s).toBe(true);
  });

  it('неверный JSON / битые поля → null, без исключений', () => {
    localStorage.setItem(MEET_SESSION_KEY, '{broken');
    expect(loadMeetSession()).toBeNull();

    localStorage.setItem(
      MEET_SESSION_KEY,
      JSON.stringify({
        planId: 'plan-1',
        snatch: [
          { weightKg: 80, result: 'good' },
          { weightKg: 85, result: 'pending' },
        ],
        cleanJerk: [
          { weightKg: 100, result: 'pending' },
          { weightKg: 105, result: 'pending' },
          { weightKg: 110, result: 'pending' },
        ],
      }),
    );
    expect(loadMeetSession('plan-1')).toBeNull();

    localStorage.setItem(
      MEET_SESSION_KEY,
      JSON.stringify({
        planId: 'plan-1',
        snatch: [
          { weightKg: '80', result: 'pending' },
          { weightKg: 85, result: 'pending' },
          { weightKg: 90, result: 'pending' },
        ],
        cleanJerk: [
          { weightKg: 100, result: 'pending' },
          { weightKg: 105, result: 'pending' },
          { weightKg: 110, result: 'pending' },
        ],
      }),
    );
    expect(loadMeetSession('plan-1')).toBeNull();
  });

  it('ошибка localStorage → saveMeetSession false, loadMeetSession null', () => {
    const s = emptyMeetSession(planWithMeet());
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(saveMeetSession(s)).toBe(false);
    vi.restoreAllMocks();

    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(loadMeetSession('plan-1')).toBeNull();
  });
});
