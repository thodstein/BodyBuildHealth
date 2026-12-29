/**
 * arm-diag-next-actions.engine.ts — «что делать дальше» по диагностике ARM
 * (parity BB `bb-diag-next-actions.engine`, но без BB-домена и без новых чисел).
 *
 * Зачем: хаб диагностики показывает баллы, предупреждения и вердикты, но
 * пользователю нужен короткий приоритетный список шагов «с чего начинать».
 * Движок выводит действия ТОЛЬКО из переданных данных (никаких выдуманных
 * проблем) и сортирует их детерминированно: сначала безопасность, потом
 * нагрузка/восстановление, потом предупреждения плана, потом пробелы данных.
 *
 * Цепочка приоритетов (priority 1 → 5):
 *  1. redFlags скрининга — стоп;
 *  2. returnToLoad (not allowed / hold / ограничения фазы) и боль в сигналах
 *     готовности (`readiness.signals`) — ограничения нагрузки;
 *  3. readiness red/yellow и ACWR danger/caution (пороги — только
 *     `ARM_READINESS_THRESHOLDS` и зона `armAcwrZoneFor`, без своих чисел);
 *  4. предупреждения `ArmReport.warnings` / audit/validation: сухожилия, MRV,
 *     humerus/side, баланс, стол, покрытие/дубли точек; строки берутся из
 *     входных предупреждений как есть (ссылки на существующие метки);
 *  5. пробелы данных: нет плана / нет согласия / нет данных — info-шаги.
 *
 * Чистый детерминированный модуль: без Date/Math.random/localStorage/UI.
 * Подсказки — практика/эвристика, не медицинское назначение.
 */
import type { ArmPlan, ArmReport } from './arm-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from './arm-types';
import type { ArmReadinessResult } from './arm-readiness.engine';
import { ARM_READINESS_THRESHOLDS } from './arm-readiness.engine';
import { armAcwrZoneFor, type ArmAcwrZone } from './arm-acwr.engine';
import type { ArmReturnToLoadResult } from './arm-return-to-load.engine';
import { getArmExerciseById } from '../../core/exercise-catalog-arm';

export const ARM_DIAG_TARGET_TABS = ['grip', 'wrist', 'pressure', 'strength', 'recovery', 'correction'] as const;
export type ArmDiagTargetTab = (typeof ARM_DIAG_TARGET_TABS)[number];

export type ArmDiagNextActionSeverity = 'stop' | 'warn' | 'info';

export interface ArmDiagNextAction {
  /** Стабильный id правила (для тестов/дедупа/логов, не для UI). */
  id: string;
  /** 1 — самый высокий приоритет (безопасность), 5 — пробелы данных. */
  priority: number;
  severity: ArmDiagNextActionSeverity;
  /** Императив: что сделать. */
  title: string;
  /** Из каких данных это следует. */
  detail: string;
  /** Подпись кнопки/шага. */
  actionLabel: string;
  /** Вкладка хаба диагностики, куда ведёт шаг (если есть подходящая). */
  targetTab?: ArmDiagTargetTab;
}

export interface ArmDiagAcwrInput {
  ratio?: number;
  zone?: string;
  /** Терпимость к форме ArmAcwrResult: `{ overall: { ratio } }`. */
  overall?: { ratio?: number } | null;
}

export interface ArmDiagNextActionsInput {
  redFlags?: string[] | { items?: string[] } | null;
  report?: ArmReport | null;
  readiness?: ArmReadinessResult | null;
  acwr?: ArmDiagAcwrInput | null;
  returnToLoad?: ArmReturnToLoadResult | null;
  audit?: any;
  plan?: ArmPlan | null;
  hasData?: boolean;
  hasConsent?: boolean;
}

const ACWR_ZONE_RANK: Record<ArmAcwrZone, number> = { ok: 0, caution: 1, danger: 2 };

/** Русские подписи зоны ACWR (пороги/зона остаются машинными). */
const ACWR_ZONE_RU: Record<ArmAcwrZone, string> = { ok: 'норма', caution: 'осторожно', danger: 'опасно' };

/** Фазы возврата к нагрузке — читаемые подписи для title/detail. */
const RETURN_PHASE_RU: Record<string, string> = {
  hold: 'удержание',
  isometric: 'изометрия',
  low_load: 'низкая нагрузка',
  build: 'субмаксимальная нагрузка',
  return: 'контролируемый возврат',
  load: 'плановая нагрузка',
};

const muscleRu = (muscle: string): string => ARM_MUSCLE_RU[muscle] || muscle;

const exerciseRu = (exId: string): string => getArmExerciseById(exId)?.name || exId;

const TAB_ACTION_LABEL: Record<ArmDiagTargetTab, string> = {
  grip: 'Открыть хват',
  wrist: 'Открыть кисть/ротацию',
  pressure: 'Открыть давление',
  strength: 'Открыть силу',
  recovery: 'Открыть восстановление',
  correction: 'Открыть коррекцию',
};

const TENDON_WARNING_RE = /сухожил|tendon|кондиционирован/i;
const MRV_WARNING_RE = /MRV|Пик\s|перебор|эффективно/i;
const TABLE_WARNING_RE = /table sessions|table time|мало стола|сессии стола/i;
const HUMERUS_WARNING_RE = /humerus|плеч|side pressure/i;
const BALANCE_WARNING_RE = /баланс|balance/i;
const PAIN_SIGNAL_RE = /pain|боль/i;

const GRIP_MUSCLE_RE = /^(grip_|thumb)/;
const WRIST_MUSCLE_RE = /wrist|pronator|supinator|riser|ulnar|radial|brachioradialis/;
const PRESSURE_MUSCLE_RE = /side_pressure|back_pressure|shoulder_stab|core_anchor/;

function clean(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function asStrings(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    const s = clean(item);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function pushUnique(list: string[], value: string): void {
  const s = clean(value);
  if (s && !list.includes(s)) list.push(s);
}

function compareActions(a: ArmDiagNextAction, b: ArmDiagNextAction): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  // Равные приоритеты — детерминированно по id.
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function tabForMuscle(muscle: string): ArmDiagTargetTab {
  const m = String(muscle || '').toLowerCase();
  if (GRIP_MUSCLE_RE.test(m)) return 'grip';
  if (WRIST_MUSCLE_RE.test(m)) return 'wrist';
  if (PRESSURE_MUSCLE_RE.test(m)) return 'pressure';
  return 'strength';
}

function tabForWarningText(list: string[]): ArmDiagTargetTab {
  const text = list.join(' ');
  const muscles = [...ARM_MUSCLES].sort((a, b) => b.length - a.length);
  for (const m of muscles) {
    if (text.includes(m)) return tabForMuscle(m);
    const ru = ARM_MUSCLE_RU[m];
    if (ru && text.includes(ru)) return tabForMuscle(m);
  }
  return 'correction';
}

function worstAcwrZone(a: ArmAcwrZone | null, b: ArmAcwrZone | null): ArmAcwrZone | null {
  if (!a) return b;
  if (!b) return a;
  return ACWR_ZONE_RANK[b] > ACWR_ZONE_RANK[a] ? b : a;
}

/**
 * Приоритетная цепочка действий диагностики ARM (детерминированно).
 * Пустой/неполный вход не бросает: возвращает info-действия о пробелах данных.
 */
export function armDiagNextActions(input?: ArmDiagNextActionsInput | null): ArmDiagNextAction[] {
  const src: ArmDiagNextActionsInput = input && typeof input === 'object' ? input : {};
  const actions: ArmDiagNextAction[] = [];

  // ── 1. Красные флаги скрининга: единственный полный стоп ──────────────────
  const rawFlags = src.redFlags;
  const flags = Array.isArray(rawFlags)
    ? asStrings(rawFlags)
    : rawFlags && typeof rawFlags === 'object'
      ? asStrings((rawFlags as { items?: string[] }).items)
      : [];
  if (flags.length > 0) {
    actions.push({
      id: 'red-flags',
      priority: 1,
      severity: 'stop',
      title: 'Стоп: активны красные флаги скрининга',
      detail: `Отмечено: ${flags.join(', ')}. Тесты и нагрузка через боль — на паузу; вернуться после снятия флагов (см. раздел «Красные флаги» в хабе).`,
      actionLabel: 'Открыть восстановление',
      targetTab: 'recovery',
    });
  }

  // ── 2. Возврат к нагрузке и боль в готовности ─────────────────────────────
  const rtl = src.returnToLoad && typeof src.returnToLoad === 'object' ? src.returnToLoad : null;
  if (rtl) {
    const phase = clean((rtl as any).phase) || 'hold';
    const allowed = (rtl as any).allowed === true;
    const reasons = asStrings((rtl as any).reasons);
    const rec = clean((rtl as any).recommendation);
    const detail = [...reasons, rec].filter(Boolean).join(' · ');
    if (!allowed || phase === 'hold') {
      actions.push({
        id: 'return-to-load-hold',
        priority: 2,
        severity: 'stop',
        title: 'Стоп-нагрузка: возврат к нагрузке — режим «удержание»',
        detail:
          detail || 'Возврат к нагрузке не разрешён (режим «удержание») — нагрузка ограничена до снятия стоп-сигналов.',
        actionLabel: 'Открыть возврат к нагрузке',
        targetTab: 'recovery',
      });
    } else if (phase !== 'load') {
      const maxPct = Number((rtl as any).maxLoadPct);
      const minRir = Number((rtl as any).minRir);
      actions.push({
        id: 'return-to-load-caution',
        priority: 2,
        severity: 'warn',
        title: `Возврат к нагрузке: фаза «${RETURN_PHASE_RU[phase] || phase}» — вес ≤ ${Number.isFinite(maxPct) ? maxPct : '?'}% от рабочего максимума, RIR ≥ ${Number.isFinite(minRir) ? minRir : '?'}`,
        detail: detail || 'Фаза возврата к нагрузке ограничивает вес/RIR/холд (практика/эвристика).',
        actionLabel: 'Открыть возврат к нагрузке',
        targetTab: 'recovery',
      });
    }
  }

  const readiness = src.readiness && typeof src.readiness === 'object' ? src.readiness : null;
  const readinessSignals = Array.isArray((readiness as any)?.signals)
    ? ((readiness as any).signals as Array<Record<string, unknown>>).filter((s) => s && typeof s === 'object')
    : [];
  const painSignals = readinessSignals.filter((s) => {
    const level = clean(s.level);
    if (level !== 'yellow' && level !== 'red') return false;
    return PAIN_SIGNAL_RE.test(`${clean(s.name)} ${clean(s.reason)}`);
  });
  if (painSignals.length > 0) {
    const worst = painSignals.some((s) => clean(s.level) === 'red') ? 'red' : 'yellow';
    const reasons = asStrings(painSignals.map((s) => clean(s.reason) || clean(s.name)));
    actions.push({
      id: 'pain-caution',
      priority: 2,
      severity: worst === 'red' ? 'stop' : 'warn',
      title: `Боль/сустав: ограничить нагрузку (${worst === 'red' ? 'красный сигнал' : 'жёлтый сигнал'})`,
      detail:
        (reasons.length ? `Сигнал готовности: ${reasons.join(' · ')} — ` : '') +
        'снизить нагрузку на болезненную зону и вернуться к работе после стихания симптомов (не медицинское назначение).',
      actionLabel: 'Открыть восстановление',
      targetTab: 'recovery',
    });
  }

  // ── 3. Готовность и ACWR (пороги из arm-readiness / зона arm-acwr) ────────
  if (readiness) {
    const status = clean((readiness as any).status).toLowerCase();
    const reasons = asStrings((readiness as any).reasons);
    const rec = clean((readiness as any).recommendation);
    const detail = [...reasons, rec].filter(Boolean).join(' · ');
    if (status === 'red') {
      actions.push({
        id: 'readiness-red',
        priority: 3,
        severity: 'stop',
        title: 'Готовность красная: остановить нагрузку и проверить симптомы',
        detail: detail || 'Красная готовность по сон/HRV/боль/sRPE — нагрузка на паузе.',
        actionLabel: 'Открыть восстановление',
        targetTab: 'recovery',
      });
    } else if (status === 'yellow') {
      actions.push({
        id: 'readiness-yellow',
        priority: 3,
        severity: 'warn',
        title: 'Готовность жёлтая: осторожный объём без накрутки',
        detail: detail || 'Жёлтая готовность — сохранить осторожный объём и запас RIR.',
        actionLabel: 'Открыть восстановление',
        targetTab: 'recovery',
      });
    }
  }

  const acwr = src.acwr && typeof src.acwr === 'object' ? src.acwr : null;
  if (acwr) {
    const rawRatio = Number(acwr.ratio ?? acwr.overall?.ratio);
    const ratio = Number.isFinite(rawRatio) && rawRatio > 0 ? rawRatio : null;
    const ratioZone: ArmAcwrZone | null = ratio != null ? armAcwrZoneFor(ratio) : null;
    const zRaw = clean(acwr.zone).toLowerCase();
    const zoneIn: ArmAcwrZone | null =
      zRaw === 'danger' ? 'danger' : zRaw === 'caution' ? 'caution' : zRaw === 'ok' ? 'ok' : null;
    const zone = worstAcwrZone(ratioZone, zoneIn);
    if (zone === 'danger') {
      actions.push({
        id: 'acwr-danger',
        priority: 3,
        severity: 'warn',
        title: `ACWR${ratio != null ? ` ${ratio}` : ''} — зона «${ACWR_ZONE_RU.danger}»: срезать скачок нагрузки`,
        detail:
          ratio != null
            ? `ACWR ${ratio} ≥ порога зоны «${ACWR_ZONE_RU.danger}» ${ARM_READINESS_THRESHOLDS.acwrBlock} — объём не наращивать, проверить восстановление.`
            : `ACWR в зоне «${ACWR_ZONE_RU.danger}» — объём не наращивать, проверить восстановление.`,
        actionLabel: 'Открыть восстановление',
        targetTab: 'recovery',
      });
    } else if (zone === 'caution') {
      actions.push({
        id: 'acwr-caution',
        priority: 3,
        severity: 'warn',
        title: `ACWR${ratio != null ? ` ${ratio}` : ''} — зона «${ACWR_ZONE_RU.caution}»: без наращивания объёма`,
        detail:
          ratio != null
            ? `ACWR ${ratio} ≥ порога зоны «${ACWR_ZONE_RU.caution}» ${ARM_READINESS_THRESHOLDS.acwrCaution} — объём не наращивать, проверить восстановление.`
            : `ACWR в зоне «${ACWR_ZONE_RU.caution}» — объём не наращивать, проверить восстановление.`,
        actionLabel: 'Открыть восстановление',
        targetTab: 'recovery',
      });
    }
  }

  // ── 4. Предупреждения отчёта/аудита/валидации плана ───────────────────────
  const plan = src.plan && typeof src.plan === 'object' ? src.plan : null;
  const report = src.report && typeof src.report === 'object' ? src.report : (plan as any)?.report || null;
  const audit = src.audit && typeof src.audit === 'object' ? (src.audit as any) : null;
  const validation =
    !audit && plan && (plan as any).validation && typeof (plan as any).validation === 'object'
      ? (plan as any).validation
      : null;

  const buckets = {
    tendon: [] as string[],
    mrv: [] as string[],
    humerus: [] as string[],
    balance: [] as string[],
    table: [] as string[],
    generic: [] as string[],
  };

  const warningLines = [
    ...asStrings(report?.warnings),
    ...asStrings(audit?.warnings),
    ...asStrings(validation?.warnings),
  ];
  for (const w of warningLines) {
    if (TENDON_WARNING_RE.test(w)) pushUnique(buckets.tendon, w);
    else if (MRV_WARNING_RE.test(w)) pushUnique(buckets.mrv, w);
    else if (TABLE_WARNING_RE.test(w)) pushUnique(buckets.table, w);
    else if (HUMERUS_WARNING_RE.test(w)) pushUnique(buckets.humerus, w);
    else if (BALANCE_WARNING_RE.test(w)) pushUnique(buckets.balance, w);
    else pushUnique(buckets.generic, w);
  }
  for (const w of [...asStrings(audit?.tendonWarnings), ...asStrings(validation?.tendonWarnings)]) {
    pushUnique(buckets.tendon, w);
  }
  for (const w of [...asStrings(audit?.humerusWarnings), ...asStrings(validation?.humerusWarnings)]) {
    pushUnique(buckets.humerus, w);
  }
  for (const w of [...asStrings(audit?.balanceWarnings), ...asStrings(validation?.balanceWarnings)]) {
    pushUnique(buckets.balance, w);
  }
  const overflowEntries = [
    ...(Array.isArray(audit?.mrvOverflow) ? audit.mrvOverflow : []),
    ...(Array.isArray(validation?.mrvOverflow) ? validation.mrvOverflow : []),
  ];
  for (const item of overflowEntries) {
    if (!item || typeof item !== 'object') continue;
    const muscle = clean((item as any).muscle);
    const sets = Number((item as any).sets);
    const mrv = Number((item as any).mrv);
    if (!muscle || !Number.isFinite(sets) || !Number.isFinite(mrv)) continue;
    pushUnique(buckets.mrv, `Пик ${muscleRu(muscle)}: эффективно ${sets}/нед > MRV ${mrv}`);
  }
  if (audit?.tendonOverload === true) pushUnique(buckets.tendon, 'Перегруз сухожилий');
  if (audit?.shoulderRisk === true) pushUnique(buckets.humerus, 'Риск плеча/ротаторов');

  const joinDetail = (list: string[]): string => list.join(' | ');

  if (buckets.tendon.length > 0) {
    actions.push({
      id: 'tendon-warnings',
      priority: 4,
      severity: 'warn',
      title: `Сухожилия: предупреждений ${buckets.tendon.length} — проверить бюджет`,
      detail: joinDetail(buckets.tendon),
      actionLabel: TAB_ACTION_LABEL.recovery,
      targetTab: 'recovery',
    });
  }
  if (buckets.mrv.length > 0) {
    const tab = tabForWarningText(buckets.mrv);
    actions.push({
      id: 'mrv-warnings',
      priority: 4,
      severity: 'warn',
      title: 'MRV: перебор объёма в пиковой неделе — проверить остаток',
      detail: joinDetail(buckets.mrv),
      actionLabel: TAB_ACTION_LABEL[tab],
      targetTab: tab,
    });
  }
  if (buckets.humerus.length > 0) {
    actions.push({
      id: 'humerus-warnings',
      priority: 4,
      severity: 'warn',
      title: 'Плечо/локоть: предупреждения humerus guard',
      detail: joinDetail(buckets.humerus),
      actionLabel: TAB_ACTION_LABEL.pressure,
      targetTab: 'pressure',
    });
  }
  if (buckets.balance.length > 0) {
    const tab = tabForWarningText(buckets.balance);
    const targetTab: ArmDiagTargetTab = tab === 'wrist' || tab === 'pressure' || tab === 'grip' ? tab : 'correction';
    actions.push({
      id: 'balance-warnings',
      priority: 4,
      severity: 'warn',
      title: 'Баланс нагрузки: предупреждения плана',
      detail: joinDetail(buckets.balance),
      actionLabel: TAB_ACTION_LABEL[targetTab],
      targetTab,
    });
  }
  if (buckets.table.length > 0) {
    actions.push({
      id: 'table-warnings',
      priority: 4,
      severity: 'warn',
      title: 'Стол: доля столовых сессий ниже ориентира',
      detail: joinDetail(buckets.table),
      actionLabel: TAB_ACTION_LABEL.pressure,
      targetTab: 'pressure',
    });
  }
  if (buckets.generic.length > 0) {
    actions.push({
      id: 'plan-warnings',
      priority: 4,
      severity: 'warn',
      title: 'Предупреждения плана',
      detail: joinDetail(buckets.generic),
      actionLabel: TAB_ACTION_LABEL.correction,
      targetTab: 'correction',
    });
  }

  const missing = asStrings(audit?.missing);
  if (missing.length > 0) {
    const covRaw = Number(audit?.coveragePct);
    const cov = Number.isFinite(covRaw) ? ` · покрытие ${covRaw}%` : '';
    actions.push({
      id: 'audit-missing',
      priority: 4,
      severity: 'warn',
      title: `Покрытие плана: не хватает точек — ${missing.length}`,
      detail: `Не покрыты: ${missing.join(', ')}${cov} — добавить коррекцию.`,
      actionLabel: TAB_ACTION_LABEL.correction,
      targetTab: 'correction',
    });
  }
  const duplicates = asStrings(audit?.duplicates);
  if (duplicates.length > 0) {
    actions.push({
      id: 'audit-duplicates',
      priority: 4,
      severity: 'warn',
      title: 'Дубли упражнений в неделе плана',
      detail: `Повторяются: ${duplicates.map(exerciseRu).join(', ')} — проверить распределение по сессиям.`,
      actionLabel: TAB_ACTION_LABEL.correction,
      targetTab: 'correction',
    });
  }

  // ── 5. Пробелы данных (info) ─────────────────────────────────────────────
  const planHasWeeks = !!plan && Array.isArray((plan as any).weeks) && (plan as any).weeks.length > 0;
  if (!planHasWeeks) {
    actions.push({
      id: 'plan-missing',
      priority: 5,
      severity: 'info',
      title: 'Нет плана: собрать мезоцикл в Арм-конструкторе',
      detail: 'Без плана не считаются MRV, сухожильный бюджет и покрытие точек — соберите план в конструкторе.',
      actionLabel: 'Открыть конструктор',
    });
  }
  if (src.hasConsent === false) {
    actions.push({
      id: 'consent-missing',
      priority: 5,
      severity: 'info',
      title: 'Нет согласия: данные диагностики не сохраняются',
      detail: 'Подтвердите согласие в хабе — без него дневник, красные флаги и экспорт не читаются и не пишутся.',
      actionLabel: 'Открыть согласие',
    });
  }
  const hasAnyDiagnostics = !!report || !!readiness || !!acwr || !!rtl || !!audit || planHasWeeks;
  const noData = src.hasData === false || (src.hasData == null && !hasAnyDiagnostics);
  if (noData) {
    actions.push({
      id: 'data-missing',
      priority: 5,
      severity: 'info',
      title: 'Мало данных: заполнить дневник и замеры',
      detail:
        'Нет данных диагностики (дневник sRPE, сила/замеры, чек-ин) — добавьте факт, чтобы цепочка действий была предметной.',
      actionLabel: 'Открыть дневник',
    });
  }

  actions.sort(compareActions);
  return actions;
}

/** Русские токены severity в строке-сводке (поле `severity` остаётся машинным). */
const NEXT_ACTION_SEVERITY_RU: Record<string, string> = { stop: 'стоп', warn: 'внимание', info: 'инфо' };

/** Короткие строки-сводка для UI/отчёта: `1. [стоп] Заголовок — действие`. */
export function armDiagNextActionsSummary(actions: ArmDiagNextAction[] | null | undefined): string[] {
  const list = Array.isArray(actions)
    ? actions.filter(
        (a): a is ArmDiagNextAction => !!a && typeof a === 'object' && typeof (a as any).title === 'string',
      )
    : [];
  if (list.length === 0) return ['Действий по диагностике нет — явных приоритетов не найдено.'];
  return [...list]
    .sort(compareActions)
    .map((a, i) => `${i + 1}. [${NEXT_ACTION_SEVERITY_RU[a.severity] || a.severity}] ${a.title} — ${a.actionLabel}`);
}

/**
 * То же, что armDiagNextActionsSummary, но каждая русская строка переводится переданным
 * словарём (EN/ES-слой ARM): токен severity, заголовок и подпись действия.
 * При RU-словаре (тождественная функция) вывод байт-в-байт совпадает с armDiagNextActionsSummary.
 */
export function armDiagNextActionsSummaryI18n(
  actions: ArmDiagNextAction[] | null | undefined,
  tr: (ru: string) => string,
): string[] {
  const list = Array.isArray(actions)
    ? actions.filter(
        (a): a is ArmDiagNextAction => !!a && typeof a === 'object' && typeof (a as any).title === 'string',
      )
    : [];
  if (list.length === 0) return [tr('Действий по диагностике нет — явных приоритетов не найдено.')];
  return [...list]
    .sort(compareActions)
    .map(
      (a, i) =>
        `${i + 1}. [${tr(NEXT_ACTION_SEVERITY_RU[a.severity] || a.severity)}] ${tr(a.title)} — ${tr(a.actionLabel)}`,
    );
}
