import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PAIN_RESPONSE_KEY,
  PAIN_RESPONSE_PLANNER_KEYS,
  PAIN_RESPONSE_THRESHOLDS,
  applyPainResponse,
  buildPainResponseQueue,
  capturePlannerSnapshot,
  listAppliedPainResponses,
  loadPainResponseStore,
  painResponseAppliedLocalDate,
  restorePlannerSnapshot,
  undoPainResponse,
  type BuildPainResponseInput,
  type PainResponseItem,
} from '../pain-response.engine';
import { JOINT_SYMPTOM_DISCLAIMER_RU, type JointSymptomEntry } from '../joint-symptom-log.engine';
import type { GymProfile } from '../../gym-profile.engine';
import {
  applyBridgePayloadDispatch,
  type BridgeCtx,
} from '../../../ui/screens/TrainingScreen_parts/planner-bridge-handlers';
import { createBlank } from '../../user-program/program-store';

const TODAY = '2026-12-30';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function q(entries: JointSymptomEntry[], extra: Partial<BuildPainResponseInput> = {}) {
  return buildPainResponseQueue({ entries, today: TODAY, gymProfile: null, ...extra });
}

function byId(items: PainResponseItem[], id: string): PainResponseItem {
  const item = items.find((i) => i.id === id);
  if (!item) throw new Error(`Нет пункта очереди ${id}`);
  return item;
}

/** Заставить `localStorage.setItem` бросать quota-ошибку для выбранных ключей. */
function failSetItemFor(match: (key: string) => boolean): void {
  const original = localStorage.setItem;
  vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (match(key)) throw new Error('QuotaExceededError');
    original.call(localStorage, key, value);
  });
}

/** Локальный полдень даты → ISO: локальная дата применения детерминирована в любом часовом поясе. */
function localNoonIso(year: number, monthIndex: number, day: number): string {
  return new Date(year, monthIndex, day, 12, 0, 0).toISOString();
}

const HOME_PROFILE: GymProfile = {
  id: 'home_db',
  name: 'Дом-гантели',
  barWeightKg: 20,
  platesKg: [20, 10, 5, 2.5],
  dumbbellStepKg: 2.5,
  machineStepKg: 5,
  equipment: ['dumbbells'],
};

describe('pain-response.engine — пороги', () => {
  it('числа взяты из существующих движков и зафиксированы явно', () => {
    expect(PAIN_RESPONSE_THRESHOLDS.highPain).toBe(7); // pain-insights highZones / getTodayPainStatus
    expect(PAIN_RESPONSE_THRESHOLDS.watchPain).toBe(4); // pain-insights worseningZones / getTodayPainStatus
    expect(PAIN_RESPONSE_THRESHOLDS.redFlagPain).toBe(8); // joint-symptom-log detectJointRedFlags
    expect(PAIN_RESPONSE_THRESHOLDS.acutePain).toBe(6); // JointMasterCard alertHigh
    expect(PAIN_RESPONSE_THRESHOLDS.riseDelta).toBe(2); // JointMasterCard delta7 >= 2
    expect(PAIN_RESPONSE_THRESHOLDS.volumeMultAcute).toBe(0.6);
    expect(PAIN_RESPONSE_THRESHOLDS.rirShiftAcute).toBe(2);
    expect(PAIN_RESPONSE_THRESHOLDS.volumeMultWatch).toBe(0.8);
    expect(PAIN_RESPONSE_THRESHOLDS.rirShiftWatch).toBe(1);
    expect(PAIN_RESPONSE_THRESHOLDS.volumeMultDeload).toBe(0.5);
    expect(PAIN_RESPONSE_THRESHOLDS.rirShiftDeload).toBe(3);
  });
});

describe('pain-response.engine — красные флаги', () => {
  it('боль ≥8 → danger-пункт первым, «остановиться и обратиться к врачу», без действий в план', () => {
    const queue = q([{ date: TODAY, joint: 'knee', pain: 9 }]);
    expect(queue.hasEntries).toBe(true);
    expect(queue.flags.redFlags).toHaveLength(1);
    expect(queue.flags.redFlags[0]).toMatchObject({ id: 'pain_high', urgent: true });
    expect(queue.flags.redFlags[0].text).toContain('прекратите нагрузку');

    expect(queue.items).toHaveLength(1);
    const item = queue.items[0];
    expect(item.id).toBe('rf:knee:pain_high');
    expect(item.kind).toBe('phase_change');
    expect(item.severity).toBe('danger');
    expect(item.joint).toBe('knee');
    expect(item.title).toBe('Колено: красный флаг — остановиться и обратиться к врачу');
    expect(item.why).toContain('прекратите нагрузку и обратитесь к врачу');
    expect(item.why).toContain(JOINT_SYMPTOM_DISCLAIMER_RU);
    expect(item.evidence).toContain('2026-12-30: боль 9/10');
    expect(item.actions).toBeUndefined();
    // Никаких «подкрутить план» для сустава с красным флагом
    expect(queue.items.some((i) => i.kind === 'regress' || i.kind === 'substitute' || i.kind === 'deload')).toBe(false);
  });

  it('красные флаги идут раньше любых других пунктов (другой сустав с ростом боли — после)', () => {
    const queue = q([
      { date: '2026-12-28', joint: 'shoulder', pain: 3 },
      { date: TODAY, joint: 'shoulder', pain: 5 },
      { date: TODAY, joint: 'knee', pain: 9 },
    ]);
    expect(queue.items[0].id).toBe('rf:knee:pain_high');
    expect(queue.items[0].severity).toBe('danger');
    const kneeItems = queue.items.filter((i) => i.joint === 'knee');
    expect(kneeItems.every((i) => i.severity === 'danger' && i.id.startsWith('rf:'))).toBe(true);
    expect(queue.items.some((i) => i.id === 'regress:shoulder')).toBe(true);
    const firstNonRedIndex = queue.items.findIndex((i) => !i.id.startsWith('rf:'));
    expect(firstNonRedIndex).toBeGreaterThan(0);
    expect(queue.items.slice(firstNonRedIndex).every((i) => !i.id.startsWith('rf:'))).toBe(true);
  });

  it('красный флаг не подавляется даже при улучшающемся тренде', () => {
    const queue = q([
      { date: '2026-12-26', joint: 'knee', pain: 9 },
      { date: TODAY, joint: 'knee', pain: 3 },
    ]);
    expect(queue.flags.redFlags.map((f) => f.id)).toContain('pain_high');
    expect(queue.items).toHaveLength(1);
    expect(queue.items[0].severity).toBe('danger');
    expect(queue.items[0].id).toBe('rf:knee:pain_high');
    expect(queue.items[0].evidence).toContain('2026-12-26: боль 9/10');
  });

  it('отёк ≥7 и заметка про онемение дают свои опасные пункты, заметка — в evidence', () => {
    const queue = q([{ date: TODAY, joint: 'shoulder', pain: 4, swelling: 8, note: 'онемение в руке' }]);
    const ids = queue.flags.redFlags.map((f) => f.id);
    expect(ids).toContain('swelling_high');
    expect(ids).toContain('note_neuro');
    expect(queue.items.every((i) => i.severity === 'danger' && i.actions === undefined)).toBe(true);
    const swellingItem = byId(queue.items, 'rf:shoulder:swelling_high');
    expect(swellingItem.evidence).toContain('2026-12-30: отёк 8/10');
    const neuroItem = byId(queue.items, 'rf:shoulder:note_neuro');
    expect(neuroItem.evidence.some((line) => line.includes('заметка «онемение в руке»'))).toBe(true);
  });

  it('старый красный флаг (>7 дней и не последняя запись) не держит очередь, если боль стихла', () => {
    const queue = q([
      { date: '2026-12-20', joint: 'knee', pain: 9 },
      { date: TODAY, joint: 'knee', pain: 2 },
    ]);
    expect(queue.flags.redFlags).toEqual([]);
    expect(queue.items).toEqual([]);
  });
});

describe('pain-response.engine — рост боли и регрессия', () => {
  it('рост +2 за 3 дня (3→5) → regress, phase_change, substitute; замены справочные (без действий)', () => {
    const queue = q([
      { date: '2026-12-28', joint: 'knee', pain: 3 },
      { date: TODAY, joint: 'knee', pain: 5 },
    ]);
    expect(queue.flags.redFlags).toEqual([]);
    expect(queue.items.map((i) => i.kind)).toEqual(['regress', 'phase_change', 'substitute']);

    const regress = byId(queue.items, 'regress:knee');
    expect(regress.severity).toBe('warn');
    expect(regress.title).toBe('Колено: снизить нагрузку на сустав');
    expect(regress.why).toContain('Рост боли +2 за 3 дн. (3→5)');
    expect(regress.why).toContain('порог +2 балла');
    expect(regress.why).toContain('эвристика приложения, не медицинская норма');
    expect(regress.why).toContain('не лечение и не диагноз');
    expect(regress.evidence).toEqual([
      '2026-12-30: боль 5/10',
      'Δ7: +2 балла',
      'За 3 дн.: 3→5 (+2)',
      'Среднее за 7 дн.: 4/10',
      'Тренд: ухудшение',
    ]);
    expect(regress.actions).toHaveLength(1);
    expect(regress.actions![0]).toEqual({
      kind: 'applyToPlanner',
      payload: {
        kind: 'pri',
        label: 'Боль Колено: объём ×0.6, RIR +2',
        data: { volumeMult: 0.6, rirShift: 2 },
      },
    });

    const phase = byId(queue.items, 'phase:knee');
    expect(phase.kind).toBe('phase_change');
    expect(phase.title).toContain('фазу 1 «Разгрузка»');
    expect(phase.actions).toBeUndefined();

    const sub = byId(queue.items, 'substitute:knee');
    expect(sub.severity).toBe('warn');
    expect(sub.why).toContain('Замена по типу движения; не медицинская рекомендация');
    expect(sub.why).toContain('Щадящие варианты для ручной замены');
    expect(sub.why).toContain('В план автоматически не отправляется');
    // P1-1: замена — ориентир, а не no-op «Применить» с ложным успехом
    expect(sub.actions).toBeUndefined();
    expect(sub.evidence).toContain('Ягодичный мост на полу — своё тело');
    expect(sub.evidence).toContain('Жим ногами (45°) — тренажёр');
  });

  it('боль ≥6 без роста → фаза 1 «Разгрузка» и регрессия ×0.6/RIR+2', () => {
    const queue = q([{ date: '2026-12-29', joint: 'knee', pain: 6 }]);
    expect(queue.items.map((i) => i.kind)).toEqual(['regress', 'phase_change', 'substitute']);
    const regress = byId(queue.items, 'regress:knee');
    expect(regress.severity).toBe('warn');
    expect(regress.why).toContain('≥ 6 — порог фазы 1 «Разгрузка»');
    expect(regress.evidence).toContain('2026-12-29: боль 6/10');
    expect(regress.evidence).toContain('Тренд: стабильно');
    if (regress.actions?.[0].payload.kind === 'pri') {
      expect(regress.actions[0].payload.data).toEqual({ volumeMult: 0.6, rirShift: 2 });
    }
    expect(queue.items.some((i) => i.kind === 'deload')).toBe(false);
  });

  it('боль ≥7 → делод (danger) ×0.5/RIR+3 + фаза + замена, без regress', () => {
    const queue = q([
      { date: '2026-12-29', joint: 'shoulder', pain: 5 },
      { date: TODAY, joint: 'shoulder', pain: 7 },
    ]);
    expect(queue.items.map((i) => i.kind)).toEqual(['deload', 'phase_change', 'substitute']);
    const deload = byId(queue.items, 'deload:shoulder');
    expect(deload.severity).toBe('danger');
    expect(deload.title).toBe('Плечо: разгрузочная неделя (делод)');
    expect(deload.why).toContain('≥ 7 — порог «высокая боль»');
    expect(deload.why).toContain('pain-insights');
    expect(deload.evidence).toContain('Δ7: +2 балла');
    expect(deload.evidence).toContain('За 3 дн.: 5→7 (+2)');
    expect(deload.actions?.[0].payload.kind).toBe('pri');
    if (deload.actions?.[0].payload.kind === 'pri') {
      expect(deload.actions[0].payload.data).toEqual({ volumeMult: 0.5, rirShift: 3 });
    }
    expect(queue.items.some((i) => i.kind === 'regress')).toBe(false);
  });

  it('тренд улучшается после отдыха → очередь пуста (без ложных пунктов)', () => {
    const queue = q([
      { date: '2026-12-20', joint: 'knee', pain: 6 },
      { date: TODAY, joint: 'knee', pain: 3 },
    ]);
    expect(queue.hasEntries).toBe(true);
    expect(queue.flags.redFlags).toEqual([]);
    expect(queue.items).toEqual([]);
  });

  it('стабильная/низкая боль → ни одного пункта', () => {
    const queue = q([
      { date: '2026-12-27', joint: 'knee', pain: 2 },
      { date: TODAY, joint: 'knee', pain: 2 },
    ]);
    expect(queue.hasEntries).toBe(true);
    expect(queue.items).toEqual([]);
  });

  it('умеренная боль 4–5 с трендом ухудшения (+1) → мягкая регрессия ×0.8/RIR+1 и замена (info)', () => {
    const queue = q([
      { date: '2026-12-24', joint: 'knee', pain: 4 },
      { date: TODAY, joint: 'knee', pain: 5 },
    ]);
    expect(queue.items.map((i) => i.kind)).toEqual(['regress', 'substitute']);
    const regress = byId(queue.items, 'regress:knee');
    expect(regress.severity).toBe('warn');
    expect(regress.why).toContain('≥ 4');
    expect(regress.why).toContain('консервативный режим');
    expect(regress.evidence).toContain('Δ7: +1 балл');
    if (regress.actions?.[0].payload.kind === 'pri') {
      expect(regress.actions[0].payload.data).toEqual({ volumeMult: 0.8, rirShift: 1 });
    }
    expect(byId(queue.items, 'substitute:knee').severity).toBe('info');
    expect(queue.items.some((i) => i.kind === 'phase_change' || i.kind === 'deload')).toBe(false);
  });

  it('несколько суставов с активными симптомами → общий делод deload:multiple первым среди warn', () => {
    const queue = q([
      { date: '2026-12-28', joint: 'knee', pain: 3 },
      { date: TODAY, joint: 'knee', pain: 5 },
      { date: '2026-12-29', joint: 'shoulder', pain: 4 },
      { date: TODAY, joint: 'shoulder', pain: 5 },
    ]);
    expect(queue.items[0].id).toBe('deload:multiple');
    expect(queue.items[0].kind).toBe('deload');
    expect(queue.items[0].severity).toBe('warn');
    expect(queue.items[0].title).toContain('разгрузочная неделя');
    expect(queue.items[0].evidence).toEqual(['Колено: боль 5/10', 'Плечо: боль 5/10']);
    if (queue.items[0].actions?.[0].payload.kind === 'pri') {
      expect(queue.items[0].actions[0].payload.data).toEqual({ volumeMult: 0.5, rirShift: 3 });
    }
    expect(queue.items.some((i) => i.id === 'regress:knee')).toBe(true);
    expect(queue.items.some((i) => i.id === 'regress:shoulder')).toBe(true);
  });

  it('неизвестный сустав без правила замены получает только регрессию/фазу', () => {
    const queue = q([{ date: '2026-12-29', joint: 'toe', pain: 6 }]);
    expect(queue.items.map((i) => i.kind)).toEqual(['regress', 'phase_change']);
    expect(queue.items[0].joint).toBe('toe');
  });

  it('детерминизм: одинаковый вход даёт одинаковую очередь', () => {
    const entries: JointSymptomEntry[] = [
      { date: '2026-12-28', joint: 'knee', pain: 3 },
      { date: TODAY, joint: 'knee', pain: 5 },
    ];
    expect(q(entries)).toEqual(q(entries));
  });
});

describe('pain-response.engine — замены и оборудование зала', () => {
  const shoulderRising: JointSymptomEntry[] = [
    { date: '2026-12-28', joint: 'shoulder', pain: 3 },
    { date: TODAY, joint: 'shoulder', pain: 5 },
  ];

  it('без профиля зала замена не фильтруется и перечисляет всё оборудование', () => {
    const queue = q(shoulderRising);
    const sub = byId(queue.items, 'substitute:shoulder');
    expect(sub.evidence[0]).toBe('Профиль зала не задан — оборудование не фильтруется');
    expect(sub.evidence).toHaveLength(5);
    expect(sub.evidence).toContain('Тяга к лицу (face pull) — блок');
    expect(sub.evidence).toContain('Лопаточные отжимания (scapular push-up) — своё тело');
    expect(sub.why).toContain('Профиль зала не задан — оборудование не фильтруется');
    expect(sub.actions).toBeUndefined();
  });

  it('профиль зала с гантелями отсеивает блок/резинку, шаг веса берётся из профиля', () => {
    const queue = q(shoulderRising, { gymProfile: HOME_PROFILE });
    const sub = byId(queue.items, 'substitute:shoulder');
    expect(sub.evidence[0]).toBe('Профиль зала: Дом-гантели · оборудование: гантели');
    expect(sub.evidence).toContain('Тяга гантели в наклоне одной рукой — гантели, шаг веса 2,5 кг');
    expect(sub.evidence).toContain('Лопаточные отжимания (scapular push-up) — своё тело');
    expect(sub.evidence.some((line) => line.includes('face pull') || line.includes('резинкой'))).toBe(false);
    expect(sub.why).not.toContain('face pull');
    expect(sub.actions).toBeUndefined();
  });

  it('профиль с «machines» открывает тренажёрные варианты; шаг тренажёра — из профиля', () => {
    const profile: GymProfile = {
      id: 'gym2',
      name: 'Зал с тренажёрами',
      barWeightKg: 20,
      platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
      dumbbellStepKg: 2.5,
      machineStepKg: 5,
      equipment: ['machines', 'bodyweight'],
    };
    const queue = q(
      [
        { date: '2026-12-28', joint: 'knee', pain: 3 },
        { date: TODAY, joint: 'knee', pain: 5 },
      ],
      { gymProfile: profile },
    );
    const sub = byId(queue.items, 'substitute:knee');
    expect(sub.evidence).toContain('Жим ногами (45°) — тренажёр, шаг веса 5 кг');
    expect(sub.evidence).toContain('Ягодичный мост на полу — своё тело');
    expect(sub.evidence).toContain('Присед на ящик (box squat) без веса — своё тело');
  });
});

describe('pain-response.engine — реальный dispatch planner-bridge (P1-1)', () => {
  const rising: JointSymptomEntry[] = [
    { date: '2026-12-28', joint: 'knee', pain: 3 },
    { date: TODAY, joint: 'knee', pain: 5 },
  ];

  it('в очереди нет limiter-пустышек: все действия — pri, у замены действий нет', () => {
    const queue = q(rising);
    const actions = queue.items.flatMap((i) => i.actions ?? []);
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.every((a) => a.payload.kind === 'pri')).toBe(true);
    expect(byId(queue.items, 'substitute:knee').actions).toBeUndefined();
    expect(byId(queue.items, 'phase:knee').actions).toBeUndefined();
  });

  it('PL-программа с customWeeks: regress-payload реально снижает сеты и поднимает RIR', () => {
    const action = byId(q(rising).items, 'regress:knee').actions![0];
    const program = createBlank('pl');
    program.pl!.customWeeks![0].days[0].exercises[0].name = 'Присед';
    const update = vi.fn();
    const onChange = vi.fn();
    const showToast = vi.fn();
    const ctx: BridgeCtx = {
      program,
      dir: 'pl',
      update,
      onChange,
      showToast,
      tprofile: {} as BridgeCtx['tprofile'],
    };
    expect(applyBridgePayloadDispatch({ ...action.payload, ts: 1 }, ctx)).toBe(true);
    expect(update).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    const patched = update.mock.calls[0][0];
    const ex = patched.pl.customWeeks[0].days[0].exercises[0];
    expect(ex.name).toBe('Присед');
    expect(ex.sets[0]).toMatchObject({ sets: 2, rir: 4, pct: 0.75, reps: 5 });
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast.mock.calls[0][0]).toContain('Готовность применена (ПЛ)');
    expect(showToast.mock.calls[0][0]).toContain('Боль Колено: объём ×0.6, RIR +2');
  });

  it('ББ-программа без изменяемых тренировок: честное «не применена», без ложного успеха', () => {
    const action = byId(q(rising).items, 'regress:knee').actions![0];
    const program = createBlank('bb');
    const update = vi.fn();
    const onChange = vi.fn();
    const showToast = vi.fn();
    const ctx: BridgeCtx = {
      program,
      dir: 'bb',
      update,
      onChange,
      showToast,
      tprofile: {} as BridgeCtx['tprofile'],
    };
    expect(applyBridgePayloadDispatch({ ...action.payload, ts: 1 }, ctx)).toBe(true);
    expect(update).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Коррекция не применена'), 'warning');
    expect(showToast).not.toHaveBeenCalledWith(expect.stringContaining('применена ('), expect.anything());
  });
});

describe('pain-response.engine — хранилище, применение и откат', () => {
  it('снимок снимает ТОЛЬКО he_planner_apply (не he_user_programs/he_pl_runtime)', () => {
    localStorage.setItem('he_user_programs', 'PROGRAM_V1');
    localStorage.setItem('he_pl_runtime', 'RUNTIME_V1');
    const snapshot = capturePlannerSnapshot();
    expect(snapshot.keys).toEqual({ he_planner_apply: null });
    expect(PAIN_RESPONSE_PLANNER_KEYS).toEqual(['he_planner_apply']);
  });

  it('applyPainResponse пишет he_pain_response_v1 {version:1, applied:[...]} с undo-снимком', () => {
    localStorage.setItem('he_user_programs', 'PROGRAM_V1');
    localStorage.setItem('he_pl_runtime', 'RUNTIME_V1');
    const snapshot = capturePlannerSnapshot();
    const rec = applyPainResponse(
      { id: 'regress:knee', joint: 'knee', kind: 'regress' },
      { snapshot, appliedAt: '2026-12-30T10:00:00.000Z' },
    );
    expect(rec).not.toBeNull();
    expect(rec).toMatchObject({
      itemId: 'regress:knee',
      joint: 'knee',
      kind: 'regress',
      appliedAt: '2026-12-30T10:00:00.000Z',
      undo: { keys: { he_planner_apply: null } },
    });
    const raw = JSON.parse(localStorage.getItem(PAIN_RESPONSE_KEY) || 'null');
    expect(raw.version).toBe(1);
    expect(raw.applied).toHaveLength(1);
    expect(raw.applied[0].id).toBe(rec!.id);
    expect(listAppliedPainResponses()).toHaveLength(1);
  });

  it('undo восстанавливает только he_planner_apply и не затирает поздние правки he_user_programs (no-clobber)', () => {
    localStorage.setItem('he_user_programs', 'PROGRAM_V1');
    localStorage.setItem('he_pl_runtime', 'RUNTIME_V1');
    const snapshot = capturePlannerSnapshot();

    // Применение: мост пишет he_planner_apply, редактор сохраняет новую программу.
    localStorage.setItem('he_planner_apply', JSON.stringify({ kind: 'pri' }));
    localStorage.setItem('he_user_programs', 'PROGRAM_V2');
    const rec = applyPainResponse(
      { id: 'regress:knee', joint: 'knee', kind: 'regress' },
      { snapshot, appliedAt: '2026-12-30T10:00:00.000Z' },
    )!;

    // Пока запись висела, пользователь продолжил править программу.
    localStorage.setItem('he_user_programs', 'PROGRAM_V3');

    const events: unknown[] = [];
    const onApply = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener('planner-apply', onApply);
    const res = undoPainResponse(rec.id);
    window.removeEventListener('planner-apply', onApply);

    expect(res.ok).toBe(true);
    expect(res.restore).toBe('restored');
    expect(res.removed?.id).toBe(rec.id);
    expect(res.remaining).toEqual([]);
    // he_planner_apply восстановлен в null (ключа до применения не было) и удалён
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
    // поздние правки программы/рантайма НЕ затёрты
    expect(localStorage.getItem('he_user_programs')).toBe('PROGRAM_V3');
    expect(localStorage.getItem('he_pl_runtime')).toBe('RUNTIME_V1');
    // мост получил то же событие planner-apply, что и от applyToPlanner
    expect(events).toEqual([null]);
    expect(loadPainResponseStore().applied).toEqual([]);
  });

  it('undo возвращает прежний he_planner_apply (если он был до применения) и шлёт событие с ним', () => {
    const prevPayload = { kind: 'pri', label: 'prev', data: { volumeMult: 0.9, rirShift: 0 } };
    const prevRaw = JSON.stringify(prevPayload);
    localStorage.setItem('he_planner_apply', prevRaw);
    const snapshot = capturePlannerSnapshot();
    expect(snapshot.keys.he_planner_apply).toBe(prevRaw);

    localStorage.setItem('he_planner_apply', JSON.stringify({ kind: 'pri', label: 'new' }));
    const rec = applyPainResponse(
      { id: 'regress:knee', joint: 'knee', kind: 'regress' },
      { snapshot, appliedAt: localNoonIso(2026, 11, 30) },
    )!;

    const events: unknown[] = [];
    const onApply = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener('planner-apply', onApply);
    const res = undoPainResponse(rec.id);
    window.removeEventListener('planner-apply', onApply);

    expect(res.ok).toBe(true);
    expect(res.restore).toBe('restored');
    expect(localStorage.getItem('he_planner_apply')).toBe(prevRaw);
    expect(events).toEqual([prevPayload]);
  });

  it('undoPainResponse ищет по id и по itemId (последнее применение); без записи → ok:false, restore:none', () => {
    const first = applyPainResponse({ id: 'regress:knee', joint: 'knee', kind: 'regress' }, { appliedAt: 't1' })!;
    const second = applyPainResponse({ id: 'regress:knee', joint: 'knee', kind: 'regress' }, { appliedAt: 't2' })!;
    expect(second.id).not.toBe(first.id);
    const byItem = undoPainResponse('regress:knee');
    expect(byItem.ok).toBe(true);
    expect(byItem.restore).toBe('empty');
    expect(byItem.removed?.id).toBe(second.id);
    expect(byItem.remaining.map((r) => r.id)).toEqual([first.id]);

    const byId = undoPainResponse(first.id);
    expect(byId.ok).toBe(true);
    expect(byId.remaining).toEqual([]);

    const missing = undoPainResponse('nope');
    expect(missing).toMatchObject({ ok: false, removed: null, remaining: [], restore: 'none' });
    expect(undoPainResponse('   ')).toMatchObject({ ok: false, removed: null, restore: 'none' });
  });

  it('applyPainResponse возвращает null, если запись не подтвердилась (quota) — не «успех»', () => {
    failSetItemFor((key) => key === PAIN_RESPONSE_KEY);
    const snapshot = capturePlannerSnapshot();
    const rec = applyPainResponse(
      { id: 'regress:knee', joint: 'knee', kind: 'regress' },
      { snapshot, appliedAt: '2026-12-30T10:00:00.000Z' },
    );
    expect(rec).toBeNull();
    expect(localStorage.getItem(PAIN_RESPONSE_KEY)).toBeNull();
    expect(listAppliedPainResponses()).toEqual([]);
  });

  it('undoPainResponse: сначала восстанавливает снимок; при сбое запись остаётся для повтора (P3-7)', () => {
    localStorage.setItem('he_planner_apply', 'PREV_RAW');
    const snapshot = capturePlannerSnapshot();
    localStorage.setItem('he_planner_apply', 'CURRENT_RAW');
    const rec = applyPainResponse(
      { id: 'regress:knee', joint: 'knee', kind: 'regress' },
      { snapshot, appliedAt: '2026-12-30T10:00:00.000Z' },
    )!;

    // Сбой записи в he_planner_apply → снимок не восстановлен → запись НЕ снимается
    failSetItemFor((key) => key === 'he_planner_apply');
    const failed = undoPainResponse(rec.id);
    expect(failed).toMatchObject({ ok: false, removed: null, restore: 'failed' });
    expect(failed.remaining.map((r) => r.id)).toEqual([rec.id]);
    expect(localStorage.getItem('he_planner_apply')).toBe('CURRENT_RAW');

    // Повтор после восстановления хранилища — снимок восстановлен, запись снята
    vi.restoreAllMocks();
    const retried = undoPainResponse(rec.id);
    expect(retried.ok).toBe(true);
    expect(retried.restore).toBe('restored');
    expect(retried.removed?.id).toBe(rec.id);
    expect(retried.remaining).toEqual([]);
    expect(localStorage.getItem('he_planner_apply')).toBe('PREV_RAW');
    expect(listAppliedPainResponses()).toEqual([]);
  });

  it('undoPainResponse: снимок восстановлен, но запись снять не удалось → ok:false, restore:restored, запись остаётся', () => {
    localStorage.setItem('he_planner_apply', 'PREV_RAW');
    const snapshot = capturePlannerSnapshot();
    localStorage.setItem('he_planner_apply', 'CURRENT_RAW');
    const rec = applyPainResponse(
      { id: 'regress:knee', joint: 'knee', kind: 'regress' },
      { snapshot, appliedAt: '2026-12-30T10:00:00.000Z' },
    )!;

    failSetItemFor((key) => key === PAIN_RESPONSE_KEY);
    const res = undoPainResponse(rec.id);
    expect(res.ok).toBe(false);
    expect(res.removed).toBeNull();
    expect(res.restore).toBe('restored');
    expect(localStorage.getItem('he_planner_apply')).toBe('PREV_RAW');
    expect(res.remaining.map((r) => r.id)).toEqual([rec.id]);
  });

  it('санитизация хранилища: битый JSON, не-массив, невалидные записи, чужие ключи снимка, лимит 50', () => {
    localStorage.setItem(PAIN_RESPONSE_KEY, 'not-json');
    expect(loadPainResponseStore()).toEqual({ version: 1, applied: [] });

    localStorage.setItem(PAIN_RESPONSE_KEY, JSON.stringify({ version: 1, applied: 'oops' }));
    expect(listAppliedPainResponses()).toEqual([]);

    localStorage.setItem(
      PAIN_RESPONSE_KEY,
      JSON.stringify({
        version: 1,
        applied: [
          { id: 'bad-kind', itemId: 'x', joint: 'knee', kind: 'hack', appliedAt: 't', undo: { keys: {} } },
          { id: 'no-date', itemId: 'x', joint: 'knee', kind: 'regress', appliedAt: '', undo: { keys: {} } },
          null,
          {
            id: 'good',
            itemId: 'regress:knee',
            joint: 'knee',
            kind: 'regress',
            appliedAt: '2026-12-30T10:00:00.000Z',
            undo: {
              keys: {
                he_planner_apply: 'PAYLOAD_V1',
                he_user_programs: 'PROGRAM_V1',
                he_secret_token: 'do-not-restore',
              },
            },
          },
        ],
      }),
    );
    const parsed = loadPainResponseStore();
    expect(parsed.applied).toHaveLength(1);
    expect(parsed.applied[0].id).toBe('good');
    // снимок хранит только he_planner_apply: чужие/неразрешённые ключи отброшены
    expect(parsed.applied[0].undo.keys).toEqual({ he_planner_apply: 'PAYLOAD_V1' });

    const many = Array.from({ length: 60 }, (_, i) => ({
      id: `r${i}`,
      itemId: `item${i}`,
      joint: 'knee',
      kind: 'regress',
      appliedAt: 't',
      undo: { keys: {} },
    }));
    localStorage.setItem(PAIN_RESPONSE_KEY, JSON.stringify({ version: 1, applied: many }));
    const capped = listAppliedPainResponses();
    expect(capped).toHaveLength(50);
    expect(capped[0].id).toBe('r10');
    expect(capped[49].id).toBe('r59');
  });

  it('restorePlannerSnapshot: пишет только he_planner_apply, чужие ключи и пустой снимок не трогает', () => {
    expect(applyPainResponse({ id: '', joint: 'knee', kind: 'regress' })).toBeNull();
    expect(applyPainResponse({ id: 'x', joint: '', kind: 'regress' })).toBeNull();
    expect(applyPainResponse({ id: 'x', joint: 'knee', kind: 'hack' as never })).toBeNull();

    localStorage.setItem('he_user_programs', 'KEEP_PROGRAMS');
    localStorage.setItem('he_env', 'KEEP');
    const ok = restorePlannerSnapshot({
      keys: { he_planner_apply: 'RESTORED', he_user_programs: 'HACKED', he_env: 'HACKED' },
    });
    expect(ok).toBe(true);
    expect(localStorage.getItem('he_planner_apply')).toBe('RESTORED');
    expect(localStorage.getItem('he_user_programs')).toBe('KEEP_PROGRAMS');
    expect(localStorage.getItem('he_env')).toBe('KEEP');

    expect(restorePlannerSnapshot({ keys: {} })).toBe(false);
    expect(restorePlannerSnapshot(null)).toBe(false);

    // Гигантский снимок не обрезается (обрезка сломала бы JSON) — ключ пропускается.
    localStorage.setItem('he_planner_apply', 'KEEP_PAYLOAD');
    expect(restorePlannerSnapshot({ keys: { he_planner_apply: 'x'.repeat(1_000_001) } })).toBe(false);
    expect(localStorage.getItem('he_planner_apply')).toBe('KEEP_PAYLOAD');
  });

  it('painResponseAppliedLocalDate: локальная дата применения, невалидное → null', () => {
    expect(painResponseAppliedLocalDate(localNoonIso(2026, 11, 30))).toBe('2026-12-30');
    expect(painResponseAppliedLocalDate(localNoonIso(2026, 11, 25))).toBe('2026-12-25');
    expect(painResponseAppliedLocalDate('')).toBeNull();
    expect(painResponseAppliedLocalDate('not-a-date')).toBeNull();
  });
});
