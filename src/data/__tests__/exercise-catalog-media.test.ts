import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  EXERCISE_CATALOG_MEDIA_ASSET_METADATA,
  EXERCISE_CATALOG_MEDIA_BASE,
  EXERCISE_CATALOG_MEDIA_MAP,
  EXERCISE_CATALOG_MEDIA_TOTAL,
} from '../exercise-catalog-media';
import { EXERCISE_BIOMECH_3D_MAP } from '../exercise-biomech-3d-map';
import { EXERCISE_CATALOG_FULL } from '../../core/exercise-catalog';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-catalog-media');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
const sha256 = (buf: Buffer) => crypto.createHash('sha256').update(buf).digest('hex');

const VIDEO_KINDS = ['namnq', 'talktofit', 'brick', 'clip', 'musclewiki', 'wger'];
const IMAGE_KINDS = ['jefit', 'oed'];

describe('exercise-catalog-media: медиа основного каталога тренировок', () => {
  it('карта покрывает весь каталог (681/681): видео, GIF/2D-анимации и фото-пары', () => {
    const ids = Object.keys(EXERCISE_CATALOG_MEDIA_MAP);
    expect(EXERCISE_CATALOG_MEDIA_TOTAL).toBe(ids.length);
    const catalogIds = new Set(EXERCISE_CATALOG_FULL.map((e) => e.id));
    expect(ids.length).toBe(681);
    expect(ids.length).toBeLessThanOrEqual(catalogIds.size);
    const video = ids.filter((id) => VIDEO_KINDS.includes(EXERCISE_CATALOG_MEDIA_MAP[id].kind));
    const ttf = ids.filter((id) => EXERCISE_CATALOG_MEDIA_MAP[id].kind === 'talktofit');
    const photos = ids.filter((id) => EXERCISE_CATALOG_MEDIA_MAP[id].kind === 'photos');
    expect(video.length).toBeGreaterThanOrEqual(250);
    expect(ttf.length).toBeGreaterThan(50);
    expect(photos.length).toBeGreaterThan(40);
    for (const id of ids) {
      expect(catalogIds.has(id), `${id}: нет в EXERCISE_CATALOG_FULL`).toBe(true);
      const r = EXERCISE_CATALOG_MEDIA_MAP[id];
      if (r.variant || r.note || r.noteEn) {
        expect(r.note, id).toBeTruthy();
        expect(r.noteEn, id).toBeTruthy();
      }
      if (r.kind === 'namnq') {
        expect(r.video, id).toMatch(/^namnq\/.+\.mp4$/);
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.video!];
        expect(meta, `${id}: нет метаданных ${r.video}`).toBeTruthy();
        expect(meta.kind, id).toBe('namnq');
      } else if (r.kind === 'talktofit') {
        expect(r.video, id).toBe(`talktofit/${r.ref}.mp4`);
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.video!];
        expect(meta, `${id}: нет метаданных ${r.video}`).toBeTruthy();
        expect(meta.kind, id).toBe('talktofit');
        expect(meta.width, id).toBe(720);
        expect(meta.height, id).toBe(720);
        expect(meta.durationSec, id).toBeGreaterThan(0);
        expect(meta.attribution, id).toMatch(/TalkToFit/i);
      } else if (r.kind === 'brick') {
        expect(r.video, id).toBe(`brick/${r.ref}.mp4`);
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.video!];
        expect(meta, `${id}: нет метаданных ${r.video}`).toBeTruthy();
        expect(meta.kind, id).toBe('brick');
        expect(meta.width, id).toBe(720);
        expect(meta.height, id).toBe(720);
        expect(meta.durationSec, id).toBeGreaterThan(0);
        expect(meta.attribution, id).toMatch(/Brick/i);
      } else if (r.kind === 'clip') {
        expect(r.video, id).toBe(`clip/${r.ref}.mp4`);
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.video!];
        expect(meta, `${id}: нет метаданных ${r.video}`).toBeTruthy();
        expect(meta.kind, id).toBe('clip');
        expect(meta.durationSec, id).toBeGreaterThan(0);
        expect(meta.attribution, id).toMatch(/Rutube|Bilibili|OK\.ru|VK Video|Internet Archive|Strongman|реальный/i);
      } else if (r.kind === 'musclewiki') {
        expect(r.video, id).toBe(`musclewiki/${r.ref}.mp4`);
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.video!];
        expect(meta, `${id}: нет метаданных ${r.video}`).toBeTruthy();
        expect(meta.kind, id).toBe('musclewiki');
        expect(meta.width, id).toBeGreaterThanOrEqual(1280);
        expect(meta.height, id).toBeGreaterThanOrEqual(720);
        expect(meta.durationSec, id).toBeGreaterThan(0);
        expect(meta.attribution, id).toMatch(/MuscleWiki/i);
      } else if (r.kind === 'wger') {
        expect(r.video, id).toBe(`wger/${r.ref}.mp4`);
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.video!];
        expect(meta, `${id}: нет метаданных ${r.video}`).toBeTruthy();
        expect(meta.kind, id).toBe('wger');
        expect(meta.width, id).toBeGreaterThanOrEqual(1280);
        expect(meta.height, id).toBeGreaterThanOrEqual(720);
        expect(meta.durationSec, id).toBeGreaterThan(0);
        expect(meta.attribution, id).toMatch(/wger\.de/i);
        expect(meta.attribution, id).toMatch(/CC BY-SA 4\.0/);
      } else if (r.kind === 'jefit') {
        expect(r.image, id).toBe(`jefit/${r.ref}.gif`);
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.image!];
        expect(meta, `${id}: нет метаданных ${r.image}`).toBeTruthy();
        expect(meta.kind, id).toBe('jefit');
        expect(meta.width, id).toBeGreaterThanOrEqual(720);
        expect(meta.height, id).toBeGreaterThanOrEqual(480);
        expect(meta.durationSec, id).toBeGreaterThan(0);
        expect(meta.attribution, id).toMatch(/JEFIT/i);
      } else if (r.kind === 'oed') {
        expect(r.image, id).toMatch(/^oed\/.+\.(webp|gif)$/);
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.image!];
        expect(meta, `${id}: нет метаданных ${r.image}`).toBeTruthy();
        expect(meta.kind, id).toBe('oed');
        expect(meta.width, id).toBeGreaterThanOrEqual(280);
        expect(meta.height, id).toBeGreaterThanOrEqual(280);
        expect(meta.attribution, id).toMatch(/Open Exercises Dataset/i);
        expect(meta.attribution, id).toMatch(/CC BY 4\.0/);
      } else {
        expect(r.photos?.length, id).toBeGreaterThanOrEqual(1);
        for (const p of r.photos || []) {
          expect(p.startsWith(`photos/${id}/`), id).toBe(true);
          const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[p];
          expect(meta, `${id}: нет метаданных ${p}`).toBeTruthy();
          expect(meta.kind, id).toBe('librefit');
        }
      }
    }
  });

  it('TalkToFit 3D: каждый клип 720×720 / MIT / durationSec>0 и используется в маппинге', () => {
    const ttfAssets = Object.entries(EXERCISE_CATALOG_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'talktofit');
    expect(ttfAssets.length).toBeGreaterThan(50);
    const used = new Set(
      Object.values(EXERCISE_CATALOG_MEDIA_MAP)
        .filter((r) => r.kind === 'talktofit' && r.video)
        .map((r) => r.video!),
    );
    for (const [rel, meta] of ttfAssets) {
      expect(rel).toMatch(/^talktofit\/[A-Za-z0-9._-]+\.mp4$/);
      expect(used.has(rel), `${rel}: не используется`).toBe(true);
      expect(meta.width).toBe(720);
      expect(meta.height).toBe(720);
      expect(meta.durationSec).toBeGreaterThan(0);
      expect(meta.attribution).toMatch(/TalkToFit/i);
      expect(meta.attribution).toMatch(/MIT/);
    }
  });

  it('Brick 3D: каждый клип 720×720 / brickgym.app / durationSec>0 и используется в маппинге', () => {
    const brickAssets = Object.entries(EXERCISE_CATALOG_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'brick');
    expect(brickAssets.length).toBeGreaterThan(0);
    const used = new Set(
      Object.values(EXERCISE_CATALOG_MEDIA_MAP)
        .filter((r) => r.kind === 'brick' && r.video)
        .map((r) => r.video!),
    );
    expect(used.size).toBe(brickAssets.length);
    for (const [rel, meta] of brickAssets) {
      expect(rel).toMatch(/^brick\/[A-Za-z0-9._-]+\.mp4$/);
      expect(used.has(rel), `${rel}: не используется`).toBe(true);
      expect(meta.width).toBe(720);
      expect(meta.height).toBe(720);
      expect(meta.durationSec).toBeGreaterThan(0);
      expect(meta.attribution).toMatch(/Brick/i);
      expect(meta.attribution).toMatch(/brickgym\.app/i);
    }
  });

  it('MuscleWiki: 53 видео ≥1280×720, watermark MUSCLEWIKI в атрибуции, все файлы используются', () => {
    const exercises = Object.entries(EXERCISE_CATALOG_MEDIA_MAP).filter(([, r]) => r.kind === 'musclewiki');
    expect(exercises.length).toBe(53);
    const assets = Object.entries(EXERCISE_CATALOG_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'musclewiki');
    expect(assets.length).toBeGreaterThanOrEqual(40);
    const used = new Set(exercises.map(([, r]) => r.video!));
    for (const [rel, meta] of assets) {
      expect(rel).toMatch(/^musclewiki\/[a-z0-9-]+\.mp4$/);
      expect(used.has(rel), `${rel}: не используется`).toBe(true);
      expect(meta.width).toBeGreaterThanOrEqual(1280);
      expect(meta.height).toBeGreaterThanOrEqual(720);
      expect(meta.durationSec).toBeGreaterThan(0);
      expect(meta.attribution).toMatch(/MuscleWiki/i);
      expect(meta.attribution).toMatch(/watermark MUSCLEWIKI/i);
      const m = MANIFEST.assets[rel];
      expect(m.license, rel).toMatch(/MuscleWiki.*personal use.*watermark MUSCLEWIKI/i);
      expect(m.sourceUrl, rel).toMatch(/^https:\/\/media\.musclewiki\.com\//);
    }
  });

  it('wger: 2 видео 1280×720 (локальный transcode из 1920×1080), CC BY-SA 4.0, автор Goulart', () => {
    const exercises = Object.entries(EXERCISE_CATALOG_MEDIA_MAP).filter(([, r]) => r.kind === 'wger');
    expect(exercises.map(([id]) => id).sort()).toEqual(['leg_press_wide', 'reverse_nordic_curl']);
    for (const [id, r] of exercises) {
      expect(r.video, id).toBe(`wger/${r.ref}.mp4`);
      const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[r.video!];
      expect(meta.kind).toBe('wger');
      expect(meta.width).toBe(1280);
      expect(meta.height).toBe(720);
      expect(meta.durationSec).toBeGreaterThan(15);
      expect(meta.attribution).toMatch(/Goulart/);
      expect(meta.attribution).toMatch(/CC BY-SA 4\.0/);
      const m = MANIFEST.assets[r.video!];
      expect(m.sourceUrl).toMatch(/^https:\/\/wger\.de\/media\/exercise-video\//);
      expect(m.license).toMatch(/CC BY-SA 4\.0/);
      expect(m.transcoded).toBe(true);
      expect(m.bytes).toBeLessThan(8 * 1024 * 1024);
    }
  });

  it('JEFIT: 5 GIF-анимаций 960×540 (4 кадра), подпись JEFIT, GIF-сигнатура на диске', () => {
    const exercises = Object.entries(EXERCISE_CATALOG_MEDIA_MAP).filter(([, r]) => r.kind === 'jefit');
    expect(exercises.length).toBe(5);
    const assets = Object.entries(EXERCISE_CATALOG_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'jefit');
    expect(assets.length).toBe(5);
    for (const [rel, meta] of assets) {
      expect(rel).toMatch(/^jefit\/\d+\.gif$/);
      expect(meta.width).toBe(960);
      expect(meta.height).toBe(540);
      expect(meta.durationSec).toBeGreaterThan(0);
      expect(meta.attribution).toMatch(/JEFIT/);
      const buf = fs.readFileSync(path.join(SRC, rel));
      expect(buf.subarray(0, 3).toString('ascii')).toBe('GIF');
      const m = MANIFEST.assets[rel];
      expect(m.sourceUrl).toMatch(/^https:\/\/cdn\.jefit\.com\/assets\/img\/exercises\/gifs\/\d+\.gif$/);
      expect(m.license).toMatch(/JEFIT/);
    }
  });

  it('OED: 15 2D-анимаций WebP (CC BY 4.0), без watermark, файлы на диске валидны', () => {
    const exercises = Object.entries(EXERCISE_CATALOG_MEDIA_MAP).filter(([, r]) => r.kind === 'oed');
    expect(exercises.length).toBe(15);
    const assets = Object.entries(EXERCISE_CATALOG_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'oed');
    expect(assets.length).toBe(15);
    for (const [rel, meta] of assets) {
      expect(rel).toMatch(/^oed\/[a-z0-9-]+\.webp$/);
      expect(meta.width).toBeGreaterThanOrEqual(280);
      expect(meta.height).toBeGreaterThanOrEqual(280);
      expect(meta.attribution).toMatch(/Open Exercises Dataset/);
      expect(meta.attribution).toMatch(/CC BY 4\.0/);
      expect(meta.attribution).toMatch(/2D/);
      const buf = fs.readFileSync(path.join(SRC, rel));
      expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
      const m = MANIFEST.assets[rel];
      expect(m.sourceUrl).toMatch(/^https:\/\/raw\.githubusercontent\.com\/laurentwu\/open-exercises-dataset\//);
      expect(m.license).toMatch(/CC BY 4\.0/);
      expect(m.license).not.toMatch(/watermark/i);
    }
  });

  it('TS-данные синхронны manifest.json, без внешних URL; файлы на диске совпадают по bytes/sha256', () => {
    expect(MANIFEST.version).toBe(1);
    expect(EXERCISE_CATALOG_MEDIA_BASE).toBe('/exercise-catalog-media');
    expect(Object.keys(MANIFEST.exercises).sort()).toEqual(Object.keys(EXERCISE_CATALOG_MEDIA_MAP).sort());
    expect(Object.keys(MANIFEST.assets).sort()).toEqual(Object.keys(EXERCISE_CATALOG_MEDIA_ASSET_METADATA).sort());
    expect(JSON.stringify(EXERCISE_CATALOG_MEDIA_MAP)).not.toMatch(/https?:\/\//);
    expect(JSON.stringify(EXERCISE_CATALOG_MEDIA_ASSET_METADATA)).not.toMatch(/https?:\/\//);
    for (const [rel, meta] of Object.entries(EXERCISE_CATALOG_MEDIA_ASSET_METADATA)) {
      const file = path.join(SRC, rel);
      expect(fs.existsSync(file), `${rel}: файла нет`).toBe(true);
      const buf = fs.readFileSync(file);
      expect(buf.length, rel).toBe(meta.bytes);
      expect(sha256(buf), rel).toBe(meta.sha256);
      expect(meta.attribution.length, rel).toBeGreaterThan(0);
    }
  });

  it('biomech-3D карта: catalogId и slug существуют (каталог + public/biomechanics/exercises.json)', () => {
    const catalogIds = new Set(EXERCISE_CATALOG_FULL.map((e) => e.id));
    const biomech = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'biomechanics', 'exercises.json'), 'utf8'));
    const slugs = new Set((biomech.exercises || []).map((e: { slug: string }) => e.slug));
    const entries = Object.entries(EXERCISE_BIOMECH_3D_MAP);
    expect(entries.length).toBeGreaterThan(10);
    for (const [id, slug] of entries) {
      expect(catalogIds.has(id), `catalogId ${id}`).toBe(true);
      expect(slugs.has(slug), `biomech slug ${slug}`).toBe(true);
    }
  });
});
