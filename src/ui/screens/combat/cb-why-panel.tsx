/**
 * cb-why-panel.tsx — «Почему так» для плана единоборств.
 *
 * Тонкая презентационная оболочка над `combat-explanations`: движок решает,
 * что реально попало в план и каких данных не хватает, здесь — только
 * сворачиваемая карточка в сводке и компактный аккордеон в карточке
 * упражнения. Никаких нативных контролов и собственной арифметики.
 */
import React, { useId, useMemo, useState } from 'react';
import type { CombatExercise, CombatPlan } from '../../../engines/combat/combat.types';
import type { CombatExplanationItem } from '../../../engines/combat/combat-explanations';
import {
  COMBAT_PED_DISCLAIMER,
  buildCombatExplanations,
  combatDataGaps,
  combatExerciseWhy,
} from '../../../engines/combat/combat-explanations';
import { ACCENT, InfoBanner } from './CombatUI';

const whyItem = (it: CombatExplanationItem, key: string) => (
  <div
    key={key}
    className="cb-why-item"
    data-why-id={it.id}
    data-why-active={it.active ? 'true' : 'false'}
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 3,
      padding: '7px 9px',
      borderRadius: 8,
      background: it.active ? 'var(--surface-subtle, rgba(255,255,255,0.045))' : 'rgba(245,158,11,0.04)',
      border: it.active ? '1px solid var(--border-subtle, rgba(255,255,255,0.08))' : '1px dashed rgba(245,158,11,0.22)',
      opacity: it.active ? 1 : 0.82,
    }}
  >
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{it.label}:</span>
      <span style={{ fontSize: 11.5, fontWeight: 700, color: it.active ? 'var(--accent-purple, #a78bfa)' : 'var(--warning, #ffa502)' }}>{it.value}</span>
      {!it.active && (
        <span
          style={{
            fontSize: 9.5,
            fontWeight: 800,
            color: 'var(--warning, #ffa502)',
            background: 'rgba(245,158,11,0.10)',
            border: '0.5px solid rgba(245,158,11,0.24)',
            borderRadius: 6,
            padding: '2px 6px',
            whiteSpace: 'nowrap',
          }}
        >
          {it.id === 'pedDisclaimer' ? 'граница' : 'не применено'}
        </span>
      )}
      <span
        className="cb-why-basis"
        style={{
          marginLeft: 'auto',
          fontSize: 9.5,
          fontWeight: 700,
          color: 'var(--accent-purple, #a78bfa)',
          background: 'rgba(167,139,250,0.10)',
          border: '0.5px solid rgba(167,139,250,0.20)',
          borderRadius: 6,
          padding: '2px 6px',
          whiteSpace: 'nowrap',
        }}
      >
        {it.basis}
      </span>
    </div>
    <span style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', opacity: 0.78, lineHeight: 1.4 }}>{it.effect}</span>
  </div>
);

export const CbWhyPanel: React.FC<{ plan: CombatPlan }> = ({ plan }) => {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const groups = useMemo(() => buildCombatExplanations(plan), [plan]);
  const gaps = useMemo(() => combatDataGaps(plan), [plan]);
  const activeCount = useMemo(() => groups.reduce((n, g) => n + g.items.filter((it) => it.active).length, 0), [groups]);
  const teaser = useMemo(() => {
    const out: { key: string; label: string; value: string }[] = [];
    for (const g of groups) {
      for (const it of g.items) {
        if (!it.active) continue;
        out.push({ key: `${g.id}-${it.id}`, label: it.label, value: it.value });
        if (out.length >= 2) return out;
      }
    }
    return out;
  }, [groups]);

  return (
    <div
      className="cb-why-panel"
      data-cb="why-panel"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '8px 10px',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
        border: '0.5px solid rgba(167,139,250,0.22)',
      }}
    >
      <button
        type="button"
        className="cb-why-toggle"
        data-cb="why-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          width: '100%',
          minHeight: 44,
          padding: '10px 12px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          border: '0.5px solid rgba(167,139,250,0.24)',
          background: 'rgba(167,139,250,0.10)',
          color: 'var(--text, #f8fafc)',
          fontSize: 12,
          fontWeight: 800,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span>🧠 Почему так: пояснения ({activeCount})</span>
        <span aria-hidden style={{ fontSize: 11, color: ACCENT }}>
          {open ? '▲' : '▼'}
        </span>
      </button>

      {!open && teaser.length > 0 && (
        <div
          className="cb-why-teaser"
          data-cb="why-teaser"
          style={{
            fontSize: 10.5,
            color: 'var(--text, #f8fafc)',
            opacity: 0.75,
            lineHeight: 1.35,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {teaser.map((t, i) => (
            <React.Fragment key={t.key}>
              {i > 0 ? ' · ' : ''}• {t.label}: {t.value}
            </React.Fragment>
          ))}
        </div>
      )}

      {open && (
        <div id={bodyId} className="cb-why-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {groups.map((g) => {
            const isPed = g.id === 'ped';
            return (
              <div
                key={g.id}
                className="cb-why-group"
                data-why-group={g.id}
                style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 800,
                    color: 'var(--accent-purple, #a78bfa)',
                  }}
                >
                  <span aria-hidden>{g.icon}</span>
                  <span>{g.title}</span>
                </div>
                {g.items.map((it, i) => whyItem(it, `${g.id}-${it.id}-${i}`))}
                {!g.items.length && !isPed && (
                  <div style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', opacity: 0.6, lineHeight: 1.4 }}>
                    Параметры не заданы.
                  </div>
                )}
                {isPed && (
                  <InfoBanner tone="warn">
                    <span style={{ fontSize: 12 }}>{COMBAT_PED_DISCLAIMER}</span>
                  </InfoBanner>
                )}
              </div>
            );
          })}

          {gaps.length > 0 && (
            <div
              className="cb-why-gap"
              data-cb="why-gaps"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                padding: '8px 10px',
                borderRadius: 8,
                background: 'rgba(245,158,11,0.07)',
                border: '0.5px solid rgba(245,158,11,0.24)',
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--warning, #ffa502)' }}>⚠️ Нет данных</div>
              {gaps.map((gap) => (
                <div
                  key={gap.id}
                  data-gap-id={gap.id}
                  style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', opacity: 0.82, lineHeight: 1.4 }}
                >
                  • {gap.text}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const CbExerciseWhy: React.FC<{ ex: CombatExercise; plan: CombatPlan; week?: number }> = ({
  ex,
  plan,
  week,
}) => {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  // Пояснение считается только при раскрытии — карточка упражнения дешёвая в закрытом виде.
  const why = useMemo(() => (open ? combatExerciseWhy(ex, plan, week) : null), [open, ex, plan, week]);

  return (
    <div style={{ marginTop: 6 }}>
      <button
        type="button"
        className="cb-ex-why"
        data-cb="ex-why"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 44,
          padding: '8px 12px',
          borderRadius: 8,
          border: '0.5px solid rgba(167,139,250,0.22)',
          background: 'rgba(167,139,250,0.07)',
          color: 'var(--accent-purple, #a78bfa)',
          fontSize: 11,
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        ❓ Почему так?
      </button>
      {open && why && (
        <div
          id={bodyId}
          className="cb-ex-why-body"
          data-cb="ex-why-body"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            marginTop: 6,
            padding: '8px 10px',
            borderRadius: 8,
            border: '0.5px solid rgba(167,139,250,0.20)',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
          }}
        >
          {why.lines.map((line, i) => (
            <div key={`${line.label}-${i}`} style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>
              <span style={{ fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>{line.label}:</span> {line.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
