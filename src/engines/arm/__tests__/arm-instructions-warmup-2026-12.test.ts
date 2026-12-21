/**
 * arm-instructions-warmup-2026-12.test.ts — wave 4 ARM:
 * глубина инструкций упражнений (cues/tempo/progression/печать/XLSX) и
 * маппинг вида разминки ARM из сигналов ввода (armlifting → grip,
 * armwrestling heavy/pump/tech/table, fallback heavy без падений).
 */
import { describe, it, expect } from 'vitest';
import * as XLSXNS from 'xlsx';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { armExerciseWhy, armExerciseWhyText } from '../arm-exercise-why';
import { buildArmPrintHtml } from '../arm-export.engine';
import { buildArmXlsxBuffer } from '../arm-xlsx-export';
import { applyArmPro, resolveArmWarmupKind } from '../arm-pro-integration.engine';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

const BASE: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 2,
};

function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function makePlan(discipline = 'armwrestling'): any {
  const built: any = buildArmPlan({ ...BASE, discipline });
  return finalizeArmPlan(built, { level: 'intermediate' });
}

function withFirstExercise(plan: any, exerciseId: string): any {
  const baseEx = plan.weeks[0].sessions[0].exercises[0];
  return {
    ...plan,
    weeks: [
      {
        ...plan.weeks[0],
        sessions: [
          {
            ...plan.weeks[0].sessions[0],
            exercises: [{ ...baseEx, exerciseId, name: `Упр ${exerciseId}` }],
          },
        ],
      },
    ],
  };
}

describe('armExerciseWhy — глубина инструкций (cues/tempo/progression)', () => {
  it('все 167 упражнений: cues 2–5 непустых, детерминированно; tempo/progression заполнены', () => {
    expect(ARM_EXERCISES.length).toBe(167);
    for (const ex of ARM_EXERCISES) {
      const w = armExerciseWhy(ex.id)!;
      expect(w, ex.id).not.toBeNull();
      expect(Array.isArray(w.cues), ex.id).toBe(true);
      expect(w.cues.length, ex.id).toBeGreaterThanOrEqual(2);
      expect(w.cues.length, ex.id).toBeLessThanOrEqual(5);
      for (const cue of w.cues) expect(cue.trim().length, ex.id).toBeGreaterThan(0);
      expect(w.tempo?.trim(), ex.id).toBeTruthy();
      expect(w.progression?.trim(), ex.id).toBeTruthy();
      const again = armExerciseWhy(ex.id)!;
      expect(again.cues, ex.id).toEqual(w.cues);
      expect(again.tempo, ex.id).toBe(w.tempo);
      expect(again.peak, ex.id).toBe(w.peak);
      expect(again.stretch, ex.id).toBe(w.stretch);
    }
  });

  it('tempo/peak/stretch выводятся только из флагов каталога (pauseSeconds/peakContraction/stretchPhase)', () => {
    const belt = armExerciseWhy('wrist_curl_belt')!;
    expect(belt.tempo).toBe('пауза 1 с · пиковое сокращение · растянутая фаза');
    expect(belt.peak).toBe('пиковое сокращение');
    expect(belt.stretch).toBe('растянутая фаза');
    expect(belt.cues.length).toBeGreaterThanOrEqual(2);

    const ext = armExerciseWhy('wrist_ext_bb')!;
    expect(ext.tempo).toBe('пауза 1 с');
    expect(ext.peak).toBeUndefined();
    expect(ext.stretch).toBeUndefined();

    const roller = armExerciseWhy('wrist_roller')!;
    expect(roller.tempo).toBe('без паузы');
    expect(roller.peak).toBeUndefined();
    expect(roller.stretch).toBeUndefined();

    const farmer = armExerciseWhy('farmer_walk_fat')!;
    expect(farmer.tempo).toBe('пиковое сокращение');
    expect(farmer.peak).toBe('пиковое сокращение');
    expect(farmer.stretch).toBeUndefined();
  });

  it('armExerciseWhyText включает cues и tempo; неизвестный id — пусто', () => {
    const w = armExerciseWhy('wrist_curl_belt')!;
    const text = armExerciseWhyText('wrist_curl_belt');
    expect(text).toContain(w.cues[0]);
    expect(text).toContain('Техника:');
    expect(text).toContain(`Темп: ${w.tempo}.`);
    expect(armExerciseWhyText('unknown_id_xyz')).toBe('');
  });
});

describe('cues/tempo в печати и XLSX', () => {
  it('print содержит cues/tempo/progression и экранирует <=120 из подсказки', () => {
    const why = armExerciseWhy('wrist_curl_belt')!;
    expect(why.cues.join(' ')).toContain('<=120');
    const html = buildArmPrintHtml(withFirstExercise(makePlan(), 'wrist_curl_belt'));
    expect(html).toContain('🎯 Техника:');
    expect(html).toContain(why.cues.map(esc).join(' · '));
    expect(html).toContain('⏱ Темп/акценты:');
    expect(html).toContain(esc(why.tempo!));
    expect(html).toContain(esc(why.progression!));
    expect(html).toContain('&lt;=120');
  });

  it('XLSX «Упражнения»: колонки «Техника (cues)» и «Темп/пауза» заполнены для известного упражнения', async () => {
    const why = armExerciseWhy('wrist_curl_belt')!;
    const buf = await buildArmXlsxBuffer(withFirstExercise(makePlan(), 'wrist_curl_belt'));
    const wb = XLSX.read(buf, { type: 'array' });
    const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets['Упражнения'], { header: 1, defval: '' });
    expect(rows[0]).toContain('Техника (cues)');
    expect(rows[0]).toContain('Темп/пауза');
    expect(rows[1][7]).toBe(why.cues.join('; '));
    expect(rows[1][8]).toBe(why.tempo);
  });
});

describe('resolveArmWarmupKind — вид разминки из сигналов ввода', () => {
  it('дисциплины: armlifting → grip, hybrid → grip, armwrestling без сигналов → heavy', () => {
    expect(resolveArmWarmupKind({ discipline: 'armlifting' })).toBe('grip');
    expect(resolveArmWarmupKind({ discipline: 'hybrid' })).toBe('grip');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling' })).toBe('heavy');
    expect(resolveArmWarmupKind({})).toBe('heavy');
    expect(resolveArmWarmupKind({ discipline: 'mystery_xyz' })).toBe('heavy');
    expect(resolveArmWarmupKind(null)).toBe('heavy');
    expect(resolveArmWarmupKind(undefined)).toBe('heavy');
    expect(resolveArmWarmupKind('unknown' as any)).toBe('heavy');
  });

  it('armwrestling: характер дня тяж/памп/техника/стол и алиасы → соответствующий kind', () => {
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', dayCharacter: 'тяж' })).toBe('heavy');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', character: 'heavy' })).toBe('heavy');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', character: 'памп' })).toBe('pump');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', dayCharacter: 'pump' })).toBe('pump');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', sessionCharacter: 'техника' })).toBe('tech');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', dayCharacter: 'tech' })).toBe('tech');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', dayCharacter: 'стол' })).toBe('table');
  });

  it('день стола/симуляция, явный warmupKind и gripFocus', () => {
    // tableSession — tendon-fuel, НЕ тип дня; gripFocus — дефолт UI, НЕ тип дня
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', tableSession: true })).toBe('heavy');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', contestSim: true })).toBe('heavy');
    expect(resolveArmWarmupKind({ discipline: 'armlifting', tableSession: true })).toBe('grip');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', gripFocus: 'support', tableSession: true })).toBe(
      'heavy',
    );
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', tableDay: true })).toBe('table');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', warmupKind: 'tech' })).toBe('tech');
    expect(resolveArmWarmupKind({ discipline: 'armlifting', warmupKind: 'pump' })).toBe('pump');
    expect(resolveArmWarmupKind({ discipline: 'armwrestling', gripFocus: 'pinch' })).toBe('heavy');
  });
});

describe('applyArmPro — разминка в rationale (не дефолтный heavy для armlifting)', () => {
  const warmupLine = (rationale: string[]) => rationale.find((l) => l.startsWith('Разминка')) || '';

  it('armlifting → grip-разминка (Rice-bucket) в applyArmPro, плане и печати', () => {
    const pro = applyArmPro({ ...BASE, discipline: 'armlifting' } as any);
    const line = warmupLine(pro.rationale);
    expect(line).toContain('Разминка (хват, 10 мин)');
    expect(line).toContain('Rice-bucket');
    expect(line).not.toContain('Разминка (тяжёлая');

    const plan = makePlan('armlifting');
    expect(plan.rationale.some((l: string) => l.startsWith('Разминка (хват'))).toBe(true);
    const html = buildArmPrintHtml(plan);
    expect(html).toContain('Разминка (хват');
    expect(html).toContain('Rice-bucket');
  });

  it('armwrestling: тяж/памп/техника/стол дают разные kind и чеклист', () => {
    const heavy = warmupLine(applyArmPro({ ...BASE, dayCharacter: 'тяж' } as any).rationale);
    expect(heavy).toContain('Разминка (тяжёлая, 10 мин)');
    expect(heavy).toContain('Разминочные подходы первого упражнения');

    const pump = warmupLine(applyArmPro({ ...BASE, character: 'памп' } as any).rationale);
    expect(pump).toContain('Разминка (памп, 10 мин)');
    expect(pump).toContain('Тяж/памп');

    const tech = warmupLine(applyArmPro({ ...BASE, sessionCharacter: 'техника' } as any).rationale);
    expect(tech).toContain('Разминка (техника, 8 мин)');
    expect(tech).toContain('спец-дрилла');

    const table = warmupLine(applyArmPro({ ...BASE, tableDay: true } as any).rationale);
    expect(table).toContain('Разминка (стол, 12 мин)');
    expect(table).toContain('Изометрия у стола 50%');

    // Реальная форма входа UI: tendon-fuel tableSession + дефолтный gripFocus
    // НЕ должны превращать обычный армрестлинг-план в table/grip-разминку.
    const uiDefault = warmupLine(
      applyArmPro({ ...BASE, discipline: 'armwrestling', gripFocus: 'support', tableSession: true } as any).rationale,
    );
    expect(uiDefault).toContain('Разминка (тяжёлая, 10 мин)');
  });
});

describe('exercise cues: без осколков десятичных/версий', () => {
  it('cues не рвут десятичные и версии (CoC No.1.5, Rolling Thunder WR 130.5)', () => {
    for (const e of ARM_EXERCISES as any[]) {
      const why = armExerciseWhy(String(e.id));
      expect(why, String(e.id)).toBeTruthy();
      expect(why!.cues.length, String(e.id)).toBeGreaterThanOrEqual(2);
      for (const c of why!.cues) {
        expect(c.trim().length, `${e.id}: пустой cue`).toBeGreaterThan(0);
        expect(c.trim(), `${e.id}: осколок`).not.toMatch(/^(No|\d+|\d+\s+\d+|\d+\s*кг)$/);
      }
    }
    const coc = armExerciseWhy('coc_no1_5')!;
    expect(coc.cues.join(' ')).toMatch(/1\.5/);
    const rt = armExerciseWhy('rolling_thunder')!;
    expect(rt.cues.join(' ')).not.toMatch(/\b130\b(?!\.5)/);
  });
});
