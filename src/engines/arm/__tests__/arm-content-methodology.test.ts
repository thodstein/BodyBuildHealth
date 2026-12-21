/**
 * arm-content-methodology.test.ts — контент-слой ARM «что / зачем / почему»:
 * полнота armExerciseWhy по каталогу ARM, непустые поля, текст для плана/печати,
 * методические принципы с проверенными источниками и уровнями доказательности.
 */
import { describe, it, expect } from 'vitest';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { armExerciseWhy, armExerciseWhyIds, armExerciseWhyText } from '../arm-exercise-why';
import { ARM_METHODOLOGY_PRINCIPLES } from '../arm-methodology';

const VALID_LEVELS = ['SR/MA', 'RCT', 'observational', 'practice'] as const;

const EXPECTED_SOURCES = [
  'PMID 33996446',
  'PMID 42204597',
  'doi:10.64898/2026.10.07.26365015',
  'PMID 26049792',
  'PMID 38970765',
  'PMID 38393985',
  'PMID 43034269',
  'PMID 34101157',
  'PMID 33541232',
  'PMID 41730991',
  'PMID 42611173',
  'PMID 42741895',
  'doi:10.3390/app16020713',
  'PMID 41696553',
  'PMID 43091336',
  'PMID 43108098',
  'PMID 40030076',
  'PMID 34981137',
  'PMID 37278079',
  'PMID 37407215',
  'PMID 43114372',
  'PMID 41343037',
];

const PLACEHOLDER_RE = /\b(?:TODO|FIXME|TBD|placeholder|lorem)\b|заглушк|заполнить позже/i;

describe('armExerciseWhy: полнота контент-слоя по каталогу ARM', () => {
  it('каталог ARM = 167 упражнений и все покрыты «что / зачем / ошибка»', () => {
    expect(ARM_EXERCISES.length).toBe(167);
    const missing: string[] = [];
    const incomplete: string[] = [];
    for (const ex of ARM_EXERCISES) {
      const w = armExerciseWhy(ex.id);
      if (!w) {
        missing.push(ex.id);
        continue;
      }
      for (const field of ['what', 'why', 'mistakes', 'source'] as const) {
        if (!String(w[field] || '').trim()) incomplete.push(`${ex.id}.${field}`);
      }
    }
    expect(missing).toEqual([]);
    expect(incomplete).toEqual([]);
  });

  it('armExerciseWhyIds: ровно 167 уникальных id, совпадает с каталогом', () => {
    const ids = armExerciseWhyIds();
    expect(ids.length).toBe(ARM_EXERCISES.length);
    expect(new Set(ids).size).toBe(ids.length);
    const catalogIds = ARM_EXERCISES.map((e) => e.id);
    expect([...ids].sort()).toEqual([...catalogIds].sort());
  });

  it('armExerciseWhyText содержит what / why / mistakes / cues / tempo, для неизвестного id — пусто', () => {
    for (const ex of ARM_EXERCISES) {
      const w = armExerciseWhy(ex.id)!;
      const text = armExerciseWhyText(ex.id);
      expect(text, ex.id).toContain(w.what);
      expect(text, ex.id).toContain(w.why);
      expect(text, ex.id).toContain(w.mistakes);
      expect(text, ex.id).toContain('Зачем:');
      expect(text, ex.id).toContain('Техника:');
      expect(text, ex.id).toContain(w.cues[0]);
      expect(text, ex.id).toContain('Темп:');
      expect(text, ex.id).toContain(w.tempo!);
    }
    expect(armExerciseWhy('unknown_id_xyz')).toBeNull();
    expect(armExerciseWhyText('unknown_id_xyz')).toBe('');
  });

  it('глубина: cues 2–5 у всех 167, tempo/peak/stretch из флагов каталога, progression — практика ArmProgress', () => {
    for (const ex of ARM_EXERCISES) {
      const w = armExerciseWhy(ex.id)!;
      expect(Array.isArray(w.cues), ex.id).toBe(true);
      expect(w.cues.length, ex.id).toBeGreaterThanOrEqual(2);
      expect(w.cues.length, ex.id).toBeLessThanOrEqual(5);
      for (const cue of w.cues) expect(cue.trim().length, ex.id).toBeGreaterThan(0);
      expect(w.tempo?.trim(), ex.id).toBeTruthy();
      expect(w.progression?.trim(), ex.id).toBeTruthy();
    }
    const belt = armExerciseWhy('wrist_curl_belt')!;
    expect(belt.tempo).toContain('пауза 1 с');
    expect(belt.tempo).toContain('пиковое сокращение');
    expect(belt.tempo).toContain('растянутая фаза');
    expect(belt.peak).toBe('пиковое сокращение');
    expect(belt.stretch).toBe('растянутая фаза');
    const ext = armExerciseWhy('wrist_ext_bb')!;
    expect(ext.tempo).toBe('пауза 1 с');
    expect(ext.peak).toBeUndefined();
    expect(ext.stretch).toBeUndefined();
    const roller = armExerciseWhy('wrist_roller')!;
    expect(roller.tempo).toBe('без паузы');
    expect(roller.peak).toBeUndefined();
    expect(roller.stretch).toBeUndefined();
    expect(belt.progression).toContain('RIR 1–2');
    expect(belt.progression).toContain('две сессии подряд');
    expect(armExerciseWhy('unknown_id_xyz')).toBeNull();
  });

  it('ключевые снаряды/векторы упомянуты в спортивной роли (hook/side/back/pronation/rising/cup/RT/Axle/pinch/CoC)', () => {
    const keys = [
      'supination_cable',
      'side_press_cable',
      'lat_drag_belt',
      'pronation_cable',
      'riser_lift',
      'wrist_curl_bb',
      'rolling_thunder',
      'apollon_axle',
      'saxon_bar',
      'coc_gripper',
    ];
    for (const id of keys) {
      const w = armExerciseWhy(id);
      expect(w, id).not.toBeNull();
      expect(w!.why.trim().length, id).toBeGreaterThan(10);
    }
    expect(armExerciseWhy('supination_cable')!.why.toLowerCase()).toContain('hook');
    expect(armExerciseWhy('side_press_cable')!.why.toLowerCase()).toContain('боков');
    expect(armExerciseWhy('lat_drag_belt')!.why.toLowerCase()).toContain('back pressure');
    expect(armExerciseWhy('pronation_cable')!.why.toLowerCase()).toContain('топролл');
    expect(armExerciseWhy('riser_lift')!.why.toLowerCase()).toContain('rising');
    expect(armExerciseWhy('wrist_curl_bb')!.why.toLowerCase()).toContain('cup');
    expect(armExerciseWhy('rolling_thunder')!.why).toContain('Rolling Thunder');
    expect(armExerciseWhy('apollon_axle')!.why).toContain('Axle');
    expect(armExerciseWhy('saxon_bar')!.why.toLowerCase()).toContain('щипок');
    expect(armExerciseWhy('coc_gripper')!.why).toContain('CoC');
  });

  it('нет placeholder/TODO-текста в строках упражнений', () => {
    for (const id of armExerciseWhyIds()) {
      const w = armExerciseWhy(id)!;
      expect(PLACEHOLDER_RE.test(`${w.what} ${w.why} ${w.mistakes} ${w.source || ''}`), id).toBe(false);
    }
  });
});

describe('ARM_METHODOLOGY_PRINCIPLES: методика и доказательные источники', () => {
  it('13–15 принципов, уникальные id, непустые поля, валидный уровень', () => {
    expect(ARM_METHODOLOGY_PRINCIPLES.length).toBeGreaterThanOrEqual(13);
    expect(ARM_METHODOLOGY_PRINCIPLES.length).toBeLessThanOrEqual(15);
    const ids = ARM_METHODOLOGY_PRINCIPLES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of ARM_METHODOLOGY_PRINCIPLES) {
      expect(p.id.trim(), `${p.id}.id`).not.toBe('');
      expect(p.title.trim(), `${p.id}.title`).not.toBe('');
      expect(p.text.trim(), `${p.id}.text`).not.toBe('');
      expect(p.source.trim(), `${p.id}.source`).not.toBe('');
      expect(VALID_LEVELS).toContain(p.level);
    }
  });

  it('содержит все ожидаемые проверенные PMID/DOI', () => {
    const allSources = ARM_METHODOLOGY_PRINCIPLES.map((p) => p.source).join('\n');
    for (const token of EXPECTED_SOURCES) {
      expect(allSources, token).toContain(token);
    }
  });

  it('ключевые темы методики покрыты (объём/частота, RIR, делод, тейпер, hook, ER:IR, сухожилия, сгибатели)', () => {
    const allText = ARM_METHODOLOGY_PRINCIPLES.map((p) => `${p.title} ${p.text} ${p.source}`)
      .join('\n')
      .toLowerCase();
    expect(allText).toContain('частот');
    expect(allText).toContain('rir');
    expect(allText).toContain('делод');
    expect(allText).toContain('тейпер');
    expect(allText).toContain('hook');
    expect(allText).toContain('er:ir');
    expect(allText).toContain('сухожил');
    expect(allText).toContain('сгибател');
  });

  it('новые принципы волны 2: перелом/возврат, подростки, dose-response — id, уровни, ключевые факты', () => {
    const byId = new Map(ARM_METHODOLOGY_PRINCIPLES.map((p) => [p.id, p]));
    expect(byId.get('humeral-fracture-return')?.level).toBe('observational');
    expect(byId.get('youth-medial-epicondyle')?.level).toBe('observational');
    expect(byId.get('dose-response-pelland')?.level).toBe('SR/MA');
    expect(byId.get('humeral-fracture-return')?.text.toLowerCase()).toContain('врач');
    expect(byId.get('youth-medial-epicondyle')?.text.toLowerCase()).toContain('epicondyle');
    expect(byId.get('dose-response-pelland')?.text).toContain('posterior probability');
  });

  it('эвристика 12/16/18/22 явно помечена как практика/эвристика', () => {
    const tendon = ARM_METHODOLOGY_PRINCIPLES.find((p) => p.source.includes('PMID 43108098'));
    expect(tendon).toBeTruthy();
    expect(tendon!.source + ' ' + tendon!.text).toContain('12/16/18/22');
    expect(`${tendon!.text} ${tendon!.source}`.toLowerCase()).toContain('эвристик');
  });

  it('нет placeholder/TODO-текста в методике', () => {
    for (const p of ARM_METHODOLOGY_PRINCIPLES) {
      expect(PLACEHOLDER_RE.test(`${p.title} ${p.text} ${p.source}`), p.id).toBe(false);
    }
  });
});
