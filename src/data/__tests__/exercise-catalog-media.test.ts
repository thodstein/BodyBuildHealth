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

describe('exercise-catalog-media: медиа основного каталога тренировок', () => {
  it('карта покрывает >300 упражнений каталога: видео namnq/talktofit + фото-пары LibreFit', () => {
    const ids = Object.keys(EXERCISE_CATALOG_MEDIA_MAP);
    expect(EXERCISE_CATALOG_MEDIA_TOTAL).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(300);
    const catalogIds = new Set(EXERCISE_CATALOG_FULL.map((e) => e.id));
    const video = ids.filter((id) =>
      ['namnq', 'talktofit', 'brick', 'clip'].includes(EXERCISE_CATALOG_MEDIA_MAP[id].kind),
    );
    const ttf = ids.filter((id) => EXERCISE_CATALOG_MEDIA_MAP[id].kind === 'talktofit');
    const photos = ids.filter((id) => EXERCISE_CATALOG_MEDIA_MAP[id].kind === 'photos');
    expect(video.length).toBeGreaterThanOrEqual(250);
    expect(ttf.length).toBeGreaterThan(50);
    expect(photos.length).toBeGreaterThan(40);
    for (const id of ids) {
      expect(catalogIds.has(id), `${id}: нет в EXERCISE_CATALOG_FULL`).toBe(true);
      const r = EXERCISE_CATALOG_MEDIA_MAP[id];
      if (r.variant) {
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
