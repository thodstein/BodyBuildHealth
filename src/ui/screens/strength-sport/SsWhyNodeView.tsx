/**
 * SsWhyNodeView.tsx — узел пояснения «Почему?» StrengthSportPlanView
 * (вынесен из StrengthSportPlanView.tsx без изменения поведения).
 */
import React from 'react';
import type { StrengthSportExplanationNode } from '../../../engines/strength-sport/strength-sport-plan-explanations.engine';
import type { StrengthSportWorkMode } from './strength-sport-params-schema';
import { TEXT_2 } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

const WHY_EVIDENCE_LEVEL_RU: Record<string, string> = {
  high: 'высокий',
  moderate: 'средний',
  low: 'низкий',
  very_low: 'очень низкий',
  expert: 'экспертное/правила',
  heuristic: 'эвристика',
  no_data: 'нет данных',
};

const WHY_PROVENANCE_RU: Record<string, string> = {
  trace: 'trace · decisionTrace',
  derived: 'derived · по фактам плана',
  manual: 'manual · ручная правка',
};

/** В «Быстром» детали сокращаются, но safety/предупреждения/пробелы не скрываются. */
const WHY_SAFETY_DETAIL_RE =
  /(safety|безопасн|травм|исключ|боль|красн|placeholder|демо|предупрежд|пробел|\bgap\b|ручн)/i;

function whyUncertaintyRu(level: string): string {
  if (level === 'derived') return 'производное (расчёт)';
  return WHY_EVIDENCE_LEVEL_RU[level] || level;
}

/** Безопасное построение узла пояснения: ошибка движка не должна ломать PlanView. */
export function safeExplainNode(
  build: () => StrengthSportExplanationNode,
  fallbackTitle: string,
): StrengthSportExplanationNode {
  try {
    return build();
  } catch {
    // Fallback хранится в каноническом RU (source-of-truth) и переводится на рендере через useSsT().
    return {
      id: 'why-unavailable',
      level: 'plan',
      title: fallbackTitle,
      summary: 'Пояснение недоступно: нет данных.',
      details: [],
      source: ['источник не указан'],
      provenance: 'derived',
      dataGaps: ['не удалось построить пояснение'],
    };
  }
}

/** Рендер узла L0–L5 в листе «Почему?» (summary всегда видим, детали по workMode). */
export const SsWhyNodeView: React.FC<{ node: StrengthSportExplanationNode; workMode: StrengthSportWorkMode }> = ({
  node,
  workMode,
}) => {
  const { L } = useSsT();
  const isQuick = workMode === 'quick';
  const allDetails = Array.isArray(node.details) ? node.details.filter((d) => typeof d === 'string' && d.trim()) : [];
  let shownDetails: string[] = allDetails;
  if (isQuick) {
    const picked: string[] = [];
    for (const d of allDetails.slice(0, 2)) if (!picked.includes(d)) picked.push(d);
    for (const d of allDetails) {
      if (WHY_SAFETY_DETAIL_RE.test(d) && !picked.includes(d)) picked.push(d);
    }
    shownDetails = picked.slice(0, 8);
  }
  const hiddenDetails = allDetails.length - shownDetails.length;
  const handEdited = node.handEdited === true || node.provenance === 'manual';
  const sources = Array.isArray(node.source) ? node.source.filter((s) => typeof s === 'string' && s.trim()) : [];
  const shownSources = isQuick ? sources.slice(0, 1) : sources;
  const gaps = Array.isArray(node.dataGaps) ? node.dataGaps.filter((g) => typeof g === 'string' && g.trim()) : [];
  return (
    <div
      data-ss="why-node"
      data-node-id={node.id}
      data-level={node.level}
      data-provenance={node.provenance}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '10px 12px',
        borderRadius: 12,
        background: 'var(--ss-neutral-soft, rgba(255,255,255,0.06))',
        border: '1px solid var(--ss-neutral-border, rgba(255,255,255,0.12))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <div
          data-ss="why-node-title"
          style={{
            flex: '1 1 160px',
            minWidth: 0,
            fontSize: 14,
            fontWeight: 800,
            color: 'var(--text, #f8fafc)',
            lineHeight: 1.3,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {node.title}
        </div>
        {handEdited && (
          <span
            data-ss="why-hand-edited"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--ss-warn)',
              border: '1px solid var(--ss-warn-border)',
              borderRadius: 999,
              padding: '2px 8px',
              whiteSpace: 'nowrap',
            }}
          >
            {L('изменено вручную')}
          </span>
        )}
        <span
          data-ss="why-node-provenance"
          style={{ fontSize: 12, color: TEXT_2, lineHeight: 1.4, opacity: 0.86, whiteSpace: 'nowrap' }}
        >
          {L(WHY_PROVENANCE_RU[node.provenance] || node.provenance)}
        </span>
      </div>
      <div
        data-ss="why-node-summary"
        style={{ fontSize: 13.5, color: 'var(--text, #f8fafc)', lineHeight: 1.5, overflowWrap: 'anywhere' }}
      >
        {L(node.summary)}
      </div>
      {handEdited && (
        <div data-ss="why-hand-edited-note" style={{ fontSize: 12.5, color: 'var(--ss-warn)', lineHeight: 1.45 }}>
          {L('Значение изменено вручную относительно расчётного — формула может не совпадать с фактом сета.')}
        </div>
      )}
      {shownDetails.length > 0 && (
        <div data-ss="why-node-details" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {shownDetails.map((d, i) => (
            <div key={i} style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
              {d}
            </div>
          ))}
          {hiddenDetails > 0 && (
            <div style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45, opacity: 0.86 }}>
              {L(
                `Кратко: ещё ${hiddenDetails} деталей — переключите режим «Про», чтобы увидеть всё.`,
                `Brief: ${hiddenDetails} more details — switch to Pro mode to see everything.`,
              )}
            </div>
          )}
        </div>
      )}
      {node.evidence && (
        <div
          data-ss="why-node-evidence"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            fontSize: 12.5,
            color: TEXT_2,
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
          }}
        >
          <div data-ss="why-node-evidence-level">
            {L('Уровень:')} {L(WHY_EVIDENCE_LEVEL_RU[node.evidence.level] || node.evidence.level)}
            {node.evidence.tag ? L(` · тег ${node.evidence.tag}`, ` · tag ${node.evidence.tag}`) : ''}
          </div>
          {node.evidence.source ? (
            <div>
              {L('Источник:')} {node.evidence.source}
            </div>
          ) : null}
          {node.evidence.design ? (
            <div>
              {L('Дизайн:')} {node.evidence.design}
            </div>
          ) : null}
          {node.evidence.note ? (
            <div>
              {L('Оговорка:')} {node.evidence.note}
            </div>
          ) : null}
        </div>
      )}
      {node.uncertainty && (
        <div
          data-ss="why-node-uncertainty"
          style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45, overflowWrap: 'anywhere' }}
        >
          {L('Уровень/оговорка:')} {L(whyUncertaintyRu(node.uncertainty.level))}
          {node.uncertainty.note ? ` · ${node.uncertainty.note}` : ''}
        </div>
      )}
      {shownSources.length > 0 && (
        <div
          data-ss="why-node-sources"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            fontSize: 12,
            color: TEXT_2,
            lineHeight: 1.45,
            opacity: 0.86,
            overflowWrap: 'anywhere',
          }}
        >
          <div style={{ fontWeight: 700 }}>{L('Источники (репозиторий):')}</div>
          {shownSources.map((s, i) => (
            <div key={i}>· {L(s)}</div>
          ))}
          {isQuick && sources.length > shownSources.length && (
            <div>
              {L(
                `Кратко: ещё ${sources.length - shownSources.length} источников — режим «Про».`,
                `Brief: ${sources.length - shownSources.length} more sources — Pro mode.`,
              )}
            </div>
          )}
        </div>
      )}
      {gaps.length > 0 && (
        <div
          data-ss="why-node-gaps"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            fontSize: 12.5,
            color: 'var(--ss-warn)',
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
          }}
        >
          <div style={{ fontWeight: 700 }}>{L('Пробелы / нет данных:')}</div>
          {gaps.map((g, i) => (
            <div key={i}>· {L(g)}</div>
          ))}
        </div>
      )}
    </div>
  );
};
