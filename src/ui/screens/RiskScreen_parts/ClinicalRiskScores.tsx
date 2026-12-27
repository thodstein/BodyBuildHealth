/**
 * ClinicalRiskScores.tsx — «Клиническая оценка (доказательные шкалы)» для экрана
 * «Риски»: 5 блоков доказательного слоя (ССЗ-контекст, печень/FIB-4, почки
 * KDIGO 2024, гематокрит, HPG-ось) из `evaluateClinicalRiskScores`.
 *
 * Только отображение: никаких «процентов риска» и интерактивных действий.
 * Данные — из `useDataLink()` (`labs`, `profile.settings.personal.age/sex`,
 * `course`). Токены — CSS-переменные с фолбэками; на 390×844 карточки
 * переносятся в столбец (flex-wrap + minWidth: 0 + word-break).
 */
import React, { useMemo } from 'react';
import { useDataLink } from '../../../core/data-link';
import {
  evaluateClinicalRiskScores,
  type ClinicalRiskBlock,
  type ClinicalRiskStatus,
} from '../../../engines/clinical-risk-scores';

const STATUS_LABEL: Record<ClinicalRiskStatus, string> = {
  ok: 'в норме',
  attention: 'внимание',
  high: 'отклонение',
  unknown: 'нет данных',
};

/** Текст статуса блока для бейджа и тестов. */
export function clinicalStatusLabel(status: ClinicalRiskStatus): string {
  return STATUS_LABEL[status] ?? STATUS_LABEL.unknown;
}

const STATUS_PALETTE: Record<ClinicalRiskStatus, { color: string; bg: string; border: string }> = {
  ok: {
    color: 'var(--accent, #22c55e)',
    bg: 'rgba(34, 197, 94, 0.10)',
    border: 'rgba(34, 197, 94, 0.30)',
  },
  attention: {
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.10)',
    border: 'rgba(245, 158, 11, 0.30)',
  },
  high: {
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.10)',
    border: 'rgba(239, 68, 68, 0.30)',
  },
  unknown: {
    color: 'var(--text-dim, rgba(248,250,252,0.68))',
    bg: 'var(--surface-subtle, rgba(255,255,255,0.045))',
    border: 'var(--border-subtle, rgba(255,255,255,0.08))',
  },
};

const CARD_STYLE: React.CSSProperties = {
  flex: '1 1 280px',
  minWidth: 0,
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: '12px 14px',
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  color: 'var(--text, #f8fafc)',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const DIM_TEXT = 'var(--text-dim, rgba(248,250,252,0.68))';

const ClinicalRiskCard: React.FC<{ block: ClinicalRiskBlock }> = ({ block }) => {
  const palette = STATUS_PALETTE[block.status] ?? STATUS_PALETTE.unknown;
  return (
    <article
      data-clinical-score={block.id}
      data-clinical-status={block.status}
      style={{ ...CARD_STYLE, border: `1px solid ${palette.border}` }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 8px', minWidth: 0 }}>
        <h4
          style={{
            margin: 0,
            flex: '1 1 170px',
            minWidth: 0,
            fontSize: 13.5,
            fontWeight: 800,
            lineHeight: 1.35,
            color: 'var(--text, #f8fafc)',
          }}
        >
          {block.title}
        </h4>
        <span
          style={{
            flexShrink: 0,
            padding: '3px 9px',
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 800,
            lineHeight: 1.3,
            color: palette.color,
            background: palette.bg,
            border: `1px solid ${palette.border}`,
          }}
        >
          {clinicalStatusLabel(block.status)}
        </span>
      </div>

      {block.value ? (
        <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.35, color: 'var(--text, #f8fafc)' }}>
          {block.value}
        </div>
      ) : null}

      <div style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--text, #f8fafc)' }}>{block.summary}</div>

      {block.details.length > 0 ? (
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 3 }}>
          {block.details.map((line, i) => (
            <li key={i} style={{ fontSize: 12, lineHeight: 1.45, color: DIM_TEXT }}>
              {line}
            </li>
          ))}
        </ul>
      ) : null}

      {block.evidence.length > 0 ? (
        <div
          style={{
            marginTop: 2,
            paddingTop: 6,
            borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            display: 'grid',
            gap: 3,
          }}
        >
          {block.evidence.map((line, i) => (
            <div key={i} style={{ fontSize: 10.5, lineHeight: 1.45, color: DIM_TEXT }}>
              {line}
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
};

export const ClinicalRiskScores: React.FC = () => {
  const linked = useDataLink();
  const labs = linked?.labs ?? [];
  const course = linked?.course ?? [];
  const personal = linked?.profile?.settings?.personal;
  const age = typeof personal?.age === 'number' ? personal.age : undefined;
  const sex = personal?.sex === 'female' ? 'female' : personal?.sex === 'male' ? 'male' : undefined;

  /** Вход движка курса — только `substanceId` (остальные поля строки не читаются). */
  const courseInput = useMemo(
    () => (Array.isArray(course) ? course.map((c) => ({ substanceId: c?.substanceId })) : []),
    [course],
  );

  const result = useMemo(
    () => evaluateClinicalRiskScores({ labs, age, sex, course: courseInput }),
    [labs, age, sex, courseInput],
  );

  return (
    <section
      className="clinical-risk-scores"
      aria-label="Клиническая оценка (доказательные шкалы)"
      style={{
        display: 'grid',
        gap: 10,
        width: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        color: 'var(--text, #f8fafc)',
      }}
    >
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 10px', minWidth: 0 }}>
        <h3
          style={{
            margin: 0,
            fontSize: 15,
            fontWeight: 800,
            lineHeight: 1.3,
            color: 'var(--text, #f8fafc)',
          }}
        >
          🩺 Клиническая оценка (доказательные шкалы)
        </h3>
        <span style={{ fontSize: 12, lineHeight: 1.4, color: DIM_TEXT }}>
          Не диагноз и не назначение; интерпретация — с врачом.
        </span>
      </header>

      <p
        role="note"
        data-clinical-disclaimer=""
        style={{
          margin: 0,
          padding: '10px 12px',
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          color: DIM_TEXT,
          fontSize: 12,
          lineHeight: 1.5,
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
        }}
      >
        {result.disclaimer}
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', gap: 10, minWidth: 0 }}>
        {result.blocks.map((block) => (
          <ClinicalRiskCard key={block.id} block={block} />
        ))}
      </div>

      {result.sources.length > 0 ? (
        <div
          data-clinical-sources=""
          style={{
            display: 'grid',
            gap: 2,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: DIM_TEXT }}>Источники (PMID/DOI)</div>
          {result.sources.map((src, i) => (
            <div
              key={i}
              style={{
                fontSize: 10.5,
                lineHeight: 1.45,
                color: DIM_TEXT,
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
              }}
            >
              {src}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
};
