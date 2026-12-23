// CalcPhaseLabCards — карточки анализов по фазам K0–K10 + аддоны классов.
// Единый движок: src/engines/support-phase-labs.engine.ts (канон docs/SUPPORT-PHASE-LABS-PLAN.md).
// Чистый рендер по пропсам: phase/flags/peds/subs/esterHalfLifeHours. Без стора, без эффектов.
import React, { useState } from 'react';
import type { PhaseKey } from '../../../engines/tz-bridge-phase';
import {
  phaseCardsFor,
  addonsFor,
  pctVariantFor,
  isLongEsterHalfLife,
  isInjectableCourse,
  needsLpaBaseline,
  type PhaseLabFlags,
} from '../../../engines/support-phase-labs.engine';
import { buildLabGraphIcs } from '../../../engines/support-plan/calendar-ics';
import { downloadTextFile } from './download-export';
import { useCalcT } from '../support-calc-i18n';

export interface PhaseLabPed {
  id?: string | null;
  pClass?: string | null;
  form?: string | null;
}

interface Props {
  phase: PhaseKey;
  flags?: PhaseLabFlags | null;
  peds?: Array<PhaseLabPed | null | undefined> | null;
  subs?: Array<string | null | undefined> | null;
  esterHalfLifeHours?: number | null;
  /** §6.2: ♀ женские пометки карточек (показываются только при sex=female). */
  sex?: 'male' | 'female';
}

const LPA_DONE_KEY = 'he_phase_labs_lpa_v1';

function readLpaDone(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(LPA_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

const DEFAULT_COLLAPSED_CARDS = new Set(['K3', 'K8', 'K9', 'K10']);

export const CalcPhaseLabCards: React.FC<Props> = ({ phase, flags, peds, subs, esterHalfLifeHours, sex }) => {
  const { t, tf } = useCalcT();
  const [lpaDone, setLpaDone] = useState<boolean>(readLpaDone);
  const [collapsedCards, setCollapsedCards] = useState<Record<string, boolean>>({});
  const [icsFlash, setIcsFlash] = useState('');
  const isCardOpen = (id: string) =>
    collapsedCards[id] !== undefined ? !collapsedCards[id] : !DEFAULT_COLLAPSED_CARDS.has(id);
  const toggleCard = (id: string) => {
    setCollapsedCards((prev) => ({ ...prev, [id]: isCardOpen(id) }));
  };
  const toggleLpa = () => {
    setLpaDone((prev) => {
      const next = !prev;
      try {
        if (typeof localStorage !== 'undefined') {
          if (next) localStorage.setItem(LPA_DONE_KEY, '1');
          else localStorage.removeItem(LPA_DONE_KEY);
        }
      } catch {
        /* стор недоступен — состояние только на сессию */
      }
      return next;
    });
  };
  const pedList = (peds || []).filter(Boolean) as PhaseLabPed[];
  const cards = phaseCardsFor(flags, phase, {
    esterLong: undefined,
    injectable: isInjectableCourse(pedList, flags),
  });
  const activeClasses: string[] = [];
  for (const p of pedList) {
    if (p.id) activeClasses.push(String(p.id));
    if (p.pClass) activeClasses.push(String(p.pClass));
  }
  for (const s of subs || []) {
    if (s) activeClasses.push(String(s));
  }
  const addons = addonsFor(activeClasses);
  const pctV = pctVariantFor(
    typeof esterHalfLifeHours === 'number' ? isLongEsterHalfLife(esterHalfLifeHours) : undefined,
  );
  if (cards.length === 0 && addons.length === 0) return null;

  const exportLabIcs = () => {
    const res = buildLabGraphIcs(cards, addons, {
      anchorDate: new Date(),
      horizonDays: 365,
      alarmMinutesBefore: 1440,
    });
    if (res.eventCount === 0) {
      setIcsFlash(t('Нет активных карточек анализов для экспорта.'));
      setTimeout(() => setIcsFlash(''), 3000);
      return;
    }
    const filename = 'support-lab-schedule.ics';
    const ok = downloadTextFile(filename, res.ics, 'text/calendar;charset=utf-8');
    setIcsFlash(
      ok ? tf('Скачано: {name} ({n} событий)', { name: filename, n: res.eventCount }) : t('Не удалось скачать файл'),
    );
    setTimeout(() => setIcsFlash(''), 3000);
  };

  return (
    <div
      style={{
        padding: '8px 9px',
        borderRadius: 8,
        background: 'rgba(96,165,250,0.10)',
        border: '1px solid rgba(96,165,250,0.18)',
        marginBottom: 4,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 4,
        }}
      >
        <div style={{ fontSize: 10, fontWeight: 800, color: '#93c5fd' }}>📋 Анализы по фазам ({cards.length})</div>
        <button
          type="button"
          data-lab-ics="1"
          onClick={exportLabIcs}
          style={{
            minHeight: 44,
            padding: '8px 10px',
            borderRadius: 10,
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
            background: 'rgba(96,165,250,0.12)',
            border: '1px solid rgba(96,165,250,0.32)',
            color: '#93c5fd',
          }}
        >
          {t('📅 В календарь (.ics)')}
        </button>
      </div>
      {icsFlash && (
        <div
          data-lab-ics-flash
          role="status"
          aria-live="polite"
          style={{ fontSize: 10, color: '#a5b4fc', marginBottom: 4, lineHeight: 1.4 }}
        >
          {icsFlash}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {cards.map((card) => {
          const showLpa = needsLpaBaseline(lpaDone);
          const groups =
            card.id === 'K0' && !showLpa
              ? card.groups
                  .map((gr) => ({ ...gr, items: gr.items.filter((m) => !/лп\(a\)|lp\(a\)/i.test(m.marker)) }))
                  .filter((gr) => gr.items.length > 0)
              : card.groups;
          const open = isCardOpen(card.id);
          const itemCount = groups.reduce((acc, g) => acc + g.items.length, 0);
          return (
            <div
              key={card.id}
              data-phase-lab-card={card.id}
              style={{
                padding: '5px 7px',
                borderRadius: 6,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div
                role="button"
                tabIndex={0}
                aria-expanded={open}
                data-phase-lab-toggle={card.id}
                onClick={() => toggleCard(card.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleCard(card.id);
                  }
                }}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 6,
                  cursor: 'pointer',
                  fontSize: 9.5,
                  fontWeight: 700,
                  color: '#bfdbfe',
                  marginBottom: open || (sex === 'female' && card.femaleNote) ? 2 : 0,
                  lineHeight: 1.4,
                }}
              >
                <span>
                  {card.id} · {card.title} <span style={{ color: '#60a5fa', fontWeight: 600 }}>· {card.when}</span>
                </span>
                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {itemCount} · {open ? '▲' : '▼'}
                </span>
              </div>
              {card.id === 'K6' && pctV !== 'unknown' && (
                <div style={{ fontSize: 9, color: '#fbbf24', marginBottom: 2 }}>
                  Ваш вариант: {pctV === 'hcg-bridge' ? 'hCG-bridge (длинные эфиры)' : 'SERM сразу (короткие эфиры)'}
                </div>
              )}
              {sex === 'female' && card.femaleNote && (
                <div
                  data-female-note={card.id}
                  style={{
                    fontSize: 9,
                    color: '#f9a8d4',
                    lineHeight: 1.45,
                    marginBottom: 2,
                    padding: '4px 6px',
                    borderRadius: 4,
                    background: 'rgba(244,114,182,0.08)',
                    border: '1px solid rgba(244,114,182,0.18)',
                  }}
                >
                  {card.femaleNote}
                </div>
              )}
              {open &&
                groups.map((gr, gi) => (
                  <div key={gi} style={{ marginTop: 3 }}>
                    <div style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.72)' }}>{gr.label}</div>
                    {gr.items.map((m, mi) => (
                      <div
                        key={mi}
                        style={{
                          fontSize: 9,
                          color: 'rgba(255,255,255,0.82)',
                          lineHeight: 1.55,
                          paddingLeft: 6,
                          borderLeft: '2px solid rgba(96,165,250,0.25)',
                          marginBottom: 2,
                        }}
                      >
                        <b style={{ color: '#e2e8f0' }}>{m.marker}</b>
                        {m.target && <span style={{ color: '#4ade80' }}> · 🎯 {m.target}</span>}
                        {m.why && <span style={{ color: 'rgba(255,255,255,0.68)' }}> — {m.why}</span>}
                        {m.red && <div style={{ color: '#fca5a5' }}>⚠ {m.red}</div>}
                      </div>
                    ))}
                  </div>
                ))}
              {card.id === 'K0' && open && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 3,
                    fontSize: 9,
                    color: 'rgba(255,255,255,0.75)',
                    minHeight: 44,
                    cursor: 'pointer',
                  }}
                >
                  <input type="checkbox" checked={lpaDone} onChange={toggleLpa} style={{ width: 16, height: 16 }} />
                  Лп(a) уже сдан (раз в жизни) — скрыть строку
                </label>
              )}
              {open && card.rxNote && <div style={{ fontSize: 9, color: '#fbbf24', marginTop: 2 }}>{card.rxNote}</div>}
              {open && (card.preanalytics?.length || 0) > 0 && (
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginTop: 2 }}>
                  {(card.preanalytics || []).map((p, pi) => (
                    <div key={pi}>• {p}</div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {addons.length > 0 && (
        <div style={{ marginTop: 4 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: '#93c5fd', marginBottom: 3 }}>
            💊 Добавки по вашим препаратам ({addons.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {addons.map((a) => (
              <div
                key={a.key}
                data-phase-lab-addon={a.key}
                style={{
                  padding: '5px 7px',
                  borderRadius: 6,
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 9.5, fontWeight: 700, color: '#bfdbfe', marginBottom: 1 }}>
                  {a.label}{' '}
                  <span style={{ color: 'rgba(255,255,255,0.65)', fontWeight: 600 }}>→ {a.attachTo.join(', ')}</span>
                </div>
                {a.items.map((m, mi) => (
                  <div
                    key={mi}
                    style={{
                      fontSize: 9,
                      color: 'rgba(255,255,255,0.82)',
                      lineHeight: 1.55,
                      paddingLeft: 6,
                      borderLeft: '2px solid rgba(96,165,250,0.25)',
                      marginBottom: 2,
                    }}
                  >
                    <b style={{ color: '#e2e8f0' }}>{m.marker}</b>
                    {m.target && <span style={{ color: '#4ade80' }}> · 🎯 {m.target}</span>}
                    {m.red && <div style={{ color: '#fca5a5' }}>⚠ {m.red}</div>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
