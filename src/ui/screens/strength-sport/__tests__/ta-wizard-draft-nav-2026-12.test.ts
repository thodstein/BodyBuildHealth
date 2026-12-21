/**
 * ta-wizard-draft-nav-2026-12.test.ts — юнит-тесты навигации/черновика мастера ТА-стронг
 * и чек-листа «Готовность к сборке» (Волна 5, паритет с BB-Auto: bb-auto-nav).
 */
import { describe, it, expect } from 'vitest';
import {
  SS_WIZARD_DRAFT_KEY,
  SS_STEPS,
  resolveSsOpenStep,
  parseSsWizardDraft,
  serializeSsWizardDraft,
  buildSSReadinessChecks,
  applySSReadinessFix,
  SS_QUICK_STARTS,
  buildSSQuickStartPatch,
  quickStartNote,
  SS_DEMO_WORKMAX_SEEDS,
  isSeededDemoWorkMax,
  demoWorkMaxKeys,
  normalizeTaperWeeks,
  userWorkMaxKeysOf,
} from '../strength-sport-wizard-nav';

describe('SS_STEPS / resolveSsOpenStep', () => {
  it('ключ черновика и порядок шагов 1–7 + «Инструменты» (Про)', () => {
    expect(SS_WIZARD_DRAFT_KEY).toBe('he_ss_wizard_draft_v1');
    expect(SS_STEPS).toEqual(['params', 'athlete', 'outside', 'split', 'plan', 'quality', 'export', 'tools']);
  });

  it('валидные шаги возвращаются как есть при наличии плана (tools в Обычном → export)', () => {
    for (const s of SS_STEPS) {
      if (s === 'tools') expect(resolveSsOpenStep(s, true)).toBe('export');
      else expect(resolveSsOpenStep(s, true)).toBe(s);
    }
  });

  it('без плана шаги plan/quality/export/tools откатываются на split; params/athlete/outside/split остаются', () => {
    for (const s of ['params', 'athlete', 'outside', 'split'] as const) {
      expect(resolveSsOpenStep(s, false)).toBe(s);
    }
    for (const s of ['plan', 'quality', 'export', 'tools'] as const) {
      expect(resolveSsOpenStep(s, false)).toBe('split');
    }
  });

  it('мусор/не-строка/неизвестный шаг → params (независимо от hasPlan)', () => {
    for (const bad of [null, undefined, 0, 42, '', 'nope', 'PLAN', {}, []]) {
      expect(resolveSsOpenStep(bad, false)).toBe('params');
      expect(resolveSsOpenStep(bad, true)).toBe('params');
    }
  });
});

describe('parseSsWizardDraft / serializeSsWizardDraft', () => {
  it('round-trip: step + поля сохраняются, v=1, step/v не утекают в data', () => {
    const draft = {
      step: 'quality',
      mode: 'strongman',
      goal: 'peaking',
      weeks: 8,
      days: 4,
      weakPoints: ['jerk_drive'],
      outsideEnabled: true,
    };
    const raw = serializeSsWizardDraft(draft as any);
    const parsedObj = JSON.parse(raw);
    expect(parsedObj.v).toBe(1);
    expect(parsedObj.step).toBe('quality');

    const parsed = parseSsWizardDraft(raw);
    expect(parsed).toBeTruthy();
    expect(parsed!.step).toBe('quality');
    expect(parsed!.data).toEqual({
      mode: 'strongman',
      goal: 'peaking',
      weeks: 8,
      days: 4,
      weakPoints: ['jerk_drive'],
      outsideEnabled: true,
    });
    expect('v' in parsed!.data).toBe(false);
    expect('step' in parsed!.data).toBe(false);
  });

  it('null/пустая строка/битый JSON/не-объект → null', () => {
    expect(parseSsWizardDraft(null)).toBeNull();
    expect(parseSsWizardDraft('')).toBeNull();
    expect(parseSsWizardDraft('   ')).toBeNull();
    expect(parseSsWizardDraft('{bad')).toBeNull();
    expect(parseSsWizardDraft('null')).toBeNull();
    expect(parseSsWizardDraft('42')).toBeNull();
    expect(parseSsWizardDraft('"строка"')).toBeNull();
    expect(parseSsWizardDraft('[]')).toBeNull();
  });

  it('чужой/отсутствующий v → null', () => {
    expect(parseSsWizardDraft(JSON.stringify({ step: 'split', mode: 'strongman' }))).toBeNull();
    expect(parseSsWizardDraft(JSON.stringify({ v: 2, step: 'split' }))).toBeNull();
    expect(parseSsWizardDraft(JSON.stringify({ v: '1', step: 'split' }))).toBeNull();
    expect(parseSsWizardDraft(JSON.stringify({ v: 99 }))).toBeNull();
  });

  it('валидный v без step / с чужим step → { data } без step', () => {
    const noStep = parseSsWizardDraft(JSON.stringify({ v: 1, mode: 'hybrid' }));
    expect(noStep).toEqual({ data: { mode: 'hybrid' } });
    const badStep = parseSsWizardDraft(JSON.stringify({ v: 1, step: 'nope', weeks: 6 }));
    expect(badStep).toEqual({ data: { weeks: 6 } });
    expect(badStep!.step).toBeUndefined();
  });

  it('терпимо читает вложенный data-объект', () => {
    const parsed = parseSsWizardDraft(JSON.stringify({ v: 1, step: 'athlete', data: { goal: 'peaking' }, weeks: 5 }));
    expect(parsed).toEqual({ step: 'athlete', data: { goal: 'peaking', weeks: 5 } });
  });
});

describe('buildSSReadinessChecks — ПМ', () => {
  const fullWL = { backSquat: 140, frontSquat: 120, deadlift: 180, snatch: 80, cleanJerk: 100, overheadPress: 70 };

  it('пустой workMax (ТА) → warn с placeholder/ПМ и переходом к параметрам', () => {
    const checks = buildSSReadinessChecks({ mode: 'weightlifting', workMax: {} });
    const wm = checks.find((c) => c.id === 'workmax')!;
    expect(wm.status).toBe('warn');
    expect(wm.text).toContain('placeholder');
    expect(wm.text).toContain('ПМ не заданы');
    expect(wm.action).toBe('params');
    expect(wm.actionLabel).toBe('К ПМ');
  });

  it('частичный workMax (ТА): frontSquat выводится из backSquat (85%) — не placeholder; warn по реально недостающим', () => {
    const checks = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    });
    const wm = checks.find((c) => c.id === 'workmax')!;
    expect(wm.status).toBe('warn');
    expect(wm.text).toContain('частичны');
    expect(wm.text).toContain('placeholder');
    expect(wm.text).toContain('deadlift');
    expect(wm.text).toContain('overheadPress');
    expect(wm.text).not.toContain('frontSquat');
    expect(wm.action).toBe('params');
  });

  it('ТА без явного frontSquat (есть backSquat) → ok без placeholder и счётчик эффективно 6/6; скрытые SM-дефолты не дают «частичны»', () => {
    const wm = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: {
        snatch: 80,
        cleanJerk: 100,
        backSquat: 140,
        deadlift: 180,
        overheadPress: 70,
        yokeWalk: 200,
      },
    }).find((c) => c.id === 'workmax')!;
    expect(wm.status).toBe('ok');
    expect(wm.text).toContain('ПМ заданы полностью (6/6)');
    expect(wm.text).not.toContain('placeholder');

    const hidden = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: { yokeWalk: 200, farmersWalk: 140 },
    }).find((c) => c.id === 'workmax')!;
    expect(hidden.status).toBe('warn');
    expect(hidden.text).toContain('ПМ не заданы');
    expect(hidden.text).not.toContain('частичны');
  });

  it('полный workMax (ТА) → ok без кнопки', () => {
    const checks = buildSSReadinessChecks({ mode: 'weightlifting', workMax: fullWL });
    const wm = checks.find((c) => c.id === 'workmax')!;
    expect(wm.status).toBe('ok');
    expect(wm.text).toContain('ПМ заданы');
    expect(wm.action).toBeUndefined();
  });

  it('засеянный демо-набор (без пользовательского персиста) → warn про демо, а не «полностью (5/6)»', () => {
    const wm = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: { ...SS_DEMO_WORKMAX_SEEDS },
    }).find((c) => c.id === 'workmax')!;
    expect(wm.status).toBe('warn');
    expect(wm.text).toContain('демо-значения по умолчанию');
    expect(wm.text).toContain('1 Параметры');
    expect(wm.text).not.toContain('полностью');
    expect(wm.action).toBe('params');

    expect(isSeededDemoWorkMax(SS_DEMO_WORKMAX_SEEDS)).toBe(true);
    expect(isSeededDemoWorkMax({ ...SS_DEMO_WORKMAX_SEEDS, frontSquat: 100 })).toBe(false);
    expect(isSeededDemoWorkMax(fullWL)).toBe(false);

    // Пользовательские ПМ (legacy-флаг персиста) даже при совпадении чисел — уже не демо.
    const user = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: { ...SS_DEMO_WORKMAX_SEEDS },
      hasUserWorkMax: true,
    }).find((c) => c.id === 'workmax')!;
    expect(user.status).toBe('ok');
    expect(user.text).toContain('ПМ заданы полностью');
  });

  it('per-key демо: введён только snatch → оставшиеся seed-ключи демо (не «полностью 6/6»)', () => {
    const wm = { ...SS_DEMO_WORKMAX_SEEDS, snatch: 80 };
    expect(demoWorkMaxKeys(wm, ['snatch'])).toEqual([
      'backSquat',
      'deadlift',
      'cleanJerk',
      'overheadPress',
      'yokeWalk',
      'farmersWalk',
      'atlasStone',
    ]);
    const wmPartial = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: wm,
      userWorkMaxKeys: ['snatch'],
    }).find((c) => c.id === 'workmax')!;
    expect(wmPartial.status).toBe('warn');
    expect(wmPartial.text).toContain('демо-значения по умолчанию');
    expect(wmPartial.text).toContain('backSquat');
    expect(wmPartial.text).toContain('deadlift');
    expect(wmPartial.text).toContain('cleanJerk');
    expect(wmPartial.text).toContain('overheadPress');
    expect(wmPartial.text).toContain('введите свои на шаге «1 Параметры»');
    expect(wmPartial.text).not.toContain('полностью');
    expect(wmPartial.action).toBe('params');

    // Все mode-релевантные ключи отмечены пользовательскими → full 6/6 (frontSquat производный).
    const userAll = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: wm,
      userWorkMaxKeys: ['snatch', 'backSquat', 'deadlift', 'cleanJerk', 'overheadPress'],
    }).find((c) => c.id === 'workmax')!;
    expect(userAll.status).toBe('ok');
    expect(userAll.text).toContain('ПМ заданы полностью (6/6)');

    // userWorkMaxKeys как карта ключей тоже поддерживается.
    expect(demoWorkMaxKeys(wm, { snatch: true, backSquat: true })).not.toContain('snatch');
    expect(demoWorkMaxKeys(wm, { snatch: true, backSquat: true })).not.toContain('backSquat');
  });

  it('стронг: нужен хотя бы 1 ивент + присед/тяга; пустой/частичный/полный', () => {
    const empty = buildSSReadinessChecks({ mode: 'strongman', workMax: {} }).find((c) => c.id === 'workmax')!;
    expect(empty.status).toBe('warn');
    expect(empty.text).toContain('ПМ не заданы');

    // Волна 13 (per-key): значения отличаются от seed, иначе это были бы демо-ключи.
    const eventOnly = buildSSReadinessChecks({
      mode: 'strongman',
      workMax: { yokeWalk: 210 } as any,
    }).find((c) => c.id === 'workmax')!;
    expect(eventOnly.status).toBe('warn');
    expect(eventOnly.text).toContain('частичны');

    const baseOnly = buildSSReadinessChecks({
      mode: 'strongman',
      workMax: { backSquat: 170 } as any,
    }).find((c) => c.id === 'workmax')!;
    expect(baseOnly.status).toBe('warn');
    expect(baseOnly.text).toContain('ивент');

    // Волна 13 (per-key): yokeWalk=200 совпадает с seed — без user-ключа это ещё демо.
    const seededEvent = buildSSReadinessChecks({
      mode: 'strongman',
      workMax: { yokeWalk: 200, deadlift: 200 } as any,
    }).find((c) => c.id === 'workmax')!;
    expect(seededEvent.status).toBe('warn');
    expect(seededEvent.text).toContain('yokeWalk');
    expect(seededEvent.action).toBe('params');

    const full = buildSSReadinessChecks({
      mode: 'strongman',
      workMax: { yokeWalk: 210, deadlift: 200 } as any,
    }).find((c) => c.id === 'workmax')!;
    expect(full.status).toBe('ok');
    expect(full.action).toBeUndefined();

    const fullWithKeys = buildSSReadinessChecks({
      mode: 'strongman',
      workMax: { yokeWalk: 200, deadlift: 200 } as any,
      userWorkMaxKeys: ['yokeWalk', 'deadlift'],
    }).find((c) => c.id === 'workmax')!;
    expect(fullWithKeys.status).toBe('ok');
  });
});

describe('buildSSReadinessChecks — цикл, даты, контест', () => {
  it('цикл выбран и не заблокирован → ok с названием; без цикла → нейтральный ok', () => {
    const ok = buildSSReadinessChecks({
      mode: 'weightlifting',
      cycleId: 'c1',
      cycleTitle: 'Общая база',
    }).find((c) => c.id === 'cycle')!;
    expect(ok.status).toBe('ok');
    expect(ok.text).toContain('Общая база');

    const none = buildSSReadinessChecks({ mode: 'weightlifting' }).find((c) => c.id === 'cycle')!;
    expect(none.status).toBe('ok');
    expect(none.text).toContain('параметрический');
  });

  it('заблокированный цикл → warn с «заблокирован»/«подтверждение» и кнопкой к параметрам', () => {
    const blocked = buildSSReadinessChecks({
      mode: 'weightlifting',
      cycleId: 'bg',
      cycleBlocked: 'Болгарский daily-max — нужно явное согласие (чекбокс)',
    }).find((c) => c.id === 'cycle')!;
    expect(blocked.status).toBe('warn');
    expect(blocked.text).toMatch(/заблокирован/i);
    expect(blocked.text).toMatch(/подтверждение/i);
    expect(blocked.action).toBe('params');
  });

  it('даты: старт позже конкурса → warn «тейпер не построится» + переход к атлету', () => {
    const bad = buildSSReadinessChecks({
      mode: 'weightlifting',
      startDate: '2027-01-10',
      competitionDate: '2027-01-05',
    }).find((c) => c.id === 'dates')!;
    expect(bad.status).toBe('warn');
    expect(bad.text).toContain('позже даты соревнования');
    expect(bad.text).toContain('тейпер не построится');
    expect(bad.action).toBe('athlete');
    expect(bad.actionLabel).toBe('К атлету');
  });

  it('даты: валидный порядок → ok с датой; без даты → нейтрально ok', () => {
    const good = buildSSReadinessChecks({
      mode: 'weightlifting',
      startDate: '2027-01-04',
      competitionDate: '2027-03-01',
    }).find((c) => c.id === 'dates')!;
    expect(good.status).toBe('ok');
    expect(good.text).toContain('2027-03-01');
    expect(good.text).toContain('учтена');

    const neutral = buildSSReadinessChecks({ mode: 'weightlifting' }).find((c) => c.id === 'dates')!;
    expect(neutral.status).toBe('ok');
    expect(neutral.text).toContain('не задана');
  });

  it('стронг: контест отсутствует → warning (не блок), задан → ok; у ТА пункта контеста нет', () => {
    const wl = buildSSReadinessChecks({ mode: 'weightlifting' });
    expect(wl.find((c) => c.id === 'contest')).toBeUndefined();

    const noContest = buildSSReadinessChecks({ mode: 'strongman', hasContest: false }).find((c) => c.id === 'contest')!;
    expect(noContest.status).toBe('warn');
    expect(noContest.text).toContain('Контест не задан');
    expect(noContest.action).toBeUndefined();

    const hasContest = buildSSReadinessChecks({ mode: 'strongman', hasContest: true }).find((c) => c.id === 'contest')!;
    expect(hasContest.status).toBe('ok');
  });
});

describe('Волна 6: autofix готовности (applySSReadinessFix) и fix у warn-пунктов', () => {
  it('fix есть только у warn-цикла (сброс цикла) и warn-дат (убрать дату пика); у ПМ/контеста — нет', () => {
    const blocked = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: {},
      cycleId: 'ss-ta-bulgarian',
      cycleBlocked: 'Болгарский daily-max — только advanced/enhanced',
      startDate: '2027-02-08',
      competitionDate: '2027-02-01',
    });
    const cycle = blocked.find((c) => c.id === 'cycle')!;
    expect(cycle.status).toBe('warn');
    expect(cycle.fix).toEqual({ id: 'clear_cycle', label: 'Сбросить цикл' });

    const dates = blocked.find((c) => c.id === 'dates')!;
    expect(dates.status).toBe('warn');
    expect(dates.fix).toEqual({ id: 'clear_competition_date', label: 'Убрать дату пика' });

    const workmax = blocked.find((c) => c.id === 'workmax')!;
    expect(workmax.status).toBe('warn');
    expect(workmax.fix).toBeUndefined();

    const sm = buildSSReadinessChecks({ mode: 'strongman', hasContest: false });
    const contest = sm.find((c) => c.id === 'contest')!;
    expect(contest.status).toBe('warn');
    expect(contest.fix).toBeUndefined();
  });

  it('ok-статусы (цикл не заблокирован / даты валидны / дата не задана) fix не получают', () => {
    const okCycle = buildSSReadinessChecks({
      mode: 'weightlifting',
      cycleId: 'ss-ta-general-8',
      cycleTitle: 'Общая база',
    }).find((c) => c.id === 'cycle')!;
    expect(okCycle.status).toBe('ok');
    expect(okCycle.fix).toBeUndefined();

    const okDates = buildSSReadinessChecks({
      mode: 'weightlifting',
      startDate: '2027-01-04',
      competitionDate: '2027-03-01',
    }).find((c) => c.id === 'dates')!;
    expect(okDates.status).toBe('ok');
    expect(okDates.fix).toBeUndefined();

    const noDates = buildSSReadinessChecks({ mode: 'weightlifting' }).find((c) => c.id === 'dates')!;
    expect(noDates.status).toBe('ok');
    expect(noDates.fix).toBeUndefined();
  });

  it('applySSReadinessFix clear_cycle: ok с патчем и текстом; без цикла — ok:false без патча', () => {
    const input = { mode: 'weightlifting' as const, cycleId: 'ss-ta-bulgarian' };
    const frozen = JSON.stringify(input);
    const res = applySSReadinessFix(input, 'clear_cycle');
    expect(res).toEqual({ ok: true, patch: { cycleId: '' }, text: 'Цикл сброшен — будет параметрический план' });
    expect(JSON.stringify(input)).toBe(frozen);
    expect(applySSReadinessFix(input, 'clear_cycle')).toEqual(res);

    for (const cycleId of ['', '   ', null, undefined]) {
      expect(applySSReadinessFix({ mode: 'weightlifting', cycleId }, 'clear_cycle')).toEqual({
        ok: false,
        patch: {},
        text: 'Цикл уже не выбран',
      });
    }
  });

  it('applySSReadinessFix clear_competition_date: ok при заданной дате; иначе ok:false', () => {
    const input = { mode: 'weightlifting' as const, competitionDate: '2027-02-01' };
    const res = applySSReadinessFix(input, 'clear_competition_date');
    expect(res).toEqual({
      ok: true,
      patch: { competitionDate: '' },
      text: 'Дата пика убрана — план без привязки к старту',
    });
    // Только competitionDate — ключа cycleId в патче нет.
    expect(Object.keys(res.patch)).toEqual(['competitionDate']);
    expect(input.competitionDate).toBe('2027-02-01');

    for (const competitionDate of ['', '  ', null, undefined]) {
      expect(applySSReadinessFix({ mode: 'weightlifting', competitionDate }, 'clear_competition_date')).toEqual({
        ok: false,
        patch: {},
        text: 'Дата пика не задана',
      });
    }
  });
});

describe('Волна 6: quick-start пресеты параметров (заготовки, не рекомендация)', () => {
  it('SS_QUICK_STARTS: base и pro с метками и честными примечаниями', () => {
    expect(SS_QUICK_STARTS.map((p) => p.id)).toEqual(['base', 'pro']);
    const [base, pro] = SS_QUICK_STARTS;
    expect(base.label).toBe('Базовый старт');
    expect(base.note).toContain('не рекомендация');
    expect(base.note).toContain('8 нед × 3 дн');
    expect(pro.label).toBe('Силовой PRO');
    expect(pro.note).toContain('не рекомендация');
    expect(pro.note).toContain('12 нед × 4 дн');
    expect(pro.note).toContain('DUP');
  });

  it('base: ТА, сила, новичок, 8×3, база первой, без цикла/волны, авто-делод', () => {
    const p = buildSSQuickStartPatch('base');
    expect(p).toMatchObject({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'beginner',
      weeks: 8,
      days: 3,
      methodology: 'compound_first',
      dupMode: 'off',
      intensityTech: 'none',
      volumeWaveScope: 'all',
      waveMode: 'all',
      volumeWavePct: 0,
      waveByLift: { snatch: 0, cleanJerk: 0, squat: 0, pull: 0 },
      autoDeload: true,
      conditioningDay: false,
      cycleId: '',
    });
  });

  it('pro: 12×4, DUP тяж/лёгк, волна по лифтам ±10%, авто-делод, цикл не выбирается', () => {
    const p = buildSSQuickStartPatch('pro');
    expect(p).toMatchObject({
      goal: 'strength',
      level: 'intermediate',
      weeks: 12,
      days: 4,
      methodology: 'compound_first',
      dupMode: 'heavy_light',
      intensityTech: 'none',
      volumeWaveScope: 'all',
      waveMode: 'byLift',
      volumeWavePct: 10,
      waveByLift: { snatch: 10, cleanJerk: 10, squat: 10, pull: 10 },
      autoDeload: true,
      conditioningDay: false,
      cycleId: '',
    });
    expect('mode' in p).toBe(false);
  });

  it('пресеты не трогают ПМ/даты/пол/возраст/травмы/оборудование/контест/время сессий', () => {
    const forbidden = [
      'workMax',
      'competitionDate',
      'startDate',
      'meet2Date',
      'meet3Date',
      'sex',
      'bodyweight',
      'age',
      'injuries',
      'equipment',
      'mobility',
      'contest',
      'sessionTime',
      'weightCutKg',
    ];
    for (const p of SS_QUICK_STARTS) {
      for (const k of forbidden) expect(Object.prototype.hasOwnProperty.call(p.patch, k)).toBe(false);
    }
  });

  it('buildSSQuickStartPatch возвращает глубокую копию: мутация результата не меняет пресет и следующий вызов', () => {
    const a = buildSSQuickStartPatch('pro');
    const preset = SS_QUICK_STARTS.find((p) => p.id === 'pro')!;
    expect(a).not.toBe(preset.patch);
    expect(a.waveByLift).not.toBe(preset.patch.waveByLift);
    a.weeks = 99;
    if (a.waveByLift) a.waveByLift.snatch = 99;
    expect(preset.patch.weeks).toBe(12);
    expect(preset.patch.waveByLift!.snatch).toBe(10);
    const b = buildSSQuickStartPatch('pro');
    expect(b.weeks).toBe(12);
    expect(b.waveByLift!.snatch).toBe(10);
  });

  it('quickStartNote отдаёт примечание с дисклеймером; неизвестный id → пустая строка', () => {
    expect(quickStartNote('base')).toContain('не рекомендация');
    expect(quickStartNote('pro')).toContain('не рекомендация');
    expect(quickStartNote('nope' as any)).toBe('');
  });
});

describe('normalizeTaperWeeks / userWorkMaxKeysOf', () => {
  it('taperWeeks: 3 → 2, 0/1/2 сохраняются, мусор → fallback', () => {
    expect(normalizeTaperWeeks(3)).toBe(2);
    expect(normalizeTaperWeeks('3')).toBe(2);
    expect(normalizeTaperWeeks(99)).toBe(2);
    expect(normalizeTaperWeeks(0)).toBe(0);
    expect(normalizeTaperWeeks(1)).toBe(1);
    expect(normalizeTaperWeeks(2)).toBe(2);
    expect(normalizeTaperWeeks(-1)).toBe(0);
    expect(normalizeTaperWeeks(undefined)).toBe(1);
    expect(normalizeTaperWeeks('abc')).toBe(1);
    expect(normalizeTaperWeeks(null, 2)).toBe(2);
  });

  it('userWorkMaxKeysOf: явный список пересекается с wm; без списка seed-значения демо, отличия — свои', () => {
    const wm = { ...SS_DEMO_WORKMAX_SEEDS, frontSquat: 100, frameCarry: 123 };
    expect(userWorkMaxKeysOf(wm, ['snatch', 'frameCarry', 'nope'])).toEqual(['snatch', 'frameCarry']);
    expect(userWorkMaxKeysOf(wm, [])).toEqual([]);
    const derived = userWorkMaxKeysOf(wm, undefined);
    expect(derived).toContain('frontSquat');
    expect(derived).toContain('frameCarry');
    expect(derived).not.toContain('snatch');
    expect(derived).not.toContain('backSquat');
    expect(userWorkMaxKeysOf({ ...SS_DEMO_WORKMAX_SEEDS, snatch: 80 }, undefined)).toEqual(['snatch']);
    expect(userWorkMaxKeysOf(null, undefined)).toEqual([]);
  });
});
