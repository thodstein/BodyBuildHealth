import React from 'react';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import rawMap from '../../../../data/biomechanics/talktofit-map.json';
import rawExercises from '../../../../data/biomechanics/exercises.json';
import { BiomechanicsTalkToFit3D, talkToFitEntryForSlug, talkToFitMatchNote } from '../BiomechanicsTalkToFit3D';
import { getLocale, setLocale } from '../BiomechanicsI18n';

// В jsdom нет WebGL: конструктор плеера TalkToFit обязан упасть в честный fallback без canvas/исключений.
vi.mock('three', async () => {
  const actual = await vi.importActual<any>('three');
  return {
    ...actual,
    WebGLRenderer: class {
      constructor() {
        throw new Error('WebGL unavailable in jsdom');
      }
    },
  };
});

const ROOT = process.cwd();
const PUB = path.join(ROOT, 'public', 'biomechanics', 'talktofit');
const SRC_ASSETS = path.join(ROOT, 'assets-src', 'biomechanics', 'talktofit');
const PLAYER_DIR = path.join(ROOT, 'src', 'engines', 'biomechanics', 'talktofit-player');

// public/biomechanics/talktofit/ в .gitignore (собирается scripts/build-biomechanics-talktofit.mjs):
// на чистом клоне тест сам собирает ассеты из assets-src, иначе npm test падал бы без них.
beforeAll(() => {
  if (!fs.existsSync(path.join(PUB, 'manifest.json'))) {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-biomechanics-talktofit.mjs')], {
      cwd: ROOT,
      stdio: 'pipe',
    });
  }
}, 60000);

beforeEach(() => {
  cleanup();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

interface TfMap {
  schemaVersion: number;
  source: string;
  license: string;
  attributionRu: string;
  sex: 'male' | 'female';
  dataDir: string;
  exercises: Record<
    string,
    {
      clip: string;
      match: 'exact' | 'close';
      name: string;
      frames: number;
      fps: number;
      rig: string;
      muscles: Array<{ name: string; share: number }>;
      mistakes: Array<{ id: string; label: string; region: string }>;
    }
  >;
}

const MAP = rawMap as unknown as TfMap;

function readTtfHeader(file: string): Record<string, any> {
  const buf = fs.readFileSync(file);
  expect(buf.toString('latin1', 0, 4)).toBe('TTF1');
  const start = buf.readUInt32LE(4);
  expect(start).toBeGreaterThanOrEqual(16);
  expect(start % 16).toBe(0);
  return JSON.parse(buf.toString('utf8', 8, start));
}

describe('TalkToFit 3D в биомеханике — данные, ассеты и карта', () => {
  it('карта покрывает 53 упражнения каталога (24 exact / 29 close, 29 уникальных клипов) и согласована с exercises.json', () => {
    const catalogSlugs = new Set((rawExercises as { exercises: Array<{ slug: string }> }).exercises.map((e) => e.slug));
    const entries = Object.entries(MAP.exercises);
    expect(entries.length).toBe(53);
    expect(MAP.sex).toBe('male');
    expect(MAP.schemaVersion).toBe(1);
    expect(MAP.dataDir).toBe('biomechanics/talktofit');
    expect(MAP.source).toContain('github.com/cihataykas/talktofit-3d-exercises');
    expect(MAP.license).toMatch(/MIT/);
    expect(MAP.attributionRu).toMatch(/TalkToFit/);
    expect(MAP.attributionRu).toMatch(/gym3d/);

    let exact = 0;
    const clips = new Set<string>();
    for (const [slug, e] of entries) {
      expect(catalogSlugs.has(slug), `${slug}: нет в exercises.json`).toBe(true);
      expect(['exact', 'close']).toContain(e.match);
      if (e.match === 'exact') exact += 1;
      expect(e.clip).toMatch(/^[a-z0-9-]+$/);
      expect(e.name.length).toBeGreaterThan(0);
      expect(e.frames).toBeGreaterThan(0);
      expect(e.fps).toBe(30);
      expect(e.rig).toMatch(/^body-/);
      expect(Array.isArray(e.muscles)).toBe(true);
      expect(Array.isArray(e.mistakes)).toBe(true);
      for (const m of e.muscles) {
        expect(typeof m.name).toBe('string');
        expect(m.share).toBeGreaterThan(0);
        expect(m.share).toBeLessThanOrEqual(1);
      }
      clips.add(e.clip);
    }
    expect(exact).toBe(24);
    expect(entries.length - exact).toBe(29);
    expect(clips.size).toBe(29);
    // точечные проверки соответствий
    expect(MAP.exercises.barbell_bench_press_flat.clip).toBe('barbell-bench-press');
    expect(MAP.exercises.barbell_bench_press_flat.match).toBe('exact');
    expect(MAP.exercises.push_press.clip).toBe('dumbbell-push-press');
    expect(MAP.exercises.push_press.match).toBe('close');
    expect(MAP.exercises.t_bar_row.clip).toBe('barbell-bent-over-row');
    expect(MAP.exercises.t_bar_row.match).toBe('close');
    expect(MAP.exercises.barbell_back_squat_high_bar.clip).toBe('barbell-squat');
  });

  it('ассеты public/biomechanics/talktofit на месте: клипы TTF1, риги, скин, оборудование, лицензии и хеши', () => {
    expect(fs.existsSync(PUB)).toBe(true);
    expect(fs.existsSync(SRC_ASSETS)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.json'), 'utf8'));
    expect(manifest.exercisesCount).toBe(53);
    expect(manifest.clipsCount).toBe(29);
    expect(manifest.bytes).toBeGreaterThan(10 * 1024 * 1024);
    expect(manifest.bytes).toBeLessThan(18 * 1024 * 1024);

    const clips = [...new Set(Object.values(MAP.exercises).map((e) => e.clip))];
    const rigs = new Set<string>();
    const equipment = new Set<string>();
    for (const clip of clips) {
      const file = path.join(PUB, 'clips', `${clip}-male.bin`);
      expect(fs.existsSync(file), `нет клипа ${clip}`).toBe(true);
      const h = readTtfHeader(file);
      expect(h.fps).toBe(30);
      expect(typeof h.rig).toBe('string');
      expect(h.camera).toBeTruthy();
      rigs.add(h.rig);
      if (h.prop) equipment.add(h.prop);
      if (h.stationary) equipment.add(h.stationary);
      for (const p of h.pieces || []) equipment.add(p[0]);
      for (const r of h.rigid || []) equipment.add(r);
    }
    expect(rigs.size).toBeGreaterThan(0);
    for (const rig of rigs) {
      const json = JSON.parse(fs.readFileSync(path.join(PUB, 'rigs', `${rig}.json`), 'utf8'));
      expect(Array.isArray(json.joints)).toBe(true);
      expect(json.joints.length).toBeGreaterThan(10);
      expect(fs.statSync(path.join(PUB, 'rigs', `${rig}.bin`)).size).toBeGreaterThan(100000);
    }
    expect(fs.statSync(path.join(PUB, 'skins', 'male.jpg')).size).toBeGreaterThan(100000);
    for (const item of equipment) {
      const json = JSON.parse(fs.readFileSync(path.join(PUB, 'equipment', `${item}.json`), 'utf8'));
      expect(json.layout && typeof json.layout === 'object').toBe(true);
      expect(fs.statSync(path.join(PUB, 'equipment', `${item}.bin`)).size).toBeGreaterThan(0);
    }

    // Лицензии и происхождение: MIT TalkToFit + gym3d-ассеты (их текст обязан лежать рядом с файлами).
    const license = fs.readFileSync(path.join(PUB, 'LICENSE'), 'utf8');
    expect(license).toContain('MIT License');
    expect(license).toContain('Mustafa Cihat');
    const gymLicense = fs.readFileSync(path.join(PUB, 'equipment', 'gym3d-LICENSE.txt'), 'utf8');
    expect(gymLicense.toLowerCase()).toContain('mit');
    expect(fs.readFileSync(path.join(PUB, 'PROVENANCE.md'), 'utf8')).toMatch(/Winter|gym3d/);
    expect(fs.readFileSync(path.join(PUB, 'FORMAT.md'), 'utf8')).toContain('TTF1');

    // SHA256SUMS покрывает все файлы, кроме себя и manifest.json; хеши пересчитываем по файлам.
    const sums = fs.readFileSync(path.join(PUB, 'SHA256SUMS'), 'utf8').trim().split(/\r?\n/);
    expect(sums.length).toBe(manifest.files);
    for (const line of sums) {
      const [hash, rel] = line.split(/\s{2}/);
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
      const file = path.join(PUB, rel);
      expect(fs.existsSync(file), `SHA256SUMS: нет файла ${rel}`).toBe(true);
      const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      expect(actual, `SHA256SUMS: хеш ${rel}`).toBe(hash);
    }
    expect(sums.some((l) => l.endsWith('  LICENSE'))).toBe(true);
    // rigHash каждого клипа совпадает с SHA-256 рига (проверка целостности пары клип+риг).
    for (const clip of clips) {
      const h = readTtfHeader(path.join(PUB, 'clips', `${clip}-male.bin`));
      const rigHash = crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(PUB, 'rigs', `${h.rig}.bin`)))
        .digest('hex');
      expect(h.rigHash, `rigHash клипа ${clip}`).toBe(rigHash);
    }
  });

  it('копия плеера TalkToFit несёт MIT-атрибуцию и относительные пути ассетов (без внешних URL в коде)', () => {
    for (const name of ['asset.ts', 'paint.ts', 'skin.ts', 'index.ts']) {
      const file = path.join(PLAYER_DIR, name);
      expect(fs.existsSync(file), `нет ${name}`).toBe(true);
      const text = fs.readFileSync(file, 'utf8');
      expect(text).toContain('MIT License');
      expect(text).toContain('github.com/cihataykas/talktofit-3d-exercises');
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(code).not.toMatch(/https?:\/\//);
      expect(code).not.toMatch(/\bMath\.random\s*\(/);
    }
    const index = fs.readFileSync(path.join(PLAYER_DIR, 'index.ts'), 'utf8');
    expect(index).toContain('three/examples/jsm/controls/OrbitControls.js');
    expect(index).not.toContain('three/addons/');
    const asset = fs.readFileSync(path.join(PLAYER_DIR, 'asset.ts'), 'utf8');
    expect(asset).toContain('/clips/${id}-${sex}.bin');
    expect(asset).toContain("pair('rigs'");
    expect(asset).toContain("pair('equipment'");
    expect(asset).toContain('/skins/');
  });

  it('talkToFitEntryForSlug / talkToFitMatchNote: точное, близкое и отсутствующее соответствие', () => {
    const bench = talkToFitEntryForSlug('barbell_bench_press_flat');
    expect(bench?.clip).toBe('barbell-bench-press');
    expect(talkToFitMatchNote(bench)).toMatch(/Соответствие: точное/);
    expect(talkToFitMatchNote(bench, 'en')).toMatch(/^Match: exact/);
    expect(talkToFitMatchNote(bench, 'en')).toContain('Barbell Bench Press');
    const push = talkToFitEntryForSlug('push_press');
    expect(push?.clip).toBe('dumbbell-push-press');
    expect(talkToFitMatchNote(push)).toMatch(/Близкий паттерн/);
    expect(talkToFitMatchNote(push)).toContain('Dumbbell Push Press');
    expect(talkToFitMatchNote(push, 'en')).toMatch(/^Close pattern/);
    expect(talkToFitMatchNote(push, 'en')).not.toMatch(/[А-Яа-яЁё]/);
    expect(talkToFitEntryForSlug('not_a_real_slug')).toBeNull();
    expect(talkToFitMatchNote(null)).toBe('');
    expect(talkToFitEntryForSlug('')).toBeNull();
  });
});

describe('BiomechanicsTalkToFit3D — UI 3D-анимации и честный fallback', () => {
  it('без WebGL (jsdom) показывает fallback без canvas, атрибуцию, форму и мышцы из клипа', async () => {
    const entry = MAP.exercises.barbell_bench_press_flat;
    const { container } = render(<BiomechanicsTalkToFit3D slug="barbell_bench_press_flat" phasePct={50} />);
    expect(screen.getByTestId('talktofit-panel')).toBeTruthy();
    expect(screen.getByTestId('talktofit-panel').getAttribute('aria-label')).toMatch(/не эталон техники/);
    expect(screen.getByText(/3D-анимация упражнения ·/)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('talktofit-fallback')).toBeTruthy(), { timeout: 5000 });
    expect(screen.getByTestId('talktofit-fallback').textContent).toMatch(/WebGL недоступен/);
    expect(screen.getByTestId('talktofit-fallback').textContent).toMatch(/честный fallback/);
    expect(screen.queryByTestId('talktofit-retry')).toBeNull();
    expect(container.querySelector('canvas')).toBeNull();
    expect(screen.getByTestId('talktofit-frame-label').textContent).toContain(`/ ${entry.frames}`);
    expect(screen.getByTestId('talktofit-frame-label').textContent).toContain('50%');
    expect(screen.getByTestId('talktofit-match-note').textContent).toMatch(/Соответствие: точное/);
    expect(screen.getByTestId('talktofit-match-note').textContent).toMatch(/не измерение/);
    expect(screen.getByTestId('talktofit-form-note').textContent).toMatch(/не оценка техники и не диагноз/);
    const attr = screen.getByTestId('talktofit-attribution').textContent ?? '';
    expect(attr).toMatch(/3D-анимация упражнения/);
    expect(attr).toMatch(/не эталон техники и не диагноз/);
    expect(attr).not.toMatch(/TalkToFit|gym3d|cihataykas|devteamdrew|\bMIT\b|лиценз|license/i);
    expect(attr).not.toMatch(/https?:\/\//);
    expect(container.textContent ?? '').not.toMatch(/Open Anatomy|TalkToFit|gym3d|cihataykas|devteamdrew|\bMIT\b/i);
    // Ошибки формы и мышцы — кнопки ≥44px (стили .bm-tf-btn), не <select>.
    expect(container.querySelector('select')).toBeNull();
    expect(screen.getByTestId('talktofit-form-good').getAttribute('aria-pressed')).toBe('true');
    const mistakeButtons = container.querySelectorAll('[data-testid^="talktofit-mistake-"]');
    expect(mistakeButtons.length).toBe(entry.mistakes.length);
    expect(screen.getByTestId(`talktofit-mistake-${entry.mistakes[0].id}`)).toBeTruthy();
    fireEvent.click(screen.getByTestId(`talktofit-mistake-${entry.mistakes[0].id}`));
    expect(screen.getByTestId(`talktofit-mistake-${entry.mistakes[0].id}`).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('talktofit-form-good').getAttribute('aria-pressed')).toBe('false');
    const muscleButtons = container.querySelectorAll('[data-testid^="talktofit-muscle-"]');
    expect(muscleButtons.length).toBe(entry.muscles.length + 1);
    fireEvent.click(screen.getByTestId('talktofit-muscle-chest'));
    expect(screen.getByTestId('talktofit-muscle-chest').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('talktofit-muscle-all').getAttribute('aria-pressed')).toBe('false');
  });

  it('близкое соответствие помечено честно (push_press → dumbbell-push-press)', async () => {
    render(<BiomechanicsTalkToFit3D slug="push_press" phasePct={0} />);
    const note = screen.getByTestId('talktofit-match-note');
    expect(note.textContent).toMatch(/Близкий паттерн/);
    expect(note.textContent).toContain('Dumbbell Push Press');
    expect(note.className).toMatch(/bm-tf-note--close/);
  });

  it('для упражнения без маппинга показывает честное сообщение и не рисует canvas', () => {
    const { container } = render(<BiomechanicsTalkToFit3D slug="not_mapped_exercise" />);
    expect(screen.getByTestId('talktofit-unavailable').textContent).toMatch(/нет 3D-анимации/);
    expect(screen.getByTestId('talktofit-unavailable').textContent).toMatch(/не подмена похожим клипом/);
    expect(screen.getByTestId('talktofit-unavailable').textContent).toMatch(/Наш 3D-симулятор/);
    expect(container.querySelector('canvas')).toBeNull();
    expect(screen.queryByTestId('talktofit-canvas')).toBeNull();
    expect(screen.queryByTestId('talktofit-fallback')).toBeNull();
    const attr = screen.getByTestId('talktofit-attribution').textContent ?? '';
    expect(attr).toMatch(/не эталон техники и не диагноз/);
    expect(attr).not.toMatch(/TalkToFit|gym3d|cihataykas|devteamdrew|\bMIT\b/i);
    expect(container.textContent ?? '').not.toMatch(/Open Anatomy|TalkToFit|gym3d|cihataykas|devteamdrew|\bMIT\b/i);
  });
});

describe('BiomechanicsTalkToFit3D — RU/EN переключение (итерация 15)', () => {
  it('RU по умолчанию → EN: aria, заголовок, кадр/фаза, форма, мышцы, соответствие и атрибуция без кириллицы; возврат RU', async () => {
    render(<BiomechanicsTalkToFit3D slug="barbell_bench_press_flat" phasePct={50} />);
    expect(screen.getByTestId('talktofit-panel').getAttribute('aria-label')).toMatch(/не эталон техники/);
    expect(screen.getByText(/3D-анимация упражнения ·/)).toBeTruthy();
    expect(screen.getByTestId('talktofit-form-good').textContent).toBe('Правильная форма');
    expect(screen.getByTestId('talktofit-muscle-all').textContent).toBe('Все мышцы');
    expect(screen.getByTestId('talktofit-match-note').textContent).toMatch(/^Соответствие: точное/);

    act(() => setLocale('en'));
    expect(getLocale()).toBe('en');
    expect(screen.getByTestId('talktofit-panel').getAttribute('aria-label')).toBe(
      'Exercise 3D animation: live 3D animation (not a technique standard and not a diagnosis)',
    );
    expect(screen.getByText(/Exercise 3D animation ·/)).toBeTruthy();
    expect(screen.getByTestId('talktofit-frame-label').textContent).toMatch(/^frame \d+ \/ \d+ · phase 50%$/);
    expect(screen.getByTestId('talktofit-form-good').textContent).toBe('Correct form');
    expect(screen.getByTestId('talktofit-muscle-all').textContent).toBe('All muscles');
    expect(screen.getByTestId('talktofit-match-note').textContent).toMatch(/^Match: exact \(clip/);
    expect(screen.getByTestId('talktofit-match-note').textContent).toContain('not a measurement');
    expect(screen.getByTestId('talktofit-form-note').textContent).toContain(
      'not a technique score and not a diagnosis',
    );
    expect(screen.getByTestId('talktofit-attribution').textContent).toContain(
      'Exercise 3D animation: movements are computed from key poses',
    );
    // EN-ветка всего видимого текста панели — без кириллицы (названия клипа/мышц/ошибок — данные EN).
    const panelText = screen.getByTestId('talktofit-panel').textContent ?? '';
    expect(panelText).not.toMatch(/[А-Яа-яЁё]/);
    // WebGL-фолбэк в jsdom тоже EN.
    await waitFor(() => expect(screen.getByTestId('talktofit-fallback')).toBeTruthy(), { timeout: 5000 });
    expect(screen.getByTestId('talktofit-fallback').textContent).toContain('3D animation is unavailable');
    expect(screen.getByTestId('talktofit-fallback').textContent).toContain('WebGL is not available');
    expect(screen.getByTestId('talktofit-fallback').textContent).not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(getLocale()).toBe('ru');
    expect(screen.getByText(/3D-анимация упражнения ·/)).toBeTruthy();
    expect(screen.getByTestId('talktofit-form-good').textContent).toBe('Правильная форма');
    expect(screen.getByTestId('talktofit-muscle-all').textContent).toBe('Все мышцы');
    expect(screen.getByTestId('talktofit-frame-label').textContent).toMatch(/^кадр \d+ \/ \d+ · фаза 50%$/);
    expect(screen.getByTestId('talktofit-match-note').textContent).toMatch(/^Соответствие: точное/);
    expect(screen.getByTestId('talktofit-attribution').textContent).toContain('не эталон техники и не диагноз');
    expect(screen.getByTestId('talktofit-fallback').textContent).toContain('WebGL недоступен');
  });

  it('EN: близкий паттерн, отсутствие маппинга и ошибка загрузки — без кириллицы, возврат RU', async () => {
    setLocale('en');
    render(<BiomechanicsTalkToFit3D slug="push_press" phasePct={0} />);
    const note = screen.getByTestId('talktofit-match-note');
    expect(note.textContent).toMatch(/^Close pattern: clip “Dumbbell Push Press”/);
    expect(screen.getByTestId('talktofit-panel').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    cleanup();

    render(<BiomechanicsTalkToFit3D slug="not_mapped_exercise" />);
    const unavailable = screen.getByTestId('talktofit-unavailable').textContent ?? '';
    expect(unavailable).toContain('No 3D animation for exercise “not_mapped_exercise”');
    expect(unavailable).toContain('Our 3D simulator');
    expect(unavailable).not.toMatch(/[А-Яа-яЁё]/);
    cleanup();

    act(() => setLocale('ru'));
    render(<BiomechanicsTalkToFit3D slug="not_mapped_exercise" />);
    const unavailableRu = screen.getByTestId('talktofit-unavailable').textContent ?? '';
    expect(unavailableRu).toContain('нет 3D-анимации');
    expect(unavailableRu).toContain('Наш 3D-симулятор');
  });
});
