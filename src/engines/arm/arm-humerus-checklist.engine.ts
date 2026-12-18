/**
 * arm-humerus-checklist.engine.ts — позиционный чек-лист перед тяжёлым столом (PRO-3 P8).
 * Источник маркеров: видеоанализ 74 переломов (SpringerMedicine 2024–2025) —
 * ротация туловища, сломанная ось «кисть–локоть–плечо», запястье позади плеча (81,1%),
 * 62,2% переломов — в защитной позиции. Плюс разминка (ретроспектива PMC 2023:
 * холодный сезон и отсутствие разминки — фактор риска).
 * Чистый движок без порогов силы: любой «нет» → стоп тяжёлого стола сегодня.
 */

export interface HumerusCheck {
  id: string;
  label: string;
  hint: string;
}

export const HUMERUS_CHECKS: HumerusCheck[] = [
  { id: 'axis', label: 'Ось цела', hint: 'кисть–локоть–плечо на одной линии' },
  { id: 'wrist', label: 'Запястье впереди', hint: 'не позади плеча' },
  { id: 'shoulder', label: 'Плечо не внутрь', hint: 'не ушло внутрь/назад (защита ≠ завал)' },
  { id: 'elbow', label: 'Локоть стоит', hint: 'не едет по подушке' },
  { id: 'warmup', label: 'Разминка сделана', hint: 'кровь в локте/кисти, лёгкие подходы' },
];

export interface HumerusCheckResult {
  ok: boolean;
  assessed: number;
  total: number;
  passedIds: string[];
  failedIds: string[];
  failedLabels: string[];
  pendingIds: string[];
  stopLine: string | null;
}

/**
 * Три состояния чека: явный проход (passedIds), явный провал (failedIds) или
 * «не оценено». `ok` — только когда все 5 чеков явно пройдены и провалов нет:
 * пустой список провалов больше не значит «всё зелёное».
 */
export function checkHumerusChecklist(failedIds: string[], passedIds: string[] = []): HumerusCheckResult {
  const known = new Set(HUMERUS_CHECKS.map((c) => c.id));
  const failedIn = new Set((failedIds || []).map(String).filter((id) => known.has(id)));
  const passedIn = new Set((passedIds || []).map(String).filter((id) => known.has(id) && !failedIn.has(id)));
  const failed = HUMERUS_CHECKS.filter((c) => failedIn.has(c.id)).map((c) => c.id);
  const failedLabels = HUMERUS_CHECKS.filter((c) => failedIn.has(c.id)).map((c) => c.label);
  const passed = HUMERUS_CHECKS.filter((c) => passedIn.has(c.id)).map((c) => c.id);
  const pending = HUMERUS_CHECKS.filter((c) => !failedIn.has(c.id) && !passedIn.has(c.id)).map((c) => c.id);
  return {
    ok: failed.length === 0 && passed.length === HUMERUS_CHECKS.length,
    assessed: failed.length + passed.length,
    total: HUMERUS_CHECKS.length,
    passedIds: passed,
    failedIds: failed,
    failedLabels,
    pendingIds: pending,
    stopLine: failed.length
      ? `⛔ broken arm position — стоп: тяжёлый стол сегодня запрещён (сбоит: ${failedLabels.join(', ')})`
      : null,
  };
}

// ── P5: humerus-danger v2 — динамика схватки, не только поза ─────────────
// Источники: Ogawa syst. review (winning 9 / even 17 / losing 20 из 46 —
// ломаются во всех фазах, не только в проигрыше), Kruczynski 60 MPa,
// teen medial epicondyle (зона роста), WAF dangerous position.

export interface HumerusDangerInput {
  losing?: boolean | null; // идёт проигрыш прямо сейчас
  sideMax?: boolean | null; // дожимание на максимуме
  elbowDeg?: number | null; // угол локтя (оценка)
  fatigue?: boolean | null; // усталость/конец турнира
  teen?: boolean | null; // 14–17 лет (epicondyle, не shaft)
  pressAttempt?: boolean | null; // идёт пресс
  axisOk?: boolean | null; // ось кисть–локоть–плечо цела
}

export interface HumerusDangerResult {
  stop: boolean;
  reasons: string[];
  note: string;
}

/** Живой guard: losing + side_max + острый локоть + усталость = стоп. */
export function assessHumerusDanger(input: HumerusDangerInput = {}): HumerusDangerResult {
  const reasons: string[] = [];
  if (input.losing && input.sideMax) {
    reasons.push('дожим на максимуме в проигрыше — торсия пиковая (сдайся/уйди в ремень, не держи на кости)');
  }
  const elbowRaw = input.elbowDeg as unknown;
  // null/undefined/''/пробелы — «угол не введён», а не 0° (Number(null) === 0
  // давал ложный стоп «локоть ~0° <90°» на пустой панели Danger).
  const elbow =
    elbowRaw == null || (typeof elbowRaw === 'string' && elbowRaw.trim() === '') ? Number.NaN : Number(elbowRaw);
  if (Number.isFinite(elbow) && elbow < 90) {
    reasons.push(`локоть ~${elbow}° <90° под нагрузкой — острый угол + торсия`);
  }
  if (input.fatigue && (input.losing || input.sideMax)) {
    reasons.push('усталость + борьба до конца — моторика плывёт, риск позы');
  }
  if (input.axisOk === false) {
    reasons.push('ось разбита — момент уходит в кость, а не в мышцы');
  }
  if (input.pressAttempt && input.axisOk === false) {
    reasons.push('пресс на разбитой оси — запрещён (только по оси + tendon≤18)');
  }
  const teenNote = input.teen
    ? ' Teen 14–17: риск не shaft, а medial epicondyle — без отказов и без максимумов в проигрыше.'
    : '';
  const stop = reasons.length > 0;
  return {
    stop,
    reasons,
    note: stop ? `⛔ humerus-danger: ${reasons.join('; ')}.${teenNote}` : `Опасной динамики нет.${teenNote}`,
  };
}
