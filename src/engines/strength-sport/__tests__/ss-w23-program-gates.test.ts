/**
 * ss-w23-program-gates.test.ts — TP-A-02: гейты профиля для готовых программ ТА/стронга.
 * Проверяет чистый движок strength-sport-program-gates.engine.ts на реальных циклах:
 * травмы (жёсткие/мягкие), исключения, подвижность, оборудование/спец-снаряды,
 * болгарский гейт, immutability, детерминизм и адаптацию шаблона.
 */
import { describe, it, expect } from 'vitest';
import { getSSCycleById } from '../../../data/ss-cycles/ss-cycle-index';
import type { SSCycleTemplate } from '../../../data/ss-cycles/ss-types';
import {
  adaptSSCycleTemplateForProfile,
  collectTemplateExerciseIds,
  evaluateExerciseSafetyForProfile,
  evaluateProgramForProfile,
  type StrengthSportGateProfile,
} from '../strength-sport-program-gates.engine';
import { isAxialLoadExerciseSS } from '../strength-sport-mobility';

function mustCycle(id: string): SSCycleTemplate {
  const t = getSSCycleById(id);
  if (!t) throw new Error(`Нет цикла ${id}`);
  return t;
}

const TA_GENERAL = mustCycle('ss-ta-general-8');
const TA_BULGARIAN = mustCycle('ss-ta-bulgarian');
const SM_STATIC = mustCycle('ss-sm-static-12');

function singleExerciseTemplate(id: string, name: string, group = 'legs'): SSCycleTemplate {
  const day = () => ({
    tag: 'test_day',
    character: 'тяж' as const,
    exercises: [
      {
        id,
        name,
        group,
        sets: [{ pct: 0.7, reps: 5, sets: 3 }],
      },
    ],
  });
  return {
    meta: {
      id: 'ss-test-synthetic',
      title: 'Synthetic test cycle',
      mode: 'weightlifting',
      weeks: 1,
      sessionsPerWeek: 1,
      level: ['beginner', 'intermediate', 'advanced'],
      period: 'base',
      equipment: ['barbell'],
      description: 'test',
      howItWorks: 'test',
      conditions: [],
    },
    week1: [day()],
    weeks: [[day()]],
  };
}

describe('ss-w23 program gates: collectTemplateExerciseIds', () => {
  it('собирает уникальные id из weeks/week1 в порядке появления', () => {
    const ids = collectTemplateExerciseIds(TA_GENERAL);
    expect(ids.length).toBeGreaterThan(5);
    expect(ids[0]).toBe('snatch');
    expect(ids).toContain('back_squat');
    expect(ids).toContain('clean_and_jerk');
    const keys = ids.map((id) => id.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
    // week1 дублирует weeks[0] и не добавляет новых id
    expect(collectTemplateExerciseIds({ ...TA_GENERAL, weeks: [], week1: TA_GENERAL.week1 })).toEqual(
      collectTemplateExerciseIds({ ...TA_GENERAL, weeks: TA_GENERAL.weeks, week1: [] }),
    );
  });
});

describe('ss-w23 program gates: чистый профиль', () => {
  it('ss-ta-general-8 с пустым/не заданным профилем → ok, без адаптаций и конфликтов', () => {
    for (const profile of [undefined, {} as StrengthSportGateProfile]) {
      const res = evaluateProgramForProfile(TA_GENERAL, profile);
      expect(res.status).toBe('ok');
      expect(res.blockers).toEqual([]);
      expect(res.warnings).toEqual([]);
      expect(res.conflictIds).toEqual([]);
      expect(res.adaptations).toEqual([]);
      expect(res.hardInjury).toBe(false);
    }
  });
});

describe('ss-w23 program gates: excludedExercises', () => {
  it('исключённое упражнение цикла → конфликт и замена (или блокер), без молчаливого остатка', () => {
    const first = collectTemplateExerciseIds(TA_GENERAL)[0];
    const profile: StrengthSportGateProfile = { excludedExercises: [first.toUpperCase()] };
    const res = evaluateProgramForProfile(TA_GENERAL, profile);
    expect(res.conflictIds.map((x) => x.toLowerCase())).toContain(first.toLowerCase());
    expect(res.status).not.toBe('ok');
    expect(res.status === 'requires_adaptation' || res.status === 'blocked').toBe(true);
    if (res.adaptations.length > 0) {
      expect(res.adaptations.every((a) => a.kind === 'exclusion_swap')).toBe(true);
      for (const a of res.adaptations) {
        expect(a.fromId.toLowerCase()).not.toBe(a.toId.toLowerCase());
        expect(evaluateExerciseSafetyForProfile(a.toId, profile).allowed).toBe(true);
      }
    } else {
      expect(res.blockers.length).toBeGreaterThan(0);
    }

    const safety = evaluateExerciseSafetyForProfile(first, profile);
    expect(safety.allowed).toBe(false);
    expect(safety.reason).toMatch(/исключено/i);

    // Адаптация шаблона: копия, замена id в weeks и week1, вход не изменён
    const before = JSON.stringify(TA_GENERAL);
    const adapted = adaptSSCycleTemplateForProfile(TA_GENERAL, profile);
    expect(JSON.stringify(TA_GENERAL)).toBe(before);
    expect(adapted.template).not.toBe(TA_GENERAL);
    if (adapted.blockers.length === 0) {
      const afterIds = collectTemplateExerciseIds(adapted.template).map((x) => x.toLowerCase());
      if (adapted.adaptations.some((a) => a.fromId.toLowerCase() === first.toLowerCase())) {
        expect(afterIds).not.toContain(first.toLowerCase());
      }
      expect(adapted.template.week1).toEqual(adapted.template.weeks[0]);
    } else {
      expect(adapted.blockers.length).toBeGreaterThan(0);
      expect(JSON.stringify(adapted.template)).toBe(before);
    }
  });
});

describe('ss-w23 program gates: травмы', () => {
  it('жёсткая травма колена {location:knee, exclude:true} → конфликт, замена/блокер', () => {
    const profile: StrengthSportGateProfile = { injuries: [{ location: 'knee', exclude: true }] };
    const res = evaluateProgramForProfile(TA_GENERAL, profile);
    expect(res.hardInjury).toBe(true);
    expect(res.status).not.toBe('ok');
    expect(res.conflictIds).toContain('back_squat');
    expect(res.conflictIds).toContain('front_squat');
    expect(evaluateExerciseSafetyForProfile('back_squat', profile).allowed).toBe(false);

    if (res.adaptations.length > 0) {
      for (const a of res.adaptations) {
        expect(a.kind).toBe('safety_swap');
        expect(evaluateExerciseSafetyForProfile(a.toId, profile).allowed).toBe(true);
      }
    } else {
      expect(res.blockers.length).toBeGreaterThan(0);
    }
    expect(res.blockers.length + res.adaptations.length).toBeGreaterThan(0);

    // Адаптированный шаблон (когда нет блокеров) не содержит конфликтных id
    const adapted = adaptSSCycleTemplateForProfile(TA_GENERAL, profile);
    if (adapted.blockers.length === 0) {
      const ids = collectTemplateExerciseIds(adapted.template);
      for (const c of res.conflictIds) expect(ids).not.toContain(c);
    }
  });

  it('мягкая травма колена {location:knee} → не блокирует (щадящий режим)', () => {
    const profile: StrengthSportGateProfile = { injuries: [{ location: 'knee' }] };
    const res = evaluateProgramForProfile(TA_GENERAL, profile);
    expect(res.hardInjury).toBe(false);
    expect(res.status).not.toBe('blocked');
    expect(res.blockers).toEqual([]);
    expect(res.conflictIds).not.toContain('back_squat');
    expect(res.warnings.some((w) => /щадящ/i.test(w))).toBe(true);
    expect(evaluateExerciseSafetyForProfile('back_squat', profile).allowed).toBe(true);
  });
});

describe('ss-w23 program gates: подвижность', () => {
  it('mobilityRestrictions [shoulder] на ТА-цикле → конфликт и безопасные замены/блокеры', () => {
    const profile: StrengthSportGateProfile = { mobilityRestrictions: ['shoulder'] };
    const res = evaluateProgramForProfile(TA_GENERAL, profile);
    expect(res.status).not.toBe('ok');
    expect(res.conflictIds).toContain('snatch');
    expect(res.conflictIds).toContain('push_press');
    expect(evaluateExerciseSafetyForProfile('snatch', profile).allowed).toBe(false);

    if (res.adaptations.length > 0) {
      expect(res.adaptations.every((a) => a.kind === 'mobility_swap')).toBe(true);
      for (const a of res.adaptations) {
        expect(evaluateExerciseSafetyForProfile(a.toId, profile).allowed).toBe(true);
      }
    }
    expect(res.blockers.length + res.adaptations.length).toBeGreaterThan(0);

    const adapted = adaptSSCycleTemplateForProfile(TA_GENERAL, profile);
    if (adapted.blockers.length === 0) {
      const ids = collectTemplateExerciseIds(adapted.template);
      for (const a of adapted.adaptations) expect(ids).not.toContain(a.fromId);
    }
  });
});

describe('ss-w23 program gates: оборудование', () => {
  it('equipment [dumbbell] на стронг-цикле с needsSpecialty → фолбэки только доступные; без них blocked', () => {
    expect(SM_STATIC.meta.needsSpecialty).toBe(true);
    const profile: StrengthSportGateProfile = { equipment: ['dumbbell'] };
    const res = evaluateProgramForProfile(SM_STATIC, profile);
    // P1 (ревью): фолбэк спец-снаряда обязан проходить гейт оборудования профиля.
    // Раньше log_press → push_press (штанга) «адаптировался» в зал только с гантелями.
    expect(res.conflictIds).toContain('log_press');
    expect(res.blockers.length + res.adaptations.length).toBeGreaterThan(0);
    for (const a of res.adaptations) {
      expect(evaluateExerciseSafetyForProfile(a.toId, profile).allowed, `${a.fromId}→${a.toId}`).toBe(true);
      expect(a.toId).not.toBe(a.fromId);
    }
    const fallbacks = res.adaptations.filter((a) => a.kind === 'equipment_fallback');
    expect(fallbacks.some((a) => a.fromId === 'log_press')).toBe(true);
    // Для ивентов без доступного фолбэка (axle_deadlift/car_deadlift_18/atlas_stone_load) — честный blocker.
    expect(res.status).toBe('blocked');
    expect(res.blockers.some((b) => /спец-снаряд|оборудован/i.test(b))).toBe(true);

    expect(evaluateExerciseSafetyForProfile('log_press', profile).allowed).toBe(false);
    expect(evaluateExerciseSafetyForProfile('log_press', { equipment: ['barbell', 'other'] }).allowed).toBe(true);

    // При блокерах шаблон не подменяется (небезопасные замены не применяются).
    const adapted = adaptSSCycleTemplateForProfile(SM_STATIC, profile);
    expect(adapted.blockers.length).toBeGreaterThan(0);
    expect(collectTemplateExerciseIds(adapted.template)).toEqual(collectTemplateExerciseIds(SM_STATIC));
    expect(collectTemplateExerciseIds(adapted.template)).toContain('log_press');
  });

  it('equipment [dumbbell, other] на стронг-цикле → адаптация без блокеров и только безопасные toId', () => {
    const profile: StrengthSportGateProfile = { equipment: ['dumbbell', 'other'] };
    const res = evaluateProgramForProfile(SM_STATIC, profile);
    expect(res.blockers).toEqual([]);
    expect(res.status).not.toBe('blocked');
    for (const a of res.adaptations) {
      expect(evaluateExerciseSafetyForProfile(a.toId, profile).allowed, `${a.fromId}→${a.toId}`).toBe(true);
    }
    const adapted = adaptSSCycleTemplateForProfile(SM_STATIC, profile);
    expect(adapted.blockers).toEqual([]);
    const ids = collectTemplateExerciseIds(adapted.template);
    for (const id of ids) {
      expect(evaluateExerciseSafetyForProfile(id, profile).allowed, id).toBe(true);
    }
    for (const a of adapted.adaptations) {
      expect(ids, `замена ${a.fromId} не применилась`).not.toContain(a.fromId);
      expect(ids, `цель ${a.toId} отсутствует`).toContain(a.toId);
    }
  });
});

describe('ss-w23 program gates: avoidAxialLoad (путь A)', () => {
  it('avoidAxialLoad: true на ТА-цикле → axial-конфликты, замены только неосевые и безопасные', () => {
    const profile: StrengthSportGateProfile = { avoidAxialLoad: true };
    const axialTemplateIds = collectTemplateExerciseIds(TA_GENERAL).filter((id) => isAxialLoadExerciseSS(id));
    expect(axialTemplateIds.length).toBeGreaterThan(0);
    expect(axialTemplateIds).toContain('back_squat');

    const res = evaluateProgramForProfile(TA_GENERAL, profile);
    expect(res.status).not.toBe('ok');
    for (const id of axialTemplateIds) expect(res.conflictIds).toContain(id);
    for (const a of res.adaptations) {
      expect(isAxialLoadExerciseSS(a.toId), `${a.fromId}→${a.toId}`).toBe(false);
      expect(evaluateExerciseSafetyForProfile(a.toId, profile).allowed, `${a.fromId}→${a.toId}`).toBe(true);
      expect(a.kind).toBe('safety_swap');
      expect(a.reason).toMatch(/Ограничение осевой нагрузки/);
    }

    // Контроль: без avoidAxialLoad исходный шаблон по-прежнему содержит осевые упражнения
    const control = evaluateProgramForProfile(TA_GENERAL, {});
    expect(control.conflictIds).toEqual([]);
    expect(collectTemplateExerciseIds(TA_GENERAL).some((id) => isAxialLoadExerciseSS(id))).toBe(true);

    const adapted = adaptSSCycleTemplateForProfile(TA_GENERAL, profile);
    expect(adapted.blockers).toEqual([]);
    if (adapted.blockers.length === 0) {
      for (const id of collectTemplateExerciseIds(adapted.template)) {
        expect(isAxialLoadExerciseSS(id), id).toBe(false);
      }
    }
  });

  it('axial-only конфликт без замены: не блокирует, предупреждает и оставляет упражнение', () => {
    const template = singleExerciseTemplate('custom_squat', 'Custom squat');
    expect(isAxialLoadExerciseSS('custom_squat')).toBe(true);

    const res = evaluateProgramForProfile(template, { avoidAxialLoad: true });
    expect(res.status).toBe('requires_adaptation');
    expect(res.blockers).toEqual([]);
    expect(res.conflictIds).toContain('custom_squat');
    expect(res.warnings.some((w) => /Ограничение осевой нагрузки/.test(w))).toBe(true);
    for (const a of res.adaptations) {
      expect(isAxialLoadExerciseSS(a.toId)).toBe(false);
      expect(a.kind).toBe('safety_swap');
      expect(a.reason).toMatch(/^Ограничение осевой нагрузки:/);
    }

    // Ни одной неосевой замены нет (bodyweight-кандидаты отсекаются, прочее — по инвентарю):
    // axial-only не даёт blocker, а оставляет упражнение с предупреждением.
    const noReplacement = evaluateProgramForProfile(template, {
      avoidAxialLoad: true,
      equipment: ['bodyweight'],
    });
    expect(noReplacement.status).toBe('requires_adaptation');
    expect(noReplacement.blockers).toEqual([]);
    expect(noReplacement.adaptations).toEqual([]);
    expect(noReplacement.warnings.some((w) => /неосевая замена не найдена/.test(w))).toBe(true);
    expect(noReplacement.warnings.some((w) => /Ограничение осевой нагрузки/.test(w))).toBe(true);
  });
});

describe('ss-w23 program gates: неизвестное упражнение + инвентарь', () => {
  it('неизвестный id при явном equipment → fail-open предупреждение без блокера; без equipment — тишина', () => {
    const template = singleExerciseTemplate('custom_weird_move', 'Custom weird move', 'core');
    const withEq = evaluateProgramForProfile(template, { equipment: ['barbell'] });
    expect(withEq.status).not.toBe('ok');
    expect(withEq.blockers).toEqual([]);
    expect(withEq.conflictIds).toEqual([]);
    expect(withEq.warnings.some((w) => /не указано в каталоге/.test(w))).toBe(true);
    expect(withEq.warnings.filter((w) => /не указано в каталоге/.test(w))).toHaveLength(1);

    const withoutEq = evaluateProgramForProfile(template, {});
    expect(withoutEq.status).toBe('ok');
    expect(withoutEq.warnings.some((w) => /не указано в каталоге/.test(w))).toBe(false);

    // Известные каталогу SS упражнения не получают это предупреждение даже при явном equipment.
    const knownEq = evaluateProgramForProfile(TA_GENERAL, { equipment: ['barbell', 'other'] });
    expect(knownEq.warnings.some((w) => /не указано в каталоге/.test(w))).toBe(false);
  });
});

describe('ss-w23 program gates: болгарский daily-max', () => {
  it('ss-ta-bulgarian: без согласия/новичком → blocked, с согласием advanced → не blocked', () => {
    expect(TA_BULGARIAN.meta.bulgarian).toBe(true);

    const noConsent = evaluateProgramForProfile(TA_BULGARIAN, {
      level: 'advanced',
      age: 30,
      acwrZone: 'optimal',
      cycleConsent: false,
    });
    expect(noConsent.status).toBe('blocked');
    expect(noConsent.blockers.some((b) => /согласие/i.test(b))).toBe(true);

    const beginner = evaluateProgramForProfile(TA_BULGARIAN, {
      level: 'beginner',
      age: 30,
      acwrZone: 'optimal',
      cycleConsent: true,
    });
    expect(beginner.status).toBe('blocked');
    expect(beginner.blockers.some((b) => /daily-max|advanced/i.test(b))).toBe(true);
    expect(beginner.blockers.some((b) => /гейт уровня/i.test(b))).toBe(true);

    const okProfile: StrengthSportGateProfile = {
      level: 'advanced',
      age: 30,
      acwrZone: 'optimal',
      cycleConsent: true,
    };
    const ok = evaluateProgramForProfile(TA_BULGARIAN, okProfile);
    expect(ok.blockers).toEqual([]);
    expect(ok.status).not.toBe('blocked');

    // Заблокированный шаблон не адаптируется: копия исходного + blockers
    const before = JSON.stringify(TA_BULGARIAN);
    const adapted = adaptSSCycleTemplateForProfile(TA_BULGARIAN, {
      level: 'beginner',
      cycleConsent: false,
    });
    expect(adapted.blockers.length).toBeGreaterThan(0);
    expect(JSON.stringify(adapted.template)).toBe(before);
    expect(JSON.stringify(TA_BULGARIAN)).toBe(before);
  });
});

describe('ss-w23 program gates: immutability и детерминизм', () => {
  const profile: StrengthSportGateProfile = {
    excludedExercises: ['back_squat'],
    injuries: [{ location: 'knee', exclude: true }],
    mobilityRestrictions: ['shoulder'],
    equipment: ['dumbbell'],
    age: 41,
  };

  it('входы не мутируются, адаптированный шаблон — глубокая копия', () => {
    const beforeT = JSON.stringify(TA_GENERAL);
    const beforeP = JSON.stringify(profile);
    evaluateProgramForProfile(TA_GENERAL, profile);
    adaptSSCycleTemplateForProfile(TA_GENERAL, profile);
    expect(JSON.stringify(TA_GENERAL)).toBe(beforeT);
    expect(JSON.stringify(profile)).toBe(beforeP);

    const clean = adaptSSCycleTemplateForProfile(TA_GENERAL, {});
    expect(clean.template).not.toBe(TA_GENERAL);
    expect(JSON.stringify(clean.template)).toBe(beforeT);
    expect(clean.template.weeks[0]).not.toBe(TA_GENERAL.weeks[0]);
    expect(clean.template.week1[0]).not.toBe(TA_GENERAL.week1[0]);
    clean.template.weeks[0][0].exercises[0].id = 'mutated_exercise';
    expect(JSON.stringify(TA_GENERAL)).toBe(beforeT);
  });

  it('два вызова с одинаковым профилем дают одинаковый результат', () => {
    const a = evaluateProgramForProfile(TA_GENERAL, profile);
    const b = evaluateProgramForProfile(TA_GENERAL, profile);
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));

    const adaptA = adaptSSCycleTemplateForProfile(TA_GENERAL, profile);
    const adaptB = adaptSSCycleTemplateForProfile(TA_GENERAL, profile);
    expect(adaptA).toEqual(adaptB);
    expect(JSON.stringify(adaptA.template)).toBe(JSON.stringify(adaptB.template));
  });
});
