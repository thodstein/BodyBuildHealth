/**
 * arm-coach-workspace.engine.ts — ARM-R24: локальный коуч-воркспейс (мульти-атлет).
 *
 * Хранит локально (localStorage) список атлетов и привязанные к ним планы/сводки.
 * Без сети/аккаунтов: это локальный рабочий стол тренера; права/облако — внешний контур.
 * Все операции детерминированы при переданном nowIso; ошибки Storage не бросают наружу.
 */
import type { ArmPlan } from './arm-types';

export const ARM_COACH_WORKSPACE_KEY = 'he_arm_coach_workspace_v1';
export const ARM_COACH_ATHLETES_CAP = 40;
export const ARM_COACH_PLANS_CAP = 120;

export interface ArmCoachAthlete {
  id: string;
  name: string;
  note?: string;
  sex?: 'male' | 'female';
  ageYears?: number;
  level?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ArmCoachPlanEntry {
  id: string;
  athleteId: string;
  title: string;
  discipline?: string;
  goal?: string;
  weeks: number;
  totalSets: number;
  savedAt: string;
  plan: ArmPlan;
}

export interface ArmCoachWorkspace {
  version: 1;
  athletes: ArmCoachAthlete[];
  plans: ArmCoachPlanEntry[];
  activeAthleteId?: string;
}

export function emptyArmCoachWorkspace(): ArmCoachWorkspace {
  return { version: 1, athletes: [], plans: [] };
}

function safeStr(v: unknown, cap = 200): string {
  return String(v ?? '')
    .trim()
    .slice(0, cap);
}

function isAthlete(v: any): v is ArmCoachAthlete {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof v.id === 'string' &&
    v.id.length > 0 &&
    typeof v.name === 'string' &&
    v.name.length > 0
  );
}

function normalizePlanEntry(v: any): ArmCoachPlanEntry | null {
  if (!v || typeof v !== 'object') return null;
  if (typeof v.id !== 'string' || typeof v.athleteId !== 'string') return null;
  if (!v.plan || typeof v.plan !== 'object' || !Array.isArray(v.plan.weeks)) return null;
  return {
    id: safeStr(v.id, 100),
    athleteId: safeStr(v.athleteId, 100),
    title: safeStr(v.title, 160) || 'План',
    discipline: v.discipline ? safeStr(v.discipline, 40) : undefined,
    goal: v.goal ? safeStr(v.goal, 40) : undefined,
    weeks: Number(v.weeks) > 0 ? Math.round(Number(v.weeks)) : v.plan.weeks.length,
    totalSets: Number(v.totalSets) > 0 ? Math.round(Number(v.totalSets)) : countPlanSets(v.plan),
    savedAt: safeStr(v.savedAt, 40) || '—',
    plan: v.plan,
  };
}

export function countPlanSets(plan: ArmPlan | null | undefined): number {
  let n = 0;
  for (const w of plan?.weeks || []) {
    for (const s of w.sessions || []) {
      for (const ex of s.exercises || []) n += Number(ex.sets) || 0;
    }
  }
  return n;
}

export function normalizeArmCoachWorkspace(raw: any): ArmCoachWorkspace {
  if (!raw || typeof raw !== 'object') return emptyArmCoachWorkspace();
  const athletes: ArmCoachAthlete[] = [];
  const seen = new Set<string>();
  for (const a of Array.isArray(raw.athletes) ? raw.athletes : []) {
    if (!isAthlete(a) || seen.has(a.id)) continue;
    seen.add(a.id);
    athletes.push({
      id: safeStr(a.id, 100),
      name: safeStr(a.name, 120),
      ...(a.note ? { note: safeStr(a.note, 600) } : {}),
      ...(a.sex === 'male' || a.sex === 'female' ? { sex: a.sex } : {}),
      ...(Number.isFinite(Number(a.ageYears))
        ? { ageYears: Math.max(0, Math.min(100, Math.round(Number(a.ageYears)))) }
        : {}),
      ...(a.level ? { level: safeStr(a.level, 30) } : {}),
      createdAt: safeStr(a.createdAt, 40) || '—',
      updatedAt: safeStr(a.updatedAt, 40) || safeStr(a.createdAt, 40) || '—',
    });
  }
  const plans: ArmCoachPlanEntry[] = [];
  const seenPlans = new Set<string>();
  for (const p of Array.isArray(raw.plans) ? raw.plans : []) {
    const n = normalizePlanEntry(p);
    if (!n || seenPlans.has(n.id)) continue;
    seenPlans.add(n.id);
    plans.push(n);
  }
  const active =
    typeof raw.activeAthleteId === 'string' && athletes.some((a) => a.id === raw.activeAthleteId)
      ? raw.activeAthleteId
      : athletes[0]?.id;
  return {
    version: 1,
    athletes: athletes.slice(0, ARM_COACH_ATHLETES_CAP),
    plans: plans.slice(-ARM_COACH_PLANS_CAP),
    ...(active ? { activeAthleteId: active } : {}),
  };
}

export function addArmCoachAthlete(
  ws: ArmCoachWorkspace | null | undefined,
  input: { id?: string; name: string; note?: string; sex?: 'male' | 'female'; ageYears?: number; level?: string },
  nowIso = '—',
): { workspace: ArmCoachWorkspace; athlete: ArmCoachAthlete | null; error?: string } {
  const base = normalizeArmCoachWorkspace(ws);
  const name = safeStr(input?.name, 120);
  if (!name) return { workspace: base, athlete: null, error: 'Имя атлета не может быть пустым.' };
  if (base.athletes.length >= ARM_COACH_ATHLETES_CAP) {
    return { workspace: base, athlete: null, error: `Достигнут лимит ${ARM_COACH_ATHLETES_CAP} атлетов.` };
  }
  const slug = `ath_${
    name
      .toLowerCase()
      .replace(/[^a-zа-я0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'athlete'
  }`;
  let id = safeStr(input.id, 100) || slug;
  let n = 1;
  while (base.athletes.some((a) => a.id === id)) id = `${slug}_${++n}`;
  const now = safeStr(nowIso, 40) || '—';
  const ageValid =
    input.ageYears !== null &&
    input.ageYears !== undefined &&
    (input.ageYears as unknown) !== '' &&
    Number.isFinite(Number(input.ageYears));
  const athlete: ArmCoachAthlete = {
    id,
    name,
    ...(input.note ? { note: safeStr(input.note, 600) } : {}),
    ...(input.sex === 'male' || input.sex === 'female' ? { sex: input.sex } : {}),
    ...(ageValid ? { ageYears: Math.max(0, Math.min(100, Math.round(Number(input.ageYears)))) } : {}),
    ...(input.level ? { level: safeStr(input.level, 30) } : {}),
    createdAt: now,
    updatedAt: now,
  };
  return {
    workspace: { ...base, athletes: [...base.athletes, athlete], activeAthleteId: base.activeAthleteId || id },
    athlete,
  };
}

export function updateArmCoachAthlete(
  ws: ArmCoachWorkspace | null | undefined,
  id: string,
  patch: Partial<Pick<ArmCoachAthlete, 'name' | 'note' | 'sex' | 'ageYears' | 'level'>>,
  nowIso = '—',
): ArmCoachWorkspace {
  const base = normalizeArmCoachWorkspace(ws);
  const athletes = base.athletes.map((a) => {
    if (a.id !== id) return a;
    const name = patch.name != null ? safeStr(patch.name, 120) : a.name;
    const rawAge: any = (patch as any).ageYears;
    const ageCleared = rawAge === null || rawAge === '';
    const ageValid = !ageCleared && rawAge !== undefined && Number.isFinite(Number(rawAge));
    const rawSex: any = (patch as any).sex;
    const sexCleared = rawSex === null || rawSex === '';
    const next: ArmCoachAthlete = {
      ...a,
      ...(name ? { name } : {}),
      ...(patch.note != null ? { note: safeStr(patch.note, 600) } : {}),
      ...(patch.sex === 'male' || patch.sex === 'female' ? { sex: patch.sex } : {}),
      ...(ageValid ? { ageYears: Math.max(0, Math.min(100, Math.round(Number(rawAge)))) } : {}),
      ...(patch.level != null ? { level: safeStr(patch.level, 30) } : {}),
      updatedAt: safeStr(nowIso, 40) || a.updatedAt,
    };
    if (ageCleared) delete (next as any).ageYears;
    if (sexCleared) delete (next as any).sex;
    return next;
  });
  return { ...base, athletes };
}

export function removeArmCoachAthlete(ws: ArmCoachWorkspace | null | undefined, id: string): ArmCoachWorkspace {
  const base = normalizeArmCoachWorkspace(ws);
  const athletes = base.athletes.filter((a) => a.id !== id);
  const plans = base.plans.filter((p) => p.athleteId !== id);
  const active = base.activeAthleteId === id ? athletes[0]?.id : base.activeAthleteId;
  return { version: 1, athletes, plans, ...(active ? { activeAthleteId: active } : {}) };
}

export function setActiveArmCoachAthlete(ws: ArmCoachWorkspace | null | undefined, id: string): ArmCoachWorkspace {
  const base = normalizeArmCoachWorkspace(ws);
  if (!base.athletes.some((a) => a.id === id)) return base;
  return { ...base, activeAthleteId: id };
}

export function attachArmPlanToCoach(
  ws: ArmCoachWorkspace | null | undefined,
  input: { athleteId: string; plan: ArmPlan; title?: string },
  nowIso = '—',
): { workspace: ArmCoachWorkspace; entry: ArmCoachPlanEntry | null; error?: string } {
  const base = normalizeArmCoachWorkspace(ws);
  if (!base.athletes.some((a) => a.id === input?.athleteId)) {
    return { workspace: base, entry: null, error: 'Атлет не найден.' };
  }
  if (!input?.plan || !Array.isArray(input.plan.weeks)) {
    return { workspace: base, entry: null, error: 'План не передан.' };
  }
  if (base.plans.length >= ARM_COACH_PLANS_CAP) {
    return { workspace: base, entry: null, error: `Достигнут лимит ${ARM_COACH_PLANS_CAP} планов.` };
  }
  const now = safeStr(nowIso, 40) || '—';
  let seq = base.plans.length + 1;
  let entryId = `cp_${safeStr(input.athleteId, 40)}_${seq}`;
  while (base.plans.some((p) => p.id === entryId)) entryId = `cp_${safeStr(input.athleteId, 40)}_${++seq}`;
  const entry: ArmCoachPlanEntry = {
    id: entryId,
    athleteId: input.athleteId,
    title: safeStr(input.title, 160) || `План ${String(input.plan.goal || '')} ${input.plan.weeks.length} нед`.trim(),
    discipline: input.plan.discipline ? String(input.plan.discipline) : undefined,
    goal: input.plan.goal ? String(input.plan.goal) : undefined,
    weeks: input.plan.weeks.length,
    totalSets: countPlanSets(input.plan),
    savedAt: now,
    plan: JSON.parse(JSON.stringify(input.plan)),
  };
  return { workspace: { ...base, plans: [...base.plans, entry], activeAthleteId: input.athleteId }, entry };
}

export function removeArmCoachPlan(ws: ArmCoachWorkspace | null | undefined, planId: string): ArmCoachWorkspace {
  const base = normalizeArmCoachWorkspace(ws);
  return { ...base, plans: base.plans.filter((p) => p.id !== planId) };
}

export function armCoachAthletePlans(ws: ArmCoachWorkspace | null | undefined, athleteId: string): ArmCoachPlanEntry[] {
  return normalizeArmCoachWorkspace(ws).plans.filter((p) => p.athleteId === athleteId);
}

export interface ArmCoachAthleteSummary {
  athlete: ArmCoachAthlete;
  plansCount: number;
  latestPlan?: ArmCoachPlanEntry;
  totalSetsLatest: number;
  summaryLines: string[];
}

export function buildArmCoachWorkspaceSummary(ws: ArmCoachWorkspace | null | undefined): {
  athletesCount: number;
  plansCount: number;
  athletes: ArmCoachAthleteSummary[];
} {
  const base = normalizeArmCoachWorkspace(ws);
  const athletes = base.athletes.map((athlete) => {
    const plans = base.plans
      .filter((p) => p.athleteId === athlete.id)
      .sort((a, b) => String(a.savedAt).localeCompare(String(b.savedAt)));
    const latest = plans[plans.length - 1];
    return {
      athlete,
      plansCount: plans.length,
      latestPlan: latest,
      totalSetsLatest: latest?.totalSets || 0,
      summaryLines: [
        `${athlete.name}${athlete.ageYears != null ? `, ${athlete.ageYears}` : ''}${athlete.sex ? `, ${athlete.sex}` : ''}${athlete.level ? `, ${athlete.level}` : ''}: планов — ${plans.length}${latest ? `; последний: ${latest.title} (${latest.weeks} нед, ${latest.totalSets} сетов)` : ''}.`,
      ],
    };
  });
  return { athletesCount: base.athletes.length, plansCount: base.plans.length, athletes };
}

export function loadArmCoachWorkspace(store?: Storage | null): ArmCoachWorkspace {
  try {
    const s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!s) return emptyArmCoachWorkspace();
    const raw = s.getItem(ARM_COACH_WORKSPACE_KEY);
    return normalizeArmCoachWorkspace(raw ? JSON.parse(raw) : null);
  } catch {
    return emptyArmCoachWorkspace();
  }
}

export function saveArmCoachWorkspace(ws: ArmCoachWorkspace, store?: Storage | null): { ok: boolean; error?: string } {
  try {
    const s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!s) return { ok: false, error: 'Storage недоступен.' };
    const clean = normalizeArmCoachWorkspace(ws);
    s.setItem(ARM_COACH_WORKSPACE_KEY, JSON.stringify(clean));
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

export function clearArmCoachWorkspace(store?: Storage | null): void {
  try {
    const s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
    s?.removeItem(ARM_COACH_WORKSPACE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Слияние импортированного воркспейса с текущим без потери данных:
 * атлеты/планы добавляются по уникальному id (существующие не перетираются).
 */
export function mergeArmCoachWorkspaces(
  current: ArmCoachWorkspace | null | undefined,
  imported: ArmCoachWorkspace | null | undefined,
): ArmCoachWorkspace {
  const a = normalizeArmCoachWorkspace(current);
  const b = normalizeArmCoachWorkspace(imported);
  const athletes = [...a.athletes];
  for (const at of b.athletes) if (!athletes.some((x) => x.id === at.id)) athletes.push(at);
  const plans = [...a.plans];
  for (const p of b.plans) if (!plans.some((x) => x.id === p.id)) plans.push(p);
  const active =
    b.activeAthleteId && athletes.some((x) => x.id === b.activeAthleteId) ? b.activeAthleteId : a.activeAthleteId;
  return normalizeArmCoachWorkspace({ version: 1, athletes, plans, ...(active ? { activeAthleteId: active } : {}) });
}

export function exportArmCoachWorkspaceJson(ws: ArmCoachWorkspace | null | undefined): string {
  return JSON.stringify({ format: 'arm-coach-workspace', version: 1, workspace: normalizeArmCoachWorkspace(ws) });
}

export function importArmCoachWorkspaceJson(raw: string): {
  workspace: ArmCoachWorkspace;
  ok: boolean;
  error?: string;
} {
  try {
    const parsed = JSON.parse(String(raw || ''));
    if (
      !parsed ||
      parsed.format !== 'arm-coach-workspace' ||
      (parsed.version != null && Number(parsed.version) !== 1)
    ) {
      return { workspace: emptyArmCoachWorkspace(), ok: false, error: 'Неизвестный формат коуч-воркспейса.' };
    }
    return { workspace: normalizeArmCoachWorkspace(parsed.workspace), ok: true };
  } catch {
    return { workspace: emptyArmCoachWorkspace(), ok: false, error: 'Некорректный JSON коуч-воркспейса.' };
  }
}
