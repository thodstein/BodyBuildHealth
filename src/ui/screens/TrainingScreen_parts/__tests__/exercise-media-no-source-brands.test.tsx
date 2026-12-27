import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { EXERCISE_CATALOG_MEDIA_MAP } from '../../../../data/exercise-catalog-media';
import { STRENGTH_EXERCISE_MEDIA_MAP } from '../../../../data/exercise-media-map';
import { ARM_EXERCISE_MEDIA_MAP } from '../../../../data/exercise-arm-media';
import { setLocale } from '../../../../data/interactions-labels';
import { ExerciseMedia as CatalogExerciseMedia } from '../ExerciseMedia';
import { ExerciseMedia as StrengthExerciseMedia } from '../../strength-sport/ExerciseMedia';
import { ArmExerciseMedia } from '../arm-exercise-media';

/**
 * В видимом UI и в отображаемых note-полях не должно быть названий источников/платформ/лицензий.
 * Проверяем: (1) все note/noteEn в трёх картах медиа; (2) textContent + aria-label/alt/title
 * отрендеренных компонентов по одному упражнению каждого вида (RU и EN).
 */
const SOURCE_BRAND_RE =
  /TalkToFit|Brick|brickgym|MuscleWiki|wger|Goulart|namnq|CC0|CC BY|\bMIT\b|LibreFit|JEFIT|Open Exercises|Rutube|VK Video|Internet Archive|Bilibili|Odysee|watermark|лиценз|licensed|gym3d|BodyParts3D|HuBMAP|MakeHuman|Open Anatomy|guilhermegobbo|BODYBUILDING-POSES-DETECTION/i;

type NoteFields = { note?: string; noteEn?: string };

beforeEach(() => {
  cleanup();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

function visibleStrings(container: HTMLElement): string[] {
  const out: string[] = [container.textContent || ''];
  for (const el of Array.from(container.querySelectorAll('[aria-label],[alt],[title]'))) {
    for (const attr of ['aria-label', 'alt', 'title']) {
      const v = el.getAttribute(attr);
      if (v) out.push(v);
    }
  }
  return out;
}

describe('Медиа-подписи без названий источников и лицензий', () => {
  it('note/noteEn в картах каталога, силы и ARM не содержат брендов/платформ/лицензий', () => {
    const maps: Array<[string, Record<string, unknown>]> = [
      ['catalog', EXERCISE_CATALOG_MEDIA_MAP as unknown as Record<string, unknown>],
      ['strength', STRENGTH_EXERCISE_MEDIA_MAP as unknown as Record<string, unknown>],
      ['arm', ARM_EXERCISE_MEDIA_MAP as unknown as Record<string, unknown>],
    ];
    for (const [mapName, map] of maps) {
      for (const [id, raw] of Object.entries(map)) {
        const ref = raw as NoteFields;
        for (const key of ['note', 'noteEn'] as const) {
          const text = ref[key];
          if (typeof text === 'string' && text.length > 0) {
            expect(text, `${mapName}.${id}.${key}`).not.toMatch(SOURCE_BRAND_RE);
          }
        }
      }
    }
  });

  it('карточка каталога: textContent/aria-label/alt/title без источников — все виды, RU и EN', () => {
    const byKind = new Map<string, string>();
    for (const [id, ref] of Object.entries(EXERCISE_CATALOG_MEDIA_MAP)) {
      if (!byKind.has(ref.kind)) byKind.set(ref.kind, id);
    }
    expect(byKind.size).toBeGreaterThanOrEqual(7);
    const ids = Array.from(byKind.values());
    for (const locale of ['ru', 'en'] as const) {
      setLocale(locale);
      for (const id of ids) {
        const { container } = render(<CatalogExerciseMedia exerciseId={id} exerciseName={id} />);
        for (const s of visibleStrings(container)) {
          expect(s, `catalog ${id} (${locale})`).not.toMatch(SOURCE_BRAND_RE);
        }
        cleanup();
      }
    }
  });

  it('карточка силового каталога: textContent/aria-label/alt/title без источников — все виды, RU и EN', () => {
    const byKind = new Map<string, string>();
    for (const [id, ref] of Object.entries(STRENGTH_EXERCISE_MEDIA_MAP)) {
      const kind = (ref as { kind: string }).kind;
      if (!byKind.has(kind)) byKind.set(kind, id);
    }
    expect(Array.from(byKind.keys()).sort()).toEqual(['brick', 'clip', 'namnq', 'talktofit']);
    const ids = Array.from(byKind.values());
    for (const locale of ['ru', 'en'] as const) {
      setLocale(locale);
      for (const id of ids) {
        const { container } = render(<StrengthExerciseMedia exerciseId={id} exerciseName={id} />);
        for (const s of visibleStrings(container)) {
          expect(s, `strength ${id} (${locale})`).not.toMatch(SOURCE_BRAND_RE);
        }
        cleanup();
      }
    }
  });

  it('ARM-карточка: 3D-анимация / видео-демонстрация / схема — без источников, RU и EN', () => {
    for (const locale of ['ru', 'en'] as const) {
      setLocale(locale);
      for (const id of ['wrist_curl_bb', 'wrist_curl_db', 'rolling_thunder']) {
        const { container } = render(<ArmExerciseMedia exerciseId={id} />);
        for (const s of visibleStrings(container)) {
          expect(s, `arm ${id} (${locale})`).not.toMatch(SOURCE_BRAND_RE);
        }
        cleanup();
      }
    }
  });
});
