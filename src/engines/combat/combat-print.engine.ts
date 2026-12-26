/**
 * combat-print.engine.ts — печать и экспорт плана единоборств (изолировано).
 * HTML с XSS-экранированием, CSV-строки, ICS для плана.
 */
import type { CombatExercise, CombatPlan, CombatWeek } from './combat.types';
import { buildFightWeekProtocol } from './combat-fight-week.engine';
import { weightCutNutritionForWeek } from './combat-weight-cut.engine';
import { buildMealSchedule } from './combat-meal-schedule';
import { ruCount, RU_SETS } from '../ru-plural';
import {
  cbSessionTagName,
  cbDisciplineName,
  cbAnnualPhaseName,
  combatCue,
  combatStatus,
} from './combat-builder.engine';
import { formatCombatWarmup } from './combat-warmup.engine';
import { formatCombatFightSimLine } from './combat-fight-sim.engine';
import { HIGH_IMPACT_IDS } from './combat-selection';
import { buildCombatReport } from './combat-finalize.engine';
import { combatExplanationSummary } from './combat-explanations';
import { saveCsvApk, saveTextFileApk, printHtmlApk } from '../../core/apk-share';

const CB_RU_GOAL: Record<string, string> = {
  power: 'Взрывная сила',
  endurance: 'Выносливость',
  maintenance: 'Поддержание',
  camp: 'Кэмп к бою',
  weight_cut: 'Весогонка',
};
const CB_RU_LEVEL: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};
const CB_RU_MODEL: Record<string, string> = {
  atr_10: 'ATR 5/3/2',
  linear_12: 'Linear 12',
  linear: 'Linear',
  camp_8: 'Camp 8',
  conjugate: 'Сопряжённая',
};
const CB_RU_DUP: Record<string, string> = {
  off: 'выкл',
  power_endurance: 'сила/выносливость',
  heavy_light: 'тяж/лёгк',
  conjugate: 'сопряжённая',
};
const CB_RU_STYLE: Record<string, string> = { striker: 'ударник', grappler: 'борец', hybrid: 'гибрид' };
const CB_RU_MODE: Record<string, string> = {
  stable: 'стабильно',
  load_cut: 'загрузка-срез',
  moderate_cut: 'плавный срез',
  deplete_reload: 'слив-загрузка',
};

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}
/** PRO-3: защита от формульной инъекции Excel (`= + - @` → префикс `'`) —
 *  тот же канон, что в arm/PL/трен-экспортах. Единственный экспорт зоны без него. */
function escCsv(v: any): string {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * G6: по-сетовый текст упражнения — один канон для печати и XLSX:
 * `вес×повторы RIR` + холд. Холд сета приоритетнее, но легаси-планы несут
 * только верхнеуровневый `holdSeconds` — он и подставляется.
 */
export function combatSetLines(e: CombatExercise): string[] {
  const sets = e.workSets || [];
  if (sets.length === 0) {
    const hold = e.holdSeconds != null ? ` холд ${e.holdSeconds}с` : '';
    return [`${e.sets}×${e.reps}${hold}`];
  }
  return sets.map((ws) => {
    const w = Number(ws.weight);
    const weight = Number.isFinite(w) ? w : 0;
    const holdSec = ws.holdSeconds ?? e.holdSeconds;
    const hold = holdSec != null ? ` холд ${holdSec}с` : '';
    return `${weight}×${ws.reps} RIR${ws.rir}${hold}`;
  });
}

/** G6: печать по-сетово — каждый рабочий подход своей строкой в ячейке
 *  «Сеты×Повт»; нет сетов — прежний `sets×reps` с холдом. */
function combatSetsCell(e: CombatExercise): string {
  return combatSetLines(e)
    .map((line) => escHtml(line))
    .join('<br/>');
}

/** PRO-7: раскладка КБЖУ недели 1 для печати — тот же вход, что у PlanView:
 *  ккал собирает weightCutNutritionForWeek (P*4 + C*4 + F*9), поэтому остаток
 *  калорий после белка и углей и есть жир. Нет данных — пустая строка, не нули. */
function buildMealScheduleHtml(plan: CombatPlan): string {
  const snap: any = plan.inputSnapshot || {};
  const proto = snap.weightCutProtocol;
  if (!proto) return '';
  const rawBw = Number(snap.bodyweightKg ?? snap.bodyweight);
  const bw = Number.isFinite(rawBw) && rawBw > 30 ? rawBw : undefined;
  const sex = snap.sex || 'male';
  const nut = weightCutNutritionForWeek(1, plan.weeks, proto, bw, sex);
  if (nut.kcal == null || nut.proteinG == null || nut.carbsG == null) return '';
  const fatG = Math.round((nut.kcal - nut.proteinG * 4 - nut.carbsG * 4) / 9);
  const schedule = buildMealSchedule({ kcal: nut.kcal, proteinG: nut.proteinG, carbsG: nut.carbsG, fatG });
  if (!schedule) return '';
  const rows = schedule.slots
    .map(
      (slot) =>
        `<tr><td>${escHtml(slot.title)}</td><td>${escHtml(slot.time)}</td><td>${slot.kcal}</td><td>${slot.proteinG}</td><td>${slot.fatG}</td><td>${slot.carbsG}</td></tr>`,
    )
    .join('');
  return `<h3>Раскладка КБЖУ по приёмам (неделя 1, пример)</h3><table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:11px"><tr><th>Приём</th><th>Время</th><th>ккал</th><th>Б</th><th>Ж</th><th>У</th></tr>${rows}</table><p style="font-size:10px;color:#6b7280;margin:4px 0 0">Равномерная раскладка — не меню продуктов.</p>`;
}

export function buildCombatPrintHtml(plan: CombatPlan): string {
  const phaseColor: Record<string, string> = {
    accumulation: '#3b82f6',
    transmutation: '#a855f7',
    realization: '#ef4444',
    transition: '#f59e0b',
    gpp: '#10b981',
    power: '#f97316',
    taper: '#06b6d4',
    deload: '#eab308',
    conjugate: '#6366f1',
  };
  const weeks = plan.weeksData
    .map((w) => {
      const col = phaseColor[w.phase] || '#a855f7';
      const sessRows = w.sessions
        .map((s) => {
          const exRows = s.exercises
            .map((e) => {
              return `<tr><td>${escHtml(e.name)}</td><td>${combatSetsCell(e)}</td><td>${e.weight}кг</td><td>RIR${e.rir}</td><td>${escHtml(e.tempo || '')}</td><td>${e.restSeconds || ''}с</td><td style="font-size:10px;">${escHtml(combatCue(e) || '')}</td><td>${escHtml(combatStatus(e) || '')}</td></tr>`;
            })
            .join('');
          // G5: разминка сессии — между заголовком дня и таблицей упражнений,
          // текстом (без контролов), из того же блока, что и на экране.
          const warm = formatCombatWarmup(s.warmup);
          return `<h4>День ${s.day} · ${escHtml(cbSessionTagName(s.sessionTag))} · ${escHtml(s.character)} · ${s.durationMin || ''} мин</h4>${warm ? `<p style="font-size:11px;margin:2px 0 6px;color:#374151">${escHtml(warm.text)}</p>` : ''}<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:11px"><tr><th>Упражнение</th><th>Сеты×Повт</th><th>Вес</th><th>RIR</th><th>Темп</th><th>Отдых</th><th>Техника</th><th>Комментарий</th></tr>${exRows}</table>`;
        })
        .join('');
      const bg = col + '14';
      return `<div style="background:${bg};border-left:4px solid ${col};padding:8px;margin:8px 0;border-radius:6px"><h3 style="margin:0 0 6px;color:${col}">Неделя ${w.week} · ${escHtml(cbAnnualPhaseName(w.phase))}${w.deload ? ' · делод' : ''}${(w as any).taper ? ' · тапер' : ''}${(w as any).postFight ? ' · пост-бой' : ''} · ${ruCount(w.totalSets || 0, RU_SETS)}${(w as any).totalTonnage ? ` · ${((w as any).totalTonnage / 1000).toFixed(1)}т` : ''}</h3>${sessRows}</div>`;
    })
    .join('<hr/>');
  const cond = (plan as any).conditioning
    ? (() => {
        const c = (plan as any).conditioning as { weeks: number; sessions: any[][] };
        const rows = c.sessions
          .map(
            (week: any[], wi: number) =>
              `<tr><td>Нед ${wi + 1}</td><td>${
                week.length
                  ? week
                      .map((s: any) => {
                        const fight = formatCombatFightSimLine(s.fightSim);
                        return `${escHtml(s.modality)} ${s.durationMin}′ ${escHtml(s.intervals || '')}${s.hrZone ? ` · ${escHtml(s.hrZone)}` : ''}${fight ? `<br/><b>${escHtml(fight)}</b>` : ''}`;
                      })
                      .join('<br/>')
                  : '— внезал покрывает'
              }</td></tr>`,
          )
          .join('');
        const fightNote = c.sessions
          .flatMap((week) => week || [])
          .map((s: any) => s?.fightSim?.note)
          .find((n: any): n is string => typeof n === 'string' && n.length > 0);
        const fightNoteHtml = fightNote
          ? `<p style="font-size:10px;color:#6b7280;margin:4px 0 0">${escHtml(fightNote)}</p>`
          : '';
        return `<h3>Кондиция (3 системы)</h3><table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:11px"><tr><th>Неделя</th><th>Сессии</th></tr>${rows}</table>${fightNoteHtml}`;
      })()
    : '';
  const sparr = (plan.inputSnapshot as any)?.sparringLoad
    ? `<p><b>Спарринг:</b> жёсткий ${(plan.inputSnapshot as any).sparringLoad.hardSparSessions}× RPE 8.5 / технический ${(plan.inputSnapshot as any).sparringLoad.techSparSessions}× RPE 5.5 / борьба ${(plan.inputSnapshot as any).sparringLoad.wrestlingSessions}× RPE 7.5 — Collins шея +0.45кг=−5% сотряс</p>`
    : '';
  const wcSnap = (plan.inputSnapshot as any)?.weightCutProtocol;
  // PRO-7: сводки PRO-6 (ударная нагрузка, безударный режим, раскладка КБЖУ)
  // раньше жили только на экране — распечатанный план их не нёс.
  const impact = plan.impactLoad
    ? `<p><b>Ударная нагрузка:</b> ударных сетов ${plan.impactLoad.jumpSets} (прыжки ${plan.impactLoad.plyoSets}) за цикл · hard spar ${plan.impactLoad.hardSparSessions}/нед из входа · без порога (валидированной кумулятивной метрики нет)</p>`
    : '';
  const highImpactLeft = (plan.weeksData || []).some((w) =>
    (w.sessions || []).some((sess) =>
      (sess.exercises || []).some((ex) => (HIGH_IMPACT_IDS as readonly string[]).includes(ex.id)),
    ),
  );
  const lowImpact =
    (plan.inputSnapshot as any)?.lowImpactMode === true
      ? highImpactLeft
        ? `<p style="color:#b45309">⚠️ Режим «меньше ударной нагрузки»: в плане остались ударные упражнения — проверьте замену</p>`
        : `<p style="color:#b45309">⚠️ Режим «меньше ударной нагрузки»: прыжковое плио и слэм не назначены</p>`
      : '';
  const meal = buildMealScheduleHtml(plan);
  const wcut = wcSnap
    ? `<p><b>Весогонка ISSN 2025:</b> ${wcSnap.targetLossKg}кг · ${wcSnap.weighInType === 'same_day_2h' ? 'взвешивание в день' : 'взвешивание за 24ч'} · вода ${CB_RU_MODE[wcSnap.waterMode] || escHtml(wcSnap.waterMode)} · Na ${CB_RU_MODE[wcSnap.sodiumMode] || escHtml(wcSnap.sodiumMode)} · угли ${CB_RU_MODE[wcSnap.carbMode] || escHtml(wcSnap.carbMode)} · ORS ${wcSnap.orsSodiumMmolPerDl || 65} mmol/дл · волокно ${wcSnap.fiberGPerDay || 10}г${wcSnap.confirmedManipulation ? ' · подтверждено' : ''}<br/><i style="font-size:10px;color:#6b7280">Post: ORS 1-1.5л/ч 50-90 mmol → ≤60г/ч углей → 8-12г/кг (сильная) / 4-7г/кг (умеренная) за 24ч · 125-150% жидкости · жиры исключить 6ч</i></p>`
    : '';
  const fstyle = (plan.inputSnapshot as any)?.fightStyle
    ? `<p><b>Стиль:</b> ${escHtml(CB_RU_STYLE[(plan.inputSnapshot as any).fightStyle] || (plan.inputSnapshot as any).fightStyle)} · ${(plan.inputSnapshot as any).fightStyle === 'striker' ? 'ударник: ротация+плио (удар)' : (plan.inputSnapshot as any).fightStyle === 'grappler' ? 'борец: шея/хват+унилатераль (клинч/партер)' : 'гибрид: баланс'}</p>`
    : '';
  const axial = (plan.inputSnapshot as any)?.avoidAxialLoad
    ? `<p style="color:#b45309">⚠ Избегать осевой нагрузки (грыжа/перегруз) — осевые заменены</p>`
    : '';
  const fight = buildFightWeekTemplateHtml(
    (plan.inputSnapshot as any)?.fightDate || null,
    wcSnap?.weighInType || null,
    {
      lossKg: wcSnap?.targetLossKg ?? (plan.inputSnapshot as any)?.weightCutKg,
      bodyweightKg: (plan.inputSnapshot as any)?.bodyweightKg ?? (plan.inputSnapshot as any)?.bodyweight,
    },
  );
  const rationale = plan.rationale.map((r) => `<li>${escHtml(r)}</li>`).join('');
  const warns = (plan.validation?.warnings || []).map((w) => `<li style="color:#b45309">${escHtml(w)}</li>`).join('');
  const errs = (plan.validation?.errors || [])
    .map((e) => `<li style="color:#b91c1c"><b>⛔ ${escHtml(e)}</b></li>`)
    .join('');
  // Gantt + heatmap по неделям
  const ganttSegs = plan.weeksData
    .map((w) => {
      const col = phaseColor[w.phase] || '#a855f7';
      const tip = `Нед ${w.week} ${escHtml(cbAnnualPhaseName(w.phase))} ${w.deload ? 'делод' : (w as any).taper ? 'тапер' : ''}${(w as any).postFight ? ' пост-бой' : ''} ${ruCount(w.totalSets || 0, RU_SETS)}`;
      return `<div title="${tip}" style="flex:1;background:${col};display:flex;align-items:center;justify-content:center;color:#fff;font-size:7px;font-weight:700;border-right:0.5px solid #fff;min-width:8px">${w.week}</div>`;
    })
    .join('');
  const gantt = `<div style="display:flex;height:14px;border-radius:6px;overflow:hidden;border:0.5px solid #e5e7eb;margin:8px 0 4px">${ganttSegs}</div><div style="display:flex;justify-content:space-between;font-size:8px;color:#6b7280"><span>Нед 1</span><span>Нед ${plan.weeks}</span></div>`;
  const hash = `cb-${plan.discipline}-${plan.weeks}w-${plan.patternId}-${plan.weeksData.map((w) => w.phase[0]).join('')}`;
  // C-P2-4: происхождение программы и сводка «Почему так» в печати (additive).
  const src = plan.source;
  const sourceParts: string[] = [];
  if (src) {
    const templateName = typeof src.templateName === 'string' ? src.templateName.trim() : '';
    const templateId = typeof src.templateId === 'string' ? src.templateId.trim() : '';
    const author = typeof src.author === 'string' ? src.author.trim() : '';
    const kindLabel =
      src.kind === 'ready_template' ? 'готовая программа' : src.kind === 'data' ? 'генерация по данным' : '';
    const modeLabel =
      src.mode === 'faithful' ? 'точно по шаблону' : src.mode === 'adapted' ? 'адаптировано под атлета' : '';
    const notes = Array.isArray(src.notes)
      ? src.notes.map((n) => (typeof n === 'string' ? n.trim() : '')).filter(Boolean)
      : [];
    if (templateName) sourceParts.push(`<b>Шаблон:</b> ${escHtml(templateName)}`);
    if (templateId) sourceParts.push(`id: ${escHtml(templateId)}`);
    if (author) sourceParts.push(`автор: ${escHtml(author)}`);
    if (kindLabel) sourceParts.push(`вид: ${escHtml(kindLabel)}`);
    if (modeLabel) sourceParts.push(`режим: ${escHtml(modeLabel)}`);
    if (notes.length) sourceParts.push(`заметки: ${escHtml(notes.join('; '))}`);
  }
  const sourceBlock = sourceParts.length
    ? `<h3>Источник программы</h3><p style="font-size:11px;line-height:1.45;">${sourceParts.join(' · ')}</p>`
    : '';
  const whySummary = combatExplanationSummary(plan);
  const whyBlock = whySummary
    ? `<h3>Почему так (пояснения)</h3><pre style="white-space:pre-wrap;font-size:10px;line-height:1.45;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:8px;margin:6px 0;">${escHtml(whySummary)}</pre>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Единоборства ${escHtml(cbDisciplineName(plan.discipline))} ${plan.weeks}нед ${escHtml(plan.patternId)}</title><style>body{font-family:Inter,Arial,sans-serif;padding:16px;color:#111}h2{margin:0}h3{margin:12px 0 6px}table th{background:#f3f4f6} @media print{body{padding:8px}}</style></head><body><h2>Единоборства: ${escHtml(cbDisciplineName(plan.discipline))} · ${escHtml(CB_RU_GOAL[plan.goal] || plan.goal)} · ${escHtml(CB_RU_LEVEL[plan.level] || plan.level)} · ${plan.weeks}нед · ${escHtml(plan.patternId)}</h2>${gantt}<p>Модель ${escHtml(CB_RU_MODEL[(plan.inputSnapshot as any)?.periodizationModel] || (plan.inputSnapshot as any)?.periodizationModel || 'ATR 5/3/2')} · DUP ${escHtml(CB_RU_DUP[(plan.inputSnapshot as any)?.dupMode] || (plan.inputSnapshot as any)?.dupMode || 'выкл')} · ${(plan.inputSnapshot as any)?.fightDate ? `бой ${(plan.inputSnapshot as any).fightDate} тапер ${(plan.inputSnapshot as any)?.taperWeeks || 1}нед` : ''}</p>${sparr}${impact}${lowImpact}${wcut}${meal}${fight}${fstyle}${axial}${sourceBlock}${weeks}${cond}<h3>Обоснование</h3><ul>${rationale}</ul>${errs ? `<h3>Ошибки (сборка заблокирована)</h3><ul>${errs}</ul>` : ''}${warns ? `<h3>Предупреждения</h3><ul>${warns}</ul>` : ''}${whyBlock}<div style="margin-top:12px;padding:8px 10px;background:#f3f4f6;border-radius:6px;font-size:10px;color:#6b7280">hash: ${escHtml(hash)} · #combat-plan · Ctrl+P → PDF</div></body></html>`;
}

/**
 * P7/PRO-4: fight-week 14–10 / 9–5 / 4–1 (Lau 2025, 369MMAFIT 2026) + чек-лист боя.
 * Тонкая обёртка: все дни/регидратация/чек-лист приходят из
 * combat-fight-week.engine (единый источник с экраном). Чистый, XSS-safe.
 */
export function buildFightWeekTemplateHtml(
  fightDate: string | null | undefined,
  weighInType: string | null | undefined,
  opts?: { lossKg?: number | null; bodyweightKg?: number | null },
): string {
  const p = buildFightWeekProtocol({
    fightDate: fightDate ?? null,
    weighInType:
      weighInType === 'same_day_2h' ? 'same_day_2h' : weighInType === 'day_before_24h' ? 'day_before_24h' : null,
    lossKg: opts?.lossKg ?? null,
    bodyweightKg: opts?.bodyweightKg ?? null,
  });
  if (!p.days.length || !p.fightDate) return '';
  const sameDay = p.weighInType === 'same_day_2h';
  const dayRows = p.days
    .map((d) => {
      const details = [d.sc, d.sparring, d.nutrition]
        .filter((s) => s && s !== '—')
        .map(escHtml)
        .join(' · ');
      return `<li><b>${escHtml(d.date || '')} · Д-${d.daysToFight} · ${escHtml(d.title)}</b>${details ? `: ${details}` : ''}</li>`;
    })
    .join('');
  const rehydr = p.rehydration.length
    ? `<div style="font-size:11px;margin-top:6px"><b>Регидратация:</b><ul style="margin:4px 0 0;padding-left:18px">` +
      p.rehydration
        .map((r) => `<li><b>${escHtml(r.stage)}</b> · ${escHtml(r.fluids)} · ${escHtml(r.carbs)}</li>`)
        .join('') +
      `</ul></div>`
    : '';
  const checklist = Array.from(new Set(p.days.flatMap((d) => d.checklist)));
  return (
    `<div style="background:#fef3c7;border-left:4px solid #f59e0b;padding:8px;margin:8px 0;border-radius:6px">` +
    `<h3 style="margin:0 0 6px">🏁 Fight week — бой ${escHtml(p.fightDate)}${sameDay ? ' · взвешивание в день' : ''}</h3>` +
    `<ul style="font-size:11px;margin:0;padding-left:18px">${dayRows}</ul>` +
    rehydr +
    `<p style="font-size:10px;color:#6b7280;margin:6px 0 0">Чек-лист: ${checklist.map((c) => `☐ ${escHtml(c)}`).join(' ')}</p>` +
    `<p style="font-size:10px;color:#6b7280;margin:4px 0 0">${escHtml(p.source)}</p>` +
    `</div>`
  );
}

export function buildCombatCsv(plan: CombatPlan): string {
  const header = [
    'week',
    'phase',
    'day',
    'sessionTag',
    'character',
    'exercise',
    'sets',
    'reps',
    'weight',
    'rir',
    'tempo',
    'rest',
    'comment',
    'technique',
  ]
    .map(escCsv)
    .join(',');
  const rows = plan.weeksData.flatMap((w) =>
    w.sessions.flatMap((s) =>
      s.exercises.map((e) =>
        [
          w.week,
          cbAnnualPhaseName(w.phase),
          s.day,
          cbSessionTagName(s.sessionTag),
          s.character,
          e.name,
          e.sets,
          e.reps,
          e.weight,
          e.rir,
          e.tempo || '',
          e.restSeconds || '',
          combatStatus(e) || '',
          combatCue(e) || '',
        ]
          .map(escCsv)
          .join(','),
      ),
    ),
  );
  const extraRows: string[] = [];
  // C-P2-4: источник программы и сводка «Почему так» — отдельными секциями после таблицы.
  if (plan.source) {
    const src = plan.source;
    const templateName = typeof src.templateName === 'string' ? src.templateName.trim() : '';
    const templateId = typeof src.templateId === 'string' ? src.templateId.trim() : '';
    const author = typeof src.author === 'string' ? src.author.trim() : '';
    const kind = typeof src.kind === 'string' ? src.kind.trim() : '';
    const mode = typeof src.mode === 'string' ? src.mode.trim() : '';
    const notes = Array.isArray(src.notes)
      ? src.notes.map((n) => (typeof n === 'string' ? n.trim() : '')).filter(Boolean)
      : [];
    const parts = [
      templateName ? `Шаблон: ${templateName}` : '',
      templateId ? `id: ${templateId}` : '',
      author ? `автор: ${author}` : '',
      kind === 'ready_template' ? 'вид: готовая программа' : kind === 'data' ? 'вид: генерация по данным' : '',
      mode === 'faithful' ? 'режим: точно по шаблону' : mode === 'adapted' ? 'режим: адаптировано под атлета' : '',
      notes.length ? `заметки: ${notes.join('; ')}` : '',
    ].filter(Boolean);
    if (parts.length) extraRows.push(['# Источник программы', parts.join(' · ')].map(escCsv).join(','));
  }
  const whySummary = combatExplanationSummary(plan);
  if (whySummary) {
    extraRows.push(['# Почему так (пояснения)', ''].map(escCsv).join(','));
    for (const line of whySummary.split('\n')) {
      const clean = line.replace(/\r$/, '');
      if (clean.trim()) extraRows.push(['', clean].map(escCsv).join(','));
    }
  }
  return [header, ...rows, ...extraRows].join('\n');
}

/** CSV через единый АПК-слой: native — Documents+Share, web — прежний blob. */
export async function downloadCombatCsv(plan: CombatPlan): Promise<boolean> {
  const outcome = await saveCsvApk(`combat-${plan.discipline}-${plan.weeks}w.csv`, buildCombatCsv(plan));
  return outcome !== 'failed';
}

/** ICS через единый АПК-слой; BOM для .ics снимает сам saveTextFileApk (RFC 5545). */
export async function downloadCombatIcs(plan: CombatPlan, startDate?: string | null): Promise<boolean> {
  const outcome = await saveTextFileApk(
    `combat-plan-${plan.discipline}-${plan.weeks}w.ics`,
    buildCombatPlanIcs(plan, startDate),
    'text/calendar',
  );
  return outcome !== 'failed';
}

/** Печать/PDF через единый АПК-слой; на native — .html + Share, fallback-текст — отчёт. */
export async function printCombatPlan(plan: CombatPlan): Promise<boolean> {
  const outcome = await printHtmlApk(
    buildCombatPrintHtml(plan),
    `combat-plan-${plan.discipline}-${plan.weeks}w.html`,
    buildCombatReport(plan),
  );
  return outcome !== 'failed';
}

/** G12: бейджи недели для карточки сессии — только существующие поля (нет
 *  поля — нет строки), без выдуманных статусов. */
function combatSessionWeekBadges(wk: CombatWeek): string[] {
  return [
    wk.deload ? 'делод' : '',
    wk.taper ? 'тапер' : '',
    wk.postFight ? 'пост-бой' : '',
    wk.inSeason ? 'в сезоне' : '',
  ].filter(Boolean);
}

/** P2-5: QR-блок карточки дня — PNG data URL (строго image/png;base64) + подпись. */
export interface CombatPrintQr {
  dataUrl: string;
  payload: string;
}

/** P2-5: QR-блок для печатной карточки; небезопасный/не-PNG dataUrl не вставляется. */
function buildSessionQrBlock(qr?: CombatPrintQr): string {
  const dataUrl = qr ? String(qr.dataUrl || '') : '';
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) return '';
  const payload = qr ? String(qr.payload || '').trim() : '';
  return `<div data-cb-qr style="margin-top:10px;display:flex;gap:10px;align-items:center"><img src="${dataUrl}" width="110" height="110" alt="QR" style="image-rendering:pixelated"/><div style="font-size:10px;color:#374151;max-width:420px"><b>QR карточки дня</b><br/>${escHtml(payload)}</div></div>`;
}

/**
 * G12: карточка ОДНОЙ сессии для печати/PDF — заголовок дня, разминка (G5),
 * таблица тех же колонок, что у плана, каждый рабочий сет — своей строкой
 * (`combatSetLines`). Неделя/день адресуются числами плана; нет такой сессии —
 * null, пустую карточку не печатаем. P2-5: опциональный QR-блок (PNG + текст).
 */
export function buildCombatSessionPrintHtml(
  plan: CombatPlan,
  week: number,
  day: number,
  qr?: CombatPrintQr,
): string | null {
  const wk = (plan?.weeksData || []).find((w) => Number(w.week) === Number(week));
  const sess = (wk?.sessions || []).find((s) => Number(s.day) === Number(day));
  if (!wk || !sess) return null;
  const headParts = [`День ${sess.day}`];
  if (sess.sessionTag) headParts.push(cbSessionTagName(sess.sessionTag));
  if (sess.character) headParts.push(sess.character);
  if (sess.durationMin != null && Number.isFinite(Number(sess.durationMin))) headParts.push(`${sess.durationMin} мин`);
  const badges = combatSessionWeekBadges(wk);
  const weekLine = `Неделя ${wk.week}${badges.length ? ` · ${badges.join(' · ')}` : ''}`;
  const warm = formatCombatWarmup(sess.warmup);
  const exRows = (sess.exercises || [])
    .map((e) => {
      const w = Number(e.weight);
      const rir = Number(e.rir);
      return `<tr><td>${escHtml(e.name)}</td><td>${combatSetsCell(e)}</td><td>${Number.isFinite(w) ? `${w}кг` : ''}</td><td>${Number.isFinite(rir) ? `RIR${e.rir}` : ''}</td><td>${escHtml(e.tempo || '')}</td><td>${e.restSeconds ? `${e.restSeconds}с` : ''}</td><td style="font-size:10px;">${escHtml(combatCue(e) || '')}</td><td>${escHtml(combatStatus(e) || '')}</td></tr>`;
    })
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Единоборства ${escHtml(cbDisciplineName(plan.discipline))} · ${escHtml(headParts[0])}</title><style>body{font-family:Inter,Arial,sans-serif;padding:16px;color:#111}h2{margin:0 0 4px}h3{margin:12px 0 6px}table th{background:#f3f4f6}@media print{body{padding:8px}}</style></head><body><h2>${escHtml(headParts.join(' · '))}</h2><p style="font-size:11px;color:#6b7280;margin:0 0 8px">${escHtml(weekLine)}</p>${warm ? `<p style="font-size:11px;margin:2px 0 8px;color:#374151"><b>${escHtml(warm.text)}</b></p>` : ''}<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:11px"><tr><th>Упражнение</th><th>Сеты×Повт</th><th>Вес</th><th>RIR</th><th>Темп</th><th>Отдых</th><th>Техника</th><th>Комментарий</th></tr>${exRows}</table>${buildSessionQrBlock(qr)}<p style="font-size:10px;color:#6b7280;margin:8px 0 0">#combat-session · ${escHtml(cbDisciplineName(plan.discipline))} · нед ${wk.week} дн ${sess.day}</p></body></html>`;
}

/** G12: plain-text fallback карточки сессии — без HTML, если печать/попап недоступны. */
function buildCombatSessionFallbackText(plan: CombatPlan, week: number, day: number): string {
  const wk = (plan?.weeksData || []).find((w) => Number(w.week) === Number(week));
  const sess = (wk?.sessions || []).find((s) => Number(s.day) === Number(day));
  if (!wk || !sess) return '';
  const badges = combatSessionWeekBadges(wk);
  const lines: string[] = [
    `Единоборства: ${cbDisciplineName(plan.discipline)} · неделя ${wk.week} · день ${sess.day} · ${cbSessionTagName(sess.sessionTag)} · ${sess.character}${sess.durationMin != null ? ` · ${sess.durationMin} мин` : ''}`,
  ];
  if (badges.length) lines.push(`Неделя ${wk.week}: ${badges.join(' · ')}`);
  const warm = formatCombatWarmup(sess.warmup);
  if (warm) lines.push(warm.text);
  for (const e of sess.exercises || []) {
    const w = Number(e.weight);
    const rir = Number(e.rir);
    const meta = [
      Number.isFinite(w) ? `${w}кг` : '',
      Number.isFinite(rir) ? `RIR${rir}` : '',
      e.restSeconds ? `отдых ${e.restSeconds}с` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    lines.push(`${e.name}: ${combatSetLines(e).join('; ')}${meta ? ` · ${meta}` : ''}`);
  }
  return lines.join('\n');
}

/** G12: печать ровно этой сессии через единый АПК-слой; boolean как printCombatPlan.
 *  P2-5: опциональный QR (PNG + подпись) добавляется в HTML карточки дня. */
export async function printCombatSessionPlan(
  plan: CombatPlan,
  week: number,
  day: number,
  qr?: CombatPrintQr,
): Promise<boolean> {
  const html = buildCombatSessionPrintHtml(plan, week, day, qr);
  if (!html) return false;
  const outcome = await printHtmlApk(
    html,
    `combat-session-${plan.discipline}-w${week}d${day}.html`,
    buildCombatSessionFallbackText(plan, week, day) || undefined,
  );
  return outcome !== 'failed';
}

export function buildCombatPlanIcs(plan: CombatPlan, startDate?: string | null): string {
  const start = startDate ? new Date(startDate) : new Date();
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const escIcs = (s: string) => s.replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//Combat Plan//RU',
    'CALSCALE:GREGORIAN',
  ];
  for (const w of plan.weeksData) {
    for (const s of w.sessions) {
      const dayOffset = (w.week - 1) * 7 + (s.day - 1);
      const d = new Date(start.getTime() + dayOffset * 86400000);
      const dur = (s as any).durationMin || (s.sessionTag === 'full_conditioning' ? 60 : 90);
      const e = new Date(d.getTime() + dur * 60000);
      lines.push(
        'BEGIN:VEVENT',
        `UID:cb-${plan.id}-w${w.week}d${s.day}@bodybuild`,
        `DTSTAMP:${fmt(new Date())}`,
        `DTSTART:${fmt(d)}`,
        `DTEND:${fmt(e)}`,
        `SUMMARY:${escIcs(
          `${cbAnnualPhaseName(w.phase)} ${cbSessionTagName(s.sessionTag)} ${s.character} — ${s.exercises
            .map((x) => x.name)
            .slice(0, 3)
            .join(', ')}`,
        )}`,
        `DESCRIPTION:${escIcs(s.exercises.map((x) => `${x.name} ${x.sets}×${x.reps} ${x.weight}кг RIR${x.rir}`).join('\\n'))}`,
        'END:VEVENT',
      );
    }
  }
  // P7: события боя и взвешивания (day_before → взвешивание за день, same_day → в день боя)
  try {
    const snap: any = (plan as any).inputSnapshot || {};
    if (typeof snap.fightDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(snap.fightDate)) {
      const fight = new Date(snap.fightDate);
      const fightEnd = new Date(fight.getTime() + 86400000);
      lines.push(
        'BEGIN:VEVENT',
        `UID:cb-${plan.id}-fight@bodybuild`,
        `DTSTAMP:${fmt(new Date())}`,
        `DTSTART:${fmt(fight)}`,
        `DTEND:${fmt(fightEnd)}`,
        `SUMMARY:${escIcs(`Бой (${cbDisciplineName(plan.discipline)})`)}`,
        `DESCRIPTION:${escIcs('Fight week шаблон: дни 14–10 S&C 50%, 9–5 technical only, 4–1 без S&C')}`,
        'END:VEVENT',
      );
      if (snap.weightCutProtocol && snap.weightCutKg > 0) {
        const sameDay = snap.weightCutProtocol.weighInType === 'same_day_2h';
        const weigh = sameDay ? fight : new Date(fight.getTime() - 86400000);
        const weighEnd = new Date(weigh.getTime() + 86400000);
        lines.push(
          'BEGIN:VEVENT',
          `UID:cb-${plan.id}-weighin@bodybuild`,
          `DTSTAMP:${fmt(new Date())}`,
          `DTSTART:${fmt(weigh)}`,
          `DTEND:${fmt(weighEnd)}`,
          `SUMMARY:${escIcs(`Взвешивание −${snap.weightCutKg}кг`)}`,
          `DESCRIPTION:${escIcs(sameDay ? 'Same-day: 0.5–1л ORS + 30–40г углей' : 'ORS 1–1.5л/ч → ≤60г/ч углей → 8–12г/кг за 24ч')}`,
          'END:VEVENT',
        );
      }
    }
  } catch {
    /* no-op */
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
