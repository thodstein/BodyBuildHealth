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
import { EXERCISE_CATALOG_MEDIA_ASSET_METADATA, EXERCISE_CATALOG_MEDIA_MAP } from '../exercise-catalog-media';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-media');
const CATALOG_SRC = path.join(ROOT, 'assets-src', 'exercise-catalog-media');

describe('exercise-media: 121 упражнение ТА/стронга + 38 fallback из каталога (итого 159)', () => {
  it('STRENGTH_EXERCISE_MEDIA_MAP покрывает ровно 121 id (28 namnq + 61 brick + 19 talktofit + 13 clip) — подмножество 159', () => {
    const ids = listAllInstructionSummaries().map((s) => s.id);
    expect(ids).toHaveLength(159);
    expect(new Set(ids).size).toBe(159);
    expect(STRENGTH_EXERCISE_MEDIA_TOTAL).toBe(121);
    const mapIds = Object.keys(STRENGTH_EXERCISE_MEDIA_MAP);
    expect(mapIds).toHaveLength(121);
    for (const id of mapIds) expect(ids, `${id}: нет в listAllInstructionSummaries()`).toContain(id);

    const refs = Object.entries(STRENGTH_EXERCISE_MEDIA_MAP);
    expect(refs.filter(([, r]) => r.kind === 'namnq')).toHaveLength(28);
    expect(refs.filter(([, r]) => r.kind === 'brick')).toHaveLength(61);
    expect(refs.filter(([, r]) => r.kind === 'talktofit')).toHaveLength(19);
    expect(refs.filter(([, r]) => r.kind === 'clip')).toHaveLength(13);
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
        expect(videoMeta.attribution, id).toMatch(/^(Rutube|VK Video|Internet Archive):/);
        expect(videoMeta.attribution, id).toContain('реальный фрагмент');
        expect(videoMeta.attribution, id).toContain('без звука');
        expect(videoMeta.attribution, id).toContain('атрибуция сохранена');
        expect(videoMeta.license, id).toContain('личное использование');
        expect(videoMeta.license, id).not.toMatch(/CC0|MIT/);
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
    // реальные клипы бочки (VK Video, WSM 2010) и камней (Internet Archive)
    expect(STRENGTH_EXERCISE_MEDIA_MAP.keg_toss).toMatchObject({
      kind: 'clip',
      ref: 'koklyaev_keg_toss_vk',
      video: 'clip/koklyaev_keg_toss_vk.mp4',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.keg_toss.variant).toBeFalsy();
    expect(STRENGTH_EXERCISE_MEDIA_MAP.keg_over_bar).toMatchObject({
      kind: 'clip',
      ref: 'koklyaev_keg_toss_vk',
      video: 'clip/koklyaev_keg_toss_vk.mp4',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.keg_over_bar.variant).toBeFalsy();
    expect(STRENGTH_EXERCISE_MEDIA_MAP.keg_load).toMatchObject({
      kind: 'clip',
      ref: 'koklyaev_keg_toss_vk',
      variant: true,
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.atlas_stone_over_bar).toMatchObject({
      kind: 'clip',
      ref: 'manhood_stone_overbar_ia',
      video: 'clip/manhood_stone_overbar_ia.mp4',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.atlas_stone_over_bar.variant).toBeFalsy();
    expect(STRENGTH_EXERCISE_MEDIA_MAP.natural_stone_shoulder).toMatchObject({
      kind: 'clip',
      ref: 'stone_shoulder_asc_ia',
      video: 'clip/stone_shoulder_asc_ia.mp4',
    });
    expect(STRENGTH_EXERCISE_MEDIA_MAP.natural_stone_shoulder.variant).toBeFalsy();
    expect(STRENGTH_EXERCISE_MEDIA_MAP.sandbag_load).toMatchObject({ kind: 'brick', ref: 'sandbag_load' });
    // brick atlas_stones больше не используется (все 4 упражнения — реальные клипы)
    expect(Object.keys(EXERCISE_MEDIA_ASSET_METADATA).some((rel) => rel.startsWith('brick/atlas_stones'))).toBe(false);
    // MoveKit, motion и gymvisual полностью выведены
    expect(Object.values(STRENGTH_EXERCISE_MEDIA_MAP).some((r) => (r as { kind: string }).kind === 'movekit')).toBe(
      false,
    );
    expect(Object.values(STRENGTH_EXERCISE_MEDIA_MAP).some((r) => (r as { kind: string }).kind === 'motion')).toBe(
      false,
    );
    expect(Object.values(STRENGTH_EXERCISE_MEDIA_MAP).some((r) => (r as { kind: string }).kind === 'gymvisual')).toBe(
      false,
    );
  });

  it('остальные 38 из 159 покрыты fallback-медиа EXERCISE_CATALOG_MEDIA_MAP; ассеты валидны на диске', () => {
    const ids = listAllInstructionSummaries().map((s) => s.id);
    const fallbackIds = ids.filter((id) => !STRENGTH_EXERCISE_MEDIA_MAP[id]).sort();
    expect(fallbackIds).toEqual(
      [
        'catch_series_ta',
        'clean_segment',
        'clean_shrug',
        'clean_volume_pull',
        'dead_bug_oh',
        'dip_snatch',
        'double_pause_jerk',
        'drop_snatch',
        'front_rack_hold',
        'hang_clean_knee',
        'heaving_balance',
        'high_hang_clean',
        'hip_snatch',
        'jerk_balance',
        'jerk_split_measure',
        'jerk_support',
        'klokov_press',
        'nofeet_snatch',
        'oh_lunge',
        'overhead_hold',
        'pallof_hold',
        'pause_below_knee_pull',
        'pin_press_high',
        'push_jerk_pause',
        'segment_snatch',
        'single_arm_press',
        'slow_pull_snatch',
        'snatch_deadlift',
        'snatch_liftoff',
        'snatch_pause_knee',
        'snatch_push_press',
        'sots_press',
        'split_pause',
        'tall_clean',
        'tall_jerk',
        'tall_snatch',
        'tspine_ext',
        'z_press',
      ].sort(),
    );
    expect(fallbackIds).toHaveLength(38);

    const byKind: Record<string, number> = {};
    for (const id of fallbackIds) {
      const ref = EXERCISE_CATALOG_MEDIA_MAP[id];
      expect(ref, `${id}: нет в EXERCISE_CATALOG_MEDIA_MAP`).toBeTruthy();
      byKind[ref.kind] = (byKind[ref.kind] || 0) + 1;
      if (ref.variant) {
        expect(ref.note, `${id}: variant без note`).toBeTruthy();
        expect(ref.noteEn, `${id}: variant без noteEn`).toBeTruthy();
      }
      if (ref.kind === 'photos') {
        expect(ref.photos?.length, `${id}: должно быть 2 кадра`).toBe(2);
        for (const photoRel of ref.photos || []) {
          const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[photoRel];
          expect(meta, `${id}: нет метаданных ${photoRel}`).toBeTruthy();
          expect(meta.bytes, photoRel).toBeGreaterThan(0);
          expect(meta.sha256, photoRel).toMatch(/^[0-9a-f]{64}$/);
          expect(meta.attribution.length, photoRel).toBeGreaterThan(10);
          const file = path.join(CATALOG_SRC, photoRel);
          expect(fs.existsSync(file), `${id}: нет файла ${photoRel}`).toBe(true);
          expect(fs.statSync(file).size, photoRel).toBe(meta.bytes);
        }
      } else if (ref.kind === 'jefit' || ref.kind === 'oed') {
        expect(ref.image, `${id}: нет image`).toBeTruthy();
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[ref.image!];
        expect(meta, `${id}: нет метаданных ${ref.image}`).toBeTruthy();
        expect(meta.bytes, ref.image!).toBeGreaterThan(0);
        expect(meta.sha256, ref.image!).toMatch(/^[0-9a-f]{64}$/);
        expect(meta.attribution.length, ref.image!).toBeGreaterThan(10);
        const file = path.join(CATALOG_SRC, ref.image!);
        expect(fs.existsSync(file), `${id}: нет файла ${ref.image}`).toBe(true);
        expect(fs.statSync(file).size, ref.image!).toBe(meta.bytes);
      } else {
        expect(ref.video, `${id}: нет video`).toBeTruthy();
        const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[ref.video!];
        expect(meta, `${id}: нет метаданных ${ref.video}`).toBeTruthy();
        expect(meta.bytes, ref.video!).toBeGreaterThan(0);
        expect(meta.sha256, ref.video!).toMatch(/^[0-9a-f]{64}$/);
        expect(meta.attribution.length, ref.video!).toBeGreaterThan(10);
        expect(meta.width, ref.video!).toBeGreaterThan(0);
        expect(meta.height, ref.video!).toBeGreaterThan(0);
        const file = path.join(CATALOG_SRC, ref.video!);
        expect(fs.existsSync(file), `${id}: нет файла ${ref.video}`).toBe(true);
        expect(fs.statSync(file).size, ref.video!).toBe(meta.bytes);
      }
    }
    // 2026-12-27 (волна 7): batwing_row перешёл с talktofit на точный clip (OPEX) → talktofit 12, clip 19.
    // 2026-12-27 (волна 8): nofeet_snatch перешёл с talktofit на точный clip (Семилетов) → talktofit 11, clip 20.
    // 2026-12-27 (волна 9): double_pause_jerk перешёл с talktofit на точный clip (Богачёв) → talktofit 10, clip 21.
    expect(byKind).toEqual({ talktofit: 10, clip: 21, musclewiki: 3, photos: 3, brick: 1 });

    const covered = ids.filter((id) => STRENGTH_EXERCISE_MEDIA_MAP[id] || EXERCISE_CATALOG_MEDIA_MAP[id]);
    expect(covered).toHaveLength(159);
  });

  it('файлы в assets-src существуют: байты/sha256/сигнатуры MP4 и WebP; бандл 183 файла', () => {
    const videoFiles = new Set<string>();
    const posterFiles = new Set<string>();
    for (const r of Object.values(STRENGTH_EXERCISE_MEDIA_MAP)) {
      videoFiles.add(r.video);
      posterFiles.add(r.poster);
    }
    // уникальные видео: 27 namnq + 43 brick + 12 talktofit + 9 clip = 91
    expect(videoFiles.size).toBe(91);
    expect(posterFiles.size).toBe(92);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.deadlift_max.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.deadlift.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.deficit_clean.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.deficit_pull.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.stone_lift.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.atlas_stone_load.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.circus_db_press.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.circus_db_medley.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.keg_toss.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.keg_over_bar.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.keg_toss.video).toBe(STRENGTH_EXERCISE_MEDIA_MAP.keg_load.video);
    expect(STRENGTH_EXERCISE_MEDIA_MAP.squat.video).not.toBe(STRENGTH_EXERCISE_MEDIA_MAP.pause_squat.video);

    const expectedBundle = new Set([...videoFiles, ...posterFiles]);
    expect(EXERCISE_MEDIA_BUNDLE_PATHS.length).toBe(183);
    expect(new Set(EXERCISE_MEDIA_BUNDLE_PATHS)).toEqual(expectedBundle);
    expect(EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT).toBe(91);
    expect(EXERCISE_MEDIA_BUNDLE_POSTER_COUNT).toBe(92);
    expect(Object.keys(EXERCISE_MEDIA_ASSET_METADATA).length).toBe(183);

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
    expect(bundleBytes).toBeLessThan(33 * 1024 * 1024);
    expect(totalBytes).toBeLessThan(33 * 1024 * 1024);
    expect(EXERCISE_MEDIA_PUBLIC_BASE).toBe('/exercise-media');

    const brickVideos = new Set(
      Object.entries(STRENGTH_EXERCISE_MEDIA_MAP)
        .filter(([, r]) => r.kind === 'brick')
        .map(([, r]) => r.video),
    );
    expect(brickVideos.size).toBe(43);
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

  it('talktofit: 19 упр. ← 12 клипов 720×720 (MIT); clip: 13 упр. ← 9 реальных фрагментов 480p+', () => {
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
    expect(clip).toHaveLength(13);
    expect(clip.map(([id]) => id).sort()).toEqual(
      [
        'atlas_stone_load',
        'atlas_stone_over_bar',
        'car_deadlift_18',
        'car_deadlift_side',
        'circus_db_medley',
        'circus_db_press',
        'conan_wheel',
        'keg_load',
        'keg_over_bar',
        'keg_toss',
        'natural_stone_shoulder',
        'stone_lift',
        'truck_pull',
      ].sort(),
    );
    const clipVideos = new Set(clip.map(([, r]) => r.video));
    expect(clipVideos.size).toBe(9);
    for (const rel of clipVideos) {
      const m = EXERCISE_MEDIA_ASSET_METADATA[rel];
      expect(m.kind, rel).toBe('clip');
      expect(m.height, rel).toBeGreaterThanOrEqual(480);
      expect(Math.min(m.width!, m.height!), rel).toBeGreaterThanOrEqual(480);
      expect(m.width! % 2, rel).toBe(0);
      expect(m.height! % 2, rel).toBe(0);
      expect(m.durationSec, rel).toBeGreaterThan(6);
      expect(m.durationSec, rel).toBeLessThan(10);
      expect(m.attribution, rel).toMatch(/^(Rutube|VK Video|Internet Archive):/);
      expect(m.attribution, rel).toContain('реальный фрагмент');
      expect(m.license, rel).toContain('личное использование');
      const p = EXERCISE_MEDIA_ASSET_METADATA[rel.replace(/\.mp4$/, '.webp')];
      expect(Math.max(p.width!, p.height!), rel).toBeGreaterThanOrEqual(470);
      expect(Math.max(p.width!, p.height!), rel).toBeLessThanOrEqual(490);
      const videoAspect = m.width! / m.height!;
      const posterAspect = p.width! / p.height!;
      expect(Math.abs(videoAspect - posterAspect) / posterAspect, rel).toBeLessThanOrEqual(0.02);
      expect(p.attribution, rel).toMatch(/^(Rutube|VK Video|Internet Archive):/);
    }
    // клипы волны 6: бочка (VK Video, WSM 2010, 1280×720), Manhood Stone и Stone Medley (Internet Archive)
    const keg = EXERCISE_MEDIA_ASSET_METADATA['clip/koklyaev_keg_toss_vk.mp4'];
    expect(keg.width).toBe(1280);
    expect(keg.height).toBe(720);
    expect(keg.attribution.startsWith('VK Video:')).toBe(true);
    expect(keg.attribution).toContain('Mikhail Koklyaev');
    expect(keg.durationSec).toBeGreaterThan(8.5);
    expect(keg.durationSec).toBeLessThan(9.5);
    const kegPoster = EXERCISE_MEDIA_ASSET_METADATA['clip/koklyaev_keg_toss_vk.webp'];
    expect(kegPoster.width).toBe(480);
    expect(kegPoster.height).toBe(270);
    const overbar = EXERCISE_MEDIA_ASSET_METADATA['clip/manhood_stone_overbar_ia.mp4'];
    expect(overbar.width).toBe(1280);
    expect(overbar.height).toBe(540);
    expect(overbar.attribution.startsWith('Internet Archive:')).toBe(true);
    expect(overbar.attribution).toContain('Manhood Stone');
    const overbarPoster = EXERCISE_MEDIA_ASSET_METADATA['clip/manhood_stone_overbar_ia.webp'];
    expect(overbarPoster.width).toBe(480);
    expect(overbarPoster.height).toBe(202);
    const shoulder = EXERCISE_MEDIA_ASSET_METADATA['clip/stone_shoulder_asc_ia.mp4'];
    expect(shoulder.width).toBe(960);
    expect(shoulder.height).toBe(540);
    expect(shoulder.attribution.startsWith('Internet Archive:')).toBe(true);
    expect(shoulder.attribution).toContain('Stone Medley');
    const shoulderPoster = EXERCISE_MEDIA_ASSET_METADATA['clip/stone_shoulder_asc_ia.webp'];
    expect(shoulderPoster.width).toBe(480);
    expect(shoulderPoster.height).toBe(270);

    // постеры: 92 = 28 namnq + 43 brick + 12 talktofit + 9 clip
    const posters = Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'poster');
    expect(posters).toHaveLength(92);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'brick')).toHaveLength(43);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'talktofit')).toHaveLength(12);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'clip')).toHaveLength(9);
    expect(Object.entries(EXERCISE_MEDIA_ASSET_METADATA).filter(([, m]) => m.kind === 'namnq')).toHaveLength(27);
  });

  it('clip-платформы: attribution ↔ sourceUrl, лицензии и счётчики по платформам', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8')) as {
      sources: { clip: { license: string; attribution: string } };
      exercises: Record<string, { kind: string; ref: string; video: string }>;
      assets: Record<
        string,
        { kind: string; sourceUrl: string; license: string; attribution: string; sourceRef: string }
      >;
    };
    expect(manifest.sources.clip.license).toContain('Rutube / VK Video / Internet Archive');
    expect(manifest.sources.clip.license).toContain('личное использование');
    expect(manifest.sources.clip.attribution).toContain('sourceUrl');
    const hostPrefix: Array<[RegExp, string]> = [
      [/^https?:\/\/(?:www\.)?rutube\.ru\//, 'Rutube:'],
      [/^https?:\/\/(?:www\.|m\.)?(?:vk\.com|vkvideo\.ru)\//, 'VK Video:'],
      [/^https?:\/\/(?:www\.)?archive\.org\//, 'Internet Archive:'],
    ];
    const clipRefs = new Map<string, string>(); // ref -> platform prefix
    for (const [rel, a] of Object.entries(manifest.assets)) {
      if (!(a.kind === 'clip' || rel.startsWith('clip/'))) continue;
      const platform = hostPrefix.find(([re]) => re.test(a.sourceUrl));
      expect(platform, `${rel}: платформа sourceUrl ${a.sourceUrl}`).toBeTruthy();
      const prefix = platform![1];
      expect(a.attribution.startsWith(prefix), `${rel}: attribution «${a.attribution.slice(0, 40)}»`).toBe(true);
      expect(a.license, rel).toContain('личное использование');
      expect(a.attribution, rel).toContain('реальный фрагмент');
      expect(a.attribution, rel).toContain('без звука');
      expect(a.sourceRef.length, rel).toBeGreaterThan(5);
      if (a.kind === 'clip') clipRefs.set(rel.replace(/^clip\//, '').replace(/\.mp4$/, ''), prefix);
    }
    const byPlatform: Record<string, { clips: number; exercises: number; refs: string[] }> = {};
    for (const [id, e] of Object.entries(manifest.exercises)) {
      if (e.kind !== 'clip') continue;
      const prefix = clipRefs.get(e.ref);
      expect(prefix, `${id}: нет платформы для ref ${e.ref}`).toBeTruthy();
      const bucket = (byPlatform[prefix!] ||= { clips: 0, exercises: 0, refs: [] });
      bucket.exercises++;
      if (!bucket.refs.includes(e.ref)) {
        bucket.refs.push(e.ref);
        bucket.clips++;
      }
    }
    expect(Object.fromEntries(Object.entries(byPlatform).map(([k, v]) => [k, [v.clips, v.exercises]]))).toEqual({
      'Rutube:': [6, 8],
      'VK Video:': [1, 3],
      'Internet Archive:': [2, 2],
    });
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
      else if (meta.kind === 'clip') expect(meta.attribution, rel).toMatch(/^(Rutube|VK Video|Internet Archive):/);
    }
  });
});
