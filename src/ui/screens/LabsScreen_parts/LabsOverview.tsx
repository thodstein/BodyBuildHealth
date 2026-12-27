import React from 'react';
import type { LabPoint } from '../../../core/types';
import { ruCount, RU_MARKERS } from '../../../engines/ru-plural';
import { UCUM_MAP } from '../../../core/constants';
import { normalizeLabMeasurement, readLabInUnit, convertToUnit, sameLabUnit } from '../../../core/labs-mapping';
import { getLabNorm, FEMALE_LABS_TAB_NOTE } from '../../../engines/lab-norms.engine';
import { labValueLabel } from '../../../core/lab-value-label';
// Проход 164: граница бланка («>1000») — не «норма». Сторону отклонения
// доказывает общее правило, а не сравнение обрезанного числа с нормой.
import { boundProvesSide, type LabBound } from '../../../core/lab-bound';
import { LABS_ACCENT, LABS_CARD, LABS_CARD_FLAT, LABS_SYS_COLOR, LABS_SYS_LABEL, LABS_SYS_ICON, LabsSectionHeader, LabsKpiCard, LabsBadge, LabsEmpty, getLabsSystem } from './LabsUI';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';

const LAB_RANGES: Record<string, { min: number; max: number; name: string; unit: string }> = {};
Object.entries(UCUM_MAP).forEach(([code, info]) => {
  LAB_RANGES[code] = { min: info.lln, max: info.uln, name: info.name, unit: info.prefUnit };
});

/**
 * Число бланка в единице нормы (та же логика, что в строке результатов и
 * computeMarkerDeviations): HGB 15 г/дл не сравнивается с 130–170 г/л,
 * TT 20 нмоль/л — с 300–1000 нг/дл. null — величины разные или единица не
 * читается: сравнения нет, запись уходит в «без вывода».
 */
function valueInCorridorUnit(lab: LabPoint, targetUnit?: string): number | null {
  if (!Number.isFinite(lab.value)) return null;
  const from = String(lab.unit || '').trim();
  const to = String(targetUnit || '').trim();
  if (!from || !to || sameLabUnit(from, to)) return lab.value;
  const read = readLabInUnit(lab.code, lab.value, from, to);
  if (read === null) return null;
  // readLabInUnit отдаёт исходное число и для неразобранной единицы — для
  // вердикта это не доказанный пересчёт.
  const measured = normalizeLabMeasurement(lab.code, lab.value, from);
  if (!sameLabUnit(measured.unit, from)) {
    if (sameLabUnit(measured.unit, to)) return read;
    return convertToUnit(lab.code, measured.value, measured.unit, to) === null ? null : read;
  }
  return convertToUnit(lab.code, lab.value, from, to) === null ? null : read;
}

function getLabStatus(lab: LabPoint, sex?: 'male' | 'female'): 'normal' | 'high' | 'low' | 'unknown' {
  const ref = labRef(lab, sex);
  if (!ref) return 'unknown';
  const value = valueInCorridorUnit(lab, ref.unit);
  if (value === null) return 'unknown';
  // Проход 164: сторону доказывает `boundProvesSide`; запись с границей, которая
  // сторону не доказала («>5» при верхней границе 400), — «без вывода», а не
  // «в норме»: истинное значение может быть и выше нормы.
  const side = boundProvesSide(lab.bound as LabBound | undefined, value, ref.low, ref.high);
  if (side) return side;
  if (lab.bound) return 'unknown';
  return 'normal';
}

/** Норма записи — один порядок источников: свои поля → резолвер → каталог. */
function labRef(
  lab: LabPoint,
  sex?: 'male' | 'female',
): { low?: number; high?: number; unit: string; female: boolean } | null {
  if (lab.refLow !== undefined || lab.refHigh !== undefined) {
    return { low: lab.refLow, high: lab.refHigh, unit: lab.unit || '', female: false };
  }
  // Л8: женские нормы из единого резолвера (без sex — прежний LAB_RANGES байт-в-байт)
  const norm = getLabNorm(lab.code, sex);
  if (norm) return { low: norm.lln, high: norm.uln, unit: norm.unit || lab.unit || '', female: !!norm.female };
  const range = LAB_RANGES[lab.code] || LAB_RANGES[lab.code.toUpperCase()];
  if (range) return { low: range.min, high: range.max, unit: range.unit, female: false };
  return null;
}

function getLabRefInfo(lab: LabPoint, sex?: 'male' | 'female'): string {
  const ref = labRef(lab, sex);
  if (!ref) return '';
  const low = ref.low ?? '—';
  const high = ref.high ?? '—';
  return `${low}–${high} ${ref.unit}${ref.female ? ' ♀' : ''}`;
}

export const LabsOverview: React.FC<{
  labs: LabPoint[];
  hasLabs: boolean;
  forceNoLabs: boolean;
  setForceNoLabs: (v: boolean) => void;
  /** Л8/Л10: пол профиля — женские нормы + пометка (без sex — мужской путь 1-в-1). */
  sex?: 'male' | 'female';
}> = ({ labs, hasLabs, forceNoLabs, setForceNoLabs, sex }) => {
  const normalCount = labs.filter(l => getLabStatus(l, sex) === 'normal').length;
  const highCount = labs.filter(l => getLabStatus(l, sex) === 'high').length;
  const lowCount = labs.filter(l => getLabStatus(l, sex) === 'low').length;
  const abnormalCount = highCount + lowCount;
  // Проход 164: «без вывода» — отдельный счётчик, а не молчаливая норма.
  const unknownCount = labs.filter(l => getLabStatus(l, sex) === 'unknown').length;

  const systemGroups: Record<string, LabPoint[]> = {};
  labs.forEach(lab => {
    const system = getLabsSystem(lab.code) || 'other';
    if (!systemGroups[system]) systemGroups[system] = [];
    systemGroups[system].push(lab);
  });

  const sortedSystems = Object.entries(systemGroups).sort(([a], [b]) => a.localeCompare(b));
  const pctNormal = labs.length ? Math.round(normalCount / labs.length * 100) : 0;

  return (
    <div className="labs-overview" style={{ display:'flex', flexDirection:'column', gap:12 }}>
      {!hasLabs && !forceNoLabs && (
        <div style={{ ...LABS_CARD, background:'rgba(234,179,8,0.08)', border:'1px solid rgba(234,179,8,0.16)', display:'flex', gap:10, alignItems:'center' }}>
          <span style={{ width:30, height:30, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(234,179,8,0.14)', border:'1px solid rgba(234,179,8,0.18)', fontSize:14 }}>💡</span>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:11, fontWeight:800, color:'#fde68a' }}>Нет данных анализов</div>
            <div style={{ fontSize:12, color: 'var(--text, #f8fafc)', marginTop:2, lineHeight:1.5 }}>Добавьте маркеры во вкладке «Текущие» или импортируйте PDF/фото — тогда появятся статистика, риски и графики.</div>
          </div>
          <LabsBadge color="#eab308">старт</LabsBadge>
        </div>
      )}

      {forceNoLabs && (
        <div style={{ ...LABS_CARD, background:'rgba(239,68,68,0.10)', border:'1px solid rgba(239,68,68,0.18)', display:'flex', gap:10, alignItems:'center' }}>
          <span style={{ width:30, height:30, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(239,68,68,0.14)', border:'1px solid rgba(239,68,68,0.18)', fontSize:14 }}>🚫</span>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:11, fontWeight:800, color:'#fecaca' }}>Применён штраф за отсутствие анализов</div>
            <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginTop:2, lineHeight:1.5 }}>Риски рассчитываются с повышающим коэффициентом. Снимите штраф после ввода данных.</div>
          </div>
          <button onClick={()=>setForceNoLabs(false)} style={{ padding:'10px 14px', borderRadius:999, border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', background:'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize:12, fontWeight:800, cursor:'pointer', minHeight:48 }}>Снять</button>
        </div>
      )}

      {/* Л10: пометка женских порогов (только sex=female) */}
      {sex === 'female' && (
        <div data-female-labs-note style={{ ...LABS_CARD, background:'rgba(244,114,182,0.06)', border:'1px solid rgba(244,114,182,0.18)', display:'flex', gap:10, alignItems:'center' }}>
          <span style={{ width:30, height:30, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(244,114,182,0.14)', border:'1px solid rgba(244,114,182,0.22)', fontSize:13, flexShrink:0 }}>♀</span>
          <div style={{ flex:1, fontSize:11, color: 'var(--text, #f8fafc)', lineHeight:1.5 }}>{FEMALE_LABS_TAB_NOTE}</div>
        </div>
      )}

      {/* KPI — 4 карточки: mobile-first auto-fit, на 360px 2 колонки */}
      <div style={{ ...LABS_CARD, padding:14 }}>
        <LabsSectionHeader icon={<NativeIcon name="file" size={16} />} title="Сводка по фазе" subtitle={`${ruCount(labs.length, RU_MARKERS)} • ${unknownCount > 0 ? `${normalCount} в норме` : `${pctNormal}% в норме`} • ${abnormalCount} вне нормы${unknownCount > 0 ? ` • ${unknownCount} без вывода` : ''}`} right={abnormalCount ? <LabsBadge color="#ef4444">{`${abnormalCount} откл.`}</LabsBadge> : unknownCount > 0 ? <LabsBadge color="#6b7280">{`без вывода: ${unknownCount}`}</LabsBadge> : <LabsBadge color={LABS_ACCENT}>✓ стабильно</LabsBadge>} />
        <div className="labs-kpi-grid" style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(150px, 1fr))', gap:8 }}>
          <LabsKpiCard icon={<NativeIcon name="flask" size={14} />} label="Всего" value={labs.length} color="#38bdf8" sub="маркеров" />
          <LabsKpiCard icon={<NativeIcon name="check" size={14} />} label="Норма" value={normalCount} color="#22c55e" sub={`${pctNormal}%`} />
          <LabsKpiCard icon={<NativeIcon name="arrowUp" size={14} />} label="Выше" value={highCount} color="#ef4444" sub="нормы" />
          <LabsKpiCard icon={<NativeIcon name="arrowDown" size={14} />} label="Ниже" value={lowCount} color="#f97316" sub="нормы" />
        </div>
        {labs.length>0 && (
          <div style={{ marginTop:12, height:8, background:'var(--surface-2, #181d26)', borderRadius:999, overflow:'hidden', display:'flex', boxShadow:'inset 0 1px 2px rgba(0,0,0,0.2)' }}>
            <div style={{ width:`${pctNormal}%`, background:'#22c55e', transition:'width 0.4s' }} />
            <div style={{ width:`${labs.length? Math.round(highCount/labs.length*100):0}%`, background:'#ef4444' }} />
            <div style={{ width:`${labs.length? Math.round(lowCount/labs.length*100):0}%`, background:'#f97316' }} />
            {unknownCount > 0 && <div data-labs-unknown-bar style={{ width:`${Math.round(unknownCount/labs.length*100)}%`, background:'#6b7280' }} />}
          </div>
        )}
        {abnormalCount>0 && (
          <div style={{ marginTop:10, padding:'12px 12px', borderRadius:14, background:'rgba(239,68,68,0.10)', border:'1px solid rgba(239,68,68,0.22)', borderLeft:'3px solid #ef4444', display:'flex', alignItems:'center', gap:10 }}>
            <span style={{ display:'inline-flex', color:'#f97316', flexShrink:0 }}><NativeIcon name="alertTriangle" size={14} /></span>
            <span style={{ fontSize:12, color: 'var(--text, #f8fafc)', flex:1, lineHeight:1.5 }}><b>{abnormalCount}</b> из {labs.length} вне нормы — <b>{highCount} ↑</b> и <b>{lowCount} ↓</b>. Проверьте «Риски и индексы» и тренды.</span>
            <span style={{ fontSize:12, padding:'4px 10px', borderRadius:999, background:'rgba(239,68,68,0.16)', border:'1px solid rgba(239,68,68,0.25)', color:'#fecaca', fontWeight:800, flexShrink:0, fontVariantNumeric:'tabular-nums' }}>{Math.round(abnormalCount/labs.length*100)}%</span>
          </div>
        )}
      </div>

      {/* Системные группы — цветная левая кромка по системам */}
      {labs.length > 0 ? (
        <div style={{ ...LABS_CARD }}>
          <LabsSectionHeader icon={<NativeIcon name="layers" size={16} />} title="Показатели по системам" subtitle="Сортировка — сначала отклонения, затем норма. Клик по строке — детали." />
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {sortedSystems.map(([system, systemLabs]) => {
              const color = LABS_SYS_COLOR[system] || '#6b7280';
              const icon: NativeIconName = LABS_SYS_ICON[system] || 'file';
              const label = LABS_SYS_LABEL[system] || system;
              const sysAbn = systemLabs.filter(l=> { const s=getLabStatus(l, sex); return s==='high'||s==='low'; }).length;
              const sysUnknown = systemLabs.filter(l => getLabStatus(l, sex) === 'unknown').length;
              return (
                <div key={system} style={{ borderRadius:14, overflow:'hidden', border:`1px solid ${color}18`, background:'var(--surface-subtle, rgba(255,255,255,0.045))' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 11px', background: color+'10', borderBottom:`1px solid ${color}14` }}>
                    <span style={{ width:28, height:28, borderRadius:9, display:'flex', alignItems:'center', justifyContent:'center', background: color+'18', border:`1px solid ${color}22`, color }}><NativeIcon name={icon} size={14} /></span>
                    <span style={{ fontSize:12, fontWeight:800, color: 'var(--text, #f8fafc)', flex:1 }}>{label}</span>
                    <span style={{ fontSize:11, color: 'var(--text, #f8fafc)', fontWeight:700 }}>{systemLabs.length} маркеров</span>
                    {sysAbn>0 ? <LabsBadge color="#ef4444" small>{sysAbn} вне</LabsBadge> : sysUnknown>0 ? <LabsBadge color="#6b7280" small>без вывода: {sysUnknown}</LabsBadge> : <LabsBadge color={LABS_ACCENT} small>в норме</LabsBadge>}
                  </div>
                  <div className="labs-sys-grid" style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(160px, 1fr))', gap:8, padding:10 }}>
                    {systemLabs.sort((a,b)=> {
                      const pa: Record<string,number> = { high:0, low:1, unknown:2, normal:3 };
                      return (pa[getLabStatus(a, sex)]??2) - (pa[getLabStatus(b, sex)]??2);
                    }).map(lab=>{
                      const status = getLabStatus(lab, sex);
                      const refInfo = getLabRefInfo(lab, sex);
                      const statusColor = status==='high'? '#ef4444' : status==='low'? '#f97316' : status==='unknown'? '#6b7280' : LABS_ACCENT;
                      const statusIcon = status==='high'?'↑': status==='low'?'↓': status==='unknown'?'?':'✓';
                      const isAbn = status==='high'||status==='low';
                      return (
                        <div key={lab.code+'-'+lab.date} style={{
                          display:'flex', alignItems:'center', gap:10, padding:'12px 12px', borderRadius:14,
                          background: isAbn? statusColor+'12' : 'var(--surface-subtle, rgba(255,255,255,0.045))', border:`1px solid ${isAbn? statusColor+'22' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                          borderLeft:`3px solid ${statusColor}`, minWidth:0, minHeight:64,
                        }}>
                          <div style={{ flex:1, minWidth:0 }}>
                            <div style={{ fontSize:13, fontWeight:800, color: 'var(--text, #f8fafc)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{lab.name || lab.code}</div>
                            <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginTop:2, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{lab.code} • {refInfo || '—'}</div>
                          </div>
                          <div style={{ textAlign:'right', flexShrink:0 }}>
                            <div style={{ fontSize:16, fontWeight:900, color: statusColor, lineHeight:1, fontVariantNumeric:'tabular-nums' }}>{labValueLabel(lab.value, lab.bound)}<span style={{ fontSize:10, color: 'var(--text, #f8fafc)', marginLeft:3, fontWeight:700 }}>{lab.unit||''}</span></div>
                            <div style={{ marginTop:4, display:'inline-flex', alignItems:'center', gap:3, fontSize:10, fontWeight:800, padding:'2px 8px', borderRadius:999, background: statusColor+'1E', border:`1px solid ${statusColor}30`, color: statusColor }}>{statusIcon} {status==='high'?'выше': status==='low'?'ниже': status==='unknown'?(lab.bound ? 'без вывода' : 'нет нормы'):'норма'}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
          <LabsEmpty
            icon={<NativeIcon name="flask" size={32} />}
            title="Нет маркеров в этой фазе"
            desc="Введите анализы во вкладке «Текущие» или импортируйте PDF/фото. Данные группируются по системам автоматически."
            action={<span style={{ fontSize:13, fontWeight:800, padding:'12px 20px', borderRadius:999, background:'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))', color: 'var(--accent-contrast, #06281c)', display:'inline-flex', alignItems:'center', gap:6, minHeight:48, boxShadow: 'none' }}>＋ Перейти к вводу</span>}
          />
      )}
    </div>
  );
};
