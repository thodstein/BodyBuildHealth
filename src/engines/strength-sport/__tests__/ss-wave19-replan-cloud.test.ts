/**
 * ss-wave19-replan-cloud.test.ts — волна 19 (ТА/стронг):
 *  - B-24: после replanRemainder inolAudit/volumeAudit пересчитаны от НОВЫХ недель
 *    (не остаются от исходной сборки), прожитые недели в аудитах не изменились,
 *    идемпотентность сохранена; rationale переписывается только строкой-маркером
 *    (прочие тексты не трогаются — решение WAVE14);
 *  - B-26: guard полноты SS_CLOUD_SYNC_KEYS — каждый `he_*`-литерал localStorage
 *    из src/engines/strength-sport/** и src/ui/screens/strength-sport/** (без
 *    __tests__) входит в SS_CLOUD_SYNC_KEYS или явно в SS_CLOUD_SYNC_EXCLUDED_KEYS
 *    с причиной; новые ключи не теряются молча.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { replanRemainder } from '../strength-sport-replan.engine';
import { SS_CLOUD_SYNC_EXCLUDED_KEYS, SS_CLOUD_SYNC_KEYS } from '../strength-sport-storage';
import { auditInol } from '../strength-sport-ta-inol.engine';
import { auditVolumeAndIntensity } from '../strength-sport-ta-volume-audit.engine';
import { recomputeWeekTotals } from '../strength-sport-aggregates';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import type {
  StrengthSportExercise,
  StrengthSportPhase,
  StrengthSportPlan,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

const REPLAN_PLAN_ID = 'ss-wave19-replan-audit';
const REPLAN_PREFIX = 'Остаток пересобран по факту журнала после нед ';

function mkSnatchExercise(weight: number, pct: number): StrengthSportExercise {
  const workSets: StrengthSportSet[] = [
    { weight, reps: 2, rir: 2, pct },
    { weight, reps: 2, rir: 2, pct },
  ];
  return {
    id: 'snatch',
    name: 'Рывок',
    group: 'olympic',
    pattern: 'olympic',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: '2',
    rir: 2,
    weight,
    workSets,
    warmupSets: [],
  } as StrengthSportExercise;
}

/** 3 недели рывка: нед 1 — 100 кг @80% (прожита), нед 2–3 — 110 кг @82% (остаток). */
function makeAuditPlan(): StrengthSportPlan {
  const mkWeek = (week: number, phase: StrengthSportPhase, weight: number, pct: number): StrengthSportWeek => ({
    week,
    phase,
    deload: false,
    taper: false,
    sessions: [
      {
        day: 1,
        week,
        sessionTag: 'snatch_day',
        character: 'тяж',
        exercises: [mkSnatchExercise(weight, pct)],
      },
    ],
  });
  const weeksData = [
    mkWeek(1, 'accumulation', 100, 80),
    mkWeek(2, 'accumulation', 110, 82),
    mkWeek(3, 'intensification', 110, 82),
  ];
  for (const wk of weeksData) recomputeWeekTotals(wk);
  const plan = {
    id: REPLAN_PLAN_ID,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    patternId: 'test',
    weeksData,
    workMax: { snatch: 100 },
    rationale: ['исходная строка A', 'исходная строка B'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 3,
      daysPerWeek: 1,
      workMax: { snatch: 100 },
    },
  } as StrengthSportPlan;
  // Как builder: аудиты считаются от исходных недель.
  plan.volumeAudit = auditVolumeAndIntensity(plan);
  plan.inolAudit = auditInol(plan);
  return plan;
}

function mkReplanLogs(setIndex: number, actualWeightKg: number, actualReps = 2): SSessionSetLog {
  return {
    id: `${REPLAN_PLAN_ID}|w1|snatch|s${setIndex}`,
    planId: REPLAN_PLAN_ID,
    date: '2026-01-05',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex,
    targetWeightKg: 100,
    targetReps: 2,
    actualWeightKg,
    actualReps,
    missedReps: 0,
    made: true,
    ts: 1000 + setIndex,
  };
}

// ───────────────────────────── B-24: replan и аудиты/rationale ─────────────────────────────

describe('Волна 19 (B-24): replanRemainder — аудиты соответствуют новым неделям, rationale не переписывается', () => {
  it('inolAudit/volumeAudit пересчитаны от новых недель (не от исходной сборки), прожитая неделя не изменилась', () => {
    const plan = makeAuditPlan();
    const before = plan;
    const oldVolumeWeeks = JSON.parse(JSON.stringify(before.volumeAudit!.weeks));
    const oldInolWeeks = JSON.parse(JSON.stringify(before.inolAudit!.weeks));

    // Исходные аудиты: нед 1 — 80%/0.20 INOL; нед 2–3 — 82%/0.22 INOL.
    expect(before.volumeAudit!.weeks.map((w) => w.avgPct)).toEqual([80, 82, 82]);
    expect(before.inolAudit!.weeks.map((w) => w.compInol)).toEqual([0.2, 0.22, 0.22]);

    // Факт нед 1: 110×2 при плане 100×2 → коэффициент 110/100 = 1.1 (Эпли сокращается).
    // Остаток: 110×1.1 = 121 → 120 кг (шаг 2.5), pct 82×1.1 = 90.2 → 90%.
    const res = replanRemainder(plan, [mkReplanLogs(0, 110), mkReplanLogs(1, 110)], { completedThroughWeek: 1 });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([2, 3]);
    expect(res.changedExercises).toEqual(['snatch']);

    const out = res.plan!;
    for (const wkNo of [2, 3]) {
      const ex = out.weeksData.find((w) => w.week === wkNo)!.sessions[0].exercises[0];
      expect(ex.weight).toBe(120);
      expect(ex.workSets.map((ws) => ws.weight)).toEqual([120, 120]);
      expect(ex.workSets.map((ws) => ws.pct)).toEqual([90, 90]);
    }

    // Независимые ожидания аудитов по НОВЫМ неделям:
    //  volume: avgPct остатка 80 → 90 (вес/повторы сетов не менялись);
    //  INOL: 2 сета × 2 повт. / (100−90) = 0.4 на неделю (было 0.22 при 82%).
    expect(out.volumeAudit!.weeks.map((w) => w.avgPct)).toEqual([80, 90, 90]);
    expect(out.inolAudit!.weeks.map((w) => w.compInol)).toEqual([0.2, 0.4, 0.4]);
    expect(out.volumeAudit).not.toEqual(before.volumeAudit);
    expect(out.inolAudit).not.toEqual(before.inolAudit);

    // Аудиты — ровно от актуальных weeksData (как после builder/derived), не stale-копия.
    expect(out.volumeAudit).toEqual(auditVolumeAndIntensity(out));
    expect(out.inolAudit).toEqual(auditInol(out));
    expect(out.volumeAudit).not.toBe(before.volumeAudit);
    expect(out.inolAudit).not.toBe(before.inolAudit);

    // Прожитая неделя 1 заморожена и в неделях, и в аудитах.
    expect(out.weeksData[0]).toEqual(before.weeksData[0]);
    expect(out.volumeAudit!.weeks[0]).toEqual(oldVolumeWeeks[0]);
    expect(out.inolAudit!.weeks[0]).toEqual(oldInolWeeks[0]);

    // Вход не мутирован.
    expect(before.volumeAudit!.weeks.map((w) => w.avgPct)).toEqual([80, 82, 82]);
    expect(before.inolAudit!.weeks.map((w) => w.compInol)).toEqual([0.2, 0.22, 0.22]);

    // Rationale: меняется только строка-маркер, исходные тексты — байт-в-байт (решение WAVE14).
    const nonMarker = out.rationale.filter((r) => !r.startsWith(REPLAN_PREFIX));
    expect(nonMarker).toEqual(before.rationale);
    const markers = out.rationale.filter((r) => r.startsWith(REPLAN_PREFIX));
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatch(/^Остаток пересобран по факту журнала после нед 1 \[sig:[0-9a-f]{8}\]:/);

    // Идемпотентность: повторный вызов с той же неделей+sig — no-op, аудиты и rationale те же.
    const snapshot = JSON.stringify(out);
    const again = replanRemainder(out, [mkReplanLogs(0, 110), mkReplanLogs(1, 110)], { completedThroughWeek: 1 });
    expect(again.ok).toBe(true);
    expect(again.changedWeeks).toEqual([]);
    expect(again.changedExercises).toEqual([]);
    expect(again.note).toMatch(/уже пересобран/);
    expect(again.plan!.volumeAudit).toEqual(out.volumeAudit);
    expect(again.plan!.inolAudit).toEqual(out.inolAudit);
    expect(again.plan!.rationale).toEqual(out.rationale);
    expect(JSON.stringify(out)).toBe(snapshot);
  });

  it('при замене старого маркера прочие rationale-строки сохраняются как есть', () => {
    const plan = makeAuditPlan();
    plan.rationale = [
      ...plan.rationale,
      `${REPLAN_PREFIX}1: legacy-маркер без сигнатуры`,
      'строка после маркера — не трогать',
    ];
    const res = replanRemainder(plan, [mkReplanLogs(0, 110), mkReplanLogs(1, 110)], { completedThroughWeek: 1 });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([2, 3]);
    const markers = res.plan!.rationale.filter((r) => r.startsWith(REPLAN_PREFIX));
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatch(/^Остаток пересобран по факту журнала после нед 1 \[sig:[0-9a-f]{8}\]:/);
    expect(markers[0]).not.toContain('legacy-маркер');
    expect(res.plan!.rationale.filter((r) => !r.startsWith(REPLAN_PREFIX))).toEqual([
      'исходная строка A',
      'исходная строка B',
      'строка после маркера — не трогать',
    ]);
  });
});

// ───────────────────────────── B-26: guard полноты SS_CLOUD_SYNC_KEYS ─────────────────────────────

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__' || entry === 'node_modules') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listSourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

/** Убирает строчные и блочные комментарии, не задевая строковые/шаблонные литералы. */
function stripComments(src: string): string {
  let out = '';
  let i = 0;
  let state: 'code' | 'line' | 'block' | 'single' | 'double' | 'template' = 'code';
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (state === 'code') {
      if (ch === '/' && next === '/') {
        state = 'line';
        i += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'block';
        i += 2;
        continue;
      }
      if (ch === "'") state = 'single';
      else if (ch === '"') state = 'double';
      else if (ch === '`') state = 'template';
      out += ch;
      i += 1;
      continue;
    }
    if (state === 'line') {
      if (ch === '\n') {
        state = 'code';
        out += ch;
      }
      i += 1;
      continue;
    }
    if (state === 'block') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i += 2;
        continue;
      }
      if (ch === '\n') out += ch;
      i += 1;
      continue;
    }
    if (ch === '\\' && i + 1 < src.length) {
      out += ch + src[i + 1];
      i += 2;
      continue;
    }
    if (
      (state === 'single' && ch === "'") ||
      (state === 'double' && ch === '"') ||
      (state === 'template' && ch === '`')
    ) {
      state = 'code';
    }
    out += ch;
    i += 1;
  }
  return out;
}

function collectLocalStorageHeKeys(files: string[]): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  const literalRe = /(['"`])(he_[a-z0-9_]+)\1/g;
  for (const file of files) {
    const code = stripComments(readFileSync(file, 'utf8'));
    let m: RegExpExecArray | null;
    while ((m = literalRe.exec(code))) {
      const key = m[2];
      if (!found.has(key)) found.set(key, new Set());
      found.get(key)!.add(file);
    }
  }
  const out = new Map<string, string[]>();
  for (const key of [...found.keys()].sort()) out.set(key, [...found.get(key)!].sort());
  return out;
}

describe('Волна 19 (B-26): guard полноты SS_CLOUD_SYNC_KEYS', () => {
  const ENGINE_DIR = resolve(__dirname, '..');
  const UI_DIR = resolve(ENGINE_DIR, '../../ui/screens/strength-sport');

  it('константы синка валидны: без дублей, he_*-префикс, исключения с причинами и не пересекаются', () => {
    const syncKeys = [...SS_CLOUD_SYNC_KEYS];
    expect(new Set(syncKeys).size).toBe(syncKeys.length);
    for (const key of syncKeys) expect(key.startsWith('he_'), key).toBe(true);
    // Новый SS-ключ подтверждения демо-весов (волна 19) — в списке, а не только в исключениях.
    expect(syncKeys).toContain('he_ss_demo_ack_v1');
    expect(syncKeys).toContain('he_ss_session_log_v1');
    expect(syncKeys).toContain('he_ss_gym_profiles_v1');
    expect(syncKeys).toContain('he_ss_pain_log_v1');

    const excludedKeys = Object.keys(SS_CLOUD_SYNC_EXCLUDED_KEYS);
    expect(excludedKeys.length).toBeGreaterThan(0);
    expect(new Set(excludedKeys).size).toBe(excludedKeys.length);
    for (const key of excludedKeys) {
      expect(key.startsWith('he_'), key).toBe(true);
      expect(SS_CLOUD_SYNC_EXCLUDED_KEYS[key].trim().length, `${key}: нужна причина исключения`).toBeGreaterThan(0);
      expect(syncKeys, `${key} не должен быть одновременно в синке и исключениях`).not.toContain(key);
    }
  });

  it('каждый he_*-ключ localStorage из SS-движков и SS-UI есть в SS_CLOUD_SYNC_KEYS или в исключениях', () => {
    const files = [...listSourceFiles(ENGINE_DIR), ...listSourceFiles(UI_DIR)];
    expect(files.length).toBeGreaterThan(100);
    const found = collectLocalStorageHeKeys(files);
    // Санити: сканер реально видит ключи в исходниках на любой машине/платформе.
    expect(found.size).toBeGreaterThan(50);
    for (const core of [
      'he_strength_sport_plan_v1',
      'he_strength_sport_plans_v1',
      'he_ss_session_log_v1',
      'he_ss_wizard_state_v1',
      'he_ss_demo_ack_v1',
    ]) {
      expect(found.has(core), `сканер не нашёл ${core}`).toBe(true);
    }

    const syncSet = new Set(SS_CLOUD_SYNC_KEYS);
    const excludedSet = new Set(Object.keys(SS_CLOUD_SYNC_EXCLUDED_KEYS));
    const uncovered: string[] = [];
    for (const [key, where] of found) {
      if (syncSet.has(key) || excludedSet.has(key)) continue;
      const rel = where.map((f) => f.replace(/\\/g, '/').split('/src/').pop() || f);
      uncovered.push(`${key} (${rel.join(', ')})`);
    }
    expect(
      uncovered,
      'Новый he_*-ключ SS не классифицирован: добавьте его в SS_CLOUD_SYNC_KEYS или в SS_CLOUD_SYNC_EXCLUDED_KEYS с причиной',
    ).toEqual([]);
  });
});
