/**
 * diagnostic-studio-case-sync.ts — перенос снимка этапов направления в кейс.
 *
 * «Собрать кейс из текущих данных» — явное действие пользователя: снимок
 * адаптера (`DiagDirectionSnapshot`) заменяет факты/гипотезы/коррекции/
 * упражнения/технику кейса, но НЕ трогает уже запланированные ретесты и
 * отметки о переносе в план. Всё локально и без сети.
 */
import type { DiagDirectionSnapshot } from './diagnostic-studio-stages';
import type {
  DiagCaseCorrection,
  DiagCaseExercise,
  DiagCaseFact,
  DiagCaseHypothesis,
  DiagCaseRedFlag,
  DiagnosticCase,
} from './diagnostic-studio-case';
import { diagId } from './diagnostic-studio-case';

/** Слияние снимка в кейс: детерминированные id, без дублей, дата обновления — now. */
export function applySnapshotToCase(
  c: DiagnosticCase,
  s: DiagDirectionSnapshot,
  now: Date = new Date(),
): DiagnosticCase {
  const iso = now.toISOString();

  const facts: DiagCaseFact[] = s.facts.map((f) => {
    const fact: DiagCaseFact = {
      id: f.id,
      kind: f.kind,
      label: f.label,
      value: f.numeric !== undefined ? f.numeric : f.value,
      at: f.at ?? iso,
    };
    if (f.unit) fact.unit = f.unit;
    if (f.sourceRef) fact.sourceRef = f.sourceRef;
    return fact;
  });

  const factIdSet = new Set(facts.map((f) => f.id));
  const hypotheses: DiagCaseHypothesis[] = s.hypotheses.map((h) => {
    const supportingFactIds = (h.supporting ?? []).filter((x) => factIdSet.has(x));
    const items: DiagCaseHypothesis = {
      id: h.id,
      label: h.label,
      confidence: h.confidence,
      supportingFactIds,
      contradictingFactIds: [],
    };
    if (h.causeRef) items.causeRef = h.causeRef;
    const supNotes = (h.supporting ?? []).filter((x) => !factIdSet.has(x));
    if (supNotes.length) items.supportingNotes = supNotes;
    if (h.contradicting?.length) items.contradictingNotes = [...h.contradicting];
    return items;
  });

  // Сохраняем отметку «перенесено в план» у коррекций с тем же id.
  const appliedByOldId = new Map(c.corrections.map((k) => [k.id, k]));
  const corrections: DiagCaseCorrection[] = s.corrections.map((k) => {
    const prev = appliedByOldId.get(k.id);
    const item: DiagCaseCorrection = { id: k.id, priority: k.priority, title: k.title };
    if (k.goal) item.goal = k.goal;
    if (k.dose) item.dose = k.dose;
    if (k.cue) item.cue = k.cue;
    if (k.why) item.why = k.why;
    if (k.regression) item.regression = k.regression;
    if (k.progression) item.progression = k.progression;
    if (k.exerciseId) item.exerciseId = k.exerciseId;
    if (k.targetTab) item.targetTab = k.targetTab;
    if (k.sourceRef) item.sourceRef = k.sourceRef;
    if (prev?.appliedAt) {
      item.appliedAt = prev.appliedAt;
      if (prev.appliedVia) item.appliedVia = prev.appliedVia;
    }
    return item;
  });

  const exercises: DiagCaseExercise[] = s.exercises.map((e) => {
    const item: DiagCaseExercise = { id: e.id, title: e.title };
    if (e.target) item.target = e.target;
    if (e.dosage) item.dosage = e.dosage;
    if (e.cue) item.cue = e.cue;
    if (e.regression) item.regression = e.regression;
    if (e.progression) item.progression = e.progression;
    if (e.equipment) item.equipment = e.equipment;
    if (e.exerciseId) item.exerciseId = e.exerciseId;
    if (e.sourceRef) item.sourceRef = e.sourceRef;
    return item;
  });

  const existingFlags = new Set((c.redFlags ?? []).map((f) => f.label ?? f.id));
  const redFlags: DiagCaseRedFlag[] = [...(c.redFlags ?? [])];
  s.redFlags.forEach((text, idx) => {
    if (!text || existingFlags.has(text)) return;
    existingFlags.add(text);
    redFlags.push({ id: `rf:${idx}:${diagId('rf').slice(3, 9)}`, at: iso, action: 'stop', label: text });
  });

  const evidence = new Set<string>([...(c.evidenceIds ?? []), ...(s.evidenceIds ?? [])]);

  const next: DiagnosticCase = {
    ...c,
    updatedAt: iso,
    facts,
    hypotheses,
    corrections,
    exercises,
    redFlags,
    retests: c.retests,
    evidenceIds: Array.from(evidence),
  };
  if (s.technique) {
    const t = s.technique;
    next.technique = {
      error: t.error,
      cue: t.cue,
      ...(t.drill ? { drill: t.drill } : {}),
      ...(t.recheck ? { recheck: t.recheck } : {}),
      ...(t.sourceRef ? { sourceRef: t.sourceRef } : {}),
    };
  } else {
    delete next.technique;
  }
  return next;
}

/** Дата по умолчанию для нового ретеста: через N дней от today (YYYY-MM-DD). */
export function defaultRetestDue(daysAhead = 28, from: Date = new Date()): string {
  const d = new Date(from.getTime());
  d.setDate(d.getDate() + daysAhead);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/**
 * Дата-строка → ISO-момент 09:00 локального времени (для напоминания и ICS).
 * Пустая/битая дата → null (честно: напоминание не ставим).
 */
export function retestDueMs(dueAt: string): number | null {
  const s = String(dueAt ?? '').trim();
  if (!s) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (dateOnly) {
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 9, 0, 0, 0);
    return Number.isFinite(dt.getTime()) ? dt.getTime() : null;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}
