/**
 * manual-export-pro.engine.ts — PRO-экспорты для ручного конструктора.
 *
 * Фаза 6: CSV/XLSX-совместимый CSV, JSON тренеру (enriched), HTML print file, QR payload,
 * экспорт одного микроцикла, защита от формул (csvEscape), per-set details (kg/pct/velocity, tempo, superset).
 */

import type { Phase, PLWeek, UserProgram, UserSet, UserWeek } from '../user-program/user-program.types';
import { getReferencedCycle } from '../user-program/program-store';
import { getCycleById } from '../../data/lms-cycles/lms-cycle-index';
import { lmsCycleToSchedule, expandCycleWeeks, lmsDefaultDayOfWeek } from '../lms/lms-to-pl';
import type { SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import { hybridPlDowBySession, hybridPlEmbeddedInBbWeeks } from './hybrid-export.shared';
import { analyzeManualVolume } from './manual-volume.engine';
import { loadManualMevCalibration, manualLandmarksFor, usesManualMevCalibration } from './manual-landmarks';
import { getVolumeLandmarks, MUSCLE_LABEL_RU } from '../volume-landmarks.engine';
import { INTENSITY_TECHNIQUES, type IntensityTechnique } from '../bb/bb-autocoach.engine';
import { SPLIT_PATTERNS } from '../bb/bb-split-patterns';
import { isNativeApp } from '../../core/app-platform';
import { saveBlobApk, saveTextFileApk, type ApkShareOutcome } from '../../core/apk-share';
import * as XLSX from 'xlsx';
// QRCode dynamic import to avoid SSR issues — loaded on demand
let QRCode: any = null;
async function getQRCode() {
  if (QRCode) return QRCode;
  try {
    const mod = await import('qrcode');
    QRCode = mod.default ?? mod;
    return QRCode;
  } catch {
    return null;
  }
}

function escCsv(v: unknown): string {
  const s = String(v ?? '');
  // Защита от формул-инъекций Excel + обратимость: префикс ' для = + - @, а также
  // для значений, уже начинающихся с апострофов перед формульным символом (иначе
  // легитимная заметка «'+2.5…» теряла апостроф при импорте).
  const safe = /^'*[=+\-@]/.test(s) ? `'${s}` : s;
  // Одиночный \r тоже обязан попасть в кавычки: иначе после нормализации
  // CRLF/CR→LF на импорте запись рвётся на две строки.
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

function programWeeks(program: UserProgram): UserWeek[] {
  return (program.bb?.weeks ??
    program.arm?.weeks ??
    program.combat?.weeks ??
    program.hybrid?.bbWeeks ??
    []) as UserWeek[];
}

/** Заметка блока: редактор пишет `b.note`, старые/BB-планы — `b.comment`. */
function blockNote(block: { note?: unknown; comment?: unknown } | null | undefined): string {
  if (typeof block?.note === 'string' && block.note.trim().length > 0) return block.note;
  if (typeof block?.comment === 'string' && block.comment.trim().length > 0) return block.comment;
  return '';
}

/** Комментарий блока для HTML-таблицы: техника (b.technique) + заметка (note || comment). */
function blockPrintComment(
  block: { technique?: unknown; note?: unknown; comment?: unknown } | null | undefined,
): string {
  const parts: string[] = [];
  if (typeof block?.technique === 'string' && block.technique.trim()) parts.push(`Техника: ${block.technique.trim()}`);
  const note = blockNote(block).trim();
  if (note) parts.push(note);
  return parts.join(' · ');
}

const PRINT_FOCUS_LABEL_RU: Record<string, string> = {
  strength: 'Сила',
  hypertrophy: 'Масса',
  endurance: 'Выносливость',
};
const PRINT_LOAD_LABEL_RU: Record<string, string> = {
  double_progression: 'Double progression',
  linear: 'Linear',
  wave: 'Wave',
  rpe_based: 'RPE-based',
};
const PRINT_VOLUME_LABEL_RU: Record<string, string> = { mev: 'MEV', mav: 'MAV', mrv: 'MRV' };

/** ББ-параметры программы для печатной шапки (пустые значения не печатаются). */
function printMetaParams(program: UserProgram): string[] {
  const m = program.meta;
  const parts: string[] = [];
  const split = typeof m.splitPattern === 'string' ? m.splitPattern.trim() : '';
  if (split) parts.push(`сплит ${SPLIT_PATTERNS.find((p) => p.id === split)?.name ?? split}`);
  const focus = typeof m.trainingFocus === 'string' ? m.trainingFocus.trim() : '';
  if (focus) parts.push(`фокус ${PRINT_FOCUS_LABEL_RU[focus] ?? focus}`);
  const load = typeof m.loadStrategy === 'string' ? m.loadStrategy.trim() : '';
  if (load) parts.push(`прогрессия ${PRINT_LOAD_LABEL_RU[load] ?? load}`);
  const vol = typeof m.volumeGoal === 'string' ? m.volumeGoal.trim() : '';
  if (vol) parts.push(`объём ${PRINT_VOLUME_LABEL_RU[vol] ?? vol}`);
  const technique = typeof m.intensityTechnique === 'string' ? m.intensityTechnique.trim() : '';
  if (technique) {
    const label =
      technique in INTENSITY_TECHNIQUES ? INTENSITY_TECHNIQUES[technique as IntensityTechnique].label : technique;
    parts.push(`интенсивность ${label}`);
  }
  const focusGroup = typeof m.focusGroup === 'string' ? m.focusGroup.trim() : '';
  if (focusGroup) parts.push(`специализация ${MUSCLE_LABEL_RU[focusGroup] ?? focusGroup}`);
  if (m.specializationMode === true) parts.push('режим специализации');
  return parts;
}

/** Эффективный список техник сета: `technique` + `techniques[]`, без дублей и 'none'. */
function effectiveSetTechniques(set: { technique?: unknown; techniques?: unknown } | null | undefined): string[] {
  if (!set || typeof set !== 'object') return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed || trimmed === 'none') return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };
  add(set.technique);
  if (Array.isArray(set.techniques)) for (const t of set.techniques) add(t);
  return out;
}

function escHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** %1RM до 2 знаков: 0.725 → 72.5, а не 73 (округление до целого теряло волны 72.5/77.5). */
function pctToPercent(pct: number): number {
  return Math.round(pct * 10000) / 100;
}

/** Фаза недели LMS-цикла по авторской разметке (sourcePhases/phases) или period. */
function lmsWeekPhase(cycle: SRCycleTemplate, weekNumber: number): { phase: Phase; deload: boolean } {
  const blocks = cycle.meta.sourcePhases?.length ? cycle.meta.sourcePhases : cycle.meta.phases;
  const block = blocks?.find((b) => weekNumber >= b.weekStart && weekNumber <= b.weekEnd);
  let phase: Phase = 'accumulation';
  if (block?.phase === 'deload') phase = 'deload';
  else if (block?.phase === 'peak') phase = 'peaking';
  else if (block?.phase === 'build') phase = 'intensification';
  else if (block?.phase === 'base') phase = 'accumulation';
  else if (cycle.meta.deloadWeeks?.includes(weekNumber)) phase = 'deload';
  else if (cycle.meta.period === 'peak') phase = 'peaking';
  const deload = phase === 'deload' || cycle.meta.deloadWeeks?.includes(weekNumber) === true;
  return { phase, deload };
}

/**
 * Развёртывание LMS-цикла в `UserWeek[]`: подходы/веса считает
 * `lmsCycleToSchedule`, фаза/делод — `lmsWeekPhase`. Общий помощник для
 * PL-программы (`pl.sourceCycleId`) и ПЛ-половины hybrid формы (2).
 */
function lmsCycleUserWeeks(
  cycleId: string,
  cycle: SRCycleTemplate | undefined,
  workMax: { squat?: number; bench?: number; dead?: number },
  dowBySession: Record<number, number> | ((weekNumber: number) => Record<number, number>),
  totalWeeks: number,
): UserWeek[] {
  if (!cycle || totalWeeks < 1) return [];
  // Недели сверх длины цикла повторяют цикл по кругу (1..N), а не клонятся
  // в последнюю неделю: lmsCycleToSchedule сам клампит номер недели.
  const cycleWeeks = Math.max(1, expandCycleWeeks(cycle).length || cycle.meta.weeks || 1);
  const weeks: UserWeek[] = [];
  for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
    const cycleWeek = ((weekNumber - 1) % cycleWeeks) + 1;
    const dow = typeof dowBySession === 'function' ? dowBySession(weekNumber) : dowBySession;
    const days = lmsCycleToSchedule(cycleId, workMax, dow, cycleWeek);
    if (days.length === 0) break;
    const { phase, deload } = lmsWeekPhase(cycle, cycleWeek);
    weeks.push({
      week: weekNumber,
      phase,
      deload,
      sessions: days.map((day, di) => {
        const rawDow = dow[di];
        const validDow = Number.isInteger(rawDow) && rawDow >= 0 && rawDow <= 6;
        return {
          id: `lms-w${weekNumber}-d${di}`,
          name: day.dowLabel ? `${day.label} (${day.dowLabel})` : day.label,
          dayOfWeek: validDow ? rawDow : lmsDefaultDayOfWeek(di),
          focus: '',
          blocks: day.exercises.map((e, ei) => ({
            id: `lms-w${weekNumber}-d${di}-b${ei}`,
            type: 'compound' as const,
            exerciseName: e.name,
            muscle: e.muscleGroup,
            role: 'primary' as const,
            sets: e.sets.flatMap((set) =>
              Array.from({ length: Math.max(1, set.sets) }, () => ({
                reps: set.reps,
                rir: set.rir,
                weight: set.weight > 0 ? set.weight : undefined,
                pctOf1RM: set.pct > 0 ? set.pct : undefined,
              })),
            ),
          })),
        };
      }),
    });
  }
  return weeks;
}

/**
 * ПЛ-программа, привязанная к LMS-циклу: недели берём из самого цикла.
 * Без этого CSV/XLSX/HTML содержали только заголовок (пустой оверлей), хотя
 * ICS уже разворачивал цикл — экспорт «молча» терял всю программу.
 */
function lmsWeeksAsUserWeeks(program: UserProgram): UserWeek[] {
  const cycleId = program.pl?.sourceCycleId;
  if (!cycleId) return [];
  const cycle = getReferencedCycle(program);
  if (!cycle) return [];
  const available = expandCycleWeeks(cycle).length;
  const declared = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
  const totalWeeks = Math.max(1, Math.min(52, available > 0 ? Math.min(declared, available) : declared));
  const dowBySession: Record<number, number> = {};
  for (const s of program.pl?.schedule ?? []) dowBySession[s.sessionIdx] = s.dayOfWeek;
  return lmsCycleUserWeeks(cycleId, cycle, program.pl?.workMax ?? {}, dowBySession, totalWeeks);
}

/**
 * Hybrid-программа формы (2): `bbWeeks` несут только ББ-дни, сила живёт в
 * `plRef.sourceCycleId`. Экспорт обязан объединить обе половины по номеру
 * недели: `sessions = [...bb, ...pl]`; `phase/deload` — из цикла (если неделя
 * цикла есть), иначе из bb; `note` — из bb. Для embedded-гибрида (`plInBbWeeks`
 * или старый признак по `focus`) возвращаются только `bbWeeks`, как раньше.
 */
function hybridMergedUserWeeks(program: UserProgram): UserWeek[] {
  const hybrid = program.hybrid;
  if (!hybrid) return [];
  const bbWeeks = Array.isArray(hybrid.bbWeeks) ? hybrid.bbWeeks : [];
  if (hybridPlEmbeddedInBbWeeks(hybrid)) return bbWeeks;
  const cycleId = hybrid.plRef?.sourceCycleId;
  if (!cycleId) return bbWeeks;
  const cycle = getCycleById(cycleId);
  if (!cycle) return bbWeeks;
  // available-канон: meta.weeks доверяем только в пределах раскладки цикла;
  // явный weeksOverride (>0, finite) не клампим к раскладке (round, потолок 1..52),
  // 0/NaN/отрицательный — fallback, как в program-runtime/program-counts.
  const available = expandCycleWeeks(cycle).length;
  const declared = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
  const fallback = available > 0 ? Math.min(declared, available) : declared;
  const override = hybrid.weeksOverride;
  const totalWeeks =
    typeof override === 'number' && Number.isFinite(override) && override > 0
      ? Math.max(1, Math.min(52, Math.round(override)))
      : Math.max(1, Math.min(52, fallback));
  const wm = hybrid.workMax;
  // hybrid.workMax называет становую «deadlift», lmsCycleToSchedule ждёт «dead».
  const plWeeks = lmsCycleUserWeeks(
    cycleId,
    cycle,
    { squat: wm?.squat, bench: wm?.bench, dead: wm?.deadlift },
    (weekNumber) =>
      hybridPlDowBySession(hybrid, cycle.meta.sessionsPerWeek ?? program.meta.daysPerWeek ?? 3, weekNumber),
    totalWeeks,
  );
  if (plWeeks.length === 0) return bbWeeks;

  const bbByWeek = new Map<number, UserWeek>();
  for (const week of bbWeeks) bbByWeek.set(week.week, week);
  const plByWeek = new Map<number, UserWeek>();
  for (const week of plWeeks) plByWeek.set(week.week, week);
  const weekNumbers = [...new Set([...bbByWeek.keys(), ...plByWeek.keys()])].sort((a, b) => a - b);
  return weekNumbers.map((weekNumber) => {
    const bb = bbByWeek.get(weekNumber);
    const pl = plByWeek.get(weekNumber);
    const phaseWeek = pl ?? bb;
    return {
      week: weekNumber,
      phase: phaseWeek?.phase ?? 'accumulation',
      deload: phaseWeek?.deload ?? false,
      ...(bb?.deloadApplied !== undefined ? { deloadApplied: bb.deloadApplied } : {}),
      ...(bb?.taperApplied !== undefined ? { taperApplied: bb.taperApplied } : {}),
      ...(bb?.note !== undefined ? { note: bb.note } : {}),
      sessions: [...(bb?.sessions ?? []), ...(pl?.sessions ?? [])],
    };
  });
}

/** Недели для табличных экспортов: ББ/ARM/COMBAT/EMBEDDED-HYBRID, затем merged-hybrid,
 *  затем custom-PL (только без LMS-ссылки), затем LMS-цикл. У LMS-программы customWeeks —
 *  устаревший скелет/оверлей и не должен подменять недели цикла (та же логика, что в
 *  validateProgram/syncProgramMetaWithBody). */
function tableWeeks(program: UserProgram): UserWeek[] {
  if (program.hybrid && !program.bb && !program.arm && !program.combat) {
    return hybridMergedUserWeeks(program);
  }
  const weeks = programWeeks(program);
  if (weeks.length > 0) return weeks;
  if (program.pl?.sourceCycleId) {
    const lms = lmsWeeksAsUserWeeks(program);
    if (lms.length > 0) return lms;
  }
  return [];
}

/** Custom-ПЛ недели для fallback-веток CSV/XLSX/HTML: когда нет рабочей LMS-ссылки
 *  (sourceCycleId пуст или цикл не найден в каталоге — тогда customWeeks остаются
 *  единственным содержимым программы). */
function customPlWeeks(program: UserProgram): PLWeek[] {
  if (program.pl?.sourceCycleId && getReferencedCycle(program)) return [];
  return program.pl?.customWeeks ?? [];
}

const PL_LIFT_TO_MUSCLE: Record<string, string> = { squat: 'legs', bench: 'chest', dead: 'back' };

/** Custom-ПЛ недели → UserWeek[] для JSON тренеру: дни → сессии, упражнения → блоки,
 *  `PLSet.sets` разворачивается в N UserSet (как в CSV-импорте и неделях LMS-цикла). */
function customPlUserWeeks(weeks: PLWeek[]): UserWeek[] {
  return weeks.map((w) => ({
    week: w.week,
    phase: w.phase,
    deload: w.deload,
    ...(w.deloadApplied !== undefined ? { deloadApplied: w.deloadApplied } : {}),
    sessions: (w.days ?? []).map((d, di) => ({
      id: `pl-w${w.week}-d${di}`,
      name: d.name,
      focus: '',
      ...(typeof d.dayOfWeek === 'number' ? { dayOfWeek: d.dayOfWeek } : {}),
      blocks: (d.exercises ?? []).map((e, ei) => {
        const lift = (e.lift || '').toLowerCase();
        const sets: UserSet[] = (e.sets ?? []).flatMap((st) => {
          const count = Math.max(1, Math.trunc(Number(st?.sets)) || 1);
          return Array.from({ length: count }, () => {
            const set: UserSet = { reps: st.reps };
            if (typeof st.rir === 'number' && Number.isFinite(st.rir)) set.rir = st.rir;
            if (typeof st.pct === 'number' && Number.isFinite(st.pct) && st.pct > 0) set.pctOf1RM = st.pct;
            return set;
          });
        });
        return {
          id: `pl-w${w.week}-d${di}-b${ei}`,
          type: 'compound' as const,
          role: 'primary' as const,
          exerciseName: e.name || e.lift,
          muscle: e.muscle || PL_LIFT_TO_MUSCLE[lift] || e.lift || 'other',
          sets,
          ...(typeof e.note === 'string' && e.note.trim() ? { note: e.note, comment: e.note } : {}),
        };
      }),
    })),
  }));
}

/**
 * Недели для CSV/XLSX/HTML с опциональным фильтром `opts.week`.
 * Одиночная неделя перенумеровывается в 1: импорт требует недели 1..N подряд,
 * иначе файл с одной неделей 2 отвергается («недели должны идти подряд»).
 */
function exportTableWeeks(program: UserProgram, week?: number): UserWeek[] {
  const weeks = tableWeeks(program);
  if (!week) return weeks;
  return weeks.filter((w) => w.week === week).map((w) => ({ ...w, week: 1 }));
}

function ensureExt(filename: string, ext: string): string {
  return filename.toLowerCase().endsWith(ext) ? filename : filename + ext;
}

/**
 * Web-скачивание: Blob + <a download>, revoke отложен. Синхронный revoke
 * обрывал скачивание в части WebView до того, как файл успевал сохраниться.
 */
function saveBlobWeb(filename: string, blob: Blob): ApkShareOutcome {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }, 1000);
    return 'saved';
  } catch {
    return 'failed';
  }
}

function saveTextWeb(filename: string, text: string, mime: string, bom = false): ApkShareOutcome {
  const payload = bom ? '\uFEFF' + text.replace(/^\uFEFF/, '') : text.replace(/^\uFEFF/, '');
  return saveBlobWeb(filename, new Blob([payload], { type: mime }));
}

/**
 * Колонки табличного экспорта. Первые 18 — исторический контракт CSV/XLSX
 * (порядок и названия не меняются). Дополнительные колонки добавляются в конец
 * и только когда в выгружаемых данных есть соответствующее поле: старые
 * 18-колоночные файлы и тесты остаются совместимыми, а импорт читает новые
 * колонки опционально (по заголовку).
 */
interface ExportColumn {
  key: string;
  header: string;
  /** Заголовок для XLSX, если отличается от CSV («Скорость м/с» ↔ «м/с»). */
  xlsxHeader?: string;
  width: number;
}

const BASE_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'week', header: 'Неделя', width: 7 },
  { key: 'phase', header: 'Фаза', width: 14 },
  { key: 'day', header: 'День', width: 14 },
  { key: 'exercise', header: 'Упражнение', width: 24 },
  { key: 'muscle', header: 'Группа', width: 12 },
  { key: 'sets', header: 'Сеты', width: 5 },
  { key: 'reps', header: 'Повт', width: 6 },
  { key: 'rir', header: 'RIR', width: 5 },
  { key: 'weight', header: 'кг', width: 6 },
  { key: 'pct', header: '%1RM', width: 6 },
  { key: 'velocity', header: 'Скорость м/с', xlsxHeader: 'м/с', width: 6 },
  { key: 'tempo', header: 'Темп', width: 8 },
  { key: 'rest', header: 'Отдых с', width: 7 },
  { key: 'superset', header: 'Суперсет', width: 8 },
  { key: 'technique', header: 'Техника', width: 10 },
  { key: 'comment', header: 'Комментарий', width: 24 },
  { key: 'session', header: 'Сессия', width: 7 },
  { key: 'block', header: 'Блок', width: 6 },
];

const OPTIONAL_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'dayOfWeek', header: 'День недели', width: 10 },
  { key: 'weekNote', header: 'Заметка недели', width: 24 },
  { key: 'sessionNote', header: 'Заметка сессии', width: 24 },
  { key: 'sessionWarmup', header: 'Разминка сессии', width: 24 },
  { key: 'sessionCooldown', header: 'Заминка сессии', width: 24 },
  { key: 'sessionMin', header: 'Длительность мин', width: 10 },
  { key: 'holdSeconds', header: 'Холд с', width: 7 },
  { key: 'setKind', header: 'Тип сета', width: 10 },
  { key: 'weightMode', header: 'Режим веса', width: 10 },
  { key: 'deloadApplied', header: 'Делод применён', width: 10 },
  { key: 'isBodyweight', header: 'Свой вес', width: 8 },
  { key: 'warmupActivator', header: 'Разминочный активатор', width: 10 },
  { key: 'sessionFocus', header: 'Фокус дня', width: 14 },
  { key: 'blockTechnique', header: 'Техника блока', width: 14 },
  { key: 'taperApplied', header: 'Тапер применён', width: 10 },
  { key: 'sessionPhase', header: 'Фаза сессии', width: 14 },
  { key: 'sessionCharacter', header: 'Характер сессии', width: 10 },
];

type TableRow = Record<string, string | number>;

/** Строка таблицы в форме, независимой от финального набора колонок. */
function bbTableRows(weeks: UserWeek[]): TableRow[] {
  const rows: TableRow[] = [];
  for (const w of weeks) {
    for (const [sessionIndex, s] of w.sessions.entries()) {
      for (const b of s.blocks) {
        if (!b.exerciseName) continue;
        for (const st of b.sets) {
          // 0/нечисло = «не задано»: пустая ячейка, иначе импорт отвергал экспорт (0 вне 1–150 / > 0).
          const rawPct = (st as any).pctOf1RM;
          const pct = typeof rawPct === 'number' && Number.isFinite(rawPct) && rawPct > 0 ? pctToPercent(rawPct) : '';
          const rawVel = (st as any).velocityMs;
          const vel = typeof rawVel === 'number' && Number.isFinite(rawVel) && rawVel > 0 ? rawVel : '';
          const hold =
            typeof st.holdSeconds === 'number' && Number.isFinite(st.holdSeconds) && st.holdSeconds > 0
              ? st.holdSeconds
              : '';
          rows.push({
            week: w.week,
            phase: w.phase + (w.deload ? ' (deload)' : ''),
            day: s.name,
            exercise: b.exerciseName,
            muscle: b.muscle,
            sets: b.sets.length,
            reps: st.reps,
            rir: typeof st.rir === 'number' ? st.rir : '',
            weight: typeof st.weight === 'number' ? st.weight : '',
            pct,
            velocity: vel,
            tempo: st.tempo || b.tempoSpec || '',
            rest: st.restSec ?? '',
            superset: b.supersetWith ? 'да' : '',
            technique: effectiveSetTechniques(st).join('/'),
            comment: blockNote(b),
            session: sessionIndex + 1,
            block: '',
            dayOfWeek: typeof s.dayOfWeek === 'number' ? s.dayOfWeek : '',
            weekNote: typeof w.note === 'string' ? w.note : '',
            sessionNote: typeof s.note === 'string' ? s.note : '',
            sessionWarmup: typeof s.warmup === 'string' ? s.warmup : '',
            sessionCooldown: typeof s.cooldown === 'string' ? s.cooldown : '',
            sessionMin: typeof s.estimatedMin === 'number' && Number.isFinite(s.estimatedMin) ? s.estimatedMin : '',
            holdSeconds: hold,
            setKind: typeof st.setKind === 'string' && st.setKind ? st.setKind : '',
            weightMode: typeof st.weightMode === 'string' && st.weightMode ? st.weightMode : '',
            deloadApplied: w.deloadApplied === true ? 'да' : w.deloadApplied === false ? 'нет' : '',
            taperApplied: w.taperApplied === true ? 'да' : w.taperApplied === false ? 'нет' : '',
            isBodyweight: b.isBodyweight === true ? 'да' : b.isBodyweight === false ? 'нет' : '',
            warmupActivator: b.warmupActivator === true ? 'да' : '',
            sessionFocus: typeof s.focus === 'string' && s.focus.trim() ? s.focus.trim() : '',
            blockTechnique: typeof b.technique === 'string' && b.technique.trim() ? b.technique.trim() : '',
            sessionPhase: typeof s.phaseOverride === 'string' ? s.phaseOverride : '',
            sessionCharacter: typeof s.character === 'string' ? s.character : '',
          });
        }
      }
    }
  }
  return rows;
}

/** Строки fallback-ПЛ (customWeeks): одна строка = `sets` подходов упражнения. */
function plTableRows(weeks: PLWeek[], opts?: { week?: number }): TableRow[] {
  const rows: TableRow[] = [];
  for (const w of weeks) {
    if (opts?.week && w.week !== opts.week) continue;
    const exportWeek = opts?.week ? 1 : w.week;
    for (const [dayIndex, d] of w.days.entries()) {
      for (const [exerciseIndex, ex] of d.exercises.entries()) {
        for (const st of ex.sets) {
          rows.push({
            week: exportWeek,
            phase: w.phase + (w.deload ? ' (deload)' : ''),
            day: d.name,
            exercise: ex.name,
            muscle: ex.muscle || ex.lift,
            sets: st.sets,
            reps: st.reps,
            rir: st.rir ?? '',
            weight: '',
            pct: typeof st.pct === 'number' && Number.isFinite(st.pct) && st.pct > 0 ? pctToPercent(st.pct) : '',
            velocity: '',
            tempo: '',
            rest: '',
            superset: '',
            technique: '',
            comment: ex.note ?? '',
            session: dayIndex + 1,
            block: exerciseIndex + 1,
            dayOfWeek: typeof d.dayOfWeek === 'number' ? d.dayOfWeek : '',
            weekNote: '',
            sessionNote: '',
            sessionWarmup: '',
            sessionCooldown: '',
            sessionMin: '',
            holdSeconds: '',
            setKind: '',
            weightMode: '',
            deloadApplied: w.deloadApplied === true ? 'да' : w.deloadApplied === false ? 'нет' : '',
            taperApplied: '',
            isBodyweight: '',
            sessionFocus: '',
            blockTechnique: '',
            sessionPhase: '',
            sessionCharacter: '',
          });
        }
      }
    }
  }
  return rows;
}

/**
 * Общая таблица для CSV/XLSX: базовые 18 колонок + опциональные (только если
 * в строках есть значение). Опциональная колонка пишется в конец, поэтому
 * позиции базовых колонок неизменны.
 */
function buildProgramTable(
  program: UserProgram,
  opts?: { week?: number },
): { columns: ExportColumn[]; rows: TableRow[] } {
  const weeks = exportTableWeeks(program, opts?.week);
  const fallbackPlWeeks = customPlWeeks(program);
  const rows = weeks.length === 0 && fallbackPlWeeks.length ? plTableRows(fallbackPlWeeks, opts) : bbTableRows(weeks);
  const activeOptional = OPTIONAL_EXPORT_COLUMNS.filter((col) =>
    rows.some((row) => {
      const value = row[col.key];
      return value !== undefined && value !== null && value !== '';
    }),
  );
  return { columns: [...BASE_EXPORT_COLUMNS, ...activeOptional], rows };
}

/**
 * CSV строки программы: Неделя, Фаза, День, Упражнение, Группа, Сеты, Повт, RIR, кг, %1RM,
 * Скорость м/с, Темп, Отдых с, Суперсет, Техника, Комментарий, Сессия, Блок (+ опциональные
 * колонки холда/setKind/режима веса/дня недели/заметок/делода/тапера/собственного веса в конце).
 *
 * «Сессия» — 1-based индекс сессии внутри недели (для ПЛ — индекс дня).
 * «Блок» — только для компактных ПЛ-строк: 1-based индекс упражнения внутри дня.
 * ББ-строки (одна строка = подход) оставляют «Блок» пустым.
 */
export function buildProgramCsv(program: UserProgram, opts?: { week?: number }): string {
  const { columns, rows } = buildProgramTable(program, opts);
  const lines: string[] = [columns.map((col) => escCsv(col.header)).join(',')];
  for (const row of rows) {
    lines.push(columns.map((col) => escCsv(row[col.key] ?? '')).join(','));
  }
  return lines.join('\n');
}

export function buildProgramCsvForWeek(program: UserProgram, weekNumber: number): string {
  return buildProgramCsv(program, { week: weekNumber });
}

export async function downloadCsv(filename: string, csv: string): Promise<ApkShareOutcome> {
  const name = ensureExt(filename, '.csv');
  if (isNativeApp()) return saveTextFileApk(name, csv, 'text/csv;charset=utf-8;');
  // BOM — для Excel с кириллицей; импорт приложения BOM снимает.
  return saveTextWeb(name, csv, 'text/csv;charset=utf-8;', true);
}

/** XLSX (настоящий бинарник через xlsx lib). Лист "Программа" + лист "Сводка объёма". */
export function buildProgramXlsx(program: UserProgram, level?: string, opts?: { week?: number }): Uint8Array {
  const { columns, rows: tableRows } = buildProgramTable(program, opts);
  const rows: (string | number)[][] = [
    columns.map((col) => col.xlsxHeader ?? col.header),
    ...tableRows.map((row) => columns.map((col) => row[col.key] ?? '')),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  // Ширины колонок (в порядке columns; опциональные — в конце)
  ws['!cols'] = columns.map((col) => ({ wch: col.width }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Программа');
  // Лист сводки объёма
  try {
    const lvl = level || program.meta.level || 'intermediate';
    const ana = analyzeManualVolume(program, lvl);
    const useCalibration = usesManualMevCalibration(program);
    const cal = useCalibration ? loadManualMevCalibration() : null;
    const volHeaders = ['Мышца', 'Пик effective', 'MEV', 'MAV', 'MRV', 'Статус'];
    const volRows: (string | number)[][] = [volHeaders];
    for (const m of Object.keys(ana.peakEffective).sort()) {
      const lm = useCalibration ? manualLandmarksFor(lvl, m, cal) : getVolumeLandmarks(lvl, m);
      const peak = Math.round(ana.peakEffective[m] || 0);
      const status = lm ? (peak > lm.mrv ? 'over' : peak >= lm.mav ? 'high' : peak >= lm.mev ? 'ok' : 'low') : '';
      volRows.push([m, peak, lm?.mev ?? '', lm?.mav ?? '', lm?.mrv ?? '', status]);
    }
    const ws2 = XLSX.utils.aoa_to_sheet(volRows);
    ws2['!cols'] = [{ wch: 14 }, { wch: 10 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 8 }];
    XLSX.utils.book_append_sheet(wb, ws2, 'Сводка');
  } catch {}
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return out as Uint8Array;
}

export async function downloadXlsx(filename: string, xlsxData: Uint8Array): Promise<ApkShareOutcome> {
  const name = ensureExt(filename, '.xlsx');
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  // XLSX — бинарник: текстовый saveTextFileApk пишет UTF-8 и портит байты,
  // поэтому native идёт через base64 saveBlobApk (Documents+Share).
  if (isNativeApp()) return saveBlobApk(name, new Blob([xlsxData as any], { type: mime }));
  return saveBlobWeb(name, new Blob([xlsxData as any], { type: mime }));
}

/** QR: data URL (png) для payload. Возвращает Promise<string>. */
export async function buildProgramQrDataUrl(program: UserProgram): Promise<string> {
  const payload = buildProgramQrPayload(program);
  const qr = await getQRCode();
  if (qr && qr.toDataURL) {
    try {
      return await qr.toDataURL(payload, { width: 320, margin: 1, errorCorrectionLevel: 'M' });
    } catch {}
  }
  // Внешний api.qrserver.com удалён (privacy): без локальной библиотеки
  // возвращаем пустую строку, UI показывает только текстовый payload.
  return '';
}

/** @deprecated Внешний QR-API удалён (privacy). Оставлено для совместимости реэкспорта. */
export function buildQrImageUrlForPayload(_payload: string): string {
  return '';
}

/** JSON для тренера: enriched (meta + volume analysis + week dump + export date). */
export function buildProgramJsonForCoach(program: UserProgram, level?: string): string {
  const lvl = level || program.meta.level || 'intermediate';
  let volume: any = null;
  try {
    volume = analyzeManualVolume(program, lvl);
  } catch {
    /* ignore */
  }
  const tableWeeksForJson = exportTableWeeks(program);
  const payload = {
    meta: program.meta,
    /** Развёрнутые недели любого направления (bb/arm/combat/PL LMS/hybrid merged)
     *  + fallback custom-PL (CSV/XLSX/HTML печатают его через plTableRows). */
    weeks: tableWeeksForJson.length > 0 ? tableWeeksForJson : customPlUserWeeks(customPlWeeks(program)),
    bb: program.bb
      ? { weeks: program.bb.weeks, progression: program.bb.progression, constraints: program.bb.constraints }
      : undefined,
    arm: program.arm
      ? { weeks: program.arm.weeks, progression: program.arm.progression, constraints: program.arm.constraints }
      : undefined,
    combat: program.combat,
    pl: program.pl,
    hybrid: program.hybrid,
    analysis: volume
      ? {
          peakEffective: volume.peakEffective,
          avgEffective: volume.avgEffective,
          weeklyBudget: volume.weeklyBudget,
          sessionLimits: volume.sessionLimits,
          issues: volume.issues,
        }
      : undefined,
    exportedAt: new Date().toISOString(),
    version: 'manual-pro-6',
  };
  return JSON.stringify(payload, null, 2);
}

export async function downloadJson(filename: string, json: string): Promise<ApkShareOutcome> {
  const name = ensureExt(filename, '.json');
  if (isNativeApp()) return saveTextFileApk(name, json, 'application/json;charset=utf-8');
  // RFC 8259: BOM в JSON запрещён и ломает JSON.parse у сторонних парсеров.
  return saveTextWeb(name, json, 'application/json;charset=utf-8');
}

/** HTML для печати/сохранения как файл (не window.open). Включает volume сводку, RIR wave hints, фазовые цвета. */
export function buildProgramPrintHtmlFile(program: UserProgram, level?: string, opts?: { week?: number }): string {
  const title = escHtml(program.meta.title || 'Программа');
  const lvl = level || program.meta.level || 'intermediate';
  // specialization в meta бывает boolean-флагом (новая специализация) или
  // legacy-списком целевых мышц — печатаем список только если он реально массив.
  const rawSpecialization = (program.meta as unknown as { specialization?: unknown }).specialization;
  const specializationList = Array.isArray(rawSpecialization) ? rawSpecialization.map(String) : [];
  let volRows = '';
  try {
    const ana = analyzeManualVolume(program, lvl);
    const useCalibration = usesManualMevCalibration(program);
    const cal = useCalibration ? loadManualMevCalibration() : null;
    const muscles = Object.keys(ana.peakEffective).sort();
    volRows = muscles
      .map((m) => {
        const lm = useCalibration ? manualLandmarksFor(lvl, m, cal) : getVolumeLandmarks(lvl, m);
        const peak = Math.round(ana.peakEffective[m] || 0);
        const status = lm ? (peak > lm.mrv ? '🔴' : peak >= lm.mav ? '🟡' : peak >= lm.mev ? '🟢' : '🔵') : '';
        return `<tr><td>${escHtml(MUSCLE_LABEL_RU[m] ?? m)}</td><td>${escHtml(String(peak))}</td><td>${escHtml(lm ? `${lm.mev}/${lm.mav}/${lm.mrv}` : '-')}</td><td>${escHtml(status)}</td></tr>`;
      })
      .join('');
  } catch {
    /* ignore */
  }

  const weeks = exportTableWeeks(program, opts?.week);
  const weeksHtml = weeks
    .map((w) => {
      const phaseColor: Record<string, string> = {
        accumulation: '#3b82f6',
        intensification: '#f59e0b',
        deload: '#10b981',
        peaking: '#ef4444',
      };
      const bg = phaseColor[w.phase] || '#6b7280';
      const deloadBadge = w.deload
        ? ' <span style="background:#10b981;color:#fff;padding:2px 6px;border-radius:4px;font-size:11px">deload</span>'
        : '';
      const sessHtml = w.sessions
        .map((s) => {
          const blocksHtml = s.blocks
            .map((b) => {
              const setsStr = b.sets
                .map((st) => {
                  const wStr = typeof st.weight === 'number' ? `${st.weight}кг` : '';
                  const rawPct = (st as any).pctOf1RM;
                  const pctStr =
                    typeof rawPct === 'number' && Number.isFinite(rawPct) && rawPct > 0
                      ? ` ${pctToPercent(rawPct)}%`
                      : '';
                  const rawVel = (st as any).velocityMs;
                  const velStr =
                    typeof rawVel === 'number' && Number.isFinite(rawVel) && rawVel > 0 ? ` ${rawVel}м/с` : '';
                  const tech = effectiveSetTechniques(st as any);
                  const techStr = tech.length ? ` [${tech.join(', ')}]` : '';
                  const holdSec = Number((st as any).holdSeconds);
                  const holdStr = Number.isFinite(holdSec) && holdSec > 0 ? ` [холд ${holdSec}с]` : '';
                  const setKind =
                    typeof (st as any).setKind === 'string' && (st as any).setKind !== 'normal'
                      ? ` [${(st as any).setKind}]`
                      : '';
                  const rirStr = typeof st.rir === 'number' && Number.isFinite(st.rir) ? ` RIR${st.rir}` : '';
                  return `${st.reps}×${wStr}${pctStr}${velStr}${rirStr}${st.tempo ? ` ${st.tempo}` : ''}${techStr}${holdStr}${setKind}`;
                })
                .join(' | ');
              const sup = b.supersetWith ? ' ⊕' : '';
              return `<tr><td>${escHtml(b.exerciseName)}${sup}</td><td>${escHtml(b.muscle)}</td><td>${b.sets.length}</td><td>${escHtml(setsStr)}</td><td>${escHtml(blockPrintComment(b))}</td></tr>`;
            })
            .join('');
          const phaseBadge = (s as any).phaseOverride
            ? ` <span style="font-size:11px;background:#eef2ff;padding:2px 6px;border-radius:4px">фаза: ${escHtml(String((s as any).phaseOverride))}</span>`
            : '';
          return `<h4>${escHtml(s.name)} ${s.focus ? `<span style="color:#6b7280">(${escHtml(s.focus)})</span>` : ''} ${(s as any).character ? `<span style="font-size:11px;background:#f3f4f6;padding:2px 6px;border-radius:4px">${escHtml(String((s as any).character))}</span>` : ''}${phaseBadge}</h4>
      <table border="1" cellpadding="4" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f9fafb"><th>Упражнение</th><th>Группа</th><th>Сеты</th><th>Схема</th><th>Комментарий</th></tr></thead><tbody>${blocksHtml || '<tr><td colspan="5">—</td></tr>'}</tbody></table>`;
        })
        .join('');
      return `<section style="margin-bottom:18px;border:1px solid #e5e7eb;border-radius:8px;padding:12px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="background:${bg};color:#fff;padding:4px 8px;border-radius:6px;font-size:12px">${escHtml(w.phase)}</span><strong>Неделя ${escHtml(String(w.week))}</strong>${deloadBadge} ${w.note ? `<span style="color:#6b7280;font-size:12px">${escHtml(w.note)}</span>` : ''}</div>
      ${sessHtml}
    </section>`;
    })
    .join('');

  const fallbackPlWeeks = customPlWeeks(program).filter((w) => !opts?.week || w.week === opts.week);
  const fallbackPl =
    !weeks.length && fallbackPlWeeks.length
      ? fallbackPlWeeks
          .map((w) => {
            const exportWeek = opts?.week ? 1 : w.week;
            const daysHtml = w.days
              .map((d) => {
                const exHtml = d.exercises
                  .map((e) => {
                    const setsHtml = e.sets
                      .map((s) => {
                        const pctStr =
                          typeof s.pct === 'number' && Number.isFinite(s.pct) && s.pct > 0
                            ? ` @${pctToPercent(s.pct)}%`
                            : '';
                        return `${s.sets}×${s.reps}${pctStr} RIR${s.rir ?? ''}`;
                      })
                      .join(' | ');
                    return `<tr><td>${escHtml(e.name)}</td><td>${escHtml(e.lift)}</td><td>${escHtml(setsHtml)}</td></tr>`;
                  })
                  .join('');
                return `<h4>${escHtml(d.name)}</h4><table border="1" cellpadding="4" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f9fafb"><th>Упражнение</th><th>Тип</th><th>Схема</th></tr></thead><tbody>${exHtml}</tbody></table>`;
              })
              .join('');
            return `<section style="margin-bottom:18px;border:1px solid #e5e7eb;border-radius:8px;padding:12px"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><strong>Неделя ${escHtml(String(exportWeek))}</strong> <span style="background:#6b7280;color:#fff;padding:4px 8px;border-radius:6px;font-size:12px">${escHtml(w.phase)}</span></div>${daysHtml}</section>`;
          })
          .join('')
      : '';

  const metaNotes =
    typeof program.meta.notes === 'string' && program.meta.notes.trim()
      ? `<div class="meta" style="white-space:pre-wrap"><strong>Заметки:</strong> ${escHtml(program.meta.notes)}</div>`
      : '';
  const metaParams = printMetaParams(program);

  return `<!doctype html><html><head><meta charset="utf-8"><title>${title} — печать</title><style>
    body{font-family:Inter,system-ui,Arial,sans-serif;max-width:900px;margin:0 auto;padding:16px;color:#111}
    h1{font-size:20px;margin:0 0 8px}
    .meta{color:#6b7280;font-size:12px;margin-bottom:12px}
    table th{font-weight:600}
    @media print{body{padding:0} section{break-inside:avoid}}
    </style></head><body>
    <h1>${title}</h1>
    <div class="meta">${escHtml(program.meta.goal)} · ${escHtml(program.meta.level)} · ${escHtml(String(program.meta.daysPerWeek))}д/нед · ${escHtml(String(program.meta.weeks))}нед · ${escHtml(program.meta.direction)} ${program.meta.cycleLength ? `· cycle ${escHtml(String(program.meta.cycleLength))}д` : ''} ${specializationList.length ? `· спец ${escHtml(specializationList.join(','))}` : ''}</div>
    ${metaParams.length ? `<div class="meta">${escHtml(metaParams.join(' · '))}</div>` : ''}
    ${metaNotes}
    ${volRows ? `<h3>Сводка объёма (effective, пик/нед)</h3><table border="1" cellpadding="4" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f9fafb"><th>Мышца</th><th>Пик</th><th>MEV/MAV/MRV</th><th></th></tr></thead><tbody>${volRows}</tbody></table>` : ''}
    ${weeksHtml || fallbackPl || '<p>Нет недель</p>'}
    <footer style="margin-top:18px;font-size:11px;color:#9ca3af">Сгенерировано BodyBuildHealth · ${new Date().toLocaleString('ru-RU')}</footer>
    </body></html>`;
}

export async function downloadHtml(filename: string, html: string): Promise<ApkShareOutcome> {
  const name = ensureExt(filename, '.html');
  if (isNativeApp()) return saveTextFileApk(name, html, 'text/html;charset=utf-8');
  return saveTextWeb(name, html, 'text/html;charset=utf-8', true);
}

/** Детерминированный FNV-1a 32-bit hex (проверка целостности payload QR). */
function fnv1aHex(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** QR payload: минимальный JSON для импорта (id + title + weeks + hash). Для реального QR — передать в qrcode lib. */
export function buildProgramQrPayload(program: UserProgram): string {
  const serialized = JSON.stringify(program);
  const tableWeekCount = tableWeeks(program).length;
  const payload = {
    v: 1,
    id: program.meta.id,
    title: program.meta.title,
    // Для custom-PL UserWeek нет — оставляем счётчик его customWeeks.
    weeks: tableWeekCount > 0 ? tableWeekCount : (program.pl?.customWeeks?.length ?? 0),
    direction: program.meta.direction,
    hash: fnv1aHex(serialized),
  };
  return JSON.stringify(payload);
}
