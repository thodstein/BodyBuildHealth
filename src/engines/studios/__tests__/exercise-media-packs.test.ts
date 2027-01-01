/**
 * exercise-media-packs.test.ts — D-22: опциональные внешние медиа-паки упражнений.
 *
 * Проверяем: целостность каталога (≥5 паков, уникальные id, https URL, лицензии/атрибуция,
 * policy/status), бюджет APK (§8.7: ≤4 МБ, desktop-only всегда denied, кастомный limitMb),
 * shouldLoadPackMedia (дефолт false, opt-in + платформа), packFolderPath, строгий разбор
 * index.json (валидные, дубли, '..'/абсолютные пути, расширения, лимит 20 000),
 * buildPackAttributionText, getExerciseMediaPack(unknown) → null и CLI-скрипт
 * scripts/sync-exercise-media-pack.mjs (--help/--list/--dry-run/отказы --fetch без сети).
 */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXERCISE_MEDIA_PACKS,
  PACK_BUDGET_LIMITS,
  PACK_INDEX_MAX_ITEMS,
  buildPackAttributionText,
  getExerciseMediaPack,
  listExerciseMediaPacks,
  packBudgetReport,
  packFolderPath,
  parseExerciseMediaPackIndex,
  shouldLoadPackMedia,
  type ExerciseMediaPack,
} from '../exercise-media-packs.engine';

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'sync-exercise-media-pack.mjs');
const MEDIA_ROOT = path.join(ROOT, 'public', 'exercise-media');

const BASE_PACK: ExerciseMediaPack = {
  id: 'test-pack',
  name: 'Test Pack',
  donorRepo: 'owner/repo',
  donorRepoUrl: 'https://github.com/owner/repo',
  license: 'MIT',
  licenseNote: 'тестовая заметка о лицензии',
  format: 'webp',
  approxSizeMb: 2,
  approxSizeNote: 'оценка: тест',
  itemsCount: 10,
  itemsCountNote: 'по данным репозитория: тест',
  attributionText: 'owner/repo — MIT, https://github.com/owner/repo',
  policy: 'selective',
  status: 'metadata-only',
};

function makePack(overrides: Partial<ExerciseMediaPack> = {}): ExerciseMediaPack {
  return { ...BASE_PACK, ...overrides };
}

function runScript(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 20000,
  });
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

describe('exercise-media-packs: каталог доноров (D-22, metadata-only)', () => {
  it('≥5 паков, уникальные id, https URL, непустые license/attribution, валидные policy/status', () => {
    expect(EXERCISE_MEDIA_PACKS.length).toBeGreaterThanOrEqual(5);
    const ids = EXERCISE_MEDIA_PACKS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['exercisedb', 'hasaneyldrm', 'repdb', 'workout-motions', 'workout-guide']);
    for (const pack of EXERCISE_MEDIA_PACKS) {
      expect(pack.id, pack.id).toMatch(/^[a-z0-9][a-z0-9-]*$/);
      expect(pack.name.trim().length, pack.id).toBeGreaterThan(0);
      expect(pack.donorRepo, pack.id).toMatch(/^[^/\s]+\/[^/\s]+$/);
      expect(pack.donorRepoUrl, pack.id).toMatch(/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+$/);
      expect(pack.donorRepoUrl.endsWith(pack.donorRepo), pack.id).toBe(true);
      expect(pack.license.trim().length, pack.id).toBeGreaterThan(0);
      expect(pack.licenseNote.trim().length, pack.id).toBeGreaterThan(0);
      expect(pack.format.trim().length, pack.id).toBeGreaterThan(0);
      expect(pack.attributionText.trim().length, pack.id).toBeGreaterThan(0);
      expect(['selective', 'desktop-only'], pack.id).toContain(pack.policy);
      expect(pack.status, pack.id).toBe('metadata-only');
      expect(Number.isFinite(pack.approxSizeMb), pack.id).toBe(true);
      expect(pack.approxSizeMb, pack.id).toBeGreaterThan(0);
      expect(pack.approxSizeNote.trim().length, pack.id).toBeGreaterThan(0);
      expect(`${pack.approxSizeNote} ${pack.itemsCountNote}`, pack.id).toMatch(/оценк|по данным/i);
      expect(Number.isInteger(pack.itemsCount), pack.id).toBe(true);
      expect(pack.itemsCount, pack.id).toBeGreaterThan(0);
      expect(pack.itemsCountNote, pack.id).toContain('по данным');
    }
  });

  it('listExerciseMediaPacks возвращает копии, getExerciseMediaPack находит пак и null для unknown', () => {
    const list = listExerciseMediaPacks();
    expect(list).toHaveLength(EXERCISE_MEDIA_PACKS.length);
    expect(list).toEqual(EXERCISE_MEDIA_PACKS);
    list[0].name = 'изменено';
    expect(EXERCISE_MEDIA_PACKS[0].name).not.toBe('изменено');

    const repdb = getExerciseMediaPack('repdb');
    expect(repdb).not.toBeNull();
    expect(repdb?.id).toBe('repdb');
    expect(repdb?.donorRepo).toBe('RepDB/exercise-dataset');
    expect(repdb?.policy).toBe('selective');
    expect(getExerciseMediaPack('unknown-pack')).toBeNull();
    expect(getExerciseMediaPack('')).toBeNull();
    expect(getExerciseMediaPack('REPDB')).toBeNull();
  });
});

describe('exercise-media-packs: бюджет APK/PWA (§8.7)', () => {
  it('PACK_BUDGET_LIMITS.apkMaxMb = 4', () => {
    expect(PACK_BUDGET_LIMITS.apkMaxMb).toBe(4);
  });

  it('маленький selective-пак разрешён, ровно 4 МБ — разрешён, >4 МБ — denied «не влезает в APK-бюджет»', () => {
    const small = packBudgetReport(makePack({ approxSizeMb: 2 }));
    expect(small).toMatchObject({ allowed: true, estimatedMb: 2 });
    expect(small.reason).toContain('влезает в APK-бюджет');

    const exact = packBudgetReport(makePack({ approxSizeMb: 4 }));
    expect(exact.allowed).toBe(true);

    const big = packBudgetReport(makePack({ approxSizeMb: 4.1 }));
    expect(big.allowed).toBe(false);
    expect(big.estimatedMb).toBe(4.1);
    expect(big.reason).toContain('не влезает в APK-бюджет');
  });

  it('desktop-only запрещён всегда, даже если оценка меньше лимита', () => {
    const desktopOnly = packBudgetReport(makePack({ policy: 'desktop-only', approxSizeMb: 1 }));
    expect(desktopOnly.allowed).toBe(false);
    expect(desktopOnly.estimatedMb).toBe(1);
    expect(desktopOnly.reason).toContain('desktop-only');
    expect(desktopOnly.reason).toContain('Windows');
  });

  it('реальные паки каталога по умолчанию не проходят бюджет APK', () => {
    const exercisedb = getExerciseMediaPack('exercisedb');
    const repdb = getExerciseMediaPack('repdb');
    const motions = getExerciseMediaPack('workout-motions');
    expect(exercisedb && packBudgetReport(exercisedb).reason).toContain('desktop-only');
    expect(repdb && packBudgetReport(repdb).allowed).toBe(false);
    expect(repdb && packBudgetReport(repdb).reason).toContain('не влезает в APK-бюджет');
    expect(motions && packBudgetReport(motions).reason).toContain('desktop-only');
    for (const pack of EXERCISE_MEDIA_PACKS) {
      expect(packBudgetReport(pack).allowed, pack.id).toBe(false);
    }
  });

  it('кастомный limitMb учитывается, невалидный — откатывается к 4 МБ', () => {
    const repdb = makePack({ id: 'repdb', approxSizeMb: 55 });
    expect(packBudgetReport(repdb, { limitMb: 100 }).allowed).toBe(true);
    expect(packBudgetReport(repdb, { limitMb: 55 }).allowed).toBe(true);
    const denied = packBudgetReport(repdb, { limitMb: 54 });
    expect(denied.allowed).toBe(false);
    expect(denied.reason).toContain('лимит 54 МБ');

    const small = makePack({ approxSizeMb: 2 });
    expect(packBudgetReport(small, { limitMb: 1 }).allowed).toBe(false);
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const report = packBudgetReport(small, { limitMb: bad });
      expect(report.allowed).toBe(true);
      expect(report.reason).toContain('лимит 4 МБ');
    }
    expect(packBudgetReport(repdb, { limitMb: 0 }).allowed).toBe(false);
  });
});

describe('exercise-media-packs: shouldLoadPackMedia и packFolderPath', () => {
  it('по умолчанию false и без userOptIn — false даже на desktop', () => {
    const small = makePack({ approxSizeMb: 2 });
    const desktopOnly = makePack({ policy: 'desktop-only', approxSizeMb: 2 });
    expect(shouldLoadPackMedia(small)).toBe(false);
    expect(shouldLoadPackMedia(small, {})).toBe(false);
    expect(shouldLoadPackMedia(small, { userOptIn: false, platform: 'web' })).toBe(false);
    expect(shouldLoadPackMedia(small, { userOptIn: false, platform: 'apk' })).toBe(false);
    expect(shouldLoadPackMedia(small, { userOptIn: false, platform: 'desktop' })).toBe(false);
    expect(shouldLoadPackMedia(small, { platform: 'desktop' })).toBe(false);
    expect(shouldLoadPackMedia(desktopOnly, { platform: 'desktop' })).toBe(false);
  });

  it('opt-in + маленький selective: web/apk/desktop — true (платформа по умолчанию web)', () => {
    const small = makePack({ approxSizeMb: 2 });
    expect(shouldLoadPackMedia(small, { userOptIn: true })).toBe(true);
    expect(shouldLoadPackMedia(small, { userOptIn: true, platform: 'web' })).toBe(true);
    expect(shouldLoadPackMedia(small, { userOptIn: true, platform: 'apk' })).toBe(true);
    expect(shouldLoadPackMedia(small, { userOptIn: true, platform: 'desktop' })).toBe(true);
  });

  it('opt-in + selective больше бюджета: false на всех платформах (нужен desktop-only или лимит)', () => {
    const repdb = getExerciseMediaPack('repdb');
    expect(repdb).not.toBeNull();
    const pack = repdb || makePack({ approxSizeMb: 55 });
    expect(pack.approxSizeMb).toBeGreaterThan(PACK_BUDGET_LIMITS.apkMaxMb);
    expect(shouldLoadPackMedia(pack, { userOptIn: true, platform: 'web' })).toBe(false);
    expect(shouldLoadPackMedia(pack, { userOptIn: true, platform: 'apk' })).toBe(false);
    expect(shouldLoadPackMedia(pack, { userOptIn: true, platform: 'desktop' })).toBe(false);
  });

  it('opt-in + desktop-only: только desktop (web/apk — false)', () => {
    const desktopOnly = makePack({ policy: 'desktop-only', approxSizeMb: 1 });
    expect(shouldLoadPackMedia(desktopOnly, { userOptIn: true, platform: 'desktop' })).toBe(true);
    expect(shouldLoadPackMedia(desktopOnly, { userOptIn: true, platform: 'web' })).toBe(false);
    expect(shouldLoadPackMedia(desktopOnly, { userOptIn: true, platform: 'apk' })).toBe(false);
    expect(shouldLoadPackMedia(desktopOnly, { userOptIn: true })).toBe(false);

    const exercisedb = getExerciseMediaPack('exercisedb');
    expect(exercisedb).not.toBeNull();
    if (exercisedb) {
      expect(shouldLoadPackMedia(exercisedb, { userOptIn: true, platform: 'desktop' })).toBe(true);
      expect(shouldLoadPackMedia(exercisedb, { userOptIn: true, platform: 'apk' })).toBe(false);
    }
  });

  it('packFolderPath: public/exercise-media/<id> для всех паков; небезопасный id — ошибка', () => {
    expect(packFolderPath('repdb')).toBe('public/exercise-media/repdb');
    for (const pack of EXERCISE_MEDIA_PACKS) {
      expect(packFolderPath(pack.id)).toBe(`public/exercise-media/${pack.id}`);
    }
    for (const bad of ['../x', 'a/b', 'A-Z', '', 'exercisedb ', '.hidden', 'repdb\\x']) {
      expect(() => packFolderPath(bad), bad).toThrow(/небезопасный id/);
    }
  });
});

describe('exercise-media-packs: parseExerciseMediaPackIndex', () => {
  const validItems = [
    { id: 'a1', name: 'Присед', file: 'gif/squat.gif', kind: 'gif', attribution: '  © author  ' },
    { id: 'a2', name: 'Жим', file: 'img/bench.png', kind: 'png' },
    { id: 'a3', name: 'Тяга', file: 'img/deadlift.jpg', kind: 'jpg' },
    { id: 'a4', name: 'Планка', file: 'img/plank.webp', kind: 'webp' },
    { id: 'a5', name: 'Модель', file: 'glb/pull.glb', kind: 'glb' },
    { id: 'a6', name: 'Мета', file: 'data/ex.json', kind: 'json' },
  ];

  it('валидный массив (все 6 расширений) и объект { items } / JSON-строка', () => {
    const fromArray = parseExerciseMediaPackIndex(validItems);
    expect(fromArray.errors).toEqual([]);
    expect(fromArray.items).toHaveLength(6);
    expect(fromArray.items.map((i) => i.kind)).toEqual(['gif', 'png', 'jpg', 'webp', 'glb', 'json']);
    expect(fromArray.items[0]).toEqual({
      id: 'a1',
      name: 'Присед',
      file: 'gif/squat.gif',
      kind: 'gif',
      attribution: '© author',
    });
    expect('attribution' in fromArray.items[1]).toBe(false);

    const fromObject = parseExerciseMediaPackIndex({ items: validItems });
    expect(fromObject.errors).toEqual([]);
    expect(fromObject.items).toHaveLength(6);

    const fromJson = parseExerciseMediaPackIndex(JSON.stringify({ items: validItems, version: 1 }));
    expect(fromJson.errors).toEqual([]);
    expect(fromJson.items).toHaveLength(6);

    const upper = parseExerciseMediaPackIndex([{ id: 'u1', name: 'Верх', file: 'IMG/BENCH.WEBP', kind: 'webp' }]);
    expect(upper.errors).toEqual([]);
    expect(upper.items[0]).toEqual({ id: 'u1', name: 'Верх', file: 'IMG/BENCH.WEBP', kind: 'webp' });
  });

  it('мусор: невалидный JSON, не-массив/без items, не-объектные записи', () => {
    const badJson = parseExerciseMediaPackIndex('{not json');
    expect(badJson.items).toEqual([]);
    expect(badJson.errors).toHaveLength(1);
    expect(badJson.errors[0]).toContain('JSON');

    for (const root of [null, 42, 'строка', true, {}, { items: 'nope' }]) {
      const res = parseExerciseMediaPackIndex(root);
      expect(res.items, JSON.stringify(root)).toEqual([]);
      expect(res.errors.length, JSON.stringify(root)).toBeGreaterThan(0);
      if (typeof root !== 'string') expect(res.errors[0]).toContain('ожидается массив');
    }

    const nonObjects = parseExerciseMediaPackIndex([null, 'x', 5, []]);
    expect(nonObjects.items).toEqual([]);
    expect(nonObjects.errors).toHaveLength(4);
    for (const err of nonObjects.errors) expect(err).toContain('объектом');
  });

  it('дубли id: первый остаётся, дубликат в errors', () => {
    const res = parseExerciseMediaPackIndex([
      { id: 'dup', name: 'Первый', file: 'a.png', kind: 'png' },
      { id: 'dup', name: 'Второй', file: 'b.png', kind: 'png' },
      { id: 'ok', name: 'Третий', file: 'c.png', kind: 'png' },
    ]);
    expect(res.items.map((i) => i.id)).toEqual(['dup', 'ok']);
    expect(res.items[0].name).toBe('Первый');
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain('дубликат id');
    expect(res.errors[0]).toContain('dup');
  });

  it('небезопасные пути (.., абсолютные, обратные слэши, диск, //, query/hash) отклоняются', () => {
    const unsafe = [
      '../secret.png',
      'a/../b.png',
      '..\\evil.png',
      '/etc/x.png',
      'a\\b.png',
      'C:/x.png',
      'a//b.png',
      './x.png',
      'a/./b.png',
      'img/x.png?x=1',
      'img/x.png#frag',
      '',
    ];
    for (const file of unsafe) {
      const res = parseExerciseMediaPackIndex([{ id: 'u1', name: 'Плохой путь', file, kind: 'png' }]);
      expect(res.items, file).toEqual([]);
      expect(res.errors.length, file).toBe(1);
      expect(res.errors[0], file).toContain('небезопасный');
    }
  });

  it('расширения: только gif/png/jpg/webp/glb/json; несовпадение kind и расширения — ошибка', () => {
    const unknownExt = parseExerciseMediaPackIndex([{ id: 'v1', name: 'Видео', file: 'video/clip.mp4', kind: 'gif' }]);
    expect(unknownExt.items).toEqual([]);
    expect(unknownExt.errors[0]).toContain('неизвестное расширение');

    const jpeg = parseExerciseMediaPackIndex([{ id: 'v2', name: 'JPEG', file: 'img/a.jpeg', kind: 'jpg' }]);
    expect(jpeg.items).toEqual([]);
    expect(jpeg.errors[0]).toContain('неизвестное расширение');

    const noExt = parseExerciseMediaPackIndex([{ id: 'v3', name: 'Без расширения', file: 'img/noext', kind: 'png' }]);
    expect(noExt.items).toEqual([]);
    expect(noExt.errors[0]).toContain('неизвестное расширение');

    const mismatch = parseExerciseMediaPackIndex([{ id: 'v4', name: 'Мимо', file: 'img/a.png', kind: 'gif' }]);
    expect(mismatch.items).toEqual([]);
    expect(mismatch.errors[0]).toContain('не совпадает');

    const badKind = parseExerciseMediaPackIndex([{ id: 'v5', name: 'SVG', file: 'img/a.png', kind: 'svg' }]);
    expect(badKind.items).toEqual([]);
    expect(badKind.errors[0]).toContain('неизвестный kind');
  });

  it('обязательные поля id/name/attribution и недопустимый id', () => {
    const missing = parseExerciseMediaPackIndex([
      { name: 'Без id', file: 'a.png', kind: 'png' },
      { id: 'b', file: 'b.png', kind: 'png' },
      { id: 'c', name: '   ', file: 'c.png', kind: 'png' },
      { id: 'd', name: 'Без file', kind: 'png' },
      { id: 'e', name: 'Атрибуция', file: 'e.png', kind: 'png', attribution: 42 },
      { id: 'a/b', name: 'Плохой id', file: 'f.png', kind: 'png' },
      { id: 'x'.repeat(129), name: 'Длинный id', file: 'g.png', kind: 'png' },
    ]);
    expect(missing.items).toEqual([]);
    expect(missing.errors).toHaveLength(7);
    expect(missing.errors[0]).toContain('id');
    expect(missing.errors[1]).toContain('name');
    expect(missing.errors[2]).toContain('name');
    expect(missing.errors[3]).toContain('file');
    expect(missing.errors[4]).toContain('attribution');
    expect(missing.errors[5]).toContain('недопустимый id');
    expect(missing.errors[6]).toContain('недопустимый id');
  });

  it('смешанный индекс: валидные записи остаются, ошибочные — в errors', () => {
    const res = parseExerciseMediaPackIndex([
      { id: 'good', name: 'Хорошая', file: 'img/good.webp', kind: 'webp' },
      { id: 'bad1', name: 'Плохой путь', file: '../x.png', kind: 'png' },
      { id: 'bad2', name: 'Плохой kind', file: 'img/x.png', kind: 'gif' },
    ]);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].id).toBe('good');
    expect(res.errors).toHaveLength(2);
  });

  it('лимит записей: ровно 20 000 — ок, 20 001 — ошибка и пустой items', () => {
    expect(PACK_INDEX_MAX_ITEMS).toBe(20000);
    const build = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: `i${i}`,
        name: `Упражнение ${i}`,
        file: `f/${i}.webp`,
        kind: 'webp',
      }));
    const atLimit = parseExerciseMediaPackIndex(build(PACK_INDEX_MAX_ITEMS));
    expect(atLimit.errors).toEqual([]);
    expect(atLimit.items).toHaveLength(PACK_INDEX_MAX_ITEMS);

    const overLimit = parseExerciseMediaPackIndex(build(PACK_INDEX_MAX_ITEMS + 1));
    expect(overLimit.items).toEqual([]);
    expect(overLimit.errors).toHaveLength(1);
    expect(overLimit.errors[0]).toContain('лимит');
    expect(overLimit.errors[0]).toContain(String(PACK_INDEX_MAX_ITEMS));
  });
});

describe('exercise-media-packs: buildPackAttributionText', () => {
  it('строка атрибуции содержит донора, лицензию, ссылку и attributionText для каждого пака', () => {
    for (const pack of EXERCISE_MEDIA_PACKS) {
      const text = buildPackAttributionText(pack);
      expect(text, pack.id).toContain(pack.name);
      expect(text, pack.id).toContain(pack.donorRepo);
      expect(text, pack.id).toContain(pack.license);
      expect(text, pack.id).toContain(pack.donorRepoUrl);
      expect(text, pack.id).toContain(pack.attributionText);
    }
    const repdb = getExerciseMediaPack('repdb');
    expect(repdb).not.toBeNull();
    if (repdb) {
      const text = buildPackAttributionText(repdb);
      expect(text).toContain('RepDB/exercise-dataset');
      expect(text).toContain('https://github.com/RepDB/exercise-dataset');
      expect(text).toContain('NOASSERTION');
    }
  });
});

describe('exercise-media-packs: CLI scripts/sync-exercise-media-pack.mjs', () => {
  it('--help печатает справку и выходит с кодом 0', () => {
    const res = runScript(['--help']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('--list');
    expect(res.stdout).toContain('--dry-run');
    expect(res.stdout).toContain('--fetch');
    expect(res.stdout).toContain('public/exercise-media/<packId>');
  });

  it('--list офлайн печатает таблицу всех паков с бюджетом, совпадающим с движком', () => {
    const res = runScript(['--list']);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain('metadata-only');
    expect(res.stdout).toContain('precache');
    const lines = res.stdout.split(/\r?\n/);
    for (const pack of EXERCISE_MEDIA_PACKS) {
      const row = lines.find((line) => line.startsWith(`${pack.id} `) && line.includes('|'));
      expect(row, `${pack.id}: строка в --list`).toBeTruthy();
      const cells = (row || '').split('|').map((c) => c.trim());
      expect(cells).toHaveLength(6);
      expect(cells[0]).toBe(pack.id);
      expect(cells[1]).toBe(pack.name);
      expect(cells[2]).toBe(pack.license);
      expect(cells[3]).toBe(`≈${pack.approxSizeMb} МБ`);
      expect(cells[4]).toBe(pack.policy);
      expect(cells[5]).toBe(packBudgetReport(pack).allowed ? 'allowed' : 'denied');
    }
  });

  it('--dry-run <id> для всех паков: exit 0, папка, URL манифеста GitHub, оценка, бюджет (без сети)', () => {
    for (const pack of EXERCISE_MEDIA_PACKS) {
      const res = runScript(['--dry-run', pack.id]);
      expect(res.status, `${pack.id}: ${res.stderr}`).toBe(0);
      expect(res.stdout).toContain(`public/exercise-media/${pack.id}`);
      expect(res.stdout).toContain(`https://api.github.com/repos/${pack.donorRepo}`);
      expect(res.stdout).toContain(`https://api.github.com/repos/${pack.donorRepo}/git/trees/{branch}?recursive=1`);
      expect(res.stdout).toContain(`https://raw.githubusercontent.com/${pack.donorRepo}/{branch}/`);
      expect(res.stdout).toContain(`≈${pack.approxSizeMb} МБ`);
      expect(res.stdout).toContain(pack.license);
      expect(res.stdout).toContain(pack.policy);
      expect(res.stdout).toContain(packBudgetReport(pack).allowed ? 'бюджет: allowed' : 'бюджет: denied');
      expect(res.stdout).toContain('dry-run');
    }
  });

  it('--fetch для desktop-only и не влезающего в бюджет — отказ до сети (exit 1), папки не создаются', () => {
    const desktopOnly = runScript(['--fetch', 'exercisedb']);
    expect(desktopOnly.status).toBe(1);
    expect(desktopOnly.stderr).toContain('desktop-only');
    expect(fs.existsSync(path.join(MEDIA_ROOT, 'exercisedb'))).toBe(false);

    const overBudget = runScript(['--fetch', 'repdb']);
    expect(overBudget.status).toBe(1);
    expect(overBudget.stderr).toContain('не влезает в APK-бюджет');
    expect(fs.existsSync(path.join(MEDIA_ROOT, 'repdb'))).toBe(false);
  });

  it('неизвестный пак и некорректные аргументы — exit 1 с понятным сообщением', () => {
    const unknown = runScript(['--dry-run', 'nope']);
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain('неизвестный пак');
    expect(unknown.stderr).toContain('exercisedb');

    const missingId = runScript(['--fetch']);
    expect(missingId.status).toBe(1);
    expect(missingId.stderr).toContain('FAILED');
    expect(missingId.stderr).toContain('id пака');

    const badLimit = runScript(['--dry-run', 'repdb', '--limit', '0']);
    expect(badLimit.status).toBe(1);
    expect(badLimit.stderr).toContain('--limit');

    const badFlag = runScript(['--list', '--bogus']);
    expect(badFlag.status).toBe(1);
    expect(badFlag.stderr).toContain('неизвестный флаг');
  });
});
