import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { listAllInstructionSummaries } from '../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import { EXERCISE_MEDIA_ASSET_METADATA, EXERCISE_MEDIA_PUBLIC_BASE } from '../exercise-media-manifest';
import { STRENGTH_EXERCISE_MEDIA_MAP, STRENGTH_EXERCISE_MEDIA_TOTAL } from '../exercise-media-map';
import {
  EXERCISE_MEDIA_BUNDLE_PATHS,
  EXERCISE_MEDIA_BUNDLE_POSTER_COUNT,
  EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT,
} from '../exercise-media-bundle';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-media');

describe('exercise-media: 121 упражнение ТА/стронга обеспечено локальным видео/анимацией', () => {
  it('карта покрывает ровно 121 id: 28 namnq + 61 movekit + 4 gymvisual + 28 motion', () => {
    const ids = listAllInstructionSummaries().map((s) => s.id);
    expect(STRENGTH_EXERCISE_MEDIA_TOTAL).toBe(121);
    expect(Object.keys(STRENGTH_EXERCISE_MEDIA_MAP).sort()).toEqual(ids.slice().sort());

    const refs = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP);
    expect(refs.filter(([, r]) => r.kind === 'namnq')).toHaveLength(28);
    expect(refs.filter(([, r]) => r.kind === 'movekit')).toHaveLength(61);
    expect(refs.filter(([, r]) => r.kind === 'gymvisual')).toHaveLength(4);
    expect(refs.filter(([, r]) => r.kind === 'motion')).toHaveLength(28);
    expect(refs.filter(([, r]) => !['namnq', 'movekit', 'gymvisual', 'motion'].includes(r.kind))).toHaveLength(0);

    for (const [id, r] of refs) {
      const videoMeta = EXERCISE_MEDIA_ASSET_METADATA[r.video];
      const posterMeta = EXERCISE_MEDIA_ASSET_METADATA[r.poster];
      expect(videoMeta, `${id}: нет видео ${r.video}`).toBeTruthy();
      expect(posterMeta, `${id}: нет постера ${r.poster}`).toBeTruthy();
      expect(videoMeta.bundle, id).toBe(true);
      expect(posterMeta.bundle, id).toBe(true);
      expect(r.video.endsWith('.mp4'), id).toBe(true);
      expect(r.poster.endsWith('.webp'), id).toBe(true);
      if (r.kind === 'motion') {
        expect(videoMeta.kind, id).toBe('motion');
        expect(r.video, id).toBe(`motion/${id}.mp4`);
        expect(r.poster, id).toBe(`librefit/${r.ref}/0.webp`);
        expect(r.frames, id).toBe(2);
        expect(videoMeta.attribution, id).toContain('LibreFitOrg/LibreFit @ d89aecaa');
        expect(videoMeta.attribution, id).toContain('render-exercise-videos.mjs');
        expect(videoMeta.attribution, id).not.toContain('MoveKit');
      } else if (r.kind === 'movekit') {
        expect(videoMeta.kind, id).toBe('movekit');
        expect(r.video, id).toBe(`movekit/${r.ref}.mp4`);
        expect(r.poster, id).toBe(`movekit/${r.ref}.webp`);
        expect(videoMeta.attribution, id).toContain('MoveKit');
        expect(videoMeta.attribution, id).toContain('watermark');
        expect(videoMeta.license, id).toContain('MoveKit');
      } else if (r.kind === 'gymvisual') {
        expect(videoMeta.kind, id).toBe('gymvisual');
        expect(r.video, id).toBe(`gymvisual/${r.ref}.mp4`);
        expect(r.poster, id).toBe(`gymvisual/${r.ref}.webp`);
        expect(videoMeta.attribution, id).toContain('Gym visual');
      } else {
        expect(videoMeta.kind, id).toBe('namnq');
        expect(r.video, id).toBe(`namnq/${r.ref}.mp4`);
        expect(r.poster, id).toBe(`posters/${id}.webp`);
        expect(videoMeta.attribution, id).toContain('CC0-1.0');
      }
      if (r.variant) {
        expect(r.note, `${id}: вариант должен иметь RU-пояснение`).toBeTruthy();
        expect(r.noteEn, `${id}: вариант должен иметь EN-пояснение`).toBeTruthy();
      }
    }
    // конкретные замены после поиска реальных видео
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat).toMatchObject({
      kind: 'movekit',
      ref: 'barbell-squat',
      video: 'movekit/barbell-squat.mp4',
      poster: 'movekit/barbell-squat.webp',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.snatch).toMatchObject({ kind: 'movekit', ref: 'barbell-snatch' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.clean_and_jerk).toMatchObject({
      kind: 'movekit',
      ref: 'barbell-clean-and-jerk',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.pin_press).toMatchObject({ kind: 'gymvisual', ref: '1751' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.tire_flip).toMatchObject({ kind: 'gymvisual', ref: '2459' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.yoke_walk.kind).toBe('motion');
    expect(STRENGTH_EXERCISE_MEDIA_MAP.atlas_stone_load.kind).toBe('motion');
  });

  it('файлы в assets-src существуют: байты/sha256/сигнатуры MP4 и WebP; бандл 193 файла', () => {
    const videoFiles = new Set<string>();
    const posterFiles = new Set<string>();
    for (const r of Object.values(STRENGTH_EXERCISE_MEDIA_MAP)) {
      videoFiles.add(r.video);
      posterFiles.add(r.poster);
    }
    // уникальные видео: 27 namnq + 42 movekit + 4 gymvisual + 28 motion = 101
    expect(videoFiles.size).toBe(101);
    expect(posterFiles.size).toBe(90);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.deadlift_max.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.deadlift.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.pause_squat.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.squat.video);

    const expectedBundle = new Set([...videoFiles, ...posterFiles]);
    expect(EXERCISE_MEDIA_BUNDLE_PATHS.length).toBe(191);
    expect(new Set(EXERCISE_MEDIA_BUNDLE_PATHS)).toEqual(expectedBundle);
    expect(EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT).toBe(101);
    expect(EXERCISE_MEDIA_BUNDLE_POSTER_COUNT).toBe(90);
    expect(Object.keys(EXERCISE_MEDIA_ASSET_METADATA).length).toBe(207);

    let bundleBytes = 0;
    let totalBytes = 0;
    for (const [rel, meta] of Object.entries(EXERCISE_MEDIA_ASSET_METADATA)) {
      expect(rel.startsWith('commons/'), rel).toBe(false);
      const file = path.join(SRC, rel);
      expect(fs.existsSync(file), `нет ${rel}`).toBe(true);
      const buf = fs.readFileSync(file);
      expect(buf.length, rel).toBe(meta.bytes);
      expect(crypto.createHash('sha256').update(buf).digest('hex'), rel).toBe(meta.sha256);
      if (rel.endsWith('.mp4')) {
        expect(buf.toString('ascii', 4, 8), rel).toBe('ftyp');
        expect(meta.durationSec, rel).toBeGreaterThan(1);
      } else {
        expect(buf.toString('ascii', 0, 4), rel).toBe('RIFF');
        expect(buf.toString('ascii', 8, 12), rel).toBe('WEBP');
      }
      if (meta.bundle) bundleBytes += meta.bytes;
      totalBytes += meta.bytes;
    }
    expect(bundleBytes).toBeLessThan(23.5 * 1024 * 1024);
    expect(totalBytes).toBeLessThan(24 * 1024 * 1024);
    expect(EXERCISE_MEDIA_PUBLIC_BASE).toBe('/exercise-media');

    const movekitVideos = new Set(
      Object.entries(STRENGTH_EXERCISE_MEDIA_MAP)
        .filter(([, r]) => r.kind === 'movekit')
        .map(([, r]) => r.video),
    );
    expect(movekitVideos.size).toBe(42);
    for (const rel of movekitVideos) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[rel];
      expect(m.height, rel).toBe(480);
      expect(m.width, rel).toBeGreaterThanOrEqual(800);
      expect(m.width, rel).toBeLessThanOrEqual(900);
      expect(m.width! % 2, rel).toBe(0);
      expect(m.durationSec, rel).toBeGreaterThan(1.5);
      expect(m.durationSec, rel).toBeLessThan(15);
    }
    for (const [, r] of Object.entries(STRENGTH_EXERCISE_MEDIA_MAP).filter(([, x]) => x.kind === 'gymvisual')) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[r.video];
      expect(m.width).toBe(180);
      expect(m.height).toBe(180);
      expect(m.durationSec).toBeGreaterThan(2);
    }
  });

  it('motion: 28 клипов 720×476, 3.3с, аспект совпадает с кадром LibreFit; вторые кадры вне бандла', () => {
    const motion = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP).filter(([, r]) => r.kind === 'motion');
    expect(motion).toHaveLength(28);
    for (const [id, r] of motion) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[r.video];
      const frame = EXERCISE_MEDIA_ASSET_METADATA[r.poster];
      expect(m.width, id).toBe(720);
      expect(m.height, id).toBe(476);
      expect(Math.abs((m.durationSec || 0) - 3.3), `${id}: ${m.durationSec}s`).toBeLessThanOrEqual(0.15);
      const videoAspect = m.width! / m.height!;
      const frameAspect = frame.width! / frame.height!;
      expect(Math.abs(videoAspect - frameAspect) / frameAspect, id).toBeLessThanOrEqual(0.02);
    }
    const secondFrames = Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([rel]) =>
      /^librefit\/.+\/1\.webp$/.test(rel),
    );
    expect(secondFrames.length).toBe(16);
    for (const [rel, meta] of secondFrames) expect(meta.bundle, rel).toBe(false);
    const firstFrames = Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([rel]) =>
      /^librefit\/.+\/0\.webp$/.test(rel),
    );
    expect(firstFrames.length).toBe(16);
    for (const [rel, meta] of firstFrames) expect(meta.bundle, rel).toBe(true);
  });

  it('UI-данные без внешних URL; у каждого ассета есть лицензия и атрибуция источника', () => {
    for (const rel of [
      'src/data/exercise-media-manifest.ts',
      'src/data/exercise-media-map.ts',
      'src/data/exercise-media-bundle.ts',
    ]) {
      const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(s, rel).not.toMatch(/https?:\/\//i);
    }
    for (const [rel, meta] of Object.entries(EXERCISE_MEDIA_ASSET_METADATA)) {
      expect(meta.license.length, rel).toBeGreaterThan(4);
      expect(meta.attribution.length, rel).toBeGreaterThan(10);
      if (meta.kind === 'namnq') expect(meta.attribution, rel).toContain('CC0-1.0');
      else if (meta.kind === 'movekit') expect(meta.attribution, rel).toContain('MoveKit');
      else if (meta.kind === 'gymvisual') expect(meta.attribution, rel).toContain('Gym visual');
      else if (meta.kind === 'motion' || meta.kind === 'librefit')
        expect(meta.attribution, rel).toContain('LibreFitOrg/LibreFit');
    }
  });
});
