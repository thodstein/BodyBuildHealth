/**
 * arm-exercise-guide.test.ts — полный гайд по 167 ARM-упражнениям (RU/EN):
 * покрытие, непустые поля, отсутствие raw enum/id/заглушек, отсутствие
 * кириллицы в EN, специфичность, видео-описание (20 licensed / 147 tech),
 * сохранение PMID/DOI, RU-дефолт и детерминизм.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { setLocale } from '../../../data/interactions-labels';
import { armExerciseTargetMuscle } from '../arm-exercises-en';
import { armExerciseWhy } from '../arm-exercise-why';
import { ARM_EXERCISE_MEDIA_MAP, isArm3dDemoKind } from '../../../data/exercise-arm-media';
import {
  armExerciseGuide,
  armExerciseGuideIds,
  armLicensedDemoLabels,
  type ArmExerciseGuide,
  type ArmExerciseGuideVideo,
} from '../arm-exercise-guide';

const CYR_RE = /[А-Яа-яЁё]/;
const PLACEHOLDER_RE = /TODO|FIXME|TBD|\bundefined\b|\bnull\b|\[object Object\]/;
const RAW_SNAKE_RE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;
const RAW_ENUM_TOKENS = [
  'cup_iso',
  'grip_support',
  'wrist_curl',
  'side_press',
  'grip_tool',
  'jointStress',
  'fatigueCost',
  'project_method',
];
const SENTENCE_RE = /[.!?](?=\s|$)/g;

const LICENSED_IDS = [
  'wrist_curl_bb',
  'wrist_curl_db',
  'wrist_ext_bb',
  'incline_curl_db',
  'preacher_hammer',
  'hammer_rope_cable',
  'reverse_curl_cable',
  'wrist_ext_db',
  'bodyweight_dead_hang',
  'hammer_cross_body_db',
  'biceps_curl_barbell',
  'biceps_curl_cable',
  'biceps_curl_band',
  'concentration_curl_db',
  'shoulder_er_cable_90',
  'shoulder_face_pull_band',
  'pallof_press_cable',
  'hanging_knee_raise',
  'legs_anchor_goblet_squat',
  'legs_anchor_deadlift_barbell',
].sort();

function sentenceCount(text: string): number {
  return (text.match(SENTENCE_RE) || []).length;
}

function guideStrings(g: ArmExerciseGuide): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const add = (label: string, value: unknown) => out.push([label, String(value ?? '')]);
  add('name', g.name);
  add('summary', g.summary);
  add('equipmentLabel', g.equipmentLabel);
  add('difficultyLabel', g.difficultyLabel);
  add('movementLabel', g.movementLabel);
  add('setup', g.setup);
  add('breathing', g.breathing);
  add('tempo', g.tempo);
  add('rest', g.rest);
  add('progression', g.progression);
  add('regression', g.regression);
  add('evidence', g.evidence);
  g.targetMuscles.forEach((s, i) => add(`targetMuscles[${i}]`, s));
  g.executionSteps.forEach((s, i) => add(`executionSteps[${i}]`, s));
  g.cues.forEach((s, i) => add(`cues[${i}]`, s));
  g.mistakes.forEach((s, i) => add(`mistakes[${i}]`, s));
  g.safety.forEach((s, i) => add(`safety[${i}]`, s));
  g.alternatives.forEach((s, i) => add(`alternatives[${i}]`, s));
  g.sources.forEach((s, i) => add(`sources[${i}]`, s));
  const v: ArmExerciseGuideVideo = g.video;
  add('video.title', v.title);
  add('video.description', v.description);
  add('video.disclaimer', v.disclaimer);
  v.chapters.forEach((c, i) => {
    add(`video.chapters[${i}].label`, c.label);
    add(`video.chapters[${i}].text`, c.text);
  });
  v.whatToWatch.forEach((s, i) => add(`video.whatToWatch[${i}]`, s));
  return out;
}

afterEach(() => {
  setLocale('ru');
});

describe('armExerciseGuide: покрытие 167/167 и RU-дефолт', () => {
  it('все 167 id каталога имеют гайд в RU и EN; неизвестный id — null', () => {
    expect(ARM_EXERCISES).toHaveLength(167);
    const catalogIds = ARM_EXERCISES.map((e) => e.id);
    const guideIds = armExerciseGuideIds();
    expect(guideIds).toHaveLength(167);
    expect([...guideIds].sort()).toEqual([...catalogIds].sort());

    for (const id of catalogIds) {
      for (const loc of ['ru', 'en'] as const) {
        const g = armExerciseGuide(id, loc);
        expect(g, `${id}:${loc}`).not.toBeNull();
        expect(g!.id, `${id}:${loc}`).toBe(id);
        expect(g!.name.trim().length, `${id}:${loc}:name`).toBeGreaterThan(0);
      }
    }
    expect(armExerciseGuide('unknown_id_xyz')).toBeNull();
    expect(armExerciseGuide('')).toBeNull();
    expect(armExerciseGuide('unknown_id_xyz', 'en')).toBeNull();
  });

  it('RU-дефолт: без locale возвращается RU даже при locale=en приложения', () => {
    const byDefault = armExerciseGuide('rolling_thunder');
    expect(byDefault).toEqual(armExerciseGuide('rolling_thunder', 'ru'));
    expect(byDefault!.name).toBe('Rolling Thunder (вращающаяся ручка)');
    expect(armExerciseGuide('rolling_thunder', 'en')!.name).toBe('Rolling Thunder (rotating handle)');

    setLocale('en');
    try {
      expect(armExerciseGuide('rolling_thunder')).toEqual(byDefault);
      expect(armExerciseGuide('wrist_curl_bb')!.name).toBe('Сгибание кисти со штангой');
    } finally {
      setLocale('ru');
    }
  });

  it('детерминизм: повторный вызов даёт те же поля', () => {
    for (const loc of ['ru', 'en'] as const) {
      for (const id of ['wrist_curl_bb', 'hook_hold_iso', 'coc_no3', 'legs_anchor_goblet_squat']) {
        expect(armExerciseGuide(id, loc)).toEqual(armExerciseGuide(id, loc));
      }
    }
  });
});

describe('armExerciseGuide: полнота, формат и честность всех полей (RU/EN)', () => {
  it('все поля и массивы непустые, длины в границах, summary 2–3 предложения, video.description ≥2', () => {
    for (const ex of ARM_EXERCISES) {
      for (const loc of ['ru', 'en'] as const) {
        const g = armExerciseGuide(ex.id, loc)!;
        const tag = `${ex.id}:${loc}`;
        const single = [
          g.name,
          g.summary,
          g.equipmentLabel,
          g.difficultyLabel,
          g.movementLabel,
          g.setup,
          g.breathing,
          g.tempo,
          g.rest,
          g.progression,
          g.regression,
          g.evidence,
          g.video.title,
          g.video.description,
          g.video.disclaimer,
        ];
        for (const field of single) {
          expect(field.trim().length, tag).toBeGreaterThan(0);
        }
        expect(g.targetMuscles.length, `${tag}:targetMuscles`).toBeGreaterThanOrEqual(2);
        expect(g.executionSteps.length, `${tag}:steps`).toBeGreaterThanOrEqual(3);
        expect(g.executionSteps.length, `${tag}:steps`).toBeLessThanOrEqual(5);
        expect(g.cues.length, `${tag}:cues`).toBeGreaterThanOrEqual(3);
        expect(g.cues.length, `${tag}:cues`).toBeLessThanOrEqual(5);
        expect(g.mistakes.length, `${tag}:mistakes`).toBeGreaterThanOrEqual(2);
        expect(g.mistakes.length, `${tag}:mistakes`).toBeLessThanOrEqual(4);
        expect(g.safety.length, `${tag}:safety`).toBeGreaterThanOrEqual(2);
        expect(g.safety.length, `${tag}:safety`).toBeLessThanOrEqual(4);
        expect(g.alternatives.length, `${tag}:alternatives`).toBeGreaterThanOrEqual(3);
        expect(g.alternatives.length, `${tag}:alternatives`).toBeLessThanOrEqual(5);
        expect(g.sources.length, `${tag}:sources`).toBeGreaterThanOrEqual(1);
        expect(g.video.chapters.length, `${tag}:chapters`).toBeGreaterThanOrEqual(3);
        expect(g.video.chapters.length, `${tag}:chapters`).toBeLessThanOrEqual(4);
        expect(g.video.whatToWatch.length, `${tag}:whatToWatch`).toBeGreaterThanOrEqual(2);
        expect(g.video.whatToWatch.length, `${tag}:whatToWatch`).toBeLessThanOrEqual(4);

        for (const listName of [
          'targetMuscles',
          'executionSteps',
          'cues',
          'mistakes',
          'safety',
          'alternatives',
          'sources',
        ] as const) {
          for (const item of g[listName]) {
            expect(item.trim().length, `${tag}:${listName}:item`).toBeGreaterThan(0);
            expect(PLACEHOLDER_RE.test(item), `${tag}:${listName}:placeholder`).toBe(false);
            expect(RAW_SNAKE_RE.test(item), `${tag}:${listName}:raw token`).toBe(false);
            if (loc === 'en') expect(CYR_RE.test(item), `${tag}:${listName}:cyrillic`).toBe(false);
          }
          expect(new Set(g[listName]).size, `${tag}:${listName}:unique`).toBe(g[listName].length);
        }
        for (const chapter of g.video.chapters) {
          expect(chapter.label.trim().length, `${tag}:chapter.label`).toBeGreaterThan(0);
          expect(chapter.text.trim().length, `${tag}:chapter.text`).toBeGreaterThan(0);
        }
        expect(
          g.video.whatToWatch.every((s) => s.trim().length > 0),
          `${tag}:whatToWatch`,
        ).toBe(true);

        expect(sentenceCount(g.summary), `${tag}:summary sentences`).toBeGreaterThanOrEqual(2);
        expect(sentenceCount(g.summary), `${tag}:summary sentences`).toBeLessThanOrEqual(3);
        expect(sentenceCount(g.video.description), `${tag}:video description sentences`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('нет raw enum/id, заглушек и кириллицы в EN во всех пользовательских строках', () => {
    for (const ex of ARM_EXERCISES) {
      for (const loc of ['ru', 'en'] as const) {
        const g = armExerciseGuide(ex.id, loc)!;
        for (const [label, value] of guideStrings(g)) {
          const tag = `${ex.id}:${loc}:${label}`;
          expect(PLACEHOLDER_RE.test(value), tag).toBe(false);
          expect(RAW_SNAKE_RE.test(value), `${tag}: raw snake token`).toBe(false);
          for (const token of RAW_ENUM_TOKENS) {
            expect(value.includes(token), `${tag}: raw token ${token}`).toBe(false);
          }
          if (loc === 'en') expect(CYR_RE.test(value), `${tag}: cyrillic in EN`).toBe(false);
        }
        if (loc === 'en') {
          expect(CYR_RE.test(JSON.stringify(g)), `${ex.id}: EN guide has cyrillic anywhere`).toBe(false);
        }
      }
    }
  });

  it('безопасность: правило «острая/стойкая боль → стоп/врач» и юниоры под наблюдением', () => {
    for (const ex of ARM_EXERCISES) {
      const ru = armExerciseGuide(ex.id, 'ru')!;
      const en = armExerciseGuide(ex.id, 'en')!;
      const ruSafety = ru.safety.join(' ');
      const enSafety = en.safety.join(' ');
      expect(/бол/i.test(ruSafety), `${ex.id}: RU pain rule`).toBe(true);
      expect(/врач/i.test(ruSafety), `${ex.id}: RU doctor rule`).toBe(true);
      expect(/юниор|подрост/i.test(ruSafety), `${ex.id}: RU juniors rule`).toBe(true);
      expect(/pain/i.test(enSafety), `${ex.id}: EN pain rule`).toBe(true);
      expect(/doctor/i.test(enSafety), `${ex.id}: EN doctor rule`).toBe(true);
      expect(/junior|teen/i.test(enSafety), `${ex.id}: EN juniors rule`).toBe(true);
    }
    const high = armExerciseGuide('side_press_cable', 'ru')!;
    expect(high.safety.join(' ')).toContain('10%');
    expect(high.safety.join(' ')).toContain('RIR');
    expect(armExerciseGuide('side_press_cable', 'en')!.safety.join(' ')).toMatch(/10%/);
  });

  it('evidence/sources: PMID/DOI сохранены из why-слоя, без новых фактов', () => {
    const cited: Array<[string, string[]]> = [
      ['supination_cable', ['PMID 42741895', 'doi:10.3390/app16020713']],
      ['supination_hammer', ['PMID 42741895', 'doi:10.3390/app16020713']],
      ['hook_drag_cable', ['PMID 42741895', 'doi:10.3390/app16020713']],
      ['scott_hook_curl', ['PMID 42741895', 'doi:10.3390/app16020713']],
      ['hook_hold_iso', ['PMID 42741895', 'doi:10.3390/app16020713']],
      ['sup_high_strap', ['PMID 42741895', 'doi:10.3390/app16020713']],
      ['incline_curl_db', ['PMID 37559762']],
      ['preacher_curl_db', ['PMID 37559762']],
      ['side_press_cable', ['PMID 42204597']],
      ['side_belt_table', ['PMID 42204597']],
      ['internal_rotation_band', ['PMID 41696553', 'PMID 43091336']],
      ['external_rotation_band', ['PMID 41696553', 'PMID 43091336']],
    ];
    for (const [id, refs] of cited) {
      for (const loc of ['ru', 'en'] as const) {
        const g = armExerciseGuide(id, loc)!;
        const joined = g.sources.join(' ');
        for (const ref of refs) expect(joined, `${id}:${loc}:${ref}`).toContain(ref);
        expect(g.evidence, `${id}:${loc}:evidence`).toContain('PMID/DOI');
        const why = armExerciseWhy(id, loc)!;
        expect(joined).toContain(why.source);
      }
    }
    for (const ex of ARM_EXERCISES) {
      for (const loc of ['ru', 'en'] as const) {
        const g = armExerciseGuide(ex.id, loc)!;
        expect(g.sources.join(' ')).not.toMatch(PLACEHOLDER_RE);
        expect(g.evidence.trim().length).toBeGreaterThan(0);
        expect(g.evidence).toContain(loc === 'ru' ? 'не медицинская норма' : 'not a medical norm');
      }
    }
  });

  it('специфичность: summary/шаги/цель включают имя, вектор/снаряд; 167 уникальных summary', () => {
    for (const loc of ['ru', 'en'] as const) {
      const summaries = new Set<string>();
      for (const ex of ARM_EXERCISES) {
        const g = armExerciseGuide(ex.id, loc)!;
        const tag = `${ex.id}:${loc}`;
        expect(g.summary.includes(g.name), `${tag}: summary has name`).toBe(true);
        expect(g.executionSteps.join(' ').includes(g.name), `${tag}: steps have name`).toBe(true);
        expect(g.video.title.includes(g.name), `${tag}: video title has name`).toBe(true);
        expect(g.targetMuscles[0], `${tag}: first target muscle`).toBe(armExerciseTargetMuscle(ex.id, loc));
        expect(g.alternatives.includes(g.name), `${tag}: self in alternatives`).toBe(false);
        expect(g.alternatives.length, `${tag}: alternatives`).toBeGreaterThanOrEqual(3);
        summaries.add(g.summary);
      }
      expect(summaries.size, `${loc}: unique summaries`).toBe(167);
    }
    const rt = armExerciseGuide('rolling_thunder', 'ru')!;
    expect(rt.equipmentLabel).toContain('Rolling Thunder');
    expect(rt.executionSteps.join(' ')).toMatch(/60\s?мм|60 мм/);
    expect(rt.cues.join(' ')).toContain('DOH');
  });
});

describe('armExerciseGuide: ручной сэмпл 8 упражнений по семействам (RU/EN)', () => {
  it('смысл, направление и снаряд совпадают с каталогом', () => {
    const checks: Array<[string, string, RegExp[]]> = [
      ['rolling_thunder', 'ru', [/вращающ/i, /60/, /без лямок/i, /хват/i]],
      ['rolling_thunder', 'en', [/rotating/i, /60/, /no straps/i, /grip/i]],
      ['hook_table_drag_band', 'ru', [/резин/i, /супинац/i, /бедр/i, /опор/i]],
      ['hook_table_drag_band', 'en', [/band/i, /supinat/i, /hip/i, /support/i]],
      ['side_press_cable', 'ru', [/подушк/i, /перпендикуляр/i, /медленн/i, /плеч/i]],
      ['side_press_cable', 'en', [/pad/i, /perpendicular/i, /slow/i, /shoulder/i]],
      ['plate_pinch_hold', 'ru', [/блин/i, /гладк/i, /удержан/i, /щип/i]],
      ['plate_pinch_hold', 'en', [/plate/i, /smooth/i, /hold/i, /pinch/i]],
      ['coc_gripper', 'ru', [/эспандер/i, /ручк/i, /сжат/i]],
      ['coc_gripper', 'en', [/gripper/i, /handle/i, /squeez/i]],
      ['pronation_sledge', 'ru', [/кувалд/i, /микро/i, /пронац/i, /фиксац/i]],
      ['pronation_sledge', 'en', [/sledgehammer/i, /micro/i, /pronat/i]],
      ['hook_hold_iso', 'ru', [/резин/i, /супинац/i, /бедр/i, /удержан/i]],
      ['hook_hold_iso', 'en', [/band/i, /supinat/i, /hip/i, /hold/i]],
      ['legs_anchor_goblet_squat', 'ru', [/гир/i, /присед/i, /груд/i, /нейтральн/i]],
      ['legs_anchor_goblet_squat', 'en', [/kettlebell/i, /squat/i, /chest/i, /neutral/i]],
    ];
    for (const [id, loc, patterns] of checks) {
      const g = armExerciseGuide(id, loc as 'ru' | 'en')!;
      const hay = [
        g.summary,
        g.setup,
        g.executionSteps.join(' '),
        g.video.description,
        g.video.chapters.map((c) => c.text).join(' '),
      ].join(' ');
      for (const re of patterns) {
        expect(re.test(hay), `${id}:${loc}: ${re}`).toBe(true);
      }
    }
    expect(armExerciseGuide('plate_pinch_hold', 'ru')!.equipmentLabel).toMatch(/блин/i);
    expect(armExerciseGuide('coc_gripper', 'ru')!.equipmentLabel).toMatch(/эспандер/i);
    expect(armExerciseGuide('pronation_sledge', 'ru')!.equipmentLabel).toMatch(/кувалд/i);
    expect(armExerciseGuide('legs_anchor_goblet_squat', 'ru')!.video.kind).toBe('licensed');
    expect(armExerciseGuide('rolling_thunder', 'ru')!.video.kind).toBe('tech_animation');
  });
});

describe('armExerciseGuide: видео-описание (20 демо-роликов / 147 анимаций-схем)', () => {
  it('kind: ровно 20 licensed (exact) и 147 tech_animation в RU и EN', () => {
    for (const loc of ['ru', 'en'] as const) {
      const licensed = ARM_EXERCISES.map((e) => e.id)
        .filter((id) => armExerciseGuide(id, loc)!.video.kind === 'licensed')
        .sort();
      const tech = ARM_EXERCISES.map((e) => e.id).filter(
        (id) => armExerciseGuide(id, loc)!.video.kind === 'tech_animation',
      );
      expect(licensed).toEqual(LICENSED_IDS);
      expect(licensed).toHaveLength(20);
      expect(tech).toHaveLength(147);
    }
  });

  it('tech_animation: честная схема 640×640/24 fps/3.0 c, фазы, дисклеймер «не видео-съёмка / не норматив»', () => {
    const techIds = ARM_EXERCISES.map((e) => e.id).filter(
      (id) => armExerciseGuide(id, 'ru')!.video.kind === 'tech_animation',
    );
    expect(techIds).toHaveLength(147);
    const ruLabels = ['Исходное положение', 'Рабочая фаза', 'Фиксация / пик', 'Возврат'];
    const enLabels = ['Starting position', 'Working phase', 'Lock / peak', 'Return'];
    for (const id of techIds) {
      const ru = armExerciseGuide(id, 'ru')!;
      const en = armExerciseGuide(id, 'en')!;
      expect(ru.video.chapters.map((c) => c.label)).toEqual(ruLabels);
      expect(en.video.chapters.map((c) => c.label)).toEqual(enLabels);
      expect(ru.video.title).toContain('Техническая анимация-схема');
      expect(en.video.title).toContain('Technical animation scheme');
      expect(ru.video.description).toContain('640×640');
      expect(ru.video.description).toContain('24 fps');
      expect(ru.video.description).toContain('3.0 с');
      expect(ru.video.description).toContain('Исходное → Движение → Фиксация');
      expect(ru.video.description).toContain(ru.name);
      expect(en.video.description).toContain('640×640');
      expect(en.video.description).toContain('24 fps');
      expect(en.video.description).toContain('3.0 s');
      expect(en.video.description).toContain('Start → Movement → Lock');
      expect(en.video.description).toContain(en.name);
      expect(ru.video.disclaimer).toContain('не видео-съёмка');
      expect(ru.video.disclaimer).toContain('не норматив');
      expect(en.video.disclaimer).toContain('not video footage');
      expect(en.video.disclaimer).toContain('not a norm');
      expect(ru.video.disclaimer).toMatch(/не медицинская рекомендация|не индивидуальная техника/i);
      expect(en.video.disclaimer).toMatch(/not individual coaching or medical advice/i);
      expect(ru.video.whatToWatch[0]).toContain(ru.name);
      expect(en.video.whatToWatch[0]).toContain(en.name);
    }
  });

  it('licensed: описание видео-демонстрации со снарядом и именем, без выдуманных отличий ролика', () => {
    for (const id of LICENSED_IDS) {
      const ru = armExerciseGuide(id, 'ru')!;
      const en = armExerciseGuide(id, 'en')!;
      expect(ru.video.kind).toBe('licensed');
      expect(en.video.kind).toBe('licensed');
      expect(ru.video.title).toMatch(/Видео-демонстрация|3D-анимация упражнения/);
      expect(en.video.title).toMatch(/Video demonstration|3D exercise animation/);
      expect(ru.video.title).toContain(ru.name);
      expect(en.video.title).toContain(en.name);
      expect(ru.video.description).toMatch(/Видео-демонстрация|3D-анимация упражнения/);
      expect(ru.video.description).toContain(ru.name);
      expect(en.video.description).toMatch(/Video demonstration|3D exercise animation/i);
      expect(en.video.description).toContain(en.name);
      expect(ru.video.chapters.map((c) => c.label)).toEqual([
        'Исходное положение',
        'Рабочая фаза',
        'Фиксация / пик',
        'Возврат',
      ]);
      expect(en.video.chapters.map((c) => c.label)).toEqual([
        'Starting position',
        'Working phase',
        'Lock / peak',
        'Return',
      ]);
      expect(ru.video.disclaimer).toMatch(/не индивидуальная техника и не медицинская рекомендация/i);
      expect(ru.video.disclaimer).not.toContain('не видео-съёмка');
      expect(en.video.disclaimer).toMatch(/not individual coaching or medical advice/i);
      expect(en.video.disclaimer).not.toContain('not video footage');
      expect(ru.video.whatToWatch.length).toBeGreaterThanOrEqual(2);
      expect(en.video.whatToWatch.length).toBeGreaterThanOrEqual(2);
      expect(`${ru.video.title} ${ru.video.description} ${ru.video.disclaimer}`).not.toMatch(
        /TalkToFit|namnq|\bMIT\b|CC0|лиценз|licensed|AI-синтет/i,
      );
      expect(`${en.video.title} ${en.video.description} ${en.video.disclaimer}`).not.toMatch(
        /TalkToFit|namnq|\bMIT\b|CC0|licensed|AI-synthetic/i,
      );
    }
  });

  it('во всех видео-описаниях (167×RU/EN) нет названий источников/платформ/лицензий', () => {
    const SOURCE_CREDIT_RE =
      /TalkToFit|namnq|Brick|brickgym|MuscleWiki|wger|JEFIT|LibreFit|Open Exercises|\bMIT\b|CC0|CC BY|лиценз|licensed/i;
    for (const ex of ARM_EXERCISES) {
      for (const loc of ['ru', 'en'] as const) {
        const v = armExerciseGuide(ex.id, loc)!.video;
        const hay = [v.title, v.description, v.disclaimer, ...v.whatToWatch].join(' ');
        expect(hay, `${ex.id}:${loc}`).not.toMatch(SOURCE_CREDIT_RE);
      }
    }
  });

  it('дыхание/темп/отдых: статика без натуживания, темп из pause/peak/stretch, отдых-эвристика', () => {
    const beltRu = armExerciseGuide('wrist_curl_belt', 'ru')!;
    expect(beltRu.tempo).toContain('пауза 1 с');
    expect(beltRu.tempo).toContain('пиковое сокращение');
    expect(beltRu.tempo).toContain('растянутая фаза');
    expect(beltRu.rest).toMatch(/Отдых между подходами/);
    expect(beltRu.rest).toContain('не норматив');

    const extRu = armExerciseGuide('wrist_ext_bb', 'ru')!;
    expect(extRu.tempo).toContain('пауза 1 с');
    expect(extRu.tempo).not.toContain('пиковое сокращение');
    expect(extRu.tempo).not.toContain('растянутая фаза');

    const rollerRu = armExerciseGuide('wrist_roller', 'ru')!;
    expect(rollerRu.tempo).toContain('без выраженных акцентов');
    expect(rollerRu.tempo).toContain('без паузы');

    const holds = ['hook_hold_iso', 'plate_pinch_hold', 'cup_hold_iso_table', 'side_press_table'];
    for (const id of holds) {
      expect(armExerciseGuide(id, 'ru')!.breathing, `${id}: hold breathing`).toMatch(/без натуживания/);
      expect(armExerciseGuide(id, 'en')!.breathing, `${id}: hold breathing EN`).toMatch(/without straining/i);
    }
    expect(armExerciseGuide('rolling_thunder', 'ru')!.breathing).toMatch(/Вдох на подготовке/);
    expect(armExerciseGuide('rolling_thunder', 'en')!.rest).toContain('not a norm');
    expect(armExerciseGuide('rolling_thunder', 'en')!.rest).toContain('heuristic');
  });

  it('brick = talktofit = 3D: единый isArm3dDemoKind и подписи armLicensedDemoLabels', () => {
    expect(isArm3dDemoKind('talktofit')).toBe(true);
    expect(isArm3dDemoKind('brick')).toBe(true);
    expect(isArm3dDemoKind('namnq')).toBe(false);
    expect(isArm3dDemoKind('tech')).toBe(false);
    expect(armLicensedDemoLabels('brick')).toEqual(armLicensedDemoLabels('talktofit'));
    expect(armLicensedDemoLabels('brick')).toEqual({
      demoRu: '3D-анимация упражнения',
      demoEn: '3D exercise animation',
    });
    expect(armLicensedDemoLabels('namnq')).toEqual({
      demoRu: 'Видео-демонстрация',
      demoEn: 'Video demonstration',
    });
  });

  it('parity с медиа-картой ARM: 3D-подпись гайда = isArm3dDemoKind(kind) для всех 167 упражнений', () => {
    let licensed3d = 0;
    let licensedVideo = 0;
    let tech = 0;
    for (const ex of ARM_EXERCISES) {
      const media = ARM_EXERCISE_MEDIA_MAP[ex.id];
      expect(media, ex.id).toBeTruthy();
      const ru = armExerciseGuide(ex.id, 'ru')!;
      const en = armExerciseGuide(ex.id, 'en')!;
      if (ru.video.kind === 'tech_animation') {
        expect(en.video.kind, ex.id).toBe('tech_animation');
        expect(media.sourceType, ex.id).toBe('tech_animation');
        expect(ru.video.title, ex.id).toContain('Техническая анимация-схема');
        expect(en.video.title, ex.id).toContain('Technical animation scheme');
        expect(isArm3dDemoKind(media.kind), ex.id).toBe(false);
        tech++;
        continue;
      }
      expect(ru.video.kind, ex.id).toBe('licensed');
      expect(en.video.kind, ex.id).toBe('licensed');
      expect(media.sourceType, ex.id).toBe('licensed');
      const { demoRu, demoEn } = armLicensedDemoLabels(media.kind);
      expect(ru.video.title, ex.id).toContain(demoRu);
      expect(en.video.title, ex.id).toContain(demoEn);
      expect(ru.video.description, ex.id).toContain(demoRu);
      expect(en.video.description, ex.id).toContain(demoEn);
      if (isArm3dDemoKind(media.kind)) {
        expect(demoRu, ex.id).toContain('3D');
        expect(demoEn, ex.id).toContain('3D');
        licensed3d++;
      } else {
        expect(demoRu, ex.id).toBe('Видео-демонстрация');
        expect(demoEn, ex.id).toBe('Video demonstration');
        licensedVideo++;
      }
    }
    expect(tech).toBe(147);
    expect(licensed3d).toBeGreaterThan(0);
    expect(licensedVideo).toBeGreaterThan(0);
    expect(licensed3d + licensedVideo).toBe(20);
  });
});
