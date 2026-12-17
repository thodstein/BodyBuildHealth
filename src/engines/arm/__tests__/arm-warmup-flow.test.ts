/**
 * arm-warmup-flow.test.ts — wave 10: рампа разминки, заминка, мобилити-флоу
 * и предстоловая рутина (arm-warmup.engine.ts).
 *
 * Существующий buildArmWarmup(kind) заморожен 1-в-1; новые билдеры additive,
 * детерминированы (без Date/random), минуты рампы сходятся с buildArmWarmup,
 * фокусы мобилити объединяются с fails и дедуплицируются по title.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ARM_COOLDOWN_PROTOCOL,
  ARM_MOBILITY_FLOWS,
  ARM_PRETABLE_ROUTINE,
  buildArmCooldown,
  buildArmMobilityFlow,
  buildArmWarmup,
  buildArmWarmupRamp,
  type ArmMobilityDrillTarget,
} from '../arm-warmup.engine';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-warmup.engine.ts'), 'utf8');

const BASE_STEPS = [
  { title: 'Кардио 3–5 мин', dose: 'лёгкое, до тепла' },
  { title: 'Плечи: махи + вращения + band traction', dose: '2×15' },
  { title: 'Локти: сгибания/разгибания лёгкие', dose: '2×20' },
  { title: 'Кисти: вращения + сгибания/разгибания', dose: '2×20' },
  { title: 'Пронация/супинация с резинкой', dose: '2×15 каждая' },
];

const WARMUP_KINDS = ['heavy', 'pump', 'tech', 'table', 'grip'] as const;
const MOBILITY_FOCUSES = ['none', 'wrist', 'forearm', 'elbow'] as const;
const VALID_TARGETS: ArmMobilityDrillTarget[] = ['wrist', 'forearm', 'elbow', 'general'];
const DOSE_UNIT = /(^|[^а-яёa-z])(мг|мл)([^а-яёa-z]|$)/i;

describe('arm-warmup: базовый buildArmWarmup не изменился', () => {
  it('heavy (и fallback) — 10 мин, 6 шагов', () => {
    const expected = {
      minutes: 10,
      steps: [
        ...BASE_STEPS,
        { title: 'Разминочные подходы первого упражнения', dose: '2–5 подходов (wrist curl — до 5)' },
      ],
      readyGoRehearsal: false,
      note: 'Тяж/памп: 10 мин + 2–5 разминочных подходов.',
    };
    expect(buildArmWarmup('heavy')).toEqual(expected);
    expect(buildArmWarmup()).toEqual(expected);
    expect(buildArmWarmup('unknown_kind')).toEqual(expected);
  });

  it('pump — тот же тяж/памп-протокол 10 мин', () => {
    const expected = {
      minutes: 10,
      steps: [
        ...BASE_STEPS,
        { title: 'Разминочные подходы первого упражнения', dose: '2–5 подходов (wrist curl — до 5)' },
      ],
      readyGoRehearsal: false,
      note: 'Тяж/памп: 10 мин + 2–5 разминочных подходов.',
    };
    expect(buildArmWarmup('pump')).toEqual(expected);
  });

  it('tech — 8 мин, 5 шагов, ready-go репетиция', () => {
    expect(buildArmWarmup('tech')).toEqual({
      minutes: 8,
      steps: [...BASE_STEPS],
      readyGoRehearsal: true,
      note: 'Техника: 8 мин, затем 3–4 спец-дрилла перед базой (StrengthLog).',
    });
  });

  it('table — 12 мин, 7 шагов, изометрия + ready-go', () => {
    expect(buildArmWarmup('table')).toEqual({
      minutes: 12,
      steps: [
        ...BASE_STEPS,
        { title: 'Изометрия у стола 50%', dose: '3×10с' },
        { title: 'Ready-go репетиция 30%', dose: '6×3с (только тайминг)' },
      ],
      readyGoRehearsal: true,
      note: 'Стол: 12 мин + iso + 30% ready-go. Без борьбы на разминке.',
    });
  });

  it('grip — 10 мин, 7 шагов, rice-bucket + имплемент', () => {
    expect(buildArmWarmup('grip')).toEqual({
      minutes: 10,
      steps: [
        ...BASE_STEPS,
        { title: 'Rice-bucket', dose: '1 мин' },
        { title: 'Рабочий имплемент 50%', dose: '2×8 легко' },
      ],
      readyGoRehearsal: false,
      note: 'Хват: rice-bucket + лёгкий имплемент, экстензоры в конце сессии.',
    });
  });

  it('все 5 видов: минуты 8–12, шаги непустые', () => {
    for (const kind of WARMUP_KINDS) {
      const w = buildArmWarmup(kind);
      expect(w.minutes, kind).toBeGreaterThanOrEqual(8);
      expect(w.minutes, kind).toBeLessThanOrEqual(12);
      expect(w.steps.length, kind).toBeGreaterThan(0);
    }
  });
});

describe('buildArmWarmupRamp — фазы разминки', () => {
  it('3–4 фазы, сумма минут = buildArmWarmup(kind).minutes, шаги сохранены по порядку', () => {
    for (const kind of WARMUP_KINDS) {
      const base = buildArmWarmup(kind);
      const ramp = buildArmWarmupRamp(kind);
      expect(ramp.minutes, kind).toBe(base.minutes);
      expect(ramp.phases.length, kind).toBeGreaterThanOrEqual(3);
      expect(ramp.phases.length, kind).toBeLessThanOrEqual(4);
      expect(
        ramp.phases.reduce((sum, p) => sum + p.minutes, 0),
        kind,
      ).toBe(base.minutes);
      for (const phase of ramp.phases) {
        expect(phase.name.trim().length, kind).toBeGreaterThan(0);
        expect(phase.minutes, `${kind}:${phase.name}`).toBeGreaterThan(0);
        expect(phase.steps.length, `${kind}:${phase.name}`).toBeGreaterThan(0);
      }
      expect(
        ramp.phases.flatMap((p) => p.steps.map((s) => s.title)),
        kind,
      ).toEqual(base.steps.map((s) => s.title));
      expect(ramp.note).toMatch(/практика|эвристика/);
      expect(ramp.note).toMatch(/не медицинская рекомендация/);
    }
  });

  it('table: изометрия + ready-go отдельными фазами; grip: rice-bucket/имплемент; tech: 3 фазы', () => {
    const table = buildArmWarmupRamp('table');
    expect(table.phases.map((p) => p.name)).toContain('Подготовка к столу: изометрия');
    expect(table.phases.map((p) => p.name)).toContain('Готовность: ready-go 30%');
    expect(table.phases.length).toBe(4);

    const grip = buildArmWarmupRamp('grip');
    expect(grip.phases.map((p) => p.name)).toContain('Хват-активация: rice-bucket');
    expect(grip.phases.map((p) => p.name)).toContain('Готовность хвата: имплемент 50%');
    expect(grip.phases.length).toBe(4);

    const tech = buildArmWarmupRamp('tech');
    expect(tech.phases.length).toBe(3);
    expect(tech.minutes).toBe(8);
  });

  it('неизвестный kind / prototype-ключи → fallback heavy; регистр не важен', () => {
    const heavy = buildArmWarmupRamp('heavy');
    for (const bad of ['mystery', 'constructor', '__proto__', 'toString', '', undefined, null]) {
      expect(buildArmWarmupRamp(bad as any), String(bad)).toEqual(heavy);
    }
    expect(buildArmWarmupRamp('TABLE')).toEqual(buildArmWarmupRamp('table'));
    expect(buildArmWarmupRamp('Grip')).toEqual(buildArmWarmupRamp('grip'));
  });
});

describe('ARM_COOLDOWN_PROTOCOL / buildArmCooldown — заминка', () => {
  it('5–6 практических шагов, минуты и честная пометка', () => {
    expect(ARM_COOLDOWN_PROTOCOL.steps.length).toBeGreaterThanOrEqual(5);
    expect(ARM_COOLDOWN_PROTOCOL.steps.length).toBeLessThanOrEqual(6);
    for (const step of ARM_COOLDOWN_PROTOCOL.steps) {
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.dose.trim().length).toBeGreaterThan(0);
      expect(`${step.title} ${step.dose}`).not.toMatch(DOSE_UNIT);
    }
    expect(ARM_COOLDOWN_PROTOCOL.note).toMatch(/практика/i);
    expect(ARM_COOLDOWN_PROTOCOL.note).toMatch(/без боли/);
    expect(ARM_COOLDOWN_PROTOCOL.note).toMatch(/не медицинская рекомендация/);
    expect(ARM_COOLDOWN_PROTOCOL.steps.map((s) => s.title).join(' ')).toMatch(/кардио/i);
    expect(ARM_COOLDOWN_PROTOCOL.steps.map((s) => s.title).join(' ')).toMatch(/Дыхание/i);
  });

  it('buildArmCooldown: возвращает копию протокола, kind безопасен', () => {
    expect(buildArmCooldown()).toEqual(ARM_COOLDOWN_PROTOCOL);
    const table = buildArmCooldown('table');
    expect(table.minutes).toBe(ARM_COOLDOWN_PROTOCOL.minutes);
    expect(table.steps).toEqual(ARM_COOLDOWN_PROTOCOL.steps);
    expect(table.note).toMatch(/Экстензоры предплечья/);
    expect(buildArmCooldown('unknown').note).toBe(ARM_COOLDOWN_PROTOCOL.note);
    expect(buildArmCooldown('constructor').note).toBe(ARM_COOLDOWN_PROTOCOL.note);
    expect(buildArmCooldown('grip').steps.length).toBe(ARM_COOLDOWN_PROTOCOL.steps.length);

    const copy = buildArmCooldown('heavy');
    copy.steps[0].title = 'mutated';
    expect(ARM_COOLDOWN_PROTOCOL.steps[0].title).not.toBe('mutated');
  });
});

describe('ARM_MOBILITY_FLOWS / buildArmMobilityFlow — мобилити', () => {
  it('дефолт none → общий флоу из 3 дриллов с пометкой практики', () => {
    const flow = buildArmMobilityFlow();
    expect(flow.focus).toEqual(['none']);
    expect(flow.drills.length).toBe(3);
    expect(flow.drills).toEqual(ARM_MOBILITY_FLOWS.none);
    expect(flow.note).toMatch(/практика/i);
    expect(flow.note).toMatch(/без боли/);
    expect(flow.note).toMatch(/не медицинская рекомендация/);
  });

  it('wrist/forearm/elbow: 3–5 дриллов, валидные target, критерии ROM из arm-mobility', () => {
    for (const focus of ['wrist', 'forearm', 'elbow'] as const) {
      const flow = buildArmMobilityFlow(focus);
      expect(flow.focus).toEqual([focus]);
      expect(flow.drills.length).toBeGreaterThanOrEqual(3);
      expect(flow.drills.length).toBeLessThanOrEqual(5);
      for (const drill of flow.drills) {
        expect(drill.title.trim().length, focus).toBeGreaterThan(0);
        expect(drill.dose.trim().length, focus).toBeGreaterThan(0);
        expect(VALID_TARGETS, `${focus}:${drill.title}`).toContain(drill.target);
      }
    }
    expect(
      buildArmMobilityFlow('wrist')
        .drills.map((d) => d.title)
        .join(' '),
    ).toMatch(/≥80°\/≥70°/);
    expect(
      buildArmMobilityFlow('forearm')
        .drills.map((d) => d.title)
        .join(' '),
    ).toMatch(/Пронация\/супинация/);
    expect(
      buildArmMobilityFlow('elbow')
        .drills.map((d) => d.title)
        .join(' '),
    ).toMatch(/разгибание/);
  });

  it('fails объединяются с фокусом, дубли по title убираются', () => {
    const union = buildArmMobilityFlow('wrist', { fails: ['forearm'] });
    expect(union.focus).toEqual(['wrist', 'forearm']);
    expect(union.drills.some((d) => d.target === 'wrist')).toBe(true);
    expect(union.drills.some((d) => d.target === 'forearm')).toBe(true);
    const titles = union.drills.map((d) => d.title);
    expect(new Set(titles).size).toBe(titles.length);

    const dedup = buildArmMobilityFlow('forearm', { fails: ['elbow', 'elbow'] });
    expect(dedup.focus).toEqual(['forearm', 'elbow']);
    const t2 = dedup.drills.map((d) => d.title);
    expect(new Set(t2).size).toBe(t2.length);
    expect(t2.filter((t) => t === 'Изометрия лёгкая').length).toBe(1);
    expect(dedup.drills.length).toBe(ARM_MOBILITY_FLOWS.forearm.length + ARM_MOBILITY_FLOWS.elbow.length - 1);

    const failOnly = buildArmMobilityFlow('none', { fails: ['elbow'] });
    expect(failOnly.focus).toEqual(['elbow']);
    expect(failOnly.drills).toEqual(ARM_MOBILITY_FLOWS.elbow);

    const sameFocus = buildArmMobilityFlow('wrist', { fails: ['wrist', 'forearm'] });
    expect(sameFocus.focus).toEqual(['wrist', 'forearm']);
  });

  it('неизвестный фокус/proto-ключи → общий флоу; пустые/битые opts безопасны', () => {
    const general = buildArmMobilityFlow('none');
    for (const bad of ['constructor', '__proto__', 'toString', 'bogus', '', null, undefined]) {
      expect(buildArmMobilityFlow(bad as any), String(bad)).toEqual(general);
    }
    expect(buildArmMobilityFlow('wrist', { fails: null })).toEqual(buildArmMobilityFlow('wrist'));
    expect(buildArmMobilityFlow('wrist', null)).toEqual(buildArmMobilityFlow('wrist'));
    expect(buildArmMobilityFlow('wrist', { fails: [] })).toEqual(buildArmMobilityFlow('wrist'));
    expect(buildArmMobilityFlow('none', { fails: ['__proto__', 'constructor'] as any })).toEqual(general);
    expect(buildArmMobilityFlow('constructor', { fails: ['wrist'] }).focus).toEqual(['wrist']);
    expect(buildArmMobilityFlow('WRIST')).toEqual(buildArmMobilityFlow('wrist'));
  });

  it('возвращённые дриллы — копии, константа не мутируется', () => {
    const flow = buildArmMobilityFlow('wrist');
    flow.drills[0].title = 'mutated';
    expect(ARM_MOBILITY_FLOWS.wrist[0].title).not.toBe('mutated');
  });
});

describe('ARM_PRETABLE_ROUTINE — готовность к столу', () => {
  it('5–8 мин, шаги из buildArmWarmup(table): band traction + ready-go + pron/sup', () => {
    expect(ARM_PRETABLE_ROUTINE.minutes).toBeGreaterThanOrEqual(5);
    expect(ARM_PRETABLE_ROUTINE.minutes).toBeLessThanOrEqual(8);
    expect(ARM_PRETABLE_ROUTINE.steps.length).toBeGreaterThanOrEqual(4);
    const blob = JSON.stringify(ARM_PRETABLE_ROUTINE);
    expect(blob).toMatch(/band traction/i);
    expect(blob).toMatch(/Ready-go репетиция 30%/i);
    expect(blob).toMatch(/Пронация\/супинация/);
    expect(ARM_PRETABLE_ROUTINE.note).toMatch(/практика|эвристика/);
    expect(ARM_PRETABLE_ROUTINE.note).toMatch(/без борьбы/);
    expect(ARM_PRETABLE_ROUTINE.note).toMatch(/не медицинская рекомендация/);
    const tableTitles = buildArmWarmup('table').steps.map((s) => s.title);
    for (const step of ARM_PRETABLE_ROUTINE.steps) expect(tableTitles).toContain(step.title);
  });
});

describe('arm-warmup: детерминизм и practice guard', () => {
  it('повторные вызовы идентичны; в исходнике нет Date/random', () => {
    for (const kind of WARMUP_KINDS) {
      expect(buildArmWarmupRamp(kind), kind).toEqual(buildArmWarmupRamp(kind));
      expect(buildArmCooldown(kind), kind).toEqual(buildArmCooldown(kind));
    }
    for (const focus of MOBILITY_FOCUSES) {
      expect(buildArmMobilityFlow(focus), focus).toEqual(buildArmMobilityFlow(focus));
    }
    expect(buildArmMobilityFlow('forearm', { fails: ['elbow'] })).toEqual(
      buildArmMobilityFlow('forearm', { fails: ['elbow'] }),
    );
    expect(SRC).not.toMatch(/Math\.random|Date\.now|new Date\b/);
  });

  it('в текстах нет дозовых единиц мг/мл', () => {
    const blobs = [
      ...WARMUP_KINDS.flatMap((kind) => [buildArmWarmupRamp(kind), buildArmCooldown(kind)]),
      ...MOBILITY_FOCUSES.map((focus) => buildArmMobilityFlow(focus)),
      buildArmMobilityFlow('forearm', { fails: ['elbow'] }),
      ARM_PRETABLE_ROUTINE,
      ARM_COOLDOWN_PROTOCOL,
      ...Object.values(ARM_MOBILITY_FLOWS),
    ].map((x) => JSON.stringify(x));
    for (const blob of blobs) expect(blob).not.toMatch(DOSE_UNIT);
  });
});
