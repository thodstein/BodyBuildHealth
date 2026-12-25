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

describe('exercise-media: 121 упражнение ТА/стронга обеспечено локальным видео/3D-анимацией', () => {
  it('карта покрывает ровно 121 id: 28 namnq + 78 brick + 15 movekit', () => {
    const ids = listAllInstructionSummaries().map((s) => s.id);
    expect(STRENGTH_EXERCISE_MEDIA_TOTAL).toBe(121);
    expect(Object.keys(STRENGTH_EXERCISE_MEDIA_MAP).sort()).toEqual(ids.slice().sort());

    const refs = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP);
    expect(refs.filter(([, r]) => r.kind === 'namnq')).toHaveLength(28);
    expect(refs.filter(([, r]) => r.kind === 'brick')).toHaveLength(78);
    expect(refs.filter(([, r]) => r.kind === 'movekit')).toHaveLength(15);
    expect(refs.filter(([, r]) => !['namnq', 'brick', 'movekit'].includes(r.kind))).toHaveLength(0);

    for (const [id, r] of refs) {
      const videoMeta = EXERCISE_MEDIA_ASSET_METADATA[r.video];
      const posterMeta = EXERCISE_MEDIA_ASSET_METADATA[r.poster];
      expect(videoMeta, `${id}: нет видео ${r.video}`).toBeTruthy();
      expect(posterMeta, `${id}: нет постера ${r.poster}`).toBeTruthy();
      expect(videoMeta.bundle, id).toBe(true);
      expect(posterMeta.bundle, id).toBe(true);
      expect(r.video.endsWith('.mp4'), id).toBe(true);
      expect(r.poster.endsWith('.webp'), id).toBe(true);
      if (r.kind === 'brick') {
        expect(videoMeta.kind, id).toBe('brick');
        expect(r.video, id).toBe(`brick/${r.ref}.mp4`);
        expect(r.poster, id).toBe(`brick/${r.ref}.webp`);
        expect(videoMeta.attribution, id).toContain('Brick — brickgym.app');
        expect(videoMeta.attribution, id).toContain('no watermark');
        expect(videoMeta.attribution, id).not.toContain('MoveKit');
        expect(videoMeta.license, id).toContain('Brick');
      } else if (r.kind === 'movekit') {
        expect(videoMeta.kind, id).toBe('movekit');
        expect(r.video, id).toBe(`movekit/${r.ref}.mp4`);
        expect(r.poster, id).toBe(`movekit/${r.ref}.webp`);
        expect(videoMeta.attribution, id).toContain('MoveKit');
        expect(videoMeta.attribution, id).toContain('watermark');
        expect(videoMeta.license, id).toContain('MoveKit');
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
    // конкретные замены волны Brick: стронгмен/олимпийские/базовые движения
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat).toMatchObject({
      kind: 'brick',
      ref: 'barbell_squat',
      video: 'brick/barbell_squat.mp4',
      poster: 'brick/barbell_squat.webp',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.snatch).toMatchObject({
      kind: 'brick',
      ref: 'snatch',
      video: 'brick/snatch.mp4',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.clean_and_jerk).toMatchObject({
      kind: 'movekit',
      ref: 'barbell-clean-and-jerk',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.split_jerk).toMatchObject({ kind: 'movekit', ref: 'split-jerk' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.pin_press).toMatchObject({ kind: 'brick', ref: 'pin_presses' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.tire_flip).toMatchObject({ kind: 'brick', ref: 'tire_flip' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.rope_climb).toMatchObject({ kind: 'brick', ref: 'rope_climb' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.overhead_squat_v2).toMatchObject({
      kind: 'brick',
      ref: 'overhead_squat',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.yoke_walk).toMatchObject({ kind: 'brick', ref: 'yoke_walk' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.atlas_stone_load).toMatchObject({ kind: 'brick', ref: 'atlas_stones' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.log_press).toMatchObject({ kind: 'brick', ref: 'log_lift' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.sandbag_load).toMatchObject({ kind: 'brick', ref: 'sandbag_load' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.conan_wheel).toMatchObject({
      kind: 'brick',
      ref: 'dumbbell_suitcase_carry',
      variant: true,
    });
    // motion-заглушек (2 кадра LibreFit) и gymvisual больше нет
    expect(Object.values(STRENGTH_EXERCISE_MEDIA_MAP).some((r) => r.kind === 'motion')).toBe(false);
    expect(Object.values(STRENGTH_EXERCISE_MEDIA_MAP).some((r) => (r as { kind: string }).kind === 'gymvisual')).toBe(
      false,
    );
  });

  it('файлы в assets-src существуют: байты/sha256/сигнатуры MP4 и WebP; бандл 171 файл', () => {
    const videoFiles = new Set<string>();
    const posterFiles = new Set<string>();
    for (const r of Object.values(STRENGTH_EXERCISE_MEDIA_MAP)) {
      videoFiles.add(r.video);
      posterFiles.add(r.poster);
    }
    // уникальные видео: 27 namnq + 50 brick + 8 movekit = 85
    expect(videoFiles.size).toBe(85);
    expect(posterFiles.size).toBe(86);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.deadlift_max.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.deadlift.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.deficit_clean.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.deficit_pull.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.sandbag_carry.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.sandbag_load.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat.video).not.toBe(STRENGTH_EXERCISE_MEDIA_MAP.pause_squat.video);

    const expectedBundle = new Set([...videoFiles, ...posterFiles]);
    expect(EXERCISE_MEDIA_BUNDLE_PATHS.length).toBe(171);
    expect(new Set(EXERCISE_MEDIA_BUNDLE_PATHS)).toEqual(expectedBundle);
    expect(EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT).toBe(85);
    expect(EXERCISE_MEDIA_BUNDLE_POSTER_COUNT).toBe(86);
    expect(Object.keys(EXERCISE_MEDIA_ASSET_METADATA).length).toBe(171);

    let bundleBytes = 0;
    let totalBytes = 0;
    for (const [rel, meta] of Object.entries(EXERCISE_MEDIA_ASSET_METADATA)) {
      expect(rel.startsWith('motion/'), rel).toBe(false);
      expect(rel.startsWith('gymvisual/'), rel).toBe(false);
      expect(rel.startsWith('librefit/'), rel).toBe(false);
      expect(meta.bundle, rel).toBe(true);
      const file = path.join(SRC, rel);
      expect(fs.existsSync(file), `нет ${rel}`).toBe(true);
      const buf = fs.readFileSync(file);
      expect(buf.length, rel).toBe(meta.bytes);
      expect(crypto.createHash('sha256').update(buf).digest('hex'), rel).toBe(meta.sha256);
      if (rel.endsWith('.mp4')) {
        expect(buf.toString('ascii', 4, 8), rel).toBe('ftyp');
        expect(meta.durationSec, rel).toBeGreaterThan(0.5);
        expect(meta.durationSec, rel).toBeLessThan(15);
      } else {
        expect(buf.toString('ascii', 0, 4), rel).toBe('RIFF');
        expect(buf.toString('ascii', 8, 12), rel).toBe('WEBP');
      }
      bundleBytes += meta.bytes;
      totalBytes += meta.bytes;
    }
    expect(bundleBytes).toBeLessThan(20 * 1024 * 1024);
    expect(totalBytes).toBeLessThan(20 * 1024 * 1024);
    expect(EXERCISE_MEDIA_PUBLIC_BASE).toBe('/exercise-media');

    const brickVideos = new Set(
      Object.entries(STRENGTH_EXERCISE_MEDIA_MAP)
        .filter(([, r]) => r.kind === 'brick')
        .map(([, r]) => r.video),
    );
    expect(brickVideos.size).toBe(50);
    for (const rel of brickVideos) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[rel];
      expect(m.kind, rel).toBe('brick');
      expect(m.width, rel).toBe(720);
      expect(m.height, rel).toBe(720);
      expect(m.durationSec, rel).toBeGreaterThan(0.5);
      expect(m.durationSec, rel).toBeLessThan(15);
      const posterRel = rel.replace(/\.mp4$/, '.webp');
      const p = EXERCISE_MEDIA_ASSET_METADATA[posterRel];
      expect(p.kind, posterRel).toBe('poster');
      expect(p.width, posterRel).toBe(480);
      expect(p.height, posterRel).toBe(480);
      expect(p.attribution, posterRel).toContain('Brick — brickgym.app');
    }
    const movekitVideos = new Set(
      Object.entries(STRENGTH_EXERCISE_MEDIA_MAP)
        .filter(([, r]) => r.kind === 'movekit')
        .map(([, r]) => r.video),
    );
    expect(movekitVideos.size).toBe(8);
    for (const rel of movekitVideos) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[rel];
      expect(m.height, rel).toBe(480);
      expect(m.width, rel).toBeGreaterThanOrEqual(800);
      expect(m.width, rel).toBeLessThanOrEqual(900);
      expect(m.width! % 2, rel).toBe(0);
      expect(m.durationSec, rel).toBeGreaterThan(1.5);
      expect(m.durationSec, rel).toBeLessThan(15);
    }
  });

  it('brick: 50 чистых 3D-клипов 720×720 без watermark; олимпийские движения — movekit (15 упр., 8 клипов)', () => {
    const brick = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP).filter(([, r]) => r.kind === 'brick');
    expect(brick).toHaveLength(78);
    for (const [id, r] of brick) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[r.video];
      expect(m.width, id).toBe(720);
      expect(m.height, id).toBe(720);
      expect(m.attribution, id).toContain('Brick');
    }
    const movekit = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP).filter(([, r]) => r.kind === 'movekit');
    expect(movekit).toHaveLength(15);
    expect(movekit.map(([id]) => id).sort()).toEqual(
      [
        'block_clean',
        'clean_and_jerk',
        'hang_clean',
        'jerk_dip',
        'jerk_recovery',
        'low_block_clean',
        'muscle_clean',
        'muscle_snatch',
        'overhead_carry',
        'pause_clean',
        'pause_jerk',
        'power_clean',
        'push_jerk',
        'split_jerk',
        'viking_press',
      ].sort(),
    );
    // постеры: 86 = 28 namnq + 50 brick + 8 movekit; все в бандле
    const posters = Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'poster');
    expect(posters).toHaveLength(86);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'brick')).toHaveLength(50);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'movekit')).toHaveLength(8);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'namnq')).toHaveLength(27);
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
      else if (meta.kind === 'brick') expect(meta.attribution, rel).toContain('Brick — brickgym.app');
      else if (meta.kind === 'movekit') expect(meta.attribution, rel).toContain('MoveKit');
    }
  });
});
