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
  it('карта покрывает ровно 121 id: 28 namnq + 66 brick + 19 talktofit + 8 clip', () => {
    const ids = listAllInstructionSummaries().map((s) => s.id);
    expect(STRENGTH_EXERCISE_MEDIA_TOTAL).toBe(121);
    expect(Object.keys(STRENGTH_EXERCISE_MEDIA_MAP).sort()).toEqual(ids.slice().sort());

    const refs = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP);
    expect(refs.filter(([, r]) => r.kind === 'namnq')).toHaveLength(28);
    expect(refs.filter(([, r]) => r.kind === 'brick')).toHaveLength(66);
    expect(refs.filter(([, r]) => r.kind === 'talktofit')).toHaveLength(19);
    expect(refs.filter(([, r]) => r.kind === 'clip')).toHaveLength(8);
    expect(refs.filter(([, r]) => !['namnq', 'brick', 'talktofit', 'clip'].includes(r.kind))).toHaveLength(0);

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
      } else if (r.kind === 'talktofit') {
        expect(videoMeta.kind, id).toBe('talktofit');
        expect(r.video, id).toBe(`talktofit/${r.ref}.mp4`);
        expect(r.poster, id).toBe(`talktofit/${r.ref}.webp`);
        expect(videoMeta.attribution, id).toContain('TalkToFit 3D Exercises');
        expect(videoMeta.attribution, id).toContain('MIT');
        expect(videoMeta.attribution, id).toContain('no watermark');
        expect(videoMeta.attribution, id).not.toContain('MoveKit');
        expect(videoMeta.license, id).toContain('MIT');
      } else if (r.kind === 'clip') {
        expect(videoMeta.kind, id).toBe('clip');
        expect(r.video, id).toBe(`clip/${r.ref}.mp4`);
        expect(r.poster, id).toBe(`clip/${r.ref}.webp`);
        expect(videoMeta.attribution, id).toContain('Rutube:');
        expect(videoMeta.attribution, id).toContain('реальный фрагмент');
        expect(videoMeta.attribution, id).toContain('без звука');
        expect(videoMeta.license, id).toContain('Rutube');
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
    // конкретные замены волны TalkToFit + реальные клипы
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat).toMatchObject({
      kind: 'brick',
      ref: 'barbell_squat',
      video: 'brick/barbell_squat.mp4',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.snatch).toMatchObject({ kind: 'brick', ref: 'snatch' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.pin_press).toMatchObject({ kind: 'brick', ref: 'pin_presses' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.yoke_walk).toMatchObject({ kind: 'brick', ref: 'yoke_walk' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.log_press).toMatchObject({ kind: 'brick', ref: 'log_lift' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.sandbag_load).toMatchObject({ kind: 'brick', ref: 'sandbag_load' });
    // бывшие MoveKit (watermark) → TalkToFit (MIT, без watermark)
    expect(STRENGTH_EXERCISE_MEDIA_MAP.clean_and_jerk).toMatchObject({
      kind: 'talktofit',
      ref: 'barbell-clean-and-jerk',
      video: 'talktofit/barbell-clean-and-jerk.mp4',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.split_jerk).toMatchObject({ kind: 'talktofit', ref: 'split-jerk' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.push_jerk).toMatchObject({ kind: 'talktofit', ref: 'push-jerk' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.power_clean).toMatchObject({
      kind: 'talktofit',
      ref: 'power-clean-no-overhead-press',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.muscle_snatch).toMatchObject({
      kind: 'talktofit',
      ref: 'barbell-muscle-snatch',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.hang_clean).toMatchObject({ kind: 'talktofit', ref: 'hang-clean' });
    // Brick-базы, у которых в TalkToFit нашлось точное упражнение
    expect(STRENGTH_EXERCISE_MEDIA_MAP.step_down).toMatchObject({ kind: 'talktofit', ref: 'single-leg-step-down' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.split_squat).toMatchObject({ kind: 'talktofit', ref: 'barbell-split-squat' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.frame_carry).toMatchObject({ kind: 'talktofit', ref: 'trap-bar-carry' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.landmine_press_standing).toMatchObject({
      kind: 'talktofit',
      ref: 'single-arm-landmine-press',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.viking_press).toMatchObject({
      kind: 'talktofit',
      ref: 'machine-plate-loaded-front-military-press',
      variant: true,
    });
    // реальные видеофрагменты стронгмена (Rutube)
    expect(STRENGTH_EXERCISE_MEDIA_MAP.conan_wheel).toMatchObject({
      kind: 'clip',
      ref: 'conan_wheel_esm',
      video: 'clip/conan_wheel_esm.mp4',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.circus_db_press).toMatchObject({
      kind: 'clip',
      ref: 'circus_db_romanchuk',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.circus_db_medley).toMatchObject({
      kind: 'clip',
      ref: 'circus_db_romanchuk',
      variant: true,
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.truck_pull).toMatchObject({ kind: 'clip', ref: 'truck_pull_tula' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.car_deadlift_18).toMatchObject({ kind: 'clip', ref: 'car_deadlift_scl' });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.car_deadlift_side).toMatchObject({
      kind: 'clip',
      ref: 'car_deadlift_side_scl',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.atlas_stone_load).toMatchObject({
      kind: 'clip',
      ref: 'atlas_stone_stoltman',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.stone_lift).toMatchObject({ kind: 'clip', ref: 'atlas_stone_stoltman' });
    // для бочки чистого источника нет — Brick-база с честным пояснением
    expect(STRENGTH_EXERCISE_MEDIA_MAP.keg_load).toMatchObject({ kind: 'brick', ref: 'sandbag_load', variant: true });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.natural_stone_shoulder).toMatchObject({
      kind: 'brick',
      ref: 'atlas_stones',
      variant: true,
    });
    // MoveKit, motion и gymvisual полностью выведены
    expect(Object.values(STRENGTH_EXERCISE_MEDIA_MAP).some((r) => r.kind === 'movekit')).toBe(false);
    expect(Object.values(STRENGTH_EXERCISE_MEDIA_MAP).some((r) => (r as { kind: string }).kind === 'motion')).toBe(
      false,
    );
    expect(Object.values(STRENGTH_EXERCISE_MEDIA_MAP).some((r) => (r as { kind: string }).kind === 'gymvisual')).toBe(
      false,
    );
  });

  it('файлы в assets-src существуют: байты/sha256/сигнатуры MP4 и WebP; бандл 179 файлов', () => {
    const videoFiles = new Set<string>();
    const posterFiles = new Set<string>();
    for (const r of Object.values(STRENGTH_EXERCISE_MEDIA_MAP)) {
      videoFiles.add(r.video);
      posterFiles.add(r.poster);
    }
    // уникальные видео: 27 namnq + 44 brick + 12 talktofit + 6 clip = 89
    expect(videoFiles.size).toBe(89);
    expect(posterFiles.size).toBe(90);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.deadlift_max.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.deadlift.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.deficit_clean.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.deficit_pull.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.stone_lift.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.atlas_stone_load.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.circus_db_press.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.circus_db_medley.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat.video).not.toBe(STRENGTH_EXERCISE_MEDIA_MAP.pause_squat.video);

    const expectedBundle = new Set([...videoFiles, ...posterFiles]);
    expect(EXERCISE_MEDIA_BUNDLE_PATHS.length).toBe(179);
    expect(new Set(EXERCISE_MEDIA_BUNDLE_PATHS)).toEqual(expectedBundle);
    expect(EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT).toBe(89);
    expect(EXERCISE_MEDIA_BUNDLE_POSTER_COUNT).toBe(90);
    expect(Object.keys(EXERCISE_MEDIA_ASSET_METADATA).length).toBe(179);

    let bundleBytes = 0;
    let totalBytes = 0;
    for (const [rel, meta] of Object.entries(EXERCISE_MEDIA_ASSET_METADATA)) {
      expect(rel.startsWith('movekit/'), rel).toBe(false);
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
    expect(bundleBytes).toBeLessThan(29 * 1024 * 1024);
    expect(totalBytes).toBeLessThan(29 * 1024 * 1024);
    expect(EXERCISE_MEDIA_PUBLIC_BASE).toBe('/exercise-media');

    const brickVideos = new Set(
      Object.entries(STRENGTH_EXERCISE_MEDIA_MAP)
        .filter(([, r]) => r.kind === 'brick')
        .map(([, r]) => r.video),
    );
    expect(brickVideos.size).toBe(44);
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
  });

  it('talktofit: 19 упр. ← 12 клипов 720×720 (MIT); clip: 8 упр. ← 6 реальных фрагментов 480p', () => {
    const talktofit = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP).filter(([, r]) => r.kind === 'talktofit');
    expect(talktofit).toHaveLength(19);
    expect(talktofit.map(([id]) => id).sort()).toEqual(
      [
        'block_clean',
        'clean_and_jerk',
        'frame_carry',
        'hang_clean',
        'jerk_dip',
        'jerk_recovery',
        'landmine_press_standing',
        'low_block_clean',
        'muscle_clean',
        'muscle_snatch',
        'overhead_carry',
        'pause_clean',
        'pause_jerk',
        'power_clean',
        'push_jerk',
        'split_jerk',
        'split_squat',
        'step_down',
        'viking_press',
      ].sort(),
    );
    const ttfVideos = new Set(talktofit.map(([, r]) => r.video));
    expect(ttfVideos.size).toBe(12);
    for (const rel of ttfVideos) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[rel];
      expect(m.kind, rel).toBe('talktofit');
      expect(m.width, rel).toBe(720);
      expect(m.height, rel).toBe(720);
      expect(m.durationSec, rel).toBeGreaterThan(2);
      expect(m.durationSec, rel).toBeLessThan(12);
      expect(m.attribution, rel).toContain('TalkToFit 3D Exercises');
      expect(m.attribution, rel).toContain('MIT');
      const p = EXERCISE_MEDIA_ASSET_METADATA[rel.replace(/\.mp4$/, '.webp')];
      expect(p.width, rel).toBe(480);
      expect(p.height, rel).toBe(480);
      expect(p.attribution, rel).toContain('TalkToFit');
    }

    const clip = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP).filter(([, r]) => r.kind === 'clip');
    expect(clip).toHaveLength(8);
    expect(clip.map(([id]) => id).sort()).toEqual(
      [
        'atlas_stone_load',
        'car_deadlift_18',
        'car_deadlift_side',
        'circus_db_medley',
        'circus_db_press',
        'conan_wheel',
        'stone_lift',
        'truck_pull',
      ].sort(),
    );
    const clipVideos = new Set(clip.map(([, r]) => r.video));
    expect(clipVideos.size).toBe(6);
    for (const rel of clipVideos) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[rel];
      expect(m.kind, rel).toBe('clip');
      expect(m.height, rel).toBe(480);
      expect(m.width, rel).toBeGreaterThanOrEqual(640);
      expect(m.width! % 2, rel).toBe(0);
      expect(m.durationSec, rel).toBeGreaterThan(6);
      expect(m.durationSec, rel).toBeLessThan(10);
      expect(m.attribution, rel).toContain('Rutube:');
      expect(m.attribution, rel).toContain('реальный фрагмент');
      const p = EXERCISE_MEDIA_ASSET_METADATA[rel.replace(/\.mp4$/, '.webp')];
      expect(p.width, rel).toBe(480);
      expect(p.height, rel).toBeGreaterThanOrEqual(260);
      expect(p.height, rel).toBeLessThanOrEqual(370);
      const videoAspect = m.width! / m.height!;
      const posterAspect = p.width! / p.height!;
      expect(Math.abs(videoAspect - posterAspect) / posterAspect, rel).toBeLessThanOrEqual(0.02);
      expect(p.attribution, rel).toContain('Rutube:');
    }

    // постеры: 90 = 28 namnq + 44 brick + 12 talktofit + 6 clip
    const posters = Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'poster');
    expect(posters).toHaveLength(90);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'brick')).toHaveLength(44);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'talktofit')).toHaveLength(12);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'clip')).toHaveLength(6);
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
      else if (meta.kind === 'talktofit') expect(meta.attribution, rel).toContain('TalkToFit 3D Exercises');
      else if (meta.kind === 'clip') expect(meta.attribution, rel).toContain('Rutube:');
    }
  });
});
