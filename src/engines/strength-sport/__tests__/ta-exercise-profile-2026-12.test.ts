/**
 * ta-exercise-profile-2026-12.test.ts — профиль техники (stretch/peak/mmc/tempo/order/progression)
 * для всех 121 id ТА/стронга, новые поля formatExerciseInstruction, поиск и сводка по каталогу.
 * Тексты — методический ориентир из репозитория (без новых чисел/PMID).
 */
import { describe, it, expect } from 'vitest';
import { SS_EX_META } from '../strength-sport-pool.engine';
import { exerciseWhy, exerciseWhyIds } from '../strength-sport-exercise-why';
import {
  formatExerciseInstruction,
  getExerciseInstructions,
  isKnownInstructionId,
  listAllInstructionSummaries,
  listInstructionIds,
  searchInstructionIds,
} from '../strength-sport-exercise-instructions.engine';

const VALID_LEVELS = ['high', 'moderate', 'low', 'very_low', 'expert', 'heuristic'];
const PROFILE_FIELDS = ['stretch', 'peak', 'mmc', 'tempo', 'order', 'progression'] as const;

describe('профиль техники 121 упражнения ТА/стронга (2026-12)', () => {
  const unionIds = Array.from(new Set([...Object.keys(SS_EX_META), ...exerciseWhyIds()])).sort();

  it('каталог = 159 id, у всех непустые stretch/peak/mmc/tempo/order/progression, mmc честный ориентир', () => {
    const ids = listInstructionIds();
    expect(ids.length).toBe(159);
    expect(ids).toEqual(unionIds);
    for (const id of ids) {
      const instr = getExerciseInstructions(id);
      expect(instr, id).not.toBeNull();
      const x = instr!;
      expect(isKnownInstructionId(id), id).toBe(true);
      for (const field of PROFILE_FIELDS) {
        expect(typeof x[field], `${id}.${field} type`).toBe('string');
        expect(x[field].trim().length, `${id}.${field} empty`).toBeGreaterThan(0);
      }
      expect(x.mmc, `${id}.mmc honesty`).toContain('ориентир, не диагноз');
      expect(x.stretch.length, `${id}.stretch short`).toBeLessThan(220);
      expect(x.peak.length, `${id}.peak short`).toBeLessThan(220);
      const json = JSON.stringify(x);
      expect(json, `${id} PMID`).not.toMatch(/PMID/i);
      expect(VALID_LEVELS, id).toContain(x.evidence.level);
    }
  });

  it('order/progression повторяют существующую методику exerciseWhy по семействам', () => {
    for (const id of listInstructionIds()) {
      const instr = getExerciseInstructions(id)!;
      const why = exerciseWhy(id);
      expect(why, id).not.toBeNull();
      expect(instr.order, `${id}.order`).toBe(why!.order);
      expect(instr.progression, `${id}.progression`).toBe(why!.progression);
    }
    expect(getExerciseInstructions('snatch')!.order).toContain('в начале сессии');
    expect(getExerciseInstructions('farmers_walk_heavy')!.order).toContain('ивент дня');
    expect(getExerciseInstructions('deadlift')!.progression).not.toContain('классики');
  });

  it('точечные overrides ключевых лифтов и ивентов (не шаблон паттерна)', () => {
    const snatch = getExerciseInstructions('snatch')!;
    expect(snatch.stretch).toContain('оверхед');
    expect(snatch.peak).toContain('фиксация над головой');
    expect(snatch.tempo).toContain('подрыв');
    expect(snatch.mmc).toContain('ориентир, не диагноз');
    expect(snatch.peak).not.toBe(getExerciseInstructions('hang_snatch')!.peak);

    const cj = getExerciseInstructions('clean_and_jerk')!;
    expect(cj.peak).toContain('толчке');
    expect(cj.tempo).toContain('подседе');

    const backSquat = getExerciseInstructions('back_squat')!;
    expect(backSquat.peak).toContain('вставание из глубины');
    expect(getExerciseInstructions('front_squat')!.peak).toContain('локт');
    expect(getExerciseInstructions('deadlift')!.peak).toContain('разгибание таза');
    expect(getExerciseInstructions('push_press')!.peak).toContain('фиксация над головой');
    expect(getExerciseInstructions('yoke_walk')!.peak).toContain('корпус');
    expect(getExerciseInstructions('farmers_walk_heavy')!.peak).toContain('хват');
    expect(getExerciseInstructions('atlas_stone_load')!.peak).toContain('lap');
    expect(getExerciseInstructions('log_press')!.peak).toContain('бревна');
    expect(getExerciseInstructions('axle_deadlift')!.peak).toContain('толстым грифом');
    expect(getExerciseInstructions('axle_deadlift')!.stretch).toContain('толстый гриф');
    expect(getExerciseInstructions('tire_flip')!.peak).toContain('колен');
  });

  it('остальные id получают профиль по паттерну (squat/hinge/push/pull/carry/isolation)', () => {
    const pauseSquat = getExerciseInstructions('pause_squat')!;
    expect(pauseSquat.pattern).toBe('squat');
    expect(pauseSquat.stretch).toContain('голеностоп');
    expect(pauseSquat.mmc).toContain('ориентир, не диагноз');

    const rowBar = getExerciseInstructions('row_bar')!;
    expect(rowBar.pattern).toBe('horizontal_pull');
    expect(rowBar.stretch).toContain('лопатки');
    expect(rowBar.tempo).toContain('Контролируйте');

    const pullup = getExerciseInstructions('pullup')!;
    expect(pullup.pattern).toBe('vertical_pull');
    expect(pullup.peak).toContain('перекладин');

    const carry = getExerciseInstructions('husafell_carry')!;
    expect(carry.pattern).toBe('carry');
    expect(carry.peak).toContain('корпуса');
  });

  it('generic-инструкция не выдумывает профиль (поля пустые, блоки не печатаются)', () => {
    const generic = getExerciseInstructions('unknown_custom_lift_xyz')!;
    expect(generic.source).toBe('generic');
    for (const field of PROFILE_FIELDS) expect(generic[field], field).toBe('');
    const text = formatExerciseInstruction(generic);
    expect(text).not.toContain('Растяжка/подготовка');
    expect(text).not.toContain('Пик движения');
    expect(text).not.toContain('Фокус (MMC)');
  });

  it('formatExerciseInstruction печатает новые поля и сохраняет прежние разделы', () => {
    const instr = getExerciseInstructions('snatch')!;
    const text = formatExerciseInstruction(instr);
    expect(text).toContain('Техника');
    expect(text).toContain('Cue');
    expect(text).toContain('Ошибки');
    expect(text).toContain('Альтернативы');
    expect(text).toContain(`Растяжка/подготовка: ${instr.stretch}`);
    expect(text).toContain(`Пик движения: ${instr.peak}`);
    expect(text).toContain(`Фокус (MMC): ${instr.mmc}`);
    expect(text).toContain(`Темп: ${instr.tempo}`);
    expect(text).toContain(`Порядок: ${instr.order}`);
    expect(text).toContain(`Прогрессия: ${instr.progression}`);
    expect(text).toContain('Источник');
    expect(text).not.toMatch(/PMID/i);
  });

  it('listAllInstructionSummaries: 159 записей в стабильном порядке, копии не мутируют источник', () => {
    const a = listAllInstructionSummaries();
    const b = listAllInstructionSummaries();
    expect(a.length).toBe(159);
    expect(a).toEqual(b);
    expect(a.map((s) => s.id)).toEqual(listInstructionIds());
    expect(new Set(a.map((s) => s.id)).size).toBe(159);
    for (const s of a) {
      for (const f of ['id', 'name', 'pattern', 'group'] as const) {
        expect(String(s[f] || '').trim().length, `${s.id}.${f}`).toBeGreaterThan(0);
      }
      expect(isKnownInstructionId(s.id), s.id).toBe(true);
    }
    const snatch = a.find((s) => s.id === 'snatch')!;
    expect(snatch.name).toBe(SS_EX_META.snatch.name);
    expect(snatch.pattern).toBe('hinge');
    expect(a.some((s) => s.id === 'atlas_stone_load' && s.pattern === 'hinge')).toBe(true);
    expect(a.some((s) => s.id === 'yoke_walk' && s.pattern === 'carry')).toBe(true);
    // мутация результата не влияет на следующие вызовы
    snatch.name = 'mutated';
    snatch.id = 'mutated';
    expect(listAllInstructionSummaries().find((s) => s.id === 'snatch')!.name).toBe(SS_EX_META.snatch.name);
  });
});

describe('searchInstructionIds: поиск по 121 инструкции', () => {
  it('пустой/пробельный запрос → [], мусор → [], limit=0 → []', () => {
    expect(searchInstructionIds('')).toEqual([]);
    expect(searchInstructionIds('   ')).toEqual([]);
    expect(searchInstructionIds(null as any)).toEqual([]);
    expect(searchInstructionIds(undefined as any)).toEqual([]);
    expect(searchInstructionIds('zzzz_unknown_query')).toEqual([]);
    expect(searchInstructionIds('рывок', { limit: 0 })).toEqual([]);
  });

  it('id/name/pattern/group: case-insensitive, стабильный порядок, только известные id', () => {
    const byId = searchInstructionIds('SNATCH');
    expect(byId).toContain('snatch');
    expect(searchInstructionIds('snatch')).toEqual(byId);
    expect(searchInstructionIds('  Snatch  ')).toEqual(byId);
    const byPattern = searchInstructionIds('carry');
    expect(byPattern).toContain('yoke_walk');
    expect(byPattern).toContain('farmers_walk_heavy');
    expect(searchInstructionIds('back').length).toBeGreaterThan(0);
    expect(searchInstructionIds('legs')).toContain('back_squat');
    const all = listInstructionIds();
    for (const id of byPattern) expect(isKnownInstructionId(id), id).toBe(true);
    expect(byPattern).toEqual(all.filter((id) => byPattern.includes(id)));
  });

  it('нормализация ё→е: «подъемы» находит «Подъёмы на носки»', () => {
    expect(searchInstructionIds('подъемы')).toContain('calf_raise');
    expect(searchInstructionIds('подъёмы')).toContain('calf_raise');
    expect(searchInstructionIds('ПОДЪЕМЫ')).toEqual(searchInstructionIds('подъемы'));
  });

  it('синонимы русских названий: рывок, толчок, присед, тяга, жим, штанга, йок, фермер, камень', () => {
    expect(searchInstructionIds('рывок')).toContain('snatch');
    expect(searchInstructionIds('рывок')).toContain('hang_snatch');
    expect(searchInstructionIds('толчок')).toContain('clean_and_jerk');
    expect(searchInstructionIds('толчок')).toEqual(expect.arrayContaining(['push_jerk', 'split_jerk']));
    expect(searchInstructionIds('присед')).toEqual(
      expect.arrayContaining(['back_squat', 'front_squat', 'pause_squat']),
    );
    expect(searchInstructionIds('тяга')).toEqual(
      expect.arrayContaining(['deadlift', 'snatch_pull', 'clean_pull', 'rdl']),
    );
    expect(searchInstructionIds('жим')).toEqual(
      expect.arrayContaining(['bench_bar', 'ohp', 'log_press', 'push_press']),
    );
    expect(searchInstructionIds('штанга')).toContain('back_squat');
    expect(searchInstructionIds('йок')).toContain('yoke_walk');
    expect(searchInstructionIds('фермер')).toContain('farmers_walk_heavy');
    expect(searchInstructionIds('камень')).toEqual(
      expect.arrayContaining(['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'stone_lift']),
    );
    expect(searchInstructionIds('бревно')).toContain('log_press');
    expect(searchInstructionIds('гиря')).toContain('kettlebell_swing');
    expect(searchInstructionIds('сани')).toEqual(
      expect.arrayContaining(['sled_push', 'sled_drag', 'sled_push_sprint']),
    );
    expect(searchInstructionIds('покрышка')).toContain('tire_flip');
    expect(searchInstructionIds('аксель')).toEqual(expect.arrayContaining(['axle_press', 'axle_deadlift']));
    // Синонимы латиницы — по границе токена: без ложных совпадений
    expect(searchInstructionIds('тяга')).not.toContain('pullup');
    expect(searchInstructionIds('спина')).not.toContain('back_squat');
  });

  it('несколько слов — AND; запрос «рывок классический» сужает выдачу до snatch', () => {
    const allSnatch = searchInstructionIds('рывок');
    const narrow = searchInstructionIds('рывок классический');
    expect(narrow).toEqual(['snatch']);
    expect(narrow.length).toBeLessThan(allSnatch.length);
    expect(searchInstructionIds('  присед   пауза ')).toEqual(expect.arrayContaining(['pause_squat']));
    expect(searchInstructionIds('присед пауза')).not.toContain('back_squat');
  });

  it('limit соблюдается (по умолчанию 50, явный меньше), выдача — префикс полной', () => {
    const broad = searchInstructionIds('р');
    expect(broad.length).toBeGreaterThan(3);
    expect(broad.length).toBeLessThanOrEqual(50);
    const three = searchInstructionIds('р', { limit: 3 });
    expect(three.length).toBe(3);
    expect(three).toEqual(broad.slice(0, 3));
    const huge = searchInstructionIds('р', { limit: 1000 });
    expect(huge.length).toBeGreaterThanOrEqual(broad.length);
    expect(huge.length).toBeLessThanOrEqual(159);
    expect(new Set(huge).size).toBe(huge.length);
    // отрицательный/дробный лимит не ломает выдачу
    expect(searchInstructionIds('р', { limit: -5 })).toEqual([]);
    expect(searchInstructionIds('р', { limit: 2.9 }).length).toBe(2);
  });
});
