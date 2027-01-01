/**
 * visit-questions.ts — V2 «Вопросы и „открытое“» раздела «Визит и документы»
 * студии «Здоровье» (Training Ledger v2).
 *
 * Детерминированные вопросы врачу по фактическим данным приложения:
 *  - анализы вне нормы — по панелям `labs-panels.engine` (критические → P1);
 *  - просроченная профилактика — по `prevention-due.engine` (state = overdue);
 *  - высокие клинические риск-скоры — блоки `clinical-risk-scores` со status high;
 *  - жалобы/зоны боли из дневника здоровья за 30 дней (`health-body-map.engine`);
 *  - текущие препараты/лекарства/БАД — взаимодействия и контроль БЕЗ дозирования.
 *
 * Пользователь может добавить свой вопрос, отметить «спросил/ответил» и удалить
 * только свой вопрос. Хранение — localStorage `he_health_visit_questions_v1`
 * (try/catch, валидация JSON). Сгенерированные вопросы не хранятся: они
 * пересчитываются из данных, а в хранилище лежат только пользовательские
 * вопросы и переопределения статусов. Чистый модуль без React; пороги не
 * выдумываются — берутся из существующих движков/наблюдений дневника
 * (шкала боли 0–10: «внимание» с 4, «тревожно» с 7 — как в `getUnifiedTodayStatus`).
 */
import type { LabPoint } from '../../core/types';
import type { LabInterpretation } from '../lab-analysis.engine';
import type { UnifiedHealthEntry } from '../health-diary.engine';
import type { ClinicalRiskResult } from '../clinical-risk-scores';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';
import { buildLabPanels, panelForCode } from './labs-panels.engine';
import { buildPreventionPlan } from './prevention-due.engine';
import { computeBodyZoneStats } from './health-body-map.engine';

export type VisitQuestionStatus = 'open' | 'asked' | 'answered';
export type VisitQuestionPriority = 1 | 2 | 3;
export type VisitQuestionSource = 'labs' | 'prevention' | 'risk' | 'complaints' | 'meds' | 'user';

export interface VisitQuestion {
  id: string;
  text: string;
  reason: string;
  source: VisitQuestionSource;
  priority: VisitQuestionPriority;
  status: VisitQuestionStatus;
}

export interface VisitQuestionsInput {
  now?: Date;
  labs?: LabPoint[] | null;
  labInterpretations?: Array<Pick<LabInterpretation, 'code' | 'value' | 'status'>> | null;
  phase?: string | null;
  risk?: ClinicalRiskResult | null;
  diaryEntries?: UnifiedHealthEntry[] | null;
  /** Названия текущих препаратов (профиль/курс) — без дозировок. */
  currentPreparations?: string[] | null;
  /** Названия текущих лекарств из профиля. */
  currentMedications?: string[] | null;
  /** Названия текущих БАД из профиля. */
  currentSupplements?: string[] | null;
}

export const VISIT_QUESTIONS_KEY = 'he_health_visit_questions_v1';
export const VISIT_QUESTIONS_WINDOW_DAYS = 30;
/** Шкала боли дневника 0–10: с 4 — «внимание», с 7 — «тревожно» (как в getUnifiedTodayStatus). */
export const VISIT_QUESTION_PAIN_WATCH = 4;
export const VISIT_QUESTION_PAIN_ALERT = 7;
export const VISIT_QUESTION_MEDS_CAP = 5;

export const VISIT_QUESTION_STATUS_LABELS: Record<VisitQuestionStatus, string> = {
  open: 'Открыт',
  asked: 'Спросил',
  answered: 'Ответил',
};

export const VISIT_QUESTION_SOURCE_LABELS: Record<VisitQuestionSource, string> = {
  labs: 'Анализы',
  prevention: 'Профилактика',
  risk: 'Риск-скоры',
  complaints: 'Жалобы',
  meds: 'Препараты и БАД',
  user: 'Свой вопрос',
};

const SOURCE_RANK: Record<VisitQuestionSource, number> = {
  labs: 0,
  risk: 1,
  prevention: 2,
  complaints: 3,
  meds: 4,
  user: 5,
};

export const VISIT_QUESTION_STATUSES: VisitQuestionStatus[] = ['open', 'asked', 'answered'];

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

function idSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

/** Последняя дата бланка (ISO) среди перечисленных кодов; пусто — нет даты. */
function latestLabDate(labs: LabPoint[] | null | undefined, codes: string[]): string {
  const set = new Set(codes.map((c) => c.toUpperCase()));
  let best = '';
  for (const p of Array.isArray(labs) ? labs : []) {
    if (!p || p.archived) continue;
    const code = String(p?.code || '')
      .trim()
      .toUpperCase();
    if (!set.has(code)) continue;
    const date = String(p?.date || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date > best) best = date;
  }
  return best;
}

/**
 * Детерминированный список вопросов врачу (без localStorage). Сортировка:
 * приоритет (1 — в первую очередь), затем источник, затем id.
 */
export function buildVisitQuestions(input: VisitQuestionsInput): VisitQuestion[] {
  const now = input?.now || new Date();
  const out: VisitQuestion[] = [];

  const interps = (Array.isArray(input?.labInterpretations) ? input.labInterpretations : []).filter(
    (it) => it && typeof it.code === 'string' && it.code.trim() !== '' && Number.isFinite(Number(it.value)),
  );

  // 1. Анализы вне нормы — по панелям (критические значения важнее).
  const panels = buildLabPanels(interps);
  for (const panel of panels.panels) {
    if (panel.outOfRange <= 0) continue;
    const abnormal = panel.markers.filter((m) => m.status !== 'normal');
    const codes = abnormal.map((m) => m.code);
    const list = abnormal.map((m) => `${m.code} ${fmtNum(m.value)}`).join(', ');
    const critical = panel.critical > 0;
    const date = latestLabDate(input.labs, codes);
    out.push({
      id: `labs:${panel.id}`,
      text: critical
        ? `В панели «${panel.label}» есть критические значения (${list}). Что это значит и какие шаги нужны в первую очередь?`
        : `В панели «${panel.label}» отклонения: ${list}. Это допустимо в моей ситуации или нужно дообследование?`,
      reason: `Панель «${panel.label}»: ${panel.outOfRange} из ${panel.total} маркеров вне нормы${
        critical ? `, критических: ${panel.critical}` : ''
      }${date ? `; последний бланк ${date}` : ''}.`,
      source: 'labs',
      priority: critical ? 1 : 2,
      status: 'open',
    });
  }

  // Критические маркеры вне 12 панелей не теряем.
  const seenCritical = new Set<string>();
  for (const it of interps) {
    if (it.status !== 'critical_high') continue;
    const code = String(it.code).trim().toUpperCase();
    if (panelForCode(code) !== null) continue;
    if (seenCritical.has(code)) continue;
    seenCritical.add(code);
    out.push({
      id: `labs:critical:${code}`,
      text: `Критическое значение ${code} ${fmtNum(Number(it.value))}: что оно означает и что делать в первую очередь?`,
      reason: `Маркер ${code} помечен как критически высокий и не входит в стандартные панели.`,
      source: 'labs',
      priority: 1,
      status: 'open',
    });
  }

  // 2. Просроченная профилактика.
  const prevention = buildPreventionPlan({ labs: input?.labs || [], phase: input?.phase || '', now });
  for (const item of prevention) {
    if (item.state !== 'overdue') continue;
    out.push({
      id: `prevention:${item.id}`,
      text: `${item.title} — просрочено: с чего начать и как подготовиться?`,
      reason: `${item.detail}${item.dueDate ? ` · срок ${item.dueDate}` : ''}.`,
      source: 'prevention',
      priority: 1,
      status: 'open',
    });
  }

  // 3. Высокие клинические риск-скоры (статус high; attention/unknown не превращаем в вопрос).
  for (const block of input?.risk?.blocks || []) {
    if (block.status !== 'high') continue;
    out.push({
      id: `risk:${block.id}`,
      text: `Блок «${block.title}»${block.value ? ` (${block.value})` : ''}: что означает отклонение и какое дообследование или наблюдение нужно?`,
      reason: block.summary,
      source: 'risk',
      priority: 1,
      status: 'open',
    });
  }

  // 4. Жалобы: топ зон боли за 30 дней и повторяющиеся симптомы.
  const entries = Array.isArray(input?.diaryEntries) ? input.diaryEntries : [];
  const zoneStats = computeBodyZoneStats(entries, VISIT_QUESTIONS_WINDOW_DAYS, now);
  const topZones = zoneStats
    .filter((z) => z.max >= VISIT_QUESTION_PAIN_WATCH)
    .sort((a, b) => b.avg - a.avg || b.max - a.max || b.days - a.days || a.id.localeCompare(b.id))
    .slice(0, 3);
  for (const z of topZones) {
    out.push({
      id: `complaints:zone:${z.id}`,
      text: `Боль в зоне «${z.label}» (в среднем ${z.avg}/10, пик ${z.max}/10): с чем это может быть связано и что проверить?`,
      reason: `Дневник здоровья за ${VISIT_QUESTIONS_WINDOW_DAYS} дней: ${z.days} дн. с болью в зоне, средняя ${z.avg}/10, пик ${z.max}/10.`,
      source: 'complaints',
      priority: z.max >= VISIT_QUESTION_PAIN_ALERT ? 1 : 2,
      status: 'open',
    });
  }

  const today = localIsoDate(now);
  const from = shiftIsoDate(today, -(VISIT_QUESTIONS_WINDOW_DAYS - 1));
  const symptomMap = new Map<string, { name: string; count: number; maxSeverity: number; lastDate: string }>();
  for (const e of entries) {
    const date = String(e?.date || '');
    if (!date || date < from || date > today) continue;
    for (const s of Array.isArray(e?.symptoms) ? e.symptoms : []) {
      const name = String(s?.name || '').trim();
      if (!name) continue;
      const sevRaw = Number(s?.severity);
      const severity = Number.isFinite(sevRaw) ? sevRaw : 0;
      const key = name.toLowerCase();
      const cur = symptomMap.get(key);
      if (!cur) {
        symptomMap.set(key, { name, count: 1, maxSeverity: severity, lastDate: date });
      } else {
        cur.count += 1;
        if (severity > cur.maxSeverity) cur.maxSeverity = severity;
        if (date > cur.lastDate) cur.lastDate = date;
      }
    }
  }
  const topSymptoms = [...symptomMap.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.maxSeverity - a.maxSeverity ||
        b.lastDate.localeCompare(a.lastDate) ||
        a.name.localeCompare(b.name, 'ru'),
    )
    .slice(0, 2);
  for (const s of topSymptoms) {
    out.push({
      id: `complaints:symptom:${idSlug(s.name)}`,
      text: `Симптом «${s.name}»: ${s.count} дн. за последние ${VISIT_QUESTIONS_WINDOW_DAYS} дней (макс. ${fmtNum(s.maxSeverity)}/5). С чем он может быть связан и что проверить?`,
      reason: `Дневник здоровья: ${s.count} дн. с симптомом, последняя запись ${s.lastDate}.`,
      source: 'complaints',
      priority: 2,
      status: 'open',
    });
  }

  // 5. Препараты / лекарства / БАД: взаимодействия и контроль, строго без дозирования.
  const medGroups: Array<{
    names: string[] | null | undefined;
    kind: 'prep' | 'med' | 'supp';
    reason: string;
  }> = [
    {
      names: input?.currentPreparations,
      kind: 'prep',
      reason: 'Указано в профиле: текущий препарат по курсу. Без дозировок — обсудить с врачом.',
    },
    {
      names: input?.currentMedications,
      kind: 'med',
      reason: 'Указано в профиле: текущее лекарство. Без дозировок — обсудить с врачом.',
    },
    {
      names: input?.currentSupplements,
      kind: 'supp',
      reason: 'Указано в профиле: текущий БАД. Без дозировок — обсудить с врачом.',
    },
  ];
  const seenMed = new Set<string>();
  let medCount = 0;
  for (const group of medGroups) {
    for (const raw of Array.isArray(group.names) ? group.names : []) {
      if (medCount >= VISIT_QUESTION_MEDS_CAP) break;
      const name = String(raw ?? '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seenMed.has(key)) continue;
      seenMed.add(key);
      const isSupp = group.kind === 'supp';
      out.push({
        id: `meds:${group.kind}:${idSlug(name)}`,
        text: isSupp
          ? `Принимаю БАД «${name}»: есть ли взаимодействия с препаратами и на что обратить внимание по анализам?`
          : `Принимаю «${name}»: какие показатели контролировать и есть ли взаимодействия с другими препаратами и БАД?`,
        reason: group.reason,
        source: 'meds',
        priority: isSupp ? 2 : 1,
        status: 'open',
      });
      medCount += 1;
    }
  }

  const seen = new Set<string>();
  return out
    .filter((q) => {
      if (seen.has(q.id)) return false;
      seen.add(q.id);
      return true;
    })
    .sort(
      (a, b) => a.priority - b.priority || SOURCE_RANK[a.source] - SOURCE_RANK[b.source] || a.id.localeCompare(b.id),
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// Персистентность пользовательских вопросов и статусов
// ─────────────────────────────────────────────────────────────────────────────

export interface VisitQuestionState {
  userQuestions: VisitQuestion[];
  /** Переопределения статусов сгенерированных вопросов: id → статус. */
  statuses: Record<string, VisitQuestionStatus>;
}

function isStatus(v: unknown): v is VisitQuestionStatus {
  return v === 'open' || v === 'asked' || v === 'answered';
}

function isPriority(v: unknown): v is VisitQuestionPriority {
  return v === 1 || v === 2 || v === 3;
}

function sanitizeUserQuestion(raw: unknown): VisitQuestion | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const text = typeof r.text === 'string' ? r.text.trim() : '';
  // Пользовательские вопросы всегда живут в пространстве id `user:` —
  // сгенерированные id туда не попадают и не могут быть перезаписаны из хранилища.
  if (!id.startsWith('user:') || !text) return null;
  return {
    id,
    text,
    reason: typeof r.reason === 'string' && r.reason.trim() ? r.reason.trim() : 'Добавлен пользователем',
    source: 'user',
    priority: isPriority(r.priority) ? r.priority : 2,
    status: isStatus(r.status) ? r.status : 'open',
  };
}

/** Чтение состояния вопросов (битый JSON/чужие типы → пустое состояние). */
export function loadVisitQuestionState(): VisitQuestionState {
  const empty: VisitQuestionState = { userQuestions: [], statuses: {} };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(VISIT_QUESTIONS_KEY) : null;
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const userQuestions = dedupeQuestions(parsed.map(sanitizeUserQuestion));
      return { userQuestions, statuses: {} };
    }
    if (!parsed || typeof parsed !== 'object') return empty;
    const rec = parsed as Record<string, unknown>;
    const userQuestions = dedupeQuestions(
      Array.isArray(rec.userQuestions) ? rec.userQuestions.map(sanitizeUserQuestion) : [],
    );
    const statuses: Record<string, VisitQuestionStatus> = {};
    if (rec.statuses && typeof rec.statuses === 'object' && !Array.isArray(rec.statuses)) {
      for (const [id, st] of Object.entries(rec.statuses as Record<string, unknown>)) {
        const key = String(id || '').trim();
        if (!key || !isStatus(st)) continue;
        statuses[key] = st;
      }
    }
    return { userQuestions, statuses };
  } catch {
    return empty;
  }
}

function dedupeQuestions(list: Array<VisitQuestion | null>): VisitQuestion[] {
  const out: VisitQuestion[] = [];
  const seen = new Set<string>();
  for (const q of list) {
    if (!q || seen.has(q.id)) continue;
    seen.add(q.id);
    out.push(q);
  }
  return out;
}

/** Запись состояния вопросов. false — хранилище недоступно/квота (UI покажет честно). */
export function saveVisitQuestionState(state: VisitQuestionState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(
      VISIT_QUESTIONS_KEY,
      JSON.stringify({ userQuestions: state.userQuestions, statuses: state.statuses }),
    );
    return true;
  } catch {
    return false;
  }
}

function makeUserQuestionId(existing: VisitQuestion[]): string {
  const base = `user:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
  const used = new Set(existing.map((q) => q.id));
  let id = base;
  let n = 1;
  while (used.has(id)) {
    id = `${base}_${n}`;
    n += 1;
  }
  return id;
}

/** Добавить свой вопрос (пустой текст → null; сбой записи → null). */
export function addUserVisitQuestion(text: string): VisitQuestion | null {
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return null;
  const state = loadVisitQuestionState();
  const question: VisitQuestion = {
    id: makeUserQuestionId(state.userQuestions),
    text: clean.slice(0, 400),
    reason: 'Добавлен пользователем',
    source: 'user',
    priority: 2,
    status: 'open',
  };
  const next: VisitQuestionState = { ...state, userQuestions: [...state.userQuestions, question] };
  return saveVisitQuestionState(next) ? question : null;
}

/** Отметить статус вопроса: «открыт» / «спросил» / «ответил» (свой или сгенерированный). */
export function setVisitQuestionStatus(id: string, status: VisitQuestionStatus): boolean {
  const key = String(id || '').trim();
  if (!key || !isStatus(status)) return false;
  const state = loadVisitQuestionState();
  const idx = state.userQuestions.findIndex((q) => q.id === key);
  if (idx >= 0) {
    const userQuestions = state.userQuestions.map((q, i) => (i === idx ? { ...q, status } : q));
    return saveVisitQuestionState({ ...state, userQuestions });
  }
  const statuses = { ...state.statuses };
  if (status === 'open') delete statuses[key];
  else statuses[key] = status;
  return saveVisitQuestionState({ ...state, statuses });
}

/** Удалить можно только свой вопрос; сгенерированный id → false. */
export function removeUserVisitQuestion(id: string): boolean {
  const key = String(id || '').trim();
  if (!key) return false;
  const state = loadVisitQuestionState();
  const next = state.userQuestions.filter((q) => q.id !== key);
  if (next.length === state.userQuestions.length) return false;
  return saveVisitQuestionState({ ...state, userQuestions: next });
}

/**
 * Слить сгенерированные вопросы с сохранённым состоянием: переопределения
 * статусов применяются к сгенерированным, свои вопросы добавляются в конец.
 */
export function mergeVisitQuestions(generated: VisitQuestion[], state: VisitQuestionState): VisitQuestion[] {
  const out: VisitQuestion[] = (Array.isArray(generated) ? generated : []).map((q) => {
    const override = state?.statuses?.[q.id];
    return override && override !== q.status ? { ...q, status: override } : q;
  });
  const seen = new Set(out.map((q) => q.id));
  for (const q of state?.userQuestions || []) {
    if (!q || seen.has(q.id)) continue;
    seen.add(q.id);
    out.push({ ...q });
  }
  return out;
}
