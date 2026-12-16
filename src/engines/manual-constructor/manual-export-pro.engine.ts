/**
 * manual-export-pro.engine.ts — PRO-экспорты для ручного конструктора.
 *
 * Фаза 6: CSV/XLSX-совместимый CSV, JSON тренеру (enriched), HTML print file, QR payload,
 * экспорт одного микроцикла, защита от формул (csvEscape), per-set details (kg/pct/velocity, tempo, superset).
 */

import type { Phase, PLWeek, UserProgram, UserWeek } from '../user-program/user-program.types';
import { getReferencedCycle } from '../user-program/program-store';
import { lmsCycleToSchedule, expandCycleWeeks } from '../lms/lms-to-pl';
import type { SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import { analyzeManualVolume } from './manual-volume.engine';
import { getVolumeLandmarks } from '../volume-landmarks.engine';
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
  // Защита от формул-инъекций Excel: префикс ' для = + - @
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  if (/[",\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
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

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
  const weeks: UserWeek[] = [];
  for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
    const days = lmsCycleToSchedule(cycleId, program.pl?.workMax ?? {}, dowBySession, weekNumber);
    if (days.length === 0) break;
    const { phase, deload } = lmsWeekPhase(cycle, weekNumber);
    weeks.push({
      week: weekNumber,
      phase,
      deload,
      sessions: days.map((day, di) => ({
        id: `lms-w${weekNumber}-d${di}`,
        name: day.dowLabel ? `${day.label} (${day.dowLabel})` : day.label,
        dayOfWeek: dowBySession[di] ?? di,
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
      })),
    });
  }
  return weeks;
}

/** Недели для табличных экспортов: ББ/ARM/HYBRID, затем custom-PL (только без LMS-ссылки),
 *  затем LMS-цикл. У LMS-программы customWeeks — устаревший скелет/оверлей и не должен
 *  подменять недели цикла (та же логика, что в validateProgram/syncProgramMetaWithBody). */
function tableWeeks(program: UserProgram): UserWeek[] {
  const weeks = programWeeks(program);
  if (weeks.length > 0) return weeks;
  if (program.pl?.sourceCycleId) return lmsWeeksAsUserWeeks(program);
  return [];
}

/** Custom-ПЛ недели для fallback-веток CSV/XLSX/HTML: только когда нет LMS-ссылки. */
function customPlWeeks(program: UserProgram): PLWeek[] {
  if (program.pl?.sourceCycleId) return [];
  return program.pl?.customWeeks ?? [];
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
 * CSV строки программы: Неделя, День, Упражнение, Группа, Сеты×Повт, RIR, кг, %1RM, tempo, rest, superset.
 *
 * «Сессия» — 1-based индекс сессии внутри недели (для ПЛ — индекс дня).
 * «Блок» — только для компактных ПЛ-строк: 1-based индекс упражнения внутри дня.
 * ББ-строки (одна строка = подход) оставляют «Блок» пустым.
 */
export function buildProgramCsv(program: UserProgram, opts?: { week?: number }): string {
  const headers = [
    'Неделя',
    'Фаза',
    'День',
    'Упражнение',
    'Группа',
    'Сеты',
    'Повт',
    'RIR',
    'кг',
    '%1RM',
    'Скорость м/с',
    'Темп',
    'Отдых с',
    'Суперсет',
    'Техника',
    'Комментарий',
    'Сессия',
    'Блок',
  ];
  const lines: string[] = [headers.map(escCsv).join(',')];
  const weeks = exportTableWeeks(program, opts?.week);
  // fallback PL customWeeks (только свой цикл без sourceCycleId)
  const fallbackPlWeeks = customPlWeeks(program);
  if (weeks.length === 0 && fallbackPlWeeks.length) {
    for (const w of fallbackPlWeeks) {
      if (opts?.week && w.week !== opts.week) continue;
      const exportWeek = opts?.week ? 1 : w.week;
      for (const [dayIndex, d] of w.days.entries()) {
        for (const [exerciseIndex, ex] of d.exercises.entries()) {
          for (const st of ex.sets) {
            lines.push(
              [
                exportWeek,
                w.phase + (w.deload ? ' (deload)' : ''),
                d.name,
                ex.name,
                ex.muscle || ex.lift,
                st.sets,
                st.reps,
                st.rir ?? '',
                '',
                typeof st.pct === 'number' ? pctToPercent(st.pct) : '',
                '',
                '',
                '',
                '',
                '',
                '',
                dayIndex + 1,
                exerciseIndex + 1,
              ]
                .map(escCsv)
                .join(','),
            );
          }
        }
      }
    }
    return lines.join('\n');
  }
  for (const w of weeks) {
    for (const [sessionIndex, s] of w.sessions.entries()) {
      for (const b of s.blocks) {
        if (!b.exerciseName) continue;
        for (const st of b.sets) {
          const pct = typeof (st as any).pctOf1RM === 'number' ? pctToPercent((st as any).pctOf1RM) : '';
          const vel = typeof (st as any).velocityMs === 'number' ? (st as any).velocityMs : '';
          lines.push(
            [
              w.week,
              w.phase + (w.deload ? ' (deload)' : ''),
              s.name,
              b.exerciseName,
              b.muscle,
              b.sets.length,
              st.reps,
              st.rir,
              typeof st.weight === 'number' ? st.weight : '',
              pct,
              vel,
              st.tempo || b.tempoSpec || '',
              st.restSec ?? '',
              b.supersetWith ? 'да' : '',
              effectiveSetTechniques(st).join('/'),
              blockNote(b),
              sessionIndex + 1,
              '',
            ]
              .map(escCsv)
              .join(','),
          );
        }
      }
    }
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
  const headers = [
    'Неделя',
    'Фаза',
    'День',
    'Упражнение',
    'Группа',
    'Сеты',
    'Повт',
    'RIR',
    'кг',
    '%1RM',
    'м/с',
    'Темп',
    'Отдых с',
    'Суперсет',
    'Техника',
    'Комментарий',
    'Сессия',
    'Блок',
  ];
  const rows: (string | number)[][] = [headers];
  const weeks = exportTableWeeks(program, opts?.week);
  const fallbackPlWeeks = customPlWeeks(program);
  if (weeks.length === 0 && fallbackPlWeeks.length) {
    for (const w of fallbackPlWeeks) {
      if (opts?.week && w.week !== opts.week) continue;
      const exportWeek = opts?.week ? 1 : w.week;
      for (const [dayIndex, d] of w.days.entries())
        for (const [exerciseIndex, ex] of d.exercises.entries())
          for (const st of ex.sets) {
            rows.push([
              exportWeek,
              w.phase + (w.deload ? ' (deload)' : ''),
              d.name,
              ex.name,
              ex.muscle || ex.lift,
              st.sets,
              st.reps,
              st.rir ?? '',
              '',
              typeof st.pct === 'number' ? pctToPercent(st.pct) : '',
              '',
              '',
              '',
              '',
              '',
              '',
              dayIndex + 1,
              exerciseIndex + 1,
            ]);
          }
    }
  } else {
    for (const w of weeks)
      for (const [sessionIndex, s] of w.sessions.entries())
        for (const b of s.blocks) {
          if (!b.exerciseName) continue;
          for (const st of b.sets) {
            const pct = typeof (st as any).pctOf1RM === 'number' ? pctToPercent((st as any).pctOf1RM) : '';
            const vel = typeof (st as any).velocityMs === 'number' ? (st as any).velocityMs : '';
            rows.push([
              w.week,
              w.phase + (w.deload ? ' (deload)' : ''),
              s.name,
              b.exerciseName,
              b.muscle,
              b.sets.length,
              st.reps as any,
              st.rir,
              typeof st.weight === 'number' ? st.weight : '',
              pct,
              vel,
              st.tempo || b.tempoSpec || '',
              st.restSec ?? '',
              b.supersetWith ? 'да' : '',
              effectiveSetTechniques(st).join('/'),
              blockNote(b),
              sessionIndex + 1,
              '',
            ]);
          }
        }
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  // Ширины колонок
  ws['!cols'] = [
    { wch: 7 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 12 },
    { wch: 5 },
    { wch: 6 },
    { wch: 5 },
    { wch: 6 },
    { wch: 6 },
    { wch: 6 },
    { wch: 8 },
    { wch: 7 },
    { wch: 8 },
    { wch: 10 },
    { wch: 24 },
    { wch: 7 },
    { wch: 6 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Программа');
  // Лист сводки объёма
  try {
    const ana = analyzeManualVolume(program, level || program.meta.level || 'intermediate');
    const volHeaders = ['Мышца', 'Пик effective', 'MEV', 'MAV', 'MRV', 'Статус'];
    const volRows: (string | number)[][] = [volHeaders];
    for (const m of Object.keys(ana.peakEffective).sort()) {
      const lm = getVolumeLandmarks(level || program.meta.level || 'intermediate', m);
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
  const payload = {
    meta: program.meta,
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
  let volRows = '';
  try {
    const ana = analyzeManualVolume(program, lvl);
    const muscles = Object.keys(ana.peakEffective).sort();
    volRows = muscles
      .map((m) => {
        const lm = getVolumeLandmarks(lvl, m);
        const peak = Math.round(ana.peakEffective[m] || 0);
        const status = lm ? (peak > lm.mrv ? '🔴' : peak >= lm.mav ? '🟡' : peak >= lm.mev ? '🟢' : '🔵') : '';
        return `<tr><td>${escHtml(m)}</td><td>${peak}</td><td>${lm ? `${lm.mev}/${lm.mav}/${lm.mrv}` : '-'}</td><td>${status}</td></tr>`;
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
                  const pctStr =
                    typeof (st as any).pctOf1RM === 'number' ? ` ${pctToPercent((st as any).pctOf1RM)}%` : '';
                  const velStr = typeof (st as any).velocityMs === 'number' ? ` ${(st as any).velocityMs}м/с` : '';
                  const tech = effectiveSetTechniques(st as any);
                  const techStr = tech.length ? ` [${tech.join(', ')}]` : '';
                  const holdSec = Number((st as any).holdSeconds);
                  const holdStr = Number.isFinite(holdSec) && holdSec > 0 ? ` [холд ${holdSec}с]` : '';
                  const setKind =
                    typeof (st as any).setKind === 'string' && (st as any).setKind !== 'normal'
                      ? ` [${(st as any).setKind}]`
                      : '';
                  return `${st.reps}×${wStr}${pctStr}${velStr} RIR${st.rir}${st.tempo ? ` ${st.tempo}` : ''}${techStr}${holdStr}${setKind}`;
                })
                .join(' | ');
              const sup = b.supersetWith ? ' ⊕' : '';
              return `<tr><td>${escHtml(b.exerciseName)}${sup}</td><td>${escHtml(b.muscle)}</td><td>${b.sets.length}</td><td>${escHtml(setsStr)}</td><td>${escHtml(blockNote(b))}</td></tr>`;
            })
            .join('');
          return `<h4>${escHtml(s.name)} ${s.focus ? `<span style="color:#6b7280">(${escHtml(s.focus)})</span>` : ''} ${(s as any).character ? `<span style="font-size:11px;background:#f3f4f6;padding:2px 6px;border-radius:4px">${escHtml(String((s as any).character))}</span>` : ''}</h4>
      <table border="1" cellpadding="4" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f9fafb"><th>Упражнение</th><th>Группа</th><th>Сеты</th><th>Схема</th><th>Комментарий</th></tr></thead><tbody>${blocksHtml || '<tr><td colspan="5">—</td></tr>'}</tbody></table>`;
        })
        .join('');
      return `<section style="margin-bottom:18px;border:1px solid #e5e7eb;border-radius:8px;padding:12px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="background:${bg};color:#fff;padding:4px 8px;border-radius:6px;font-size:12px">${escHtml(w.phase)}</span><strong>Неделя ${w.week}</strong>${deloadBadge} ${w.note ? `<span style="color:#6b7280;font-size:12px">${escHtml(w.note)}</span>` : ''}</div>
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
                      .map((s) => `${s.sets}×${s.reps} @${pctToPercent(s.pct)}% RIR${s.rir ?? ''}`)
                      .join(' | ');
                    return `<tr><td>${escHtml(e.name)}</td><td>${escHtml(e.lift)}</td><td>${escHtml(setsHtml)}</td></tr>`;
                  })
                  .join('');
                return `<h4>${escHtml(d.name)}</h4><table border="1" cellpadding="4" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f9fafb"><th>Упражнение</th><th>Тип</th><th>Схема</th></tr></thead><tbody>${exHtml}</tbody></table>`;
              })
              .join('');
            return `<section style="margin-bottom:18px;border:1px solid #e5e7eb;border-radius:8px;padding:12px"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><strong>Неделя ${exportWeek}</strong> <span style="background:#6b7280;color:#fff;padding:4px 8px;border-radius:6px;font-size:12px">${escHtml(w.phase)}</span></div>${daysHtml}</section>`;
          })
          .join('')
      : '';

  return `<!doctype html><html><head><meta charset="utf-8"><title>${title} — печать</title><style>
    body{font-family:Inter,system-ui,Arial,sans-serif;max-width:900px;margin:0 auto;padding:16px;color:#111}
    h1{font-size:20px;margin:0 0 8px}
    .meta{color:#6b7280;font-size:12px;margin-bottom:12px}
    table th{font-weight:600}
    @media print{body{padding:0} section{break-inside:avoid}}
    </style></head><body>
    <h1>${title}</h1>
    <div class="meta">${escHtml(program.meta.goal)} · ${escHtml(program.meta.level)} · ${program.meta.daysPerWeek}д/нед · ${program.meta.weeks}нед · ${escHtml(program.meta.direction)} ${program.meta.cycleLength ? `· cycle ${program.meta.cycleLength}д` : ''} ${program.meta.specialization?.length ? `· спец ${escHtml(program.meta.specialization.join(','))}` : ''}</div>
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

/** QR payload: минимальный JSON для импорта (id + title + weeks hash). Для реального QR — передать в qrcode lib. */
export function buildProgramQrPayload(program: UserProgram): string {
  const payload = {
    v: 1,
    id: program.meta.id,
    title: program.meta.title,
    weeks:
      program.bb?.weeks?.length ??
      program.arm?.weeks?.length ??
      program.combat?.weeks?.length ??
      program.pl?.customWeeks?.length ??
      program.hybrid?.bbWeeks?.length ??
      0,
    direction: program.meta.direction,
    hash: String(JSON.stringify(program).length % 100000), // cheap hash, для проверки целостности
  };
  return JSON.stringify(payload);
}
