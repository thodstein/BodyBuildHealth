/**
 * arm-xlsx-export.ts — бинарный XLSX экспорт ARM-плана (паритет с BB / Стронг+ТА).
 *
 * Листы:
 *  - «План» — неделя/фаза/день-сессия/упражнение/мышца/сеты/повторы/RIR/вес/темп/hold/комментарий;
 *  - «Упражнения» — уникальные упражнения плана с «что / зачем / ошибка / источник»
 *    из arm-exercise-why (fallback «нет данных», если id неизвестен);
 *  - «Методика» — принципы из arm-methodology.
 *
 * Строковые ячейки проходят защиту от формульных инъекций Excel/Sheets (`= + - @` и TAB/CR/LF → ведущий `'`);
 * числа остаются числами. SheetJS (`xlsx`) грузится лениво (`await import('xlsx')`) только при
 * первом бинарном экспорте — HTML-XLS фолбэк и остальной бандл ARM его не тянут.
 * `downloadArmXlsx` пишет бинарный .xlsx через общий слой выдачи
 * `core/apk-share` (на APK — Documents+Share, на web — <a download>), при сбое — HTML-XLS (.xls),
 * при недоступности хранилища/Blob-URL честно возвращает `false`. Гейт экспорта — тот же
 * `assertArmPlanExportable`, что у print/ICS/CSV (safety-`blocked[]` и `errors[]`).
 */
import { ARM_MUSCLE_RU, type ArmExercise, type ArmPlan, type ArmSession, type ArmWeek } from './arm-types';
import { armExerciseWhy } from './arm-exercise-why';
import { ARM_EVIDENCE_LEVEL_RU, ARM_METHODOLOGY_PRINCIPLES } from './arm-methodology';
import { ARM_SESSION_TAG_LABEL } from './arm-day-types';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { assertArmPlanExportable } from './arm-export.engine';
import { saveBlobApk, saveTextFileApk } from '../../core/apk-share';

const NO_DATA = 'нет данных';
/** Формульный префикс Excel/Sheets (OWASP: = + - @, а также TAB/CR/LF). */
const FORMULA_PREFIX = /^[=+\-@\t\r\n]/;

const XLSX_PHASE_RU: Record<string, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  deload: 'делод',
  peaking: 'пик',
};
function xlsxLabel(map: Record<string, string>, value: unknown): string {
  const raw = String(value ?? '');
  if (!raw) return '';
  return Object.prototype.hasOwnProperty.call(map, raw) ? map[raw] : raw;
}
function xlsxSessionTag(tag: unknown): string {
  const raw = String(tag ?? '').trim();
  if (!raw) return '';
  if (Object.prototype.hasOwnProperty.call(ARM_SESSION_TAG_LABEL, raw)) return ARM_SESSION_TAG_LABEL[raw];
  if (raw.toLowerCase() === 'test') return 'Тест';
  return raw;
}

/** Безопасная часть имени файла: [A-Za-z0-9_.-], остальное → '-', пустое → 'plan'. */
function safeFilePart(v: unknown, maxLen = 64): string {
  const cleaned = String(v ?? '')
    .replace(/[^A-Za-z0-9_.-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return cleaned.slice(0, maxLen).replace(/[-.]+$/g, '') || 'plan';
}

/** Строковая ячейка XLSX: формульный префикс гасится апострофом, числа не трогаем. */
function safeXlsxCell(v: unknown): string | number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : '';
  if (v === null || v === undefined) return '';
  const s = String(v);
  return FORMULA_PREFIX.test(s) ? `'${s}` : s;
}

const PLAN_HEADER = [
  'Неделя',
  'Фаза',
  'День/сессия',
  'Упражнение',
  'Мышца',
  'Сеты',
  'Повторы',
  'RIR',
  'Вес кг',
  'Темп',
  'Холд с',
  'Комментарий',
] as const;

const EXERCISE_HEADER = [
  'Упражнение',
  'ID',
  'Мышца',
  'Что развивает',
  'Зачем в плане',
  'Ошибка',
  'Источник',
  'Техника (cues)',
  'Темп/пауза',
] as const;

const METHODOLOGY_HEADER = ['Тема', 'Что и почему', 'Источник', 'Уровень'] as const;

function repsOf(ex: ArmExercise): string | number {
  const rr = ex.repsRange;
  if (Array.isArray(rr) && rr.length >= 2 && Number.isFinite(Number(rr[0])) && Number.isFinite(Number(rr[1]))) {
    return `${rr[0]}-${rr[1]}`;
  }
  const ws0 = Array.isArray(ex.workSets) ? ex.workSets[0] : undefined;
  return ws0 && ws0.reps !== undefined && ws0.reps !== null ? ws0.reps : '';
}

function sessionLabel(sess: ArmSession): string {
  const day = sess?.day !== undefined && sess?.day !== null ? `День ${sess.day}` : '';
  const tag = xlsxSessionTag(sess?.sessionTag);
  if (day && tag) return `${day} · ${tag}`;
  return day || tag;
}

/** Строки листа «План» (заголовок + по строке на упражнение в сессии в неделе). */
function buildPlanRows(plan: ArmPlan): (string | number)[][] {
  const rows: (string | number)[][] = [PLAN_HEADER.map(safeXlsxCell)];
  const weeks: ArmWeek[] = Array.isArray(plan?.weeks) ? plan.weeks : [];
  for (const wk of weeks) {
    const sessions: ArmSession[] = Array.isArray(wk?.sessions) ? wk.sessions : [];
    for (const sess of sessions) {
      const exercises: ArmExercise[] = Array.isArray(sess?.exercises) ? sess.exercises : [];
      for (const ex of exercises) {
        const ws0 = Array.isArray(ex?.workSets) ? ex.workSets[0] : undefined;
        const tempo = ws0?.tempo || ex?.tempoSpec || '';
        const hold =
          ws0?.holdSeconds !== undefined && ws0?.holdSeconds !== null
            ? ws0.holdSeconds
            : ex?.holdSeconds !== undefined && ex?.holdSeconds !== null
              ? ex.holdSeconds
              : '';
        rows.push(
          [
            wk.week,
            xlsxLabel(XLSX_PHASE_RU, wk.phase),
            sessionLabel(sess),
            ex?.name || '',
            xlsxLabel(ARM_MUSCLE_RU, ex?.muscle),
            ex?.sets ?? '',
            repsOf(ex),
            ex?.rir ?? '',
            ws0?.weight ?? '',
            tempo,
            hold,
            ex?.comment || '',
          ].map(safeXlsxCell),
        );
      }
    }
  }
  return rows;
}

/** Строки листа «Упражнения»: дедуп по exerciseId (или имени), порядок первого появления. */
function buildExerciseRows(plan: ArmPlan): (string | number)[][] {
  const rows: (string | number)[][] = [EXERCISE_HEADER.map(safeXlsxCell)];
  const seen = new Set<string>();
  const weeks: ArmWeek[] = Array.isArray(plan?.weeks) ? plan.weeks : [];
  for (const wk of weeks) {
    const sessions: ArmSession[] = Array.isArray(wk?.sessions) ? wk.sessions : [];
    for (const sess of sessions) {
      const exercises: ArmExercise[] = Array.isArray(sess?.exercises) ? sess.exercises : [];
      for (const ex of exercises) {
        const id = String((ex as any)?.exerciseId ?? (ex as any)?.id ?? '').trim();
        const name = String(ex?.name ?? '').trim();
        const key = id ? `id:${id}` : `name:${name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        // exerciseId — основной ключ; если его нет или он устарел/неизвестен, ищем id
        // каталога по имени (как в UI/print).
        let why = id ? armExerciseWhy(id) : null;
        if (!why && name) {
          const catId = (ARM_EXERCISES as any[]).find((e) => e?.name === name)?.id;
          if (catId) why = armExerciseWhy(String(catId));
        }
        rows.push(
          [
            name || id || NO_DATA,
            id,
            xlsxLabel(ARM_MUSCLE_RU, ex?.muscle),
            why?.what || NO_DATA,
            why?.why || NO_DATA,
            why?.mistakes || NO_DATA,
            why?.source || NO_DATA,
            why?.cues?.length ? why.cues.join('; ') : NO_DATA,
            why?.tempo || NO_DATA,
          ].map(safeXlsxCell),
        );
      }
    }
  }
  return rows;
}

/** Строки листа «Методика» из ARM_METHODOLOGY_PRINCIPLES. */
function buildMethodologyRows(): (string | number)[][] {
  const rows: (string | number)[][] = [METHODOLOGY_HEADER.map(safeXlsxCell)];
  const principles = Array.isArray(ARM_METHODOLOGY_PRINCIPLES) ? ARM_METHODOLOGY_PRINCIPLES : [];
  for (const p of principles) {
    rows.push([p.title, p.text, p.source, xlsxLabel(ARM_EVIDENCE_LEVEL_RU, p.level)].map(safeXlsxCell));
  }
  return rows;
}

/**
 * Бинарный XLSX (SheetJS): «План», «Упражнения», «Методика».
 * Строковые ячейки — с формульной защитой; числа остаются числами.
 */
export async function buildArmXlsxBuffer(plan: ArmPlan): Promise<Uint8Array> {
  // Прямой вызов движка тоже уважает гейт экспорта (safety-blocked/errors).
  assertArmPlanExportable(plan);
  try {
    // SheetJS грузится лениво: бинарный экспорт — единственное место, где он нужен.
    const mod: any = await import('xlsx');
    const XLSX: any = mod?.default || mod;
    const wb = XLSX.utils.book_new();

    const wsPlan = XLSX.utils.aoa_to_sheet(buildPlanRows(plan));
    wsPlan['!cols'] = [
      { wch: 8 },
      { wch: 15 },
      { wch: 24 },
      { wch: 30 },
      { wch: 22 },
      { wch: 6 },
      { wch: 10 },
      { wch: 5 },
      { wch: 8 },
      { wch: 10 },
      { wch: 7 },
      { wch: 40 },
    ];
    XLSX.utils.book_append_sheet(wb, wsPlan, 'План');

    const wsEx = XLSX.utils.aoa_to_sheet(buildExerciseRows(plan));
    wsEx['!cols'] = [
      { wch: 30 },
      { wch: 24 },
      { wch: 22 },
      { wch: 44 },
      { wch: 48 },
      { wch: 40 },
      { wch: 56 },
      { wch: 60 },
      { wch: 36 },
    ];
    XLSX.utils.book_append_sheet(wb, wsEx, 'Упражнения');

    const wsMeth = XLSX.utils.aoa_to_sheet(buildMethodologyRows());
    wsMeth['!cols'] = [{ wch: 32 }, { wch: 90 }, { wch: 70 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsMeth, 'Методика');

    const out: any = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    if (out instanceof ArrayBuffer) return new Uint8Array(out);
    if (out instanceof Uint8Array) return out;
    if (Array.isArray(out)) return new Uint8Array(out as number[]);
    if (out && typeof out.byteLength === 'number') return new Uint8Array(out as ArrayBuffer);
    if (out && typeof out.length === 'number') return new Uint8Array(out);
    throw new Error('xlsx write returned unexpected');
  } catch (e) {
    throw e instanceof Error ? e : new Error('xlsx write failed');
  }
}

function escHtml(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** HTML-таблица для Excel: строковые ячейки уже прошли safeXlsxCell, здесь только HTML-escape. */
function excelTable(rows: (string | number)[][]): string {
  const [header, ...body] = rows;
  const th = header
    .map(
      (h) =>
        `<th style="background:#0f172a;color:#fff;font-weight:700;padding:6px;border:1px solid #1e293b">${escHtml(String(h))}</th>`,
    )
    .join('');
  const tr = body
    .map(
      (r) =>
        `<tr>${r
          .map(
            (v, i) =>
              `<td style="padding:4px 6px;border:1px solid #d1d5db;${i === 3 ? 'font-weight:600' : ''}">${typeof v === 'number' ? v : escHtml(String(v))}</td>`,
          )
          .join('')}</tr>`,
    )
    .join('');
  return `<table border="1"><colgroup>${header.map(() => '<col width="120">').join('')}</colgroup><tr>${th}</tr>${tr}</table>`;
}

/** HTML-XLS фолбэк (на случай сбоя бинарного XLSX): три таблицы, BOM добавляет downloadArmXlsx. */
export function buildArmXlsxHtml(plan: ArmPlan): string {
  assertArmPlanExportable(plan);
  const weeksCount = Array.isArray(plan?.weeks) ? plan.weeks.length : 0;
  const title = `Арм-план ${escHtml(plan?.pattern?.name || plan?.pattern?.id || '')} · ${weeksCount} нед — ${new Date().toLocaleDateString('ru-RU')}`;
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><style>table{border-collapse:collapse} td{vertical-align:top}</style></head><body><h2 style="font-family:Arial">${title}</h2><h3>План</h3>${excelTable(buildPlanRows(plan))}<h3>Упражнения</h3>${excelTable(buildExerciseRows(plan))}<h3>Методика</h3>${excelTable(buildMethodologyRows())}<p style="font-size:9px;color:#6b7280">BodyBuildHealth · ARM · ${escHtml(plan?.pattern?.name || plan?.pattern?.id || 'plan')} · ${weeksCount} нед</p></body></html>`;
}

/**
 * Скачать ARM-план: сначала бинарный .xlsx, при сбое — HTML-XLS .xls,
 * если запись не удалась — `false` (UI показывает честный тост).
 * Выдача через `core/apk-share`: на APK <a download> не сохраняет файл —
 * `saveBlobApk` пишет в Documents + Share, на web — классический <a download>.
 * Заблокированный план (safety-`blocked[]`/`errors[]`) бросает `ArmPlanExportBlockedError`.
 */
export async function downloadArmXlsx(plan: ArmPlan): Promise<'xlsx' | 'xls' | false> {
  assertArmPlanExportable(plan);
  const patternId = safeFilePart(plan?.pattern?.id);
  const weeksCount = Array.isArray(plan?.weeks) ? plan.weeks.length : 0;
  const base = `arm_plan_${patternId}_${weeksCount}w`;
  try {
    const buf = await buildArmXlsxBuffer(plan);
    const outcome = await saveBlobApk(
      `${base}.xlsx`,
      new Blob([buf as any], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    if (outcome !== 'failed') return 'xlsx';
  } catch {
    /* буфер/Blob/сохранение не удались — честный фолбэк на HTML-XLS ниже */
  }
  try {
    const html = buildArmXlsxHtml(plan);
    const outcome = await saveTextFileApk(`${base}.xls`, html, 'application/vnd.ms-excel;charset=utf-8;');
    if (outcome !== 'failed') return 'xls';
  } catch {
    /* и фолбэк не записался */
  }
  return false;
}
