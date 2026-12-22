/**
 * combat-annual.ts — изолированный годовой план для единоборств (ATR 5/3/2 + competitions).
 * Не трогает annual-training.
 */
import type { CombatPlan, CombatGoal, CombatLevel, CombatInput, CombatWeek } from './combat.types';
import { cbAnnualPhaseName, cbAnnualStatusName, cbDisciplineName, buildCombatPlan } from './combat-builder.engine';
import { finalizeCombatPlan } from './combat-finalize.engine';
import { TAPER_SC_PRE, TAPER_SC_FIGHT, TAPER_SC_FIGHT_SHORT } from './combat-taper.engine';
import type { CombatCyclePhase } from './combat-female-cycle';
export type AnnualCBPhase = 'accumulation' | 'transmutation' | 'realization' | 'transition' | 'gpp' | 'power' | 'taper';
export interface AnnualCBBlock {
  id: string;
  startWeek: number;
  weeks: number;
  discipline: string;
  phase: AnnualCBPhase;
  status: 'built' | 'planned' | 'error';
  plan?: CombatPlan;
  fightDate?: string | null;
  /** Э5.2: дата старта блока (неделя 1) — якорь от startDate года. */ startDate?: string | null;
  /** Э5.2: честная причина, если блок не собрался (status='error'). */ error?: string | null;
}
export interface AnnualCBCompetition {
  id: string;
  name: string;
  date: string;
  weightClass?: string;
  /** P7: main → полный тапер 2нед, secondary → мини-тапер 1нед (−25…−35%) */ priority?: 'main' | 'secondary';
}
export interface AnnualCB {
  id: string;
  totalWeeks: number;
  discipline: string;
  blocks: AnnualCBBlock[];
  competitions: AnnualCBCompetition[];
  createdAt: string;
  updatedAt?: string;
}
const KEY = 'he_combat_annual_v1';
export function saveAnnualCB(a: AnnualCB) {
  try {
    localStorage.setItem(KEY, JSON.stringify(a));
  } catch {}
}
/** P0-11: валидация формы — битый стор больше не роняет print/ICS/Gantt. */
export function isAnnualCBShape(v: unknown): v is AnnualCB {
  if (!v || typeof v !== 'object') return false;
  const a = v as Partial<AnnualCB>;
  if (typeof a.totalWeeks !== 'number' || !Number.isFinite(a.totalWeeks) || a.totalWeeks < 1) return false;
  if (!Array.isArray(a.blocks) || !Array.isArray(a.competitions)) return false;
  return a.blocks.every(
    (b) =>
      !!b &&
      typeof b.weeks === 'number' &&
      Number.isFinite(b.weeks) &&
      b.weeks >= 1 &&
      typeof b.startWeek === 'number' &&
      Number.isFinite(b.startWeek),
  );
}
export function loadAnnualCB(): AnnualCB | null {
  try {
    const r = localStorage.getItem(KEY);
    if (!r) return null;
    const parsed = JSON.parse(r);
    return isAnnualCBShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
export function removeAnnualCB(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

// legacy: склейка из планов (совместимость) — фазы auto ATR
export function buildAnnualFromCB(plans: CombatPlan[]): AnnualCB {
  let w = 1;
  const blocks: AnnualCBBlock[] = plans.map((p, idx) => {
    // фаза по позиции: 0→accum, 1→trans, 2→real, иначе gpp
    const phase: AnnualCBPhase =
      idx === 0 ? 'accumulation' : idx === 1 ? 'transmutation' : idx === 2 ? 'realization' : 'gpp';
    return {
      id: p.id,
      startWeek: w,
      weeks: p.weeks,
      discipline: p.discipline,
      phase,
      plan: p,
      status: 'built' as const,
    };
  });
  for (let i = 0; i < blocks.length; i++) {
    blocks[i].startWeek = w;
    w += blocks[i].weeks;
  }
  const disc = plans[0]?.discipline || 'mma';
  const tot = w - 1;
  return {
    id: `ann_cb_${disc}_${tot}_${plans.length}`,
    totalWeeks: tot,
    discipline: disc,
    blocks,
    competitions: [],
    createdAt: new Date().toISOString(),
  };
}

/** Кап списка соревнований при слиянии — защита от роста на каждой пересборке. */
const MAX_ANNUAL_COMPETITIONS = 24;

/**
 * Сохранить ручные соревнования (id не auto_*) при перегенерации года.
 * `auto` — база (totalWeeks/blocks/id от неё), ручные бои из `prev` добавляются,
 * дедуп по (date, name) с приоритетом ручных, кап 24: ручные всегда, затем main
 * (по дате), затем secondary (по дате). Битый/пустой `prev` — `auto` как есть.
 * Раньше `autoAnnualWithFightTaper`/`buildAnnualATR` строили `competitions: []`,
 * и каждая сборка плана/года стирала ручные бои и их приоритеты.
 */
export function mergeAnnualPreservingManual(prev: AnnualCB | null | undefined, auto: AnnualCB): AnnualCB {
  if (!prev || !Array.isArray(prev.competitions)) return auto;
  const seen = new Set<string>();
  const merged: AnnualCBCompetition[] = [];
  const push = (c: AnnualCBCompetition) => {
    if (!c || typeof c.date !== 'string' || typeof c.name !== 'string') return;
    if (!c.date || !c.name) return;
    const key = `${c.date}|${c.name}`;
    if (seen.has(key)) return;
    seen.add(key);
    merged.push({ ...c });
  };
  // PRO-6: ручные первыми — иначе авто-запись с тем же (date,name) вытесняла
  // ручной бой и его priority/weightClass терялись.
  for (const c of prev.competitions) {
    if (!c || String(c.id).startsWith('auto_')) continue;
    push(c);
  }
  for (const c of auto?.competitions || []) push(c);
  const byDate = (a: AnnualCBCompetition, b: AnnualCBCompetition) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const byPriorityThenDate = (a: AnnualCBCompetition, b: AnnualCBCompetition) => {
    const pa = a.priority === 'secondary' ? 1 : 0;
    const pb = b.priority === 'secondary' ? 1 : 0;
    return pa !== pb ? pa - pb : byDate(a, b);
  };
  // PRO-6: кап по приоритету — ручные бои не вытесняются авто, дальше все main
  // (по дате), затем secondary (по дате): иначе 24 отсекали поздние бои раньше
  // ранних второстепенных, а авто-запись могла выкинуть ручной бой.
  const selectionRank = (c: AnnualCBCompetition) =>
    String(c.id).startsWith('auto_') ? (c.priority === 'secondary' ? 2 : 1) : 0;
  const kept = new Set(
    [...merged].sort((a, b) => selectionRank(a) - selectionRank(b) || byDate(a, b)).slice(0, MAX_ANNUAL_COMPETITIONS),
  );
  const competitions = merged.filter((c) => kept.has(c)).sort((a, b) => byDate(a, b) || byPriorityThenDate(a, b));
  const base: AnnualCB = { ...auto, competitions };
  // PRO-4: ручные бои живут не только в списке, но и в taper-блоках. buildAnnualATR
  // теперь вставляет таперы сам, но у старых/битых годов блок мог остаться только
  // в prev — переносим его, чтобы «Собрать год» не стирал тапер.
  const autoIds = new Set((auto.blocks || []).map((b) => b.id));
  const manualTapers = (prev.blocks || [])
    .filter(
      (b) =>
        b &&
        b.phase === 'taper' &&
        String(b.id).startsWith('taper_') &&
        !autoIds.has(b.id) &&
        Number.isFinite(b.startWeek) &&
        Number.isFinite(b.weeks) &&
        b.weeks >= 1 &&
        b.startWeek + b.weeks - 1 <= auto.totalWeeks,
    )
    .map((b) => ({ ...b }));
  if (!manualTapers.length) return base;
  // PRO-6: инвариант sum(blocks.weeks) === totalWeeks. Раньше ручной тапер
  // добавлялся сверху, не вырезая свои недели из блока-контейнера (10+2+40 +
  // тапер = 54 при totalWeeks 52), а один бой мог получить два тапера
  // (`taper_comp_…` из prev + `taper_auto_…` из auto), потому что overlap-
  // проверка была только внутри своего набора. Теперь ручной тапер — замена
  // недель в контейнере (префикс/суффикс, как addCompetitionTaperOnly), а
  // пересечение по неделям с существующим тапером или дубль боя пропускаются.
  const blocks: AnnualCBBlock[] = (auto.blocks || []).map((b) => ({ ...b }));
  let inserted = 0;
  for (const m of manualTapers.sort((a, b) => a.startWeek - b.startWeek)) {
    const start = Math.round(m.startWeek);
    const weeks = Math.max(1, Math.round(m.weeks));
    const end = start + weeks - 1;
    const clashesWithTaper = blocks.some(
      (b) =>
        b.phase === 'taper' &&
        ((!!m.fightDate && b.fightDate === m.fightDate) || !(end < b.startWeek || start > b.startWeek + b.weeks - 1)),
    );
    if (clashesWithTaper) continue;
    // тапер должен целиком лежать в одном блоке — иначе места нет, не добавляем
    const idx = blocks.findIndex((b) => start >= b.startWeek && start < b.startWeek + b.weeks);
    if (idx < 0) continue;
    const b = blocks[idx];
    const bEnd = b.startWeek + b.weeks - 1;
    if (end > bEnd) continue;
    const prefixWeeks = start - b.startWeek;
    const suffixWeeks = bEnd - end;
    const replacement: AnnualCBBlock[] = [];
    if (prefixWeeks > 0) replacement.push({ ...b, id: `${b.id}_pre`, weeks: prefixWeeks, fightDate: null });
    replacement.push({ ...m, startWeek: start, weeks, discipline: b.discipline, phase: 'taper' });
    if (suffixWeeks > 0) replacement.push({ ...b, id: `${b.id}_post`, weeks: suffixWeeks, fightDate: null });
    blocks.splice(idx, 1, ...replacement);
    inserted++;
  }
  if (!inserted) return base;
  normalizeAnnualBlockWeeks(blocks, auto.totalWeeks);
  let cur = 1;
  for (const b of blocks) {
    b.startWeek = cur;
    cur += b.weeks;
  }
  return { ...base, totalWeeks: auto.totalWeeks, blocks };
}

/**
 * P0-10: приводит сумму недель блоков ровно к totalWeeks.
 * Лишние недели режутся каскадом с конца (не ниже 1), недостающие добавляются
 * последнему блоку. Раньше коррекция правила только последний transition и
 * 52 нед × 2 цикла давали 53 недели.
 */
export function normalizeAnnualBlockWeeks(blocks: AnnualCBBlock[], totalWeeks: number): void {
  if (!blocks.length) return;
  const sum = () => blocks.reduce((a, b) => a + b.weeks, 0);
  let diff = totalWeeks - sum();
  for (let i = blocks.length - 1; i >= 0 && diff !== 0; i--) {
    const b = blocks[i];
    if (diff > 0) {
      b.weeks += diff;
      diff = 0;
    } else {
      const take = Math.min(b.weeks - 1, -diff);
      b.weeks -= take;
      diff += take;
    }
  }
  diff = totalWeeks - sum();
  if (diff > 0) blocks[0].weeks += diff;
}

// ─── Э5.2: год собирается ПЛАНАМИ по блокам ───────────────────────────────

/**
 * Цель плана из фазы блока (согласовано с ATR-схемой):
 *   accumulation/gpp → power, transmutation → power,
 *   realization/taper → camp, transition → maintenance.
 */
export function annualBlockGoal(phase: AnnualCBPhase): CombatGoal {
  if (phase === 'transition') return 'maintenance';
  if (phase === 'realization' || phase === 'taper') return 'camp';
  return 'power';
}

/**
 * Дата старта блока = startDate года + (startWeek − 1) недель.
 * Невалидный/отсутствующий startDate → null (честно, без Date.now-догадок).
 */
export function blockStartDate(
  annual: AnnualCB | null,
  block: AnnualCBBlock,
  startDate?: string | null,
): string | null {
  if (!block || !Number.isFinite(block.startWeek) || block.startWeek < 1) return null;
  if (!startDate || !isValidIsoDateAnnual(startDate)) return null;
  const d = new Date(startDate + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + (Math.round(block.startWeek) - 1) * 7);
  return d.toISOString().slice(0, 10);
}

/**
 * Приводит план к длине блока:
 * - короче лимита мезоцикла (>12 нед) — блок дособирается повторным циклом
 *   базового мезо (недели перенумерованы; фазы внутри блока повторяются —
 *   Issurin multi-cycle), маркер в rationale;
 * - короче 2 нед (билдер клампит минимум) — лишние недели отрезаются с конца.
 */
function fitPlanToBlockWeeks(plan: CombatPlan, target: number): void {
  const t = Math.max(1, Math.round(target));
  const cur = plan.weeksData.length;
  if (t < cur) {
    plan.weeksData = plan.weeksData.slice(0, t);
  } else if (t > cur && cur > 0) {
    const base: CombatWeek[] = JSON.parse(JSON.stringify(plan.weeksData));
    for (let w = cur + 1; w <= t; w++) {
      const copy: CombatWeek = JSON.parse(JSON.stringify(base[(w - 1) % base.length]));
      copy.week = w;
      plan.weeksData.push(copy);
    }
    plan.rationale.push(
      `🔁 Блок ${t} нед > лимита мезоцикла 12: собран повторным циклом базового мезо (недели перенумерованы, фазы внутри блока повторяются)`,
    );
  }
  plan.weeks = plan.weeksData.length;
  if (plan.inputSnapshot) plan.inputSnapshot.weeks = plan.weeks;
}

/**
 * Mini-taper для taper-блока БЕЗ даты боя: явный срез по единому источнику
 * combat-taper (TAPER_SC_PRE/FIGHT/FIGHT_SHORT). Блок с датой боя сюда не
 * попадает — там кривую применяет сам билдер (канонический scMult), и второй
 * срез был бы двойным.
 */
function applyExplicitMiniTaper(plan: CombatPlan): void {
  const n = plan.weeksData.length;
  plan.weeksData.forEach((wk, i) => {
    const mult = n <= 1 ? TAPER_SC_FIGHT_SHORT : i === n - 1 ? TAPER_SC_FIGHT : i === n - 2 ? TAPER_SC_PRE : 1;
    if (mult >= 1) return;
    wk.taper = true;
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        ex.sets = Math.max(2, Math.round(ex.sets * mult));
        ex.workSets = ex.workSets.slice(0, ex.sets);
        while (ex.workSets.length < ex.sets) ex.workSets.push({ reps: 5, rir: 2, weight: ex.weight });
      }
    }
  });
}

export interface AnnualPlanBuildOptions {
  level?: CombatLevel;
  daysPerWeek?: number;
  patternId?: string | null;
  weightCutKg?: number;
  bodyweight?: number;
  sex?: 'male' | 'female';
  /** Э5.7: фаза цикла из лога — паритет с планировщиком питания. */
  cyclePhase?: CombatCyclePhase | null;
  equipment?: string[];
  mobilityRestrictions?: string[];
  injuries?: any[];
  /** Якорь даты года (неделя 1 = startDate). Тот же, что при добавлении боёв. */
  startDate?: string | null;
  // PRO-5: профиль/методика/нагрузка/фарма блоков. undefined — прежнее поведение
  // билдера (кондиция auto, осевые разрешены, пул из дефолтов).
  conditioningMode?: CombatInput['conditioningMode'];
  avoidAxialLoad?: CombatInput['avoidAxialLoad'];
  lowImpactMode?: CombatInput['lowImpactMode'];
  favoriteExercises?: CombatInput['favoriteExercises'];
  excludedExercises?: CombatInput['excludedExercises'];
  methodology?: CombatInput['methodology'];
  dupMode?: CombatInput['dupMode'];
  intensityTech?: CombatInput['intensityTech'];
  fightStyle?: CombatInput['fightStyle'];
  workMax?: CombatInput['workMax'];
  workMaxByExercise?: CombatInput['workMaxByExercise'];
  outsideLoad?: CombatInput['outsideLoad'];
  /** P1: спарринг-нагрузка доезжает до блоков года так же, как до одиночного
   *  плана (срез объёма/даунгрейд сплита/гейты). Раньше терялась на году. */
  sparringLoad?: CombatInput['sparringLoad'];
  /** G8: инвентарь зала доезжает до годовых блоков (шаг веса). */
  equipmentInventory?: CombatInput['equipmentInventory'];
  /** G2: тестовые недели (раз в N нед) доезжают до блоков года. */
  testWeekEvery?: CombatInput['testWeekEvery'];
  /** G14: структурный блок боя (раунды/EMOM) доезжает до блоков года. */
  fightSim?: CombatInput['fightSim'];
  acwr?: CombatInput['acwr'];
  peds?: CombatInput['peds'];
  pedDoses?: CombatInput['pedDoses'];
  courseIntensity?: CombatInput['courseIntensity'];
  /** C-P1/P2: контроль объёма/стиля/PED-фазы/калибровки/поездок доезжает до блоков года. */
  styleVariant?: CombatInput['styleVariant'];
  volumeGoal?: CombatInput['volumeGoal'];
  volumeRamp?: CombatInput['volumeRamp'];
  volumeWave?: CombatInput['volumeWave'];
  maxSessionMinutes?: CombatInput['maxSessionMinutes'];
  progressionStrategy?: CombatInput['progressionStrategy'];
  deloadType?: CombatInput['deloadType'];
  pedPhase?: CombatInput['pedPhase'];
  mevCalibration?: CombatInput['mevCalibration'];
  travelWeeks?: CombatInput['travelWeeks'];
  weightCutProtocol?: CombatInput['weightCutProtocol'];
  labMrvMultiplier?: CombatInput['labMrvMultiplier'];
  sleepHours?: CombatInput['sleepHours'];
  stressLevel?: CombatInput['stressLevel'];
  hrvMs?: CombatInput['hrvMs'];
  calorieSurplus?: CombatInput['calorieSurplus'];
  proteinPerKg?: CombatInput['proteinPerKg'];
}

/** Проброс в блок только заданных опций: undefined не перетирает дефолты билдера. */
function withoutUndefined<T extends object>(src: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(src) as Array<keyof T>) {
    if (src[k] !== undefined) out[k] = src[k];
  }
  return out;
}

/**
 * Э5.2: собирает CombatPlan на КАЖДЫЙ блок года (`buildCombatPlan` +
 * `finalizeCombatPlan`). Ошибка одного блока изолирована (status='error' +
 * текст), остальные собираются. Чистая по возврату: исходный annual не
 * мутируется, возвращается новый объект.
 */
export function buildAnnualPlans(annual: AnnualCB, opts?: AnnualPlanBuildOptions): AnnualCB {
  const next: AnnualCB = {
    ...annual,
    blocks: annual.blocks.map((b) => ({ ...b, plan: b.plan, status: b.status })),
    updatedAt: new Date().toISOString(),
  } as AnnualCB;
  for (const b of next.blocks) {
    try {
      const target = Math.round(Number(b.weeks));
      if (!Number.isFinite(target) || target < 1 || target > 52) {
        b.status = 'error';
        b.plan = undefined;
        b.error = `некорректная длительность блока (${String(b.weeks)})`;
        continue;
      }
      const startIso = blockStartDate(next, b, opts?.startDate ?? null);
      const isTaperBlock = b.phase === 'taper';
      // PRO-5: профиль/методика/нагрузка/фарма доезжают до блоков — «Кондиция:
      // Выкл», «Без осевой», исключённые упражнения и т.п. не теряются на году.
      // Только заданные значения: undefined оставляет дефолты билдера.
      const blockOpts = withoutUndefined<Partial<CombatInput>>({
        conditioningMode: opts?.conditioningMode,
        avoidAxialLoad: opts?.avoidAxialLoad,
        lowImpactMode: opts?.lowImpactMode,
        favoriteExercises: opts?.favoriteExercises,
        excludedExercises: opts?.excludedExercises,
        methodology: opts?.methodology,
        dupMode: opts?.dupMode,
        intensityTech: opts?.intensityTech,
        fightStyle: opts?.fightStyle,
        workMax: opts?.workMax,
        workMaxByExercise: opts?.workMaxByExercise,
        outsideLoad: opts?.outsideLoad,
        sparringLoad: opts?.sparringLoad,
        equipmentInventory: opts?.equipmentInventory,
        testWeekEvery: opts?.testWeekEvery,
        fightSim: opts?.fightSim,
        acwr: opts?.acwr,
        peds: opts?.peds,
        pedDoses: opts?.pedDoses,
        courseIntensity: opts?.courseIntensity,
        styleVariant: opts?.styleVariant,
        volumeGoal: opts?.volumeGoal,
        volumeRamp: opts?.volumeRamp,
        volumeWave: opts?.volumeWave,
        maxSessionMinutes: opts?.maxSessionMinutes,
        progressionStrategy: opts?.progressionStrategy,
        deloadType: opts?.deloadType,
        pedPhase: opts?.pedPhase,
        mevCalibration: opts?.mevCalibration,
        travelWeeks: opts?.travelWeeks,
        weightCutProtocol: opts?.weightCutProtocol,
        labMrvMultiplier: opts?.labMrvMultiplier,
        sleepHours: opts?.sleepHours,
        stressLevel: opts?.stressLevel,
        hrvMs: opts?.hrvMs,
        calorieSurplus: opts?.calorieSurplus,
        proteinPerKg: opts?.proteinPerKg,
      });
      const input: CombatInput = {
        discipline: b.discipline as CombatInput['discipline'],
        goal: annualBlockGoal(b.phase),
        level: opts?.level ?? 'intermediate',
        weeks: Math.max(2, Math.min(12, target)),
        daysPerWeek: Math.min(4, Math.max(2, Math.round(opts?.daysPerWeek ?? 3))),
        patternId: opts?.patternId || undefined,
        weightCutKg: opts?.weightCutKg && opts.weightCutKg > 0 ? opts.weightCutKg : undefined,
        bodyweight: opts?.bodyweight,
        sex: opts?.sex,
        cyclePhase: opts?.cyclePhase ?? undefined,
        equipment: opts?.equipment,
        mobilityRestrictions: opts?.mobilityRestrictions,
        injuries: opts?.injuries,
        startDate: startIso,
        fightDate: b.fightDate ?? null,
        ...blockOpts,
      } as any;
      // без даты боя taper-блок строим linear'но (иначе camp_8 сам срежет
      // хвост и явный mini-taper дал бы двойной срез)
      if (isTaperBlock && !b.fightDate) input.periodizationModel = 'linear';
      let plan = buildCombatPlan(input);
      fitPlanToBlockWeeks(plan, target);
      if (isTaperBlock && !b.fightDate) applyExplicitMiniTaper(plan);
      plan = finalizeCombatPlan(plan);
      if (isTaperBlock) {
        // PRO-3: множители в строке берём из ТОЙ ЖЕ ветки, что и применяет
        // applyExplicitMiniTaper (n<=1 → FIGHT_SHORT, иначе PRE→FIGHT). Раньше
        // для 1-недельного блока печаталось ×0.45, а срезалось ×0.55.
        const n = plan.weeksData.length;
        const cut = n <= 1 ? `×${TAPER_SC_FIGHT_SHORT}` : `×${TAPER_SC_PRE}→×${TAPER_SC_FIGHT}`;
        plan.rationale.push(`🔻 Mini-taper блока: объём ${cut} (единый источник combat-taper; Bosquet 2007)`);
      }
      b.plan = plan;
      b.status = 'built';
      b.error = null;
      b.startDate = startIso;
    } catch (e: any) {
      b.status = 'error';
      b.plan = undefined;
      b.error = e?.message ? String(e.message) : 'ошибка сборки блока';
    }
  }
  return next;
}

/**
 * PRO-4: тапер-блоки всех соревнований года. «Собрать год» принимает ручные бои
 * через opts.competitions, но раньше клал их только в список — блок тапера
 * исчезал. Без валидного startDate таперы не вставляем: даты от Date.now дали
 * бы плавающий год.
 */
function applyCompetitionTapers(annual: AnnualCB, startDate?: string | null): AnnualCB {
  if (!startDate || !isValidIsoDateAnnual(startDate)) return annual;
  let out = annual;
  for (const comp of annual.competitions || []) {
    try {
      out = addCompetitionTaperOnly(out, comp, startDate);
    } catch {
      /* битый comp не роняет год */
    }
  }
  return out;
}

// ATR 10нед: 5 Accum /3 Trans /2 Real (+ transition 2-4нед после главного)
// Issurin residual: strength 30-40д, aerobic 25-35д, anaerobic 18-24д, speed 2-7д — для multi-cycle кумуляция
export function buildAnnualATR(
  discipline: string,
  totalWeeks = 52,
  startDate?: string | null,
  opts?: { cycles?: number; disciplinePerCycle?: string[]; competitions?: AnnualCBCompetition[] },
): AnnualCB {
  const tw = Math.max(8, Math.min(52, Math.round(totalWeeks)));
  // Клонируем и сортируем: аргумент не мутируется, ручные бои переживают «Собрать год».
  const competitions = (opts?.competitions || [])
    .filter((c): c is AnnualCBCompetition => !!c)
    .map((c) => ({ ...c }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // P0-10: цикл требует ≥8 нед — больше 4 и больше floor(tw/8) циклов не бывает
  const maxCycles = Math.max(1, Math.min(4, Math.floor(tw / 8)));
  const cycles = Math.max(1, Math.min(maxCycles, Math.round(opts?.cycles ?? 1)));
  if (cycles === 1) {
    // пропорции ATR 50/30/20 — используем largest remainder как в periodization
    const accum = Math.round(tw * 0.5);
    const trans = Math.round(tw * 0.3);
    const real = Math.max(1, tw - accum - trans);
    const blocks: AnnualCBBlock[] = [
      {
        id: `atr_acc_${discipline}_${tw}`,
        startWeek: 1,
        weeks: accum,
        discipline,
        phase: 'accumulation',
        status: 'planned',
      },
      {
        id: `atr_trans_${discipline}_${tw}`,
        startWeek: accum + 1,
        weeks: trans,
        discipline,
        phase: 'transmutation',
        status: 'planned',
      },
      {
        id: `atr_real_${discipline}_${tw}`,
        startWeek: accum + trans + 1,
        weeks: real,
        discipline,
        phase: 'realization',
        status: 'planned',
      },
    ];
    if (tw >= 40) {
      const transWeeks = 2;
      blocks[2].weeks = Math.max(1, blocks[2].weeks - transWeeks);
      blocks.push({
        id: `atr_transit_${discipline}_${tw}`,
        startWeek: tw - transWeeks + 1,
        weeks: transWeeks,
        discipline,
        phase: 'transition',
        status: 'planned',
      });
      let cur = 1;
      for (const b of blocks) {
        b.startWeek = cur;
        cur += b.weeks;
      }
    } else {
      let cur = 1;
      for (const b of blocks) {
        b.startWeek = cur;
        cur += b.weeks;
      }
    }
    return applyCompetitionTapers(
      {
        id: `ann_atr_${discipline}_${tw}`,
        totalWeeks: tw,
        discipline,
        blocks,
        competitions,
        createdAt: new Date().toISOString(),
      },
      startDate,
    );
  }
  // Multi-cycle: делим год на cycles макро-циклов 8-13нед (Issurin 8-13), каждый 5/3/2
  const basePerCycle = Math.floor(tw / cycles);
  const remainder = tw - basePerCycle * cycles;
  const blocks: AnnualCBBlock[] = [];
  let curWeek = 1;
  for (let c = 0; c < cycles; c++) {
    const cWeeks = basePerCycle + (c < remainder ? 1 : 0);
    const cDisc = opts?.disciplinePerCycle?.[c] || discipline;
    // внутри цикла 50/30/20 с transition 2нед между циклами (кроме последнего)
    const isLast = c === cycles - 1;
    const effWeeks = isLast && tw >= 40 ? cWeeks : cWeeks > 10 ? cWeeks - 1 : cWeeks; // резерв 1нед transition между циклами
    const accum = Math.round(effWeeks * 0.5);
    const trans = Math.round(effWeeks * 0.3);
    const real = Math.max(1, effWeeks - accum - trans);
    blocks.push({
      id: `atr_c${c + 1}_acc_${cDisc}`,
      startWeek: curWeek,
      weeks: accum,
      discipline: cDisc,
      phase: 'accumulation',
      status: 'planned',
    });
    curWeek += accum;
    blocks.push({
      id: `atr_c${c + 1}_trans_${cDisc}`,
      startWeek: curWeek,
      weeks: trans,
      discipline: cDisc,
      phase: 'transmutation',
      status: 'planned',
    });
    curWeek += trans;
    blocks.push({
      id: `atr_c${c + 1}_real_${cDisc}`,
      startWeek: curWeek,
      weeks: real,
      discipline: cDisc,
      phase: 'realization',
      status: 'planned',
    });
    curWeek += real;
    if (!isLast) {
      // transition 1-2нед: residual strength 30-40д покрывает, aerobic 25-35д — активный отдых
      blocks.push({
        id: `atr_c${c + 1}_transit`,
        startWeek: curWeek,
        weeks: 1,
        discipline: cDisc,
        phase: 'transition',
        status: 'planned',
      });
      curWeek += 1;
    } else if (tw >= 40) {
      blocks.push({
        id: `atr_transit_final`,
        startWeek: curWeek,
        weeks: 2,
        discipline: cDisc,
        phase: 'transition',
        status: 'planned',
      });
      curWeek += 2;
    }
  }
  // P0-10: нормализация суммы недель до tw (каскад с конца)
  normalizeAnnualBlockWeeks(blocks, tw);
  let w = 1;
  for (const b of blocks) {
    b.startWeek = w;
    w += b.weeks;
  }
  return applyCompetitionTapers(
    {
      id: `ann_atr_${discipline}_${tw}_${cycles}c`,
      totalWeeks: tw,
      discipline,
      blocks,
      competitions,
      createdAt: new Date().toISOString(),
    },
    startDate,
  );
}

export function buildAnnualATRCycles(
  discipline: string,
  cycles: number,
  totalWeeks = 52,
  startDate?: string | null,
  disciplinePerCycle?: string[],
): AnnualCB {
  return buildAnnualATR(discipline, totalWeeks, startDate, { cycles, disciplinePerCycle });
}

export function annualResidualNote(cycle: number): string {
  // Issurin residual table
  const notes = [
    'Сила 30-40д · аэроб 25-35д · анаэроб 18-24д · скорость 2-7д — следующий цикл опирается на базу предыдущего',
  ];
  return notes[0];
}

export function annualCBPhaseForWeek(annual: AnnualCB | null, week: number): AnnualCBPhase | null {
  if (!annual) return null;
  for (const b of annual.blocks) if (week >= b.startWeek && week < b.startWeek + b.weeks) return b.phase;
  return null;
}

function isValidIsoDateAnnual(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
/**
 * Тапер-блок под соревнование БЕЗ повторного добавления боя в `competitions`.
 * Нужен «Собрать год»: список боёв уже лежит в annual, а блоки тапера надо вернуть.
 */
export function addCompetitionTaperOnly(
  annual: AnnualCB,
  comp: AnnualCBCompetition,
  startDate?: string | null,
): AnnualCB {
  // P0-11: невалидная дата НЕ попадает в стор (раньше comp добавлялся и ронял ICS)
  if (!comp || !isValidIsoDateAnnual(comp.date)) return annual;
  const next: AnnualCB = { ...annual, blocks: annual.blocks.map((b) => ({ ...b })) } as AnnualCB;
  try {
    const d = new Date(comp.date).getTime();
    // детерм: если передан startDate — считаем от него, иначе от сегодня (fallback)
    const startRef = startDate && isValidIsoDateAnnual(startDate) ? new Date(startDate).getTime() : Date.now();
    if (d < startRef) return next; // бой до старта — не вставляем тапер
    const w = Math.floor((d - startRef) / (7 * 86400000)) + 1;
    if (w >= 1 && w <= annual.totalWeeks) {
      // P1-5 + P7: тапер-блок перед боем (main — 2нед полный, secondary — 1нед мини −25…−35%), с проверкой перекрытия таперов
      const taperWeeks = comp.priority === 'secondary' ? 1 : 2;
      if (w >= taperWeeks && w <= annual.totalWeeks) {
        const taperStart = w - taperWeeks + 1;
        const taperEnd = w;
        const hasOverlap = next.blocks.some(
          (b) => b.phase === 'taper' && !(taperEnd < b.startWeek || taperStart > b.startWeek + b.weeks - 1),
        );
        if (hasOverlap) {
          // P1-7: перекрытие таперов — второй тапер не создаём; блок помечаем,
          // только если боя у него ещё нет. Раньше fightDate перезаписывался, и
          // удаление второго боя снимало тапер первого (remove ищет по дате).
          for (const b of next.blocks) {
            if (w >= b.startWeek && w < b.startWeek + b.weeks && b.fightDate == null) b.fightDate = comp.date;
          }
          return next;
        }
        // найдём блок, содержащий taperStart (`taperStart < start+weeks` —
        // последняя неделя блока включена: при weeks=7, start=1 это 7 ≤ 7).
        const idx = next.blocks.findIndex((b) => taperStart >= b.startWeek && taperStart < b.startWeek + b.weeks);
        if (idx >= 0) {
          const b = next.blocks[idx];
          // проверим что taper помещается внутри одного блока (обычный случай — большой ATR блок)
          const bEnd = b.startWeek + b.weeks - 1;
          if (taperEnd <= bEnd) {
            const prefixWeeks = taperStart - b.startWeek;
            const suffixWeeks = bEnd - taperEnd;
            const newBlocks: AnnualCBBlock[] = [];
            for (let i = 0; i < next.blocks.length; i++) {
              if (i !== idx) {
                newBlocks.push(next.blocks[i]);
                continue;
              }
              if (prefixWeeks > 0)
                newBlocks.push({ ...b, id: `${b.id}_pre`, weeks: prefixWeeks, fightDate: null } as any);
              newBlocks.push({
                id: `taper_${comp.id}`,
                startWeek: taperStart,
                weeks: taperWeeks,
                discipline: b.discipline,
                phase: 'taper' as AnnualCBPhase,
                status: 'planned' as const,
                fightDate: comp.date,
              });
              if (suffixWeeks > 0)
                newBlocks.push({ ...b, id: `${b.id}_post`, weeks: suffixWeeks, fightDate: null } as any);
            }
            // пересчёт startWeek
            let cur = 1;
            for (const nb of newBlocks) {
              nb.startWeek = cur;
              cur += nb.weeks;
            }
            next.blocks = newBlocks;
            next.totalWeeks = cur - 1;
            return next;
          }
        }
      }
      // fallback: просто помечаем блок
      for (const b of next.blocks)
        if (w >= b.startWeek && w < b.startWeek + b.weeks && b.fightDate == null) b.fightDate = comp.date;
    }
  } catch {}
  return next;
}

/** Сохранить бой и вставить/пометить его тапер-блок (полный путь UI). */
export function addCompetitionToAnnual(
  annual: AnnualCB,
  comp: AnnualCBCompetition,
  startDate?: string | null,
): AnnualCB {
  if (!comp || !isValidIsoDateAnnual(comp.date)) return annual;
  const next: AnnualCB = {
    ...annual,
    competitions: [...annual.competitions, comp],
    updatedAt: new Date().toISOString(),
  } as AnnualCB;
  return addCompetitionTaperOnly(next, comp, startDate);
}

/**
 * P1-7: честный ответ для UI — создан ли тапер этого боя (блок id `taper_<compId>`).
 * При перекрытии с чужим тапером бой остаётся в `competitions`, но тапера нет.
 */
export function taperCreatedFor(annual: AnnualCB | null | undefined, compId: string): boolean {
  const tag = `taper_${compId}`;
  return (annual?.blocks || []).some((b) => !!b && String(b.id) === tag);
}

/**
 * Удаление боя. Бой нельзя было удалить вообще: он оставался в annual.competitions
 * навсегда, а его тапер-блок — тоже. Здесь снимаем и бой, и созданный под него
 * taper-блок, склеивая `_pre`/`_post` обратно и пересчитывая startWeek (иначе год
 * «разъезжался» на длину тапера и полоса фаз врала).
 */
export function removeCompetitionFromAnnual(annual: AnnualCB, compId: string): AnnualCB {
  const comp = (annual?.competitions || []).find((c) => c.id === compId);
  if (!comp) return annual;
  const next: AnnualCB = {
    ...annual,
    competitions: annual.competitions.filter((c) => c.id !== compId),
    blocks: annual.blocks.map((b) => ({ ...b })),
    updatedAt: new Date().toISOString(),
  } as AnnualCB;
  if (!comp.date) return next;
  // P1-7: тапер боя опознаём по id `taper_<compId>` (для легаси-годов без такого
  // id — по fightDate). Тапер, чей id принадлежит ДРУГОМУ бою, не трогаем:
  // раньше второй бой в ту же/соседнюю неделю перезаписывал fightDate первого,
  // и удаление второго снимало чужой тапер.
  const ownTaperId = `taper_${comp.id}`;
  const belongsToOtherFight = (b: AnnualCBBlock) =>
    b.phase === 'taper' && String(b.id).startsWith('taper_') && String(b.id) !== ownTaperId;
  const isOwnTaper = (b: AnnualCBBlock) =>
    b.phase === 'taper' && !belongsToOtherFight(b) && (String(b.id) === ownTaperId || b.fightDate === comp.date);
  const kept = next.blocks.filter((b) => !isOwnTaper(b));
  if (kept.length !== next.blocks.length) {
    const merged: AnnualCBBlock[] = [];
    for (const b of kept) {
      const last = merged[merged.length - 1];
      if (last && last.phase === b.phase && last.discipline === b.discipline && !last.fightDate && !b.fightDate) {
        last.weeks += b.weeks;
        last.id = `${last.id}+${b.id}`;
      } else {
        merged.push({ ...b });
      }
    }
    let cur = 1;
    for (const b of merged) {
      b.startWeek = cur;
      cur += b.weeks;
    }
    next.blocks = merged;
    // PRO-7: удаление боя не должно укорачивать год — возвращаем недели в блоки.
    const originalTotal = Number(annual.totalWeeks) > 0 ? Math.round(annual.totalWeeks) : null;
    if (originalTotal) {
      normalizeAnnualBlockWeeks(merged, originalTotal);
      let cur2 = 1;
      for (const b of merged) {
        b.startWeek = cur2;
        cur2 += b.weeks;
      }
      next.totalWeeks = originalTotal;
    } else {
      next.totalWeeks = cur - 1;
    }
  } else {
    for (const b of next.blocks) if (!belongsToOtherFight(b) && b.fightDate === comp.date) b.fightDate = null;
  }
  return next;
}

/**
 * №2: авто-год из истории планов + тапер из даты боя свежего плана.
 * Склейка buildAnnualFromCB + addCompetitionToAnnual (main, 2нед); без даты боя — как раньше.
 * Чистая, тестируемая; конструктор — тонкий вызов.
 */
export function autoAnnualWithFightTaper(hist: CombatPlan[]): AnnualCB {
  let ann = buildAnnualFromCB(hist);
  try {
    // №4: даты боёв из ВСЕХ планов истории (дедуп по дате, от старых к новым);
    // у каждого — свой startDate-реф, невалидные тихо скипаются внутрь addCompetitionToAnnual
    const seen = new Set<string>();
    const fights: Array<{ date: string; ref: string | null; id: string }> = [];
    for (const p of hist) {
      const fd = (p as any)?.inputSnapshot?.fightDate;
      if (typeof fd !== 'string' || !fd || seen.has(fd)) continue;
      seen.add(fd);
      fights.push({ date: fd, ref: (p as any)?.inputSnapshot?.startDate || null, id: (p as any)?.id || 'plan' });
    }
    fights.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    fights.forEach((f, i) => {
      ann = addCompetitionToAnnual(
        ann,
        { id: `auto_${f.id}_${i}`, name: 'Бой (из плана)', date: f.date } as AnnualCBCompetition,
        f.ref,
      );
    });
  } catch {
    /* no-op */
  }
  return ann;
}

export function buildAnnualPrintHtml(annual: AnnualCB): string {
  const esc = (s: string) =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const phaseColor: Record<string, string> = {
    accumulation: '#3b82f6',
    transmutation: '#a855f7',
    realization: '#ef4444',
    transition: '#f59e0b',
    gpp: '#10b981',
    power: '#f97316',
    taper: '#06b6d4',
    deload: '#eab308',
    conjugate: '#6366f1',
  };
  const rows = annual.blocks
    .map((b) => {
      const col = phaseColor[b.phase] || '#6b7280';
      // Э5.2: per-block строка плана — сколько недель/сетов/нед даёт собранный план
      const pw = b.plan && Array.isArray(b.plan.weeksData) && b.plan.weeksData.length ? b.plan.weeksData : null;
      const planInfo = pw
        ? `<br><span style="font-size:9px;color:#6b7280">план блока: ${b.plan!.weeks} нед · ${Math.round(pw.reduce((s, w) => s + (w.totalSets || 0), 0) / Math.max(1, b.plan!.weeks))} сетов/нед · ${esc(cbAnnualPhaseName((pw[0]?.phase as any) || b.phase))}</span>`
        : '';
      const errInfo =
        b.status === 'error' && b.error ? `<br><span style="font-size:9px;color:#b91c1c">${esc(b.error)}</span>` : '';
      return `<tr style="background:${col}14; border-left:4px solid ${col}"><td>${b.startWeek}-${b.startWeek + b.weeks - 1}</td><td><span style="background:${col};color:#fff;padding:2px 6px;border-radius:4px;font-size:10px">${esc(cbAnnualPhaseName(b.phase))}</span></td><td>${esc(cbDisciplineName(b.discipline))}</td><td>${b.weeks}нед</td><td>${esc(cbAnnualStatusName(b.status))}${planInfo}${errInfo}</td><td>${b.fightDate ? esc(b.fightDate) : ''}</td></tr>`;
    })
    .join('');
  const comps = annual.competitions
    .map((c) => `<li>${esc(c.name)} — ${esc(c.date)} ${c.weightClass ? '(' + esc(c.weightClass) + ')' : ''}</li>`)
    .join('');
  // Gantt — горизонтальная полоса ATR (как annual-training-print)
  const ganttSegs = annual.blocks
    .map((b) => {
      const col = phaseColor[b.phase] || '#6b7280';
      const w = ((b.weeks / annual.totalWeeks) * 100).toFixed(2);
      const label = `${esc(cbAnnualPhaseName(b.phase))} ${b.weeks}н`;
      return `<div title="${label} нед ${b.startWeek}-${b.startWeek + b.weeks - 1}${b.fightDate ? ' бой ' + esc(b.fightDate) : ''}" style="width:${w}%;background:${col};display:flex;align-items:center;justify-content:center;color:#fff;font-size:7px;font-weight:700;overflow:hidden;white-space:nowrap;border-right:0.5px solid #fff">${b.weeks >= 3 ? label : ''}</div>`;
    })
    .join('');
  const gantt = `<div style="display:flex;height:14px;border-radius:6px;overflow:hidden;border:0.5px solid #e5e7eb;margin:8px 0 4px">${ganttSegs}</div><div style="display:flex;justify-content:space-between;font-size:8px;color:#6b7280"><span>Нед 1</span><span>Нед ${annual.totalWeeks}</span></div>`;
  const hash = `cb-${annual.discipline}-${annual.totalWeeks}w-${annual.blocks.map((b) => b.phase[0]).join('')}`;
  return `<html><head><meta charset="utf-8"><title>Годовой план ${esc(cbDisciplineName(annual.discipline))} ${annual.totalWeeks}нед</title><style>body{font-family:Inter,Arial,sans-serif;padding:16px;color:#111}table th{background:#f3f4f6} h1{margin:0 0 8px} @media print{body{padding:8px}}</style></head><body><h1>${esc(cbDisciplineName(annual.discipline).toUpperCase())} · ${annual.totalWeeks}нед · ATR</h1>${gantt}<table border="1" cellpadding="6" style="border-collapse:collapse;width:100%;margin-top:8px"><tr><th>Недели</th><th>Фаза</th><th>Дисциплина</th><th>Длит.</th><th>Статус</th><th>Бой</th></tr>${rows}</table><h3>Соревнования (${annual.competitions.length})</h3><ul>${comps || '<li>нет</li>'}</ul><div style="margin-top:12px;padding:8px 10px;background:#f3f4f6;border-radius:6px;font-size:10px;color:#6b7280">hash: ${esc(hash)} · #combat-annual · печать: Ctrl+P → PDF</div></body></html>`;
}

export function buildAnnualIcs(annual: AnnualCB, startDate?: string | null): string {
  const startRaw = startDate ? new Date(startDate) : new Date();
  const start = Number.isFinite(startRaw.getTime()) ? startRaw : new Date();
  const fmt = (d: Date) =>
    (Number.isFinite(d.getTime()) ? d : new Date()).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const escIcs = (s: string) => s.replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//Combat Annual//RU',
    'CALSCALE:GREGORIAN',
  ];
  for (const b of annual.blocks) {
    const s = new Date(start.getTime() + (b.startWeek - 1) * 7 * 86400000);
    const e = new Date(s.getTime() + b.weeks * 7 * 86400000);
    lines.push(
      'BEGIN:VEVENT',
      `UID:cb-${b.id}@bodybuild`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(s)}`,
      `DTEND:${fmt(e)}`,
      `SUMMARY:${escIcs(`${cbAnnualPhaseName(b.phase)} ${cbDisciplineName(b.discipline)} ${b.weeks}нед`)}`,
      `DESCRIPTION:${escIcs(`Фаза ${cbAnnualPhaseName(b.phase)}, статус ${cbAnnualStatusName(b.status)}${b.fightDate ? ' бой ' + b.fightDate : ''}`)}`,
      'END:VEVENT',
    );
  }
  for (const c of annual.competitions) {
    // P0-11: невалидная дата соревнования пропускается, а не роняет экспорт
    if (!isValidIsoDateAnnual(c.date)) continue;
    const d = new Date(c.date);
    const e = new Date(d.getTime() + 86400000);
    lines.push(
      'BEGIN:VEVENT',
      `UID:comp-${c.id}@bodybuild`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(d)}`,
      `DTEND:${fmt(e)}`,
      `SUMMARY:${escIcs(`Бой: ${c.name}`)}`,
      `DESCRIPTION:${escIcs(c.weightClass || '')}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
