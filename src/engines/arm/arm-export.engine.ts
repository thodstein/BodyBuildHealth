/**
 * arm-export.engine.ts — экспорт арм-плана (print / ics), как bb-export / pl-export.
 */
import {
  ARM_DISCIPLINE_LABEL,
  ARM_IMPLEMENT_LABEL,
  ARM_MUSCLE_RU,
  ARM_TECHNIQUE_LABEL,
  type ArmPlan,
} from './arm-types';
import type { ArmProSummary } from './arm-pro-integration.engine';
import { auditArmPlan } from './arm-plan-audit.engine';
import { isIsoDate, parseLocalIsoDate } from '../../core/local-date';
import { icsFoldLine, icsProperty } from '../ics-format';
import { PLATFORM_WR, platformPctUnit } from './arm-platform.engine';
import { armExerciseWhy, type ArmExerciseWhy } from './arm-exercise-why';
import { ARM_EVIDENCE_LEVEL_RU, ARM_METHODOLOGY_PRINCIPLES } from './arm-methodology';
import { ARM_SESSION_TAG_LABEL } from './arm-day-types';
import { COC_RU } from './arm-coc-ladder.engine';
import { WAF_AGE_GROUP_RU } from './arm-waf.engine';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { ARM_PLAN_SCORE_KEYS, ARM_PLAN_SCORE_LABELS, scoreArmPlan } from './arm-plan-score.engine';
import { armExerciseQuality } from './arm-exercise-quality';
import { buildArmRecommendations } from './arm-recommendations.engine';
import { ARM_MATCH_PHASE_RU } from './arm-match-phases.engine';

/** Подпись WR Rolling Thunder из канона PLATFORM_WR: IronMind WR M 130.5 / F 77.2
 *  (Гайдученко 22.09.2012, live 2026-12-19). AUSA W80+ Hafsa Mason 80.0 — классовый
 *  лидерборд, не WR (см. PLATFORM_WR.rolling_thunder.wrRef). */
const RT_WR_TEXT = `M ${PLATFORM_WR.rolling_thunder.maleKg} / F ${PLATFORM_WR.rolling_thunder.femaleKg}`;

// ── Русские подписи пользовательских значений в печати/экспорте ─────────────
// Неизвестные значения остаются как есть (fallback в ruLabel/exportVal).
const EXPORT_DIRECTION_RU: Record<string, string> = {
  to_little: 'к мизинцу',
  to_middle: 'к середине',
  to_thumb: 'к большому',
};
const EXPORT_FINDING_LEVEL_RU: Record<string, string> = { ok: 'норма', warn: 'внимание', critical: 'критично' };
// Единая карта фаз схватки — из движка (волна 21, F3), без локального дубля.
const EXPORT_MATCH_PHASE_RU: Record<string, string> = ARM_MATCH_PHASE_RU;
const EXPORT_BENCH_LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  competitive: 'соревновательный',
  elite: 'элита',
};
const EXPORT_TABLE_KIND_RU: Record<string, string> = { moderate: 'умеренная', heavy: 'тяжёлая', stress: 'стресс' };
const EXPORT_FIT_RU: Record<string, string> = {
  exact: 'точно',
  proposed_extend: 'продлить',
  proposed_shrink: 'ужать',
  strict_skip: 'пропустить',
};
const EXPORT_TAPER_PRESET_RU: Record<string, string> = {
  classic: 'классический',
  tableready_deload: 'стол-делод',
  coc_deload: 'CoC-делод',
  toproll_taper: 'топролл-тейпер',
  none: 'нет',
};
const EXPORT_VALIDATION_STATUS_RU: Record<string, string> = {
  ok: 'ок',
  warning: 'есть предупреждения',
  blocked: 'заблокирован',
  invalid: 'невалиден',
};
const EXPORT_REC_SEVERITY_RU: Record<string, string> = { stop: 'СТОП', warn: 'ВНИМАНИЕ', info: 'ИНФО' };
const EXPORT_REC_SOURCE_RU: Record<string, string> = {
  'arm-plan-score': 'оценка плана',
  'arm-set-feedback': 'обратная связь по сетам',
  'arm-readiness': 'готовность',
  'arm-acwr': 'ACWR',
  'arm-pain-monitor': 'болевой монитор',
  'arm-waf-2026': 'WAF 2026',
  'arm-recommendations': 'рекомендации',
};
const EXPORT_SIDE_RU: Record<string, string> = { left: 'левая', right: 'правая' };

/** Дата старта: date-only — локальная полночь (канон), таймстемп — как есть; без валидной даты — null. */
function parseStartDate(iso?: string): Date | null {
  const raw = String(iso ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    if (!isIsoDate(raw)) return null;
    return parseLocalIsoDate(raw);
  }
  if (raw) {
    const d = new Date(raw);
    if (Number.isFinite(d.getTime())) return d;
  }
  return null;
}

function esc(s: unknown): string {
  return safeString(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** TEXT-значение ICS: CRLF/CR нормализуем в LF (дальше icsProperty экранирует в \\n). */
function icsText(value: unknown): string {
  return safeString(value).replace(/\r\n?/g, '\n');
}

/** «Что / зачем / почему» упражнения: по exerciseId, иначе по имени из каталога ARM. */
function exerciseWhyFor(ex: any): ArmExerciseWhy | null {
  try {
    const id = ex?.exerciseId ? String(ex.exerciseId) : '';
    if (id) {
      const w = armExerciseWhy(id);
      if (w) return w;
    }
    const name = String(ex?.name || '');
    if (name) {
      const cat = (ARM_EXERCISES as any[]).find((e) => e?.name === name);
      if (cat?.id) return armExerciseWhy(String(cat.id));
    }
  } catch {
    /* нет данных — блок why не рисуется */
  }
  return null;
}

export function armPlanExportBlockReasons(plan: Pick<ArmPlan, 'validation'>): string[] {
  // 18.12.2026 (reviewer wave 12): safeString — злой toString/объект в битом
  // validation.blocked/errors не должен ронять гейт (иначе UI ловил исключение и
  // ошибочно считал план экспортируемым).
  const validation = (plan as any)?.validation;
  const reasons = Array.isArray(validation?.blocked)
    ? validation.blocked.map((line: unknown) => safeString(line).trim()).filter(Boolean)
    : [];
  // MRV-overflow — честное предупреждение, а не запрет экспорта: диагностическая
  // коррекция может осознанно оставить остаток (protectDiagnostic). Блокируем
  // только safety-`blocked[]` и структурные `errors[]` (аудит 2026-12).
  if (Array.isArray(validation?.errors)) {
    for (const line of validation.errors) {
      const s = safeString(line).trim();
      if (s) reasons.push(s);
    }
  }
  return Array.from(new Set(reasons));
}

export function isArmPlanExportBlocked(plan: Pick<ArmPlan, 'validation'>): boolean {
  return armPlanExportBlockReasons(plan).length > 0;
}

export class ArmPlanExportBlockedError extends Error {
  readonly reasons: string[];
  constructor(reasons: string[]) {
    super(`Экспорт арм-плана заблокирован: ${reasons.join('; ')}`);
    this.name = 'ArmPlanExportBlockedError';
    this.reasons = reasons;
  }
}

export function assertArmPlanExportable(plan: Pick<ArmPlan, 'validation'>): void {
  const reasons = armPlanExportBlockReasons(plan);
  if (reasons.length > 0) throw new ArmPlanExportBlockedError(reasons);
}

/**
 * R6: структурированная PRO-сводка тренера в печати (потребитель
 * buildArmProSummary — раньше сводка жила только в движке/тестах).
 * Все пользовательские строки через esc (XSS-safe). Без сводки — пусто.
 */
export function buildArmProSummaryHtml(s: ArmProSummary | null | undefined): string {
  if (!s) return '';
  const rows: string[] = [];
  if (s.waf) {
    const wafNotes = [s.waf.weightNote, s.waf.approxNote, s.waf.eligibilityNote].filter(
      (x): x is string => typeof x === 'string' && x.trim().length > 0,
    );
    rows.push(
      `WAF ${esc(exportVal(WAF_AGE_GROUP_RU, s.waf.ageGroup))} · кат. ${esc(s.waf.weightClass)} кг · зачётов ${esc(s.waf.entries)} — ${esc(s.waf.weighInNote)}${
        wafNotes.length ? ` · ${wafNotes.map((n) => esc(n)).join(' · ')}` : ''
      }`,
    );
  }
  if (s.bilateral)
    rows.push(
      `L/R: асимметрия ${esc(s.bilateral.asymmetryPct)}% (слабая ${esc(exportVal(EXPORT_SIDE_RU, s.bilateral.weakArm))} ${esc(s.bilateral.weakSets)}/${esc(s.bilateral.strongSets)})`,
    );
  if (s.cut) rows.push(`Сгонка: ${esc(s.cut.note)}`);
  if (s.cycle)
    rows.push(
      `Цикл: ${esc(s.cycle.name)} (${esc(s.cycle.weeks)} нед, подгонка ${esc(exportVal(EXPORT_FIT_RU, s.cycle.fit))}, тейпер ${esc(exportVal(EXPORT_TAPER_PRESET_RU, s.cycle.taperPreset))})`,
    );
  if (s.medley)
    rows.push(`Медли: ${esc(s.medley.name)} — лучшие ${esc(s.medley.best.join(' + '))} = ${esc(s.medley.total)}`);
  if (s.coc)
    rows.push(
      `CoC: рабочая ${esc(exportVal(COC_RU, s.coc.working))}${s.coc.challenge ? ` → челлендж ${esc(exportVal(COC_RU, s.coc.challenge))}` : ''}`,
    );
  if (s.regimen) rows.push(`Режим: ${s.regimen.lines.map(esc).join(' · ')}`);
  if (s.supermatch) rows.push(`Суперматч: ${esc(s.supermatch.rounds)} раундов, TUT ${esc(s.supermatch.tutSec)}с`);
  if (s.sparring)
    rows.push(`Спарринг ${esc(s.sparring.intensityPct)}%: ${s.sparring.allowed ? 'допущен' : 'ЗАПРЕЩЁН'}`);
  if (s.attempts)
    rows.push(
      `Помост ${esc(exportVal(ARM_IMPLEMENT_LABEL, s.attempts.implement))}: ${esc(s.attempts.attempts.join(' / '))} (${esc(s.attempts.wrPct)}${platformPctUnit(s.attempts.implement)})`,
    );
  if (s.autoreg) rows.push(`Авторегуляция: объём ×${esc(s.autoreg.volumeMult)}, RIR+${esc(s.autoreg.rirShift)}`);
  if (rows.length === 0) return '';
  return `<div class="pro"><h3>📋 PRO-сводка тренера</h3><div class="pro-rows">${rows.map((r) => `<div>• ${r}</div>`).join('')}</div></div>`;
}

export function buildArmPrintHtml(
  plan: ArmPlan,
  diagnostics?: {
    findings?: Array<{ level: string; text: string }>;
    humerusWarnings?: string[];
    balanceWarnings?: string[];
    asymmetryPct?: number;
    benchLevel?: string;
    fatigue?: string;
    trend?: string;
    info?: string[];
    movement?: {
      matchPhase?: string | null;
      startNote?: string | null;
      vectorNote?: string | null;
      foulNote?: string | null;
      tableStrengthNote?: string | null;
      humerusDangerNote?: string | null;
    } | null;
    armliftMovement?: string[] | null;
  },
  proSummary?: ArmProSummary | null,
): string {
  assertArmPlanExportable(plan);
  const p: any = plan && typeof plan === 'object' ? plan : {};
  const phaseColor: Record<string, string> = {
    accumulation: '#22c55e',
    intensification: '#f59e0b',
    deload: '#60a5fa',
    peaking: '#ef4444',
  };
  const phaseRu: Record<string, string> = {
    accumulation: 'накопление',
    intensification: 'интенсификация',
    deload: 'делод',
    peaking: 'пик',
  };
  const weeks = (Array.isArray(p?.weeks) ? p.weeks : []).filter((wk: any) => wk && typeof wk === 'object');
  const pattern: any = p?.pattern && typeof p.pattern === 'object' ? p.pattern : {};
  const sessionsOf = (wk: any): any[] =>
    (Array.isArray(wk?.sessions) ? wk.sessions : []).filter((s: any) => s && typeof s === 'object');
  const exercisesOf = (sess: any): any[] =>
    (Array.isArray(sess?.exercises) ? sess.exercises : []).filter((e: any) => e && typeof e === 'object');
  const phaseBg = (phase: unknown) => ruLabel(phaseColor, phase, '#94a3b8');
  const gantt = `<div class="gantt"><div style="display:flex;gap:3px">${weeks.map((wk: any) => `<div style="flex:1;height:22px;background:${phaseBg(wk.phase)};border-radius:6px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:800" title="${esc(wk.block || '')}${wk.peak ? ` · старт ${esc(wk.peak.priority)}` : ''}">${wk.peak ? '🏁' : ''}${esc(wk.week)}</div>`).join('')}</div><div class="legend"><span><i style="background:#22c55e"></i>накопление</span><span><i style="background:#f59e0b"></i>интенсификация</span><span><i style="background:#ef4444"></i>пик</span><span><i style="background:#60a5fa"></i>делод</span></div></div>`;
  const weekSets = (wk: any) =>
    sessionsOf(wk).reduce(
      (a: number, s: any) => a + exercisesOf(s).reduce((x: number, e: any) => x + (Number(e?.sets) || 0), 0),
      0,
    );
  const sessSets = (sess: any) => exercisesOf(sess).reduce((a: number, e: any) => a + (Number(e?.sets) || 0), 0);
  const exWeight = (ex: any) => {
    const load =
      ex.loadMode === 'bodyweight'
        ? ' · свой вес'
        : ex.loadMode === 'band'
          ? ' · резина'
          : ex.loadMode === 'isometric'
            ? ' · изометрия'
            : ex.loadMode === 'tool'
              ? ' · инструмент'
              : ex.loadMode === 'external'
                ? ' · внешняя нагрузка'
                : '';
    try {
      const w = ex.workSets?.[0]?.weight;
      return Number(w) > 0 ? ` ≈${w} кг${load}` : load || ' · вес не задан';
    } catch {
      return load;
    }
  };
  const rows = weeks
    .map((wk: any) => {
      const sessions = sessionsOf(wk);
      const sessRows = sessions
        .map((sess: any) => {
          const exRows = exercisesOf(sess)
            .map((ex: any) => {
              const wAngle = ex.workingAngle;
              const angle = wAngle
                ? `РУ ${safeString(wAngle.elbowDeg)}° ${exportVal(EXPORT_DIRECTION_RU, wAngle.direction)}`
                : '';
              const hold = ex.holdSeconds ? ` холд ${safeString(ex.holdSeconds)}с` : '';
              const table = ex.isTable ? ' 🖐️' : '';
              const comment = ex.comment ? `<div class="ex-c">💡 ${esc(ex.comment)}</div>` : '';
              const why = exerciseWhyFor(ex);
              const whyTempo = why
                ? Array.from(
                    new Set(
                      [why.tempo, why.stretch, why.peak]
                        .filter((v): v is string => Boolean(v && String(v).trim()))
                        .flatMap((v) =>
                          String(v)
                            .split(' · ')
                            .map((s) => s.trim()),
                        )
                        .filter(Boolean),
                    ),
                  ).join(' · ')
                : '';
              const whyBlock = why
                ? `<div class="ex-why"><b>Что/зачем:</b> ${esc(why.what)} — ${esc(why.why)}</div><div class="ex-c">⚠ Ошибка: ${esc(why.mistakes)}</div>${why.cues?.length ? `<div class="ex-c">🎯 Техника: ${why.cues.map(esc).join(' · ')}</div>` : ''}${whyTempo ? `<div class="ex-c">⏱ Темп/акценты: ${esc(whyTempo)}</div>` : ''}${why.progression ? `<div class="ex-c">📈 ${esc(why.progression)}</div>` : ''}${why.source ? `<div class="ex-c">Источник: ${esc(why.source)}</div>` : ''}`
                : '';
              const warm =
                Array.isArray(ex.warmupSets) && ex.warmupSets.length
                  ? ` · 🔥 ${ex.warmupSets.map((w: any) => `${safeString(w?.load)}×${safeString(w?.reps)}`).join('/')}`
                  : '';
              const repsText = Array.isArray(ex.repsRange)
                ? `${esc(ex.repsRange[0] ?? '—')}-${esc(ex.repsRange[1] ?? '—')}`
                : '—';
              return `<tr><td><b>${esc(ex.name)}</b>${table}${comment}${whyBlock}</td><td>${esc(ARM_MUSCLE_RU[ex.muscle] || ex.muscle)}</td><td class="num">${esc(ex.sets)}×${repsText} RIR${esc(ex.rir)}${esc(hold)}${esc(exWeight(ex))}${esc(warm)}</td><td>${esc(angle)}</td><td class="num">${esc(ex.tempoSpec || '')}</td></tr>`;
            })
            .join('');
          const sessNote = sess.note ? `<div class="note">📝 ${esc(sess.note)}</div>` : '';
          return `<section class="sess"><h4>День ${esc(sess.day)} — ${esc(exportSessionTag(sess.sessionTag))} <span class="chip">${esc(sess.character)}</span> ${sess.tableTime ? '<span class="chip table">🖐️ стол</span>' : ''} <span class="wtot">${esc(sessSets(sess))} сетов</span></h4>${sessNote}<table class="t"><thead><tr><th>Упражнение</th><th>Мышца</th><th>Сеты×Повт</th><th>РУ</th><th>Темп</th></tr></thead><tbody>${exRows}</tbody></table></section>`;
        })
        .join('');
      const blockLine = wk.block ? ` · 🧱 ${esc(wk.block)}` : '';
      const peak = wk.peak && typeof wk.peak === 'object' ? wk.peak : null;
      const peakLine = peak
        ? ` · 🏁 старт ${esc(peak.priority)}${peak.name ? ` «${esc(peak.name)}»` : ''} (тейпер-окно)`
        : '';
      const wkPhaseRu = ruLabel(phaseRu, wk.phase, safeString(wk.phase));
      // Бейдж «делод» уже в фазе — не дублируем «(делод)» в заголовке недели.
      const deloadTag = wk.deload && wkPhaseRu !== 'делод' ? ' (делод)' : '';
      const taperTag = wk.taper ? ' (тейпер)' : '';
      const weekTag = deloadTag || taperTag;
      return `<section class="week"><h3><span class="ph" style="background:${phaseBg(wk.phase)}">${esc(wkPhaseRu)}</span> Неделя ${esc(wk.week)}${weekTag}${blockLine}${peakLine} <span class="wtot">${esc(weekSets(wk))} сетов · ${esc(sessions.length)} сесс.</span></h3>${wk.note ? `<div class="note">📝 ${esc(wk.note)}</div>` : ''}${sessRows}</section>`;
    })
    .join('');

  // QR-картинка через api.qrserver.com убрана: APK/офлайн её не загружает, а
  // pattern.id/weeks/level уходили на сторонний сервер (аудит 2026-12).
  // Печатаем локальный штамп плана — без сетевого запроса.
  const planLevelRu = ruLabel(ARM_COACH_REPORT_LEVEL_RU, safeString(p.level).toLowerCase(), safeString(p.level));
  const planStamp = `${safeString(pattern.name || pattern.id)} · ${weeks.length} нед · ${planLevelRu}`;
  const diag: any = diagnostics;
  const findings: any[] = Array.isArray(diag?.findings) ? diag.findings : [];
  const jointFindings = findings.length
    ? findings
        .slice(0, 6)
        .filter((f) => f && typeof f === 'object')
        .map(
          (f) =>
            `<div class="f-${esc(f?.level)}">• ${esc(f?.text)} (${esc(exportVal(EXPORT_FINDING_LEVEL_RU, f?.level))})</div>`,
        )
        .join('')
    : '';
  const humerusList: any[] = Array.isArray(diag?.humerusWarnings) ? diag.humerusWarnings : [];
  const humerusBlock = humerusList.length
    ? `<div><b>Humerus:</b> ${humerusList.map((x) => esc(x)).join(' · ')}</div>`
    : '';
  const balanceList: any[] = Array.isArray(diag?.balanceWarnings) ? diag.balanceWarnings : [];
  const balanceBlock = balanceList.length
    ? `<div><b>Баланс:</b> ${balanceList.map((x) => esc(x)).join(' · ')}</div>`
    : '';
  const infoList: any[] = Array.isArray(diag?.info) ? diag.info : [];
  const infoBlock = infoList.length ? `<div class="meta">${infoList.map((x) => esc(x)).join(' · ')}</div>` : '';
  const mv = diagnostics?.movement;
  const mvLines: string[] = [];
  if (mv) {
    if (mv.matchPhase) mvLines.push(`Фаза: ${esc(exportVal(EXPORT_MATCH_PHASE_RU, mv.matchPhase))}`);
    if (mv.startNote) mvLines.push(`Старт: ${esc(mv.startNote)}`);
    if (mv.vectorNote) mvLines.push(`Векторы: ${esc(mv.vectorNote)}`);
    if (mv.tableStrengthNote) mvLines.push(`Сила стола: ${esc(mv.tableStrengthNote)}`);
    if (mv.foulNote) mvLines.push(`Фолы: ${esc(mv.foulNote)}`);
    if (mv.humerusDangerNote) mvLines.push(`⛔ ${esc(mv.humerusDangerNote)}`);
  }
  const mvBlock = mvLines.length ? `<div class="rows"><b>🥋 Движение схватки:</b> ${mvLines.join(' · ')}</div>` : '';
  /** PRO-6 M11: движение армлифтинга из пака (строки уже готовые, только esc). */
  const alm = Array.isArray(diag?.armliftMovement)
    ? diag.armliftMovement.filter((x: unknown) => typeof x === 'string' && x.trim() !== '').slice(0, 8)
    : [];
  const almBlock = alm.length
    ? `<div class="rows"><b>🏋️ Движение армлифтинга:</b> ${alm.map(esc).join(' · ')}</div>`
    : '';
  const diagBlock = diagnostics
    ? `<div class="card"><h3>🔬 Диагностика — сустав/сухожилие (механизм)</h3><div class="rows">${jointFindings || '<div>Нет данных</div>'}${humerusBlock}${balanceBlock}${mvBlock}${almBlock}<div>Асимметрия ${esc(diagnostics.asymmetryPct ?? '—')}% · Bench ${esc(diagnostics.benchLevel ? exportVal(EXPORT_BENCH_LEVEL_RU, diagnostics.benchLevel) : '—')}</div><div>${esc(diagnostics.fatigue || '')} ${esc(diagnostics.trend || '')}</div></div><div class="meta">WR Rolling Thunder ${RT_WR_TEXT} · весовые WAF · каталог ARM · потолок сухожилий 1.2× против мышц 1.7×</div>${infoBlock}</div>`
    : '';
  // Аудит покрытия 12 точек — в шапке печати (паритет с карточкой конструктора).
  let auditChip = '';
  try {
    const a = auditArmPlan(p);
    if (a) {
      const covered = Array.isArray(a.covered) ? a.covered.length : 0;
      auditChip = `<span>🎯 12 точек: ${esc(covered)}/12 (${esc(a.coveragePct)}%)</span>`;
    }
  } catch {
    /* опционально */
  }
  const rationale = Array.isArray(p?.rationale) ? p.rationale : [];
  const planDisciplineChip = exportVal(ARM_DISCIPLINE_LABEL, p.discipline);
  const planTechniqueChip = exportVal(ARM_TECHNIQUE_LABEL, p.technique);
  const header = `<header class="head"><div style="display:flex;align-items:flex-start;gap:16px"><div style="flex:1"><h1>🤝 Арм-план — ${esc(pattern.name)}</h1><div class="chips"><span>${esc(weeks.length)} нед</span><span>${esc(planLevelRu)}</span><span>${esc(planDisciplineChip)}</span><span>${esc(planTechniqueChip)}</span>${auditChip}<span>${new Date().toLocaleDateString('ru-RU')}</span></div><div class="rat">${rationale.map((r: unknown) => esc(r)).join('<br/>')}</div></div><div class="qr"><div>План</div><div>${esc(planStamp)}</div></div></div></header>`;
  const proBlock = buildArmProSummaryHtml(proSummary);
  const methodologyBlock = ARM_METHODOLOGY_PRINCIPLES.length
    ? `<div class="card method"><h3>📚 Методика</h3><div class="rows">${ARM_METHODOLOGY_PRINCIPLES.map(
        (p) =>
          `<div><b>${esc(p.title)}</b> — ${esc(p.text)} <span class="meta">Источник: ${esc(p.source)} · уровень: ${esc(ruLabel(ARM_EVIDENCE_LEVEL_RU, p.level, p.level))}</span></div>`,
      ).join('')}</div></div>`
    : '';
  // ARM-R17: объяснения/источники из плана (без доз; если прикреплены rationale-движком).
  const planExplanationsHtml = (() => {
    const list: any[] = Array.isArray((p as any).explanations) ? (p as any).explanations : [];
    if (!list.length) return '';
    const planScope = list.filter((e) => e && e.scope === 'plan').slice(0, 4);
    const weekScope = list.filter((e) => e && e.scope === 'week').slice(0, 8);
    return `<div class="card method"><h3>🧠 Почему такой план</h3><div class="rows">${planScope
      .map((e) => `<div><b>${esc(e.title || '')}</b> — ${esc(e.summary || '')}</div>`)
      .join(
        '',
      )}${weekScope.map((e) => `<div><b>${esc(e.title || '')}</b> — ${esc(e.summary || '')}</div>`).join('')}</div><div class="meta">Объяснения — тренировочный контекст (практика/эвристика/источники), не медицинская рекомендация.</div></div>`;
  })();
  const css =
    '@page{margin:12mm}body{font-family:system-ui,-apple-system,sans-serif;padding:24px;max-width:960px;margin:0 auto;color:#0f172a;background:#fff}.head h1{margin:0;font-size:24px;letter-spacing:-.5px}.chips{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.chips span{font-size:11px;font-weight:700;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:999px;padding:3px 10px;color:#334155}.rat{font-size:11px;color:#334155;line-height:1.6}.wtot{font-size:10px;font-weight:700;color:#64748b}.qr{text-align:center;font-size:9px;color:#94a3b8}.qr img{border:1px solid #e2e8f0;border-radius:8px}.card{margin:12px 0;padding:12px 14px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc}.card h3{margin:0 0 8px;font-size:14px}.pro{margin:12px 0;padding:12px 14px;border:1px solid #bbf7d0;border-radius:12px;background:#f0fdf4}.pro h3{margin:0 0 8px;font-size:14px;color:#15803d}.pro-rows{font-size:11px;color:#334155;line-height:1.7}.rows{font-size:11px;color:#334155;line-height:1.7}.meta{font-size:10px;color:#64748b;margin-top:6px}.gantt{margin:12px 0}.legend{display:flex;gap:10px;font-size:10px;color:#64748b;margin-top:6px}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px}.week{margin:16px 0;page-break-inside:avoid}.week h3{font-size:15px;margin:0 0 8px;display:flex;align-items:center;gap:8px}.ph{font-size:10px;font-weight:800;color:#fff;border-radius:6px;padding:2px 8px;text-transform:uppercase;letter-spacing:.5px}.note{font-size:10px;color:#334155;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:6px 10px;margin:6px 0}.sess{margin:10px 0;page-break-inside:avoid}.sess h4{font-size:13px;margin:0 0 6px}.chip{font-size:10px;font-weight:700;background:#eef2ff;border:1px solid #c7d2fe;color:#3730a3;border-radius:999px;padding:2px 8px}.chip.table{background:#ecfdf5;border-color:#6ee7b7;color:#065f46}table.t{border-collapse:collapse;width:100%;font-size:11px}table.t thead{display:table-header-group}table.t th{background:#0f172a;color:#fff;text-align:left;padding:7px 9px}table.t th:first-child{border-radius:8px 0 0 0}table.t th:last-child{border-radius:0 8px 0 0}table.t td{border:1px solid #e2e8f0;padding:6px 9px;vertical-align:top}table.t tbody tr:nth-child(even){background:#f8fafc}table.t .num{white-space:nowrap;font-variant-numeric:tabular-nums}.ex-c{font-size:9px;color:#64748b;margin-top:2px}.ex-why{font-size:9px;color:#475569;margin-top:3px;line-height:1.45}.f-critical{color:#dc2626}.f-warn{color:#b45309}.f-ok{color:#16a34a}.foot{margin-top:16px;font-size:10px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:8px}.head{border-bottom:3px solid #0f172a;padding-bottom:12px;margin-bottom:4px}.head h1{background:linear-gradient(135deg,#0f172a,#1e3a5f);-webkit-background-clip:text;background-clip:text}.card{box-shadow:0 1px 3px rgba(15,23,42,.08)}.pro{border-left:4px solid #22c55e}.pro h3{letter-spacing:-.2px}.note{border-left:3px solid #f59e0b}.gantt{padding:10px 12px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc}table.t tbody tr:nth-child(even){background:#f8fafc}table.t tbody tr:hover{background:#eef2ff}@page{margin:12mm}.foot{display:flex;justify-content:space-between;gap:12px}::selection{background:#fde68a}@media print{body{padding:10px}img{max-width:110px}.week,.sess,.card,.pro{break-inside:avoid}.gantt{break-inside:avoid}}';
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Арм-план ${esc(pattern.name)}</title><style>${css}</style></head><body>${header}${proBlock}${planExplanationsHtml}${methodologyBlock}${diagBlock}${gantt}${rows}<p class="foot">Профессиональный блок: РУ/РА/РН, потолок сухожилий 1.2× против мышц 1.7×, защита плечевой кости: боковая ≤3/упр первые 4 нед, >6/нед предупреждение, >9/нед блок, стол ≥50% — Кузнецов VIII, WR Rolling Thunder ${RT_WR_TEXT}, каталог ARM. Печать: откройте диалог печати и выберите «Сохранить как PDF».</p><script>window.onload=()=>window.print()</script></body></html>`;
}

export function buildArmIcs(plan: ArmPlan, startDateIso?: string, annotationLines?: string[]): string {
  assertArmPlanExportable(plan);
  const snap: any =
    (plan as any)?.inputSnapshot && typeof (plan as any).inputSnapshot === 'object' ? (plan as any).inputSnapshot : {};
  const start =
    parseStartDate(startDateIso) || parseStartDate(snap.planStartWeek) || parseStartDate(snap.planStartDate);
  let ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//BodyBuildHealth//ARM//RU\r\n';
  // Без валидной даты старта не выдумываем «сегодня»: отдаём пустой, но
  // валидный и детерминированный календарь (аудит P2-5).
  if (!start) return `${ics}END:VCALENDAR\r\n`;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  // DTSTART — локальная календарная дата (VALUE=DATE, без UTC-сдвига).
  // DTSTAMP — UTC с Z (требование RFC 5545): полночь UTC даты старта, чтобы
  // повторный экспорт был детерминированным.
  const startIcs = `${start.getFullYear()}${pad2(start.getMonth() + 1)}${pad2(start.getDate())}`;
  const dtstamp = `${startIcs}T000000Z`;
  const weeks = (Array.isArray((plan as any)?.weeks) ? (plan as any).weeks : []).filter(
    (wk: any) => wk && typeof wk === 'object',
  );
  for (const wk of weeks) {
    const weekNumRaw = Number((wk as any).week);
    const weekNo = Number.isFinite(weekNumRaw) && weekNumRaw > 0 ? Math.round(weekNumRaw) : 1;
    const sessions = (Array.isArray((wk as any).sessions) ? (wk as any).sessions : []).filter(
      (sess: any) => sess && typeof sess === 'object',
    );
    for (let sIdx = 0; sIdx < sessions.length; sIdx++) {
      const sess = sessions[sIdx];
      // LegsCore-сессия строится с day = длина сплита + 1 (может быть 8) — в
      // недельном календаре прижимаем к последнему дню; UID оставляем исходный.
      const dayIdx = Math.min(7, Math.max(1, Math.round(Number((sess as any).day) || 1)));
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      d.setDate(d.getDate() + (weekNo - 1) * 7 + (dayIdx - 1));
      const dt = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
      const blockTag = (wk as any).block
        ? ` · ${safeString((wk as any).block).replace(/\s*\(\d+[–-]\d+\)\s*$/, '')}`
        : '';
      const peak = (wk as any).peak && typeof (wk as any).peak === 'object' ? (wk as any).peak : null;
      const peakTag = peak ? ` · 🏁 старт ${safeString(peak.priority)}` : '';
      const summary = `Арм Н${weekNo} ${exportSessionTag((sess as any).sessionTag)} ${safeString((sess as any).character)}${blockTag}${peakTag}`;
      const exercises = (Array.isArray((sess as any).exercises) ? (sess as any).exercises : []).filter(
        (e: any) => e && typeof e === 'object',
      );
      const descLines = exercises.map((e: any) => {
        const rr = Array.isArray(e.repsRange) ? e.repsRange : null;
        const reps = rr ? `${safeString(rr[0])}-${safeString(rr[1])}` : '—';
        return `${safeString(e.name)} ${safeString(e.sets)}x${reps}${e.comment ? ` (${safeString(e.comment)})` : ''}`;
      });
      const sessNote = safeString((sess as any).note);
      if (sessNote) descLines.push(`Заметка сессии: ${sessNote}`);
      const wkNote = safeString((wk as any).note);
      if (wkNote) descLines.push(`Неделя: ${wkNote}`);
      if (Array.isArray(annotationLines) && annotationLines.length) {
        const prefix = `Н${weekNo} · сессия ${sIdx + 1} ·`;
        for (const line of annotationLines) {
          const l = safeString(line);
          if (l && l.startsWith(prefix)) descLines.push(`Заметка: ${l}`);
        }
      }
      const desc = descLines.join('\n');
      // UID включает тег сессии: Test и LegsCore могут делить день 7 с рабочей
      // сессией — без тега второе событие перетирало первое в календаре.
      const uidWeek = safeString((wk as any).week).replace(/[^A-Za-z0-9_-]/g, '') || String(weekNo);
      const uidDay = safeString((sess as any).day).replace(/[^A-Za-z0-9_-]/g, '') || String(dayIdx);
      const rawTag = safeString((sess as any).sessionTag).replace(/[^A-Za-z0-9_-]/g, '');
      const uidTag = rawTag ? `-${rawTag}` : `-${sIdx}`;
      ics +=
        [
          'BEGIN:VEVENT',
          icsFoldLine(`UID:arm-${uidWeek}-${uidDay}${uidTag}@bbhealth`),
          `DTSTAMP:${dtstamp}`,
          `DTSTART;VALUE=DATE:${dt}`,
          icsProperty('SUMMARY', icsText(summary)),
          icsProperty('DESCRIPTION', icsText(desc)),
          'END:VEVENT',
        ].join('\r\n') + '\r\n';
    }
  }
  ics += 'END:VCALENDAR\r\n';
  return ics;
}

/** BOM для Excel — явный код, без невидимых литералов (прецедент arm-diagnostics-export). */
const EXCEL_BOM = String.fromCharCode(65279);

/** Формульный префикс Excel/Sheets (OWASP: = + - @, а также TAB/CR/LF). */
const FORMULA_PREFIX = /^[=+\-@\t\r\n]/;

/** CSV-ячейка: разделитель ; + защита от формульных инъекций Excel. */
function csvCell(v: unknown): string {
  let s = safeString(v == null ? '' : v);
  if (FORMULA_PREFIX.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * CSV-экспорт арм-плана (построчно: неделя/блок/фаза/старт/сессия/упражнение).
 * BOM для Excel, ; как разделитель, защита от формул. Дополняет HTML/ICS.
 */
export function buildArmPlanCsv(plan: ArmPlan): string {
  assertArmPlanExportable(plan);
  const head = [
    'Неделя',
    'Блок',
    'Фаза',
    'Старт',
    'Делод',
    'День',
    'Сессия',
    'Характер',
    'Стол',
    'Упражнение',
    'Мышца',
    'Сеты',
    'ПовтMin',
    'ПовтMax',
    'RIR',
    'ВесМин',
    'ВесМакс',
    'ОтдыхС',
    'Темп',
    'ХолдС',
    'Разминка',
    'Комментарий',
  ];
  const lines: string[] = [head.map(csvCell).join(';')];
  const weeks = (Array.isArray((plan as any)?.weeks) ? (plan as any).weeks : []).filter(
    (wk: any) => wk && typeof wk === 'object',
  );
  for (const wk of weeks) {
    const sessions = (Array.isArray((wk as any).sessions) ? (wk as any).sessions : []).filter(
      (sess: any) => sess && typeof sess === 'object',
    );
    for (const sess of sessions) {
      const exercises = (Array.isArray((sess as any).exercises) ? (sess as any).exercises : []).filter(
        (ex: any) => ex && typeof ex === 'object',
      );
      for (const ex of exercises) {
        const workSets = Array.isArray(ex.workSets) ? ex.workSets : [];
        const weights = workSets.map((s: any) => Number(s?.weight) || 0);
        const wMin = weights.length ? Math.min(...weights) : 0;
        const wMax = weights.length ? Math.max(...weights) : 0;
        const holds = workSets.map((s: any) => Number(s?.holdSeconds) || 0);
        const repsRange = Array.isArray(ex.repsRange) ? ex.repsRange : [];
        const peak = (wk as any).peak;
        lines.push(
          [
            wk.week,
            wk.block || '',
            exportVal(ARM_COACH_REPORT_PHASE_RU, wk.phase),
            peak ? `${peak.priority}:${peak.name}` : '',
            wk.deload ? 'да' : '',
            sess.day,
            exportSessionTag(sess.sessionTag),
            sess.character,
            sess.tableTime ? 'да' : '',
            ex.name,
            exportVal(ARM_MUSCLE_RU, ex.muscle),
            ex.sets,
            repsRange[0] ?? '',
            repsRange[1] ?? '',
            ex.rir,
            wMin,
            wMax,
            ex.restSeconds ?? '',
            ex.tempoSpec || '',
            holds.length ? Math.max(...holds) : '',
            Array.isArray(ex.warmupSets) && ex.warmupSets.length
              ? ex.warmupSets.map((w: any) => `${safeString(w?.load)}x${safeString(w?.reps)}`).join('/')
              : '',
            ex.comment || '',
          ]
            .map(csvCell)
            .join(';'),
        );
      }
    }
  }
  return EXCEL_BOM + lines.join('\n') + '\n';
}

// ── Markdown «отчёт тренера» (wave 11): чистая детерминированная вёрстка ─────

const ARM_COACH_REPORT_DISCLAIMER =
  'Отчёт сформирован ARM-планировщиком (локально). Оценки SFR/Tier и качества — практика/эвристика репозитория, не медицинская норма; при боли/травме — к врачу. WAF-правила — сверяйте с организаторами.';

const ARM_COACH_REPORT_LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  enhanced: 'на курсе',
};

const ARM_COACH_REPORT_PHASE_RU: Record<string, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  deload: 'делод',
  peaking: 'пик',
};

const ARM_COACH_REPORT_BAND_RU: Record<string, string> = {
  excellent: 'отлично',
  good: 'хорошо',
  fair: 'удовлетворительно',
  weak: 'слабо',
};

/** Безопасное чтение поля: битый getter/malformed-объект не должен ронять отчёт. */
function reportField(obj: any, key: string): any {
  try {
    return obj && typeof obj === 'object' ? obj[key] : undefined;
  } catch {
    return undefined;
  }
}

/** Безопасная строковая конверсия: злой toString/valueOf/Symbol не должен ронять отчёт. */
function safeString(value: unknown): string {
  try {
    return String(value == null ? '' : value);
  } catch {
    return '';
  }
}

/** Подпись из plain-object карты только по собственному ключу (без __proto__/constructor/toString). */
function ruLabel(map: Record<string, string>, key: unknown, fallback: string): string {
  const k = safeString(key);
  return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : fallback;
}

/** Значение из карты подписей; неизвестное/пустое — как есть. */
function exportVal(map: Record<string, string>, value: unknown): string {
  const raw = safeString(value);
  return raw ? ruLabel(map, raw, raw) : '';
}

/** Тег сессии из канона ARM_SESSION_TAG_LABEL; `test`/`Test` → «Тест», неизвестный — как есть. */
function exportSessionTag(value: unknown): string {
  const raw = safeString(value);
  if (!raw) return '';
  if (Object.prototype.hasOwnProperty.call(ARM_SESSION_TAG_LABEL, raw)) return ARM_SESSION_TAG_LABEL[raw];
  if (raw.toLowerCase() === 'test') return 'Тест';
  return raw;
}

/** Безопасное число для полей плана: злой valueOf/getter → NaN, а не throw. */
function safeNumber(value: unknown): number {
  try {
    return Number(value);
  } catch {
    return NaN;
  }
}

/** Строка для markdown-заголовка/пункта: без переводов строк/control-char, с лимитом длины. */
function mdSafe(value: unknown, maxLen = 160): string {
  const raw = safeString(value);
  let flat = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code === 10 || code === 13 || code === 0x2028 || code === 0x2029 || code < 32 || (code >= 127 && code <= 159)) {
      flat += ' ';
    } else {
      flat += raw[i];
    }
  }
  const s = flat.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function mdUniqueStrings(value: unknown, maxLen = 240, limit = 10): { lines: string[]; extra: number; total: number } {
  const arr = Array.isArray(value) ? value : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of arr) {
    const s = mdSafe(raw, maxLen);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return { lines: out.slice(0, limit), extra: Math.max(0, out.length - limit), total: out.length };
}

function reportWeeks(plan: any): any[] {
  const raw = reportField(plan, 'weeks');
  return Array.isArray(raw) ? raw.filter((wk: any) => wk && typeof wk === 'object') : [];
}

function reportSessions(week: any): any[] {
  const raw = reportField(week, 'sessions');
  return Array.isArray(raw) ? raw.filter((s: any) => s && typeof s === 'object') : [];
}

function reportExercises(session: any): any[] {
  const raw = reportField(session, 'exercises');
  return Array.isArray(raw) ? raw.filter((e: any) => e && typeof e === 'object') : [];
}

/**
 * Markdown-отчёт тренера по ARM-плану (RU): сводка, оценка/валидация, аудит
 * покрытия, недели с упражнениями и рекомендации. Только существующие движки
 * (scoreArmPlan / auditArmPlan / armExerciseQuality / buildArmRecommendations),
 * без новых медицинских чисел и без системного времени — детерминированный
 * чистый форматтер. Битый/null план → минимальный валидный markdown без throw.
 */
export function buildArmCoachReportMd(plan: any, opts?: { todayIso?: string; athleteName?: string } | null): string {
  const p = plan && typeof plan === 'object' ? plan : null;
  const weeks = reportWeeks(p);
  const patternRaw = reportField(p, 'pattern');
  const pattern = patternRaw && typeof patternRaw === 'object' ? patternRaw : null;
  const patternName = mdSafe(reportField(pattern, 'name'), 120);
  const patternId = mdSafe(reportField(pattern, 'id'), 80);
  const optsObj = opts && typeof opts === 'object' ? opts : null;
  const todayIso = mdSafe(reportField(optsObj, 'todayIso'), 40);
  const athleteName = mdSafe(reportField(optsObj, 'athleteName'), 80);

  const out: string[] = [];
  const pushFooter = () => {
    out.push('');
    out.push('---');
    out.push('');
    out.push(ARM_COACH_REPORT_DISCLAIMER);
  };

  if (!p || weeks.length === 0) {
    out.push(`# ARM-план: ${patternName || 'не передан'}`);
    out.push('');
    out.push('План не передан/не собран — нет недель для отчёта.');
    pushFooter();
    return `${out.join('\n')}\n`;
  }

  const snapRaw = reportField(p, 'inputSnapshot');
  const snap = snapRaw && typeof snapRaw === 'object' ? snapRaw : null;
  const disciplineRaw = mdSafe(reportField(p, 'discipline'), 40) || mdSafe(reportField(snap, 'discipline'), 40);
  const disciplineLabel = disciplineRaw ? ruLabel(ARM_DISCIPLINE_LABEL, disciplineRaw, disciplineRaw) : '—';
  const levelRaw = mdSafe(reportField(p, 'level'), 40) || mdSafe(reportField(snap, 'level'), 40);
  const levelRu = levelRaw ? ruLabel(ARM_COACH_REPORT_LEVEL_RU, levelRaw.toLowerCase(), '') : '';
  const levelLabel = levelRaw ? levelRu || levelRaw : '—';

  out.push(`# ARM-план: ${patternName || patternId || '—'}`);
  out.push('');
  const metaParts = [`**Дисциплина:** ${disciplineLabel}`, `**Уровень:** ${levelLabel}`, `**Недель:** ${weeks.length}`];
  if (athleteName) metaParts.push(`**Атлет:** ${athleteName}`);
  if (todayIso) metaParts.push(`**Дата:** ${todayIso}`);
  out.push(metaParts.join(' · '));

  // ── Сводка ────────────────────────────────────────────────────────────────
  const weekStats = weeks.map((wk) => {
    const sessions = reportSessions(wk);
    let exercises = 0;
    let sets = 0;
    for (const sess of sessions) {
      const exs = reportExercises(sess);
      exercises += exs.length;
      for (const ex of exs) {
        const n = safeNumber(reportField(ex, 'sets'));
        if (Number.isFinite(n) && n > 0) sets += n;
      }
    }
    return { sessions: sessions.length, exercises, sets };
  });
  const totalSessions = weekStats.reduce((a, w) => a + w.sessions, 0);
  const totalExercises = weekStats.reduce((a, w) => a + w.exercises, 0);
  const totalSets = weekStats.reduce((a, w) => a + w.sets, 0);
  const avgSessions = Math.round((totalSessions / weeks.length) * 10) / 10;

  out.push('');
  out.push('## Сводка');
  out.push('');
  out.push(`- Паттерн: ${patternName || patternId || '—'}`);
  out.push(
    `- Недель: ${weeks.length} · сессий всего: ${totalSessions} · сессий/нед: ${avgSessions} (первая неделя: ${weekStats[0]?.sessions ?? 0})`,
  );
  out.push(`- Упражнений: ${totalExercises} · сетов всего: ${totalSets}`);

  const rationaleRaw = reportField(p, 'rationale');
  const rationaleAll = Array.isArray(rationaleRaw) ? rationaleRaw.map((r: any) => mdSafe(r, 260)).filter(Boolean) : [];
  const rationale = rationaleAll.slice(0, 6);
  if (rationale.length) {
    out.push('- Рационал:');
    for (const line of rationale) out.push(`  - ${line}`);
    if (rationaleAll.length > rationale.length) out.push(`  - … ещё ${rationaleAll.length - rationale.length} строк`);
  } else {
    out.push('- Рационал: — (нет данных)');
  }

  // ── Качество и безопасность ───────────────────────────────────────────────
  out.push('');
  out.push('## Качество и безопасность');
  out.push('');
  let score: ReturnType<typeof scoreArmPlan> | null = null;
  try {
    score = scoreArmPlan(p);
  } catch {
    score = null;
  }
  if (score) {
    const bandKey = mdSafe(score.band, 40);
    const bandRu = ruLabel(ARM_COACH_REPORT_BAND_RU, bandKey, bandKey);
    out.push(`- Оценка: **${score.score}/100** — ${bandRu}`);
    const subRows = ARM_PLAN_SCORE_KEYS.map((key, idx) => ({
      key,
      idx,
      sub: score?.subscores?.[key] || null,
    }));
    const validSubs = subRows.filter(
      (row) => !!row.sub && Number.isFinite(safeNumber(row.sub.max)) && safeNumber(row.sub.max) > 0,
    );
    const ranked = validSubs
      .sort((a, b) => {
        const ra = a.sub && a.sub.max > 0 ? a.sub.score / a.sub.max : 1;
        const rb = b.sub && b.sub.max > 0 ? b.sub.score / b.sub.max : 1;
        return ra - rb || a.idx - b.idx;
      })
      .slice(0, 5);
    for (const row of ranked) {
      if (!row.sub) continue;
      const label = mdSafe(ruLabel(ARM_PLAN_SCORE_LABELS, row.key, row.key), 80);
      const note = mdSafe(row.sub.notes?.[0], 180);
      out.push(`- ${label}: ${row.sub.score}/${row.sub.max}${note ? ` — ${note}` : ''}`);
    }
    if (validSubs.length > ranked.length) {
      out.push(`- Показаны ${ranked.length} из ${validSubs.length} слабейших подшкал.`);
    }
    const weekly = Array.isArray(score.weekly) ? score.weekly : [];
    if (weekly.length) {
      out.push('');
      out.push('**Недели (сеты/флаги):**');
      for (const w of weekly) {
        const flags = Array.isArray(w?.flags) ? w.flags.map((f) => mdSafe(f, 120)).filter(Boolean) : [];
        out.push(
          `- Н${mdSafe(w?.week, 10) || '?'} · ${Number(w?.sets) || 0} сетов · ${flags.length ? flags.join('; ') : 'без флагов'}`,
        );
      }
    }
    out.push('');
    out.push('_Оценка — эвристика репозитория, не медицинская норма._');
  } else {
    out.push('- Оценка: нет данных (scoreArmPlan недоступен).');
    out.push('');
    out.push('_Оценка — эвристика репозитория, не медицинская норма._');
  }

  out.push('');
  out.push('**Валидация:**');
  const valRaw = reportField(p, 'validation');
  const val = valRaw && typeof valRaw === 'object' ? valRaw : null;
  if (!val) {
    out.push('- Нет данных валидации.');
  } else {
    const errorsArr = reportField(val, 'errors');
    const blockedArr = reportField(val, 'blocked');
    const warningsArr = reportField(val, 'warnings');
    const errorsList = mdUniqueStrings(errorsArr, 240, 10);
    const blockedList = mdUniqueStrings(blockedArr, 240, 10);
    const warningsList = mdUniqueStrings(warningsArr, 240, 10);
    const valid = reportField(val, 'valid');
    const statusRaw =
      mdSafe(reportField(val, 'status'), 30) || (valid === true ? 'ok' : valid === false ? 'invalid' : '—');
    const statusLabel = statusRaw === '—' ? '—' : exportVal(EXPORT_VALIDATION_STATUS_RU, statusRaw);
    out.push(
      `- Статус: ${statusLabel} · ошибки: ${errorsList.total} · блокировки: ${blockedList.total} · предупреждения: ${warningsList.total}`,
    );
    for (const line of errorsList.lines) out.push(`  - ошибка: ${line}`);
    if (errorsList.extra) out.push(`  - … ещё ${errorsList.extra} ошибок`);
    for (const line of blockedList.lines) out.push(`  - блокировка: ${line}`);
    if (blockedList.extra) out.push(`  - … ещё ${blockedList.extra} блокировок`);
    for (const line of warningsList.lines) out.push(`  - предупреждение: ${line}`);
    if (warningsList.extra) out.push(`  - … ещё ${warningsList.extra} предупреждений`);
  }
  let blockReasons: string[] = [];
  try {
    blockReasons = armPlanExportBlockReasons(p);
  } catch {
    blockReasons = [];
  }
  if (blockReasons.length) {
    const blockList = mdUniqueStrings(blockReasons, 240, 10);
    if (blockList.lines.length) {
      out.push('');
      out.push('**Экспорт заблокирован:**');
      for (const reason of blockList.lines) out.push(`- ${reason}`);
      if (blockList.extra) out.push(`- … ещё ${blockList.extra}`);
    }
  }

  // ── Аудит покрытия ────────────────────────────────────────────────────────
  out.push('');
  out.push('## Аудит покрытия');
  out.push('');
  let audit: any = null;
  try {
    audit = auditArmPlan(p);
  } catch {
    audit = null;
  }
  if (!audit) {
    out.push('Нет данных аудита — план не передан или аудит недоступен.');
  } else {
    const covered = Array.isArray(audit.covered) ? audit.covered : [];
    const missingArr = Array.isArray(audit.missing) ? audit.missing : null;
    const missing = missingArr ? missingArr.map((m: any) => mdSafe(m, 80)).filter(Boolean) : [];
    const totalPoints = covered.length + (missingArr ? missingArr.length : 0);
    const pct = Number.isFinite(Number(audit.coveragePct)) ? Number(audit.coveragePct) : 0;
    out.push(`- Покрытие: ${covered.length}/${totalPoints} (${pct}%)`);
    if (missingArr) {
      out.push(`- Не покрыты: ${missing.length ? missing.join(', ') : 'нет'}`);
    }
    if (Array.isArray(audit.duplicates)) {
      const dup = audit.duplicates.map((m: any) => mdSafe(m, 80)).filter(Boolean);
      out.push(`- Дубли в неделе 1: ${dup.length ? dup.join(', ') : 'нет'}`);
    }
  }

  // ── Недели ────────────────────────────────────────────────────────────────
  out.push('');
  out.push('## Недели');
  weeks.forEach((wk, idx) => {
    const wNoRaw = safeNumber(reportField(wk, 'week'));
    const wNo = Number.isFinite(wNoRaw) && wNoRaw > 0 ? Math.round(wNoRaw) : idx + 1;
    const phaseRaw = mdSafe(reportField(wk, 'phase'), 40);
    const phaseLabel = phaseRaw ? ruLabel(ARM_COACH_REPORT_PHASE_RU, phaseRaw.toLowerCase(), phaseRaw) : '';
    const tags: string[] = [];
    if (phaseLabel) tags.push(phaseLabel);
    if (reportField(wk, 'deload') === true && phaseLabel !== 'делод') tags.push('делод');
    if (reportField(wk, 'taper') === true) tags.push('тейпер');
    const peak = reportField(wk, 'peak');
    if (peak && typeof peak === 'object') {
      const pr = mdSafe(reportField(peak, 'priority'), 4);
      const pn = mdSafe(reportField(peak, 'name'), 80);
      tags.push(`старт ${pr || '?'}${pn ? ` «${pn}»` : ''}`);
    }
    const blockRaw = mdSafe(reportField(wk, 'block'), 120);
    if (blockRaw) tags.push(`блок: ${blockRaw}`);
    const tableKind = mdSafe(reportField(wk, 'tableKind'), 40);
    if (tableKind) tags.push(`стол: ${exportVal(EXPORT_TABLE_KIND_RU, tableKind)}`);

    out.push('');
    out.push(`### Неделя ${wNo}${tags.length ? ` — ${tags.join(' · ')}` : ''}`);
    const note = mdSafe(reportField(wk, 'note'), 240);
    if (note) out.push(`_Заметка: ${note}_`);
    const sessions = reportSessions(wk);
    if (!sessions.length) {
      out.push('');
      out.push('- нет сессий');
      return;
    }
    out.push('');
    for (const sess of sessions) {
      const dayRaw = safeNumber(reportField(sess, 'day'));
      const sessTagRaw = mdSafe(reportField(sess, 'sessionTag'), 60);
      const sessTag = sessTagRaw
        ? exportSessionTag(sessTagRaw)
        : `День ${Number.isFinite(dayRaw) && dayRaw > 0 ? dayRaw : '?'}`;
      const character = mdSafe(reportField(sess, 'character'), 30);
      const sessLabel = character ? `${sessTag} (${character})` : sessTag;
      const exs = reportExercises(sess);
      if (!exs.length) {
        out.push(`- ${sessLabel}: — (упражнений нет)`);
        continue;
      }
      for (const ex of exs) {
        const exName = mdSafe(reportField(ex, 'name'), 140) || '—';
        const setsRaw = safeNumber(reportField(ex, 'sets'));
        const sets = Number.isFinite(setsRaw) ? Math.round(setsRaw) : 0;
        const repsRaw = reportField(ex, 'repsRange');
        const rMin = Array.isArray(repsRaw) ? safeNumber(reportField(repsRaw, '0')) : NaN;
        const rMax = Array.isArray(repsRaw) ? safeNumber(reportField(repsRaw, '1')) : NaN;
        const repsText =
          Number.isFinite(rMin) && Number.isFinite(rMax) ? `${rMin}-${rMax}` : Number.isFinite(rMin) ? `${rMin}` : '?';
        let line = `- ${sessLabel}: ${exName} — ${sets}×${repsText}`;
        const workSets = reportField(ex, 'workSets');
        let weight = NaN;
        if (Array.isArray(workSets) && workSets.length) {
          weight = safeNumber(reportField(reportField(workSets, '0'), 'weight'));
        }
        if (Number.isFinite(weight) && weight > 0) {
          line += ` · ~${Math.round(weight * 100) / 100} кг`;
        }
        const exId = mdSafe(reportField(ex, 'exerciseId'), 80);
        if (exId) {
          try {
            const q = armExerciseQuality(exId);
            if (q) line += ` · Класс ${q.tier} · SFR ${q.sfr}/5`;
          } catch {
            /* нет данных качества — суффикс не рисуем */
          }
        }
        out.push(line);
      }
    }
  });

  // ── Что делать дальше ─────────────────────────────────────────────────────
  out.push('');
  out.push('## Что делать дальше');
  out.push('');
  let recRes: any = null;
  try {
    recRes = buildArmRecommendations({ plan: p });
  } catch {
    recRes = null;
  }
  const recItemsRaw = reportField(recRes, 'items');
  const recItems = Array.isArray(recItemsRaw)
    ? recItemsRaw.filter((item: any) => item && typeof item === 'object')
    : [];
  if (recItems.length) {
    const shown = recItems.slice(0, 5);
    for (const item of shown) {
      const severityRaw = mdSafe(reportField(item, 'severity'), 12) || 'info';
      const severity = exportVal(EXPORT_REC_SEVERITY_RU, severityRaw);
      const text = mdSafe(reportField(item, 'text'), 320);
      if (!text) continue;
      const sourceRaw = mdSafe(reportField(item, 'source'), 60);
      const source = sourceRaw ? exportVal(EXPORT_REC_SOURCE_RU, sourceRaw) : '';
      out.push(`- [${severity}] ${text}${source ? ` — источник: ${source}` : ''}`);
    }
    if (recItems.length > shown.length) {
      out.push(`- … ещё ${recItems.length - shown.length} рекомендаций (движок рекомендаций ARM).`);
    }
  } else {
    out.push('Нет данных рекомендаций — движок рекомендаций ARM не вернул пунктов.');
  }

  // ARM-R17: объяснения/источники из плана (если прикреплены) — в Markdown-отчёте.
  const planExplanations: any[] = Array.isArray((p as any).explanations) ? (p as any).explanations : [];
  if (planExplanations.length) {
    out.push('');
    out.push('## Объяснения и источники');
    out.push('');
    const planScope = planExplanations.filter((e) => e && e.scope === 'plan').slice(0, 5);
    for (const e of planScope) {
      out.push(`### ${mdSafe(e.title, 160)}`);
      out.push('');
      if (e.summary) out.push(mdSafe(e.summary, 700));
      const src = Array.isArray(e.sources)
        ? e.sources
            .slice(0, 5)
            .map((s: any) => mdSafe(s.label || s.title || '', 160))
            .filter(Boolean)
        : [];
      if (src.length) out.push(`Источники: ${src.join('; ')}`);
      out.push('');
    }
    const exScope = planExplanations.filter((e) => e && e.scope === 'exercise').slice(0, 12);
    if (exScope.length) {
      out.push('### Почему упражнения здесь');
      out.push('');
      for (const e of exScope) {
        out.push(`- **${mdSafe(e.title, 180)}**: ${mdSafe(e.summary, 420)}`);
      }
      out.push('');
    }
    out.push('> Объяснения — тренировочный контекст (практика/эвристика/источники), не медицинская рекомендация.');
  }

  pushFooter();
  return `${out.join('\n')}\n`;
}

const ARM_SLUG_TRANSLIT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  і: 'i',
  ї: 'yi',
  є: 'ye',
  ґ: 'g',
};

function armSlugify(raw: unknown, maxLen = 48): string {
  const src = safeString(raw).toLowerCase();
  let out = '';
  for (const ch of src) {
    out += Object.prototype.hasOwnProperty.call(ARM_SLUG_TRANSLIT, ch) ? ARM_SLUG_TRANSLIT[ch] : ch;
  }
  return out
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
}

/** Имя файла отчёта: `arm-plan-<slug>-<weeks>w-<todayIso|report>.md`, только безопасные ASCII-символы. */
export function armCoachReportFileName(plan: any, todayIso?: string): string {
  const p = plan && typeof plan === 'object' ? plan : null;
  const patternRaw = reportField(p, 'pattern');
  const pattern = patternRaw && typeof patternRaw === 'object' ? patternRaw : null;
  let slug = armSlugify(reportField(pattern, 'name'), 48);
  if (!slug) slug = armSlugify(reportField(pattern, 'id'), 48);
  const weeksArr = reportField(p, 'weeks');
  const weeksCount = Array.isArray(weeksArr) ? weeksArr.filter((w: any) => w && typeof w === 'object').length : 0;
  const datePart =
    safeString(todayIso)
      .trim()
      .replace(/[^0-9A-Za-z_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '')
      .slice(0, 32)
      .replace(/[-_]+$/g, '') || 'report';
  const base = slug ? `arm-plan-${slug}-${weeksCount}w-${datePart}` : `arm-plan-${weeksCount}w-${datePart}`;
  return `${base}.md`;
}
