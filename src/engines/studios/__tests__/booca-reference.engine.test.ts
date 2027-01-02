/**
 * booca-reference.engine.test.ts — VX-01 (волна 34): справочный слой Booca All Sports (fitness).
 *
 * Проверяем: загрузку данных (375 движений / 8 групп / 8 паков, тиры 49/285/41), уникальность
 * slug, привязку к пакам, скачанные постеры (27 шт. ≤ 2.5 МБ, файлы существуют), фильтры
 * listBoocaMotions (группа/тир/поиск с регистром/ё→е/`_`→пробел), boocaTierLabel/boocaStats/
 * boocaPhasesForPack (детерминизм и копии), BOOCA_PROVENANCE/BOOCA_DISCLAIMER, устойчивость
 * parseBoocaData, чистые парсеры импортёра (md/index/bin) и офлайн-команды CLI (--dry-run/--list/--help).
 */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  BOOCA_DISCLAIMER,
  BOOCA_PROVENANCE,
  BOOCA_TIER_HINTS,
  BOOCA_TIER_LABELS,
  boocaGeneratedAt,
  boocaPhasesForPack,
  boocaStats,
  boocaTierLabel,
  listBoocaGroups,
  listBoocaMotions,
  listBoocaPacks,
  normalizeBoocaQuery,
  parseBoocaData,
  type BoocaTier,
} from '../booca-reference.engine';
import {
  GROUPS,
  TIER_BY_EMOJI,
  normalizePackHeader,
  parseBinHeader,
  parseFitnessIndex,
  parseGalleryCount,
  parseGalleryMarkdown,
  selectPosterCandidates,
  tierFromEmoji,
} from '../../../../scripts/import-booca-fitness.mjs';

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'import-booca-fitness.mjs');
const DATA_FILE = path.join(ROOT, 'src', 'data', 'booca', 'fitness-motions.json');
const POSTER_DIR = path.join(ROOT, 'public', 'exercise-media', 'booca');
const POSTER_LEGACY_LIMIT_BYTES = Math.floor(2.5 * 1048576);
const SOFT_POSTER_CAP_BYTES = Math.floor(60 * 1048576);

function runScript(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 20000,
  });
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

describe('booca-reference: данные VX-01', () => {
  it('375 движений, 8 групп, тиры 49 verified / 285 partly / 41 calculated', () => {
    expect(boocaStats()).toEqual({ total: 375, verified: 49, partly: 285, calculated: 41, groups: 8 });
    const groups = listBoocaGroups();
    expect(groups.map((g) => g.id)).toEqual([
      'legs',
      'glutes',
      'chest',
      'back',
      'shoulders',
      'arms',
      'abs',
      'full-body',
    ]);
    expect(groups.map((g) => g.motions.length)).toEqual([77, 25, 38, 44, 48, 36, 53, 54]);
    for (const group of groups) {
      expect(group.label.trim().length, group.id).toBeGreaterThan(0);
      expect(group.motions.length, group.id).toBeGreaterThan(0);
      for (const motion of group.motions) {
        expect(motion.name.trim().length, motion.slug).toBeGreaterThan(0);
        expect(motion.slug, motion.slug).toMatch(/^[a-z0-9][a-z0-9_-]*$/);
        expect(['verified', 'partly', 'calculated'], motion.slug).toContain(motion.tier);
        expect(motion.pack, motion.slug).toMatch(/^fitness_/);
      }
    }
    const slugs = groups.flatMap((g) => g.motions.map((m) => m.slug));
    expect(slugs).toHaveLength(375);
    expect(new Set(slugs).size).toBe(375);
  });

  it('8 паков: фазы/кадры/fps/оборудование; каждый motion.pack существует и совпадает с группой', () => {
    const packs = listBoocaPacks();
    expect(packs).toHaveLength(8);
    const packIds = new Set(packs.map((p) => p.id));
    const packGroup = new Map(packs.map((p) => [p.id, p.group]));
    for (const pack of packs) {
      expect(pack.file, pack.id).toBe(`app/a/pakete/${pack.id}.bin`);
      expect(pack.frames, pack.id).toBeGreaterThan(0);
      expect(pack.fps, pack.id).toBeGreaterThan(0);
      expect(pack.framesFree + pack.framesFixed, pack.id).toBe(66);
      expect(pack.phases.length, pack.id).toBeGreaterThanOrEqual(2);
      expect(pack.equipment.length, pack.id).toBeGreaterThan(0);
      let prevEnd = 0;
      for (const phase of pack.phases) {
        expect(phase.label.length, pack.id).toBeGreaterThan(0);
        expect(phase.startSec, pack.id).toBeGreaterThanOrEqual(0);
        expect(phase.endSec, pack.id).toBeGreaterThan(phase.startSec);
        expect(phase.startSec, pack.id).toBeCloseTo(prevEnd, 3);
        expect(phase.endSec, pack.id).toBeLessThanOrEqual(pack.durationSec + 1e-6);
        prevEnd = phase.endSec;
      }
    }
    for (const group of listBoocaGroups()) {
      for (const motion of group.motions) {
        expect(packIds.has(motion.pack as string), motion.slug).toBe(true);
        expect(packGroup.get(motion.pack as string), motion.slug).toBe(group.id);
      }
    }
  });

  it('постеры: все 375 движений имеют локальный image и файл на диске; лимит 2.5 МБ снят (факт > 2.5 МБ, ≤ 60 МБ)', () => {
    const motions = listBoocaMotions();
    const withImage = motions.filter((m) => typeof m.image === 'string');
    expect(withImage).toHaveLength(375);
    let totalBytes = 0;
    for (const motion of withImage) {
      expect(motion.image, motion.slug).toBe(`img/${motion.slug}.webp`);
      const file = path.join(POSTER_DIR, 'img', `${motion.slug}.webp`);
      expect(fs.existsSync(file), file).toBe(true);
      const size = fs.statSync(file).size;
      expect(size).toBeGreaterThan(1000);
      totalBytes += size;
    }
    // Лимит 2.5 МБ снят по уточнению пользователя (качество важнее): все постеры галереи, мягкий предел 60 МБ.
    expect(totalBytes).toBeGreaterThan(POSTER_LEGACY_LIMIT_BYTES);
    expect(totalBytes).toBeLessThanOrEqual(SOFT_POSTER_CAP_BYTES);
    const index = JSON.parse(fs.readFileSync(path.join(POSTER_DIR, 'index.json'), 'utf8'));
    expect(index.version).toBe(1);
    expect(index.limitMb).toBe(60);
    expect(index.galleryMotions).toBe(375);
    expect(index.downloadedAll).toBe(true);
    expect(index.fileCount).toBe(375);
    expect(index.bytes).toBe(totalBytes);
    const indexSlugs = index.items.map((it: { slug: string }) => it.slug);
    expect([...indexSlugs].sort()).toEqual(withImage.map((m) => m.slug).sort());
    expect(index.items.every((it: { file: string }) => it.file === `img/${it.slug}.webp`)).toBe(true);
    expect(fs.existsSync(path.join(POSTER_DIR, 'ATTRIBUTION.md'))).toBe(true);
    const attribution = fs.readFileSync(path.join(POSTER_DIR, 'ATTRIBUTION.md'), 'utf8');
    expect(attribution).toMatch(/Booca All Sports/);
    expect(attribution).toMatch(/Apache-2\.0/);
    expect(attribution).toMatch(/CC BY 4\.0/);
    expect(attribution).toMatch(/375 из 375/);
    expect(attribution).toMatch(/все постеры галереи/);
  });

  it('провенанс: source в JSON совпадает с BOOCA_PROVENANCE; дата фиксированная', () => {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    expect(raw.generatedAt).toBe('2027-01-02');
    expect(boocaGeneratedAt()).toBe('2027-01-02');
    expect(raw.source).toEqual(BOOCA_PROVENANCE);
    expect(BOOCA_PROVENANCE.repo).toBe('marcohildebrandmh-ops/booca-all-sports');
    expect(BOOCA_PROVENANCE.branch).toBe('main');
    expect(BOOCA_PROVENANCE.repoUrl).toBe('https://github.com/marcohildebrandmh-ops/booca-all-sports');
    expect(BOOCA_PROVENANCE.siteUrl).toBe('https://www.booca.org/');
    expect(BOOCA_PROVENANCE.codeLicense).toBe('Apache-2.0');
    expect(BOOCA_PROVENANCE.dataLicense).toBe('CC BY 4.0');
    expect(BOOCA_PROVENANCE.attribution).toBe('Booca (booca.org)');
    expect(BOOCA_PROVENANCE.role).toBe('reference');
    expect(BOOCA_PROVENANCE.roleNote).toMatch(/ориентир/);
    expect(BOOCA_PROVENANCE.roleNote).toMatch(/не измерение/);
  });
});

describe('booca-reference: тиры и подписи', () => {
  it('boocaTierLabel: verified → Проверено, partly → Частично подтверждено, calculated → Расчётная оценка', () => {
    expect(boocaTierLabel('verified')).toBe('Проверено');
    expect(boocaTierLabel('partly')).toBe('Частично подтверждено');
    expect(boocaTierLabel('calculated')).toBe('Расчётная оценка');
    expect(boocaTierLabel('unknown' as BoocaTier)).toBe('Расчётная оценка');
    expect(BOOCA_TIER_LABELS).toEqual({
      verified: 'Проверено',
      partly: 'Частично подтверждено',
      calculated: 'Расчётная оценка',
    });
    for (const tier of ['verified', 'partly', 'calculated'] as const) {
      expect(BOOCA_TIER_HINTS[tier].trim().length).toBeGreaterThan(0);
    }
    expect(BOOCA_TIER_HINTS.calculated).toMatch(/не измерение/);
  });

  it('BOOCA_DISCLAIMER содержит обязательную пометку про Calculated и лицензии', () => {
    expect(BOOCA_DISCLAIMER).toBe(
      'Calculated — расчётная оценка, не измерение; ориентир Booca All Sports (Apache-2.0/CC BY 4.0)',
    );
  });
});

describe('booca-reference: фильтры listBoocaMotions', () => {
  it('без опций — все 375 в порядке галереи; копии не мутируют данные', () => {
    const all = listBoocaMotions();
    const again = listBoocaMotions();
    expect(all).toHaveLength(375);
    expect(all).toEqual(again);
    const first = all[0];
    expect(first.slug).toBe('kniebeuge');
    first.name = 'ИЗМЕНЕНО';
    expect(listBoocaMotions()[0].name).toBe('Squat');
  });

  it('фильтр по группе и тиру (включая комбинации и неизвестную группу)', () => {
    expect(listBoocaMotions({ group: 'legs' })).toHaveLength(77);
    expect(listBoocaMotions({ group: 'glutes' })).toHaveLength(25);
    expect(listBoocaMotions({ group: 'full-body' })).toHaveLength(54);
    expect(listBoocaMotions({ group: 'unknown' })).toEqual([]);
    expect(listBoocaMotions({ tier: 'verified' })).toHaveLength(49);
    expect(listBoocaMotions({ tier: 'partly' })).toHaveLength(285);
    expect(listBoocaMotions({ tier: 'calculated' })).toHaveLength(41);
    const absVerified = listBoocaMotions({ group: 'abs', tier: 'verified' });
    expect(absVerified).toHaveLength(3);
    expect(absVerified.every((m) => m.tier === 'verified')).toBe(true);
    expect(listBoocaMotions({ group: 'abs', tier: 'verified' })).toEqual(absVerified);
  });

  it('поиск: регистр, ё→е, `_`/`-`→пробел, RU-группа, slug, комбинация с фильтрами', () => {
    const hipUpper = listBoocaMotions({ query: 'HIP THRUST' });
    const hipLower = listBoocaMotions({ query: 'hip thrust' });
    expect(hipUpper).toEqual(hipLower);
    expect(hipUpper.some((m) => m.slug === 'hipthrust')).toBe(true);
    expect(hipUpper.every((m) => /hip|thrust/i.test(`${m.name} ${m.slug}`))).toBe(true);

    const bySlug = listBoocaMotions({ query: 'fit_frosch' });
    expect(bySlug.map((m) => m.slug)).toContain('fit_frosch');
    expect(listBoocaMotions({ query: 'fit frosch' }).map((m) => m.slug)).toContain('fit_frosch');

    // RU-подпись группы: «Ягодицы» → 25, «Всё тело» с ё и без ё → 54.
    expect(listBoocaMotions({ query: 'ягодицы' })).toHaveLength(25);
    expect(listBoocaMotions({ query: 'все тело' })).toHaveLength(54);
    expect(listBoocaMotions({ query: 'ВСЁ ТЕЛО' })).toHaveLength(54);

    expect(listBoocaMotions({ query: '   ' })).toHaveLength(375);
    expect(listBoocaMotions({ query: 'нет-такого-движения-xyz' })).toEqual([]);
    const squatLegs = listBoocaMotions({ group: 'legs', query: 'squat' });
    expect(squatLegs.length).toBeGreaterThan(0);
    expect(squatLegs.some((m) => m.slug === 'kniebeuge')).toBe(true);
  });

  it('normalizeBoocaQuery: регистр, ё→е, `_`/`-`→пробел, пробелы', () => {
    expect(normalizeBoocaQuery('  ВСЁ__Тело  ')).toBe('все тело');
    expect(normalizeBoocaQuery('Fit-Frosch')).toBe('fit frosch');
    expect(normalizeBoocaQuery('Hip  THRUST')).toBe('hip thrust');
  });
});

describe('booca-reference: фазы паков', () => {
  it('boocaPhasesForPack: 4 фазы glutes, детерминизм, копии; неизвестный пак → []', () => {
    const phases = boocaPhasesForPack('fitness_gesaess');
    expect(phases).toEqual([
      { label: 'ab', startSec: 0, endSec: 1.1 },
      { label: 'unten', startSec: 1.1, endSec: 1.35 },
      { label: 'auf', startSec: 1.35, endSec: 2.15 },
      { label: 'oben', startSec: 2.15, endSec: 2.75 },
    ]);
    const again = boocaPhasesForPack('fitness_gesaess');
    expect(again).toEqual(phases);
    phases[0].label = 'ИЗМЕНЕНО';
    phases.push({ label: 'x', startSec: 9, endSec: 10 });
    expect(boocaPhasesForPack('fitness_gesaess')).toHaveLength(4);
    expect(boocaPhasesForPack('fitness_gesaess')[0].label).toBe('ab');
    expect(boocaPhasesForPack('unknown-pack')).toEqual([]);
  });

  it('все 8 паков покрывают 0..duration без разрывов (кроме последнего незакрытого хвоста ganzkoerper)', () => {
    for (const pack of listBoocaPacks()) {
      const phases = boocaPhasesForPack(pack.id);
      expect(phases[0].startSec, pack.id).toBe(0);
      for (let i = 1; i < phases.length; i++) {
        expect(phases[i].startSec, pack.id).toBeCloseTo(phases[i - 1].endSec, 3);
      }
      expect(phases[phases.length - 1].endSec, pack.id).toBeLessThanOrEqual(pack.durationSec + 1e-6);
    }
  });
});

describe('booca-reference: устойчивость parseBoocaData', () => {
  it('отбрасывает битые движения/группы/паки, небезопасные картинки; пустой вход не падает', () => {
    const parsed = parseBoocaData({
      source: { name: 'X', repo: 'a/b', codeLicense: 'MIT' },
      generatedAt: '2026-01-01',
      groups: [
        { id: 'g1', label: 'Группа', motions: [] },
        {
          id: 'g2',
          label: 'Группа 2',
          labelEn: 'Group 2',
          motions: [
            { name: 'Bad tier', slug: 'bad_tier', tier: 'bogus' },
            { name: 'Bad image', slug: 'bad_img', tier: 'verified', image: 'http://evil/x.webp' },
            { name: 'No slug', slug: '', tier: 'verified' },
            { name: 'Good', slug: 'good-one', tier: 'calculated', pack: 'fitness_x', image: 'img/good-one.webp' },
            { name: 'Dup', slug: 'good-one', tier: 'verified' },
          ],
        },
        { id: 'g2', label: 'Дубль', motions: [{ name: 'X', slug: 'x', tier: 'verified' }] },
      ],
      packs: [
        { id: 'p1', file: 'app/a/pakete/p1.bin', frames: 60, fps: 60, durationSec: 1, phases: [], equipment: [] },
        {
          id: 'p2',
          file: 'app/a/pakete/p2.bin',
          frames: 60,
          fps: 60,
          durationSec: 1,
          phases: [{ label: 'ab', startSec: 0, endSec: 1 }],
          equipment: ['bank', '', 'matte'],
          framesFree: 10,
          framesFixed: 20,
        },
      ],
    });
    expect(parsed.source.name).toBe('X');
    expect(parsed.source.repo).toBe('a/b');
    expect(parsed.source.codeLicense).toBe('MIT');
    expect(parsed.source.dataLicense).toBe(BOOCA_PROVENANCE.dataLicense);
    expect(parsed.groups.map((g) => g.id)).toEqual(['g1', 'g2']);
    expect(parsed.groups[1].motions).toEqual([
      { name: 'Bad image', slug: 'bad_img', tier: 'verified' },
      { name: 'Good', slug: 'good-one', tier: 'calculated', pack: 'fitness_x', image: 'img/good-one.webp' },
    ]);
    expect(parsed.packs).toHaveLength(1);
    expect(parsed.packs[0]).toMatchObject({ id: 'p2', equipment: ['bank', 'matte'], framesFree: 10, framesFixed: 20 });

    const empty = parseBoocaData(null);
    expect(empty.groups).toEqual([]);
    expect(empty.packs).toEqual([]);
    expect(empty.source).toEqual(BOOCA_PROVENANCE);
  });
});

describe('import-booca-fitness.mjs: чистые парсеры', () => {
  it('parseGalleryMarkdown: тиры/имена/slug/счётчик; ошибки на битых данных', () => {
    const md = `# Fitness: Glutes

[All sports](README.md)  ·  [Fitness](fitness.md)  ·  2 motions

<table>
<tr>
<td width="33%" align="center"><img src="img/hipthrust.webp" width="280" loading="lazy" alt="Hip Thrust"><br>🟡 Hip Thrust</td>
<td width="33%" align="center"><img src="img/fit_x.webp" width="280" loading="lazy" alt="X Move"><br>⚪ X Move</td>
</tr>
</table>`;
    const parsed = parseGalleryMarkdown(md);
    expect(parsed.title).toBe('Fitness: Glutes');
    expect(parsed.declaredCount).toBe(2);
    expect(parsed.motions).toEqual([
      { slug: 'hipthrust', name: 'Hip Thrust', tier: 'partly' },
      { slug: 'fit_x', name: 'X Move', tier: 'calculated' },
    ]);
    expect(parseGalleryCount('· 375 motions')).toBe(375);
    expect(parseGalleryCount('нет числа')).toBeNull();
    expect(tierFromEmoji('🟢')).toBe('verified');
    expect(tierFromEmoji('🟡')).toBe('partly');
    expect(tierFromEmoji('⚪')).toBe('calculated');
    expect(tierFromEmoji('❓')).toBeNull();
    expect(Object.keys(TIER_BY_EMOJI)).toHaveLength(3);
    expect(GROUPS).toHaveLength(8);

    expect(() => parseGalleryMarkdown('<td><img src="img/a.webp" alt="A"><br>❓ A</td>')).toThrow(/тир-эмодзи/);
    expect(() => parseGalleryMarkdown('<td><img src="img/a.webp" alt="B"><br>🟢 A</td>')).toThrow(/не совпадает с alt/);
    expect(() =>
      parseGalleryMarkdown(
        '<td><img src="img/a.webp" alt="A"><br>🟢 A</td><td><img src="img/a.webp" alt="A"><br>🟢 A</td>',
      ),
    ).toThrow(/дубликат/);
  });

  it('parseBinHeader: 4-байтовый LE uint32 + JSON; неполный буфер → complete:false; битый JSON — ошибка', () => {
    const json = JSON.stringify({ n: 60, fps: 60, phasen: [['ab', 0, 1]], frei: [], fest: [], ding: [], kontakt: 1 });
    const len = Buffer.alloc(4);
    len.writeUInt32LE(Buffer.byteLength(json, 'utf8'));
    const full = Buffer.concat([len, Buffer.from(json, 'utf8'), Buffer.from([1, 2, 3, 4])]);
    const ok = parseBinHeader(full);
    expect(ok.complete).toBe(true);
    expect(ok.jsonLength).toBe(Buffer.byteLength(json, 'utf8'));
    expect(ok.header).toMatchObject({ n: 60, fps: 60 });

    const truncated = parseBinHeader(full.subarray(0, 10));
    expect(truncated.complete).toBe(false);
    expect(truncated.jsonLength).toBe(Buffer.byteLength(json, 'utf8'));
    expect(truncated.header).toBeNull();

    const badLen = Buffer.alloc(4);
    badLen.writeUInt32LE(5);
    expect(() => parseBinHeader(Buffer.concat([badLen, Buffer.from('{oops')]))).toThrow(/JSON-блок/);
    expect(() => parseBinHeader(Buffer.from([0, 0, 0, 0]))).toThrow(/длина JSON-блока/);
  });

  it('normalizePackHeader: n/fps/phasen/ding→equipment/frei/fest/kontakt', () => {
    const pack = normalizePackHeader(
      {
        n: 120,
        fps: 60,
        phasen: [
          ['ab', 0, 1.2000000000000002],
          ['auf', 1.2, 2],
        ],
        ding: [{ art: 'bank' }, { art: 'bank' }, { art: 'langhantel' }, { foo: 1 }],
        frei: new Array(34).fill(0).map((_, i) => i),
        fest: new Array(32).fill(0).map((_, i) => i + 34),
        kontakt: 1.225,
      },
      'fitness_x',
      'app/a/pakete/fitness_x.bin',
    );
    expect(pack).toEqual({
      id: 'fitness_x',
      file: 'app/a/pakete/fitness_x.bin',
      frames: 120,
      fps: 60,
      durationSec: 2,
      phases: [
        { label: 'ab', startSec: 0, endSec: 1.2 },
        { label: 'auf', startSec: 1.2, endSec: 2 },
      ],
      equipment: ['bank', 'langhantel'],
      framesFree: 34,
      framesFixed: 32,
      contactSec: 1.225,
    });
    expect(() => normalizePackHeader({ n: 0, fps: 60, phasen: [['a', 0, 1]] }, 'p', 'f')).toThrow(/frames/);
    expect(() => normalizePackHeader({ n: 60, fps: 0, phasen: [['a', 0, 1]] }, 'p', 'f')).toThrow(/fps/);
    expect(() => normalizePackHeader({ n: 60, fps: 60, phasen: [['a', 2, 1]] }, 'p', 'f')).toThrow(/endSec/);
    expect(() => normalizePackHeader({ n: 60, fps: 60, phasen: [] }, 'p', 'f')).toThrow(/phasen/);
  });

  it('parseFitnessIndex: только fitness_* паки, валидация offset/length', () => {
    const idx = parseFitnessIndex(
      {
        hipthrust: ['fitness_gesaess', 100, 200],
        kopfball: ['fussball_schuesse', 0, 500],
        other: ['fussball_schuesse', -1, 10],
        short: ['fitness_beine', 0],
      },
      ['fitness_gesaess', 'fitness_beine'],
    );
    expect(Array.from(idx.entries())).toEqual([['hipthrust', { pack: 'fitness_gesaess', offset: 100, bytes: 200 }]]);
    expect(() => parseFitnessIndex({ bad: ['fitness_beine', -1, 10] }, ['fitness_beine'])).toThrow(/offset/);
    expect(() => parseFitnessIndex({ bad: ['fitness_beine', 0, 0] }, ['fitness_beine'])).toThrow(/длина/);
    expect(() => parseFitnessIndex([], ['fitness_beine'])).toThrow(/объект/);
  });

  it('selectPosterCandidates: приоритет Verified → Partly → Calculated, затем порядок групп/галереи', () => {
    const candidates = selectPosterCandidates([
      {
        id: 'legs',
        motions: [
          { slug: 'c1', name: 'C1', tier: 'calculated' },
          { slug: 'p1', name: 'P1', tier: 'partly' },
          { slug: 'v1', name: 'V1', tier: 'verified' },
        ],
      },
      {
        id: 'glutes',
        motions: [
          { slug: 'v2', name: 'V2', tier: 'verified' },
          { slug: 'p2', name: 'P2', tier: 'partly' },
        ],
      },
    ]);
    expect(candidates.map((c) => c.slug)).toEqual(['v1', 'v2', 'p1', 'p2', 'c1']);
    expect(candidates[0]).toMatchObject({ slug: 'v1', tier: 'verified', group: 'legs' });
  });
});

describe('import-booca-fitness.mjs: офлайн-команды CLI', () => {
  it('--dry-run: exit 0, план с 8 группами/паками, ВСЕ постеры по умолчанию (мягкий предел 60 МБ) и проверкой precache', () => {
    const res = runScript(['--dry-run']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('dry-run (без сети)');
    expect(res.stdout).toContain('gallery/fitness.md');
    expect(res.stdout).toContain('app/a/pakete/fitness_gesaess.bin');
    expect(res.stdout).toContain('ВСЕ постеры галереи');
    expect(res.stdout).toContain('мягкий предел 60 МБ');
    expect(res.stdout).toContain('без пережатия');
    expect(res.stdout).toContain('исключён из PWA precache');
    expect(res.stderr).toBe('');
    const zero = runScript(['--dry-run', '--posters-max-mb', '0']);
    expect(zero.status).toBe(0);
    expect(zero.stdout).toContain('постеры не скачиваются');
    const custom = runScript(['--dry-run', '--posters-max-mb', '2.5']);
    expect(custom.status).toBe(0);
    expect(custom.stdout).toContain('мягкий предел 2.5 МБ');
  });

  it('--list: exit 0, сводка по импортированным данным (375 движений, 8 паков, 375 постеров)', () => {
    const res = runScript(['--list']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('Движений: 375');
    expect(res.stdout).toContain('verified 49, partly 285, calculated 41');
    expect(res.stdout).toContain('с постером: 375');
    expect(res.stdout).toContain('fitness_beine');
    expect(res.stdout).toContain('Постеры: 375 шт. из 375 (все постеры галереи)');
    expect(res.stdout).toContain('мягкий предел 60 МБ');
    expect(res.stdout).toContain('исключён из PWA precache');
  });

  it('--help: exit 0; неизвестный флаг → exit 1', () => {
    const help = runScript(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('--posters-max-mb');
    expect(help.stdout).toContain('--generated-at');
    const bad = runScript(['--nope']);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('FAILED');
  });
});
