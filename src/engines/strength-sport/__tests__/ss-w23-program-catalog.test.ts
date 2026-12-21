/**
 * ss-w23-program-catalog.test.ts — W2B (TP-A-01, TP-A-07-движок, TP-A-10-движок):
 * каталог готовых программ `strength-sport-program-catalog.engine.ts`.
 *
 * Тесты не хардкодят число циклов (W2C может добавлять новые): размеры и статусы
 * источников считаются динамически из `SS_CYCLES`, `LMS_CYCLES` и
 * `CYCLES_GUIDE_SOURCE_MAP`. Проверяются: маппинг SS/LMS, provenance, preview,
 * фильтры (sport/level/period/weeks/days/equipment/query), профиль-гейты,
 * сравнение 2–3, формат provenance, сводка, детерминизм/immutability и source-guard.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SS_CYCLES, getSSCycleById } from '../../../data/ss-cycles/ss-cycle-index';
import { LMS_CYCLES } from '../../../data/lms-cycles/lms-cycle-index';
import { CYCLES_GUIDE_NOT_STATED_SOURCE, CYCLES_GUIDE_SOURCE_MAP } from '../strength-sport-cycles-guide.engine';
import {
  collectTemplateExerciseIds,
  evaluateProgramForProfile,
  type StrengthSportGateProfile,
} from '../strength-sport-program-gates.engine';
import {
  EXTERNAL_LMS_PLANNER_HINT,
  EXTERNAL_LMS_PROVENANCE_SOURCE_LINE,
  EXTERNAL_LMS_READONLY_LABEL,
  NOT_STATED_PROVENANCE_TEXT,
  PROGRAM_CATALOG_COMPARE_DISCLAIMER,
  SPECIALTY_FALLBACK_REASON,
  STRENGTH_SPORT_CATALOG_SPORT_LABEL_RU,
  buildStrengthSportProgramCatalog,
  catalogSummary,
  compareProgramCatalog,
  filterProgramCatalog,
  formatProgramProvenance,
  type StrengthSportCatalogSport,
  type StrengthSportProgramCatalogItem,
} from '../strength-sport-program-catalog.engine';

const ENGINE_SOURCE = readFileSync(resolve(__dirname, '..', 'strength-sport-program-catalog.engine.ts'), 'utf8');

const ALLOWED_SPORTS: StrengthSportCatalogSport[] = ['ta', 'pl', 'strongman', 'bb', 'hybrid'];

const ARM_DIRECTIONS = LMS_CYCLES.filter((c) => c.meta.direction === 'armwrestling');
const LMS_IN_CATALOG = LMS_CYCLES.filter((c) => c.meta.direction !== 'armwrestling');

const LMS_BB_DIRS = new Set(['bodybuilding', 'hypertrophy', 'peaking_bb', 'cutting', 'contest_prep']);
const LMS_STRENGTH_DIRS = new Set([
  'powerlifting',
  'bench',
  'deadlift_bench',
  'squat_bench',
  'deadlift_squat',
  'peaking_pl',
  'peaking_bench',
  'peaking_deadlift',
  'competition',
]);

function itemById(catalog: StrengthSportProgramCatalogItem[], id: string): StrengthSportProgramCatalogItem {
  const hit = catalog.find((item) => item.id === id);
  if (!hit) throw new Error(`Нет записи каталога ${id}`);
  return hit;
}

function idsOf(matches: Array<{ item: StrengthSportProgramCatalogItem }>): string[] {
  return matches.map((match) => match.item.id);
}

describe('каталог: SS-циклы (TP-A-01)', () => {
  it('включает все SS_CYCLES в порядке реестра; runner ss-cycle, canBuild/canAdapt true, origin template', () => {
    const catalog = buildStrengthSportProgramCatalog();
    const ssItems = catalog.filter((item) => item.runner === 'ss-cycle');
    expect(ssItems.length).toBe(SS_CYCLES.length);
    expect(ssItems.map((item) => item.id)).toEqual(SS_CYCLES.map((cycle) => `ss:${cycle.meta.id}`));
    expect(ssItems.map((item) => item.cycleId)).toEqual(SS_CYCLES.map((cycle) => cycle.meta.id));
    for (const item of ssItems) {
      expect(ALLOWED_SPORTS, item.id).toContain(item.sport);
      expect(item.runner, item.id).toBe('ss-cycle');
      expect(item.canBuild, item.id).toBe(true);
      expect(item.canAdapt, item.id).toBe(true);
      expect(item.origin, item.id).toBe('template');
      expect(item.sourceId, item.id).toBe(item.cycleId);
      expect(item.id, item.id).toBe(`ss:${item.cycleId}`);
      expect(item.plannerHint, item.id).toBeUndefined();
    }
  });

  it('поля записи соответствуют meta цикла (спорт/режим/цель, недели, дни, уровни, период, фазы, флаги, оборудование)', () => {
    const catalog = buildStrengthSportProgramCatalog();
    for (const cycle of SS_CYCLES) {
      const meta = cycle.meta;
      const item = itemById(catalog, `ss:${meta.id}`);
      const expectedSport = meta.mode === 'weightlifting' ? 'ta' : meta.mode === 'strongman' ? 'strongman' : 'hybrid';
      expect(item.sport, meta.id).toBe(expectedSport);
      expect(item.originMode, meta.id).toBe(meta.mode);
      expect(item.goal, meta.id).toBe(meta.period);
      expect(item.period, meta.id).toBe(meta.period);
      expect(item.title, meta.id).toBe(meta.title);
      expect(item.levels, meta.id).toEqual(meta.level);
      expect(item.weeks, meta.id).toBe(meta.weeks);
      expect(item.sessionsPerWeek, meta.id).toBe(meta.sessionsPerWeek);
      expect(item.sessionsPerWeekMax, meta.id).toBe(meta.sessionsPerWeekMax);
      expect(item.phasesCount, meta.id).toBe((meta.phases ?? []).length);
      expect(item.phaseTitles?.length ?? 0, meta.id).toBe((meta.phases ?? []).filter((p) => p.title || p.phase).length);
      expect(item.deloadWeeks, meta.id).toEqual(meta.deloadWeeks ?? []);
      expect(item.taperWeeks, meta.id).toEqual(meta.taperWeeks ?? []);
      expect(item.mockWeeks, meta.id).toEqual(meta.mockWeeks ?? []);
      expect(item.equipment, meta.id).toEqual(meta.equipment);
      expect(item.needsSpecialty, meta.id).toBe(!!meta.needsSpecialty);
      expect(item.bulgarian, meta.id).toBe(!!meta.bulgarian);
      expect(item.tmFactor, meta.id).toBe(meta.tmFactor);
      expect(item.description, meta.id).toBe(meta.description);
      expect(item.howItWorks, meta.id).toBe(meta.howItWorks);
      expect(item.conditions, meta.id).toEqual(meta.conditions);
      for (const tag of meta.tags ?? []) expect(item.tags, meta.id).toContain(tag);
      if (meta.bulgarian) expect(item.tags, meta.id).toContain('bulgarian');
      if (item.sourcePhaseSource !== undefined) {
        expect(item.sourcePhaseSource, meta.id).toBe(meta.sourcePhaseSource);
      }
      // Массивы — копии, не ссылки на meta цикла.
      expect(item.levels, meta.id).not.toBe(meta.level);
      expect(item.equipment, meta.id).not.toBe(meta.equipment);
      expect(item.conditions, meta.id).not.toBe(meta.conditions);
      if (meta.tags) expect(item.tags, meta.id).not.toBe(meta.tags);
      if (meta.deloadWeeks) expect(item.deloadWeeks, meta.id).not.toBe(meta.deloadWeeks);
      if (meta.taperWeeks) expect(item.taperWeeks, meta.id).not.toBe(meta.taperWeeks);
      if (meta.mockWeeks) expect(item.mockWeeks, meta.id).not.toBe(meta.mockWeeks);
    }
  });

  it('preview: первые 2–3 недели из weeks с днями, тегами, числом упражнений и topExercises до 4', () => {
    const catalog = buildStrengthSportProgramCatalog();
    for (const cycle of SS_CYCLES) {
      const item = itemById(catalog, `ss:${cycle.meta.id}`);
      const expectedWeeks = Math.min(3, cycle.weeks.length);
      expect(item.preview.length, cycle.meta.id).toBe(expectedWeeks);
      expect(item.preview.length, cycle.meta.id).toBeGreaterThanOrEqual(Math.min(2, cycle.weeks.length));
      for (let wi = 0; wi < item.preview.length; wi++) {
        const previewWeek = item.preview[wi];
        const rawWeek = cycle.weeks[wi];
        const label = `${cycle.meta.id}:w${wi + 1}`;
        expect(previewWeek.week, label).toBe(wi + 1);
        expect(previewWeek.days.length, label).toBe(rawWeek.length);
        for (let di = 0; di < rawWeek.length; di++) {
          const rawDay = rawWeek[di];
          const previewDay = previewWeek.days[di];
          const dayLabel = `${label}:d${di + 1}`;
          expect(previewDay.day, dayLabel).toBe(di + 1);
          expect(previewDay.tag, dayLabel).toBe(rawDay.tag);
          expect(previewDay.exerciseCount, dayLabel).toBe(rawDay.exercises.length);
          const expectedTop = rawDay.exercises
            .map((ex) => (ex.id || ex.name || '').trim())
            .filter(Boolean)
            .slice(0, 4);
          expect(previewDay.topExercises, dayLabel).toEqual(expectedTop);
          expect(previewDay.topExercises.length, dayLabel).toBeLessThanOrEqual(4);
        }
        const block = (cycle.meta.phases ?? []).find((p) => wi + 1 >= p.weekStart && wi + 1 <= p.weekEnd);
        if (block) expect(previewWeek.phase, label).toBe(block.phase || block.title);
      }
    }
  });
});

describe('каталог: provenance SS', () => {
  it('provenance каждого ss-cycle соответствует CYCLES_GUIDE_SOURCE_MAP (status/sourceLine); без выдуманных ссылок', () => {
    const catalog = buildStrengthSportProgramCatalog();
    let explicitInMap = 0;
    let notStatedInMap = 0;
    for (const cycle of SS_CYCLES) {
      const item = itemById(catalog, `ss:${cycle.meta.id}`);
      const raw = CYCLES_GUIDE_SOURCE_MAP[cycle.meta.id];
      if (raw) {
        expect(item.provenance.sourceStatus, cycle.meta.id).toBe(raw.sourceStatus);
        expect(item.provenance.sourceLine, cycle.meta.id).toBe(raw.sourceLine);
        if (raw.sourceStatus === 'explicit') explicitInMap += 1;
        else notStatedInMap += 1;
      } else {
        expect(item.provenance.sourceStatus, cycle.meta.id).toBe('not_stated');
        expect(item.provenance.sourceLine, cycle.meta.id).toBe(CYCLES_GUIDE_NOT_STATED_SOURCE);
        notStatedInMap += 1;
      }
      expect(item.provenance.sourceRef, cycle.meta.id).toBeUndefined();
      expect(item.provenance.verifiedAt, cycle.meta.id).toBeUndefined();
      if (item.provenance.sourceStatus === 'explicit') {
        expect(item.provenance.sourceKind, cycle.meta.id).toBe('open_template');
      } else {
        expect(item.provenance.sourceKind, cycle.meta.id).toBe('not_stated');
        expect(item.tags, cycle.meta.id).toContain('not_stated');
      }
    }
    const ssItems = catalog.filter((item) => item.runner === 'ss-cycle');
    expect(ssItems.filter((item) => item.provenance.sourceStatus === 'explicit').length).toBe(explicitInMap);
    expect(ssItems.filter((item) => item.provenance.sourceStatus === 'not_stated').length).toBe(notStatedInMap);
    expect(explicitInMap).toBeGreaterThan(0);
    expect(notStatedInMap).toBeGreaterThan(0);
  });

  it('formatProgramProvenance: explicit / not_stated / external', () => {
    const catalog = buildStrengthSportProgramCatalog();
    const explicit = catalog.find((i) => i.runner === 'ss-cycle' && i.provenance.sourceStatus === 'explicit');
    const notStated = catalog.find((i) => i.runner === 'ss-cycle' && i.provenance.sourceStatus === 'not_stated');
    const external = catalog.find((i) => i.runner === 'external-lms');
    expect(explicit).toBeTruthy();
    expect(notStated).toBeTruthy();
    expect(external).toBeTruthy();

    expect(formatProgramProvenance(explicit!)).toBe(`Источник: ${explicit!.provenance.sourceLine}`);
    expect(formatProgramProvenance(notStated!)).toBe(NOT_STATED_PROVENANCE_TEXT);
    expect(formatProgramProvenance(notStated!)).toBe(
      'Источник не указан — открытый шаблон/методика приложения (не индивидуальная программа)',
    );
    const externalText = formatProgramProvenance(external!);
    expect(externalText.startsWith(EXTERNAL_LMS_READONLY_LABEL)).toBe(true);
    expect(externalText).toContain(external!.provenance.sourceLine);
    expect(external!.plannerHint).toBe(EXTERNAL_LMS_PLANNER_HINT);
  });
});

describe('каталог: внешние LMS (TP-A-07-движок)', () => {
  it('read-only витрина: все не-armwrestling LMS на месте, armwrestling отфильтрован, canBuild/canAdapt false', () => {
    const catalog = buildStrengthSportProgramCatalog();
    const external = catalog.filter((item) => item.runner === 'external-lms');
    expect(external.length).toBeGreaterThan(0);
    expect(external.length).toBe(LMS_IN_CATALOG.length);
    expect(external.map((item) => item.id)).toEqual(LMS_IN_CATALOG.map((cycle) => `lms:${cycle.meta.id}`));

    const armIds = new Set(ARM_DIRECTIONS.map((cycle) => cycle.meta.id));
    for (const item of catalog) {
      expect(armIds.has(item.cycleId ?? ''), item.id).toBe(false);
    }

    for (const item of external) {
      expect(item.runner).toBe('external-lms');
      expect(item.id).toBe(`lms:${item.cycleId}`);
      expect(item.canBuild).toBe(false);
      expect(item.canAdapt).toBe(false);
      expect(item.origin).toBe('template');
      expect(item.plannerHint).toBe(EXTERNAL_LMS_PLANNER_HINT);
      expect(item.plannerHint).toContain('не адаптирован под SS-движок');
      expect(ALLOWED_SPORTS).toContain(item.sport);
      expect(item.needsSpecialty).toBe(false);
      expect(item.bulgarian).toBe(false);
      expect(Array.isArray(item.levels)).toBe(true);
      expect(item.levels.length).toBeGreaterThan(0);
      expect(['explicit', 'not_stated']).toContain(item.provenance.sourceStatus);
      if (item.provenance.sourceStatus === 'not_stated') {
        expect(item.provenance.sourceLine).toBe(EXTERNAL_LMS_PROVENANCE_SOURCE_LINE);
      }
      expect(item.provenance.sourceRef).toBeUndefined();
      expect(item.provenance.verifiedAt).toBeUndefined();
    }
  });

  it('sport внешних шаблонов: bodybuilding-семейство → bb, силовые → pl, weightlifting → ta', () => {
    const catalog = buildStrengthSportProgramCatalog();
    for (const template of LMS_IN_CATALOG) {
      const item = itemById(catalog, `lms:${template.meta.id}`);
      const direction = String(template.meta.direction);
      let expected: StrengthSportCatalogSport | undefined;
      if (direction === 'weightlifting') expected = 'ta';
      else if (LMS_BB_DIRS.has(direction)) expected = 'bb';
      else if (LMS_STRENGTH_DIRS.has(direction)) expected = 'pl';
      if (expected) expect(item.sport, template.meta.id).toBe(expected);
      expect(ALLOWED_SPORTS).toContain(item.sport);
      expect(item.originMode).toBeUndefined();
      expect(item.sport).not.toBe('strongman');
    }
  });

  it('preview внешних шаблонов строится из weeks (или week1 для шаблонов без явных недель); topExercises — имена', () => {
    const catalog = buildStrengthSportProgramCatalog();
    let withPreview = 0;
    for (const template of LMS_IN_CATALOG) {
      const item = itemById(catalog, `lms:${template.meta.id}`);
      const explicitWeeks = Array.isArray(template.weeks) && template.weeks.length > 0 ? template.weeks : undefined;
      const sourceWeeks = explicitWeeks ?? (template.week1.length > 0 ? [template.week1] : []);
      const expected = Math.min(3, sourceWeeks.length);
      expect(item.preview.length, template.meta.id).toBe(expected);
      if (expected > 0) withPreview += 1;
      const firstWeek = sourceWeeks[0] ?? [];
      if (item.preview.length > 0) {
        const previewWeek = item.preview[0];
        expect(previewWeek.week, template.meta.id).toBe(1);
        expect(previewWeek.days.length, template.meta.id).toBe(firstWeek.length);
        for (let di = 0; di < previewWeek.days.length; di++) {
          const rawDay = firstWeek[di];
          const previewDay = previewWeek.days[di];
          expect(previewDay.day, template.meta.id).toBe(di + 1);
          expect(previewDay.tag, template.meta.id).toBe('');
          expect(previewDay.exerciseCount, template.meta.id).toBe(rawDay.exercises.length);
          const expectedTop = rawDay.exercises
            .map((ex) => (ex.name || '').trim())
            .filter(Boolean)
            .slice(0, 4);
          expect(previewDay.topExercises, template.meta.id).toEqual(expectedTop);
        }
      }
    }
    expect(withPreview).toBeGreaterThan(0);
  });
});

describe('каталог: фильтры и поиск', () => {
  it('sport: ta/pl/strongman/bb/hybrid; all и пустой фильтр возвращают весь каталог в исходном порядке', () => {
    const catalog = buildStrengthSportProgramCatalog();
    expect(idsOf(filterProgramCatalog(catalog, {}))).toEqual(catalog.map((item) => item.id));
    expect(idsOf(filterProgramCatalog(catalog, { sport: 'all', level: 'all', period: 'all', days: 'all' }))).toEqual(
      catalog.map((item) => item.id),
    );
    for (const sport of ALLOWED_SPORTS) {
      const matches = filterProgramCatalog(catalog, { sport });
      const expected = catalog.filter((item) => item.sport === sport);
      expect(idsOf(matches), sport).toEqual(expected.map((item) => item.id));
      for (const match of matches) expect(match.item.sport, sport).toBe(sport);
    }
    expect(filterProgramCatalog(catalog, { sport: 'ta' }).length).toBeGreaterThan(0);
    expect(filterProgramCatalog(catalog, { sport: 'bb' }).length).toBeGreaterThan(0);
    expect(filterProgramCatalog(catalog, { sport: 'pl' }).length).toBeGreaterThan(0);
  });

  it('level / period / weeksMin-weeksMax / days (вилка sessionsPerWeek..Max) фильтруют согласованно с данными', () => {
    const catalog = buildStrengthSportProgramCatalog();
    const ss = catalog.filter((item) => item.runner === 'ss-cycle');

    const level = ss[0].levels[0];
    const byLevel = filterProgramCatalog(catalog, { level });
    const expectedLevel = catalog.filter((item) => item.levels.some((l) => l.toLowerCase() === level.toLowerCase()));
    expect(idsOf(byLevel)).toEqual(expectedLevel.map((item) => item.id));
    expect(byLevel.length).toBeGreaterThan(0);
    for (const match of byLevel) {
      expect(
        match.item.levels.some((l) => l.toLowerCase() === level.toLowerCase()),
        match.item.id,
      ).toBe(true);
    }

    const period = ss[0].period!;
    const byPeriod = filterProgramCatalog(catalog, { period });
    const expectedPeriod = catalog.filter((item) => (item.period ?? '').toLowerCase() === period.toLowerCase());
    expect(idsOf(byPeriod)).toEqual(expectedPeriod.map((item) => item.id));
    expect(byPeriod.length).toBeGreaterThan(0);
    for (const match of byPeriod) {
      expect((match.item.period ?? '').toLowerCase(), match.item.id).toBe(period.toLowerCase());
    }

    const weeksMin = 4;
    const weeksMax = 8;
    const byWeeks = filterProgramCatalog(catalog, { weeksMin, weeksMax });
    expect(idsOf(byWeeks)).toEqual(
      catalog.filter((item) => item.weeks >= weeksMin && item.weeks <= weeksMax).map((item) => item.id),
    );
    expect(byWeeks.length).toBeGreaterThan(0);
    for (const match of byWeeks) {
      expect(match.item.weeks, match.item.id).toBeGreaterThanOrEqual(weeksMin);
      expect(match.item.weeks, match.item.id).toBeLessThanOrEqual(weeksMax);
    }
    const minOnly = filterProgramCatalog(catalog, { weeksMin: 8 });
    expect(minOnly.length).toBeGreaterThan(0);
    expect(minOnly.every((match) => match.item.weeks >= 8)).toBe(true);
    const maxOnly = filterProgramCatalog(catalog, { weeksMax: 4 });
    expect(maxOnly.length).toBeGreaterThan(0);
    expect(maxOnly.every((match) => match.item.weeks <= 4)).toBe(true);

    const days = ss[0].sessionsPerWeek;
    const byDays = filterProgramCatalog(catalog, { days });
    const expectedDays = catalog.filter(
      (item) => days >= item.sessionsPerWeek && days <= (item.sessionsPerWeekMax ?? item.sessionsPerWeek),
    );
    expect(idsOf(byDays)).toEqual(expectedDays.map((item) => item.id));
    expect(byDays.length).toBeGreaterThan(0);
    for (const match of byDays) {
      expect(days, match.item.id).toBeGreaterThanOrEqual(match.item.sessionsPerWeek);
      expect(days, match.item.id).toBeLessThanOrEqual(match.item.sessionsPerWeekMax ?? match.item.sessionsPerWeek);
    }
    const ranged = catalog.find(
      (item) => item.sessionsPerWeekMax != null && item.sessionsPerWeekMax > item.sessionsPerWeek,
    );
    if (ranged) {
      expect(idsOf(filterProgramCatalog(catalog, { days: ranged.sessionsPerWeek }))).toContain(ranged.id);
      expect(idsOf(filterProgramCatalog(catalog, { days: ranged.sessionsPerWeekMax! }))).toContain(ranged.id);
    }
  });

  it('equipment: доступное ⊇ требуемого (регистронезависимо); спец-снаряды не скрываются, а дают requires_adaptation + reason', () => {
    const catalog = buildStrengthSportProgramCatalog();
    expect(idsOf(filterProgramCatalog(catalog, { equipment: [] }))).toEqual(catalog.map((item) => item.id));
    expect(idsOf(filterProgramCatalog(catalog, { equipment: ['BARBELL'] }))).toEqual(
      idsOf(filterProgramCatalog(catalog, { equipment: ['barbell'] })),
    );

    const barbellMatches = filterProgramCatalog(catalog, { equipment: ['barbell'] });
    const barbellIds = new Set(idsOf(barbellMatches));
    const specialtyItem = catalog.find((item) => item.runner === 'ss-cycle' && item.needsSpecialty);
    expect(specialtyItem).toBeTruthy();
    expect(barbellIds.has(specialtyItem!.id), specialtyItem!.id).toBe(true);
    const specialtyMatch = barbellMatches.find((match) => match.item.id === specialtyItem!.id)!;
    expect(specialtyMatch.fit).toBe('requires_adaptation');
    expect(specialtyMatch.reasons).toContain(SPECIALTY_FALLBACK_REASON);
    expect(specialtyMatch.reasons.join(' ')).toMatch(/спец-снаряд/i);
    expect(specialtyMatch.reasons.join(' ')).toMatch(/фолбэк/i);

    const general = catalog.find(
      (item) =>
        item.runner === 'ss-cycle' &&
        !item.needsSpecialty &&
        item.equipment.every((token) => token.toLowerCase() === 'barbell'),
    );
    expect(general).toBeTruthy();
    const generalMatch = barbellMatches.find((match) => match.item.id === general!.id)!;
    expect(generalMatch.fit).toBe('ok');

    const dumbbellMatches = filterProgramCatalog(catalog, { equipment: ['dumbbell'] });
    const dumbbellIds = new Set(idsOf(dumbbellMatches));
    const barbellRequired = catalog.find((item) => item.equipment.some((token) => token.toLowerCase() === 'barbell'));
    expect(barbellRequired).toBeTruthy();
    expect(dumbbellIds.has(barbellRequired!.id)).toBe(false);
    for (const match of dumbbellMatches) {
      const eq = match.item.equipment.map((token) => token.toLowerCase());
      expect(
        eq.every((token) => token === 'dumbbell' || token === 'bodyweight'),
        match.item.id,
      ).toBe(true);
    }

    const withSpecialty = filterProgramCatalog(catalog, { equipment: ['barbell', 'other'] });
    const specialtyWithGear = withSpecialty.find((match) => match.item.id === specialtyItem!.id)!;
    expect(specialtyWithGear).toBeTruthy();
    expect(specialtyWithGear.fit).toBe('ok');
  });

  it('query: токены AND по searchText, регистр и ё→е; пустой запрос не фильтрует', () => {
    const catalog = buildStrengthSportProgramCatalog();
    expect(idsOf(filterProgramCatalog(catalog, { query: '   ' }))).toEqual(catalog.map((item) => item.id));

    const first = catalog.find((item) => item.runner === 'ss-cycle')!;
    const token = first.cycleId!;
    const found = filterProgramCatalog(catalog, { query: token.toUpperCase() });
    expect(idsOf(found)).toContain(first.id);
    for (const match of found) expect(match.item.searchText).toContain(token.toLowerCase().replace(/ё/g, 'е'));
    expect(filterProgramCatalog(catalog, { query: `${token} zzz_nonexistent_token_zzz` })).toEqual([]);

    const withYo = catalog.find((item) => {
      const raw = [
        item.title,
        item.description,
        item.howItWorks ?? '',
        item.conditions.join(' '),
        item.tags.join(' '),
      ].join(' ');
      return raw.includes('ё');
    });
    expect(withYo, 'есть запись с «ё» в поисковых полях').toBeTruthy();
    const rawText = [
      withYo!.title,
      withYo!.description,
      withYo!.howItWorks ?? '',
      withYo!.conditions.join(' '),
      withYo!.tags.join(' '),
    ].join(' ');
    const yoTokenRaw = rawText.match(/[^\s]*ё[^\s]*/i)![0].toLowerCase();
    const eToken = yoTokenRaw.replace(/ё/g, 'е');
    expect(eToken.includes('ё')).toBe(false);
    expect(withYo!.searchText).toContain(eToken);
    const yoMatches = filterProgramCatalog(catalog, { query: yoTokenRaw });
    expect(idsOf(yoMatches)).toContain(withYo!.id);
    expect(idsOf(filterProgramCatalog(catalog, { query: eToken }))).toEqual(idsOf(yoMatches));
  });
});

describe('каталог: детерминизм и неизменность входов', () => {
  it('повторный build равен; порядок SS→LMS; includeExternal=false — только SS; входы не меняются', () => {
    const ssBefore = JSON.stringify(SS_CYCLES);
    const lmsBefore = JSON.stringify(LMS_CYCLES);
    const first = buildStrengthSportProgramCatalog();
    const second = buildStrengthSportProgramCatalog();
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.map((item) => item.id)).toEqual([
      ...SS_CYCLES.map((cycle) => `ss:${cycle.meta.id}`),
      ...LMS_IN_CATALOG.map((cycle) => `lms:${cycle.meta.id}`),
    ]);
    const onlySS = buildStrengthSportProgramCatalog({ includeExternal: false });
    expect(onlySS.length).toBe(SS_CYCLES.length);
    expect(onlySS.every((item) => item.runner === 'ss-cycle')).toBe(true);

    const external = first.find((item) => item.runner === 'external-lms')!;
    filterProgramCatalog(first, { sport: 'ta', query: 'база', equipment: ['barbell'] });
    compareProgramCatalog(first[0], first[1], external);
    expect(JSON.stringify(SS_CYCLES)).toBe(ssBefore);
    expect(JSON.stringify(LMS_CYCLES)).toBe(lmsBefore);
  });

  it('мутация записи каталога не влияет на meta и следующий build (свежие массивы/объекты)', () => {
    const baseline = JSON.stringify(buildStrengthSportProgramCatalog());
    const catalog = buildStrengthSportProgramCatalog();
    const target = catalog.find((item) => item.runner === 'ss-cycle')!;
    const meta = getSSCycleById(target.cycleId!)!.meta;
    expect(target.levels).not.toBe(meta.level);
    expect(target.equipment).not.toBe(meta.equipment);
    expect(target.conditions).not.toBe(meta.conditions);

    target.levels.push('__mutated__');
    target.equipment.push('__mutated__');
    target.tags.push('__mutated__');
    target.deloadWeeks.push(999);
    target.provenance.sourceLine = '__mutated__';
    target.provenance.sourceStatus = 'not_stated';
    target.preview[0]?.days.push({ day: 99, tag: 'x', exerciseCount: 0, topExercises: [] });
    target.preview.push({ week: 99, days: [] });
    target.searchText = '__mutated__';

    expect(JSON.stringify(buildStrengthSportProgramCatalog())).toBe(baseline);
    expect(JSON.stringify(target)).toContain('__mutated__');
    expect(meta.level).not.toContain('__mutated__');
    expect(meta.equipment).not.toContain('__mutated__');
  });
});

describe('каталог: профиль и сравнение (TP-A-10-движок)', () => {
  it('profile excludedExercises: затронутый цикл → requires_adaptation/blocked с причиной; external → external + hint; сортировка по fit', () => {
    const catalog = buildStrengthSportProgramCatalog();
    const firstItem = catalog.find((item) => item.runner === 'ss-cycle')!;
    const template = getSSCycleById(firstItem.cycleId!)!;
    const exerciseIds = collectTemplateExerciseIds(template);
    expect(exerciseIds.length).toBeGreaterThan(0);
    const excludedId = exerciseIds[0];
    const profile: StrengthSportGateProfile = { excludedExercises: [excludedId.toUpperCase()] };

    const gate = evaluateProgramForProfile(template, profile);
    expect(gate.status).not.toBe('ok');

    const matches = filterProgramCatalog(catalog, { profile });
    const affected = matches.find((match) => match.item.id === firstItem.id)!;
    expect(affected).toBeTruthy();
    expect(['requires_adaptation', 'blocked']).toContain(affected.fit);
    expect(affected.reasons.length + affected.blockers.length).toBeGreaterThan(0);
    if (affected.fit === 'blocked') expect(affected.blockers.length).toBeGreaterThan(0);
    else expect(affected.reasons.length).toBeGreaterThan(0);

    const externalMatches = matches.filter((match) => match.item.runner === 'external-lms');
    expect(externalMatches.length).toBeGreaterThan(0);
    for (const match of externalMatches) {
      expect(match.fit).toBe('external');
      expect(match.reasons).toContain(EXTERNAL_LMS_PLANNER_HINT);
    }

    const order: Record<string, number> = { ok: 0, requires_adaptation: 1, blocked: 2, external: 3 };
    for (let i = 1; i < matches.length; i++) {
      expect(order[matches[i - 1].fit], `${matches[i - 1].item.id} → ${matches[i].item.id}`).toBeLessThanOrEqual(
        order[matches[i].fit],
      );
    }

    const plain = filterProgramCatalog(catalog, {});
    expect(idsOf(plain)).toEqual(catalog.map((item) => item.id));
    for (const match of plain) {
      expect(match.fit, match.item.id).toBe(match.item.runner === 'external-lms' ? 'external' : 'ok');
    }
  });

  it('profile: болгарский без уровня/согласия → blocked; с advanced+согласием → ok; пустой профиль не блокирует', () => {
    const catalog = buildStrengthSportProgramCatalog();
    const bulgarianItem = catalog.find((item) => item.runner === 'ss-cycle' && item.bulgarian);
    expect(bulgarianItem).toBeTruthy();

    const blockedMatches = filterProgramCatalog(catalog, { profile: { level: 'intermediate' } });
    const blocked = blockedMatches.find((match) => match.item.id === bulgarianItem!.id)!;
    expect(blocked.fit).toBe('blocked');
    expect(blocked.blockers.join(' ')).toMatch(/болгарск/i);

    const okMatches = filterProgramCatalog(catalog, {
      profile: { level: 'advanced', age: 25, cycleConsent: true },
    });
    const ok = okMatches.find((match) => match.item.id === bulgarianItem!.id)!;
    expect(ok.fit).toBe('ok');

    // Пустой профиль не отменяет fail-closed болгарского гейта, но обычные циклы остаются ok.
    const emptyProfile = filterProgramCatalog(catalog, { profile: {} });
    const emptyBulgarian = emptyProfile.find((match) => match.item.id === bulgarianItem!.id)!;
    expect(emptyBulgarian.fit).toBe('blocked');
    expect(emptyBulgarian.blockers.join(' ')).toMatch(/болгарск/i);
    const regularItem = catalog.find((item) => item.runner === 'ss-cycle' && !item.bulgarian)!;
    expect(regularItem).toBeTruthy();
    const regularMatch = emptyProfile.find((match) => match.item.id === regularItem.id)!;
    expect(regularMatch.fit).toBe('ok');
    const externalMatches = emptyProfile.filter((match) => match.item.runner === 'external-lms');
    expect(externalMatches.length).toBeGreaterThan(0);
    expect(externalMatches.every((match) => match.fit === 'external')).toBe(true);
  });

  it('compareProgramCatalog: 2 и 3 программы — facts только параметры, disclaimer, без «лучше/хуже», входы не меняются', () => {
    const catalog = buildStrengthSportProgramCatalog();
    const ss = catalog.filter((item) => item.runner === 'ss-cycle');
    const a = ss[0];
    const b = ss[1] ?? a;
    const ext = catalog.find((item) => item.runner === 'external-lms')!;
    const beforeA = JSON.stringify(a);
    const beforeB = JSON.stringify(b);
    const beforeExt = JSON.stringify(ext);

    const two = compareProgramCatalog(a, b);
    expect(two.items).toEqual([a, b]);
    expect(two.items.length).toBe(2);
    expect(two.disclaimer).toBe(PROGRAM_CATALOG_COMPARE_DISCLAIMER);
    expect(two.disclaimer).toContain('не рекомендация');
    expect(two.facts.length).toBeGreaterThanOrEqual(8);
    const labels = two.facts.map((fact) => fact.label);
    for (const requiredLabel of [
      'Недели',
      'Дни в неделю',
      'Уровни',
      'Период',
      'Фазы',
      'Оборудование',
      'Происхождение / статус',
      'Болгарский daily-max',
      'Спец-снаряды',
    ]) {
      expect(labels, requiredLabel).toContain(requiredLabel);
    }
    for (const fact of two.facts) {
      expect(fact.label.length).toBeGreaterThan(0);
      expect(fact.values.length).toBe(2);
      for (const value of fact.values) expect(typeof value).toBe('string');
    }
    expect(two.facts.find((fact) => fact.label === 'Недели')!.values).toEqual([String(a.weeks), String(b.weeks)]);

    const three = compareProgramCatalog(a, b, ext);
    expect(three.items).toEqual([a, b, ext]);
    expect(three.items.length).toBe(3);
    for (const fact of three.facts) expect(fact.values.length).toBe(3);
    expect(three.disclaimer).toBe(PROGRAM_CATALOG_COMPARE_DISCLAIMER);
    expect(JSON.stringify(two.facts)).not.toMatch(/лучше|хуже/i);
    expect(JSON.stringify(three.facts)).not.toMatch(/лучше|хуже/i);
    const sportFact = three.facts.find((fact) => fact.label === 'Спорт')!;
    expect(sportFact.values).toEqual(
      [a, b, ext].map((item) => STRENGTH_SPORT_CATALOG_SPORT_LABEL_RU[item.sport] ?? item.sport),
    );
    const buildFact = three.facts.find((fact) => fact.label === 'Сборка плана')!;
    expect(buildFact.values[2]).toBe('недоступна');

    expect(JSON.stringify(a)).toBe(beforeA);
    expect(JSON.stringify(b)).toBe(beforeB);
    expect(JSON.stringify(ext)).toBe(beforeExt);
    expect(compareProgramCatalog(a, b, ext)).toEqual(three);
  });

  it('catalogSummary согласован с каталогом (total/ssCycles/external/bySport/explicit/notStated); пустой → нули', () => {
    const catalog = buildStrengthSportProgramCatalog();
    const summary = catalogSummary(catalog);
    expect(summary.total).toBe(catalog.length);
    expect(summary.ssCycles).toBe(SS_CYCLES.length);
    expect(summary.ssCycles).toBe(catalog.filter((item) => item.runner === 'ss-cycle').length);
    expect(summary.external).toBe(LMS_IN_CATALOG.length);
    expect(summary.external).toBe(catalog.filter((item) => item.runner === 'external-lms').length);
    expect(summary.ssCycles + summary.external).toBe(summary.total);
    expect(summary.explicitSources).toBe(catalog.filter((item) => item.provenance.sourceStatus === 'explicit').length);
    expect(summary.notStatedSources).toBe(
      catalog.filter((item) => item.provenance.sourceStatus === 'not_stated').length,
    );
    expect(summary.explicitSources + summary.notStatedSources).toBe(summary.total);

    const ssItems = catalog.filter((item) => item.runner === 'ss-cycle');
    const mapExplicit = SS_CYCLES.filter(
      (cycle) => CYCLES_GUIDE_SOURCE_MAP[cycle.meta.id]?.sourceStatus === 'explicit',
    ).length;
    expect(ssItems.filter((item) => item.provenance.sourceStatus === 'explicit').length).toBe(mapExplicit);

    for (const sport of ALLOWED_SPORTS) {
      expect(summary.bySport[sport] ?? 0, sport).toBe(catalog.filter((item) => item.sport === sport).length);
      expect(summary.bySport[sport] ?? 0, sport).toBe(filterProgramCatalog(catalog, { sport }).length);
    }
    expect(Object.values(summary.bySport).reduce((acc, n) => acc + n, 0)).toBe(summary.total);

    const onlySS = catalogSummary(buildStrengthSportProgramCatalog({ includeExternal: false }));
    expect(onlySS.external).toBe(0);
    expect(onlySS.total).toBe(SS_CYCLES.length);
    expect(onlySS.bySport.bb ?? 0).toBe(0);
    expect(onlySS.bySport.pl ?? 0).toBe(0);

    const empty = catalogSummary([]);
    expect(empty.total).toBe(0);
    expect(empty.ssCycles).toBe(0);
    expect(empty.external).toBe(0);
    expect(empty.explicitSources).toBe(0);
    expect(empty.notStatedSources).toBe(0);
    expect(Object.values(empty.bySport).every((n) => n === 0)).toBe(true);
  });

  it('source-guard: движок без времени/рандома/хранилища/DOM/внешних ссылок; provenance из карты гида', () => {
    expect(ENGINE_SOURCE).not.toMatch(/Date\.now|Math\.random|localStorage|sessionStorage|indexedDB/);
    expect(ENGINE_SOURCE).not.toMatch(/new\s+Date\b/);
    expect(ENGINE_SOURCE).not.toMatch(/\bdocument\.|\bwindow\./);
    expect(ENGINE_SOURCE).not.toMatch(/https?:\/\//);
    expect(ENGINE_SOURCE).toMatch(/CYCLES_GUIDE_SOURCE_MAP/);
  });
});
