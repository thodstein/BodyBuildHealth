/**
 * sportsreflector-reference.engine.test.ts — VX-02/VX-03: справочник SportsReflector Open.
 *
 * Проверяем: 108 упражнений / 304 ошибки / 648 замен / 17 паттернов; golden ROM и поля ошибок
 * (реальные поля JSON); замены (топ, лимит, фильтр swap_tags, сортировка); поиск (регистр,
 * ё→е, дефисы, пустой запрос, неизвестный запрос); провенанс/дисклеймер; медиа-индекс
 * (полный набор 108 MP4 + 108 постеров, оригиналы, файлы на диске, URL, алиасы); копии/детерминизм;
 * CLI-скрипт (--help/--list и отказы до сети/загрузки).
 */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  SPORTSREFLECTOR_BME_ALIAS_COUNT,
  SPORTSREFLECTOR_BME_SLUG_ALIASES,
  SPORTSREFLECTOR_MEDIA_BASE,
  SPORTSREFLECTOR_PROVENANCE,
  SPORTSREFLECTOR_SUBSTITUTION_DEFAULT_LIMIT,
  getSportsReflectorExercise,
  getSportsReflectorFaults,
  getSportsReflectorForBiomechanicsSlug,
  getSportsReflectorMedia,
  getSportsReflectorSubstitutions,
  listSportsReflectorExercises,
  listSportsReflectorMedia,
  movementPatterns,
  normalizeSportsReflectorQuery,
  searchSportsReflector,
  sportsReflectorMediaFor,
  sportsReflectorStats,
} from '../sportsreflector-reference.engine';

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'import-sportsreflector.mjs');
const MEDIA_ROOT = path.join(ROOT, 'public', 'exercise-media', 'sportsreflector');

function runScript(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 20000,
  });
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

describe('SportsReflector: данные 108 упражнений (VX-03)', () => {
  it('108 упражнений, 304 ошибки, 648 замен, 17 паттернов; stats совпадает', () => {
    const exercises = listSportsReflectorExercises();
    expect(exercises).toHaveLength(108);
    expect(new Set(exercises.map((e) => e.slug)).size).toBe(108);
    for (const ex of exercises) {
      expect(ex.slug).toMatch(/^[a-z0-9][a-z0-9-]*$/);
      expect(ex.exercise.trim().length).toBeGreaterThan(0);
      expect(ex.movement_pattern.trim().length).toBeGreaterThan(0);
      expect(Object.keys(ex.golden_rom_deg).length).toBeGreaterThan(0);
      expect(ex.faults.length).toBeGreaterThanOrEqual(1);
      expect(ex.substitutes.length).toBe(6);
    }
    const faultsTotal = exercises.reduce((sum, e) => sum + e.faults.length, 0);
    const subsTotal = exercises.reduce((sum, e) => sum + e.substitutes.length, 0);
    expect(faultsTotal).toBe(304);
    expect(subsTotal).toBe(648);
    expect(sportsReflectorStats()).toEqual({
      exercises: 108,
      faults: 304,
      substitutions: 648,
      patterns: movementPatterns().length,
    });
    expect(sportsReflectorStats().patterns).toBe(17);
  });

  it('barbell-squat: golden ROM и поля ошибок соответствуют реальному JSON донора', () => {
    const ex = getSportsReflectorExercise('barbell-squat');
    expect(ex).not.toBeNull();
    expect(ex?.exercise).toBe('Barbell Squat');
    expect(ex?.equipment).toBe('Barbell');
    expect(ex?.movement_pattern).toBe('squat');
    expect(ex?.golden_rom_deg.left_knee).toEqual({ min: 80.5, max: 159.3, rom: 78.8 });
    expect(ex?.golden_rom_deg.torso_lean).toEqual({ min: 2, max: 17.7, rom: 15.7 });

    const faults = getSportsReflectorFaults('barbell-squat');
    expect(faults.length).toBe(3);
    const shallow = faults.find((f) => f.fault_id === 'shallow_depth');
    expect(shallow).toBeTruthy();
    expect(shallow?.name).toBe('Insufficient Squat Depth');
    expect(shallow?.severity).toBe('medium');
    expect(shallow?.primary_joint).toBe('knee');
    expect(shallow?.golden_baseline_deg).toEqual({ knee_min: 73.3, knee_rom: 89.3 });
    expect(shallow?.detection_rule).toContain('knee_min_deg > 88.3');
    expect(shallow?.coaching_fix.length).toBeGreaterThan(0);
    expect(shallow?.visual_cue.length).toBeGreaterThan(0);
    expect(shallow?.injury_risk_area).toBe('patellar_tendon_underload');
    expect(shallow?.regression_slug).toBe('db-goblet-squat');
    expect(faults.every((f) => ['low', 'medium', 'high'].includes(f.severity))).toBe(true);
  });

  it('неизвестный slug: getExercise/faults/substitutions → null/[]', () => {
    expect(getSportsReflectorExercise('no-such-exercise')).toBeNull();
    expect(getSportsReflectorExercise('')).toBeNull();
    expect(getSportsReflectorFaults('no-such-exercise')).toEqual([]);
    expect(getSportsReflectorSubstitutions('no-such-exercise')).toEqual([]);
  });

  it('movementPatterns: 17 уникальных отсортированных паттернов', () => {
    const patterns = movementPatterns();
    expect(patterns).toHaveLength(17);
    expect(new Set(patterns).size).toBe(17);
    expect(patterns).toEqual([...patterns].sort());
    expect(patterns).toContain('squat');
    expect(patterns).toContain('hip_hinge');
    expect(patterns).toContain('horizontal_push');
    patterns.push('mutated');
    expect(movementPatterns()).not.toContain('mutated');
  });
});

describe('SportsReflector: замены (substitutions)', () => {
  it('по умолчанию топ-5 по убыванию similarity_score (в данных 6 замен)', () => {
    expect(SPORTSREFLECTOR_SUBSTITUTION_DEFAULT_LIMIT).toBe(5);
    const subs = getSportsReflectorSubstitutions('barbell-squat');
    expect(subs).toHaveLength(5);
    // При равном similarity_score (0.999) тай-брейк — biomechanical_rom_similarity (0.997 > 0.994).
    expect(subs[0]).toMatchObject({
      slug: 'db-goblet-squat',
      exercise: 'Goblet Squat',
      similarity_score: 0.999,
      biomechanical_rom_similarity: 0.997,
      muscle_overlap_score: 1,
    });
    expect(subs[0].swap_tags).toContain('same_movement_pattern');
    expect(subs[1]).toMatchObject({
      slug: 'barbell-front-squat',
      exercise: 'Front Squat',
      similarity_score: 0.999,
      biomechanical_rom_similarity: 0.994,
    });
    for (let i = 1; i < subs.length; i++) {
      expect(subs[i - 1].similarity_score).toBeGreaterThanOrEqual(subs[i].similarity_score);
    }
    expect(subs.map((s) => s.slug)).not.toContain('bw-squat');
  });

  it('limit: 2 → 2, 0 → [], отрицательный → [], все 6 при limit 10', () => {
    const top2 = getSportsReflectorSubstitutions('barbell-squat', { limit: 2 });
    expect(top2.map((s) => s.slug)).toEqual(['db-goblet-squat', 'barbell-front-squat']);
    expect(getSportsReflectorSubstitutions('barbell-squat', { limit: 0 })).toEqual([]);
    expect(getSportsReflectorSubstitutions('barbell-squat', { limit: -3 })).toEqual([]);
    expect(getSportsReflectorSubstitutions('barbell-squat', { limit: 10 })).toHaveLength(6);
  });

  it('swapTag фильтрует по exact-тегу без учёта регистра', () => {
    const knee = getSportsReflectorSubstitutions('barbell-squat', { swapTag: 'knee_friendly', limit: 10 });
    expect(knee.length).toBeGreaterThan(0);
    expect(knee.every((s) => s.swap_tags.includes('knee_friendly'))).toBe(true);
    expect(knee.map((s) => s.slug)).toContain('db-goblet-squat');
    expect(knee.map((s) => s.slug)).not.toContain('barbell-front-squat');

    const upper = getSportsReflectorSubstitutions('barbell-squat', { swapTag: ' KNEE_FRIENDLY ', limit: 10 });
    expect(upper.map((s) => s.slug)).toEqual(knee.map((s) => s.slug));

    expect(getSportsReflectorSubstitutions('barbell-squat', { swapTag: 'no_such_tag' })).toEqual([]);
    const all = getSportsReflectorSubstitutions('barbell-squat', { swapTag: '', limit: 10 });
    expect(all).toHaveLength(6);
  });

  it('возвращает копии: мутация результата не влияет на канонические данные', () => {
    const first = getSportsReflectorSubstitutions('barbell-squat');
    first[0].swap_tags.push('hacked');
    first[0].exercise = 'changed';
    const second = getSportsReflectorSubstitutions('barbell-squat');
    expect(second[0].swap_tags).not.toContain('hacked');
    expect(second[0].exercise).toBe('Goblet Squat');
  });
});

describe('SportsReflector: поиск и нормализация', () => {
  it('normalizeSportsReflectorQuery: регистр, ё→е, дефисы/подчёркивания, пробелы', () => {
    expect(normalizeSportsReflectorQuery('  Жим  Лёжа ')).toBe('жим лежа');
    expect(normalizeSportsReflectorQuery('BARBELL-squat')).toBe('barbell squat');
    expect(normalizeSportsReflectorQuery('hip_hinge / legs')).toBe('hip hinge legs');
    expect(normalizeSportsReflectorQuery('   ')).toBe('');
  });

  it('поиск: пустой запрос → все 108; по названию/слагу/паттерну/ошибке; неизвестный → []', () => {
    expect(searchSportsReflector('')).toHaveLength(108);
    expect(searchSportsReflector('   ')).toHaveLength(108);

    const squat = searchSportsReflector('BARBELL SQUAT');
    expect(squat.map((e) => e.slug)).toContain('barbell-squat');
    expect(squat.every((e) => /barbell|squat/i.test(`${e.slug} ${e.exercise}`))).toBe(true);

    const goblet = searchSportsReflector('db goblet');
    expect(goblet.map((e) => e.slug)).toEqual(['db-goblet-squat']);

    const hinge = searchSportsReflector('hip hinge');
    expect(hinge.length).toBeGreaterThan(5);
    expect(hinge.every((e) => e.movement_pattern === 'hip_hinge')).toBe(true);

    const valgus = searchSportsReflector('valgus');
    expect(valgus.length).toBeGreaterThan(0);
    expect(valgus.some((e) => e.faults.some((f) => /valgus/i.test(f.name)))).toBe(true);

    expect(searchSportsReflector('zzzz-no-such')).toEqual([]);
  });
});

describe('SportsReflector: провенанс и медиа (VX-02)', () => {
  it('SPORTSREFLECTOR_PROVENANCE: репо, CC BY 4.0, ссылка, дисклеймер «ориентир, не диагноз»', () => {
    expect(Object.isFrozen(SPORTSREFLECTOR_PROVENANCE)).toBe(true);
    expect(SPORTSREFLECTOR_PROVENANCE.donorRepo).toBe('benjaminpires/sportsreflector-open-biomechanics');
    expect(SPORTSREFLECTOR_PROVENANCE.mediaRepo).toBe('benjaminpires/sportsreflector-open-gym-animations');
    expect(SPORTSREFLECTOR_PROVENANCE.donorRepoUrl).toMatch(/^https:\/\/github\.com\/benjaminpires\//);
    expect(SPORTSREFLECTOR_PROVENANCE.license).toBe('CC BY 4.0');
    expect(SPORTSREFLECTOR_PROVENANCE.licenseUrl).toContain('creativecommons.org/licenses/by/4.0');
    expect(SPORTSREFLECTOR_PROVENANCE.sourceUrl).toBe('https://sportsreflector.com/animations');
    expect(SPORTSREFLECTOR_PROVENANCE.attribution).toContain('SportsReflector');
    expect(SPORTSREFLECTOR_PROVENANCE.attribution).toContain('CC BY 4.0');
    expect(SPORTSREFLECTOR_PROVENANCE.disclaimer).toContain('Ориентир');
    expect(SPORTSREFLECTOR_PROVENANCE.disclaimer).toContain('не диагноз');
    expect(SPORTSREFLECTOR_PROVENANCE.disclaimer).toContain('не автоматическая оценка техники');
  });

  it('локальный медиа-индекс: полный набор 108 клипов + 108 постеров (оригиналы, без лимита 4 МБ)', () => {
    expect(SPORTSREFLECTOR_MEDIA_BASE).toBe('/exercise-media/sportsreflector');
    const media = listSportsReflectorMedia();
    const exercises = listSportsReflectorExercises();
    expect(media).toHaveLength(108);
    expect(media).toHaveLength(exercises.length);
    const slugs = new Set(exercises.map((e) => e.slug));
    const mediaSlugs = new Set(media.map((m) => m.slug));
    expect(mediaSlugs.size).toBe(108);
    for (const ex of exercises) expect(mediaSlugs.has(ex.slug), ex.slug).toBe(true);

    let totalBytes = 0;
    for (const item of media) {
      expect(slugs.has(item.slug), item.slug).toBe(true);
      expect(item.video).toBe(`videos/${item.slug}.mp4`);
      expect(item.poster).toBe(`posters/${item.slug}.jpg`);
      expect(item.videoUrl).toBe(`${SPORTSREFLECTOR_MEDIA_BASE}/videos/${item.slug}.mp4`);
      expect(item.posterUrl).toBe(`${SPORTSREFLECTOR_MEDIA_BASE}/posters/${item.slug}.jpg`);
      expect(item.license).toBe('CC BY 4.0');
      expect(item.attribution).toContain('SportsReflector');
      const videoPath = path.join(MEDIA_ROOT, 'videos', `${item.slug}.mp4`);
      const posterPath = path.join(MEDIA_ROOT, 'posters', `${item.slug}.jpg`);
      expect(fs.existsSync(videoPath), videoPath).toBe(true);
      expect(fs.existsSync(posterPath), posterPath).toBe(true);
      expect(fs.statSync(videoPath).size).toBe(item.videoBytes);
      expect(fs.statSync(posterPath).size).toBe(item.posterBytes);
      // Оригинальные файлы донора: размер > 0, MP4-сигнатура ftyp, JPEG SOI.
      expect(item.videoBytes).toBeGreaterThan(0);
      expect(item.posterBytes).toBeGreaterThan(0);
      expect(fs.readFileSync(videoPath).subarray(4, 8).toString('ascii')).toBe('ftyp');
      expect(fs.readFileSync(posterPath).subarray(0, 2).toString('hex')).toBe('ffd8');
      totalBytes += item.videoBytes + item.posterBytes;
    }
    // Полный набор существенно больше прежнего выборочного бюджета 4 МБ (качество важнее лимита).
    expect(totalBytes).toBeGreaterThan(4 * 1024 * 1024);
    expect(totalBytes).toBeGreaterThan(30 * 1024 * 1024);
    // index.json + ATTRIBUTION.md на месте, файлов в папках ровно по 108.
    expect(fs.existsSync(path.join(MEDIA_ROOT, 'index.json'))).toBe(true);
    expect(fs.existsSync(path.join(MEDIA_ROOT, 'ATTRIBUTION.md'))).toBe(true);
    expect(fs.readdirSync(path.join(MEDIA_ROOT, 'videos')).filter((f) => f.endsWith('.mp4'))).toHaveLength(108);
    expect(fs.readdirSync(path.join(MEDIA_ROOT, 'posters')).filter((f) => f.endsWith('.jpg'))).toHaveLength(108);
    const attr = fs.readFileSync(path.join(MEDIA_ROOT, 'ATTRIBUTION.md'), 'utf8');
    expect(attr).toContain('CC BY 4.0');
    expect(attr).toContain('https://sportsreflector.com/animations');
  });

  it('getSportsReflectorMedia / sportsReflectorMediaFor: все 108 slug с медиа, неизвестный → null', () => {
    const media = listSportsReflectorMedia();
    for (const ex of listSportsReflectorExercises()) {
      const got = getSportsReflectorMedia(ex.slug);
      expect(got, ex.slug).not.toBeNull();
      expect(got?.slug).toBe(ex.slug);
      expect(sportsReflectorMediaFor(ex.slug)).toEqual(got);
    }
    const withMedia = media[0];
    const got = getSportsReflectorMedia(withMedia.slug);
    expect(getSportsReflectorMedia('no-such')).toBeNull();
    expect(sportsReflectorMediaFor('no-such')).toBeNull();
    expect(getSportsReflectorMedia('')).toBeNull();

    // Копия: мутация не ломает индекс.
    got!.exercise = 'changed';
    expect(getSportsReflectorMedia(withMedia.slug)?.exercise).toBe(withMedia.exercise);
  });
});

describe('SportsReflector: детерминизм и копии', () => {
  it('повторные вызовы дают одинаковый результат; мутация списка не влияет на следующий', () => {
    expect(listSportsReflectorExercises()).toEqual(listSportsReflectorExercises());
    expect(sportsReflectorStats()).toEqual(sportsReflectorStats());
    expect(listSportsReflectorMedia()).toEqual(listSportsReflectorMedia());
    expect(searchSportsReflector('squat')).toEqual(searchSportsReflector('squat'));

    const first = listSportsReflectorExercises();
    first[0].exercise = 'mutated';
    first[0].golden_rom_deg.left_knee.min = -999;
    expect(listSportsReflectorExercises()[0].exercise).not.toBe('mutated');
    expect(listSportsReflectorExercises()[0].golden_rom_deg.left_knee.min).not.toBe(-999);

    const media = listSportsReflectorMedia();
    media[0].videoUrl = '/hacked.mp4';
    expect(listSportsReflectorMedia()[0].videoUrl).not.toBe('/hacked.mp4');
  });
});

describe('SportsReflector: VX-03 карта алиасов биомеханика → SportsReflector (advisory-only)', () => {
  const BME_EXERCISES_PATH = path.join(ROOT, 'src', 'data', 'biomechanics', 'exercises.json');

  function bmeSlugs(): Set<string> {
    const raw = JSON.parse(fs.readFileSync(BME_EXERCISES_PATH, 'utf8')) as {
      count?: number;
      exercises?: Array<{ id?: string; slug?: string }>;
    };
    expect(raw.count).toBe(69);
    const list = raw.exercises ?? [];
    expect(list).toHaveLength(69);
    return new Set(list.map((e) => e.slug ?? '').filter((s) => s.length > 0));
  }

  it('все ключи — валидные slug биомеханики (69), все значения — slug SportsReflector (108), count ≥ 20', () => {
    const bme = bmeSlugs();
    expect(bme.size).toBe(69);
    const sr = new Set(listSportsReflectorExercises().map((e) => e.slug));
    expect(sr.size).toBe(108);
    const entries = Object.entries(SPORTSREFLECTOR_BME_SLUG_ALIASES);
    expect(entries.length).toBe(SPORTSREFLECTOR_BME_ALIAS_COUNT);
    expect(entries.length).toBeGreaterThanOrEqual(20);
    expect(Object.isFrozen(SPORTSREFLECTOR_BME_SLUG_ALIASES)).toBe(true);
    for (const [bmeSlug, srSlug] of entries) {
      expect(bme.has(bmeSlug), `biomechanics slug ${bmeSlug}`).toBe(true);
      expect(sr.has(srSlug), `sportsreflector slug ${srSlug} (from ${bmeSlug})`).toBe(true);
      expect(srSlug).toMatch(/^[a-z0-9][a-z0-9-]*$/);
    }
    // Точное пересечение slug пустое — связь существует только через явную карту.
    for (const key of Object.keys(SPORTSREFLECTOR_BME_SLUG_ALIASES)) {
      expect(sr.has(key)).toBe(false);
    }
  });

  it('каждая запись карты даёт reference: упражнение, faults и топ-3 замены (копии движка)', () => {
    for (const [bmeSlug, srSlug] of Object.entries(SPORTSREFLECTOR_BME_SLUG_ALIASES)) {
      const ref = getSportsReflectorForBiomechanicsSlug(bmeSlug);
      expect(ref, bmeSlug).not.toBeNull();
      expect(ref?.srSlug).toBe(srSlug);
      expect(ref?.exercise).toEqual(getSportsReflectorExercise(srSlug));
      expect(ref?.faults).toEqual(getSportsReflectorFaults(srSlug));
      expect(ref?.substitutes).toEqual(getSportsReflectorSubstitutions(srSlug, { limit: 3 }));
      expect(ref?.substitutes.length ?? 0).toBeLessThanOrEqual(3);
    }
  });

  it('конкретные соответствия: присед, жим, тяга, подтягивания, трицепс, штанга', () => {
    const squat = getSportsReflectorForBiomechanicsSlug('barbell_back_squat_high_bar');
    expect(squat?.srSlug).toBe('barbell-squat');
    expect(squat?.exercise.exercise).toBe('Barbell Squat');
    expect(squat?.faults.map((f) => f.fault_id)).toEqual([
      'shallow_depth',
      'excessive_forward_lean',
      'knee_valgus_asymmetry',
    ]);
    expect(squat?.faults[0].name).toBe('Insufficient Squat Depth');
    expect(squat?.substitutes.map((s) => s.slug).slice(0, 2)).toEqual(['db-goblet-squat', 'barbell-front-squat']);

    const bench = getSportsReflectorForBiomechanicsSlug('barbell_bench_press_flat');
    expect(bench?.srSlug).toBe('barbell-bench');
    expect(bench?.exercise.exercise).toBe('Bench Press');
    expect(bench?.faults.length).toBeGreaterThan(0);
    expect(bench?.substitutes.length).toBe(3);

    const rdl = getSportsReflectorForBiomechanicsSlug('romanian_deadlift');
    expect(rdl?.srSlug).toBe('barbell-rdl');
    expect(rdl?.exercise.exercise).toBe('Romanian Deadlift');

    const pullup = getSportsReflectorForBiomechanicsSlug('pull_up_pronated');
    expect(pullup?.srSlug).toBe('bw-pullup');
    expect(pullup?.exercise.exercise).toBe('Pull-Up');

    const pushdown = getSportsReflectorForBiomechanicsSlug('triceps_pushdown_cable');
    expect(pushdown?.srSlug).toBe('cable-pushdown-bar');
    expect(pushdown?.exercise.exercise).toBe('Cable Pushdown (Bar)');

    // Пробелы вокруг slug обрезаются; паузные соревновательные варианты → базовые barbell-записи.
    expect(getSportsReflectorForBiomechanicsSlug('  paused_back_squat  ')?.srSlug).toBe('barbell-squat');
    expect(getSportsReflectorForBiomechanicsSlug('competition_bench_press_paused')?.srSlug).toBe('barbell-bench');
  });

  it('несопоставленный/неизвестный/пустой/прототипный slug → null', () => {
    expect(getSportsReflectorForBiomechanicsSlug(null)).toBeNull();
    expect(getSportsReflectorForBiomechanicsSlug(undefined)).toBeNull();
    expect(getSportsReflectorForBiomechanicsSlug('')).toBeNull();
    expect(getSportsReflectorForBiomechanicsSlug('   ')).toBeNull();
    expect(getSportsReflectorForBiomechanicsSlug('atlas_stone_load')).toBeNull();
    expect(getSportsReflectorForBiomechanicsSlug('no_such_exercise')).toBeNull();
    expect(getSportsReflectorForBiomechanicsSlug('barbell-squat')).toBeNull();
    expect(getSportsReflectorForBiomechanicsSlug('toString')).toBeNull();
    expect(getSportsReflectorForBiomechanicsSlug('constructor')).toBeNull();
  });

  it('возвращает копии: мутация exercise/faults/substitutes не меняет следующие вызовы', () => {
    const first = getSportsReflectorForBiomechanicsSlug('barbell_back_squat_high_bar');
    expect(first).not.toBeNull();
    first!.exercise.exercise = 'mutated';
    first!.exercise.golden_rom_deg.left_knee.min = -999;
    first!.faults[0].name = 'mutated fault';
    first!.faults[0].golden_baseline_deg.knee_min = -1;
    first!.substitutes[0].exercise = 'mutated sub';
    first!.substitutes[0].swap_tags.push('hacked');

    const second = getSportsReflectorForBiomechanicsSlug('barbell_back_squat_high_bar');
    expect(second?.exercise.exercise).toBe('Barbell Squat');
    expect(second?.exercise.golden_rom_deg.left_knee.min).toBe(80.5);
    expect(second?.faults[0].name).toBe('Insufficient Squat Depth');
    expect(second?.faults[0].golden_baseline_deg.knee_min).toBe(73.3);
    expect(second?.substitutes[0].exercise).toBe('Goblet Squat');
    expect(second?.substitutes[0].swap_tags).not.toContain('hacked');
  });
});

describe('SportsReflector: CLI scripts/import-sportsreflector.mjs', () => {
  it('--help: справка со всеми режимами и лицензией', () => {
    const res = runScript(['--help']);
    expect(res.status).toBe(0);
    for (const token of ['--data', '--media', '--all --out <dir>', '--list', '--max-mb', 'CC BY 4.0']) {
      expect(res.stdout).toContain(token);
    }
  });

  it('--list: офлайн-таблица 108 упражнений и медиа-флагов', () => {
    const mediaCount = listSportsReflectorMedia().length;
    const res = runScript(['--list']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('упражнений: 108; faults: 304; substitutions: 648; паттернов: 17');
    expect(res.stdout).toContain(`локальное медиа: ${mediaCount} клипов + ${mediaCount} постеров`);
    expect(res.stdout).toContain('barbell-squat');
    expect(res.stdout).toContain('barbell-snatch');
    expect(res.stdout).toContain('вне PWA precache');
  });

  it('--help: --max-mb опционален (по умолчанию лимита нет, полный набор 108)', () => {
    const res = runScript(['--help']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('полный набор');
    expect(res.stdout).toContain('лимита объёма НЕТ');
    expect(res.stdout).toContain('--media [--max-mb M]');
    expect(res.stdout).toContain('С --max-mb M — опциональный выборочный режим');
  });

  it('отказы до сети/загрузки: --media --max-mb 0, --all без --out, --all --out в public/', () => {
    const badLimit = runScript(['--media', '--max-mb', '0']);
    expect(badLimit.status).toBe(1);
    expect(badLimit.stderr).toContain('--max-mb ожидает положительное число');

    const noOut = runScript(['--all']);
    expect(noOut.status).toBe(1);
    expect(noOut.stderr).toContain('--out');

    const protectedOut = runScript(['--all', '--out', 'public/exercise-media/should-not-exist']);
    expect(protectedOut.status).toBe(1);
    expect(protectedOut.stderr).toContain('отказ до сети');
    expect(protectedOut.stderr).toContain('public/');
    expect(fs.existsSync(path.join(ROOT, 'public', 'exercise-media', 'should-not-exist'))).toBe(false);
  });

  it('неизвестный флаг → ошибка', () => {
    const res = runScript(['--nope']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('неизвестный флаг');
  });
});
