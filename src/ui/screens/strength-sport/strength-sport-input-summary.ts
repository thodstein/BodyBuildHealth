/**
 * strength-sport-input-summary.ts — TP-B-09/TP-B-05-UI (W7B, путь B).
 *
 * Чистые функции без DOM/storage:
 *  - `buildStrengthSportInputSummary(input, opts)` — сводка «Что учтено / Чего не хватает /
 *    Что будет с предупреждением» из фактических полей входа и опциональных фактов
 *    (ПМ-происхождение, снимок безопасности, чек-ин, ПЭД-профиль, журнал, сезон).
 *    Ничего не выдумывает: только поля `StrengthSportInput` и переданные opts.
 *  - `buildPmHintFromJournal(workMax, logs)` — advisory-подсказка ПМ «из журнала» через
 *    `workMaxHintFromLogs` (W7A): берёт записи последнего плана (по planId) и текущие ПМ
 *    мастера; ничего не мутирует и не применяет (применение — явным действием в UI).
 */
import type { StrengthSportInput } from '../../../engines/strength-sport/strength-sport.types';
import {
  workMaxHintFromLogs,
  type CalibrationReportSS,
  type CalibrationSuggestionSS,
} from '../../../engines/strength-sport/strength-sport-pm-calibration.engine';
import type { SSessionSetLog } from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  demoWorkMaxKeys,
  userWorkMaxKeysOf,
  type SSReadinessSafetySnapshot,
  type StrengthSportWorkMode,
} from './strength-sport-wizard-nav';

export interface SSInputSummaryOptions {
  hasUserWorkMax?: boolean;
  readinessSafety?: SSReadinessSafetySnapshot | null;
  workMode?: StrengthSportWorkMode;
  /** Число веществ профиля ПЭД (0/undefined — профиль пуст/неизвестен). */
  profileSubstancesCount?: number;
  /** Есть ли записи в журнале сессий (`he_ss_session_log_v1`). */
  hasSessionLog?: boolean;
  /** Сохранённый чек-ин (scoreCheckin().score, 1..5). */
  checkinScore?: number | null;
  /** Явный флаг lab-множителя: false → 1.00 (нет данных/подтверждённого входа). */
  hasLabMultiplier?: boolean;
  seasonBlocks?: number;
  seasonWeeks?: number;
  annualBlocks?: number;
  annualWeeks?: number;
}

export interface SSInputSummary {
  accounted: string[];
  missing: string[];
  warningNotes: string[];
}

const MODE_LABEL: Record<string, string> = {
  weightlifting: 'Тяжёлая атлетика',
  strongman: 'Силовой экстрим',
  hybrid: 'Гибрид',
};
const GOAL_LABEL: Record<string, string> = {
  strength: 'сила',
  hypertrophy: 'масса',
  peaking: 'пик',
  technique: 'техника',
  maintenance: 'поддержание',
};
const LEVEL_LABEL: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  enhanced: 'enhanced',
};
const METHOD_LABEL: Record<string, string> = {
  compound_first: 'база первой',
  pre_exhaust: 'предутомление',
  post_exhaust: 'постутомление',
};
const DUP_LABEL: Record<string, string> = {
  off: 'выкл',
  heavy_light: 'тяж/лёгк',
  wave: 'волна',
};
const SEX_LABEL: Record<string, string> = { male: 'мужской', female: 'женский' };

const WL_WORKMAX_KEYS = ['snatch', 'cleanJerk', 'backSquat', 'frontSquat', 'deadlift', 'overheadPress'];
const SM_WORKMAX_KEYS = [
  'yokeWalk',
  'farmersWalk',
  'frameCarry',
  'husafellCarry',
  'atlasStone',
  'sandbagLoad',
  'kegToss',
  'carDeadlift',
  'axlePress',
  'logPress',
  'tire',
  'sled',
];

function strList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];
}

function str(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

function pushUnique(list: string[], text: string): void {
  const t = String(text || '').trim();
  if (t && !list.includes(t)) list.push(t);
}

/**
 * Сводка входа мастера перед сборкой.
 * - accounted: что реально учтено в плане (только переданные поля);
 * - missing: чего не хватает/что не заполнено (часть — честное «инфо»);
 * - warningNotes: что будет с предупреждением/делодом/демо-весами после сборки.
 */
export function buildStrengthSportInputSummary(
  input: Partial<StrengthSportInput> | null | undefined,
  opts: SSInputSummaryOptions = {},
): SSInputSummary {
  const src: any = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const o = opts && typeof opts === 'object' ? opts : {};
  const accounted: string[] = [];
  const missing: string[] = [];
  const warningNotes: string[] = [];

  const mode = typeof src.mode === 'string' ? src.mode : 'weightlifting';
  const goal = typeof src.goal === 'string' ? src.goal : 'strength';
  const level = typeof src.level === 'string' ? src.level : 'intermediate';
  const weeks = Number(src.weeks);
  const days = Number(src.daysPerWeek);
  const weeksDays =
    Number.isFinite(weeks) && weeks > 0 && Number.isFinite(days) && days > 0
      ? ` · ${Math.round(weeks)} нед × ${Math.round(days)} дн/нед`
      : '';
  accounted.push(
    `Режим: ${MODE_LABEL[mode] || mode} · цель: ${GOAL_LABEL[goal] || goal} · уровень: ${LEVEL_LABEL[level] || level}${weeksDays}`,
  );

  // ПМ и происхождение (демо vs пользовательские).
  const wm = src.workMax && typeof src.workMax === 'object' && !Array.isArray(src.workMax) ? src.workMax : {};
  const userKeys = userWorkMaxKeysOf(wm, src.userWorkMaxKeys);
  const legacyUser = o.hasUserWorkMax === true && userKeys.length === 0;
  const demoKeys = demoWorkMaxKeys(wm, src.userWorkMaxKeys);
  const relevantDemo = demoKeys.filter((k) =>
    mode === 'strongman'
      ? SM_WORKMAX_KEYS.includes(k) || k === 'backSquat' || k === 'deadlift'
      : mode === 'hybrid'
        ? true
        : WL_WORKMAX_KEYS.includes(k),
  );
  const noUserWorkMax = userKeys.length === 0 && !legacyUser;
  if (userKeys.length > 0) {
    accounted.push(`ПМ пользователя: ${userKeys.join(', ')}`);
  } else if (legacyUser) {
    accounted.push('ПМ пользователя: заданы');
  }
  if (noUserWorkMax) {
    missing.push(
      relevantDemo.length
        ? `ПМ не заданы — используются демо-значения (${relevantDemo.join(', ')}); задайте свои.`
        : 'ПМ не заданы — веса будут от placeholder 60/80/100/120 (демо); задайте свои.',
    );
    warningNotes.push('План будет на демо-весах до подтверждения.');
  } else if (relevantDemo.length) {
    missing.push(`Часть ПМ на демо-значениях: ${relevantDemo.join(', ')} — задайте свои.`);
  }

  // Даты/старт.
  const start = str(src.startDate);
  if (start) accounted.push(`Дата старта: ${start}`);
  else missing.push('Дата старта не выбрана — сетка сессий не привязана к календарю.');
  const competitionDate = str(src.competitionDate);
  if (competitionDate) {
    const tw = Number(src.taperWeeks);
    accounted.push(
      `Дата пика: ${competitionDate}${Number.isFinite(tw) && src.taperWeeks !== undefined ? ` · тейпер ${tw} нед` : ''}`,
    );
  } else if (goal === 'peaking' && src.taperWeeks !== undefined && Number.isFinite(Number(src.taperWeeks))) {
    accounted.push(`Тейпер: ${Number(src.taperWeeks)} нед`);
  }

  // Атлет / пол / возраст / мастерс / женский скрининг.
  const sex = src.sex === 'female' ? 'female' : src.sex === 'male' ? 'male' : '';
  const bw = Number(src.bodyweight);
  const age = Number(src.age);
  if (sex && Number.isFinite(bw) && bw > 0 && Number.isFinite(age) && age > 0) {
    accounted.push(`Атлет: ${SEX_LABEL[sex]}, ${bw} кг, ${age} лет`);
  }
  if (Number.isFinite(age) && age >= 35) {
    const mv = Number(src.mastersVolumePct);
    accounted.push(`Мастерс (${age} лет)${Number.isFinite(mv) && mv > 0 ? `: объём −${mv}%` : ''}`);
  }
  if (sex === 'female') {
    if (src.femalePhaseMode === 'calendar') accounted.push('Женский фазовый режим: календарь');
    else if (src.femalePhaseMode === 'symptoms') accounted.push('Женский фазовый режим: по самочувствию');
    if (src.femaleScreen && typeof src.femaleScreen === 'object' && Object.keys(src.femaleScreen).length > 0) {
      accounted.push('Женский скрининг: заполнен');
    }
  }

  // Инвентарь/травмы/исключения/мобильность/новые поля TP-B-02.
  const equipment = strList(src.equipment);
  accounted.push(equipment.length ? `Инвентарь: ${equipment.join(', ')}` : 'Инвентарь: не ограничен (доступно всё)');
  const injuries = Array.isArray(src.injuries) ? src.injuries : [];
  if (injuries.length > 0) accounted.push(`Травмы: ${injuries.length} — щадящий режим/замены`);
  const excluded = strList(src.excludedExercises);
  if (excluded.length > 0) accounted.push(`Исключённые упражнения: ${excluded.join(', ')}`);
  const favorites = strList(src.favoriteExercises);
  if (favorites.length > 0) accounted.push(`Предпочтительные упражнения: ${favorites.join(', ')}`);
  const mobility = strList(src.mobilityRestrictions);
  if (mobility.length > 0) accounted.push(`Мобильность: ${mobility.join(', ')}`);
  if (src.allowExotic === true) accounted.push('Экзотические упражнения: разрешены (allowExotic)');
  if (src.avoidAxialLoad === true) accounted.push('Осевая нагрузка: избегать (avoidAxialLoad)');
  if (src.tireFixedMass === true) accounted.push('Покрышка: фиксированная масса снаряда (tireFixedMass)');
  if (src.bodyweightCapability && typeof src.bodyweightCapability === 'object') {
    const pu = Number(src.bodyweightCapability.pullUpsStrict);
    const dips = Number(src.bodyweightCapability.dipsStrict);
    const parts: string[] = [];
    if (Number.isFinite(pu) && pu > 0) parts.push(`подтягивания ${Math.round(pu)}`);
    if (Number.isFinite(dips) && dips > 0) parts.push(`брусья ${Math.round(dips)}`);
    if (parts.length) accounted.push(`Собственный вес: ${parts.join(', ')}`);
  }

  // Цикл/режим сборки/методика.
  const cycleId = str(src.cycleId);
  if (cycleId) {
    const faithful = src.cycleMode !== 'adapt';
    accounted.push(`Цикл: ${cycleId} · режим ${faithful ? 'faithful (дословно)' : 'adapt (с гардами)'}`);
    if (faithful) {
      warningNotes.push('Faithful: цикл дословно из шаблона — UI-коррекции (слабые точки) молча не применяются.');
    }
  } else {
    accounted.push('Сборка: параметрическая (без готового цикла)');
  }
  const patternId = str(src.patternId);
  if (patternId) accounted.push(`Сплит: ${patternId}`);
  if (src.methodology && src.methodology !== 'compound_first') {
    accounted.push(`Методика: ${METHOD_LABEL[src.methodology] || src.methodology}`);
  }
  if (src.dupMode && src.dupMode !== 'off') accounted.push(`DUP: ${DUP_LABEL[src.dupMode] || src.dupMode}`);
  if (src.intensityTech === 'cluster') accounted.push('Кластеры 3×1');
  if (Number(src.volumeWavePct) > 0) accounted.push(`Волна объёма ±${Number(src.volumeWavePct)}%`);
  const weakPoints = strList(src.weakPoints);
  if (weakPoints.length > 0) accounted.push(`Слабые точки: ${weakPoints.join(', ')}`);

  // Весогонка/контест.
  const wc = Number(src.weightCutKg);
  if (Number.isFinite(wc) && wc > 0) accounted.push(`Весогонка: −${wc} кг`);
  if (mode === 'strongman') {
    const contestEvents = Array.isArray(src.contest?.events) ? src.contest.events.length : 0;
    if (contestEvents > 0) {
      accounted.push(`Контест: ${contestEvents} ивент(ов)${src.contest?.name ? ` · ${src.contest.name}` : ''}`);
    } else {
      missing.push('Контест не задан для стронга — будет базовый силовой блок (инфо).');
    }
  }

  // ПЭД-контекст (только предупреждения/дисклеймер; объём не меняется, дозы не назначаются).
  const pedCount =
    typeof o.profileSubstancesCount === 'number' && Number.isFinite(o.profileSubstancesCount)
      ? Math.max(0, Math.trunc(o.profileSubstancesCount))
      : null;
  if (pedCount !== null) {
    if (pedCount > 0) {
      accounted.push(
        `ПЭД-контекст: вещества профиля (${pedCount}) — предупреждения/дисклеймер; объём не меняется (mrvMult = 1.00), дозы не назначаются`,
      );
    } else {
      missing.push('Профиль ПЭД не заполнен — ПЭД-предупреждений нет (инфо; объём не меняется).');
    }
  }

  // Дневник/ACWR/HRV/вне зала.
  if (src.acwr && typeof src.acwr === 'object' && Number.isFinite(Number(src.acwr.ratio))) {
    accounted.push(`ACWR: ${Number(src.acwr.ratio)} (${src.acwr.zone || '—'})`);
  }
  if (Array.isArray(src.hrvHistory) && src.hrvHistory.length >= 7) {
    accounted.push(`HRV-история: ${src.hrvHistory.length} значений`);
  }
  if (Array.isArray(src.diaryTrend) && src.diaryTrend.length > 0) {
    accounted.push(`Дневник e1RM: ${src.diaryTrend.length} лифт(ов)`);
  }
  if (src.outsideLoad && typeof src.outsideLoad === 'object') {
    accounted.push('Вне зала: учтено множителем объёма');
  }

  // TP-B-08: лимит длительности сессии.
  const cap = Number(src.sessionDurationCapMin);
  if (Number.isFinite(cap) && cap > 0) {
    accounted.push(`Лимит сессии: ${Math.round(cap)} мин — сокращает аксессуары/сеты, primary сохраняются`);
  }

  // TP-B-11: сезон/год — только если реально выбран/рассчитан.
  const seasonBlocks = Number(o.seasonBlocks);
  const seasonWeeks = Number(o.seasonWeeks);
  if (Number.isFinite(seasonBlocks) && seasonBlocks > 0) {
    accounted.push(
      `Сезон: ${Math.round(seasonBlocks)} бл.${Number.isFinite(seasonWeeks) && seasonWeeks > 0 ? ` / ${Math.round(seasonWeeks)} нед` : ''}`,
    );
  } else {
    const annualBlocks = Number(o.annualBlocks);
    const annualWeeks = Number(o.annualWeeks);
    if (Number.isFinite(annualBlocks) && annualBlocks > 0) {
      accounted.push(
        `Год: ${Math.round(annualBlocks)} бл.${Number.isFinite(annualWeeks) && annualWeeks > 0 ? ` / ${Math.round(annualWeeks)} нед` : ''}`,
      );
    }
  }

  // TP-B-09: проверка боли/флагов.
  const safety = o.readinessSafety || null;
  if (safety) {
    if (safety.stop || safety.redFlags) {
      warningNotes.push('Красный флаг/стоп: тренировки не продолжать/не повышать — обратиться к врачу.');
    } else if (!safety.checked) {
      missing.push('Проверка боли/флагов не проводилась — это не значит „всё хорошо“ (отметьте на шаге «Качество»).');
    } else if (safety.caution) {
      warningNotes.push('Боль/флаги с осторожностью: повышения ограничены (проверьте шаг «Качество»).');
    } else {
      accounted.push('Проверка боли/флагов: отметка есть, стоп/красных флагов нет');
    }
  }

  // Чек-ин недели (сохранённый → движок включит делод при ≤2).
  if (typeof o.checkinScore === 'number' && Number.isFinite(o.checkinScore) && o.checkinScore > 0) {
    accounted.push(`Чек-ин недели: ${o.checkinScore}/5`);
    if (o.checkinScore <= 2) warningNotes.push('Чек-ин ≤2: движок включит делод.');
  }

  // Журнал сессий (инфо): пусто — подсказок ПМ нет.
  if (o.hasSessionLog === true) {
    accounted.push('Журнал сессий: есть записи');
  } else if (o.hasSessionLog === false) {
    missing.push('Журнал сессий пуст — подсказок ПМ из журнала нет (инфо).');
  }

  // Общая строка про предупреждения плана (совпадает с PlanView: Проверка плана/Предупреждения сборки).
  warningNotes.push('После сборки предупреждения появятся в плане (Проверка плана / Предупреждения сборки).');

  return { accounted, missing, warningNotes };
}

export interface SSPmHintFromJournal {
  planId: string;
  suggestions: CalibrationSuggestionSS[];
  warnings: string[];
  note: string;
}

/**
 * Advisory-подсказка ПМ из журнала сессий (TP-B-05-UI): последний план по planId
 * (max ts; без смешивания журналов разных планов), текущие ПМ — из `workMax` мастера.
 * Возвращает null, если журнал пуст/нет подсказок; ничего не мутирует и не применяет.
 */
export function buildPmHintFromJournal(
  workMax: Readonly<Record<string, number | null | undefined>> | object | null | undefined,
  logs: Array<Partial<SSessionSetLog>>,
): SSPmHintFromJournal | null {
  const list = Array.isArray(logs) ? logs : [];
  if (!list.length) return null;
  let latestPlanId = '';
  let latestTs = -Infinity;
  for (const raw of list as any[]) {
    const pid = typeof raw?.planId === 'string' ? raw.planId : '';
    if (!pid) continue;
    const tsRaw = Number(raw?.ts);
    if (Number.isFinite(tsRaw)) {
      if (tsRaw >= latestTs) {
        latestTs = tsRaw;
        latestPlanId = pid;
      }
    } else if (!latestPlanId) {
      latestPlanId = pid;
    }
  }
  if (!latestPlanId) return null;
  const group = (list as any[]).filter((l) => String(l?.planId ?? '') === latestPlanId);
  if (!group.length) return null;
  const wm: Record<string, number> = {};
  if (workMax && typeof workMax === 'object' && !Array.isArray(workMax)) {
    for (const [k, v] of Object.entries(workMax as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(n)) wm[k] = n;
    }
  }
  // Минимальный план-контейнер для чистого движка (id для фильтра canonicalPlanLogs,
  // workMax/inputSnapshot.workMax для currentMaxFor); план не сохраняется и не мутируется.
  const pseudo = { id: latestPlanId, workMax: { ...wm }, inputSnapshot: { workMax: { ...wm } } } as any;
  let report: CalibrationReportSS;
  try {
    report = workMaxHintFromLogs(pseudo, group as any);
  } catch {
    return null;
  }
  if (!report || !Array.isArray(report.suggestions) || !report.suggestions.length) return null;
  return {
    planId: latestPlanId,
    suggestions: report.suggestions,
    warnings: Array.isArray(report.warnings) ? report.warnings : [],
    note: report.note || '',
  };
}
