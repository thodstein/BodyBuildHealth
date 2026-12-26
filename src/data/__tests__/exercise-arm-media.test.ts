import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import {
  ARM_EXERCISE_MEDIA_LICENSED_COUNT,
  ARM_EXERCISE_MEDIA_MAP,
  ARM_EXERCISE_MEDIA_SOURCES,
  ARM_EXERCISE_MEDIA_TECH_COUNT,
  ARM_EXERCISE_MEDIA_TOTAL,
  armExerciseMediaFor,
} from '../exercise-arm-media';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const TS_FILE = path.join(ROOT, 'src', 'data', 'exercise-arm-media.ts');

describe('exercise-arm-media: 167/167 корректных демо (20 licensed + 147 tech animation)', () => {
  it('каждое ARM-упражнение имеет запись; счётчики согласованы', () => {
    expect(ARM_EXERCISES.length).toBe(167);
    expect(ARM_EXERCISE_MEDIA_TOTAL).toBe(167);
    expect(Object.keys(ARM_EXERCISE_MEDIA_MAP).length).toBe(167);
    expect(ARM_EXERCISE_MEDIA_LICENSED_COUNT).toBe(20);
    expect(ARM_EXERCISE_MEDIA_TECH_COUNT).toBe(147);
    expect(ARM_EXERCISE_MEDIA_LICENSED_COUNT + ARM_EXERCISE_MEDIA_TECH_COUNT).toBe(167);
    for (const ex of ARM_EXERCISES) {
      const media = armExerciseMediaFor(ex.id);
      expect(media, ex.id).toBeTruthy();
      expect(media!.video.startsWith('/'), ex.id).toBe(true);
      expect(media!.photos).toHaveLength(2);
      expect(media!.ref).toBeTruthy();
      expect(media!.attribution, ex.id).toBeTruthy();
      expect(media!.license, ex.id).toBeTruthy();
      expect(media!.variant, ex.id).toBe(false);
      expect(media!.exact, ex.id).toBe(true);
      if (media!.sourceType === 'tech_animation') {
        expect(media!.video, ex.id).toBe(`/exercise-arm-media/tech/${ex.id}.mp4`);
        expect(media!.photos, ex.id).toEqual([
          `/exercise-arm-media/tech/${ex.id}-0.webp`,
          `/exercise-arm-media/tech/${ex.id}-1.webp`,
        ]);
        expect(media!.kind, ex.id).toBe('tech');
        expect(media!.note, ex.id).toMatch(/не видео-съёмка/);
        expect(media!.noteEn, ex.id).toMatch(/not live footage/);
      } else {
        expect(media!.video.startsWith('/exercise-catalog-media/'), ex.id).toBe(true);
        expect(media!.kind).not.toBe('tech');
        expect(
          media!.photos.every((p) => p.startsWith('/exercise-arm-media/posters/')),
          ex.id,
        ).toBe(true);
      }
    }
    expect(armExerciseMediaFor('nope_missing')).toBeNull();
    expect(armExerciseMediaFor(null)).toBeNull();
  });

  it('ни одного «вариантного» чужого ролика: все 167 — либо точное лицензированное демо, либо своя анимация', () => {
    for (const [id, media] of Object.entries(ARM_EXERCISE_MEDIA_MAP)) {
      expect(['licensed', 'tech_animation']).toContain(media.sourceType);
      expect(media.variant, id).toBe(false);
      expect(media.exact, id).toBe(true);
    }
    const licensed = Object.values(ARM_EXERCISE_MEDIA_MAP).filter((m) => m.sourceType === 'licensed');
    const tech = Object.values(ARM_EXERCISE_MEDIA_MAP).filter((m) => m.sourceType === 'tech_animation');
    expect(licensed.length).toBe(20);
    expect(tech.length).toBe(147);
  });

  it('все видео и постеры существуют локально; внешних URL в TS нет', () => {
    for (const [id, media] of Object.entries(ARM_EXERCISE_MEDIA_MAP)) {
      const videoAbs = path.join(ROOT, 'public', ...media.video.replace(/^\//, '').split('/'));
      expect(fs.existsSync(videoAbs), `${id}: ${media.video}`).toBe(true);
      expect(fs.statSync(videoAbs).size).toBeGreaterThan(2000);
      for (const p of media.photos) {
        const abs = path.join(ROOT, 'public', ...p.replace(/^\//, '').split('/'));
        expect(fs.existsSync(abs), `${id}: ${p}`).toBe(true);
        expect(fs.statSync(abs).size).toBeGreaterThan(500);
      }
    }
    const ts = fs.readFileSync(TS_FILE, 'utf8');
    expect(ts).not.toMatch(/https?:\/\//i);
    expect(ts).toContain('ARM_EXERCISE_MEDIA_MAP');
    expect(ts).not.toMatch(/__proto__/);
  });

  it('источники licensed: лицензия/атрибуция заполнены и видео из каталога существует', () => {
    const entries = Object.entries(ARM_EXERCISE_MEDIA_SOURCES);
    expect(entries.length).toBeGreaterThan(0);
    for (const [cid, src] of entries) {
      expect(src.attribution, cid).toBeTruthy();
      expect(src.license, cid).toBeTruthy();
      expect(src.kind, cid).not.toBe('photos');
      expect(src.video.startsWith('/exercise-catalog-media/'), cid).toBe(true);
      const abs = path.join(ROOT, 'public', ...src.video.replace(/^\//, '').split('/'));
      expect(fs.existsSync(abs), cid).toBe(true);
    }
  });
});
