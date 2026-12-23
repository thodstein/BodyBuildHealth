/**
 * BbGuardrailsCard.tsx — M-06/D-08 (2026-12-21): guardrails состава тела/питания/кардио.
 * Только ориентиры с id реестра доказательности; не медицинское назначение. RU/EN по locale.
 */
import React, { useMemo } from 'react';
import { useLocale, pick } from '../../../data/interactions-labels';
import {
  bbGuardrailSourceLine,
  buildBBCardioGuideline,
  buildBBGuardrails,
} from '../../../engines/bb/bb-guardrails.engine';
import {
  bbGuardrailSourceLineEn,
  buildBBCardioGuidelineEn,
  buildBBGuardrailsEn,
} from '../../../engines/bb/bb-guardrails-en.engine';

interface BbGuardrailsCardProps {
  plan: any;
  onSendToNutrition?: () => void;
}

export const BbGuardrailsCard: React.FC<BbGuardrailsCardProps> = ({ plan, onSendToNutrition }) => {
  const locale = useLocale();
  const L = (ru: string, en: string) => pick(locale, ru, en);
  const guardrails = useMemo(
    () => (!plan ? [] : locale === 'en' ? buildBBGuardrailsEn(plan) : buildBBGuardrails(plan)),
    [plan, locale],
  );
  const cardio = useMemo(
    () => (!plan ? null : locale === 'en' ? buildBBCardioGuidelineEn(plan) : buildBBCardioGuideline(plan)),
    [plan, locale],
  );
  if (!plan || guardrails.length === 0) return null;
  const srcLine = locale === 'en' ? bbGuardrailSourceLineEn : bbGuardrailSourceLine;
  return (
    <div
      data-bb="bodycomp-guardrails-card"
      role="note"
      style={{
        marginTop: 10,
        padding: 12,
        borderRadius: 14,
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        background: 'var(--surface-subtle, rgba(255,255,255,0.03))',
        color: 'var(--text, #fff)',
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--accent, #00e68a)', marginBottom: 6 }}>
        🧭 {L('Ориентиры состава тела, питания и кардио', 'Body composition, nutrition & cardio guardrails')}
      </div>
      <div
        style={{ fontSize: 11, color: 'var(--text-dim, rgba(255,255,255,0.78))', lineHeight: 1.45, marginBottom: 8 }}
      >
        {L(
          'Это рамки и ориентиры, а не персональная диета или медицинское назначение. Точные цифры — с врачом/диетологом; там, где доказательств нет, честно указано «эвристика/нет данных».',
          'These are frames and guardrails, not a personal diet or medical prescription. Individual numbers — with a doctor/dietitian; where evidence is absent, “heuristic/no data” is stated honestly.',
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {guardrails.map((g) => (
          <div
            key={g.id}
            data-bb-guardrail={g.id}
            style={{
              padding: 8,
              borderRadius: 10,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface, rgba(0,0,0,0.16))',
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 800, marginBottom: 2 }}>{g.titleRu}</div>
            <div style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--text-dim, rgba(255,255,255,0.84))' }}>
              {g.textRu}
            </div>
            <div style={{ fontSize: 10.5, marginTop: 3, color: 'var(--text-dim, rgba(255,255,255,0.64))' }}>
              {srcLine(g.evidenceId)}
            </div>
          </div>
        ))}
      </div>
      {cardio && (
        <div style={{ marginTop: 8, fontSize: 11, lineHeight: 1.45, color: 'var(--text-dim, rgba(255,255,255,0.82))' }}>
          <b>{L('Кардио:', 'Cardio:')}</b> {cardio.linesRu.join(' ')}
        </div>
      )}
      {onSendToNutrition && (
        <button
          type="button"
          data-bb="guardrails-to-nutrition"
          onClick={onSendToNutrition}
          style={{
            marginTop: 10,
            minHeight: 44,
            width: '100%',
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid var(--accent, #00e68a)',
            background: 'var(--accent-soft, rgba(0,230,138,0.12))',
            color: 'var(--accent, #00e68a)',
            fontSize: 12,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          🥗 {L('Передать калораж/белок в план питания →', 'Send calories/protein to nutrition plan →')}
        </button>
      )}
    </div>
  );
};

export default BbGuardrailsCard;
