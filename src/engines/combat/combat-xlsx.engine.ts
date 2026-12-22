/**
 * combat-xlsx.engine.ts — XLSX экспорт для единоборств (HTML + бинарный sheetjs).
 * Форматирование: шапка дисциплина, Gantt, heatmap MEV/MRV, недельные таблицы.
 * Изолировано. Бинарный XLSX через `xlsx` (как у BB bb-xlsx), HTML остаётся для тестов/фолбэка.
 */
import type { CombatPlan } from './combat.types';
import { ruCount, RU_SETS } from '../ru-plural';
import { getCombat } from './combat-volume';
import { weekGroupSets } from './combat-groups';
import {
  cbSessionTagName,
  cbDisciplineName,
  cbAnnualPhaseName,
  combatCue,
  combatStatus,
} from './combat-builder.engine';
import { formatCombatWarmup } from './combat-warmup.engine';
import { combatFightSimMetaValue } from './combat-fight-sim.engine';
import { combatSetLines } from './combat-print.engine';
import { weightCutNutritionForWeek } from './combat-weight-cut.engine';
import { buildMealSchedule, type MealSchedule } from './combat-meal-schedule';
import { combatExplanationSummary } from './combat-explanations';
import { saveBlobApk, saveTextFileApk } from '../../core/apk-share';

const CB_RU_GOAL_X: Record<string, string> = {
  power: 'Взрывная сила',
  endurance: 'Выносливость',
  maintenance: 'Поддержание',
  camp: 'Кэмп к бою',
  weight_cut: 'Весогонка',
};
const CB_RU_LEVEL_X: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};
import * as XLSXNS from 'xlsx';
const XLSX: any = (XLSXNS as any).default || XLSXNS;

/** Core-канон как в финализаторе: weekGroupSets(core_anti) + suitcase_carry. */
function coreHeatSets(sessions: any[]): number {
  const anti = weekGroupSets(sessions, 'core_anti');
  const suitcase = (sessions || []).reduce(
    (s: number, sess: any) =>
      s +
      (sess.exercises || [])
        .filter((e: any) => e.id === 'suitcase_carry')
        .reduce((a: number, e: any) => a + (Number(e.sets) || 0), 0),
    0,
  );
  return anti + suitcase;
}

function escHtml(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function escCell(v: any): string {
  const s = String(v ?? '');
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** PRO-7: раскладка КБЖУ недели 1 — тот же вход, что у PlanView: ккал собирает
 *  weightCutNutritionForWeek (P*4 + C*4 + F*9), поэтому остаток калорий после
 *  белка и углей и есть жир. Нет данных — null, не правдоподобные нули. */
function combatMealSchedule(plan: CombatPlan): MealSchedule | null {
  const snap: any = plan.inputSnapshot || {};
  const proto = snap.weightCutProtocol;
  if (!proto) return null;
  const rawBw = Number(snap.bodyweightKg ?? snap.bodyweight);
  const bw = Number.isFinite(rawBw) && rawBw > 30 ? rawBw : undefined;
  const sex = snap.sex || 'male';
  const nut = weightCutNutritionForWeek(1, plan.weeks, proto, bw, sex);
  if (nut.kcal == null || nut.proteinG == null || nut.carbsG == null) return null;
  const fatG = Math.round((nut.kcal - nut.proteinG * 4 - nut.carbsG * 4) / 9);
  return buildMealSchedule({ kcal: nut.kcal, proteinG: nut.proteinG, carbsG: nut.carbsG, fatG });
}

/** C-P2-4: строки источника программы для HTML-XLSX и бинарного листа «Мета». */
function combatSourceParts(plan: CombatPlan): string[] {
  const src = plan.source;
  if (!src) return [];
  const out: string[] = [];
  const templateName = typeof src.templateName === 'string' ? src.templateName.trim() : '';
  const templateId = typeof src.templateId === 'string' ? src.templateId.trim() : '';
  const author = typeof src.author === 'string' ? src.author.trim() : '';
  const kind = typeof src.kind === 'string' ? src.kind.trim() : '';
  const mode = typeof src.mode === 'string' ? src.mode.trim() : '';
  const notes = Array.isArray(src.notes)
    ? src.notes.map((n) => (typeof n === 'string' ? n.trim() : '')).filter(Boolean)
    : [];
  if (templateName) out.push(`Шаблон: ${templateName}`);
  if (templateId) out.push(`id: ${templateId}`);
  if (author) out.push(`автор: ${author}`);
  if (kind === 'ready_template') out.push('вид: готовая программа');
  else if (kind === 'data') out.push('вид: генерация по данным');
  if (mode === 'faithful') out.push('режим: точно по шаблону');
  else if (mode === 'adapted') out.push('режим: адаптировано под атлета');
  if (notes.length) out.push(`заметки: ${notes.join('; ')}`);
  return out;
}

/** PRO-7: блок «Раскладка КБЖУ» (шапка + 4 приёма) для HTML-XLSX. */
function buildMealScheduleHtmlX(plan: CombatPlan): string {
  const schedule = combatMealSchedule(plan);
  if (!schedule) return '';
  const rows = schedule.slots
    .map(
      (slot) =>
        `<tr><td>${escCell(slot.title)}</td><td>${escCell(slot.time)}</td><td>${slot.kcal}</td><td>${slot.proteinG}</td><td>${slot.fatG}</td><td>${slot.carbsG}</td></tr>`,
    )
    .join('');
  return `<h3 style="margin:8px 0 4px;">Раскладка КБЖУ по приёмам (неделя 1, пример)</h3><table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:11px;"><tr style="background:#1f1f23;color:#fff;"><th>Приём</th><th>Время</th><th>ккал</th><th>Б</th><th>Ж</th><th>У</th></tr>${rows}</table><p style="font-size:10px;color:#6b7280;margin:4px 0 0;">Равномерная раскладка — не меню продуктов.</p>`;
}

export function buildCombatXlsxHtml(plan: CombatPlan): string {
  const phaseColor: Record<string, string> = {
    accumulation: '#3b82f6',
    transmutation: '#a855f7',
    realization: '#ef4444',
    gpp: '#10b981',
    power: '#a78bfa',
    taper: '#06b6d4',
    deload: '#f59e0b',
    conjugate: '#ec4899',
    transition: '#f59e0b',
  };
  // шапка с Gantt
  const ganttCells = plan.weeksData
    .map((w) => {
      const col = phaseColor[w.phase] || '#a855f7';
      return `<th style="background:${col};color:#fff;font-size:9px;padding:4px;">Н${w.week}<br/>${escCell(cbAnnualPhaseName(w.phase))}</th>`;
    })
    .join('');
  const header = `<tr style="background:#1f1f23;color:#fff;"><th style="padding:6px;">Неделя</th>${ganttCells}</tr>`;
  const ganttRow = `<tr><td style="padding:4px;font-weight:700;">Фаза</td>${plan.weeksData.map((w) => `<td style="background:${phaseColor[w.phase] || '#a855f7'}14;border-left:3px solid ${phaseColor[w.phase] || '#a855f7'};padding:4px;font-size:10px;">${escCell(cbAnnualPhaseName(w.phase))}<br/>${w.totalSets || 0}с</td>`).join('')}</tr>`;
  // heatmap шея/хват/core
  const heatKind = (kind: 'neck' | 'grip' | 'core', w: any) => {
    let sets = 0;
    // P1-5: единый канон групп (weekGroupSets) — раньше инлайн-цепочки не видели
    // farmer_carry в хвате и считали neck_rotation дважды
    if (kind === 'neck') sets = weekGroupSets(w.sessions, 'neck');
    if (kind === 'grip') sets = weekGroupSets(w.sessions, 'grip');
    if (kind === 'core') sets = coreHeatSets(w.sessions);
    const lm = kind !== 'core' ? getCombat(plan.level as any, kind) : null;
    let bg = '#a855f714',
      col = '#a855f7';
    if (kind === 'core') {
      bg = sets < 4 ? '#f59e0b14' : '#a855f714';
      col = sets < 4 ? '#f59e0b' : '#a855f7';
    } else if (lm) {
      const st = sets < lm.mev ? 'below' : sets <= lm.mav ? 'optimal' : sets <= lm.mrv ? 'high' : 'over';
      col = st === 'below' ? '#f59e0b' : st === 'optimal' ? '#a855f7' : st === 'high' ? '#eab308' : '#ef4444';
      bg = col + '14';
    }
    return `<td style="background:${bg};color:${col};font-weight:700;padding:4px;text-align:center;">${sets}</td>`;
  };
  const heatRows = (['neck', 'grip', 'core'] as const)
    .map(
      (k) =>
        `<tr><td style="padding:4px;font-weight:700;">${k === 'neck' ? 'Шея' : k === 'grip' ? 'Хват' : 'Core'}</td>${plan.weeksData.map((w) => heatKind(k, w)).join('')}</tr>`,
    )
    .join('');
  // недели детально
  const weeksHtml = plan.weeksData
    .map((w) => {
      const col = phaseColor[w.phase] || '#a855f7';
      const sessHtml = w.sessions
        .map((s) => {
          const exRows = s.exercises
            .map(
              (e) =>
                `<tr><td>${escCell(e.name)}</td><td>${e.sets}×${escCell(e.reps)}</td><td>${e.weight}кг</td><td>RIR${e.rir}</td><td>${escCell(e.tempo || '')}</td><td>${e.restSeconds || ''}с</td><td style="font-size:9px;">${escCell(combatCue(e) || '')}</td><td style="font-size:9px;">${escCell(combatStatus(e) || '')}</td></tr>`,
            )
            .join('');
          // G5: разминка сессии — та же строка, что в печати (между заголовком и таблицей).
          const warm = formatCombatWarmup(s.warmup);
          return `<h4 style="margin:8px 0 4px;color:${col};">День ${s.day} · ${escCell(cbSessionTagName(s.sessionTag))} · ${escCell(s.character)} · ${s.durationMin || ''}′</h4>${warm ? `<p style="font-size:10px;margin:0 0 4px;color:#374151;">${escCell(warm.text)}</p>` : ''}<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:11px;"><tr style="background:#f3f4f6;"><th>Упражнение</th><th>Сеты×Повт</th><th>Вес</th><th>RIR</th><th>Темп</th><th>Отдых</th><th>Техника</th><th>Комментарий</th></tr>${exRows}</table>`;
        })
        .join('');
      return `<div style="border-left:4px solid ${col};background:${col}0a;padding:8px;margin:8px 0;"><h3 style="margin:0 0 6px;color:${col};">Неделя ${w.week} · ${escCell(cbAnnualPhaseName(w.phase))}${w.deload ? ' · делод' : (w as any).taper ? ' · тапер' : ''} · ${ruCount(w.totalSets || 0, RU_SETS)} ${(w as any).totalTonnage ? `· ${((w as any).totalTonnage / 1000).toFixed(1)}т` : ''}</h3>${sessHtml}</div>`;
    })
    .join('<hr/>');
  // sparring / weightcut / style
  const snap: any = plan.inputSnapshot || {};
  const metaRows = [
    snap.sparringLoad
      ? `<tr><td>Спарринг</td><td>жёсткий ${snap.sparringLoad.hardSparSessions}× / технический ${snap.sparringLoad.techSparSessions}× / борьба ${snap.sparringLoad.wrestlingSessions}×</td></tr>`
      : '',
    snap.weightCutProtocol
      ? `<tr><td>Весогонка ISSN</td><td>${snap.weightCutProtocol.targetLossKg}кг · ${snap.weightCutProtocol.weighInType === 'same_day_2h' ? 'взвешивание в день' : 'взвешивание за 24ч'} · вода/Na/угли · ORS ${snap.weightCutProtocol.orsSodiumMmolPerDl} · волокно ${snap.weightCutProtocol.fiberGPerDay}г</td></tr>`
      : '',
    snap.fightStyle
      ? `<tr><td>Стиль</td><td>${escCell(snap.fightStyle === 'striker' ? 'ударник' : snap.fightStyle === 'grappler' ? 'борец' : 'гибрид')} — ${snap.fightStyle === 'striker' ? 'ротация+плио' : snap.fightStyle === 'grappler' ? 'шея/хват' : 'баланс'}</td></tr>`
      : '',
    plan.impactLoad
      ? `<tr><td>Ударная нагрузка</td><td>ударных ${plan.impactLoad.jumpSets} · hard spar ${plan.impactLoad.hardSparSessions}/нед</td></tr>`
      : '',
    snap.lowImpactMode === true ? `<tr><td>Режим</td><td>меньше ударной нагрузки</td></tr>` : '',
    (() => {
      // G14: «Бой: …» — только если блок реально есть в кондиции плана.
      const fight = combatFightSimMetaValue(plan.conditioning);
      return fight ? `<tr><td>Бой</td><td>${escCell(fight)}</td></tr>` : '';
    })(),
  ]
    .filter(Boolean)
    .join('');
  const metaTable = metaRows
    ? `<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;margin:8px 0;font-size:11px;"><tr style="background:#1f1f23;color:#fff;"><th>Параметр</th><th>Значение</th></tr>${metaRows}</table>`
    : '';
  const mealTable = buildMealScheduleHtmlX(plan);
  const sourceParts = combatSourceParts(plan);
  const sourceHtml = sourceParts.length
    ? `<h3 style="margin:8px 0 4px;">Источник программы</h3><p style="font-size:11px;">${escCell(sourceParts.join(' · '))}</p>`
    : '';
  const whySummary = combatExplanationSummary(plan);
  const whyHtml = whySummary
    ? `<h3 style="margin:8px 0 4px;">Почему так (пояснения)</h3><pre style="white-space:pre-wrap;font-size:10px;line-height:1.45;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:8px;">${escCell(whySummary)}</pre>`
    : '';
  const hash = `cb-${plan.discipline}-${plan.weeks}w-${plan.patternId}`;
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>body{font-family:Calibri,Arial,sans-serif;padding:12px;color:#111} h2{margin:0} h3{margin:8px 0 4px} table th{background:#1f1f23;color:#fff} @media print{body{padding:8px}}</style></head><body><h2>Единоборства ${escHtml(cbDisciplineName(plan.discipline))} · ${escHtml(CB_RU_GOAL_X[plan.goal] || plan.goal)} · ${escHtml(CB_RU_LEVEL_X[plan.level] || plan.level)} · ${plan.weeks}нед · ${escHtml(plan.patternId)}</h2><table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:11px;">${header}${ganttRow}</table><table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;margin:6px 0;font-size:11px;"><tr style="background:#1f1f23;color:#fff;"><th>Heatmap</th>${plan.weeksData.map((w) => `<th>Н${w.week}</th>`).join('')}</tr>${heatRows}</table>${sourceHtml}${metaTable}${mealTable}${weeksHtml}${whyHtml}<div style="margin-top:12px;font-size:10px;color:#6b7280;">hash: ${escHtml(hash)} · #combat-xlsx · Excel HTML</div></body></html>`;
}

export function buildCombatXlsxBuffer(plan: CombatPlan): Uint8Array {
  try {
    const wb = XLSX.utils.book_new();
    // Sheet 1: План — детально по упражнениям
    const header = [
      'Неделя',
      'Фаза',
      'День',
      'Сессия',
      'Характер',
      'Упражнение',
      'Сеты',
      'Повторы',
      'Подходы',
      'Вес кг',
      'RIR',
      'Темп',
      'Отдых с',
      'Техника',
      'Коммент',
    ];
    const rows: any[][] = [header];
    for (const w of plan.weeksData) {
      for (const s of w.sessions) {
        // G5: разминка сессии — отдельной строкой перед упражнениями дня
        // (тот же текст, что в печати/HTML-XLSX).
        const warm = formatCombatWarmup(s.warmup);
        if (warm) {
          rows.push([
            w.week,
            cbAnnualPhaseName(w.phase),
            s.day,
            cbSessionTagName(s.sessionTag),
            s.character,
            'Разминка',
            '',
            '',
            warm.text,
            '',
            '',
            '',
            '',
            '',
            '',
          ]);
        }
        for (const e of s.exercises) {
          rows.push([
            w.week,
            cbAnnualPhaseName(w.phase),
            s.day,
            cbSessionTagName(s.sessionTag),
            s.character,
            e.name,
            e.sets,
            e.reps,
            // G6: по-сетовый текст — тот же helper, что в печати (P2 review)
            combatSetLines(e).join('\n'),
            e.weight,
            e.rir,
            e.tempo || '',
            e.restSeconds || '',
            combatCue(e) || '',
            combatStatus(e) || '',
          ]);
        }
      }
    }
    const ws1 = XLSX.utils.aoa_to_sheet(rows);
    ws1['!cols'] = [
      { wch: 8 },
      { wch: 12 },
      { wch: 6 },
      { wch: 14 },
      { wch: 8 },
      { wch: 22 },
      { wch: 6 },
      { wch: 8 },
      { wch: 46 },
      { wch: 8 },
      { wch: 6 },
      { wch: 10 },
      { wch: 8 },
      { wch: 34 },
      { wch: 24 },
    ];
    XLSX.utils.book_append_sheet(wb, ws1, 'План');
    // Sheet 2: Heatmap
    const heatHeader = ['Метрика', ...plan.weeksData.map((w) => `Н${w.week}`)];
    const heatRows: any[][] = [heatHeader];
    for (const kind of ['neck', 'grip', 'core'] as const) {
      const row: any[] = [kind === 'neck' ? 'Шея' : kind === 'grip' ? 'Хват' : 'Core'];
      for (const w of plan.weeksData) {
        let sets = 0;
        if (kind === 'neck') sets = weekGroupSets(w.sessions, 'neck');
        if (kind === 'grip') sets = weekGroupSets(w.sessions, 'grip');
        if (kind === 'core') sets = coreHeatSets(w.sessions);
        row.push(sets);
      }
      heatRows.push(row);
    }
    const ws2 = XLSX.utils.aoa_to_sheet(heatRows);
    ws2['!cols'] = [{ wch: 12 }, ...plan.weeksData.map(() => ({ wch: 8 }))];
    XLSX.utils.book_append_sheet(wb, ws2, 'Heatmap');
    // Sheet 3: Мета
    const snap: any = plan.inputSnapshot || {};
    const meta: any[][] = [
      ['Параметр', 'Значение'],
      ['Дисциплина', cbDisciplineName(plan.discipline)],
      ['Цель', CB_RU_GOAL_X[plan.goal] || plan.goal],
      ['Уровень', CB_RU_LEVEL_X[plan.level] || plan.level],
      ['Недель', plan.weeks],
      ['Паттерн', plan.patternId],
    ];
    if (snap.sparringLoad)
      meta.push([
        'Спарринг',
        `жёсткий ${snap.sparringLoad.hardSparSessions}× / технический ${snap.sparringLoad.techSparSessions}× / борьба ${snap.sparringLoad.wrestlingSessions}×`,
      ]);
    if (snap.weightCutProtocol)
      meta.push([
        'Весогонка',
        `${snap.weightCutProtocol.targetLossKg}кг · ${snap.weightCutProtocol.weighInType === 'same_day_2h' ? 'взвешивание в день' : 'взвешивание за 24ч'} · вода/Na/угли · ORS ${snap.weightCutProtocol.orsSodiumMmolPerDl} · волокно ${snap.weightCutProtocol.fiberGPerDay}г`,
      ]);
    if (snap.fightStyle)
      meta.push([
        'Стиль',
        snap.fightStyle === 'striker' ? 'ударник' : snap.fightStyle === 'grappler' ? 'борец' : 'гибрид',
      ]);
    // PRO-7: сводки PRO-6 попадают и в бинарный .xlsx (не только в HTML-фолбэк).
    if (plan.impactLoad)
      meta.push([
        'Ударная нагрузка',
        `ударных ${plan.impactLoad.jumpSets} · hard spar ${plan.impactLoad.hardSparSessions}/нед`,
      ]);
    if (snap.lowImpactMode === true) meta.push(['Режим', 'меньше ударной нагрузки']);
    // G14: формат боя — в лист «Мета», только когда кондиция его несёт.
    const fightMeta = combatFightSimMetaValue(plan.conditioning);
    if (fightMeta) meta.push(['Бой', fightMeta]);
    const meal = combatMealSchedule(plan);
    if (meal) {
      for (const slot of meal.slots) {
        meta.push([
          `${slot.title} (${slot.time})`,
          `${slot.kcal} ккал · Б ${slot.proteinG} · Ж ${slot.fatG} · У ${slot.carbsG}`,
        ]);
      }
    }
    const sourceParts = combatSourceParts(plan);
    if (sourceParts.length) meta.push(['Источник программы', sourceParts.join(' · ')]);
    const whySummary = combatExplanationSummary(plan);
    if (whySummary) {
      meta.push(['Почему так (пояснения)', '']);
      for (const line of whySummary.split('\n')) {
        const clean = line.replace(/\r$/, '');
        if (clean.trim()) meta.push(['', clean]);
      }
    }
    meta.push(['Hash', `cb-${plan.discipline}-${plan.weeks}w-${plan.patternId}`]);
    const ws3 = XLSX.utils.aoa_to_sheet(meta);
    ws3['!cols'] = [{ wch: 16 }, { wch: 48 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'Мета');
    const out: any = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    // P0-12: sheetjs отдаёт ArrayBuffer — раньше ни одна ветка не совпадала и
    // экспорт ВСЕГДА писал битый pad-файл (тест проходил на муляже)
    if (out instanceof ArrayBuffer) return new Uint8Array(out);
    if (out instanceof Uint8Array) return out;
    if (Array.isArray(out)) return new Uint8Array(out as number[]);
    if (out && typeof out.byteLength === 'number') return new Uint8Array(out as ArrayBuffer);
    if (out && typeof out.length === 'number') return new Uint8Array(out);
    throw new Error('xlsx write returned unexpected');
  } catch (e) {
    // P0-12: не подсовываем битый «PK-файл» — пусть downloadCombatXlsx уйдёт
    // в HTML-фолбэк (.xls), который Excel открывает
    throw e instanceof Error ? e : new Error('xlsx write failed');
  }
}

export async function downloadCombatXlsx(plan: CombatPlan): Promise<boolean> {
  try {
    const buf = buildCombatXlsxBuffer(plan);
    const outcome = await saveBlobApk(
      `combat-${plan.discipline}-${plan.weeks}w.xlsx`,
      new Blob([buf as any], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    if (outcome !== 'failed') return true;
  } catch {
    /* буфер не собрался — уходим в HTML-фолбэк ниже */
  }
  // fallback HTML (.xls), который Excel открывает
  try {
    const outcome = await saveTextFileApk(
      `combat-${plan.discipline}-${plan.weeks}w.xls`,
      buildCombatXlsxHtml(plan),
      'application/vnd.ms-excel',
    );
    return outcome !== 'failed';
  } catch {
    return false;
  }
}
