/**
 * combat-annual-card.tsx — ЕДИНЫЙ годовой ATR-блок.
 *
 * Раньше он рендерился дважды почти дословно (CombatPlanView + шаг «Экспорт»
 * конструктора) и разъехался: в экспорте не было селекта приоритета боя, из-за
 * чего второй (secondary) бой оттуда добавить было нельзя. Теперь копия одна.
 */
import React from 'react';
import { SectionCard, Badge, BTN_SMALL, INPUT, CombatPopupSelect, Highlight, PHASE_RU, ruLabel, TEXT_3 } from './CombatUI';
import { annualCBPhaseForWeek, annualResidualNote } from '../../../engines/combat/combat-annual';
import { localIsoDate } from '../../../core/local-date';
import { ruCount, RU_SETS, RU_BLOCKS } from '../../../engines/ru-plural';

export interface AnnualCardProps {
  annual: any;
  onBuildATR?: () => void;
  annualWeeks?: number;
  setAnnualWeeks?: (n: number) => void;
  annualCycles?: number;
  setAnnualCycles?: (n: number) => void;
  startDate?: string;
  competitionName?: string;
  setCompetitionName?: (s: string) => void;
  competitionDate?: string;
  setCompetitionDate?: (s: string) => void;
  competitionWeight?: string;
  setCompetitionWeight?: (s: string) => void;
  competitionPriority?: 'main' | 'secondary';
  setCompetitionPriority?: (p: 'main' | 'secondary') => void;
  onAddCompetition?: () => void;
  onRemoveCompetition?: (id: string) => void;
  onRemoveAnnual?: () => void;
  /** Сколько циклов в годе — для подписи Issurin-остатка. */
  annualCyclesHint?: number;
  onPrintAnnual?: () => void;
  onDownloadIcs?: () => void;
  /** Э5.2: собрать CombatPlan на каждый блок года. */
  onBuildPlans?: () => void;
  /** Э5.2: печать плана конкретного блока. */
  onPrintBlock?: (block: any) => void;
  /** Э5.2: загрузить план блока в конструктор. */
  onLoadBlock?: (block: any) => void;
}

const PHASE_COLOR = (p: string) =>
  p === 'accumulation' ? '#38bdf8' : p === 'transmutation' ? '#a78bfa' : p === 'realization' ? '#ff4757' : '#ffa502';

/** Дней до ближайшего боя (ISO YYYY-MM-DD). null — боёв нет/дата не разобрана. */
export function daysToFirstFight(annual: any, todayIso?: string): number | null {
  const list = Array.isArray(annual?.competitions) ? annual.competitions : [];
  const dates = list.map((c: any) => c?.date).filter((d: any) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (!dates.length) return null;
  const today = todayIso || localIsoDate();
  const t = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  const parsed = dates
    .map((d: string) => ({ ts: Date.parse(`${d}T00:00:00Z`) }))
    .filter((x: { ts: number }) => Number.isFinite(x.ts));
  if (!parsed.length) return null;
  // P2: ближайший БУДУЩИЙ бой (раньше брался самый ранний — прошлый бой перекрывал отсчёт);
  // если все прошли — самый свежий прошедший (отрицательный отсчёт в UI)
  const future = parsed.filter((x: { ts: number }) => x.ts >= t).sort((a: { ts: number }, b: { ts: number }) => a.ts - b.ts)[0];
  const pick = future || parsed[parsed.length - 1];
  return Math.round((pick.ts - t) / 86400000);
}

export const AnnualCard: React.FC<AnnualCardProps> = (p) => {
  const { annual } = p;
  if (!annual) return null;
  const blocks: any[] = Array.isArray(annual.blocks) ? annual.blocks : [];
  const comps: any[] = Array.isArray(annual.competitions) ? annual.competitions : [];
  const dday = daysToFirstFight(annual);
  const maxBlockWeeks = blocks.reduce((m, b) => Math.max(m, b?.weeks || 0), 0);

  return (
    <div className="cb-plan-annual">
      <SectionCard icon="🗓️" title={`Годовой ATR · ${annual.totalWeeks} нед`} subtitle={`${ruCount(blocks.length, RU_BLOCKS)} · ${annual.discipline ? `${annual.discipline} · ` : ''}тапер строится автоматически`} accent>
        {dday !== null && (
          <InfoDays dday={dday} firstFight={comps[0]?.name || comps[0]?.date} />
        )}

        {/* Фаза текущей недели + остаток макроцикла по Issurin (движок) */}
        {(() => {
          const cycles = p.annualCyclesHint ?? 1;
          const ref = Math.max(1, Math.round(annual.totalWeeks / cycles));
          const phaseNow = annualCBPhaseForWeek(annual, ref);
          if (!phaseNow) return null;
          return (
            <div data-cb="annual-phase" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11, color: 'var(--text, #f8fafc)' }}>
              <span>
                Ориентир недели {ref} (конец 1-го цикла из {cycles}): <Highlight color={PHASE_COLOR(phaseNow)}>{ruLabel(PHASE_RU, phaseNow)}</Highlight>
              </span>
              <span>· {annualResidualNote(cycles)}</span>
            </div>
          );
        })()}

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {p.onBuildATR && (
            <button onClick={p.onBuildATR} style={{ ...BTN_SMALL, background: 'rgba(167,139,250,0.14)', color: 'var(--accent-purple, #a78bfa)', border: '0.5px solid rgba(167,139,250,0.24)' }}>
              ↻ Построить {p.annualWeeks} нед ×{p.annualCycles ?? 1} ц
            </button>
          )}
          {p.onBuildPlans && (
            <button data-cb="annual-build-plans" onClick={p.onBuildPlans} style={{ ...BTN_SMALL, background: 'rgba(16,185,129,0.14)', color: 'var(--success, #2ed573)', border: '0.5px solid rgba(16,185,129,0.24)' }}>
              📦 Собрать планы блоков
            </button>
          )}
          {p.setAnnualWeeks && (
            <div style={{ flex: '1 1 140px', minWidth: 0 }}>
              <CombatPopupSelect label="Длина года" value={String(p.annualWeeks)} onChange={v => p.setAnnualWeeks!(Number(v))} options={[
                { id: '12', label: '12 нед' }, { id: '24', label: '24 нед' }, { id: '36', label: '36 нед' }, { id: '52', label: '52 нед' },
              ]} />
            </div>
          )}
          {p.setAnnualCycles && (
            <div style={{ flex: '1 1 140px', minWidth: 0 }}>
              <CombatPopupSelect label="Циклы" value={String(p.annualCycles ?? 1)} onChange={v => p.setAnnualCycles!(Number(v))} options={[
                { id: '1', label: '1 цикл' }, { id: '2', label: '2 цикла' }, { id: '3', label: '3 цикла' }, { id: '4', label: '4 цикла' },
              ]} />
            </div>
          )}
          <Badge color="var(--accent-purple, #a78bfa)" bg="rgba(167,139,250,0.10)" border="rgba(167,139,250,0.18)">
            {annual.totalWeeks} нед{p.annualCycles && p.annualCycles > 1 ? ` · ${p.annualCycles}ц` : ''}
          </Badge>
          {maxBlockWeeks >= 8 && (
            <Badge color="var(--warning, #ffa502)" bg="rgba(245,158,11,0.10)" border="rgba(245,158,11,0.18)">
              Блок {maxBlockWeeks}н (Issurin 8-13н)
            </Badge>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {blocks.map((b: any) => {
            const col = PHASE_COLOR(b.phase);
            return (
              <span key={b.id} style={{ padding: '5px 8px', borderRadius: 'var(--ath-radius-sm, 10px)', fontSize: 10.5, fontWeight: 700, background: `${col}12`, border: `0.5px solid ${col}22`, color: col, fontVariantNumeric: 'tabular-nums' }}>
                <Highlight color={col}>Нед {b.startWeek}-{b.startWeek + b.weeks - 1}</Highlight> · {ruLabel(PHASE_RU, b.phase)} · <Highlight color={col}>{b.weeks}нед</Highlight>{b.fightDate ? ' 🏁' : ''}{b.plan ? ' ✅' : b.status === 'error' ? ' ❌' : ''}
              </span>
            );
          })}
        </div>

        <div style={{ display: 'flex', height: 16, borderRadius: 'var(--ath-radius-sm, 10px)', overflow: 'hidden', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-subtle, rgba(255,255,255,0.045))' }}>
          {blocks.map((b: any) => {
            const w = ((b.weeks || 0) / Math.max(1, annual.totalWeeks) * 100).toFixed(2);
            const col = PHASE_COLOR(b.phase);
            return (
              <div key={b.id} title={`${b.phase} ${b.weeks}нед`} style={{ width: `${w}%`, background: col, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: 'var(--text, #f8fafc)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {b.weeks}
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 10, color: TEXT_3, display: 'flex', justifyContent: 'space-between', fontVariantNumeric: 'tabular-nums' }}>
          <span>Нед 1 · {p.startDate || '—'}</span>
          <span>Нед {annual.totalWeeks}</span>
        </div>

        {/* Э5.2: собранные планы блоков — печать и загрузка в конструктор */}
        {blocks.some((b: any) => b.plan) && (
          <div data-cb="annual-block-plans" style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'rgba(16,185,129,0.05)', border: '0.5px solid rgba(16,185,129,0.16)', borderRadius: 'var(--ath-radius-sm, 10px)', padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--success, #2ed573)' }}>
              📦 Планы блоков · {blocks.filter((b: any) => b.plan).length}/{blocks.length}
            </div>
            {blocks.filter((b: any) => b.plan).map((b: any) => {
              const setsWeek = (b.plan.weeksData || []).reduce((a: number, w: any) => a + (w.totalSets || 0), 0);
              return (
                <div key={b.id} data-cb="annual-block-plan" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', background: 'var(--surface-subtle, rgba(255,255,255,0.045))', padding: '7px 9px', borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                  <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', flex: 1, minWidth: 140, fontVariantNumeric: 'tabular-nums' }}>
                    Нед {b.startWeek}-{b.startWeek + b.weeks - 1} · {ruLabel(PHASE_RU, b.phase)} · план: <Highlight color="var(--success, #2ed573)">{b.plan.weeks} нед</Highlight> · {ruCount(Math.round(setsWeek / Math.max(1, b.plan.weeks)), RU_SETS)}/нед
                  </span>
                  {p.onPrintBlock && (
                    <button data-cb="annual-block-print" aria-label={`Печать блока ${b.startWeek}-${b.startWeek + b.weeks - 1}`} onClick={() => p.onPrintBlock!(b)} style={{ ...BTN_SMALL, minHeight: 44, padding: '6px 10px', background: 'var(--surface-3, #202733)', color: 'var(--text, #f8fafc)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>🖨</button>
                  )}
                  {p.onLoadBlock && (
                    <button data-cb="annual-block-load" aria-label={`Открыть блок ${b.startWeek}-${b.startWeek + b.weeks - 1} в конструкторе`} onClick={() => p.onLoadBlock!(b)} style={{ ...BTN_SMALL, minHeight: 44, padding: '6px 10px', background: 'rgba(167,139,250,0.14)', color: 'var(--accent-purple, #a78bfa)', border: '0.5px solid rgba(167,139,250,0.24)' }}>📂</button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {comps.length > 0 && (
          <div style={{ background: 'rgba(239,68,68,0.06)', border: '0.5px solid rgba(239,68,68,0.14)', borderRadius: 'var(--ath-radius-sm, 10px)', padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--danger, #ff4757)', display: 'flex', alignItems: 'center', gap: 6 }}>
              🏁 Бои <Highlight color="var(--danger, #ff4757)">{comps.length}</Highlight>
            </div>
            {comps.map((c: any) => (
              <div key={c.id} style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Highlight color="var(--danger, #ff4757)">🏁 {c.name}</Highlight> — {c.date} {c.weightClass ? <Highlight>{c.weightClass}</Highlight> : ''}{' '}
                {c.priority === 'secondary' ? <Highlight color="var(--warning, #ffa502)">мини</Highlight> : <Highlight color="var(--danger, #ff4757)">main</Highlight>}
                {p.onRemoveCompetition && (
                  <button onClick={() => p.onRemoveCompetition!(c.id)} aria-label={`Удалить бой ${c.name}`} style={{ ...BTN_SMALL, minHeight: 44, padding: '4px 8px', fontSize: 10, background: 'var(--surface-3, #202733)', color: 'var(--text, #f8fafc)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {p.setCompetitionName && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input placeholder="Название боя" value={p.competitionName} onChange={e => p.setCompetitionName!(e.target.value)} style={{ ...INPUT, flex: 1, minWidth: 140, padding: '8px 10px', fontSize: 16 }} />
            <input type="date" value={p.competitionDate} onChange={e => p.setCompetitionDate!(e.target.value)} style={{ ...INPUT, width: 150, padding: '8px 10px', fontSize: 16 }} />
            <input placeholder="Вес.кат." value={p.competitionWeight} onChange={e => p.setCompetitionWeight!(e.target.value)} style={{ ...INPUT, width: 110, padding: '8px 10px', fontSize: 16 }} />
            {p.setCompetitionPriority && (
              <CombatPopupSelect label="Приоритет боя" value={p.competitionPriority || 'main'} onChange={v => p.setCompetitionPriority!(v as any)} options={[
                { id: 'main', label: 'main · тапер 2нед', desc: 'главный бой' },
                { id: 'secondary', label: 'secondary · мини 1нед', desc: 'второстепенный' },
              ]} />
            )}
            <button onClick={p.onAddCompetition} style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--danger, #ff4757)', color: 'rgba(6,8,12,0.92)', border: 'none' }}>+ Бой</button>
          </div>
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {p.onPrintAnnual && (
            <button onClick={p.onPrintAnnual} style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-3, #202733)', color: 'var(--text, #f8fafc)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>🖨 Печать года</button>
          )}
          {p.onDownloadIcs && (
            <button onClick={p.onDownloadIcs} style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-3, #202733)', color: 'var(--text, #f8fafc)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>📅 .ics</button>
          )}
          {p.onRemoveAnnual && (
            <button onClick={p.onRemoveAnnual} aria-label="Удалить годовой ATR" style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(239,68,68,0.12)', color: 'var(--danger, #ff4757)', border: '0.5px solid rgba(239,68,68,0.24)' }}>
              🗑 Удалить год
            </button>
          )}
        </div>
      </SectionCard>
    </div>
  );
};

const InfoDays: React.FC<{ dday: number; firstFight: string }> = ({ dday, firstFight }) => {
  const tone = dday < 0 ? '#94a3b8' : dday <= 7 ? '#ff4757' : dday <= 28 ? '#ffa502' : '#38bdf8';
  const txt = dday < 0 ? `Бой прошёл ${Math.abs(dday)} дн. назад` : dday === 0 ? 'БОЙ СЕГОДНЯ' : `${dday} дн. до боя`;
  return (
    <div data-cb="annual-dday" style={{ display: 'flex', alignItems: 'center', gap: 8, background: `${tone}12`, border: `0.5px solid ${tone}28`, borderRadius: 'var(--ath-radius-sm, 10px)', padding: '9px 11px', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>🏁 {firstFight}</span>
      <span style={{ fontSize: 15, fontWeight: 800, color: tone, fontVariantNumeric: 'tabular-nums' }}>{txt}</span>
    </div>
  );
};
