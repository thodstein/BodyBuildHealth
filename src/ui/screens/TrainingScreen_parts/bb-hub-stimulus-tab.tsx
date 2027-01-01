/**
 * bb-hub-stimulus-tab.tsx — таб «Стимул-карта» (волна 3 плана хабов: декомпозиция).
 *
 * Перенос разметки 1:1 из `BBDiagnosticsHub.tsx`: карта «где теряется рост» строится
 * по аудиту портфеля плана, объёмов здесь нет (они в 6-м табе и в Объём-хабе).
 * Компонент без состояния: всё приходит пропсами, поэтому словари/движки остаются
 * в хабе, а здесь только рендер.
 */
import React from 'react';

export interface BbStimulusTabProps {
  /** Отчёт диагностики: stimulus (global/issues/noPlan/bfrEligible). */
  report: {
    stimulus: {
      global: { lengthened: number; midRange: number; shortened: number; compound: number; isolation: number };
      issues: string[];
      /** Плана нет — карта строится не по чему (движок отдаёт флаг, может отсутствовать). */
      noPlan?: boolean;
      bfrEligible: string[];
    };
  };
  /** Аудит портфеля плана (byMuscle) или null, если плана нет. */
  planAudit: {
    byMuscle: Record<string, {
      totalSets: number;
      lengthened: number;
      shortened: number;
      avgSfr?: number | null;
      angleCoverage: { covered: number; total: number; missing: string[] };
      strictCoverage: { covered: number; total: number; missing: string[] };
    }>;
  } | null;
  /** Баланс плана (issues) или null. */
  balance: { issues: string[] } | null;
  /** Русские названия мышц — словарь живёт в хабе. */
  muscleLabelRu: Record<string, string>;
}

export const BbStimulusTab: React.FC<BbStimulusTabProps> = ({ report, planAudit, balance, muscleLabelRu: MUSCLE_LABEL_RU }) => (
  <div className="bb-lab-tabbody bb-lab-tab-stimulus">
    <div className="bb-lab-section-title" role="heading" aria-level={3}>Стимул-карта — где теряется рост (из плана, без объёмов)</div>
    <div className="bb-lab-card bb-lab-stim-summary">
      <div className="bb-lab-micro">Всего: растянутых {report.stimulus.global.lengthened} · средних {report.stimulus.global.midRange} · пиковых {report.stimulus.global.shortened} · база {report.stimulus.global.compound} / изоляция {report.stimulus.global.isolation}</div>
      <div className="bb-lab-line bb-lab-mt4" data-tone={report.stimulus.noPlan ? 'faint' : report.stimulus.issues.length ? 'warn' : 'ok'}>{report.stimulus.noPlan ? 'Нет плана — анализировать нечего. Собери план в ББ-авто, вернись сюда: карта покажет перекос растянутых/пиковых.' : report.stimulus.issues.join(' · ') || 'Стимул сбалансирован'}</div>
      {report.stimulus.bfrEligible.length > 0 && <div className="bb-lab-line bb-lab-mt4" data-tone="accent">Жгуты подходят: {report.stimulus.bfrEligible.join(', ')} (20–30%, схема 30-15-15-15, пауза 30 с)</div>}
      <div className="bb-lab-line bb-lab-mt6" data-bb="stimulus-chip">Разбор каждого упражнения — во вкладке <b>Разбор → Аудит портфеля</b> (здесь карта, без дублей).</div>
    </div>
    {planAudit ? (
      <div className="bb-lab-grid bb-lab-grid--1 bb-lab-mb6 bb-lab-stim-map" data-bb="stimulus-map">
        {Object.entries(planAudit.byMuscle).map(([m, bm]) => {
          const lenPct = bm.totalSets ? Math.round((bm.lengthened / bm.totalSets) * 100) : 0;
          const badLen = bm.totalSets >= 6 && lenPct < 30;
          const badAngle = bm.angleCoverage.total > 1 && bm.angleCoverage.covered === 1 && bm.totalSets >= 6;
          const badStrict = bm.strictCoverage.total > 0 && bm.strictCoverage.covered === 0 && bm.totalSets >= 6;
          const badShort = bm.totalSets >= 6 && bm.shortened === 0;
          const bad = badLen || badAngle || badStrict || badShort;
          return (
            <div key={m} className={`bb-lab-card bb-lab-stim-row${bad ? ' is-warn' : ''}`}>
              <b className="bb-lab-stim-row__name">{MUSCLE_LABEL_RU[m] || m}</b>
              <span className="bb-lab-stim-row__stats" data-tone={bad ? 'warn' : 'ok'}>{bm.totalSets} сет · SFR {bm.avgSfr ?? '—'} · раст. {lenPct}% · углы {bm.angleCoverage.covered}/{bm.angleCoverage.total} · строгие {bm.strictCoverage.covered}/{bm.strictCoverage.total}</span>
              {bad && (
                <div className="bb-lab-micro bb-lab-mt2" data-tone="warn">
                  Чинить: {[badLen ? 'добавь растянутую (наклон 30°/RDL/разводка с паузой)' : null, badAngle ? `второй угол (нет: ${bm.angleCoverage.missing.slice(0, 2).join(', ')})` : null, badStrict ? `строгая группа (нет: ${bm.strictCoverage.missing.slice(0, 2).join(', ')})` : null, badShort ? 'пиковая (сечка): добей изоляцией с паузой в пике' : null].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
          );
        })}
      </div>
    ) : (
      <div className="bb-lab-callout">Нет плана ББ — собери в ББ-авто, карта построится по упражнениям.</div>
    )}
    <div className="bb-lab-callout">
      План-баланс: {balance ? balance.issues.slice(0, 2).join(' · ') : '— нет плана (собери в ББ-авто)'} · Объёмы MEV/MRV — <b>Объём-хаб</b> · Качество плана — <b>→ Качество</b>
    </div>
  </div>
);

export default BbStimulusTab;
