/**
 * combat-g14-fight-sim.test.ts — G14: структурная симуляция боя (раунды/EMOM).
 *
 * Блок живёт только при явном `fightSim === true`, поэтому старый план не
 * меняется. Числа — канон `cardio-combat-8` (3 мин работы / 1 мин отдыха) и
 * ФАКТИЧЕСКАЯ длительность сессии; индивидуальный норматив не заявляется.
 * Раунды не переполняют сессию: `floor(мин*60 / (работа+отдых))`, кап 8,
 * меньше 3 — блока нет (не выдумываем).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSXNS from 'xlsx';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { conditioningSessionsForWeek, type ConditioningSession } from '../combat-conditioning.engine';
import {
  buildCombatFightSim,
  combatFightSimMetaValue,
  combatFightSimSummary,
  formatCombatFightSimLine,
  FIGHT_SIM_REST_SEC,
  FIGHT_SIM_WORK_SEC,
} from '../combat-fight-sim.engine';
import { TAPER_COND, TAPER_DELOAD } from '../combat-taper.engine';
import { buildCombatPrintHtml } from '../combat-print.engine';
import { buildCombatXlsxBuffer, buildCombatXlsxHtml } from '../combat-xlsx.engine';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

const mkPlan = (over: Record<string, any> = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'camp',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      ...over,
    } as any),
  );

const condSessions = (plan: any): ConditioningSession[] =>
  ((plan.conditioning?.sessions || []) as ConditioningSession[][]).flat();

const FLAG_ON = { fightSim: true } as any;

/** Ожидаемое число полных циклов «работа+отдых» в сессии (кап 8). */
const fittingRounds = (durationMin: number, workSec: number, restSec: number) =>
  Math.min(8, Math.floor((durationMin * 60) / (workSec + restSec)));

describe('G14: блок включается только флагом', () => {
  it('без флага (и с явным false) поля нет, conditioning/недели не меняются', () => {
    const base = mkPlan();
    const off = mkPlan({ fightSim: false });
    expect(condSessions(base).some((s) => 'fightSim' in s)).toBe(false);
    expect(condSessions(off).some((s) => 'fightSim' in s)).toBe(false);
    expect(JSON.stringify(off.conditioning)).toBe(JSON.stringify(base.conditioning));
    expect(JSON.stringify(off.weeksData)).toBe(JSON.stringify(base.weeksData));

    // чистая функция без флага — null (нет поля/входа → нет блока)
    expect(buildCombatFightSim({} as any, { modality: 'lactic', durationMin: 24 })).toBeNull();
    expect(buildCombatFightSim(null, { modality: 'lactic', durationMin: 24 })).toBeNull();
  });

  it('не lactic/mixed — блока нет даже при флаге', () => {
    for (const modality of ['alactic', 'aerobic', 'off'] as const) {
      expect(buildCombatFightSim(FLAG_ON, { modality, durationMin: 24 })).toBeNull();
    }
    expect(buildCombatFightSim(FLAG_ON, { modality: 'mixed', durationMin: 24 })).toBeTruthy();
  });

  it('нет/битая длительность — null, а не выдуманные раунды', () => {
    expect(buildCombatFightSim(FLAG_ON, { modality: 'lactic' } as any)).toBeNull();
    expect(buildCombatFightSim(FLAG_ON, { modality: 'lactic', durationMin: 0 })).toBeNull();
    expect(buildCombatFightSim(FLAG_ON, { modality: 'lactic', durationMin: Number.NaN })).toBeNull();
  });
});

describe('G14: lactic — канон раундов и детерминизм', () => {
  it('каждая lactic-сессия: канон 180/60, раунды влезают в длительность', () => {
    const plan = mkPlan({ fightSim: true });
    const lactic = condSessions(plan).filter((s) => s.modality === 'lactic');
    expect(lactic.length).toBeGreaterThan(0);
    for (const s of lactic) {
      const fs = s.fightSim!;
      expect(fs).toBeTruthy();
      // 3 мин работы длиннее минуты → раунды, а не EMOM
      expect(fs.mode).toBe('rounds');
      expect(fs.workSec).toBe(FIGHT_SIM_WORK_SEC);
      expect(fs.restSec).toBe(FIGHT_SIM_REST_SEC);
      expect(fs.rounds).toBe(fittingRounds(s.durationMin || 0, fs.workSec, fs.restSec));
      expect(fs.rounds).toBeGreaterThanOrEqual(3);
      expect(fs.rounds).toBeLessThanOrEqual(8);
      expect(fs.rounds * (fs.workSec + fs.restSec)).toBeLessThanOrEqual((s.durationMin || 0) * 60);
    }
    // остальные модальности блока не получают
    for (const s of condSessions(plan).filter((x) => x.modality !== 'lactic' && x.modality !== 'mixed')) {
      expect(s.fightSim).toBeUndefined();
    }
    // детерминизм: тот же вход → тот же conditioning
    expect(JSON.stringify(condSessions(mkPlan({ fightSim: true })))).toBe(JSON.stringify(condSessions(plan)));
  });

  it('план с фактической lactic-модальностью (endurance/camp): блок есть и в границах', () => {
    for (const goal of ['endurance', 'camp'] as const) {
      const plan = mkPlan({ goal, fightSim: true });
      const lactic = condSessions(plan).filter((s) => s.modality === 'lactic');
      expect(lactic.length, goal).toBeGreaterThan(0);
      for (const s of lactic) {
        const fs = s.fightSim;
        expect(fs, `${goal} ${s.id}`).toBeTruthy();
        expect(fs!.rounds).toBeGreaterThanOrEqual(3);
        expect(fs!.rounds).toBeLessThanOrEqual(8);
        expect(fs!.rounds * (fs!.workSec + fs!.restSec)).toBeLessThanOrEqual((s.durationMin || 0) * 60);
      }
    }
  });

  it('делод/тапер: движок не выдаёт lactic — блок честно не выдумывается', () => {
    // deload/taper у этих целей уходят в aerobic/alactic — lactic-сессий там нет.
    expect(conditioningSessionsForWeek(4, 'deload', 'camp', 0).some((s) => s.modality === 'lactic')).toBe(false);
    expect(conditioningSessionsForWeek(8, 'taper', 'endurance', 0).some((s) => s.modality === 'lactic')).toBe(false);
    const plan = mkPlan({ fightSim: true });
    plan.weeksData.forEach((wk, wi) => {
      if (!wk.deload && !wk.taper) return;
      for (const s of plan.conditioning!.sessions[wi] || []) expect(s.fightSim).toBeUndefined();
    });
  });

  it('fightMinutes становится рабочим отрезком (кламп 1..12 мин), ≤60 с — EMOM', () => {
    const plan = mkPlan({ fightSim: true, fightMinutes: 5 });
    const all = condSessions(plan).filter((s) => s.fightSim);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((s) => s.fightSim!.workSec === 300)).toBe(true);
    expect(formatCombatFightSimLine(all[0].fightSim)).toMatch(/^Раунды: \d+×5 мин \/ 1 мин$/);
    for (const s of all) {
      expect(s.fightSim!.rounds * (s.fightSim!.workSec + s.fightSim!.restSec)).toBeLessThanOrEqual(
        (s.durationMin || 0) * 60,
      );
    }

    // 99 мин клампятся к 12; 60-мин сессия вмещает 4 полных цикла 12+1 мин
    const clamped = buildCombatFightSim({ fightSim: true, fightMinutes: 99 } as any, {
      modality: 'lactic',
      durationMin: 60,
    })!;
    expect(clamped.workSec).toBe(12 * 60);
    expect(clamped.rounds).toBe(4);

    // 1 мин работы → EMOM (каждую минуту), 10 циклов → кап 8, переполнения нет
    const emom = buildCombatFightSim({ fightSim: true, fightMinutes: 1 } as any, {
      modality: 'lactic',
      durationMin: 20,
    })!;
    expect(emom.mode).toBe('emom');
    expect(formatCombatFightSimLine(emom)).toBe('EMOM: 8×1 мин');
    expect(emom.rounds * (emom.workSec + emom.restSec)).toBeLessThanOrEqual(20 * 60);
  });

  it.each([1, 5, 12])('fightMinutes %i: раунды не переполняют сессию (или блок честно отсутствует)', (fightMinutes) => {
    const workSec = Math.round(Math.min(12, Math.max(1, fightMinutes)) * 60);
    for (const durationMin of [14, 20, 24, 28, 32, 45]) {
      const fs = buildCombatFightSim({ fightSim: true, fightMinutes } as any, {
        modality: 'lactic',
        durationMin,
      });
      const fits = Math.floor((durationMin * 60) / (workSec + FIGHT_SIM_REST_SEC));
      if (fits < 3) {
        // в сессию влезает меньше 3 раундов — норматив не выдумываем
        expect(fs, `${fightMinutes}м/${durationMin}′`).toBeNull();
      } else {
        expect(fs, `${fightMinutes}м/${durationMin}′`).toBeTruthy();
        expect(fs!.rounds).toBe(Math.min(8, fits));
        expect(fs!.rounds * (fs!.workSec + fs!.restSec)).toBeLessThanOrEqual(durationMin * 60);
      }
    }
  });

  it('rounds следуют фактической длительности: тапер/делод уменьшают раунды', () => {
    const base = conditioningSessionsForWeek(2, 'accumulation', 'camp', 0).find((s) => s.modality === 'lactic')!;
    expect(base).toBeTruthy();
    const at = (durationMin: number) => buildCombatFightSim(FLAG_ON, { modality: 'lactic', durationMin })!;
    const full = at(base.durationMin);
    const deload = at(Math.round(base.durationMin * TAPER_DELOAD));
    const taper = at(Math.round(base.durationMin * TAPER_COND));
    expect(full.rounds).toBe(8); // 32 мин: floor(1920/240)
    expect(deload.rounds).toBe(4); // 32 × 0.6 = 19 мин: floor(1140/240)
    expect(taper.rounds).toBe(5); // 32 × 0.7 = 22 мин: floor(1320/240)
    expect(deload.rounds).toBeLessThan(full.rounds);
    expect(taper.rounds).toBeLessThan(full.rounds);
  });
});

describe('G14: честность текста', () => {
  it('note: канон репозитория, индивидуальный норматив не заявляем, без порогов', () => {
    const fs = buildCombatFightSim(FLAG_ON, { modality: 'lactic', durationMin: 24 })!;
    expect(fs.note).toMatch(/канон/i);
    expect(fs.note).toMatch(/канон раундов\/EMOM/i);
    expect(fs.note).toContain('индивидуальный норматив не заявляем');
    expect(fs.note).toContain('cardio-combat-8');
    expect(fs.note).not.toMatch(/МПК|VO2|пульс|уд\/мин|порог|%/i);
  });

  it('русские подписи строки (UI/печать), без англ. Rounds', () => {
    expect(formatCombatFightSimLine({ mode: 'rounds', rounds: 6, workSec: 180, restSec: 60, note: '' })).toBe(
      'Раунды: 6×3 мин / 1 мин',
    );
    expect(formatCombatFightSimLine({ mode: 'emom', rounds: 5, workSec: 60, restSec: 60, note: '' })).toBe(
      'EMOM: 5×1 мин',
    );
  });
});

describe('G14: UI/печать/XLSX', () => {
  it('UI показывает строку fightSim и ВИДИМУЮ оговорку под ней (source-guard)', () => {
    const view = readFileSync(resolve(__dirname, '../../../ui/screens/combat/CombatPlanView.tsx'), 'utf8');
    expect(view).toContain('formatCombatFightSimLine');
    expect(view).toContain('formatCombatFightSimLine(s.fightSim)');
    expect(view).toContain('data-cb="cond-fightsim"');
    // оговорка — отдельный видимый span, а не только title
    expect(view).toContain('{s.fightSim.note}');
    expect(view).not.toMatch(/cond-fightsim[\s\S]{0,200}?только title/);
    // существующая строка интервалов не заменена
    expect(view).toContain("s.intervals || ''");
  });

  it('G15: бейдж скорости агрегирует min–max как %1ПМ (source-guard)', () => {
    const view = readFileSync(resolve(__dirname, '../../../ui/screens/combat/CombatPlanView.tsx'), 'utf8');
    const velocityBlock = view.match(/function velocityBadgeLabel[\s\S]*?\n}/)?.[0] || '';
    expect(velocityBlock).toContain('Math.min(...velocities)');
    expect(velocityBlock).toContain('Math.max(...velocities)');
    expect(velocityBlock).toContain('v ${fmt(lo)}–${fmt(hi)} м/с');
    expect(velocityBlock).not.toContain('.find(');
  });

  it('печать: раунды под сессией + оговорка; без флага строк нет', () => {
    const plan = mkPlan({ fightSim: true, fightMinutes: 5 });
    const html = buildCombatPrintHtml(plan);
    expect(html).toMatch(/Раунды: \d+×5 мин \/ 1 мин/);
    expect(html).toContain('индивидуальный норматив не заявляем');
    expect(html).not.toContain('Rounds:');
    expect(html).not.toContain('undefined');
    expect(buildCombatPrintHtml(mkPlan())).not.toContain('Раунды:');
  });

  it('XLSX-мета: строка «Бой» и в HTML-фолбэке, и в листе «Мета»', () => {
    const plan = mkPlan({ fightSim: true, fightMinutes: 5 });
    const summary = combatFightSimSummary(plan.conditioning)!;
    expect(summary).toMatch(/Раунды: \d+(–\d+)?×5 мин \/ 1 мин/);
    expect(combatFightSimMetaValue(plan.conditioning)).toContain('индивидуальный норматив не заявляем');

    const html = buildCombatXlsxHtml(plan);
    expect(html).toContain('Бой');
    expect(html).toContain(summary);

    const rows = (buf: Uint8Array): any[][] => {
      const wb = XLSX.read(buf, { type: 'array' });
      return XLSX.utils.sheet_to_json(wb.Sheets['Мета'], { header: 1 }) as any[][];
    };
    const fightRow = rows(buildCombatXlsxBuffer(plan)).find((r) => r[0] === 'Бой');
    expect(fightRow).toBeTruthy();
    expect(String(fightRow![1])).toContain('Раунды');

    // без флага — строки нет ни в HTML, ни в бинарном листе
    const bare = mkPlan();
    expect(buildCombatXlsxHtml(bare)).not.toContain('<td>Бой</td>');
    expect(rows(buildCombatXlsxBuffer(bare)).some((r) => r[0] === 'Бой')).toBe(false);
  });
});
