/**
 * cb-fight-week.tsx — PRO-4: fight-week (14–10 / 9–5 / 4–1) и пост-взвешивание
 * на экране. Раньше протокол существовал только в печати, а регидратация на
 * экране весогонки была рукописной. Здесь — тот же источник, что у печати:
 * combat-fight-week.engine (buildFightWeekProtocol).
 */
import React from 'react';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { buildFightWeekProtocol } from '../../../engines/combat/combat-fight-week.engine';
import { SectionCard, Highlight, TEXT_3 } from './CombatUI';

const PHASE_COLOR: Record<string, string> = {
  last_hard_spar: '#ffa502',
  technical: '#38bdf8',
  no_sc: '#a78bfa',
  weigh_in: '#ff4757',
  fight: '#ff4757',
  post_weigh_in: '#2ed573',
};

const PHASE_RU: Record<string, string> = {
  last_hard_spar: 'последний тяжёлый спарринг',
  technical: 'техническая работа',
  no_sc: 'без S&C',
  weigh_in: 'взвешивание',
  fight: 'бой',
  post_weigh_in: 'после взвешивания',
};

export const CbFightWeekCard: React.FC<{ plan: CombatPlan }> = ({ plan }) => {
  const snap: any = plan?.inputSnapshot || {};
  const protocol = buildFightWeekProtocol({
    fightDate: snap.fightDate ?? null,
    weighInType: snap.weightCutProtocol?.weighInType ?? null,
    bodyweightKg: snap.bodyweightKg ?? snap.bodyweight ?? null,
    lossKg: snap.weightCutProtocol?.targetLossKg ?? snap.weightCutKg ?? null,
    weightCutProtocol: snap.weightCutProtocol ?? null,
  });
  // Невалидная/пустая дата боя — карточка не занимает место.
  if (!protocol.days.length) return null;
  const sameDay = protocol.weighInType === 'same_day_2h';

  return (
    <SectionCard
      icon="🏁"
      title="Бой: неделя и регидратация"
      subtitle={`бой ${protocol.fightDate} · взвешивание ${protocol.weighInDate}${sameDay ? ' (в день)' : ''}`}
      accent
    >
      <div data-cb="fight-week" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {protocol.days.map((d, i) => {
          const col = PHASE_COLOR[d.phase] || '#a78bfa';
          const lines: Array<[string, string]> = [
            ['Зал', d.sc],
            ['Спарринг', d.sparring],
            ['Питание/вода', d.nutrition],
          ];
          return (
            <div
              key={`${d.date}-${d.phase}-${i}`}
              data-cb="fight-day"
              data-phase={d.phase}
              style={{
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: `0.5px solid ${col}33`,
                borderLeft: `3px solid ${col}`,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <Highlight color={col}>Д-{d.daysToFight}</Highlight>
                <span style={{ fontSize: 11, color: TEXT_3, fontVariantNumeric: 'tabular-nums' }}>{d.date}</span>
                <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{d.title}</span>
                <span style={{ fontSize: 9, fontWeight: 700, color: col }}>{PHASE_RU[d.phase] || d.phase}</span>
              </div>
              {lines
                .filter(([, v]) => v && v !== '—')
                .map(([label, v]) => (
                  <div key={label} style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.9, lineHeight: 1.4 }}>
                    <span style={{ color: col, fontWeight: 700 }}>{label}:</span> {v}
                  </div>
                ))}
              {d.checklist.length > 0 && (
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {d.checklist.map((c, ci) => (
                    <span
                      key={ci}
                      style={{
                        fontSize: 10,
                        color: 'var(--text, #f8fafc)',
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        borderRadius: 6,
                        padding: '2px 6px',
                      }}
                    >
                      ☐ {c}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {protocol.rehydration.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--success, #2ed573)' }}>Регидратация после взвешивания</div>
          {protocol.rehydration.map((r, i) => (
            <div
              key={i}
              data-cb="rehydrate-row"
              style={{
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
                lineHeight: 1.4,
                background: 'rgba(34,197,94,0.06)',
                border: '0.5px solid rgba(34,197,94,0.16)',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                padding: '8px 10px',
              }}
            >
              <div>
                <span style={{ fontWeight: 800, color: 'var(--success, #2ed573)' }}>{r.stage}</span> · {r.fluids} · {r.carbs}
              </div>
              <div style={{ fontSize: 10, color: TEXT_3 }}>
                Белок {r.protein} · жиры {r.fat} · клетчатка {r.fiber}
              </div>
              {r.notes.length > 0 && <div style={{ fontSize: 10, color: TEXT_3 }}>{r.notes.join(' ')}</div>}
            </div>
          ))}
        </div>
      )}

      {protocol.notes.length > 0 && (
        <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
          {protocol.notes.map((n, i) => (
            <div key={i}>• {n}</div>
          ))}
        </div>
      )}
      <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>Источник: {protocol.source}</div>
    </SectionCard>
  );
};
