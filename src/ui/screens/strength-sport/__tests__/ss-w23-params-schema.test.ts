/**
 * ss-w23-params-schema.test.ts — W4C (TP-B-01-движок): ratchet-тест схемы параметров
 * StrengthSportInput (87 полей + volumeWaveByLift), доступность по режимам Б/О/П,
 * валидация диапазонов/типов и нормализация (без мутаций входа).
 */
import { describe, it, expect } from 'vitest';
import {
  STRENGTH_SPORT_PARAM_SPECS,
  STRENGTH_SPORT_PARAM_KEYS,
  paramsForWorkMode,
  validateStrengthSportParams,
  normalizeStrengthSportParams,
  type StrengthSportParamGroup,
  type StrengthSportWorkMode,
} from '../strength-sport-params-schema';

/** 87 top-level полей StrengthSportInput из strength-sport.types.ts (порядок интерфейса). */
const EXPECTED_INPUT_KEYS: string[] = [
  'mode',
  'goal',
  'level',
  'weeks',
  'daysPerWeek',
  'sessionsPerWeekActual',
  'workMax',
  'beginnerReadiness',
  'femaleScreen',
  'wlCategoryKg',
  'femalePhaseMode',
  'femaleCycleStartDate',
  'femaleCycleLengthDays',
  'femaleLutealVolumePct',
  'femaleSymptomVolumePct',
  'checkinScore',
  'readinessSafety',
  'volumeWaveScope',
  'tireFixedMass',
  'mastersVolumePct',
  'entryTotalKg',
  'attemptsFromForecast',
  'hrvZone',
  'bodyweight',
  'sex',
  'age',
  'trainingYears',
  'equipment',
  'injuries',
  'mobilityRestrictions',
  'favoriteExercises',
  'excludedExercises',
  'outsideLoad',
  'allowExotic',
  'avoidAxialLoad',
  'bodyweightCapability',
  'weakPoints',
  'diagnosticLevel',
  'focus',
  'dupMode',
  'intensityTech',
  'methodology',
  'peds',
  'pedContext',
  'pedDoses',
  'courseIntensity',
  'bodyFat',
  'leanMass',
  'hrvMs',
  'hrvHistory',
  'sleepHours',
  'stressLevel',
  'labMrvMultiplier',
  'calorieSurplus',
  'proteinPerKg',
  'patternId',
  'cycleId',
  'cycleMode',
  'cycleConsent',
  'competitionDate',
  'startDate',
  'acwr',
  'velocityLossPct',
  'velocityHistory',
  'cardioSuggested',
  'taperWeeks',
  'volumeWavePct',
  'diaryTrend',
  'weightCutKg',
  'weightCutProtocolSS',
  'weightCutProtocol',
  'contest',
  'contestStrategy',
  'useContestTaper',
  'weightClass',
  'rpeCap',
  'deadliftGrip',
  'blockModel',
  'autoDeload',
  'conditioningDay',
  'openerSingles',
  'sessionTime',
  'sessionDurationCapMin',
  'medleyPreview',
  'medleyEvents',
  'userWorkMaxKeys',
  'workMode',
];

const EXTRA_ALIAS_KEYS: string[] = ['volumeWaveByLift'];
const EXPECTED_ALL_KEYS: string[] = [...EXPECTED_INPUT_KEYS, ...EXTRA_ALIAS_KEYS];

const VALID_GROUPS: StrengthSportParamGroup[] = [
  'sport',
  'dates',
  'frequency',
  'athlete',
  'workmax',
  'equipment',
  'safety',
  'readiness',
  'outside',
  'methodology',
  'ped',
  'contest',
  'weightcut',
  'season',
  'other',
];
const VALID_TYPES = ['string', 'number', 'boolean', 'enum', 'array', 'object'];
const VALID_SOURCES = ['user', 'derived', 'default'];
const VALID_EFFECTS = ['plan', 'advisory', 'snapshot', 'none'];
const VALID_MODES: StrengthSportWorkMode[] = ['quick', 'normal', 'pro'];

const EXPECTED_QUICK_KEYS = [
  'mode',
  'goal',
  'level',
  'weeks',
  'daysPerWeek',
  'workMax',
  'userWorkMaxKeys',
  'startDate',
  'competitionDate',
  'equipment',
  'injuries',
  'mobilityRestrictions',
  'excludedExercises',
  'cycleId',
  'cycleMode',
  'readinessSafety',
  'hrvHistory',
  'workMode',
  'pedContext',
];

const specByKey = (key: string) => STRENGTH_SPORT_PARAM_SPECS.find((s) => s.key === key);
const keysOf = (mode: StrengthSportWorkMode) => paramsForWorkMode(mode).map((s) => s.key);

describe('W4C / TP-B-01: ratchet схемы параметров (87 + volumeWaveByLift)', () => {
  it('87 полей StrengthSportInput + volumeWaveByLift = 88 спек, ключи совпадают с ожидаемым списком', () => {
    expect(EXPECTED_INPUT_KEYS.length).toBe(87);
    expect(EXPECTED_ALL_KEYS.length).toBe(88);
    expect(STRENGTH_SPORT_PARAM_SPECS.length).toBe(88);
    expect(STRENGTH_SPORT_PARAM_KEYS.length).toBe(88);
    expect([...STRENGTH_SPORT_PARAM_KEYS].sort()).toEqual([...EXPECTED_ALL_KEYS].sort());
    expect(STRENGTH_SPORT_PARAM_KEYS).toEqual(STRENGTH_SPORT_PARAM_SPECS.map((s) => s.key));

    const unique = new Set(STRENGTH_SPORT_PARAM_KEYS);
    expect(unique.size).toBe(88);

    // 87 объявленных полей типа + отдельная UI/алиас-спека volumeWaveByLift
    const declared = STRENGTH_SPORT_PARAM_KEYS.filter((k) => !EXTRA_ALIAS_KEYS.includes(k));
    expect([...declared].sort()).toEqual([...EXPECTED_INPUT_KEYS].sort());

    const alias = specByKey('volumeWaveByLift');
    expect(alias).toBeTruthy();
    expect(alias!.impacts).toContain('UI/алиас');
  });

  it('каждая спека: непустые labelRu/impacts, валидные group/type/source/effect/modes/options', () => {
    for (const spec of STRENGTH_SPORT_PARAM_SPECS) {
      expect(typeof spec.key).toBe('string');
      expect(spec.key.trim().length).toBeGreaterThan(0);
      expect(spec.labelRu.trim().length).toBeGreaterThan(0);
      expect(spec.impacts.trim().length).toBeGreaterThan(0);
      expect(VALID_GROUPS).toContain(spec.group);
      expect(VALID_TYPES).toContain(spec.type);
      expect(VALID_SOURCES).toContain(spec.source);
      expect(VALID_EFFECTS).toContain(spec.effect);

      expect(Array.isArray(spec.modes)).toBe(true);
      expect(spec.modes.length).toBeGreaterThan(0);
      expect(new Set(spec.modes).size).toBe(spec.modes.length);
      for (const m of spec.modes) expect(VALID_MODES).toContain(m);

      if (spec.type === 'enum') {
        expect(Array.isArray(spec.options)).toBe(true);
        expect(spec.options!.length).toBeGreaterThan(0);
        for (const o of spec.options!) expect(typeof o).toBe('string');
      }
      if (spec.min !== undefined && spec.max !== undefined) {
        expect(spec.min).toBeLessThanOrEqual(spec.max);
      }
      if (spec.step !== undefined) expect(spec.step).toBeGreaterThan(0);

      if (spec.defaultValue !== undefined && spec.defaultValue !== null) {
        if (spec.type === 'number') expect(typeof spec.defaultValue).toBe('number');
        if (spec.type === 'boolean') expect(typeof spec.defaultValue).toBe('boolean');
        if (spec.type === 'string') expect(typeof spec.defaultValue).toBe('string');
        if (spec.type === 'enum') {
          expect(typeof spec.defaultValue).toBe('string');
          expect(spec.options).toContain(spec.defaultValue);
        }
        if (spec.type === 'array') expect(Array.isArray(spec.defaultValue)).toBe(true);
      }
    }
  });

  it('опции enum соответствуют типам движка (mode/goal/level/…/cycleMode)', () => {
    const expectedOptions: Record<string, string[]> = {
      mode: ['weightlifting', 'strongman', 'hybrid'],
      goal: ['strength', 'hypertrophy', 'peaking', 'technique', 'maintenance'],
      level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
      sex: ['male', 'female'],
      sessionTime: ['morning', 'evening'],
      femalePhaseMode: ['off', 'calendar', 'symptoms'],
      volumeWaveScope: ['all', 'classics', 'accessories'],
      focus: ['snatch', 'clean', 'squat', 'overhead', 'carry', 'stone'],
      dupMode: ['off', 'heavy_light', 'wave'],
      intensityTech: ['none', 'cluster'],
      methodology: ['compound_first', 'pre_exhaust', 'post_exhaust'],
      diagnosticLevel: ['ok', 'warn', 'critical'],
      contestStrategy: ['conservative', 'balanced', 'aggressive'],
      deadliftGrip: ['overhand', 'straps', 'mixed'],
      blockModel: ['strong5', 'toro4', 'wave'],
      cycleMode: ['faithful', 'adapt'],
      courseIntensity: ['mild', 'moderate', 'heavy'],
    };
    for (const [key, options] of Object.entries(expectedOptions)) {
      const spec = specByKey(key);
      expect(spec, key).toBeTruthy();
      expect(spec!.type).toBe('enum');
      expect(spec!.options).toEqual(options);
    }
  });
});

describe('W4C: режимы Б/О/П (quick ⊆ normal ⊆ pro)', () => {
  it('quick ⊆ normal ⊆ pro; pro содержит все 88 спек; quick — ровно 19 ключевых/safety', () => {
    const quick = keysOf('quick');
    const normal = keysOf('normal');
    const pro = keysOf('pro');
    expect(quick.length).toBe(19);
    expect(new Set(quick).size).toBe(quick.length);
    expect([...quick].sort()).toEqual([...EXPECTED_QUICK_KEYS].sort());
    expect(quick.length).toBeLessThan(normal.length);
    expect(normal.length).toBeLessThan(pro.length);
    expect(pro.length).toBe(88);
    expect(new Set(pro)).toEqual(new Set(EXPECTED_ALL_KEYS));

    const normalSet = new Set(normal);
    const proSet = new Set(pro);
    for (const k of quick) expect(normalSet.has(k)).toBe(true);
    for (const k of normal) expect(proSet.has(k)).toBe(true);
  });

  it('в quick всегда есть safety-поля и ядро быстрого старта; про-параметры скрыты', () => {
    const quick = new Set(keysOf('quick'));
    for (const k of [
      'mode',
      'goal',
      'level',
      'weeks',
      'daysPerWeek',
      'startDate',
      'competitionDate',
      'equipment',
      'injuries',
      'excludedExercises',
      'mobilityRestrictions',
      'workMax',
      'cycleId',
      'cycleMode',
    ]) {
      expect(quick.has(k), k).toBe(true);
    }
    for (const k of [
      'methodology',
      'dupMode',
      'intensityTech',
      'volumeWavePct',
      'volumeWaveScope',
      'rpeCap',
      'blockModel',
      'deadliftGrip',
      'weightClass',
      'pedDoses',
      'courseIntensity',
      'useContestTaper',
    ]) {
      expect(quick.has(k), k).toBe(false);
    }
    // quick-спеки помечены режимом quick
    for (const spec of paramsForWorkMode('quick')) expect(spec.modes).toContain('quick');
  });

  it('paramsForWorkMode фильтрует по modes; неизвестный режим → normal', () => {
    for (const mode of VALID_MODES) {
      const specs = paramsForWorkMode(mode);
      expect(specs.length).toBeGreaterThan(0);
      for (const s of specs) expect(s.modes).toContain(mode);
      for (const s of STRENGTH_SPORT_PARAM_SPECS) {
        expect(specs.includes(s)).toBe(s.modes.includes(mode));
      }
    }
    const fallback = paramsForWorkMode('garbage' as StrengthSportWorkMode);
    expect(fallback.map((s) => s.key)).toEqual(keysOf('normal'));
  });
});

describe('W4C: validateStrengthSportParams', () => {
  it('диапазоны движка: weeks/daysPerWeek/taperWeeks/volumeWavePct/rpeCap/age/bodyweight/female', () => {
    const badCases: Array<[Record<string, unknown>, string]> = [
      [{ weeks: 1 }, 'weeks'],
      [{ weeks: 17 }, 'weeks'],
      [{ sessionDurationCapMin: 19 }, 'sessionDurationCapMin'],
      [{ sessionDurationCapMin: 301 }, 'sessionDurationCapMin'],
      [{ daysPerWeek: 1 }, 'daysPerWeek'],
      [{ daysPerWeek: 7 }, 'daysPerWeek'],
      [{ taperWeeks: 3 }, 'taperWeeks'],
      [{ taperWeeks: -1 }, 'taperWeeks'],
      [{ volumeWavePct: 21 }, 'volumeWavePct'],
      [{ volumeWavePct: -1 }, 'volumeWavePct'],
      [{ mastersVolumePct: 21 }, 'mastersVolumePct'],
      [{ femaleLutealVolumePct: 25 }, 'femaleLutealVolumePct'],
      [{ femaleSymptomVolumePct: 25 }, 'femaleSymptomVolumePct'],
      [{ femaleCycleLengthDays: 20 }, 'femaleCycleLengthDays'],
      [{ femaleCycleLengthDays: 36 }, 'femaleCycleLengthDays'],
      [{ rpeCap: 8 }, 'rpeCap'],
      [{ rpeCap: 10.5 }, 'rpeCap'],
      [{ age: 9 }, 'age'],
      [{ age: 101 }, 'age'],
      [{ bodyweight: 19 }, 'bodyweight'],
      [{ bodyweight: 301 }, 'bodyweight'],
      [{ checkinScore: 0 }, 'checkinScore'],
      [{ checkinScore: 6 }, 'checkinScore'],
      [{ trainingYears: -1 }, 'trainingYears'],
      [{ entryTotalKg: -1 }, 'entryTotalKg'],
      [{ weightCutKg: -1 }, 'weightCutKg'],
    ];
    for (const [input, key] of badCases) {
      const res = validateStrengthSportParams(input as any);
      expect(res.ok, JSON.stringify(input)).toBe(false);
      expect(
        res.errors.some((e) => e.key === key),
        `${JSON.stringify(input)} → ${JSON.stringify(res.errors)}`,
      ).toBe(true);
    }

    const boundaryOk = [
      { weeks: 2 },
      { weeks: 16 },
      { sessionDurationCapMin: 20 },
      { sessionDurationCapMin: 300 },
      { daysPerWeek: 2 },
      { daysPerWeek: 6 },
      { taperWeeks: 0 },
      { taperWeeks: 2 },
      { volumeWavePct: 0 },
      { volumeWavePct: 20 },
      { rpeCap: 8.5 },
      { rpeCap: 10 },
      { age: 10 },
      { age: 100 },
      { bodyweight: 20 },
      { bodyweight: 300 },
      { checkinScore: 1 },
      { checkinScore: 5 },
      { femaleCycleLengthDays: 21 },
      { femaleCycleLengthDays: 35 },
    ];
    for (const input of boundaryOk) {
      expect(validateStrengthSportParams(input as any).ok, JSON.stringify(input)).toBe(true);
    }
  });

  it('корректный input → ok; неизвестные ключи — warning (не error)', () => {
    const valid = validateStrengthSportParams({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      startDate: '2026-12-21',
      competitionDate: '2027-02-01',
      taperWeeks: 1,
      volumeWavePct: 10,
      volumeWaveScope: 'all',
      rpeCap: 9.5,
      age: 30,
      bodyweight: 80,
      bodyFat: 15,
      sex: 'male',
      equipment: ['barbell'],
      injuries: ['knee', { location: 'shoulder', type: 'strain' }],
      workMax: { snatch: 70, deadlift: 160 },
      focus: null,
      acwr: null,
      weightCutProtocol: null,
    });
    expect(valid.ok).toBe(true);
    expect(valid.errors).toEqual([]);
    expect(valid.warnings).toEqual([]);

    const withUnknown = validateStrengthSportParams({ weeks: 8, unknownField: 1, anotherGarbage: 'x' } as any);
    expect(withUnknown.ok).toBe(true);
    expect(withUnknown.errors).toEqual([]);
    expect(withUnknown.warnings.length).toBe(2);
    expect(withUnknown.warnings.join(' ')).toContain('unknownField');
  });

  it('NaN/неверный тип/enum/ISO/ACWR/workMax → error', () => {
    const typeBad: Array<[Record<string, unknown>, string]> = [
      [{ weeks: NaN }, 'weeks'],
      [{ weeks: Infinity }, 'weeks'],
      [{ weeks: '8' }, 'weeks'],
      [{ daysPerWeek: '3' }, 'daysPerWeek'],
      [{ autoDeload: 'true' }, 'autoDeload'],
      [{ equipment: 'barbell' }, 'equipment'],
      [{ equipment: ['barbell', 42] }, 'equipment'],
      [{ injuries: [123] }, 'injuries'],
      [{ mode: 'powerlifting' }, 'mode'],
      [{ goal: 'fat_loss' }, 'goal'],
      [{ level: 'pro' }, 'level'],
      [{ focus: 'banana' }, 'focus'],
      [{ cycleMode: 'strict' }, 'cycleMode'],
      [{ startDate: '21.12.2026' }, 'startDate'],
      [{ startDate: '2026-02-30' }, 'startDate'],
      [{ competitionDate: 20261221 }, 'competitionDate'],
      [{ acwr: { ratio: NaN, zone: 'nope' } }, 'acwr'],
      [{ acwr: 'optimal' }, 'acwr'],
      [{ workMax: { snatch: '70' } }, 'workMax'],
      [{ workMax: { snatch: -5 } }, 'workMax'],
      [{ workMax: { deadlift: 1500 } }, 'workMax'],
      [{ workMax: [70], as: 'x' }, 'workMax'],
      [{ weeks: null }, 'weeks'],
    ];
    for (const [input, key] of typeBad) {
      const res = validateStrengthSportParams(input as any);
      expect(res.ok, JSON.stringify(input)).toBe(false);
      expect(
        res.errors.some((e) => e.key === key),
        `${JSON.stringify(input)} → ${JSON.stringify(res.errors)}`,
      ).toBe(true);
    }
    // null допустим только для nullable-полей
    expect(
      validateStrengthSportParams({ focus: null, acwr: null, diaryTrend: null, outsideLoad: null } as any).ok,
    ).toBe(true);
    expect(validateStrengthSportParams({ startDate: '' }).ok).toBe(true);
    expect(validateStrengthSportParams({ acwr: { ratio: 1.1, zone: 'optimal' } } as any).ok).toBe(true);
  });

  it('opts.mode: скрытый параметр → warning, но ошибки значения не подавляются', () => {
    const hidden = validateStrengthSportParams({ weeks: 8, methodology: 'compound_first' } as any, {
      mode: 'quick',
    });
    expect(hidden.ok).toBe(true);
    expect(hidden.warnings.some((w) => w.includes('methodology') && w.includes('quick'))).toBe(true);

    const badHidden = validateStrengthSportParams({ weeks: 99, rpeCap: 99 } as any, { mode: 'quick' });
    expect(badHidden.ok).toBe(false);
    expect(badHidden.errors.some((e) => e.key === 'weeks')).toBe(true);
    expect(badHidden.errors.some((e) => e.key === 'rpeCap')).toBe(true);
    expect(badHidden.warnings.some((w) => w.includes('rpeCap'))).toBe(true);
  });
});

describe('W4C: normalizeStrengthSportParams', () => {
  it('приводит типы, обрезает неизвестные/мусор, не мутирует вход', () => {
    const input: Record<string, unknown> = {
      weeks: '8',
      daysPerWeek: '4',
      autoDeload: 'true',
      openerSingles: 'false',
      mode: 'strongman',
      goal: 'invalid_goal',
      equipment: ['barbell', 42, 'dumbbell'],
      workMax: { snatch: 70 },
      injuries: ['knee', 5, { location: 'shoulder' }],
      focus: null,
      rpeCap: NaN,
      volumeWavePct: '10.5',
      taperWeeks: 'abc',
      acwr: null,
      medleyEvents: [{ id: 'yoke' }],
      peds: 'not-an-array',
      unknownKey: 'drop-me',
      volumeWaveByLift: { snatch: 10 },
    };
    const snapshot = JSON.stringify(input);
    const out = normalizeStrengthSportParams(input) as Record<string, unknown>;

    expect(out.weeks).toBe(8);
    expect(out.daysPerWeek).toBe(4);
    expect(out.autoDeload).toBe(true);
    expect(out.openerSingles).toBe(false);
    expect(out.mode).toBe('strongman');
    expect(out.goal).toBeUndefined();
    expect(out.equipment).toEqual(['barbell', 'dumbbell']);
    expect(out.workMax).toEqual({ snatch: 70 });
    expect(out.injuries).toEqual(['knee', { location: 'shoulder' }]);
    expect(out.focus).toBeNull();
    expect(out.rpeCap).toBeUndefined();
    expect(out.volumeWavePct).toBe(10.5);
    expect(out.taperWeeks).toBeUndefined();
    expect(out.acwr).toBeNull();
    expect(out.medleyEvents).toEqual([{ id: 'yoke' }]);
    expect(out.peds).toBeUndefined();
    expect(out.unknownKey).toBeUndefined();
    expect(out.volumeWaveByLift).toEqual({ snatch: 10 });

    // вход не мутирован
    expect(JSON.stringify(input)).toBe(snapshot);
    // вложенные массивы/объекты — копии, а не ссылки
    expect(out.equipment).not.toBe(input.equipment);
    expect(out.workMax).not.toBe(input.workMax);
    expect(out.medleyEvents).not.toBe(input.medleyEvents);
    expect(out.volumeWaveByLift).not.toBe(input.volumeWaveByLift);

    // в результате только известные ключи схемы
    for (const k of Object.keys(out)) expect(STRENGTH_SPORT_PARAM_KEYS).toContain(k);
  });

  it('numeric-строки/булевы: пустые строки и мусор отбрасываются; не-объект → {}', () => {
    const out = normalizeStrengthSportParams({
      weeks: '  ',
      age: '30',
      autoDeload: '0',
      conditioningDay: '1',
      sex: 1,
      focus: 'snatch',
    }) as Record<string, unknown>;
    expect(out.weeks).toBeUndefined();
    expect(out.age).toBe(30);
    expect(out.autoDeload).toBe(false);
    expect(out.conditioningDay).toBe(true);
    expect(out.sex).toBeUndefined();
    expect(out.focus).toBe('snatch');

    for (const bad of [null, undefined, [], 'text', 42]) {
      expect(normalizeStrengthSportParams(bad as any)).toEqual({});
    }
  });
});

describe('W4C: честные статусы полей (effect/source)', () => {
  it('мёртвые/legacy поля не заявляют влияние на план; advisory/snapshot расставлены', () => {
    for (const key of ['pedDoses', 'courseIntensity', 'useContestTaper']) {
      const spec = specByKey(key)!;
      expect(spec.effect, key).toBe('none');
      expect(spec.impacts.toLowerCase(), key).toContain('не используется');
    }
    expect(specByKey('bodyweightCapability')!.effect).toBe('none');
    expect(specByKey('bodyweightCapability')!.impacts).toContain('сборка не читает');

    for (const key of ['hrvZone', 'cardioSuggested', 'readinessSafety']) {
      expect(specByKey(key)!.effect, key).toBe('advisory');
    }
    for (const key of ['userWorkMaxKeys', 'sessionsPerWeekActual', 'wlCategoryKg', 'hrvMs']) {
      expect(specByKey(key)!.effect, key).toBe('snapshot');
    }
    for (const key of [
      'peds',
      'hrvMs',
      'hrvHistory',
      'sleepHours',
      'stressLevel',
      'checkinScore',
      'readinessSafety',
      'pedContext',
      'outsideLoad',
      'acwr',
      'diaryTrend',
    ]) {
      expect(specByKey(key)!.source, key).toBe('derived');
    }
    for (const key of ['userWorkMaxKeys', 'sessionsPerWeekActual', 'cycleConsent']) {
      expect(specByKey(key)!.source, key).toBe('default');
    }
    // Новые поля 2A: HRV-история влияет на план, одиночный hrvMs — снимок (детерминизм: без localStorage),
    // workMode — UI-only, readinessSafety — advisory.
    const hrvHistory = specByKey('hrvHistory')!;
    expect(hrvHistory.effect).toBe('plan');
    expect(hrvHistory.modes).toEqual(['quick', 'normal', 'pro']);
    expect(specByKey('hrvMs')!.effect).toBe('snapshot');
    const workMode = specByKey('workMode')!;
    expect(workMode.source).toBe('user');
    expect(workMode.effect).toBe('none');
    expect(workMode.modes).toEqual(['quick', 'normal', 'pro']);
    expect(workMode.options).toEqual(['quick', 'normal', 'pro']);
    expect(specByKey('readinessSafety')!.modes).toEqual(['quick', 'normal', 'pro']);
    // volumeWaveByLift — явный алиас, влияет на сборку, только Про
    const alias = specByKey('volumeWaveByLift')!;
    expect(alias.effect).toBe('plan');
    expect(alias.modes).toEqual(['pro']);
  });

  it('все 87 полей StrengthSportInput имеют явный статус effect из допустимого набора', () => {
    const byEffect = { plan: 0, advisory: 0, snapshot: 0, none: 0 };
    for (const spec of STRENGTH_SPORT_PARAM_SPECS) byEffect[spec.effect]++;
    expect(byEffect.plan + byEffect.advisory + byEffect.snapshot + byEffect.none).toBe(88);
    expect(byEffect.plan).toBeGreaterThan(50);
    expect(byEffect.none).toBe(5);
    expect(byEffect.advisory).toBe(4);
    expect(byEffect.snapshot).toBe(4);
    // TP-B-08: новый параметр лимита сессии — влияет на план, доступен в normal/pro.
    const durationCap = specByKey('sessionDurationCapMin')!;
    expect(durationCap.effect).toBe('plan');
    expect(durationCap.modes).toEqual(['normal', 'pro']);
    expect(durationCap.min).toBe(20);
    expect(durationCap.max).toBe(300);
    const orphans = STRENGTH_SPORT_PARAM_SPECS.filter((s) => !s.impacts || !s.source || !s.effect || !s.modes.length);
    expect(orphans).toEqual([]);
  });
});
