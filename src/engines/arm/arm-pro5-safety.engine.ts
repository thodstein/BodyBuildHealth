/**
 * arm-pro5-safety.engine.ts — PRO-5 P1 safety-гейты (чистый модуль без импортов).
 *
 * Источники: Öğümsöğütlü & Özcan 2026 (PMID 42204597: ось/ротация, защита 62.2%);
 * Melkonyan & Petrosyan 2026 (PMID 42741895: hook чаще связан с травмой локтя,
 * OR 2.5, exploratory); Marotta 2026 (Appl Sci 16(2):713, doi:10.3390/app16020713:
 * hook-ЭМГ — PT concentric 30.14→127.3 µV, flexor-pronator нагрузка).
 * Hook-кап 12 — практика/эвристика клуба (не РКИ);
 * эксцентрик 3×12 — практика (эксцентрика/HSRT при тендинопатии: PMID 43108098,
 * Achilles/patellar, не локоть); разминка перед столом — практика, не РКИ.
 * Всё gated на явных входах — без входов функции no-op (старые планы целы).
 */

export interface Pro5AxisInput {
  trunkRotatedTowardAttack?: boolean;
  wristElbowShoulderAligned?: boolean;
  wristBehindShoulder?: boolean;
  fightingFromDefense?: boolean;
  wristExtendedDorsally?: boolean;
  coldNoWarmup?: boolean;
  sideMaxAttempt?: boolean;
}

export interface Pro5SafetyInput {
  axisCheck?: Pro5AxisInput;
  warmupDone?: boolean;
  elbowPain?: number; // 0–10 из diary/check-in
  hookCapSets?: number; // недельный кап hook-объёма (дефолт 12)
  technique?: string;
  level?: string;
  weeksToStart?: number | null; // недель до старта (весогонка/проигрыш-гейт)
}

export interface Pro5SafetyResult {
  /** side тяж→техника при high-риске; hook RIR+1 при боли/капе; stress→heavy при losing. */
  forceSideTechnique: boolean;
  hookRirShift: number;
  forbidStressSingles: boolean;
  warmupRequired: boolean;
  blocked: string[]; // критично — кандидат в validator.blocked
  warnings: string[];
  notes: string[]; // строки в rationale
}

/** Подсчёт красных флагов оси (паритет checkHumerusAxis: score≥3 high, ≥1 guarded). */
export function axisScoreOf(a: Pro5AxisInput = {}): number {
  let s = 0;
  if (a.trunkRotatedTowardAttack) s++;
  if (a.wristElbowShoulderAligned === false) s++;
  if (a.wristBehindShoulder) s++;
  if (a.wristExtendedDorsally) s++;
  if (a.coldNoWarmup) s++;
  if (a.fightingFromDefense && a.sideMaxAttempt) s++;
  return s;
}

export function applyPro5Safety(input: Pro5SafetyInput = {}): Pro5SafetyResult {
  const res: Pro5SafetyResult = {
    forceSideTechnique: false,
    hookRirShift: 0,
    forbidStressSingles: false,
    warmupRequired: false,
    blocked: [],
    warnings: [],
    notes: [],
  };
  const score = axisScoreOf(input.axisCheck);
  // S1: axis-gate — high-риск режет боковое в процедуру.
  if (score >= 3) {
    res.forceSideTechnique = true;
    res.blocked.push(
      `Ось: высокий риск (флагов: ${score}): боковое давление — только техника/изометрия, максимум запрещён.`,
    );
    res.notes.push(
      'PRO-5 безопасность: ось — высокий риск, боковое давление переведено в технику (процедура без лифта).',
    );
  } else if (score >= 1) {
    res.warnings.push(`Ось: риск осторожный (флагов: ${score}): держать локоть-якорь, боковое без максимума.`);
  }
  // S3: warmup-gate — холод без разминки.
  if (input.axisCheck?.coldNoWarmup && input.warmupDone !== true) {
    res.warmupRequired = true;
    res.warnings.push('Холод без разминки: блок 10–15 мин (кисть/локоть/плечо) обязателен перед столом.');
    res.notes.push('PRO-5 безопасность: блок разминки назначен (холод/без разминки).');
  }
  // S2: hook-cap — боль медиального локтя или превышение капа.
  const pain = Number(input.elbowPain ?? 0);
  if (pain >= 3) {
    res.hookRirShift = 1;
    res.notes.push(
      'PRO-5 безопасность: боль локтя ≥3 — hook RIR+1 + эксцентрик сгибателей-пронаторов (практика; при острой боли — к врачу).',
    );
    res.warnings.push(
      'Медиальный локоть: hook-объём урезан, добавить эксцентрик сгибателей-пронаторов 3×12 (практика).',
    );
  }
  // S4: losing-gate — защита + близкий старт = без стресс-синглов.
  if (input.axisCheck?.fightingFromDefense && input.weeksToStart != null && input.weeksToStart <= 2) {
    res.forbidStressSingles = true;
    res.notes.push(
      'PRO-5 безопасность: защита + старт ≤2 нед — стресс-синглы 100–125% запрещены (только тяжёлая неделя).',
    );
  }
  return res;
}

/** Упражнение, которое несёт hook-специфичную нагрузку (hook = flexor-pronator +
 *  супинированное/нейтральное предплечье, а не pronated-cup toproll;
 *  ЭМГ hook — Marotta 2026, doi:10.3390/app16020713). */
export interface HookVolumeExercise {
  muscle: string;
  sets: number;
  substitutionGroup?: string;
  workingAngle?: { forearm?: string };
}

/**
 * 28.11.2026 было→стало: hookVolumeOf суммировал ВСЕ wrist_flexors и supinators,
 * включая cup/toproll — hook-кап ругался на плане без hook-объёма. Теперь считается
 * только hook-специфика: супинация + wrist_flexors с супинированным/нейтральным
 * предплечьем (flexor-pronator; hook чаще связан с травмой локтя — Melkonyan 2026,
 * PMID 42741895, exploratory; ЭМГ-нагрузка hook — Marotta 2026,
 * doi:10.3390/app16020713).
 *
 * `hammer` (брахиалис/брахиорадиалис) ИСКЛЮЧЁН: это сгибатели локтя, не
 * flexor-pronator; иначе кап срезал главную мышцу hook-плана до 1 сета
 * (проверено дампом 28.11: brachialis 5 → 1).
 */
export function isHookVolumeExercise(ex: HookVolumeExercise): boolean {
  const sg = String(ex?.substitutionGroup || '').toLowerCase();
  if (sg === 'supination') return true;
  if (String(ex?.muscle || '').toLowerCase() !== 'wrist_flexors') return false;
  const forearm = String(ex?.workingAngle?.forearm || '').toLowerCase();
  if (forearm === 'pronated') return false;
  return forearm === 'supinated' || forearm === 'neutral';
}

/** Недельный hook-объём (hook-специфичные сеты) против капа (12 — практика/эвристика клуба, не РКИ). */
export function hookVolumeOf(week: { sessions: Array<{ exercises: HookVolumeExercise[] }> }): number {
  let s = 0;
  for (const sess of week.sessions)
    for (const ex of sess.exercises) if (isHookVolumeExercise(ex)) s += Number(ex.sets) || 0;
  return s;
}

export function checkHookCap(
  weeks: Array<{ week: number; sessions: Array<{ exercises: HookVolumeExercise[] }> }>,
  cap = 12,
): string[] {
  // Одна строка на план (пиковая неделя), не 8–12 дублей: иначе предупреждение
  // перестают читать (аудит 2026-11, класс «шум гардов»).
  let peak = 0;
  let peakWeek = 0;
  for (const wk of weeks) {
    const vol = hookVolumeOf(wk);
    if (vol > peak) {
      peak = vol;
      peakWeek = wk.week;
    }
  }
  if (peak > cap)
    return [
      `Н${peakWeek}: hook-объём ${peak} > капа ${cap} — перегруз сгибателей-пронаторов (Melkonyan 2026, PMID 42741895; кап 12 — практика/эвристика клуба), часть перенести в toproll.`,
    ];
  return [];
}

/**
 * Эксцентрик flexor-pronator — практика (не РКИ по локтю), назначаемый блок, не диагноз.
 * Эксцентрика/HSRT при тендинопатии: PMID 43108098 (Achilles/patellar, не локоть).
 */
export function flexorPronatorEccentric(): { name: string; sets: number; reps: string; tempo: string; note: string } {
  return {
    name: 'Эксцентрик сгибателей-пронаторов (гантель/резина)',
    sets: 3,
    reps: '12',
    tempo: '4-0-1-0',
    note: 'Медленное опускание 4с + пауза; при острой боли — к врачу, не в план.',
  };
}

/**
 * PRO-5 №5: humerus-чеклист хаба → axisCheck/warmupDone моста.
 * Маппинг (документирован, без выдумок):
 * - 'axis' (ось разорвана) → wristElbowShoulderAligned: false;
 * - 'wrist' (запястье позади) → wristBehindShoulder: true;
 * - 'shoulder' (плечо внутрь) → trunkRotatedTowardAttack: true (плечо внутрь ≈ ротация в атаку);
 * - 'warmup' провален → coldNoWarmup: true; пройден явно (passedIds) → warmupDone: true;
 * - 'elbow' (локоть едет) — прямого флага оси нет, честно не маппим.
 * Пустой failed не значит «разминка сделана»: warmupDone только при явном проходе.
 */
export function humerusChecksToAxis(
  failedIds: string[],
  passedIds: string[] = [],
): { axisCheck?: Pro5AxisInput; warmupDone?: true } {
  const failed = new Set((failedIds || []).map(String));
  const passed = new Set((passedIds || []).map(String));
  const axisCheck: Pro5AxisInput = {};
  if (failed.has('axis')) axisCheck.wristElbowShoulderAligned = false;
  if (failed.has('wrist')) axisCheck.wristBehindShoulder = true;
  if (failed.has('shoulder')) axisCheck.trunkRotatedTowardAttack = true;
  if (failed.has('warmup')) axisCheck.coldNoWarmup = true;
  const out: { axisCheck?: Pro5AxisInput; warmupDone?: true } = {};
  if (Object.keys(axisCheck).length > 0) out.axisCheck = axisCheck;
  if (passed.has('warmup') && !failed.has('warmup')) out.warmupDone = true;
  return out;
}

/** Чтение моста из стора: нет записи → null (неизвестно ≠ сделано). */
export function readHumerusBridge(
  getItem: (key: string) => string | null,
): { armAxisCheck?: Pro5AxisInput; armWarmupDone?: true } | null {
  try {
    const raw = getItem('he_arm_humerus_checks');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { failed?: unknown; passed?: unknown };
    if (!parsed || typeof parsed !== 'object') return null;
    const hasFailed = Array.isArray(parsed.failed);
    const hasPassed = Array.isArray(parsed.passed);
    if (!hasFailed && !hasPassed) return null;
    const failed = hasFailed ? (parsed.failed as string[]) : [];
    const passed = hasPassed ? (parsed.passed as string[]) : [];
    const mapped = humerusChecksToAxis(failed, passed);
    if (!mapped.axisCheck && mapped.warmupDone !== true) return null;
    const out: { armAxisCheck?: Pro5AxisInput; armWarmupDone?: true } = {};
    if (mapped.axisCheck) out.armAxisCheck = mapped.axisCheck;
    if (mapped.warmupDone === true) out.armWarmupDone = true;
    return out;
  } catch {
    return null;
  }
}
