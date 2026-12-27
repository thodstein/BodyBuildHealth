import React, { useState, useMemo } from 'react';
import type { LabPoint } from '../../../core/types';
import { ucumInfo } from '../../../core/constants';
import { normalizeLabMeasurement, readLabInUnit, convertToUnit, sameLabUnit } from '../../../core/labs-mapping';
import { getLabNorm, FEMALE_HORMONE_ULN, FEMALE_LABS_TAB_NOTE } from '../../../engines/lab-norms.engine';
import { labValueLabel } from '../../../core/lab-value-label';
// Проход 164: граница бланка («>1000») — не измерение; сторону отклонения
// доказывает общее правило core/lab-bound.
import { boundProvesSide, type LabBound } from '../../../core/lab-bound';
import {
  phaseHormoneBand, phaseHormoneUnit, phaseUnionBand,
  type CycleState, type PhaseHormone,
} from '../../../engines/female-cycle-phase.engine';
import { LABS_ACCENT, LABS_CARD, LABS_CARD_FLAT, LABS_SYS_COLOR, LABS_SYS_LABEL, LABS_SYS_ICON, LabsBadge, LabsEmpty, sysPillStyle, labsWithAlpha, getLabsSystem } from './LabsUI';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';

const sysLabels: Record<string, string> = LABS_SYS_LABEL;
const sysColors: Record<string, string> = LABS_SYS_COLOR;
const sysIcons: Record<string, NativeIconName> = LABS_SYS_ICON;

/** Женские гормоны, у которых норма зависит от фазы цикла (и только они). */
const PHASE_MARKER: Record<string, PhaseHormone> = {
  E2: 'E2', ESTRADIOL: 'E2', 'ЭСТРАДИОЛ': 'E2',
  LH: 'LH', 'ЛГ': 'LH',
  FSH: 'FSH', 'ФСГ': 'FSH',
  PROG: 'PROG', PROGESTERONE: 'PROG', 'ПРОГЕСТЕРОН': 'PROG',
};

/**
 * Фазовый коридор гормона для строки результата. Возвращает `null` для мужчины
 * и для маркеров без фазовой нормы: у них остаётся прежняя строка резолвера.
 * Фаза неизвестна (или овуляторная) — объединение фаз и подпись «по фазе».
 */
function phaseRef(
  code: string,
  sex?: 'male' | 'female',
  cycle?: CycleState | null,
): { marker: PhaseHormone; low: number; high: number; unit: string; phaseLabel: string | null } | null {
  if (sex !== 'female') return null;
  const marker = PHASE_MARKER[String(code || '').trim().toUpperCase()];
  if (!marker) return null;
  const band = phaseHormoneBand(marker, cycle?.phase);
  const b = band ?? phaseUnionBand(marker);
  return {
    marker, low: b.low, high: b.high, unit: phaseHormoneUnit(marker),
    phaseLabel: band ? (cycle?.label ?? null) : null,
  };
}

/** Чип референса под названием маркера (одна форма для обоих путей). */
const REF_CHIP_STYLE: React.CSSProperties = {
  padding: '2px 7px', borderRadius: 999, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

/**
 * Статус по известному коридору. Проход 164: сторону доказывает
 * `boundProvesSide`; запись с границей, которая сторону не доказала
 * («АЛТ >20» при верхней границе 40), — «без вывода», а не «норма».
 */
function statusFromRef(
  lab: LabPoint,
  low: number | undefined,
  high: number | undefined,
  value: number = lab.value,
): 'normal' | 'high' | 'low' | 'unknown' {
  if (!Number.isFinite(value)) return 'unknown';
  const side = boundProvesSide(lab.bound as LabBound | undefined, value, low, high);
  if (side) return side;
  if (lab.bound) return 'unknown';
  return 'normal';
}

/**
 * Число бланка в единице коридора. LabPoint хранит то, что ввели/распознали,
 * а норма (getLabNorm) и фазовые бэнды — в своей единице. Без пересчёта
 * прогестерон 10 нмоль/л сравнивался с лютеиновыми 5–20 нг/мл и читался
 * нормой, а HGB 15 г/дл — с границами 130–170 г/л и читался низким.
 * null — величины разные или единица не читается: сравнения нет, вердикт
 * «без вывода», а не ложные «выше/ниже».
 */
function valueInCorridorUnit(lab: LabPoint, targetUnit?: string): number | null {
  if (!Number.isFinite(lab.value)) return null;
  const from = String(lab.unit || '').trim();
  const to = String(targetUnit || '').trim();
  if (!from || !to || sameLabUnit(from, to)) return lab.value;
  const read = readLabInUnit(lab.code, lab.value, from, to);
  if (read === null) return null;
  // readLabInUnit намеренно отдаёт число как есть, если единица не разобрана
  // («балл», «—»). Для вердикта это не доказанный пересчёт.
  const measured = normalizeLabMeasurement(lab.code, lab.value, from);
  if (!sameLabUnit(measured.unit, from)) {
    if (sameLabUnit(measured.unit, to)) return read;
    return convertToUnit(lab.code, measured.value, measured.unit, to) === null ? null : read;
  }
  return convertToUnit(lab.code, lab.value, from, to) === null ? null : read;
}

function getLabStatus(lab: LabPoint, sex?: 'male' | 'female', cycle?: CycleState | null): 'normal' | 'high' | 'low' | 'unknown' {
  // Сохранённые диапазоны из бланка лаборатории (включая односторонние <H / >L) приоритетнее справочных.
  if (lab.refLow !== undefined || lab.refHigh !== undefined) {
    return statusFromRef(lab, lab.refLow, lab.refHigh);
  }
  // ♀ E2/ЛГ/ФСГ/прогестерон: одной нормы на весь цикл не бывает — сравниваем с
  // коридором ЕЁ фазы, а не с мужской строкой (E2 10–40 пг/мл, ЛГ 1–12,
  // прогестерон 0.1–1.2), которую резолвер отдаёт женщине, потому что половой
  // нормы у этих гормонов нет вовсе.
  const ph = phaseRef(lab.code, sex, cycle);
  if (ph) {
    // Низ E2 — красная граница 30, а не низ коридора: в менструальную фазу он
    // физиологически низкий, а «<30» — уже дефицит.
    const lowCut = ph.marker === 'E2' ? FEMALE_HORMONE_ULN.E2.low : ph.low;
    const value = valueInCorridorUnit(lab, ph.unit);
    if (value === null) return 'unknown';
    return statusFromRef(lab, lowCut, ph.high, value);
  }
  const norm = getLabNorm(lab.code, sex);
  if (norm) {
    const value = valueInCorridorUnit(lab, norm.unit);
    if (value === null) return 'unknown';
    return statusFromRef(lab, norm.lln, norm.uln, value);
  }
  const info = ucumInfo(lab.code);
  if (!info) return 'unknown';
  const value = valueInCorridorUnit(lab, info.prefUnit);
  if (value === null) return 'unknown';
  return statusFromRef(lab, info.lln, info.uln, value);
}

function formatBlankRefLabel(lab: LabPoint): string {
  const unit = lab.unit ? ` ${lab.unit}` : '';
  const srcTag = lab.refSource === 'lab_preset' ? 'пресет' : (lab.source ? lab.source.slice(0, 14) : 'бланк');
  if (lab.refLow !== undefined && lab.refHigh !== undefined) return `${lab.refLow}–${lab.refHigh}${unit} (${srcTag})`;
  if (lab.refHigh !== undefined) return `<${lab.refHigh}${unit} (${srcTag})`;
  if (lab.refLow !== undefined) return `>${lab.refLow}${unit} (${srcTag})`;
  return '';
}

export const LabsResults: React.FC<{
  labs: LabPoint[];
  sex?: 'male' | 'female';
  /** Фаза цикла на сегодня (женщина с датой последней менструации). */
  cycle?: CycleState | null;
}> = ({ labs, sex, cycle }) => {
  const [filterSystem, setFilterSystem] = useState<string>('all');
  const [expandedDates, setExpandedDates] = useState<Set<string>>(new Set([labs[0]?.date].filter(Boolean) as string[]));

  const sortedLabs = useMemo(() => [...labs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()), [labs]);
  const uniqueDates = useMemo(() => [...new Set(sortedLabs.map(l => l.date))].sort().reverse(), [sortedLabs]);
  const systems = useMemo(() => [...new Set(labs.map(l => getLabsSystem(l.code) || ''))].filter(s => s !== 'other').sort(), [labs]);
  const filteredLabs = filterSystem === 'all' ? sortedLabs : sortedLabs.filter(l => getLabsSystem(l.code) === filterSystem);
  const groupedByDate = uniqueDates.reduce<Record<string, LabPoint[]>>((acc, date) => { const dl = filteredLabs.filter(l=>l.date===date); if(dl.length) acc[date]=dl; return acc; }, {});

  const toggleDate = (date: string) => setExpandedDates(prev=>{ const n=new Set(prev); if(n.has(date)) n.delete(date); else n.add(date); return n; });

  // summary for filter bar
  const abnormalCount = useMemo(()=> filteredLabs.filter(l=> { const s=getLabStatus(l, sex, cycle); return s==='high'||s==='low'; }).length, [filteredLabs, sex, cycle]);

  return (
    <div className="labs-results">
      {/* Л10: пометка женских порогов (только sex=female) */}
      {sex === 'female' && (
        <div data-female-labs-note style={{ marginBottom:10, padding:'10px 12px', borderRadius:12, background:'rgba(244,114,182,0.06)', border:'1px solid rgba(244,114,182,0.18)', fontSize:11, color: 'var(--text, #f8fafc)', lineHeight:1.45 }}>
          {FEMALE_LABS_TAB_NOTE}
          {cycle && ` Сейчас: ${cycle.label.toLowerCase()} фаза, ${cycle.cycleDay}-й день из ${cycle.cycleLength} — E2/ЛГ/ФСГ/прогестерон сравниваются с коридором этой фазы.`}
        </div>
      )}
      {/* Filters — TOP APK pills 44px, скролл-лента */}
      <div className="labs-filter-row" style={{ display:'flex', gap:8, marginBottom:12, alignItems:'center', overflowX:'auto', padding:'2px 2px 6px', scrollbarWidth:'none' }}>
        <button onClick={()=>setFilterSystem('all')} style={filterSystem==='all' ? sysPillStyle(true, LABS_ACCENT) : { padding:'10px 14px', borderRadius:999, border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', background:'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize:11, fontWeight:800, cursor:'pointer', minHeight:48, whiteSpace:'nowrap', flexShrink:0 }}>
          Все системы
        </button>
        {systems.map(sys=>(
          <button key={sys} onClick={()=>setFilterSystem(sys)} style={filterSystem===sys? sysPillStyle(true, sysColors[sys]||'#6b7280') : { padding:'10px 14px', borderRadius:999, border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', background:'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize:11, fontWeight:800, cursor:'pointer', minHeight:48, whiteSpace:'nowrap', flexShrink:0 }}>
            <span style={{ display:'inline-flex', alignItems:'center', gap:6 }}><NativeIcon name={sysIcons[sys] || 'file'} size={12} /> {sysLabels[sys]||sys}</span>
          </button>
        ))}
        <span style={{ marginLeft:'auto', fontSize:11, color: 'var(--text, #f8fafc)', display:'flex', alignItems:'center', gap:6, flexShrink:0, paddingLeft:8 }}>
          {filteredLabs.length} маркеров {abnormalCount>0 && <LabsBadge color="#ef4444" small>{abnormalCount} вне</LabsBadge>}
        </span>
      </div>

      {labs.length===0 ? (
        <LabsEmpty icon={<NativeIcon name="flask" size={26} />} title="Нет данных анализов" desc="Введите маркеры во вкладке «Текущие» — выберите фазу, заполните пакет или используйте импорт PDF/фото. Данные группируются по датам и системам." />
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          {Object.entries(groupedByDate).map(([date, dateLabs])=>{
            const isOpen = expandedDates.has(date);
            const dateAbn = dateLabs.filter(l=>{ const s=getLabStatus(l, sex, cycle); return s==='high'||s==='low'; }).length;
            const dateStr = new Date(date).toLocaleDateString('ru-RU', { day:'numeric', month:'long', year:'numeric' });
            return (
              <div key={date} style={{ ...LABS_CARD, padding:0, overflow:'hidden', background:'var(--surface-1, #12161d)' }}>
                <button onClick={()=>toggleDate(date)} style={{
                  display:'flex', alignItems:'center', gap:10, width:'100%', padding:'12px 12px', cursor:'pointer', textAlign:'left', minHeight:52,
                  background: isOpen? 'var(--surface-subtle, rgba(255,255,255,0.045))' : 'transparent', border:'none', color: 'var(--text, #f8fafc)', borderBottom: isOpen? '1px solid rgba(255,255,255,0.06)' : 'none',
                }}>
                  <span style={{ width:28, height:28, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', background: isOpen? 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)' : 'var(--surface-2, #181d26)', border:`1px solid ${isOpen?'rgba(var(--labs-accent-rgb, 0,230,138),0.18)':'var(--surface-2, #181d26)'}`, color: isOpen ? LABS_ACCENT : 'var(--text, #f8fafc)', transition:'transform 0.2s', transform: isOpen? 'rotate(90deg)' : 'rotate(0deg)', flexShrink:0 }}><NativeIcon name="chevronRight" size={12} /></span>
                  <span style={{ display:'inline-flex', color: 'var(--text, #f8fafc)' }}><NativeIcon name="clock" size={13} /></span>
                  <span style={{ fontSize:14, fontWeight:800, color: isOpen? LABS_ACCENT : 'var(--text, #f8fafc)' }}>{dateStr}</span>
                  <span style={{ fontSize:10, color: 'var(--text, #f8fafc)', marginLeft:6, display:'none' }}>{date}</span>
                  <span style={{ marginLeft:'auto', display:'flex', alignItems:'center', gap:6 }}>
                    <span style={{ fontSize:10, fontWeight:700, padding:'3px 8px', borderRadius:999, background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: 'var(--text, #f8fafc)' }}>{dateLabs.length}</span>
                    {dateAbn>0 ? <LabsBadge color="#ef4444" small>⚠ {dateAbn}</LabsBadge> : <LabsBadge color={LABS_ACCENT} small>✓</LabsBadge>}
                  </span>
                </button>
                {isOpen && (
                  <div style={{ padding:'10px 10px 10px', display:'grid', gap:6, background:'rgba(0,0,0,0.08)' }}>
                    {dateLabs.map(lab=>{
                      const status=getLabStatus(lab, sex, cycle);
                      const norm = getLabNorm(lab.code, sex);
                      // Свой диапазон из бланка приоритетнее и для статуса, и для
                      // подписи — фазовый коридор печатаем только там, где бланк
                      // границ не дал (ручной ввод, импорт без референсов).
                      const hasBlankRef = lab.refLow !== undefined || lab.refHigh !== undefined;
                      const ph = hasBlankRef
                        ? null
                        : phaseRef(lab.code, sex, cycle);
                      const info = norm ?? ucumInfo(lab.code);
                      const sys=getLabsSystem(lab.code)||'other';
                      const sysColor=sysColors[sys]||'#6b7280';
                      const isAbn=status==='high'||status==='low';
                      const statusColor=status==='high'? '#ef4444' : status==='low'? '#f97316' : status==='unknown'? '#6b7280' : LABS_ACCENT;
                      const statusText=status==='high'? 'выше' : status==='low'? 'ниже' : status==='unknown'? (lab.bound ? 'без вывода' : 'нет нормы') : 'норма';
                      const statusIcon=status==='high'?'↗' : status==='low'?'↘' : status==='unknown'?'?' : '✓';
                      return (
                        <div key={lab.code+lab.date} style={{
                          display:'flex', alignItems:'center', gap:10, padding:'12px 12px', borderRadius:14, cursor:'default',
                          background: isAbn? labsWithAlpha(statusColor, '12') : 'var(--surface-subtle, rgba(255,255,255,0.045))', border:`1px solid ${isAbn? labsWithAlpha(statusColor, '22') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                          borderLeft:`3px solid ${statusColor}`, minHeight:64, transition:'transform 0.14s ease, box-shadow 0.14s ease',
                        }} onMouseEnter={e=>{ (e.currentTarget as HTMLDivElement).style.transform='scale(1.01)'; (e.currentTarget as HTMLDivElement).style.boxShadow='var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))'; }} onMouseLeave={e=>{ (e.currentTarget as HTMLDivElement).style.transform='scale(1)'; (e.currentTarget as HTMLDivElement).style.boxShadow='none'; }}>
                          <div style={{ width:36, height:36, borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, background: sysColor+'1A', color: sysColor, fontWeight:800, fontSize:11, border:`1px solid ${sysColor}30` }}>{lab.code.slice(0,2).toUpperCase()}</div>
                          <div style={{ flex:1, minWidth:0 }}>
                            <div style={{ fontWeight:800, fontSize:13, color: 'var(--text, #f8fafc)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{lab.name || lab.code}</div>
                            <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginTop:2, display:'flex', gap:6, alignItems:'center' }}>
                              <span style={{ display:'inline-flex', alignItems:'center', gap:4 }}><NativeIcon name={sysIcons[sys] || 'file'} size={11} /> {sysLabels[sys]||sys}</span>
                              {hasBlankRef ? (
                                <span style={REF_CHIP_STYLE} data-blank-ref={lab.code}>
                                  {formatBlankRefLabel(lab)}
                                </span>
                              ) : ph ? (
                                <span style={REF_CHIP_STYLE} data-phase-ref={ph.marker}>
                                  {ph.low}–{ph.high} {ph.unit}{ph.phaseLabel ? ` (${ph.phaseLabel.toLowerCase()})` : ' (по фазе)'}
                                </span>
                              ) : info && (
                                <span style={REF_CHIP_STYLE}>
                                  {info.lln}–{info.uln} {(info as any).prefUnit || (info as any).unit || ''}{norm?.female ? ' ♀' : ''}
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ textAlign:'right', flexShrink:0, minWidth:92 }}>
                            <div style={{ fontWeight:900, fontSize:16, color: statusColor, lineHeight:1, fontVariantNumeric:'tabular-nums' }}>{labValueLabel(lab.value, lab.bound)}<span style={{ fontSize:10, color: 'var(--text, #f8fafc)', marginLeft:3, fontWeight:700 }}>{lab.unit||''}</span></div>
                            <div style={{ marginTop:4, fontSize:10, fontWeight:800, padding:'2px 8px', borderRadius:999, background: labsWithAlpha(statusColor, '1E'), border:`1px solid ${labsWithAlpha(statusColor, '30')}`, color: statusColor, display:'inline-flex', gap:3 }}>{statusIcon} {statusText}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {Object.keys(groupedByDate).length===0 && (
            <LabsEmpty icon={<NativeIcon name="search" size={26} />} title="Нет маркеров для фильтра" desc="Смените систему фильтра или сбросьте на «Все системы»." />
          )}
        </div>
      )}
    </div>
  );
};
