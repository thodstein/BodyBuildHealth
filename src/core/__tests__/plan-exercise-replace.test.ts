import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyPendingPlanReplaceIfIdle,
  PLAN_REPLACE_PENDING_KEY,
  replaceExerciseInPlanPayload,
  requestPlanExerciseReplace,
} from '../plan-exercise-replace';
// РєР»СЋС‡ РѕС‡РµСЂРµРґРё РёСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ РІ РїСЂРѕРІРµСЂРєР°С… РЅРёР¶Рµ
import { PL_RUNTIME_KEY } from '../pl-runtime-events';

const runtime = () => ({
  focus: 'upper_lower',
  week: 1,
  track: 'bb',
  days: [
    {
      label: 'Р’РµСЂС… A',
      exercises: [
        {
          name: 'Р–РёРј С€С‚Р°РЅРіРё Р»С‘Р¶Р°',
          muscleGroup: 'Р“СЂСѓРґСЊ',
          targetSets: [{ weight: 80, reps: 8, rir: 2 }],
          restSec: 120,
        },
        {
          name: 'РўСЏРіР° Р±Р»РѕРєР°',
          muscleGroup: 'РЎРїРёРЅР°',
          targetSets: [{ weight: 50, reps: 10, rir: 2 }],
          restSec: 90,
        },
      ],
    },
    {
      label: 'Р’РµСЂС… B',
      exercises: [
        {
          name: 'Р–РёРј С€С‚Р°РЅРіРё Р»С‘Р¶Р°',
          muscleGroup: 'Р“СЂСѓРґСЊ',
          targetSets: [{ weight: 82.5, reps: 8, rir: 2 }],
          restSec: 120,
        },
      ],
    },
  ],
});

describe('plan-exercise-replace: В«Р—Р°РјРµРЅРёС‚СЊ РІ РїР»Р°РЅРµВ»', () => {
  beforeEach(() => localStorage.clear());

  it('РјРµРЅСЏРµС‚ РёРјСЏ РІРѕ РІСЃРµС… РґРЅСЏС…, СЃРѕС…СЂР°РЅСЏСЏ РїРѕРґС…РѕРґС‹/РѕС‚РґС‹С…/Р·Р°РјРµС‚РєРё', () => {
    const { payload, changed } = replaceExerciseInPlanPayload(runtime(), 'Р–РёРј С€С‚Р°РЅРіРё Р»С‘Р¶Р°', {
      name: 'Р–РёРј РіР°РЅС‚РµР»РµР№ Р»С‘Р¶Р°',
      muscleGroup: 'Р“СЂСѓРґСЊ',
    });
    expect(changed).toBe(2);
    expect(payload.days[0].exercises[0].name).toBe('Р–РёРј РіР°РЅС‚РµР»РµР№ Р»С‘Р¶Р°');
    expect(payload.days[0].exercises[0].targetSets).toEqual([{ weight: 80, reps: 8, rir: 2 }]);
    expect(payload.days[0].exercises[0].restSec).toBe(120);
    expect(payload.days[1].exercises[0].name).toBe('Р–РёРј РіР°РЅС‚РµР»РµР№ Р»С‘Р¶Р°');
    // РёСЃС…РѕРґРЅС‹Р№ payload РЅРµ РјСѓС‚РёСЂРѕРІР°РЅ
    expect(runtime().days[0].exercises[0].name).toBe('Р–РёРј С€С‚Р°РЅРіРё Р»С‘Р¶Р°');
  });

  it('РЅРµРёР·РІРµСЃС‚РЅРѕРµ РёРјСЏ РЅРµ РјРµРЅСЏРµС‚ РїР»Р°РЅ', () => {
    const { changed, payload } = replaceExerciseInPlanPayload(runtime(), 'РќРµС‚ С‚Р°РєРѕРіРѕ', { name: 'X' });
    expect(changed).toBe(0);
    expect(payload.days[0].exercises[0].name).toBe('Р–РёРј С€С‚Р°РЅРіРё Р»С‘Р¶Р°');
  });

  it('РІРѕ РІСЂРµРјСЏ Р¶РёРІРѕР№ СЃРµСЃСЃРёРё Р·Р°РјРµРЅР° РѕС‚РєР»Р°РґС‹РІР°РµС‚СЃСЏ Рё РїСЂРёРјРµРЅСЏРµС‚СЃСЏ РїРѕСЃР»Рµ С„РёРЅРёС€Р°', () => {
    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify(runtime()));
    localStorage.setItem(
      'he_workout_active_v1',
      JSON.stringify({
        sessionId: 's1',
        exercises: [{ exerciseName: 'РўСЏРіР° Р±Р»РѕРєР°', sets: [{ setNumber: 1, weightKg: 50, reps: 10 }] }],
      }),
    );
    expect(
      requestPlanExerciseReplace('Р–РёРј С€С‚Р°РЅРіРё Р»С‘Р¶Р°', { name: 'Р–РёРј РіР°РЅС‚РµР»РµР№ Р»С‘Р¶Р°' }),
    ).toBe(true);
    expect(localStorage.getItem(PLAN_REPLACE_PENDING_KEY)).toBeTruthy();
    expect(applyPendingPlanReplaceIfIdle()).toBe(false);
    // РїР»Р°РЅ РїРѕРґ Р¶РёРІРѕР№ СЃРµСЃСЃРёРµР№ РЅРµ РїРµСЂРµРїРёСЃР°РЅ
    expect(JSON.parse(localStorage.getItem(PL_RUNTIME_KEY)!).days[0].exercises[0].name).toBe(
      'Р–РёРј С€С‚Р°РЅРіРё Р»С‘Р¶Р°',
    );

    localStorage.removeItem('he_workout_active_v1');
    expect(applyPendingPlanReplaceIfIdle()).toBe(true);
    const after = JSON.parse(localStorage.getItem(PL_RUNTIME_KEY)!);
    expect(after.days[0].exercises[0].name).toBe('Р–РёРј РіР°РЅС‚РµР»РµР№ Р»С‘Р¶Р°');
    expect(after.days[1].exercises[0].name).toBe('Р–РёРј РіР°РЅС‚РµР»РµР№ Р»С‘Р¶Р°');
    expect(localStorage.getItem(PLAN_REPLACE_PENDING_KEY)).toBeNull();
  });
});
