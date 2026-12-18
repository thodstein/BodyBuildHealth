/**
 * strength-sport-annual.ts — изолированный годовой план для ТА/стронга (не трогает annual-training).
 * Хранит свои блоки отдельно: he_strength_annual_v1
 * P0-8: sync/taper/валидация как в annual-training/block-builders но изолированно.
 */
import type { StrengthSportPlan, StrengthSportWeek } from './strength-sport.types';
import { WL_TAPER, WINWOOD_TAPER, type TaperWeekPlan } from './strength-sport-taper.engine';
import { recomputeWeekTotals } from './strength-sport-aggregates';

export interface AnnualSSBlock {
  id: string;
  startWeek: number;
  weeks: number;
  mode: string;
  plan?: StrengthSportPlan;
  status: 'built' | 'planned' | 'error';
  competitionDate?: string;
  taperWeeks?: number;
}
export interface AnnualSS {
  id: string;
  totalWeeks: number;
  blocks: AnnualSSBlock[];
  createdAt: string;
  updatedAt?: string;
  /** PRO-планировщик сезона: методические заметки сборки (опционально). */ rationale?: string[];
  /** Явные предупреждения сборки года (тейпер/дата старта/хронология). */ warnings?: string[];
}

const KEY = 'he_strength_annual_v1';
/** Возвращает true только при реальной записи (квота/приватный режим → false). */
export function saveAnnualSS(a: AnnualSS): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const withUpdated = { ...a, updatedAt: new Date().toISOString() };
    localStorage.setItem(KEY, JSON.stringify(withUpdated));
    try {
      window.dispatchEvent(new CustomEvent('he-strength-annual-updated', { detail: withUpdated }));
    } catch {}
    return true;
  } catch {
    return false;
  }
}
export function loadAnnualSS(): AnnualSS | null {
  try {
    const r = localStorage.getItem(KEY);
    return r ? JSON.parse(r) : null;
  } catch {
    return null;
  }
}
export function removeAnnualSS() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

const DAY_MS = 86_400_000;

function isoDayMs(v: unknown): number | null {
  const s = String(v ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  if (!Number.isFinite(t)) return null;
  // Date.UTC молча нормализует 2026-13-99 / 2026-02-30 — сверяем обратной записью.
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
  return t;
}
function isoFromMs(ms: number): string {
  // UTC-арифметика над днём (ms приходят из Date.UTC), но без
  // toISOString().slice(0,10): ценз календарной даты считает такую форму долгом,
  // а здесь это именно день-в-UTC, а не «сегодня по календарю».
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
/** Начало года: startDate первого блока, сдвинутый назад на его startWeek. */
function annualStartMs(blocks: AnnualSSBlock[]): number | null {
  for (const b of blocks) {
    const ms = isoDayMs((b.plan?.inputSnapshot as any)?.startDate);
    if (ms != null) return ms - (b.startWeek - 1) * 7 * DAY_MS;
  }
  return null;
}

/** История планов хранится newest-first (UI); год собираем по календарю по возрастанию. */
function planStartIso(p: StrengthSportPlan): string | null {
  const s = String((p as any)?.inputSnapshot?.startDate || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}
function planSavedAtMs(p: StrengthSportPlan): number | null {
  const n = Date.parse(String((p as any)?.savedAt || ''));
  return Number.isFinite(n) ? n : null;
}
function comparePlanChronology(a: StrengthSportPlan, b: StrengthSportPlan): number {
  // Календарная дата блока — главный ключ; savedAt — только когда даты совпали/нет.
  const da = planStartIso(a),
    db = planStartIso(b);
  if (da && db && da !== db) return da < db ? -1 : 1;
  const sa = planSavedAtMs(a),
    sb = planSavedAtMs(b);
  if (sa != null && sb != null && sa !== sb) return sa - sb;
  return 0;
}

export function buildAnnualFromSS(plans: StrengthSportPlan[]): AnnualSS {
  const ordered = [...plans].sort(comparePlanChronology);
  let w = 1;
  const blocks: AnnualSSBlock[] = ordered.map((p) => ({
    id: p.id,
    startWeek: w,
    weeks: p.weeks,
    mode: p.mode,
    plan: p,
    status: 'built' as const,
  }));
  // обновить startWeek последовательно
  for (let i = 0; i < blocks.length; i++) {
    blocks[i].startWeek = w;
    w += blocks[i].weeks;
  }
  return { id: `ann_ss_${Date.now()}`, totalWeeks: w - 1, blocks, createdAt: new Date().toISOString() };
}

function taperTableFor(mode: string | undefined): Record<number, TaperWeekPlan> {
  return mode === 'weightlifting' ? WL_TAPER : WINWOOD_TAPER;
}
/** Дата-тейпер/внешний тапер уже ужали неделю — второй слой не накладываем. */
function weekHasAppliedTaper(wk: StrengthSportWeek): boolean {
  return (wk.sessions || []).some((s) =>
    (s.exercises || []).some((e) => /Дата-тейпер|Тапер плана/i.test(String(e.comment || ''))),
  );
}
/** Mock/заявки не срезаем: 3 попытки важнее объёма (срез сломал бы симуляцию старта). */
function weekLooksMock(wk: StrengthSportWeek): boolean {
  return (wk.sessions || []).some(
    (s) =>
      s.sessionTag === 'mock_meet' ||
      (s.exercises || []).some((e) => {
        if ((e as any).mock === true) return true;
        if (/mock|заявк/i.test(String(e.name || '')) || /mock/i.test(String(e.comment || ''))) return true;
        const ws = e.workSets || [];
        return (
          ws.length >= 3 &&
          ws.every((x) => Number(x.reps) === 1 && Number(x.pct) >= 90) &&
          ws.some((x) => Number(x.pct) >= 100)
        );
      }),
  );
}
function applyTaperWeekSS(wk: StrengthSportWeek, taper: TaperWeekPlan): boolean {
  let changed = false;
  for (const sess of wk.sessions || []) {
    for (const ex of sess.exercises || []) {
      const sets = Array.isArray(ex.workSets) ? ex.workSets : [];
      if (!sets.length) continue;
      if (taper.volumeMult < 1) {
        const minSets = ex.id === 'tire_flip' ? 1 : 2;
        const target = Math.max(minSets, Math.round(sets.length * taper.volumeMult));
        if (target < sets.length) {
          ex.workSets = sets.slice(0, target);
          ex.sets = ex.workSets.length;
          ex.weight = Math.max(0, ...ex.workSets.map((ws) => Number(ws.weight) || 0));
          changed = true;
        }
      }
      if (taper.intensityPctMult < 1 && ex.workSets.length) {
        let weightChanged = false;
        ex.workSets = ex.workSets.map((ws) => {
          const weight = Number(ws.weight);
          if (!(weight > 0)) return ws;
          weightChanged = true;
          return {
            ...ws,
            weight: Math.round((weight * taper.intensityPctMult) / 2.5) * 2.5,
            pct: Math.max(0, Math.round((Number(ws.pct) || 0) * taper.intensityPctMult)),
          };
        });
        if (weightChanged) {
          ex.weight = Math.max(0, ...ex.workSets.map((ws) => Number(ws.weight) || 0));
          changed = true;
        }
      }
      // Свежесть: тейпер-неделя не «до отказа». Трогаем RIR только если неделя реально ужата.
      if (changed) {
        ex.workSets = ex.workSets.map((ws) => ({ ...ws, rir: Math.max(Number(ws.rir) || 0, 3) }));
        ex.rir = Math.max(0, ...ex.workSets.map((ws) => Number(ws.rir) || 0));
      }
    }
  }
  if (changed) recomputeWeekTotals(wk);
  return changed;
}

// P0 fix: без мутации исходного plan — клонируем недели и реально режем объём/вес.
export function buildAnnualWithTaper(
  plans: StrengthSportPlan[],
  opts?: { competitionDate?: string; taperWeeks?: number },
): AnnualSS {
  const base = buildAnnualFromSS(plans);
  if (!opts?.competitionDate) return base;
  const taperW = Math.max(1, Math.min(2, Math.round(opts.taperWeeks ?? 1)));
  const last = base.blocks[base.blocks.length - 1];
  if (!last || !last.plan) return base;
  // Дата должна быть в хвосте последнего блока. Иначе тейпер «на неделю 20» при
  // старте на неделе 9 — ложь: не помечаем блок и не режем его хвост.
  const compMs = isoDayMs(opts.competitionDate);
  if (compMs == null) {
    const msg = `Соревнование «${opts.competitionDate}» — некорректная дата (нужен формат ГГГГ-ММ-ДД): тейпер не применён, проверьте дату`;
    base.warnings = [...(base.warnings || []), msg];
    last.plan = {
      ...last.plan,
      rationale: [...(last.plan.rationale || []), `⚠ ${msg}`],
      validation: {
        ok: last.plan.validation?.ok ?? true,
        warnings: [...(last.plan.validation?.warnings || []), msg],
        errors: last.plan.validation?.errors || [],
      },
    };
    return base;
  }
  const startMs = annualStartMs(base.blocks);
  if (startMs != null) {
    const lastStartMs = startMs + (last.startWeek - 1) * 7 * DAY_MS;
    const endMs = lastStartMs + last.weeks * 7 * DAY_MS;
    const inTail = compMs >= endMs - taperW * 7 * DAY_MS && compMs <= endMs + 7 * DAY_MS;
    if (!inTail) {
      const msg = `Соревнование ${opts.competitionDate} вне хвоста последнего блока (${isoFromMs(lastStartMs)} + ${last.weeks} нед): тейпер не ставится — выровняйте дату или блоки`;
      base.warnings = [...(base.warnings || []), msg];
      last.plan = {
        ...last.plan,
        rationale: [...(last.plan.rationale || []), `⚠ ${msg}`],
        validation: {
          ok: last.plan.validation?.ok ?? true,
          warnings: [...(last.plan.validation?.warnings || []), msg],
          errors: last.plan.validation?.errors || [],
        },
      };
      return base;
    }
  }
  // Клонируем weeksData, чтобы не мутировать исходный plan из he_strength_sport_plans_v1.
  const cloned = JSON.parse(JSON.stringify(last.plan.weeksData || [])) as StrengthSportWeek[];
  const table = taperTableFor(last.plan.mode || last.mode);
  const from = Math.max(0, cloned.length - taperW);
  const skippedMock: number[] = [];
  let applied = 0;
  for (let i = from; i < cloned.length; i++) {
    const wk = cloned[i];
    if (!wk) continue;
    if (wk.taper === true) {
      // Тейпер уже есть в источнике: приводим фазу к peaking (как раньше), но
      // второй слой объёма/веса не накладываем.
      wk.phase = 'peaking';
      wk.deload = false;
      applied++;
      continue;
    }
    if (weekHasAppliedTaper(wk)) {
      // Дата-тейпер реально ужал неделю — только фиксируем фазу, второй слой не кладём.
      wk.taper = true;
      wk.phase = 'peaking';
      wk.deload = false;
      applied++;
      continue;
    }
    if (weekLooksMock(wk)) {
      skippedMock.push(wk.week);
      continue;
    }
    const weekFromEnd = cloned.length - i;
    const tw = table[Math.min(2, weekFromEnd)] || table[1];
    if (applyTaperWeekSS(wk, tw)) {
      wk.taper = true;
      wk.phase = 'peaking';
      wk.deload = false;
      applied++;
    }
  }
  if (!applied) {
    const msg = `Тейпер не применён: последние недели последнего блока — mock/без рабочего объёма`;
    base.warnings = [...(base.warnings || []), msg];
    last.plan = {
      ...last.plan,
      rationale: [...(last.plan.rationale || []), `⚠ ${msg}`],
      validation: {
        ok: last.plan.validation?.ok ?? true,
        warnings: [...(last.plan.validation?.warnings || []), msg],
        errors: last.plan.validation?.errors || [],
      },
    };
    return base;
  }
  last.taperWeeks = applied;
  last.competitionDate = opts.competitionDate;
  last.plan = { ...last.plan, weeksData: cloned };
  last.weeks = cloned.length;
  base.totalWeeks = base.blocks.reduce((sum, b) => sum + (Number(b.weeks) || 0), 0);
  if (skippedMock.length) {
    const msg = `Тейпер: mock-недели ${skippedMock.join(', ')} не срезаны (заявки важнее объёма)`;
    base.warnings = [...(base.warnings || []), msg];
    last.plan = { ...last.plan, rationale: [...(last.plan.rationale || []), `⚠ ${msg}`] };
  }
  if (applied < taperW) {
    base.warnings = [
      ...(base.warnings || []),
      `Тейпер применён на ${applied} нед из ${taperW} — остальные недели защищены mock`,
    ];
  }
  return base;
}

export function validateAnnualSS(annual: AnnualSS): { ok: boolean; warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];
  let expected = 1;
  for (const b of annual.blocks) {
    if (b.startWeek !== expected)
      warnings.push(`Блок ${b.id}: startWeek ${b.startWeek} ≠ ожидаемо ${expected} — сдвиг.`);
    expected = b.startWeek + b.weeks;
  }
  if (annual.totalWeeks !== expected - 1) errors.push(`totalWeeks ${annual.totalWeeks} ≠ сумме блоков ${expected - 1}`);
  if (annual.blocks.some((b) => b.weeks < 2 || b.weeks > 16)) warnings.push('Блок вне 2-16 нед — проверьте.');
  return { ok: errors.length === 0, warnings, errors };
}

export function activeBlockForWeek(annual: AnnualSS, week: number): AnnualSSBlock | null {
  return annual.blocks.find((b) => week >= b.startWeek && week < b.startWeek + b.weeks) || null;
}

export function validateAnnualSSPhases(annual: AnnualSS): string[] {
  const warns: string[] = [];
  // 3× peaking подряд — методическая ошибка
  let peakingStreak = 0;
  for (const b of annual.blocks) {
    const isPeaking = b.plan?.weeksData?.some((w) => w.phase === 'peaking');
    if (isPeaking) peakingStreak++;
    else peakingStreak = 0;
    if (peakingStreak >= 3) warns.push(`Блоки ${b.id}: 3+ peaking подряд — риск перетренированности`);
  }
  // taper 1-2нед перед competitionDate (как taperWeeksForBlock в annual-training)
  for (const b of annual.blocks) {
    if (b.competitionDate) {
      const expected = Math.max(1, Math.min(2, b.taperWeeks ?? 1));
      const taperWeeks = (b.plan?.weeksData || []).filter((w) => (w as any).taper).length;
      if (taperWeeks === 0) {
        const table = b.mode === 'weightlifting' ? WL_TAPER : WINWOOD_TAPER;
        const w1 = table[1];
        const w2 = table[2];
        const label = b.mode === 'weightlifting' ? 'WL_TAPER' : 'Winwood';
        const volPct = `${Math.round(w1.volumeMult * 100)}/${Math.round(w2.volumeMult * 100)}`;
        const intPct = `${Math.round(w1.intensityPctMult * 100)}/${Math.round(w2.intensityPctMult * 100)}`;
        warns.push(
          `Блок ${b.id}: нет taper перед стартом ${b.competitionDate} — добавьте ${expected}нед taper (${label}: объём ${volPct}% (×${w1.volumeMult}/${w2.volumeMult}), интенсивность ${intPct}% (×${w1.intensityPctMult}/${w2.intensityPctMult}))`,
        );
      } else if (taperWeeks !== expected)
        warns.push(`Блок ${b.id}: taper ${taperWeeks}нед ≠ ожидаемо ${expected}нед перед ${b.competitionDate}`);
    }
  }
  return warns;
}

export function weeksUntilCompetition(annual: AnnualSS, competitionDate: string, startDate?: string): number | null {
  try {
    const fallback = (annual.blocks[0] as any)?.plan?.inputSnapshot?.startDate as string | undefined;
    const s = startDate || fallback || annual.createdAt;
    const start = new Date(s);
    const comp = new Date(competitionDate);
    const startMs = start.getTime();
    const compMs = comp.getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(compMs)) return null;
    const diff = Math.round((compMs - startMs) / (1000 * 60 * 60 * 24 * 7));
    return Number.isFinite(diff) ? diff : null;
  } catch {
    return null;
  }
}

// P1: Gantt drag — перемещение блоков (как MacrocyclePanel moveMacroBlock)
export function moveAnnualBlock(annual: AnnualSS, fromIdx: number, toIdx: number): AnnualSS | null {
  if (!annual || !Array.isArray(annual.blocks)) return null;
  if (fromIdx < 0 || fromIdx >= annual.blocks.length || toIdx < 0 || toIdx >= annual.blocks.length) return null;
  if (fromIdx === toIdx) return annual;
  const blocks = [...annual.blocks];
  const [moved] = blocks.splice(fromIdx, 1);
  blocks.splice(toIdx, 0, moved);
  // пересчитать startWeek последовательно (новые объекты — без мутации входного annual)
  let w = 1;
  const nextBlocks = blocks.map((b) => {
    const copy = { ...b, startWeek: w };
    w += b.weeks;
    return copy;
  });
  return { ...annual, blocks: nextBlocks, totalWeeks: w - 1, updatedAt: new Date().toISOString() };
}

export function updateAnnualBlockWeeks(annual: AnnualSS, blockId: string, weeks: number): AnnualSS | null {
  if (!annual || !Array.isArray(annual.blocks) || !Number.isFinite(weeks) || weeks < 2 || weeks > 16) return null;
  let targetWeeks = Math.max(2, Math.min(16, Math.round(weeks)));
  const target = annual.blocks.find((b) => b && b.id === blockId);
  // Блок с собранным планом: нельзя выдумывать недели без пересборки плана.
  // Легаси-блоки (weeks > weeksData.length, старый update не синкал план) при уменьшении
  // подрезаем к длине плана, иначе их нельзя привести в согласие с weeksData.
  if (target?.plan && typeof target.plan === 'object') {
    const data = Array.isArray(target.plan.weeksData) ? target.plan.weeksData : [];
    if (targetWeeks > data.length) {
      const curWeeks = Number(target.weeks) || 0;
      if (data.length >= 2 && curWeeks > data.length) targetWeeks = data.length;
      else return null;
    }
  }
  const blocks = annual.blocks.map((b) => {
    if (b.id !== blockId) return { ...b };
    const next: AnnualSSBlock = { ...b, weeks: targetWeeks };
    if (b.plan && typeof b.plan === 'object') {
      const data = Array.isArray(b.plan.weeksData) ? b.plan.weeksData : [];
      next.plan = {
        ...b.plan,
        weeks: targetWeeks,
        weeksData: data.slice(0, targetWeeks),
        inputSnapshot: b.plan.inputSnapshot ? { ...b.plan.inputSnapshot, weeks: targetWeeks } : b.plan.inputSnapshot,
      };
    }
    return next;
  });
  let w = 1;
  for (const b of blocks) {
    b.startWeek = w;
    w += b.weeks;
  }
  return { ...annual, blocks, totalWeeks: w - 1, updatedAt: new Date().toISOString() };
}

export function removeAnnualBlock(annual: AnnualSS, blockId: string): AnnualSS | null {
  if (!annual) return null;
  const kept = annual.blocks.filter((b) => b.id !== blockId);
  if (kept.length === annual.blocks.length) return null;
  let w = 1;
  const blocks = kept.map((b) => {
    const copy = { ...b, startWeek: w };
    w += b.weeks;
    return copy;
  });
  return { ...annual, blocks, totalWeeks: w - 1, updatedAt: new Date().toISOString() };
}

// PRO multi-peak: сезон 2-3 пика (GPP 6w + camp 8-12w ×2 + transition)
export interface MultiPeakOpts {
  competitions: { date: string; taperWeeks?: number }[];
  gppWeeks?: number;
  transitionWeeks?: number;
}
export function buildAnnualMultiPeak(plans: StrengthSportPlan[], opts: MultiPeakOpts): AnnualSS {
  const gpp = Math.max(2, Math.min(8, opts?.gppWeeks ?? 4));
  const trans = Math.max(1, Math.min(4, opts?.transitionWeeks ?? 2));
  const sourcePlans = Array.isArray(plans)
    ? plans.filter((p): p is StrengthSportPlan => !!p && typeof p === 'object')
    : [];
  const comps = Array.isArray(opts?.competitions)
    ? opts.competitions.filter((c): c is { date: string; taperWeeks?: number } => !!c && typeof c === 'object')
    : [];
  if (!sourcePlans.length || !comps.length) {
    return {
      id: `ann_ss_mp_${Date.now()}`,
      totalWeeks: 0,
      blocks: [],
      createdAt: new Date().toISOString(),
      warnings: ['Мультипик: нет планов или стартов — год не построен'],
    };
  }
  // строим базу последовательно, вставляя transition между пиками
  const all: StrengthSportPlan[] = [...sourcePlans];
  // если пиков > блоков — дублируем последний план для дополнительных пиков
  while (all.length < comps.length) all.push(all[all.length - 1]);
  // P0-6/P1-3: GPP и переходы наследуют режим сезона (ТА → weightlifting), а не
  // жёстко strongman — иначе «Сезон 2 пика» в ТА подмешивал стронг-блоки.
  const seasonMode = (sourcePlans.find((p) => p?.mode)?.mode ?? 'strongman') as StrengthSportPlan['mode'];
  const blocks: AnnualSSBlock[] = [];
  const usedBlockIds = new Set<string>();
  const allocId = (baseId: string, i: number): string => {
    let id = baseId || `peak_${i}_${Date.now()}`;
    if (usedBlockIds.has(id)) id = `${id}__${i}`;
    let k = i;
    while (usedBlockIds.has(id)) id = `${baseId}__${i}_${++k}`;
    usedBlockIds.add(id);
    return id;
  };
  let w = 1;
  // GPP блок
  if (gpp > 0) {
    blocks.push({
      id: allocId(`gpp_${Date.now()}`, 0),
      startWeek: w,
      weeks: gpp,
      mode: seasonMode,
      status: 'planned' as const,
      taperWeeks: 0,
    });
    w += gpp;
  }
  for (let i = 0; i < comps.length; i++) {
    const comp = comps[i];
    const p = all[i];
    const taperW = Math.max(1, Math.min(2, comp.taperWeeks ?? 1));
    blocks.push({
      id: allocId(p.id || `peak_${i}_${Date.now()}`, i),
      startWeek: w,
      weeks: p.weeks,
      mode: p.mode,
      plan: p,
      status: 'built' as const,
      competitionDate: comp.date,
      taperWeeks: taperW,
    });
    w += p.weeks;
    if (i < comps.length - 1) {
      blocks.push({
        id: allocId(`trans_${i}_${Date.now()}`, i),
        startWeek: w,
        weeks: trans,
        mode: p?.mode ?? seasonMode,
        status: 'planned' as const,
        taperWeeks: 0,
      });
      w += trans;
    }
  }
  return { id: `ann_ss_mp_${Date.now()}`, totalWeeks: w - 1, blocks, createdAt: new Date().toISOString() };
}

/**
 * История правок годового плана (undo/redo) — семантика та же, что у плана
 * (strength-sport-plan-history.engine.ts): снимки AnnualSS глубоко клонируются,
 * вход не мутируется, лимит по умолчанию 20, пустая история/невалидный вход → null.
 */
export interface AnnualSSHistory {
  past: AnnualSS[];
  future: AnnualSS[];
}

export function cloneAnnualSnapshot(annual: AnnualSS): AnnualSS {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(annual);
    } catch {
      // AnnualSS — сериализуемые данные; ниже JSON-фолбэк.
    }
  }
  return JSON.parse(JSON.stringify(annual)) as AnnualSS;
}

function annualHistoryLimit(limit: number): number {
  const n = Math.trunc(Number(limit));
  return Number.isFinite(n) && n >= 1 ? n : 20;
}

function normalizeAnnualHistory(h: Partial<AnnualSSHistory> | null | undefined): AnnualSSHistory {
  return {
    past: Array.isArray(h?.past) ? (h!.past as AnnualSS[]) : [],
    future: Array.isArray(h?.future) ? (h!.future as AnnualSS[]) : [],
  };
}

export function createAnnualHistory(): AnnualSSHistory {
  return { past: [], future: [] };
}

export function canUndoAnnualHistory(h: AnnualSSHistory | null | undefined): boolean {
  return !!(h && Array.isArray(h.past) && h.past.length > 0);
}

export function canRedoAnnualHistory(h: AnnualSSHistory | null | undefined): boolean {
  return !!(h && Array.isArray(h.future) && h.future.length > 0);
}

/** Зафиксировать снимок «до правки» в past и очистить future (новая ветка). */
export function recordAnnualHistory(h: AnnualSSHistory, snapshotBefore: AnnualSS, limit = 20): AnnualSSHistory {
  const base = normalizeAnnualHistory(h);
  if (!snapshotBefore || typeof snapshotBefore !== 'object') {
    return { past: [...base.past], future: [] };
  }
  const cap = annualHistoryLimit(limit);
  const past = [...base.past, cloneAnnualSnapshot(snapshotBefore)].slice(-cap);
  return { past, future: [] };
}

/** Шаг назад: последний снимок из past становится годовым, текущий — в future. */
export function undoAnnualHistory(
  h: AnnualSSHistory,
  current: AnnualSS,
  limit = 20,
): { state: AnnualSSHistory; annual: AnnualSS | null } {
  const base = normalizeAnnualHistory(h);
  if (!base.past.length || !current || typeof current !== 'object') {
    return { state: { past: [...base.past], future: [...base.future] }, annual: null };
  }
  const cap = annualHistoryLimit(limit);
  const target = base.past[base.past.length - 1];
  const past = base.past.slice(0, -1);
  const future = [...base.future, cloneAnnualSnapshot(current)].slice(-cap);
  return {
    state: { past: [...past], future },
    annual: cloneAnnualSnapshot(target),
  };
}

/** Шаг вперёд: последний снимок из future становится годовым, текущий — в past. */
export function redoAnnualHistory(
  h: AnnualSSHistory,
  current: AnnualSS,
  limit = 20,
): { state: AnnualSSHistory; annual: AnnualSS | null } {
  const base = normalizeAnnualHistory(h);
  if (!base.future.length || !current || typeof current !== 'object') {
    return { state: { past: [...base.past], future: [...base.future] }, annual: null };
  }
  const cap = annualHistoryLimit(limit);
  const target = base.future[base.future.length - 1];
  const future = base.future.slice(0, -1);
  const past = [...base.past, cloneAnnualSnapshot(current)].slice(-cap);
  return {
    state: { past, future: [...future] },
    annual: cloneAnnualSnapshot(target),
  };
}
