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
const SINGLE_FRAME_MOTION = ['husafell_carry', 'overhead_carry', 'shield_carry'];
const NON_16_9_MOTION = {
  box_jump: [318, 476],
  split_squat: [318, 476],
  landmine_press_standing: [314, 476],
  dead_hang: [852, 476],
  hanging_leg_raise: [852, 476],
  toes_to_bar: [852, 476],
  scapular_pullup: [852, 476],
  kettlebell_swing: [710, 476],
  renegade_row: [710, 476],
};

describe('exercise-media: 121 упражнение ТА/стронга обеспечено локальным видео', () => {
  it('карта покрывает ровно 121 id: 28 namnq + 93 motion; у каждого видео и постер', () => {
    const ids = listAllInstructionSummaries().map((s) => s.id);
    expect(STRENGTH_EXERCISE_MEDIA_TOTAL).toBe(121);
    expect(Object.keys(STRENGTH_EXERCISE_MEDIA_MAP).sort()).toEqual(ids.slice().sort());

    const refs = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP);
    expect(refs.filter(([, r]) => r.kind === 'namnq')).toHaveLength(28);
    expect(refs.filter(([, r]) => r.kind === 'motion')).toHaveLength(93);
    expect(refs.filter(([, r]) => (r.kind as string) === 'commons')).toHaveLength(0);
    expect(
      Object.entries(STRENGTH_EXERCISE_MEDIA_MAP)
        .filter(([, r]) => r.kind === 'motion' && r.frames === 1)
        .map(([id]) => id)
        .sort(),
    ).toEqual(SINGLE_FRAME_MOTION.slice().sort());

    for (const [id, r] of refs) {
      const videoMeta = EXERCISE_MEDIA_ASSET_METADATA[r.video];
      const posterMeta = EXERCISE_MEDIA_ASSET_METADATA[r.poster];
      expect(videoMeta, `${id}: нет видео ${r.video}`).toBeTruthy();
      expect(posterMeta, `${id}: нет постера ${r.poster}`).toBeTruthy();
      expect(videoMeta.bundle, id).toBe(true);
      expect(posterMeta.bundle, id).toBe(true);
      expect(videoMeta.kind, id).toBe(r.kind);
      expect(r.video.endsWith('.mp4'), id).toBe(true);
      expect(r.poster.endsWith('.webp'), id).toBe(true);
      if (r.kind === 'motion') {
        expect(r.video, id).toBe(`motion/${id}.mp4`);
        expect(r.poster, id).toBe(`librefit/${r.ref}/0.webp`);
        expect(r.frames, id).toBe(SINGLE_FRAME_MOTION.includes(id) ? 1 : 2);
        expect(videoMeta.attribution, id).toContain('LibreFitOrg/LibreFit @ d89aecaa');
        expect(videoMeta.attribution, id).toContain('render-exercise-videos.mjs');
        expect(videoMeta.attribution, id).toContain(r.frames === 1 ? '1 frame' : '2 frames');
      } else {
        expect(r.video, id).toBe(`namnq/${r.ref}.mp4`);
        expect(r.poster, id).toBe(`posters/${id}.webp`);
        expect(videoMeta.attribution, id).toContain('CC0-1.0');
      }
      if (r.variant) {
        expect(r.note, `${id}: вариант должен иметь RU-пояснение`).toBeTruthy();
        expect(r.noteEn, `${id}: вариант должен иметь EN-пояснение`).toBeTruthy();
      }
    }
    // squat — motion по кадрам Barbell_Squat (Wikimedia Commons отклонён из-за deletion request)
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat.kind).toBe('motion');
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat.ref).toBe('Barbell_Squat');
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat.variant).toBeUndefined();
  });

  it('файлы в assets-src существуют: байты/sha256/сигнатуры MP4 и WebP; бандл 212 файлов в бюджете', () => {
    const videoFiles = new Set<string>();
    const posterFiles = new Set<string>();
    for (const r of Object.values(STRENGTH_EXERCISE_MEDIA_MAP)) {
      videoFiles.add(r.video);
      posterFiles.add(r.poster);
    }
    // deadlift_max переиспользует видео deadlift — 120 уникальных видеофайлов на 121 упражнение
    expect(videoFiles.size).toBe(120);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.deadlift_max.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.deadlift.video);
    expect(posterFiles.size).toBe(92);

    const expectedBundle = new Set([...videoFiles, ...posterFiles]);
    expect(EXERCISE_MEDIA_BUNDLE_PATHS.length).toBe(expectedBundle.size);
    expect(new Set(EXERCISE_MEDIA_BUNDLE_PATHS)).toEqual(expectedBundle);
    expect(EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT).toBe(120);
    expect(EXERCISE_MEDIA_BUNDLE_POSTER_COUNT).toBe(92);
    expect(Object.keys(EXERCISE_MEDIA_ASSET_METADATA).length).toBe(275);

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
        expect(meta.durationSec, rel).toBeGreaterThan(2);
      } else {
        expect(buf.toString('ascii', 0, 4), rel).toBe('RIFF');
        expect(buf.toString('ascii', 8, 12), rel).toBe('WEBP');
      }
      if (meta.bundle) bundleBytes += meta.bytes;
      totalBytes += meta.bytes;
    }
    expect(bundleBytes).toBeLessThan(21 * 1024 * 1024);
    expect(totalBytes).toBeLessThan(22 * 1024 * 1024);
    expect(EXERCISE_MEDIA_PUBLIC_BASE).toBe('/exercise-media');
  });

  it('motion: длительность 3.3с/4с, аспект совпадает с кадром LibreFit (без искажений портретных/широких)', () => {
    const motion = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP).filter(([, r]) => r.kind === 'motion');
    for (const [id, r] of motion) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[r.video];
      const frame = EXERCISE_MEDIA_ASSET_METADATA[r.poster];
      expect(m.width, id).toBeGreaterThan(0);
      expect(m.height, id).toBe(476);
      const wantDuration = r.frames === 1 ? 4.0 : 3.3;
      expect(Math.abs((m.durationSec || 0) - wantDuration), `${id}: ${m.durationSec}s`).toBeLessThanOrEqual(0.15);
      const videoAspect = m.width! / m.height!;
      const frameAspect = frame.width! / frame.height!;
      expect(
        Math.abs(videoAspect - frameAspect) / frameAspect,
        `${id}: аспект видео ${m.width}×${m.height}`,
      ).toBeLessThanOrEqual(0.02);
    }
    const dims = (id: string) => {
      const r = STRENGTH_EXERCISE_MEDIA_MAP[id];
      const m = EXERCISE_MEDIA_ASSET_METADATA[r.video];
      return [m.width, m.height];
    };
    expect(dims('snatch')).toEqual([720, 476]);
    expect(dims('squat')).toEqual([720, 476]);
    for (const [id, want] of Object.entries(NON_16_9_MOTION)) expect(dims(id), id).toEqual(want);
    // все 12 нестандартных клипов (9 из NON_16_9_MOTION + 3 однокадровых) сохраняют аспект кадра
    const nonStandard = motion
      .filter(([, r]) => {
        const m = EXERCISE_MEDIA_ASSET_METADATA[r.video];
        return m.width !== 720 || m.height !== 476;
      })
      .map(([id]) => id)
      .sort();
    expect(nonStandard).toEqual([...Object.keys(NON_16_9_MOTION), ...SINGLE_FRAME_MOTION].sort());
    expect(dims('husafell_carry')).toEqual([714, 476]);

    // вторые кадры LibreFit остаются в репозитории (bundle=false, 63 шт.) для пересборки motion-видео
    const secondFrames = Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([rel]) =>
      /^librefit\/.+\/1\.webp$/.test(rel),
    );
    expect(secondFrames.length).toBe(63);
    for (const [rel, meta] of secondFrames) expect(meta.bundle, rel).toBe(false);
  });

  it('UI-данные без внешних URL; у каждого ассета есть лицензия и атрибуция', () => {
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
      else if (meta.kind === 'motion') {
        expect(meta.attribution, rel).toContain('LibreFitOrg/LibreFit');
        expect(meta.attribution, rel).toContain('animatic');
      } else if (meta.kind === 'librefit') expect(meta.attribution, rel).toContain('LibreFitOrg/LibreFit');
    }
  });
});
