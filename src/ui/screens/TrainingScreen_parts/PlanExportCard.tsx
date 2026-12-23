/**
 * PlanExportCard.tsx — Экспорт плана: текст + PDF + качество.
 *
 * Компонент принимает план (ManualResult или BBPlan) + профиль,
 * генерирует форматированный текст для тренера/врача,
 * показывает оценку качества и позволяет скопировать/распечатать.
 */
import React, { useMemo, useState } from 'react';
import { copyOrShareText, printHtmlApk, saveBlobApk } from '../../../core/apk-share';
import { useLocale, pick } from '../../../data/interactions-labels';
import { buildBBPlanEvidenceAppendix, buildBBPlanProvenanceLines } from '../../../engines/bb/bb-provenance';
import { buildBBPlanXlsxSheets } from './bb-auto-plan-utils';
import {
  validatePlanQuality,
  manualToQualityInput,
  type PlanQualityResult,
  type PlanQualityInput,
} from '../../../engines/plan-quality.engine';
import { averageWeeklyScores, gradeFor } from '../../../engines/bb/bb-quality-weekly.engine';
import { BB_PHASE_LABEL_RU } from '../../../engines/bb/bb-visual.engine';
import { methodologySpecFor } from '../../../engines/bb/bb-methodology-spec';
import type { ManualResult, ManualDay } from './program-types';
import { GROUP_RU, LEVELS, GOALS } from './program-types';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';

const ACCENT = 'var(--accent, #00e68a)';
const DIM = 'var(--text, #fff)';
const CARD: React.CSSProperties = {
  background: 'var(--card-bg, rgba(24,24,27,0.5))',
  borderRadius: 12,
  padding: 12,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};
const BTN: React.CSSProperties = {
  padding: '10px 14px',
  background: 'var(--accent-gradient, linear-gradient(135deg,var(--accent, #00e68a),var(--bb-tint-00c853, #00c853)))',
  color: 'var(--accent-contrast, #000)',
  border: 'none',
  borderRadius: 8,
  cursor: 'pointer',
  fontWeight: 800,
  fontSize: 12,
  minHeight: 44,
};
const BTN_GHOST: React.CSSProperties = {
  ...BTN,
  background: 'transparent',
  color: ACCENT,
  border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
};

interface ProfileSummary {
  name?: string;
  level?: string;
  goal?: string;
  daysPerWeek?: number;
  bodyWeight?: number;
  pmSquat?: number;
  pmBench?: number;
  pmDead?: number;
  weakPoints?: string[];
  onCourse?: boolean;
  injuries?: { muscle: string }[];
}

interface PlanExportCardProps {
  [key: string]: any;
  /** Ручной план */
  manualResult?: ManualResult | null;
  /** BB план (weeks structure) */
  bbPlan?: { weeks: { sessions: { exercises: { muscle: string; sets: number; name: string }[] }[] }[] } | null;
  /** Профиль тренированности */
  profile?: ProfileSummary;
  /** Уровень */
  level?: string;
  /** Слабые группы */
  weakPoints?: string[];
  /** Есть делод */
  hasDeload?: boolean;
  /** Доп. метаданные */
  meta?: { splitName?: string; corrections?: string[]; weeks?: number };
}

function generateExportText(
  result: PlanQualityResult,
  profile: ProfileSummary | undefined,
  manualResult: ManualResult | null | undefined,
  bbPlan:
    { weeks: { sessions: { exercises: { muscle: string; sets: number; name: string }[] }[] }[] } | null | undefined,
  meta?: { splitName?: string; corrections?: string[]; weeks?: number },
  locale: 'ru' | 'en' = 'ru',
): string {
  const L = (ru: string, en: string) => (locale === 'en' ? en : ru);
  const lines: string[] = [];
  const now = new Date();
  lines.push('═══════════════════════════════════════════');
  lines.push(`  ${L('ТРЕНИРОВОЧНЫЙ ПЛАН — ПРОФ-ЭКСПОРТ', 'TRAINING PLAN — PRO EXPORT')}`);
  lines.push(`  ${L('Дата', 'Date')}: ${now.toLocaleDateString(locale === 'en' ? 'en-US' : 'ru-RU')}`);
  lines.push('═══════════════════════════════════════════');
  lines.push('');

  // Профиль
  if (profile) {
    lines.push(`── ${L('ПРОФИЛЬ', 'PROFILE')} ──`);
    if (profile.name) lines.push(`${L('Имя', 'Name')}: ${profile.name}`);
    const levelLabel = LEVELS.find((l) => l.value === profile.level)?.label || profile.level || '—';
    const goalLabel = GOALS.find((g) => g.value === profile.goal)?.label || profile.goal || '—';
    lines.push(`${L('Уровень', 'Level')}: ${levelLabel}`);
    lines.push(`${L('Цель', 'Goal')}: ${goalLabel}`);
    if (profile.daysPerWeek) lines.push(`${L('Дней/нед', 'Days/week')}: ${profile.daysPerWeek}`);
    if (profile.bodyWeight) lines.push(`${L('Вес тела', 'Body weight')}: ${profile.bodyWeight} ${L('кг', 'kg')}`);
    if (profile.pmSquat || profile.pmBench || profile.pmDead) {
      lines.push(
        `ПМ: присед ${profile.pmSquat || '—'} / жим ${profile.pmBench || '—'} / тяга ${profile.pmDead || '—'} кг`,
      );
    }
    if (profile.weakPoints && profile.weakPoints.length > 0) {
      lines.push(`Слабые группы: ${profile.weakPoints.map((g) => GROUP_RU[g] || g).join(', ')}`);
    }
    if (profile.onCourse) lines.push(L('PED-курс: да', 'PED course: yes'));
    lines.push('');
  }

  // План
  const planName = meta?.splitName || manualResult?.splitName || L('Тренировочный план', 'Training plan');
  lines.push(`── ${L('ПЛАН', 'PLAN')}: ${planName} ──`);
  if (meta?.weeks) lines.push(`${L('Длительность', 'Duration')}: ${meta.weeks} ${L('нед', 'wk')}`);
  lines.push('');

  if (manualResult) {
    for (let di = 0; di < manualResult.days.length; di++) {
      const day = manualResult.days[di];
      const dayLabel = day.groups.map((g) => GROUP_RU[g] || g).join(' + ');
      lines.push(`  День ${di + 1}: ${dayLabel}`);
      for (const ex of day.exercises) {
        const name = ex.name;
        const sets = ex.sets;
        const reps = ex.reps;
        const rir = ex.rir;
        const weight = ex.weight || 0;
        const rest = ex.rest || 90;
        const wStr = weight > 0 ? ` @ ${weight} кг` : '';
        lines.push(`    ${name}: ${sets}×${reps} RIR${rir}${wStr} (отдых ${rest}с)`);
      }
      lines.push('');
    }
  } else if (bbPlan && Array.isArray(bbPlan.weeks)) {
    const methKey = (bbPlan as any).methodology;
    if (methKey && methKey !== 'compound_first') {
      lines.push(`Методика: ${methodologySpecFor(methKey).labelRu}`);
      lines.push('');
    }
    for (let wi = 0; wi < bbPlan.weeks.length; wi++) {
      const wk: any = bbPlan.weeks[wi];
      const wkNum = wk.week ?? wi + 1;
      const phaseLabel = wk.phase ? BB_PHASE_LABEL_RU[wk.phase] || wk.phase : '';
      const wkFlags = [phaseLabel, wk.deload ? 'разгрузка' : '']
        .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
        .join(', ');
      lines.push(`── НЕДЕЛЯ ${wkNum}${wkFlags ? ` (${wkFlags})` : ''} ──`);
      for (let si = 0; si < (wk.sessions || []).length; si++) {
        const sess = wk.sessions[si];
        const tag = (sess as any).sessionTag || '';
        lines.push(`  Сессия ${si + 1}${tag ? ` (${tag})` : ''}:`);
        for (const ex of sess.exercises || []) {
          if ((ex as any).warmupActivator) continue;
          const ws = (ex as any).workSets;
          const weight = ws && ws.length > 0 ? ws[0].weight : 0;
          const reps = ws && ws.length > 0 ? ws[0].reps : 10;
          const rir = (ex as any).rir ?? 2;
          const rest =
            ws && ws.length > 0 && Number.isFinite(ws[0].restSeconds) ? ws[0].restSeconds : (ex as any).restSeconds;
          const tempo = ws && ws.length > 0 && ws[0].tempo ? ws[0].tempo : (ex as any).tempoSpec || (ex as any).tempo;
          const supWith = (ex as any).supersetWith;
          const tech = ws?.find((s: any) => s?.technique)?.technique;
          const wStr = weight > 0 ? ` @ ${weight} кг` : '';
          const metaStr = [
            tempo ? `темп ${tempo}` : '',
            rest ? `отдых ${rest}с` : '',
            supWith ? `суперсет с ${supWith}` : '',
            tech ? `техника ${tech}` : '',
          ]
            .filter(Boolean)
            .join(', ');
          lines.push(`    ${ex.name}: ${ex.sets}×${reps} RIR${rir}${wStr}${metaStr ? ` (${metaStr})` : ''}`);
        }
        lines.push('');
      }
    }
  }

  // Качество
  lines.push(`── ${L('ОЦЕНКА КАЧЕСТВА', 'QUALITY SCORE')} ──`);
  lines.push(`${L('Балл', 'Score')}: ${result.score}/100 ${result.grade}`);
  const proAvg = (result as any).proAvg;
  const perWeek = (result as any).perWeek as Array<{ week: number; volume: number; pro: number }> | undefined;
  if (typeof proAvg === 'number') {
    lines.push(`PRO-техника (среднее): ${proAvg}/100 — отдельная шкала, в балл объёма не входит`);
  }
  if (perWeek && perWeek.length > 1) {
    lines.push(`Понедельно (объём/PRO): ${perWeek.map((p) => `н${p.week} ${p.volume}/${p.pro}`).join(' · ')}`);
  }
  lines.push('');
  lines.push('Сеты по группам:');
  for (const m of [...result.muscles].sort((a, b) => b.weeklySets - a.weeklySets)) {
    const statusIcon =
      m.status === 'exceeding_mrv'
        ? '🔴'
        : m.status === 'approaching_mrv'
          ? '🟡'
          : m.status === 'below_mev'
            ? '⚠'
            : '🟢';
    const weakMark = m.weakPoint ? ' ★' : '';
    lines.push(
      `  ${statusIcon} ${GROUP_RU[m.muscle] || m.muscle}: ${ruCount(m.weeklySets, RU_SETS)}/нед (${m.pctOfMav}% MAV)${weakMark}`,
    );
  }
  lines.push('');
  lines.push(`Толкай/Тяни: ${result.metadata.pushPullRatio}`);
  lines.push(`Разгрузка: ${result.metadata.hasDeload ? 'включена' : 'отсутствует'}`);
  lines.push(`Покрытие слабых групп: ${result.metadata.weakPointCoverage}%`);

  // Проблемы
  const criticals = result.issues.filter((i) => i.severity === 'critical');
  const warnings = result.issues.filter((i) => i.severity === 'warning');
  if (criticals.length > 0 || warnings.length > 0) {
    lines.push('');
    lines.push(`── ${L('ПРОБЛЕМЫ', 'ISSUES')} ──`);
    for (const iss of criticals) lines.push(`  🔴 ${iss.message}`);
    for (const iss of warnings) lines.push(`  🟡 ${iss.message}`);
  }

  // Рекомендации
  if (result.recommendations.length > 0) {
    lines.push('');
    lines.push(`── ${L('РЕКОМЕНДАЦИИ', 'RECOMMENDATIONS')} ──`);
    for (const r of result.recommendations) lines.push(`  • ${r}`);
  }

  // Правки конструктора
  if (meta?.corrections && meta.corrections.length > 0) {
    lines.push('');
    lines.push('── КОММЕНТАРИИ КОНСТРУКТОРА ──');
    for (const c of meta.corrections) lines.push(`  ${c}`);
  }

  // M-02/D-06: провенанс и «Почему и источники» для ББ-плана (legacy без провенанса — честная пометка).
  if (bbPlan && Array.isArray((bbPlan as any).weeks)) {
    lines.push('');
    lines.push(`── ${L('ПРОВЕНАНС', 'PROVENANCE')} ──`);
    for (const l of buildBBPlanProvenanceLines(bbPlan as any)) lines.push(`  ${l}`);
    lines.push('');
    for (const l of buildBBPlanEvidenceAppendix(bbPlan as any)) lines.push(l);
  }

  lines.push('');
  lines.push('═══════════════════════════════════════════');
  lines.push(`  ${L('Сгенерировано: Health Engine', 'Generated: Health Engine')}`);
  lines.push('═══════════════════════════════════════════');

  return lines.join('\n');
}

export const PlanExportCard: React.FC<PlanExportCardProps> = ({
  manualResult,
  bbPlan,
  profile,
  level = 'intermediate',
  weakPoints = [],
  hasDeload = false,
  meta,
}) => {
  const locale = useLocale();
  const L = (ru: string, en: string) => pick(locale, ru, en);
  const [copied, setCopied] = useState(false);

  const qualityResult = useMemo((): PlanQualityResult => {
    if (manualResult) {
      const input = manualToQualityInput(manualResult.days, {
        level,
        weakPoints,
        hasDeload,
        mesoLength: meta?.weeks || 8,
        injuries: profile?.injuries as any,
      });
      return validatePlanQuality(input);
    }
    if (bbPlan) {
      // BB-план: понедельная оценка (факт выдачи × параметры плана), две шкалы.
      // Ручной конструктор ниже — по-прежнему через validatePlanQuality.
      const avg = averageWeeklyScores(bbPlan as any);
      const statusOf = (s: string) =>
        s === 'over' ? 'exceeding_mrv' : s === 'high' ? 'approaching_mrv' : s === 'low' ? 'below_mev' : 'in_mav';
      const muscles = avg.avgMuscles.map((m) => ({
        muscle: m.muscle,
        weeklySets: m.directSets,
        frequency: m.frequency,
        mev: m.mev,
        mav: m.mav,
        mrv: m.mrv,
        pctOfMav: m.mav > 0 ? Math.round((m.effectiveSets / m.mav) * 100) : 0,
        status: statusOf(m.status) as PlanQualityResult['muscles'][number]['status'],
        weakPoint: weakPoints.includes(m.muscle),
      }));
      const issues = avg.recurringVolumeIssues.map((i) => ({
        id: `${i.code}_${i.muscle || ''}_${i.week}`,
        severity: (i.severity === 'error' ? 'critical' : i.severity) as 'critical' | 'warning' | 'info',
        category: 'volume' as const,
        message: i.message,
        muscle: i.muscle,
        detail: i.source,
      }));
      const weeks = (bbPlan as any).weeks || [];
      const hasDeload = weeks.some((w: any) => w.deload || String(w.phase || '').toLowerCase() === 'deload');
      const weakCovered = weakPoints.filter((wp) => {
        const row = avg.avgMuscles.find((m) => m.muscle === wp);
        return row ? row.effectiveSets >= row.mev * 0.7 : true;
      });
      const totalSets = Math.round(avg.avgMuscles.reduce((a, m) => a + m.directSets, 0));
      const compat: PlanQualityResult = {
        score: avg.avgVolume,
        grade: gradeFor(avg.avgVolume),
        issues,
        muscles,
        summary: [
          `Среднее по ${avg.weeks} нед (рабочих ${avg.workingWeeks}): объём ${avg.avgVolume}, PRO ${avg.avgPro}`,
        ],
        recommendations: avg.recurringVolumeIssues
          .filter((i) => i.severity !== 'info')
          .slice(0, 5)
          .map((i) => `${i.message} [${i.source}]`),
        metadata: {
          totalExercises: muscles.length,
          totalSets,
          totalVolume: totalSets * 8,
          avgSetsPerDay: totalSets,
          pushPullRatio: '—',
          hasDeload,
          weakPointCoverage: weakPoints.length ? Math.round((weakCovered.length / weakPoints.length) * 100) : 100,
        },
      };
      return { ...compat, proAvg: avg.avgPro, perWeek: avg.perWeek } as PlanQualityResult;
    }
    return {
      score: 0,
      grade: '—',
      issues: [],
      muscles: [],
      summary: ['Нет плана для оценки'],
      recommendations: [],
      metadata: {
        totalExercises: 0,
        totalSets: 0,
        totalVolume: 0,
        avgSetsPerDay: 0,
        pushPullRatio: '0:0',
        hasDeload: false,
        weakPointCoverage: 0,
      },
    };
  }, [manualResult, bbPlan, level, weakPoints, hasDeload, profile?.onCourse, profile?.injuries, meta?.weeks]);

  const exportText = useMemo(
    () => generateExportText(qualityResult, profile, manualResult, bbPlan, meta, locale),
    [qualityResult, profile, manualResult, bbPlan, meta, locale],
  );

  const handleCopy = () => {
    void copyOrShareText(exportText, 'Тренировочный план').then((outcome) => {
      if (outcome !== 'failed') {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    });
  };

  const [exportMsg, setExportMsg] = useState('');
  const handlePrint = () => {
    const html = exportText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/═/g, '━')
      .replace(/\n/g, '<br>');
    const docHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Тренировочный план</title>
      <style>body{font-family:'SF Pro Display',-apple-system,sans-serif;background:var(--bb-tint-0a0a0a, #0a0a0a);color:var(--bb-tint-e5e5e5, #e5e5e5);padding:24px;font-size:13px;line-height:1.6;}
      @media print{body{background:var(--text, #fff);color:var(--bb-tint-000, #000);padding:12px;font-size:11px;}}</style></head>
      <body><pre style="white-space:pre-wrap;font-family:inherit;">${html}</pre></body></html>`;
    void printHtmlApk(docHtml, 'bb-training-plan.html', exportText).then((res) => {
      if (res === 'failed') setExportMsg('⚠ Не удалось открыть печать/сохранить HTML');
      else {
        setExportMsg('✅ HTML для печати/PDF готов');
        setTimeout(() => setExportMsg(''), 2500);
      }
    });
  };

  const handleXlsx = async () => {
    if (!bbPlan || !Array.isArray((bbPlan as any).weeks)) {
      setExportMsg('⚠ Нет ББ-плана для XLSX');
      return;
    }
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      for (const sheet of buildBBPlanXlsxSheets(bbPlan as any)) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheet.rows), sheet.name.slice(0, 31));
      }
      const arr = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      const blob = new Blob([arr], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const res = await saveBlobApk('bb-training-plan.xlsx', blob);
      setExportMsg(res === 'failed' ? '⚠ Не удалось сохранить XLSX' : '📊 XLSX готов');
      setTimeout(() => setExportMsg(''), 2800);
    } catch {
      setExportMsg('⚠ Не удалось собрать XLSX');
    }
  };

  const handleSaveTxt = () => {
    void import('../../../core/apk-share').then(({ saveTextFileApk, shareOutcomeLabel }) =>
      saveTextFileApk('bb-training-plan.txt', exportText, 'text/plain;charset=utf-8').then((res) => {
        setExportMsg(
          res === 'failed' ? '⚠ Не удалось сохранить файл' : `📄 bb-training-plan.txt (${shareOutcomeLabel(res)})`,
        );
        setTimeout(() => setExportMsg(''), 2800);
      }),
    );
  };

  const scoreColor =
    qualityResult.score >= 85
      ? 'var(--success, #22c55e)'
      : qualityResult.score >= 65
        ? 'var(--bb-tint-eab308, #eab308)'
        : qualityResult.score >= 45
          ? 'var(--bb-tint-f97316, #f97316)'
          : 'var(--danger, #ef4444)';
  const criticals = qualityResult.issues.filter((i) => i.severity === 'critical');
  const warnings = qualityResult.issues.filter((i) => i.severity === 'warning');

  return (
    <div style={CARD}>
      <div style={{ fontSize: 13, fontWeight: 700, color: ACCENT, marginBottom: 8 }}>
        📤 Экспорт плана и оценка качества
      </div>

      {/* Quality score gauge */}
      <div
        style={{
          background: 'var(--surface-2, #181d26)',
          borderRadius: 10,
          padding: 12,
          marginBottom: 10,
          border: `1px solid ${scoreColor}30`,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: scoreColor }}>{qualityResult.score}/100</span>
          <span style={{ fontSize: 12, fontWeight: 700, color: scoreColor }}>{qualityResult.grade}</span>
        </div>
        {(qualityResult as any).proAvg != null && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
              fontSize: 11,
            }}
          >
            <span style={{ color: DIM, opacity: 0.7 }}>PRO-техника (среднее, отдельная шкала)</span>
            <span style={{ fontWeight: 800, color: 'var(--info, #60a5fa)' }}>{(qualityResult as any).proAvg}/100</span>
          </div>
        )}
        {/* Progress bar */}
        <div style={{ height: 6, borderRadius: 3, background: 'var(--surface-2, #181d26)', overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${qualityResult.score}%`,
              borderRadius: 3,
              background: scoreColor,
              transition: 'width 0.5s ease',
            }}
          />
        </div>

        {/* Quick stats */}
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: 10,
              color: DIM,
              padding: '2px 6px',
              borderRadius: 4,
              background: 'var(--surface-2, #181d26)',
            }}
          >
            {ruCount(qualityResult.metadata.totalSets, RU_SETS)}/нед
          </span>
          <span
            style={{
              fontSize: 10,
              color: DIM,
              padding: '2px 6px',
              borderRadius: 4,
              background: 'var(--surface-2, #181d26)',
            }}
          >
            Т/Т: {qualityResult.metadata.pushPullRatio}
          </span>
          <span
            style={{
              fontSize: 10,
              padding: '2px 6px',
              borderRadius: 4,
              background: qualityResult.metadata.hasDeload ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--danger-soft, rgba(255,71,87,0.14))',
              color: qualityResult.metadata.hasDeload ? 'var(--success, #22c55e)' : 'var(--danger, #ef4444)',
            }}
          >
            {qualityResult.metadata.hasDeload ? '✓ Разгрузка' : '✕ Нет разгрузки'}
          </span>
          <span
            style={{
              fontSize: 10,
              padding: '2px 6px',
              borderRadius: 4,
              background:
                qualityResult.metadata.weakPointCoverage >= 80 ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--danger-soft, rgba(255,71,87,0.14))',
              color:
                qualityResult.metadata.weakPointCoverage >= 80 ? 'var(--success, #22c55e)' : 'var(--danger, #ef4444)',
            }}
          >
            Слабые: {qualityResult.metadata.weakPointCoverage}%
          </span>
        </div>
      </div>

      {/* Issues summary */}
      {(criticals.length > 0 || warnings.length > 0) && (
        <div
          style={{
            marginBottom: 10,
            padding: 8,
            borderRadius: 8,
            background: 'var(--danger-soft, rgba(255,71,87,0.14))',
            border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
          }}
        >
          {criticals.length > 0 && (
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--danger, #ef4444)', marginBottom: 4 }}>
              🔴 {criticals.length} критических:
              {criticals.slice(0, 3).map((c, i) => (
                <div key={i} style={{ fontSize: 10, fontWeight: 400, color: 'var(--text, #fff)', marginLeft: 12 }}>
                  {c.message}
                </div>
              ))}
            </div>
          )}
          {warnings.length > 0 && (
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--bb-tint-eab308, #eab308)' }}>
              🟡 {warnings.length} предупреждений
            </div>
          )}
        </div>
      )}

      {/* Per-muscle bars */}
      <div style={{ marginBottom: 10 }}>
        {[...qualityResult.muscles]
          .sort((a, b) => b.weeklySets - a.weeklySets)
          .slice(0, 10)
          .map((m) => {
            const barPct = Math.min(100, m.pctOfMav);
            const barColor =
              m.status === 'exceeding_mrv'
                ? 'var(--danger, #ef4444)'
                : m.status === 'approaching_mrv'
                  ? 'var(--bb-tint-eab308, #eab308)'
                  : m.status === 'below_mev'
                    ? 'var(--bb-tint-f97316, #f97316)'
                    : 'var(--success, #22c55e)';
            return (
              <div key={m.muscle} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                <span style={{ fontSize: 10, color: DIM, width: 70, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {GROUP_RU[m.muscle] || m.muscle}
                  {m.weakPoint ? ' ★' : ''}
                </span>
                <div style={{ flex: 1, height: 4, borderRadius: 2, background: 'var(--surface-2, #181d26)' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${barPct}%`,
                      borderRadius: 2,
                      background: barColor,
                      transition: 'width 0.3s',
                    }}
                  />
                </div>
                <span style={{ fontSize: 10, color: barColor, width: 40, textAlign: 'right' }}>{m.weeklySets}с</span>
              </div>
            );
          })}
      </div>

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button style={{ ...BTN, flex: 1 }} onClick={handleCopy}>
          {copied ? L('✓ Скопировано!', '✓ Copied!') : L('📋 Копировать план', '📋 Copy plan')}
        </button>
        <button style={BTN_GHOST} onClick={handleSaveTxt}>
          {L('📄 Файл (.txt)', '📄 File (.txt)')}
        </button>
        <button style={BTN_GHOST} onClick={handlePrint}>
          🖨 PDF
        </button>
        <button style={BTN_GHOST} data-bb="export-xlsx" onClick={() => void handleXlsx()}>
          📊 XLSX
        </button>
      </div>
      {exportMsg && <div style={{ fontSize: 10.5, color: 'var(--accent, #00e68a)', marginTop: 6 }}>{exportMsg}</div>}
    </div>
  );
};
