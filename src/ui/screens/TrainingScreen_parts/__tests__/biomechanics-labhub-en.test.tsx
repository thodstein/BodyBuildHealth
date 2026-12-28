/**
 * biomechanics-labhub-en.test.tsx — EN-ветка движковых сообщений и статических строк
 * секций sim / optimize / match / diary в `BiomechanicsLabHub`.
 *
 * Проверяем:
 *  1) UI-трансляторы на реальных выходах движка (scoring/safe-zone/whatif/archetype/
 *     matchmaker/closed-loop): EN без кириллицы, RU возвращает исходник байт-в-байт,
 *     числа/коды/первые RU-поля движка не меняются;
 *  2) рендер LabHub в EN (`setLocale('en')`): optimize (What-If + Safe Zone), sim
 *     (вердикт/heatmap/карточка пучка/конструктор), match (Matchmaker + 2-фото архетип),
 *     diary (closed-loop/sync) без кириллицы; live `setLocale('ru')` возвращает RU.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  BUNDLE_INFO_EN,
  BUNDLE_NAME_EN,
  LABHUB_EN_DICT,
  bundleDisplayInfo,
  bundleDisplayName,
  exerciseDisplayName,
  labhubT,
  labhubUnit,
  translateArchetype,
  translateArchetypeMessage,
  translateCoachVerdict,
  translateDefect,
  translateDefectCue,
  translateDefectMessage,
  translateLabhubMessage,
  translateLoopMessage,
  translateMatchmaker,
  translateMatchmakerString,
  translatePlannerLabel,
  translateRecommendationLine,
  translateRecommendations,
  translateSafeZone,
  translateSafeZoneAdvice,
  translateSafeZoneFlagMessage,
  translateSafeZoneMessage,
  translateScoringVerdict,
  translateWhatIfMessage,
  translateWhatIfRecommendation,
} from '../biomechanics-labhub-en';
import { BiomechanicsLabHub } from '../BiomechanicsLabHub';
import { getLocale, setLocale } from '../BiomechanicsI18n';
import { MUSCLE_CATALOG } from '../../../../engines/biomechanics/muscles';
import { getExerciseBySlug } from '../../../../engines/biomechanics/exercises';
import {
  buildCoachVerdict,
  computeTechniqueScore,
  detectTechniqueDefects,
  scoringWeightsFor,
} from '../../../../engines/biomechanics/scoring';
import {
  DEFAULT_SAFE_ZONE_LIMITS,
  evaluateFullBodySafeZone,
  evaluateSafeZoneFrames,
  evaluateSafeZoneSamples,
  evaluateSafeZoneTelemetry,
} from '../../../../engines/biomechanics/safe-zone';
import { optimizeWhatIf, type WhatIfGoal } from '../../../../engines/biomechanics/whatif';
import { buildArchetypeCard, measureFromPose, type ArchetypeCard } from '../../../../engines/biomechanics/archetype';
import { rankExercisesForTarget } from '../../../../engines/biomechanics/matchmaker';
import { defaultAnthropometry } from '../../../../engines/biomechanics/anthropometry';
import { simulateExerciseCurve } from '../../../../engines/biomechanics/simulator';
import { syntheticRetargetWorldLandmarks } from '../../../../engines/biomechanics/synthetic-tracks';
import {
  buildAutoregApplyPayload,
  buildClosedLoopContract,
  buildVolumeApplyPayload,
  closedLoopSummaryLines,
} from '../../../../engines/biomechanics/closed-loop';
import {
  computeVbtAutoregulation,
  saveAnthropometryRecord,
  type BiomechLoopSummary,
} from '../../../../engines/biomechanics/store';

// В jsdom нет WebGL — 3D-сцены обязаны деградировать в честный fallback (как в соседних тестах).
vi.mock('three', async () => {
  const actual = await vi.importActual<any>('three');
  return {
    ...actual,
    WebGLRenderer: class {
      constructor() {
        throw new Error('WebGL unavailable in jsdom');
      }
    },
  };
});

// MediaPipe Pose в jsdom не загружается: управляемый мок getPoseLandmarker/nextPoseTimestampMs.
const poseMock = vi.hoisted(() => ({
  getPoseLandmarker: vi.fn(),
  nextPoseTimestampMs: vi.fn(() => 123456),
}));
vi.mock('../../../../engines/cv/pose-engine', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    getPoseLandmarker: (...args: unknown[]) => poseMock.getPoseLandmarker(...args),
    nextPoseTimestampMs: () => poseMock.nextPoseTimestampMs(),
  };
});

// Спай на ретаргет HMR: проверяем, что AnatomyPanel внутри LabHub получает профильную антропометрию,
// а не дефолт 178/80 (сам вызов идёт через actual-реализацию).
const hmrRetargetSpy = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock('../../../../engines/biomechanics/hmr-retarget', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    retargetHmrForMotionSpec: (...args: unknown[]) => {
      hmrRetargetSpy.calls.push(args);
      return actual.retargetHmrForMotionSpec(...args);
    },
  };
});

const CYRILLIC = /[А-Яа-яЁё]/;

function expectNoCyrillic(text: string, label = '') {
  expect(CYRILLIC.test(text), `${label}: кириллица в EN → ${text}`).toBe(false);
}

/** Текст хаба без скрытой (display:none) CV-студии: она смонтирована в DOM всегда и имеет свой EN-слой. */
function hubText(container: HTMLElement): string {
  const clone = container.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[data-testid="biomech-video-cv-wrap"]').forEach((el) => el.remove());
  return clone.textContent ?? '';
}

const squat = getExerciseBySlug('barbell_back_squat_high_bar')!;
const anthro = defaultAnthropometry({ heightCm: 178, bodyWeightKg: 82, sex: 'MALE' });

function makeBaseSamples() {
  return Array.from({ length: 21 }, (_, i) => {
    const p = i * 5;
    const t = p <= 50 ? p / 50 : (100 - p) / 50;
    const flex = Math.sin((t * Math.PI) / 2);
    return {
      phasePct: p,
      barDriftCm: p === 50 ? 1.2 : 0.4,
      barVyMps: p < 50 ? -0.25 : p > 50 ? 0.3 : 0,
      barAyMps2: 0.5,
      kneeDeg: 175 - 110 * flex,
      hipDeg: 170 - 100 * flex,
      ankleDeg: 110 - 30 * flex,
      lumbarDeg: 178 - 6 * flex,
      lumbarDeltaDeg: 0,
      kneeValgusDeg: 1,
      heelLiftCm: 0,
      shearN: 900,
      compressionN: 3000,
      hipMomentNm: 150 * flex,
      kneeMomentNm: 200 * flex,
    };
  });
}

function makeBadSamples() {
  return makeBaseSamples().map((s) => ({
    ...s,
    lumbarDeltaDeg: s.phasePct >= 45 && s.phasePct <= 60 ? 10 : 0,
    heelLiftCm: s.phasePct === 50 ? 2.4 : 0,
    shearN: s.phasePct === 50 ? 2100 : 800,
    kneeValgusDeg: 8,
  }));
}

describe('biomechanics-labhub-en: словари и статические хелперы', () => {
  it('LABHUB_EN_DICT: все EN непустые, без кириллицы и отличны от RU; labhubT/labhubUnit RU-байт-в-байт', () => {
    const keys = Object.keys(LABHUB_EN_DICT);
    expect(keys.length).toBeGreaterThanOrEqual(100);
    for (const key of keys) {
      const en = LABHUB_EN_DICT[key];
      expect(typeof en, key).toBe('string');
      expect(en.trim().length, `пустой EN: ${key}`).toBeGreaterThan(0);
      expect(en, `пробелы по краям: ${key}`).toBe(en.trim());
      expect(en, `EN совпадает с RU: ${key}`).not.toBe(key);
      expectNoCyrillic(en, key);
    }
    expect(labhubT('ru', 'Мышцы и пучки · Heatmap активации (пик за амплитуду)')).toBe(
      'Мышцы и пучки · Heatmap активации (пик за амплитуду)',
    );
    expect(labhubT('en', 'Мышцы и пучки · Heatmap активации (пик за амплитуду)')).toBe(
      'Muscles and bundles · activation heatmap (peak over range)',
    );
    expect(labhubT('en', 'неизвестная строка LabHub')).toBe('неизвестная строка LabHub');
    expect(labhubUnit('ru', 'кг')).toBe('кг');
    expect(labhubUnit('en', 'кг')).toBe('kg');
    expect(labhubUnit('en', 'Н·м')).toBe('N·m');
    expect(labhubUnit('en', 'Н')).toBe('N');
    expect(labhubUnit('en', 'см')).toBe('cm');
    expect(labhubUnit('en', '°')).toBe('°');
  });

  it('BUNDLE_NAME_EN / BUNDLE_INFO_EN покрывают все 34 пучка MUSCLE_CATALOG без кириллицы; RU-ветка — nameRu/infoRu', () => {
    expect(MUSCLE_CATALOG.length).toBe(34);
    for (const m of MUSCLE_CATALOG) {
      const enName = BUNDLE_NAME_EN[m.id];
      const enInfo = BUNDLE_INFO_EN[m.id];
      expect(enName, `name ${m.id}`).toBeTruthy();
      expect(enInfo, `info ${m.id}`).toBeTruthy();
      expectNoCyrillic(enName, `name ${m.id}`);
      expectNoCyrillic(enInfo, `info ${m.id}`);
      expect(bundleDisplayName('ru', m.id, m.nameRu)).toBe(m.nameRu);
      expect(bundleDisplayName('en', m.id, m.nameRu)).toBe(enName);
      expect(bundleDisplayInfo('ru', m.id, m.infoRu)).toBe(m.infoRu);
      expect(bundleDisplayInfo('en', m.id, m.infoRu)).toBe(enInfo);
    }
    // Неизвестный пучок → честный fallback на исходные поля.
    expect(bundleDisplayName('en', 'unknown_bundle', 'Неизвестный пучок')).toBe('Неизвестный пучок');
    expect(bundleDisplayInfo('en', 'unknown_bundle', 'Описание')).toBe('Описание');
  });

  it('exerciseDisplayName: EN берёт name_en с fallback на name_ru; RU всегда name_ru', () => {
    expect(exerciseDisplayName('ru', squat)).toBe(squat.name_ru);
    expect(exerciseDisplayName('en', squat)).toBe(squat.name_en);
    expect(exerciseDisplayName('en', { name_ru: 'Кастом', name_en: '' })).toBe('Кастом');
    expect(exerciseDisplayName('en', { name_ru: 'Кастом' })).toBe('Кастом');
  });
});

describe('biomechanics-labhub-en: scoring.ts (дефекты, вердикт, рекомендации)', () => {
  it('переводит все шаблоны сообщений/кью дефектов и кью компонентов; неизвестное → RU-fallback', () => {
    const samples = [
      'Клевок таза (Butt Wink): ротация поясницы 8.5° при сгибании колена >100°',
      'Сквот-утро (Good Morning): таз уходит вверх быстрее разгибания коленей',
      'Вальгусный завал колена 7° (>5°)',
      'Отрыв пятки 2.4 см (>1.5 см)',
      'Петля грифа 4.5 см вперёд',
      'Дрейф грифа: RMS 2.1 см, макс 3.4 см',
      'Сдвиговая нагрузка L4–L5 2100 Н > 1200 Н',
      'Упругий отбив 4.2 м/с² — теряется натяжение в растяжении',
      'Быстрая эксцентрика 0.5 с (<2 с)',
      'Затяжная эксцентрика 5 с (>4 с)',
      'Глубина ниже параллели не достигнута (ТБС выше колена)',
      'Раннее сгибание рук на тяге: локоть 150°',
      'Межсторонняя асимметрия 12.5%',
    ];
    for (const ru of samples) {
      expect(translateDefectMessage(ru, 'ru')).toBe(ru);
      const en = translateDefectMessage(ru, 'en');
      expect(en, ru).not.toBe(ru);
      expectNoCyrillic(en, ru);
    }
    expect(translateDefectMessage('неизвестный шаблон', 'en')).toBe('неизвестный шаблон');

    const cues = [
      'Останови глубину до нейтрального таза или добавь мобильности ТБС/голеностопа',
      'Раскрывай колени по линии носков на выходе из ямы',
      'Контролируй опускание в коридоре 2–4 с',
      'Опускайся до прохождения тазобедренной складки ниже верха колена',
      'Держи гриф над серединой стопы на всей амплитуде',
      'Убери горизонтальный вылет после контакта — веди гриф вдоль бёдер',
      'Гаси инерцию и держи паузу 0.5–1 с в нижней точке',
      'Сохрани темп: 2–4 с эксцентрика и пауза в растяжении',
    ];
    for (const cue of cues) {
      expect(translateDefectCue(cue, 'ru')).toBe(cue);
      const lower = translateDefectCue(cue.charAt(0).toLowerCase() + cue.slice(1), 'en');
      expectNoCyrillic(lower, cue);
      // buildCoachVerdict кладёт cue в loss целиком в нижнем регистре (включая «тбс/голеностопа»).
      const allLower = translateDefectCue(cue.toLowerCase(), 'en');
      expectNoCyrillic(allLower, cue);
      expect(allLower).toBe(translateDefectCue(cue, 'en'));
      expect(translateDefectCue('неизвестный кью', 'en')).toBe('неизвестный кью');
    }
  });

  it('реальные дефекты detectTechniqueDefects: EN message/cue без кириллицы, code/value/threshold не меняются', () => {
    const bad = makeBadSamples();
    const sag = detectTechniqueDefects(squat, bad, { planeView: 'SAGITTAL' });
    const front = detectTechniqueDefects(squat, bad, { planeView: 'FRONTAL' });
    expect(sag.map((d) => d.code)).toEqual(expect.arrayContaining(['BUTT_WINK', 'HEEL_LIFT', 'EXCESSIVE_SHEAR']));
    expect(front.map((d) => d.code)).toEqual(expect.arrayContaining(['KNEE_VALGUS']));

    for (const d of [...sag, ...front]) {
      expect(d.message).toMatch(CYRILLIC);
      expect(translateDefect(d, 'ru')).toBe(d);
      const en = translateDefect(d, 'en');
      expect(en.code).toBe(d.code);
      expect(en.severity).toBe(d.severity);
      expect(en.value).toBe(d.value);
      expect(en.threshold).toBe(d.threshold);
      expect(en.phasePct).toBe(d.phasePct);
      expect(en.message).not.toBe(d.message);
      expectNoCyrillic(en.message, d.code);
      expectNoCyrillic(en.cue, d.code);
      expect(en.message).toMatch(/\d/);
    }
  });

  it('reальный вердикт/рекомендации: EN без кириллицы, числа сохранены, RU — исходный объект/массив', () => {
    const score = computeTechniqueScore(squat, makeBaseSamples(), {
      discipline: 'BODYBUILDING',
      planeView: 'SAGITTAL',
      tempo: { eccentricSec: 3, bounceAccelMps2: 1 },
    });
    expect(translateCoachVerdict(score.verdict, 'ru')).toBe(score.verdict);
    expect(translateScoringVerdict(score.verdict, 'ru')).toBe(score.verdict);
    const enV = translateCoachVerdict(score.verdict, 'en');
    expect(enV.plus).not.toBe(score.verdict.plus);
    expect(enV.loss).not.toBe(score.verdict.loss);
    expect(enV.cue).not.toBe(score.verdict.cue);
    expectNoCyrillic(enV.plus, 'plus');
    expectNoCyrillic(enV.loss, 'loss');
    expectNoCyrillic(enV.cue, 'cue');
    expect(enV.plus).toMatch(/\/100|Basic technique/);

    const badScore = computeTechniqueScore(squat, makeBadSamples(), {
      discipline: 'BODYBUILDING',
      planeView: 'SAGITTAL',
    });
    expect(badScore.recommendations.length).toBeGreaterThan(0);
    expect(translateRecommendations(badScore.recommendations, 'ru')).toBe(badScore.recommendations);
    const enRecs = translateRecommendations(badScore.recommendations, 'en');
    expect(enRecs.length).toBe(badScore.recommendations.length);
    for (const [i, r] of enRecs.entries()) {
      expect(r, `rec ${i}`).not.toBe(badScore.recommendations[i]);
      expectNoCyrillic(r, `rec ${i}`);
    }
    expect(enRecs.join(' ')).toMatch(/\d+%:/);
    expect(translateRecommendationLine('неизвестная строка', 'en')).toBe('неизвестная строка');
  });

  it('компонентный loss/plus, WL S-траектория, low-tempo cue и динамический cue эксцентрики', () => {
    const vTraj = buildCoachVerdict({
      components: { trajectory: 70, safety: 95, rom: 90, loadDistribution: 80, tempo: 85 },
      weights: scoringWeightsFor('POWERLIFTING'),
      defects: [],
      discipline: 'POWERLIFTING',
    });
    expect(vTraj.loss).toContain('«траектория»: 70/100');
    const enTraj = translateCoachVerdict(vTraj, 'en');
    expect(enTraj.loss).toContain('trajectory');
    expect(enTraj.loss).toContain('70/100');
    expectNoCyrillic(enTraj.plus);
    expectNoCyrillic(enTraj.loss);
    expectNoCyrillic(enTraj.cue);

    const vWl = buildCoachVerdict({
      components: { trajectory: 95, safety: 90, rom: 80, loadDistribution: 85, tempo: 50 },
      weights: scoringWeightsFor('WEIGHTLIFTING'),
      defects: [],
      discipline: 'WEIGHTLIFTING',
    });
    expect(vWl.plus).toContain('S-траектория');
    expect(vWl.cue).toContain('0.5–1 с');
    const enWl = translateCoachVerdict(vWl, 'en');
    expect(enWl.plus).toContain('S-shaped');
    expect(enWl.loss).toContain('tempo');
    expect(enWl.cue).toContain('0.5–1 s');
    expectNoCyrillic(enWl.plus);
    expectNoCyrillic(enWl.loss);
    expectNoCyrillic(enWl.cue);

    const vBase = buildCoachVerdict({
      components: { trajectory: 60, safety: 60, rom: 60, loadDistribution: 60, tempo: 60 },
      weights: scoringWeightsFor('BODYBUILDING'),
      defects: [],
      discipline: 'BODYBUILDING',
    });
    expect(vBase.plus).toContain('Базовая техника');
    const enBase = translateCoachVerdict(vBase, 'en');
    expect(enBase.plus).toContain('Basic technique');
    expectNoCyrillic(enBase.plus);
    expectNoCyrillic(enBase.loss);
    expectNoCyrillic(enBase.cue);

    // Динамический cue эксцентрики из движка (danger → loss содержит cue в нижнем регистре).
    const eccDefects = detectTechniqueDefects(squat, makeBaseSamples(), { tempo: { eccentricSec: 0.5 } });
    const ecc = eccDefects.find((d) => d.code === 'UNCONTROLLED_ECCENTRIC');
    expect(ecc).toBeTruthy();
    const vDanger = buildCoachVerdict({
      components: { trajectory: 95, safety: 70, rom: 90, loadDistribution: 80, tempo: 85 },
      weights: scoringWeightsFor('BODYBUILDING'),
      defects: [ecc!],
      discipline: 'BODYBUILDING',
    });
    expect(vDanger.loss).toContain('контролируй опускание в коридоре');
    const enDanger = translateCoachVerdict(vDanger, 'en');
    expect(enDanger.loss).toMatch(/control the lowering within .* s/);
    expectNoCyrillic(enDanger.loss);
    expectNoCyrillic(enDanger.cue);

    // danger-дефект с аббревиатурой в кью: loss хранит cue в нижнем регистре («тбс/голеностопа»).
    const wink = detectTechniqueDefects(squat, makeBadSamples(), { planeView: 'SAGITTAL' }).find(
      (d) => d.code === 'BUTT_WINK',
    );
    expect(wink).toBeTruthy();
    const vWink = buildCoachVerdict({
      components: { trajectory: 80, safety: 60, rom: 80, loadDistribution: 80, tempo: 85 },
      weights: scoringWeightsFor('BODYBUILDING'),
      defects: [wink!],
      discipline: 'BODYBUILDING',
    });
    expect(vWink.loss).toContain('тбс/голеностопа');
    const enWink = translateCoachVerdict(vWink, 'en');
    expect(enWink.loss).toContain('Butt Wink: lumbar rotation');
    expect(enWink.loss).toMatch(/\(stop depth at a neutral pelvis or add hip\/ankle mobility\)$/);
    expectNoCyrillic(enWink.loss);
  });
});

describe('biomechanics-labhub-en: safe-zone.ts (message / flags / advice)', () => {
  it('реальная оценка 160 кг: message/flags/advice EN без кириллицы, RU — тот же объект, числа/коды не меняются', () => {
    const curve = simulateExerciseCurve({ exercise: squat, anthropometry: anthro, loadKg: 160, stepPct: 10 });
    const ev = evaluateSafeZoneFrames(squat, curve.frames, { zones: ['L4_L5', 'PATELLOFEMORAL'], active: true });
    expect(ev.flags.length).toBeGreaterThan(0);
    expect(ev.advice.length).toBeGreaterThan(0);
    expect(translateSafeZone(ev, 'ru')).toBe(ev);
    const en = translateSafeZone(ev, 'en');
    expect(en.flags.length).toBe(ev.flags.length);
    expect(en.advice.length).toBe(ev.advice.length);
    expect(en.message).not.toBe(ev.message);
    expect(en.message).toContain(`${ev.flags.length} risk phases`);
    expectNoCyrillic(en.message, 'sz message');
    for (const [i, f] of en.flags.entries()) {
      expect(f.phasePct).toBe(ev.flags[i].phasePct);
      expect(f.codes).toEqual(ev.flags[i].codes);
      expect(f.message, `flag ${i}`).not.toBe(ev.flags[i].message);
      expectNoCyrillic(f.message, `flag ${i}`);
    }
    expect(en.worstPhase?.message).toBe(en.flags[ev.flags.indexOf(ev.worstPhase!)].message);
    for (const [i, a] of en.advice.entries()) {
      expect(a).toBe(translateSafeZoneAdvice(ev.advice[i], 'en'));
      expectNoCyrillic(a, `advice ${i}`);
    }
  });

  it('телеметрия CV: все 6 кодов флагов (сдвиг/компрессия/сгибание/вальгус/пятка/PFJ) переводятся с теми же числами', () => {
    const ev = evaluateSafeZoneTelemetry(
      squat,
      [
        {
          phasePct: 50,
          kneeValgusDeg: 9,
          heelLiftCm: 2.5,
          angles: { KNEE: 70 },
          dynamics: { l4l5: { shearN: 2000, compressionN: 7000 }, knee: { pfjN: 5000 } },
        },
      ],
      { zones: ['L4_L5', 'PATELLOFEMORAL'], active: true },
    );
    expect(ev.flags.length).toBe(1);
    expect([...ev.flags[0].codes].sort()).toEqual(
      ['HEEL_LIFT', 'KNEE_FLEXION', 'KNEE_VALGUS', 'L4_L5_COMPRESSION', 'L4_L5_SHEAR', 'PFJ_LOAD'].sort(),
    );
    const en = translateSafeZone(ev, 'en');
    expect(en.flags[0].message).toBe(
      'Phase 50%: L4–L5 shear 2000 N > 1200 N; L4–L5 compression 7000 N > 5500 N; knee flexion 110° > 95°; knee valgus 9° > 5°; heel lift 2.5 cm > 1.5 cm; PFJ 5000 N > 3000 N',
    );
    expectNoCyrillic(en.flags[0].message);
    expectNoCyrillic(en.message);
    expect(en.advice.length).toBeGreaterThan(2);
    for (const a of en.advice) expectNoCyrillic(a);
    // RU-строка движка не менялась.
    expect(ev.flags[0].message).toContain('Фаза 50%: сдвиг L4–L5 2000 Н > 1200 Н');
  });

  it('выключенный Safe Zone и безопасный коридор: EN-сообщения и советы; RU-байт-в-байт', () => {
    const off = evaluateSafeZoneFrames(
      squat,
      simulateExerciseCurve({ exercise: squat, anthropometry: anthro, loadKg: 80, stepPct: 10 }).frames,
      {
        zones: ['L4_L5'],
        active: false,
      },
    );
    expect(off.message).toBe('Safe Zone выключен');
    expect(translateSafeZone(off, 'ru')).toBe(off);
    const offEn = translateSafeZone(off, 'en');
    expect(offEn.message).toBe('Safe Zone is off');
    expectNoCyrillic(offEn.message);
    expect(offEn.advice).toContain(
      'Safe Zone is not active — enable pathology zones in the profile to tighten the limits',
    );
    for (const a of offEn.advice) expectNoCyrillic(a);

    const ok = evaluateSafeZoneSamples(
      [{ phasePct: 50, shearN: 100, compressionN: 100, kneeFlexionDeg: 30, pfjN: 100 }],
      DEFAULT_SAFE_ZONE_LIMITS,
      true,
      ['L4_L5'],
    );
    expect(ok.passed).toBe(true);
    expect(ok.message).toBe('Safe Zone: техника в безопасном коридоре');
    const okEn = translateSafeZone(ok, 'en');
    expect(okEn.message).toBe('Safe Zone: technique within the safe corridor');
    expect(okEn.advice).toEqual(['Current technique is within the rehabilitation zone']);
    expectNoCyrillic(translateSafeZoneMessage('Safe Zone: техника в безопасном коридоре', 'en'));
    expect(translateSafeZoneFlagMessage('не шаблон', 'en')).toBe('не шаблон');
    expect(translateSafeZoneAdvice('не совет', 'en')).toBe('не совет');

    // Полное тело: noteRu (границы оценки) тоже переводится в EN-ветке.
    const fb = evaluateFullBodySafeZone([{ phasePct: 50, jointAngles: { KNEE: 150 } }], {
      zones: ['L4_L5'],
      active: true,
    });
    expect(fb.noteRu).toContain('Safe Zone полного тела');
    expect(translateSafeZone(fb, 'ru')).toBe(fb);
    const fbEn = translateSafeZone(fb, 'en') as typeof fb;
    expect(fbEn.noteRu).toContain('Full-body Safe Zone');
    expectNoCyrillic(fbEn.noteRu);
    expectNoCyrillic(fbEn.message);
  });
});

describe('biomechanics-labhub-en: whatif.ts (recommendation) и сообщения оптимизатора', () => {
  it('все 5 целей optimizeWhatIf: EN без кириллицы, последовательность чисел совпадает с RU, RU — байт-в-байт', () => {
    const goals: WhatIfGoal[] = ['quadriceps', 'glutes', 'minimize_shear', 'offload_knee', 'power'];
    for (const goal of goals) {
      const res = optimizeWhatIf({ exercise: squat, anthropometry: anthro, goal, loadKg: 100 });
      expect(res.recommendation).toMatch(/^Цель — /);
      expect(translateWhatIfRecommendation(res.recommendation, 'ru')).toBe(res.recommendation);
      const en = translateWhatIfRecommendation(res.recommendation, 'en');
      expect(en, goal).not.toBe(res.recommendation);
      expect(en).toMatch(/^Goal — /);
      expectNoCyrillic(en, goal);
      const numsRu = res.recommendation.match(/\d+(?:\.\d+)?/g) ?? [];
      const numsEn = en.match(/\d+(?:\.\d+)?/g) ?? [];
      expect(numsEn, `${goal}: числа должны совпасть`).toEqual(numsRu);
      expect(en).toContain('cm, stance');
    }
    expect(translateWhatIfRecommendation('Цель — неизвестная. X', 'en')).toBe('Цель — неизвестная. X');
  });

  it('Safe Zone-ветки whatif (safe/unsafe), применение и ошибка оптимизатора', () => {
    const res = optimizeWhatIf({
      exercise: squat,
      anthropometry: anthro,
      goal: 'glutes',
      loadKg: 140,
      rehabActive: true,
      rehabMaxShearN: 1200,
    });
    expect(res.recommendation).toContain('Safe Zone');
    const en = translateWhatIfRecommendation(res.recommendation, 'en');
    expect(en).toContain('Safe Zone mode:');
    expectNoCyrillic(en);
    expect(en.match(/\d+(?:\.\d+)?/g)).toEqual(res.recommendation.match(/\d+(?:\.\d+)?/g));

    const unsafeRu =
      'Цель — максимум гипертрофии ягодичных. Каблук 0.0 см, постановка на ширине плеч, гриф High-Bar; режим Safe Zone: полностью безопасных вариантов в сетке нет (минимум 1500 Н > 1200 Н) — снизьте вес или глубину.';
    const unsafeEn = translateWhatIfRecommendation(unsafeRu, 'en');
    expect(unsafeEn).toContain('no fully safe candidates in the grid (minimum 1500 N > 1200 N)');
    expectNoCyrillic(unsafeEn);
    expect(unsafeEn.match(/\d+(?:\.\d+)?/g)).toEqual(unsafeRu.match(/\d+(?:\.\d+)?/g));

    expect(translateWhatIfMessage('Не удалось выполнить оптимизацию: boom', 'ru')).toBe(
      'Не удалось выполнить оптимизацию: boom',
    );
    expect(translateWhatIfMessage('Не удалось выполнить оптимизацию: boom', 'en')).toBe('Optimization failed: boom');
    const applied = 'Лучшая конфигурация применена; в 3D включён Ghost Overlay (базовая поза → новая).';
    expect(translateWhatIfMessage(applied, 'en')).toContain('Best configuration applied');
    expectNoCyrillic(translateWhatIfMessage(applied, 'en'));
    expect(translateLabhubMessage(applied, 'en')).toBe(translateWhatIfMessage(applied, 'en'));
  });
});

describe('biomechanics-labhub-en: archetype.ts, matchmaker.ts, closed-loop.ts', () => {
  it('все 5 архетипов: title/summary/recommendations EN без кириллицы; RU — исходный объект', () => {
    const lm = syntheticRetargetWorldLandmarks(140);
    const m = measureFromPose(lm, { heightCm: 178, worldLandmarks: lm });
    expect(m).not.toBeNull();
    const cases: Array<{ id: ArchetypeCard['archetypeId']; patch: Partial<NonNullable<typeof m>> }> = [
      { id: 'LONG_LEVER_QUAD', patch: { femurToTorso: 1.05, tibiaToFemur: 1.0, apeIndexRatio: 0.97 } },
      { id: 'LONG_LEVER_BACK', patch: { femurToTorso: 1.0, tibiaToFemur: 0.9, apeIndexRatio: 0.97 } },
      { id: 'SHORT_LEVER_QUAD', patch: { femurToTorso: 0.85, tibiaToFemur: 1.0, apeIndexRatio: 0.97 } },
      { id: 'SHORT_LEVER_BACK', patch: { femurToTorso: 0.85, tibiaToFemur: 0.9, apeIndexRatio: 0.97 } },
      { id: 'BALANCED', patch: { femurToTorso: 0.95, tibiaToFemur: 0.95, apeIndexRatio: 1.0 } },
    ];
    for (const { id, patch } of cases) {
      const card = buildArchetypeCard({ ...m!, ...patch }, 'CV_CALIBRATED', 0.9);
      expect(card.archetypeId, id).toBe(id);
      expect(translateArchetype(card, 'ru')).toBe(card);
      const en = translateArchetype(card, 'en');
      expect(en.titleRu).toBe(card.titleEn);
      expect(en.summary).not.toBe(card.summary);
      expectNoCyrillic(en.titleRu, id);
      expectNoCyrillic(en.summary, id);
      for (const v of Object.values(en.recommendations)) {
        for (const s of Array.isArray(v) ? v : [v]) expectNoCyrillic(s, id);
      }
      expect(en.recommendations.stanceWidth).not.toBe(card.recommendations.stanceWidth);
      expect(en.recommendations.gripWidth).not.toBe(card.recommendations.gripWidth);
      expect(en.recommendations.shoes).not.toBe(card.recommendations.shoes);
      expect(en.recommendations.benchIncline).not.toBe(card.recommendations.benchIncline);
      expect(en.ratios).toEqual(card.ratios);
    }

    const card = buildArchetypeCard(m!, 'CV_CALIBRATED', 0.9);
    const msg = `Архетип: ${card.titleRu} · Ape Index ${m!.apeIndexRatio} (${m!.apeIndexCm > 0 ? '+' : ''}${m!.apeIndexCm} см) · Femur/Torso ${m!.femurToTorso}`;
    expect(translateArchetypeMessage(msg, 'ru')).toBe(msg);
    const msgEn = translateArchetypeMessage(msg, 'en');
    expect(msgEn).toMatch(/^Archetype: /);
    expect(msgEn).toContain('cm)');
    expectNoCyrillic(msgEn);
    expect(msgEn.match(/\d+(?:\.\d+)?/g)).toEqual(msg.match(/\d+(?:\.\d+)?/g));
    for (const s of [
      'Распознавание пропорций (MediaPipe Pose, on-device)…',
      'Поза не распознана на фото: нужен рост в полный рост, фронтально/сбоку, ровный свет.',
      'Недостаточно точек для расчёта пропорций — переснимите в полный рост.',
      'Фронтальное фото принято. Добавьте сагиттальное (сбоку) для уточнения бедра/торса.',
    ]) {
      expectNoCyrillic(translateArchetypeMessage(s, 'en'), s);
      expect(translateArchetypeMessage(s, 'ru')).toBe(s);
    }
  });

  it('matchmaker: note/preset.note/machineSeatHint/safetyFlags EN без кириллицы, RU — исходный объект', () => {
    const res = rankExercisesForTarget({
      targetBundleId: 'vastus_lateralis',
      anthropometry: anthro,
      discipline: 'BODYBUILDING',
      limit: 8,
    });
    expect(res.results.length).toBeGreaterThan(2);
    expect(translateMatchmaker(res, 'ru')).toBe(res);
    const en = translateMatchmaker(res, 'en');
    expect(en.targetNameRu).toBe('Vastus lateralis');
    expectNoCyrillic(en.targetNameRu);
    expect(en.note).not.toBe(res.note);
    expect(en.note).toContain('general thresholds');
    expectNoCyrillic(en.note);
    expect(en.results.length).toBe(res.results.length);
    for (const [i, r] of en.results.entries()) {
      expect(r.exercise).toBe(res.results[i].exercise);
      expect(r.score).toBe(res.results[i].score);
      expect(r.preset.note).not.toBe(res.results[i].preset.note);
      expectNoCyrillic(r.preset.note, `preset.note ${i}`);
      if (r.preset.machineSeatHint) {
        expectNoCyrillic(r.preset.machineSeatHint, `seat ${i}`);
        expect(r.preset.machineSeatHint).toContain('Align the lever rotation axis');
      }
      expect(r.safetyFlags.length).toBe(res.results[i].safetyFlags.length);
      for (const f of r.safetyFlags) expectNoCyrillic(f, `flag ${i}`);
    }

    const rehab = rankExercisesForTarget({
      targetBundleId: 'vastus_lateralis',
      anthropometry: anthro,
      restrictions: { active: true, zones: ['PATELLOFEMORAL'] },
      limit: 8,
    });
    expect(rehab.note).toContain('Safe Zone');
    const rehabEn = translateMatchmaker(rehab, 'en');
    expect(rehabEn.note).toMatch(/^Safe Zone is active: \d+ of \d+ exercises are fully safe/);
    expectNoCyrillic(rehabEn.note);
    const flags = rehabEn.results.flatMap((r) => r.safetyFlags);
    expect(flags.length).toBeGreaterThan(0);
    for (const f of flags) expectNoCyrillic(f);
    expect(flags.some((f) => f.includes('patellofemoral') || f.includes('knee flexion'))).toBe(true);

    expect(
      translateMatchmaker({ ...res, results: [], safeCount: 0, note: 'В каталоге нет упражнений с этим пучком' }, 'en')
        .note,
    ).toBe('No exercises for this bundle in the catalog');
    expect(
      translateMatchmakerString('Ось вращения рычага совместить с суставом; ролик на уровне целевого пучка', 'en'),
    ).toBe('Align the lever rotation axis with the joint; place the roller at the target bundle level');
    expect(translateMatchmakerString('неизвестная строка', 'en')).toBe('неизвестная строка');
  });

  it('closed-loop/store/sync: note, строки сводки, planner label и сообщения EN без кириллицы; RU — байт-в-байт', () => {
    localStorage.clear();
    const empty = buildClosedLoopContract();
    expect(empty.note).toContain('Нет сессий биомеханики');
    expect(translateLoopMessage(empty.note, 'ru')).toBe(empty.note);
    expectNoCyrillic(translateLoopMessage(empty.note, 'en'));
    expect(translateLoopMessage(empty.note, 'en')).toBe(
      'No biomechanics sessions: the contract is empty, the planner is unchanged.',
    );

    const summary: BiomechLoopSummary = {
      weeklyBundleTonnageKg: { vastus_lateralis: 1200, gluteus_maximus_superior: 800 },
      sessionsCount: 2,
      avgScore: 82,
      scoreTrend: [70, 82],
      velocityTrend: [0.5, 0.48],
      goldenSessionId: null,
      autoregulation: null,
    };
    const contract = buildClosedLoopContract(summary);
    const lines = closedLoopSummaryLines(contract);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(translateLoopMessage(lines[0], 'ru')).toBe(lines[0]);
    for (const line of lines) {
      expectNoCyrillic(translateLoopMessage(line, 'en'), line);
    }
    const setsLine = lines.find((l) => l.startsWith('Эквивалентные сеты:'));
    expect(setsLine).toBeTruthy();
    expect(translateLoopMessage(setsLine!, 'en')).toMatch(/^Equivalent sets: /);

    const autoregLabel = buildAutoregApplyPayload(contract).label;
    expect(autoregLabel).toContain('Биомеханика: объём ×');
    expect(translatePlannerLabel(autoregLabel, 'ru')).toBe(autoregLabel);
    const autoregLabelEn = translatePlannerLabel(autoregLabel, 'en');
    expect(autoregLabelEn).toMatch(/^Biomechanics: volume ×[\d.]+, RIR [+-]?\d+/);
    expectNoCyrillic(autoregLabelEn);
    expect(autoregLabelEn.match(/\d+(?:\.\d+)?/g)).toEqual(autoregLabel.match(/\d+(?:\.\d+)?/g));

    const vol = buildVolumeApplyPayload(contract);
    expect(vol).not.toBeNull();
    expect(vol!.label).toContain('Биомеханика · фактический тоннаж по пучкам');
    const groups = Object.keys(contract.perMuscleTonnageKg).length;
    expect(groups).toBeGreaterThan(0);
    const volEn = translatePlannerLabel(vol!.label, 'en');
    expect(volEn).toBe(`Biomechanics · actual tonnage by bundles (${groups} groups)`);
    expectNoCyrillic(volEn);

    const loopMsg = `Передано в планировщик: ${autoregLabel}. План пересчитан при следующем применении в редакторе (событие planner-apply).`;
    expect(translateLoopMessage(loopMsg, 'ru')).toBe(loopMsg);
    const loopMsgEn = translateLoopMessage(loopMsg, 'en');
    expect(loopMsgEn).toContain('Sent to planner: Biomechanics: volume ×');
    expect(loopMsgEn).toContain('(planner-apply event).');
    expectNoCyrillic(loopMsgEn);
    expect(translateLoopMessage('Не удалось передать корректировку: err', 'en')).toBe(
      'Failed to send the adjustment: err',
    );
    expect(translateLoopMessage('Нет сессий/тоннажа по пучкам: объём передавать нечего.', 'en')).toBe(
      'No sessions/bundle tonnage: nothing to send for volume.',
    );
    expect(translateLoopMessage(`Передано распределение объёма по фактическим пучкам: ${vol!.label}.`, 'en')).toBe(
      `Volume distribution by actual bundles sent: Biomechanics · actual tonnage by bundles (${groups} groups).`,
    );
    expect(translateLoopMessage('Не удалось передать объём: err', 'en')).toBe('Failed to send volume: err');

    for (const vl of [25, 12, 5]) {
      const note = computeVbtAutoregulation({ currentLoadKg: 100, velocityLossPct: vl }).note;
      expect(translateLoopMessage(note, 'ru')).toBe(note);
      expectNoCyrillic(translateLoopMessage(note, 'en'), note);
    }
    const syncMsgs = [
      'Проверка сети…',
      'Синхронизация выключена — приложение полностью работает офлайн.',
      'Нет сети — синхронизация пропущена (Graceful Offline Handling), данные остались локально.',
      'Синхронизация завершена: сессий отправлено 2, OTA обновлено 1.',
      'Синхронизация недоступна: err',
      'Онлайн-слой включён (опционально).',
      'Онлайн-слой выключен — 100% офлайн.',
      'Резервное копирование видеоархива разрешено явно (по Wi-Fi).',
      'Видео не выгружается в сеть (только JSON-метаданные).',
      'Подход закреплён как личный «Золотой эталон» — будущие подходы сравниваются с ним через DTW.',
      'Сессия удалена из локального дневника биомеханики.',
      'Золотой эталон снят.',
      'Сравнение сессий: разные веса/ракурсы учитывайте при интерпретации динамики.',
      'Отчёт PDF сформирован локально (офлайн).',
      'Ошибка экспорта: err',
      'Пользовательский пресет сохранён локально: Hack 45',
      'Ошибка конструктора: err',
    ];
    for (const m of syncMsgs) {
      expect(translateLoopMessage(m, 'ru')).toBe(m);
      const en = translateLoopMessage(m, 'en');
      expect(en, m).not.toBe(m);
      expectNoCyrillic(en, m);
    }
    expect(translateLoopMessage('Синхронизация завершена: сессий отправлено 2, OTA обновлено 1.', 'en')).toBe(
      'Sync complete: sessions sent 2, OTA updated 1.',
    );
    expect(translateLoopMessage('неизвестное сообщение', 'en')).toBe('неизвестное сообщение');
  });
});

describe('biomechanics-labhub-en: рендер LabHub в EN (optimize / sim / match / diary)', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    poseMock.getPoseLandmarker.mockReset();
    poseMock.getPoseLandmarker.mockResolvedValue(null);
    poseMock.nextPoseTimestampMs.mockReset();
    poseMock.nextPoseTimestampMs.mockReturnValue(123456);
    setLocale('ru');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setLocale('ru');
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('optimize EN: What-If recommendation/дельты и Safe Zone message/flags/advice без кириллицы; live setLocale → RU', async () => {
    setLocale('en');
    const { container } = render(<BiomechanicsLabHub initialSection="optimize" />);
    expect(container.textContent ?? '').toContain('“What-If” technique optimizer');
    expect(container.textContent ?? '').toContain('Safe Zone / Rehab · Injuries and joint restrictions');
    fireEvent.click(screen.getByTestId('biomech-whatif-run'));
    await waitFor(() => expect(screen.getByTestId('biomech-whatif-result')).toBeTruthy(), { timeout: 5000 });
    const result = screen.getByTestId('biomech-whatif-result').textContent ?? '';
    expect(result).toMatch(/^Goal — /);
    expect(result).toContain('cm, stance');
    expect(result).toContain('N·m');
    expectNoCyrillic(result, 'whatif-result');

    // Safe Zone: включаем зону L4–L5 → активные лимиты/сообщение/флаги/советы переведены.
    fireEvent.click(screen.getByTestId('biomech-rehab-L4_L5'));
    const enText = hubText(container);
    expect(enText).toContain('Safe Zone mode: ON');
    expect(enText).toContain('Active limits: shear ≤');
    expect(enText).toContain('Lumbar L4–L5 / L5–S1');
    expect(enText).toContain('Knee flexion limit');
    expectNoCyrillic(enText, 'optimize EN');

    // Live-возврат RU: состояние сохранено, рендер снова на русском.
    act(() => setLocale('ru'));
    expect(getLocale()).toBe('ru');
    const ruText = hubText(container);
    expect(ruText).toContain('«What-If» оптимизатор техники');
    expect(ruText).toContain('Режим Safe Zone: ВКЛ');
    expect(ruText).toContain('Активные лимиты: сдвиг ≤');
    expect(screen.getByTestId('biomech-whatif-result').textContent ?? '').toContain('Цель —');
    expect(screen.getByTestId('biomech-whatif-result').textContent ?? '').toContain('Каблук');
  });

  it('sim (exercise) EN: вердикт, heatmap, карточка пучка и конструктор без кириллицы; live setLocale → RU', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsLabHub />);
    fireEvent.click(screen.getByTestId('biomech-sim-mode-exercise'));
    const verdictEl = screen.getByTestId('biomech-sim-verdict');
    const verdictEn = verdictEl.textContent ?? '';
    expect(verdictEn).toMatch(/^\+ .+! .+→ .+/s);
    expectNoCyrillic(verdictEn, 'sim verdict EN');

    const simText = container.textContent ?? '';
    expect(simText).toContain('Setup points and anthropometry');
    expect(simText).toContain('Custom exercise and machine builder');
    expect(simText).toContain('activation heatmap (peak over range)');
    expect(simText).toContain('Palette: 0–20% graphite');
    expect(screen.getByTestId('biomech-custom-save').textContent).toBe('💾 Save preset');
    expect(screen.getByTestId('biomech-catalog-export').textContent).toBe('📤 Export catalog JSON');
    expect(container.querySelector('[data-biomech-exercise="barbell_back_squat_high_bar"]')?.textContent).toBe(
      'Barbell Back Squat (High-Bar)',
    );
    // Селектор упражнений в EN использует name_en (32 кнопки без кириллицы).
    for (const btn of Array.from(container.querySelectorAll('[data-biomech-exercise]'))) {
      expectNoCyrillic(btn.textContent ?? '', 'exercise selector');
    }
    // Карточка пучка: имя/слой/метрики/описание EN без кириллицы.
    const bundleBtn = container.querySelector('[data-biomech-bundle="vastus_lateralis"]') as HTMLButtonElement | null;
    expect(bundleBtn).toBeTruthy();
    fireEvent.click(bundleBtn!);
    const card = screen.getByTestId('biomech-bundle-card').textContent ?? '';
    expect(card).toContain('Vastus lateralis');
    expect(card).toContain('group quadriceps');
    expect(card).toContain('layer superficial');
    expect(card).toContain('Now');
    expect(card).toContain('Peak');
    expect(card).toContain('Mode');
    expect(card).toContain('Moment contribution');
    expect(card).toContain('Fiber length');
    expect(card).toContain('Powerful knee extensor');
    expect(card).toContain('N·m');
    expectNoCyrillic(card, 'bundle card EN');
    expectNoCyrillic(hubText(container), 'sim exercise EN');

    act(() => setLocale('ru'));
    expect(screen.getByTestId('biomech-sim-verdict').textContent ?? '').toMatch(CYRILLIC);
    const cardRu = screen.getByTestId('biomech-bundle-card').textContent ?? '';
    expect(cardRu).toContain('Латеральная широкая мышца');
    expect(cardRu).toContain('группа quadriceps');
    expect(cardRu).toContain('слой поверхностный');
    expect(cardRu).toContain('Сейчас');
    expect(cardRu).toContain('Пик');
    expect(cardRu).toContain('Вклад в момент');
    expect(cardRu).toContain('Мощный разгибатель колена');
    expect(container.textContent ?? '').toContain('Точки настройки и антропометрия');
    expect(container.textContent ?? '').toContain('Палитра: 0–20% графит');
    expect(screen.getByTestId('biomech-custom-save').textContent).toBe('💾 Сохранить пресет');
  });

  it('match EN: Matchmaker note/метрики/пресеты + 2-фото скан и карточка архетипа без кириллицы; live setLocale → RU', async () => {
    setLocale('en');
    const detectForVideoMock = vi.fn().mockResolvedValue({ landmarks: [makeScanLandmarks()] });
    poseMock.getPoseLandmarker.mockResolvedValue({ detectForVideo: detectForVideoMock });
    vi.stubGlobal('Image', createFakeImage('load'));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => ({ drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:en-scan-front');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { container } = render(<BiomechanicsLabHub initialSection="match" />);
    const text = hubText(container);
    expect(text).toContain('Biomechanical Matchmaker');
    expect(text).toContain('Target bundle:');
    expect(text).toContain('Vastus lateralis');
    expect(text).toContain('Peak activation');
    expect(text).toContain('Safety is estimated with general thresholds; enable Safe Zone for pathologies.');
    expect(text).toContain('Open in simulator');
    expect(text).toContain('2-photo anthropometric scan');
    expect(text).toContain('Front photo');
    // Вся секция match в EN без кириллицы (данные упражнений — name_en, пучки — EN-словарь).
    expectNoCyrillic(text, 'match EN');

    const frontInput = screen.getByLabelText(/Front photo/) as HTMLInputElement;
    fireEvent.change(frontInput, { target: { files: [new File(['fake-jpeg'], 'front.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getByTestId('biomech-archetype-card')).toBeTruthy(), { timeout: 5000 });
    const card = screen.getByTestId('biomech-archetype-card').textContent ?? '';
    expect(card).toContain('Femur / Torso');
    expect(card).toContain('Stance:');
    expect(card).toContain('Grip:');
    expect(card).toContain('Shoes:');
    expect(card).toContain('Bench:');
    expect(card).toContain('WL exercises:');
    expectNoCyrillic(card, 'archetype card EN');
    expect(hubText(container)).toContain('Archetype: ');
    expect(hubText(container)).toContain('✓ front');
    expectNoCyrillic(hubText(container), 'match after scan EN');

    act(() => setLocale('ru'));
    const ruText = hubText(container);
    expect(ruText).toContain('Целевой пучок:');
    expect(ruText).toContain('Пик активации');
    expect(ruText).toContain('Открыть в симуляторе');
    expect(screen.getByTestId('biomech-archetype-card').textContent ?? '').toContain('Постановка:');
    expect(screen.getByTestId('biomech-archetype-card').textContent ?? '').toContain('Обувь:');
    expect(screen.getByTestId('biomech-archetype-card').textContent ?? '').toMatch(CYRILLIC);
  });

  it('diary EN: closed-loop/sync сообщения без кириллицы; live setLocale → RU', async () => {
    setLocale('en');
    const { container } = render(<BiomechanicsLabHub initialSection="diary" />);
    const text = hubText(container);
    expect(text).toContain('Closed loop with “Intelligent Training”');
    expect(text).toContain('Diary sessions');
    expect(text).toContain('No saved sessions in the last 7 days.');
    expect(text).toContain('Online layer (optional) · BiomechanicsSyncManager');
    expect(text).toContain('Online layer: OFF');
    expect(text).toContain('Video backup:');
    expectNoCyrillic(text, 'diary EN initial');

    fireEvent.click(screen.getByTestId('biomech-sync-run'));
    await waitFor(() => expect(hubText(container)).toMatch(/Sync is off|No network|Sync complete/), {
      timeout: 5000,
    });
    expect(hubText(container)).toContain('Sync is off — the app works fully offline.');
    expectNoCyrillic(hubText(container), 'diary EN after sync');

    fireEvent.click(screen.getByTestId('biomech-loop-apply-autoreg'));
    await waitFor(() => expect(screen.getByTestId('biomech-loop-msg').textContent).toBeTruthy(), { timeout: 5000 });
    const loopMsg = screen.getByTestId('biomech-loop-msg').textContent ?? '';
    expect(loopMsg).toMatch(/^Sent to planner: Biomechanics: volume ×/);
    expectNoCyrillic(loopMsg, 'loopMsg EN');
    expectNoCyrillic(hubText(container), 'diary EN after autoreg');

    fireEvent.click(screen.getByTestId('biomech-loop-apply-volume'));
    await waitFor(
      () => expect(screen.getByTestId('biomech-loop-msg').textContent ?? '').toContain('No sessions/bundle tonnage'),
      { timeout: 5000 },
    );
    expectNoCyrillic(hubText(container), 'diary EN after volume');

    act(() => setLocale('ru'));
    const ru = hubText(container);
    expect(ru).toContain('Замкнутый контур с «Интеллектуальными тренировками»');
    expect(ru).toContain('Синхронизация выключена — приложение полностью работает офлайн.');
    expect(screen.getByTestId('biomech-loop-msg').textContent ?? '').toContain('Нет сессий/тоннажа по пучкам');
  });

  it('профильная антропометрия LabHub → AnatomyPanel → retargetHmrForMotionSpec (не дефолт 178/80)', () => {
    saveAnthropometryRecord({
      anthropometry: defaultAnthropometry({ sex: 'MALE', heightCm: 200, bodyWeightKg: 95 }),
    });
    hmrRetargetSpy.calls.length = 0;
    render(<BiomechanicsLabHub initialSection="anatomy" />);
    fireEvent.click(screen.getByTestId('anatomy-mode-live'));
    fireEvent.click(screen.getByTestId('live-anatomy-pose-toggle'));
    expect(screen.getByTestId('live-anatomy-pose-controls').getAttribute('data-pose-on')).toBe('true');
    expect(hmrRetargetSpy.calls.length).toBeGreaterThan(0);
    const lastArgs = hmrRetargetSpy.calls[hmrRetargetSpy.calls.length - 1];
    const passed = lastArgs[2] as { heightCm?: number; bodyWeightKg?: number } | null | undefined;
    expect(passed?.heightCm).toBe(200);
    expect(passed?.bodyWeightKg).toBe(95);
  });
});

// ── Моки для 2-фото скана (как в biomechanics-lab-hub.test.tsx) ──
function createFakeImage(mode: 'load' | 'error' | 'hang') {
  return class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    width = 1280;
    height = 778;
    private _src = '';
    set src(value: string) {
      this._src = value;
      if (!value) return;
      if (mode === 'load') queueMicrotask(() => this.onload?.());
      else if (mode === 'error') queueMicrotask(() => this.onerror?.());
    }
    get src() {
      return this._src;
    }
  };
}

/** 33 валидные точки MediaPipe Pose для measureFromPose/scanTwoPhotos. */
function makeScanLandmarks() {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  const set = (i: number, x: number, y: number) => {
    lm[i] = { x, y, z: 0, visibility: 0.95 };
  };
  set(0, 0.5, 0.12);
  set(11, 0.42, 0.3);
  set(12, 0.58, 0.3);
  set(13, 0.37, 0.42);
  set(14, 0.63, 0.42);
  set(15, 0.34, 0.54);
  set(16, 0.66, 0.54);
  set(23, 0.45, 0.55);
  set(24, 0.55, 0.55);
  set(25, 0.45, 0.72);
  set(26, 0.55, 0.72);
  set(27, 0.45, 0.9);
  set(28, 0.55, 0.9);
  return lm;
}
