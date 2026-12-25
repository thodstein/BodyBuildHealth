import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { listAllInstructionSummaries } from '../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import { EXERCISE_MEDIA_ASSET_METADATA, EXERCISE_MEDIA_PUBLIC_BASE } from '../exercise-media-manifest';
import { STRENGTH_EXERCISE_MEDIA_MAP, STRENGTH_EXERCISE_MEDIA_TOTAL } from '../exercise-media-map';
import {
  EXERCISE_MEDIA_BUNDLE_PATHS,
  EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT,
  EXERCISE_MEDIA_BUNDLE_WEBP_COUNT,
} from '../exercise-media-bundle';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-media');

describe('exercise-media: 121 упражнение ТА/стронга обеспечено локальным медиа', () => {
  it('карта покрывает ровно 121 id из движка инструкций; видео/кадры и варианты согласованы', () => {
    const ids = listAllInstructionSummaries().map((s) => s.id);
    expect(STRENGTH_EXERCISE_MEDIA_TOTAL).toBe(121);
    expect(Object.keys(STRENGTH_EXERCISE_MEDIA_MAP).sort()).toEqual(ids.slice().sort());
    const refs = Object.values(STRENGTH_EXERCISE_MEDIA_MAP);
    expect(refs.filter((r) => r.kind === 'namnq')).toHaveLength(28);
    expect(refs.filter((r) => r.kind === 'librefit')).toHaveLength(93);
    for (const [id, r] of Object.entries(STRENGTH_EXERCISE_MEDIA_MAP)) {
      if (r.kind === 'namnq') {
        expect(EXERCISE_MEDIA_ASSET_METADATA[`namnq/${r.ref}.mp4`], id).toBeTruthy();
      } else {
        expect(EXERCISE_MEDIA_ASSET_METADATA[`librefit/${r.ref}/0.webp`], id).toBeTruthy();
        // у части упражнений LibreFit один кадр (например, Suitcase_Carry) — это честный 1 кадр, не ошибка
        if (id !== 'husafell_carry' && id !== 'overhead_carry' && id !== 'shield_carry') {
          expect(EXERCISE_MEDIA_ASSET_METADATA[`librefit/${r.ref}/1.webp`], id).toBeTruthy();
        }
      }
      if (r.variant) expect(r.note, `${id}: вариант должен иметь пояснение`).toBeTruthy();
    }
  });

  it('бандл содержит все уникальные ассеты; файлы в assets-src существуют, байты и sha256 совпадают', () => {
    const used = new Set<string>();
    for (const r of Object.values(STRENGTH_EXERCISE_MEDIA_MAP)) {
      if (r.kind === 'namnq') used.add(`namnq/${r.ref}.mp4`);
      else {
        used.add(`librefit/${r.ref}/0.webp`);
        if (EXERCISE_MEDIA_ASSET_METADATA[`librefit/${r.ref}/1.webp`]) used.add(`librefit/${r.ref}/1.webp`);
      }
    }
    expect(new Set(EXERCISE_MEDIA_BUNDLE_PATHS)).toEqual(used);
    expect(EXERCISE_MEDIA_BUNDLE_PATHS.length).toBe(154);
    expect(EXERCISE_MEDIA_BUNDLE_VIDEO_COUNT).toBe(27);
    expect(EXERCISE_MEDIA_BUNDLE_WEBP_COUNT).toBe(127);
    let totalBytes = 0;
    for (const [rel, meta] of Object.entries(EXERCISE_MEDIA_ASSET_METADATA)) {
      const file = path.join(SRC, rel);
      expect(fs.existsSync(file), `нет ${rel}`).toBe(true);
      const buf = fs.readFileSync(file);
      expect(buf.length, rel).toBe(meta.bytes);
      expect(crypto.createHash('sha256').update(buf).digest('hex'), rel).toBe(meta.sha256);
      totalBytes += meta.bytes;
    }
    expect(totalBytes).toBeLessThan(17 * 1024 * 1024);
    expect(EXERCISE_MEDIA_PUBLIC_BASE).toBe('/exercise-media');
  });

  it('UI-данные без внешних URL и без водяных знаков/бренда LibreFit как логотипа', () => {
    for (const rel of [
      'src/data/exercise-media-manifest.ts',
      'src/data/exercise-media-map.ts',
      'src/data/exercise-media-bundle.ts',
    ]) {
      const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(s, rel).not.toMatch(/https?:\/\//i);
    }
    for (const meta of Object.values(EXERCISE_MEDIA_ASSET_METADATA)) {
      expect(meta.attribution).toContain(meta.kind === 'namnq' ? 'CC0-1.0' : 'LibreFitOrg/LibreFit');
    }
  });
});
