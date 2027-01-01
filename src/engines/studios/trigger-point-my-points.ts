/**
 * trigger-point-my-points.ts — JT W13 (SX-08): «Мои триггерные точки».
 *
 * Отметка найденных/болезненных ТТ и «что помогло» → `he_tp_my_points_v1`
 * (объект: trpId → { foundAt, tender, helped?, note? }).
 * Сводка: количество по мышцам, топ «что помогло». Справочно, не диагноз.
 */
export const TP_MY_POINTS_KEY = 'he_tp_my_points_v1';

export interface MyTriggerPoint {
  trpId: string;
  /** ISO-дата отметки. */
  foundAt: string;
  /** Болезненная при пальпации (по ощущению пользователя). */
  tender: boolean;
  helped?: string;
  note?: string;
}

export function isIsoDateLike(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s);
}

function readMap(): Record<string, MyTriggerPoint> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(TP_MY_POINTS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, MyTriggerPoint> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!k.trim() || !v || typeof v !== 'object') continue;
      const r = v as Record<string, unknown>;
      if (!isIsoDateLike(r.foundAt)) continue;
      const item: MyTriggerPoint = { trpId: k.trim(), foundAt: r.foundAt, tender: !!r.tender };
      if (typeof r.helped === 'string' && r.helped.trim()) item.helped = r.helped.trim().slice(0, 200);
      if (typeof r.note === 'string' && r.note.trim()) item.note = r.note.trim().slice(0, 500);
      out[item.trpId] = item;
    }
    return out;
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, MyTriggerPoint>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(TP_MY_POINTS_KEY, JSON.stringify(map));
  } catch {
    /* квота/приватный режим */
  }
}

export function loadMyTriggerPoints(): MyTriggerPoint[] {
  return Object.values(readMap()).sort((a, b) => b.foundAt.localeCompare(a.foundAt) || a.trpId.localeCompare(b.trpId));
}

export function getMyTriggerPoint(trpId: string): MyTriggerPoint | null {
  return readMap()[trpId.trim()] || null;
}

/** Отметить/обновить точку. */
export function saveMyTriggerPoint(
  trpId: string,
  patch: { foundAt?: string; tender?: boolean; helped?: string; note?: string },
  nowIso?: string,
): MyTriggerPoint[] {
  const id = trpId.trim();
  if (!id) return loadMyTriggerPoints();
  const map = readMap();
  const prev = map[id];
  const next: MyTriggerPoint = {
    trpId: id,
    foundAt:
      patch.foundAt && isIsoDateLike(patch.foundAt)
        ? patch.foundAt
        : prev?.foundAt || nowIso || new Date().toISOString(),
    tender: patch.tender ?? prev?.tender ?? false,
  };
  const helped = patch.helped !== undefined ? patch.helped.trim() : prev?.helped || '';
  if (helped) next.helped = helped.slice(0, 200);
  const note = patch.note !== undefined ? patch.note.trim() : prev?.note || '';
  if (note) next.note = note.slice(0, 500);
  map[id] = next;
  writeMap(map);
  return loadMyTriggerPoints();
}

export function removeMyTriggerPoint(trpId: string): MyTriggerPoint[] {
  const map = readMap();
  delete map[trpId.trim()];
  writeMap(map);
  return loadMyTriggerPoints();
}

export function clearMyTriggerPoints(): void {
  writeMap({});
}

export interface MyPointsSummary {
  total: number;
  tenderCount: number;
  byMuscle: Array<{ muscleId: string; count: number; tender: number }>;
  topHelped: Array<{ text: string; count: number }>;
}

/** Сводка из списка точек (trpId вида `upper-trapezius-1`; muscleId — префикс до последнего `-<n>`). */
export function summarizeMyTriggerPoints(points: MyTriggerPoint[]): MyPointsSummary {
  const byMuscle = new Map<string, { count: number; tender: number }>();
  const helped = new Map<string, number>();
  let tenderCount = 0;
  for (const p of points) {
    const muscleId = p.trpId.replace(/-\d+$/, '');
    const cur = byMuscle.get(muscleId) || { count: 0, tender: 0 };
    cur.count += 1;
    if (p.tender) {
      cur.tender += 1;
      tenderCount += 1;
    }
    byMuscle.set(muscleId, cur);
    const h = (p.helped || '').trim().toLowerCase();
    if (h) helped.set(h, (helped.get(h) || 0) + 1);
  }
  return {
    total: points.length,
    tenderCount,
    byMuscle: [...byMuscle.entries()]
      .map(([muscleId, v]) => ({ muscleId, ...v }))
      .sort((a, b) => b.count - a.count || a.muscleId.localeCompare(b.muscleId)),
    topHelped: [...helped.entries()]
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
      .slice(0, 5),
  };
}
