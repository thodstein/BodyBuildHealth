import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { UCUM_MAP, ucumInfo } from '../../../core/constants';
import type { LabPoint } from '../../../core/types';
import { db } from '../../../core/db';
import { notifyDataChange } from '../../../core/data-link';
import { getLabNorm, FEMALE_LABS_TAB_NOTE } from '../../../engines/lab-norms.engine';
import { labValueLabel } from '../../../core/lab-value-label';
import { keptBound, boundProvesSide } from '../../../core/lab-bound';
// Проход 155: ручной ввод читает число тем же правилом, что и расчёт, и сохраняет
// знак границы — свой `parseFloat` молча выбрасывал «1+», «>1000» и «5,5».
import { labFieldEntry, labFieldUnreadReason } from '../../../engines/support-plan/lab-field-number';
// Проход 157: дата бланка выбирается человеком (см. `lab-entry-date`), а не берётся
// из момента сохранения — иначе анализ месячной давности становился «сегодняшним».
import { labEntryDate, todayLabDate } from './lab-entry-date';
const uid = () => { try { return crypto.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`; } catch { return `${Date.now()}_${Math.random().toString(36).slice(2)}`; } };

const PANELS: { id: string; icon: string; label: string; codes: string[] }[] = [
  { id: 'hormones', icon: '🧬', label: 'Гормональная панель', codes: ['TT','FT','E2','LH','FSH','PRL','SHBG','DHT','PROG','PROGESTERONE','CORTISOL','DHEA_S','ANDROSTENEDIONE','AMH','INHB','INHIBIN_B','GH','IGF1','IGFBP3'] },
  { id: 'biochem', icon: '🫁', label: 'Биохимия', codes: ['ALT','AST','GGT','ALP','BIL','DBIL','DIRECT_BIL','BILIRUBIN_TOTAL','BILIRUBIN_DIRECT','BILIRUBIN_INDIRECT','LDH','CK','CK_MB','AMYLASE','LIPASE','CHOLINESTERASE','UREA','UA','URIC_ACID','CREATININE','EGFR','GLU','HbA1c','TP','TOTAL_PROTEIN','ALB','PREALBUMIN','GLOBULIN','A_G_RATIO','BILE_ACIDS'] },
  { id: 'hematology', icon: '🩸', label: 'Гематология', codes: ['HGB','HCT','RBC','MCV','MCH','MCHC','RDW','PLT','WBC','RETICULOCYTES','FERRITIN','IRON','TIBC','TRANSFERRIN','TRANSFERRIN_SAT','HAPTOGLOBIN','ERYTHROPOIETIN'] },
  { id: 'lipids', icon: '❤️', label: 'Липиды', codes: ['LDL','HDL','TG','APO_A1','APO_B','LP_A','NON_HDL'] },
  { id: 'thyroid', icon: '🦋', label: 'Щитовидная железа', codes: ['TSH','FT3','FT4'] },
  { id: 'metabolism', icon: '⚡', label: 'Метаболизм', codes: ['INS','HOMA','HOMAIR','C_PEPTIDE','PROINSULIN','FRUCTOSAMINE','VITD','B12','FOL','VITAMIN_A','VITAMIN_E','VITAMIN_D','VITAMIN_B12','CALCIDIOL'] },
  { id: 'inflammation', icon: '🔥', label: 'Воспаление', codes: ['CRP','hsCRP','ESR','HOMOCYSTEINE','FIBRINOGEN','TNF_ALPHA','IL6','IL1B','LACTATE','AMMONIA'] },
  { id: 'cardiac', icon: '💓', label: 'Кардиомаркеры', codes: ['TROPONIN','TROPONIN_I','TROPONIN_T','NT_PROBNP','BNP','D_DIMER','ENDOTHELIN1','NO_MARKER','INR','APTT'] },
  { id: 'electrolytes', icon: '💧', label: 'Электролиты и минералы', codes: ['K','NA','CA','P','MG','SODIUM','POTASSIUM','CHLORIDE','CALCIUM','PHOSPHORUS','MAGNESIUM','COPPER','ZINC','SELENIUM'] },
  { id: 'extra', icon: '📋', label: 'Дополнительные', codes: ['PSA','PARATHYROID','CALCITONIN','OSTEOCALCIN','CYSTATIN_C','NGAL','KIM1','PROTEIN_URINE','MICROALB','OSMOLALITY','ANION_GAP','LIPASE','AMYLASE','PREALBUMIN','LP_A','TRANSFERRIN','IRON'] },
];

const PHASE_LABELS: Record<string, string> = {
  baseline: 'Базовый', on_cycle: 'На курсе', bridge: 'Мост',
  pct: 'ПКТ', post_pct: 'После ПКТ',
};

const LAB_SOURCES: { id: string; label: string; adjust: number }[] = [
  { id: 'standard', label: 'Стандарт', adjust: 1 },
  { id: 'invitro', label: 'Инвитро', adjust: 0.95 },
  { id: 'helix', label: 'Хеликс', adjust: 1.02 },
  { id: 'cmd', label: 'CMD', adjust: 0.98 },
  { id: 'other', label: 'Другая', adjust: 1 },
];

const ALL_UCUM_CODES = new Set(Object.keys(UCUM_MAP));

function getUniquePanelCodes(panelCodes: string[]): string[] {
  const seen = new Set<string>();
  return panelCodes.filter(c => {
    const upper = c.toUpperCase();
    if (seen.has(upper)) return false;
    if (!ALL_UCUM_CODES.has(upper)) return false;
    seen.add(upper);
    return true;
  });
}

export default function ExtendedLabsTab({
  labs,
  selectedPhase,
  onPhaseChange,
  tick,
  sex,
}: {
  labs: LabPoint[];
  selectedPhase: string;
  onPhaseChange: (phase: string) => void;
  tick: number;
  /** Л8: пол профиля — женские нормы (без sex — мужской путь 1-в-1). */
  sex?: 'male' | 'female';
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** Проход 155: поля, которые не станут записью, — с причиной, а не молча. */
  const [skipped, setSkipped] = useState<{ name: string; text: string; reason: string }[]>([]);
  /** Проход 157: дата бланка (по умолчанию — сегодня), а не дата сохранения. */
  const [entryDate, setEntryDate] = useState(todayLabDate);
  const [openPanels, setOpenPanels] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    PANELS.forEach(p => { init[p.id] = true; });
    return init;
  });

  const phaseLabs = useMemo(() => {
    return labs.filter(l => !l.archived && (!l.phase || l.phase === selectedPhase));
  }, [labs, selectedPhase]);

  const existingCodes = useMemo(() => {
    const map: Record<string, LabPoint> = {};
    for (const l of phaseLabs) {
      const code = l.code.toUpperCase();
      if (!map[code]) map[code] = l;
    }
    return map;
  }, [phaseLabs]);

  useEffect(() => {
    const prefill: Record<string, string> = {};
    for (const panel of PANELS) {
      for (const code of panel.codes) {
        const upper = code.toUpperCase();
        const existing = existingCodes[upper];
        // Проход 142: значение с границей в поле не переносим — «>1000» в
        // числовом поле станет 1000 и потеряет знак. Запись показывается рядом
        // (чип/placeholder), а поле остаётся пустым, пока человек не впишет своё.
        if (existing && !existing.bound) {
          prefill[upper] = String(existing.value);
        }
      }
    }
    setValues(prev => {
      const merged = { ...prefill };
      for (const k of Object.keys(prev)) {
        if (prev[k] !== '' && !merged[k]) merged[k] = prev[k];
      }
      return merged;
    });
  }, [selectedPhase, tick]);

  const handleValueChange = useCallback((code: string, val: string) => {
    setValues(prev => ({ ...prev, [code]: val }));
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaved(false);
    const skippedRows: { name: string; text: string; reason: string }[] = [];
    try {
      await db.init();
      let count = 0;
      const toArchive = labs.filter(l => !l.archived && (!l.phase || l.phase === selectedPhase));
      for (const lab of toArchive) {
        await db.put('labs_log', { ...lab, archived: true });
      }
      for (const [code, valStr] of Object.entries(values)) {
        if (!String(valStr ?? '').trim()) continue;
        // Проход 155: число и знак границы — из одного чтения (`labFieldEntry`).
        // Свой `parseFloat` терял знак и читал «1 000» как 1, «5,5» как 5.
        const entry = labFieldEntry(valStr);
        if (!entry) {
          skippedRows.push({
            name: ucumInfo(code)?.name || code,
            text: String(valStr).trim(),
            reason: labFieldUnreadReason(valStr),
          });
          continue;
        }
        const info = ucumInfo(code);
        const lab: LabPoint = {
          id: uid(),
          code: code.toUpperCase(),
          name: info?.name || code,
          value: entry.value,
          unit: info?.prefUnit || '',
          date: labEntryDate(entryDate),
          phase: selectedPhase,
          // Проход 142: число не меняли — знак границы принадлежит тому же
          // результату («>1000» не должен стать просто 1000 при пересохранении).
          // Проход 155: вписанный знак («>1000» в поле) главнее сохранённого ранее.
          bound: entry.bound ?? keptBound(existingCodes[code.toUpperCase()], entry.value),
        };
        await db.put('labs_log', lab);
        count++;
      }
      if (count > 0) notifyDataChange();
      setSkipped(skippedRows);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e: any) {
      console.error('Save failed', e);
    }
    setSaving(false);
  }, [values, selectedPhase, labs, existingCodes, entryDate]);

  const filledCount = useMemo(() => {
    return Object.values(values).filter(v => v.trim() !== '').length;
  }, [values]);

  return (
    <div className="labs-extended">
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <span style={{ fontSize: 18 }}>🔬</span>
        <span style={{ fontSize: 14, fontWeight: 700, flex: 1 }}>Расширенная панель анализов</span>
        <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>{Object.keys(UCUM_MAP).length} маркеров</span>
      </div>

      <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginBottom:10, lineHeight:1.5 }}>
        Все маркеры из каталога UCUM, сгруппированные по панелям. Ввод с авто-заполнением из существующих анализов для выбранной фазы. Коррекция референсов под разные лаборатории.
      </div>

      {/* Л10: пометка женских порогов (только sex=female) */}
      {sex === 'female' && (
        <div data-female-labs-note style={{ marginBottom:10, padding:'10px 12px', borderRadius:12, background:'rgba(244,114,182,0.06)', border:'1px solid rgba(244,114,182,0.18)', fontSize:11, color: 'var(--text, #f8fafc)', lineHeight:1.45 }}>
          {FEMALE_LABS_TAB_NOTE}
        </div>
      )}

      <div className="labs-phase-row" style={{ display:'flex', gap:10, overflowX:'auto', marginBottom:10, scrollbarWidth:'none', padding:'2px 2px 6px', scrollSnapType:'x proximity' }}>
        {Object.entries(PHASE_LABELS).map(([key, label]) => {
          const active = selectedPhase===key;
          return (
            <button key={key} onClick={() => onPhaseChange(key)} aria-pressed={active} style={{
              display:'flex', alignItems:'center', gap:12, padding:'12px 16px', borderRadius:14, minHeight:56, flexShrink:0, scrollSnapAlign:'start',
              whiteSpace:'nowrap', cursor:'pointer', transition:'all 0.18s ease',
              background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
              border: active ? '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              boxShadow: active ? 'none' : 'none',
              color: 'var(--text, #f8fafc)',
            }}>
              <span style={{ width:18, height:18, borderRadius:'50%', flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', border: active ? '2px solid var(--labs-accent, #00e68a)' : '2px solid rgba(255,255,255,0.22)', background: active ? 'var(--labs-accent, #00e68a)' : 'transparent' }}>
                {active && <span style={{ width:8, height:8, borderRadius:'50%', background:'var(--accent-contrast, #06281c)' }} />}
              </span>
              <span style={{ fontSize:13, fontWeight:800, color: active ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))' }}>{label}</span>
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
          {filledCount} / {Object.keys(UCUM_MAP).length} заполнено
        </span>
        {/* Проход 157: дата бланка, а не дата сохранения. */}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: 'var(--text, #f8fafc)' }}>
          Дата бланка
          <input
            type="date"
            aria-label="Дата бланка"
            data-lab-entry-date="1"
            value={entryDate}
            onChange={e => setEntryDate(e.target.value)}
            style={{
              padding: '6px 8px', background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderRadius: 8, color: 'var(--text, #f8fafc)', fontSize: 11, minHeight: 36, boxSizing: 'border-box',
            }}
          />
        </label>
        <button onClick={handleSave} disabled={saving || filledCount === 0} style={{
          padding: '8px 16px', borderRadius: 10, border: 'none', cursor: (saving || filledCount === 0) ? 'not-allowed' : 'pointer',
          background: saved ? '#22c55e' : filledCount > 0 ? 'var(--accent)' : 'var(--surface-2, #181d26)',
          color: saved ? '#fff' : filledCount > 0 ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
          fontWeight: 700, fontSize: 11, transition: 'all 0.2s',
        }}>
          {saving ? '⏳' : saved ? '✓ Сохранено' : `💾 Сохранить (${filledCount})`}
        </button>
      </div>

      {/* Проход 155: «Сохранено» больше не значит «всё сохранено» — поле без числа
          раньше выбрасывалось молча. */}
      {skipped.length > 0 && (
        <div data-lab-save-skipped={skipped.length} style={{ marginBottom:10, padding:'10px 12px', borderRadius:12, background:'rgba(245,158,11,0.08)', border:'1px solid rgba(245,158,11,0.25)', fontSize:11, color: 'var(--text, #f8fafc)', lineHeight:1.5 }}>
          <div style={{ fontWeight:800, color:'#fbbf24', marginBottom:4 }}>⚠ Не сохранено — {skipped.length}: в записи нет числа</div>
          {skipped.map(s => (
            <div key={s.name + s.text} data-lab-save-skipped-field={s.name}>• {s.name} «{s.text}» — {s.reason}</div>
          ))}
          <div style={{ marginTop:4 }}>Впишите число или его границу («&gt;1000», «&lt;0.5»), и поле станет записью.</div>
        </div>
      )}

      {PANELS.map(panel => {
        const uniqueCodes = getUniquePanelCodes(panel.codes);
        if (uniqueCodes.length === 0) return null;
        const isOpen = openPanels[panel.id];
        const panelFilled = uniqueCodes.filter(c => values[c] && values[c].trim() !== '').length;
        return (
          <div key={panel.id} style={{ marginBottom:8, borderRadius:14, overflow:'hidden', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', background:'var(--surface-1, #12161d)', borderLeft:'3px solid var(--labs-accent, #00e68a)' }}>
            <button onClick={() => setOpenPanels(prev => ({ ...prev, [panel.id]: !prev[panel.id] }))} style={{
              display:'flex', alignItems:'center', gap:8, width:'100%', padding:'12px 12px', cursor:'pointer', minHeight:52,
              background:'transparent', border:'none', color: 'var(--text, #f8fafc)', fontSize:13, fontWeight:800, textAlign:'left',
            }}>
              <span style={{ fontSize:12, transition:'transform 0.2s', transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)', flexShrink:0 }}>▶</span>
              <span style={{ flexShrink:0 }}>{panel.icon}</span>
              <span style={{ flex:1, minWidth:0 }}>{panel.label}</span>
              <span style={{ fontSize:11, color: panelFilled === uniqueCodes.length ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))', fontWeight:800, flexShrink:0 }}>
                {panelFilled}/{uniqueCodes.length}
              </span>
            </button>
            {isOpen && (
              <div style={{ padding:'0 10px 10px' }}>
                <div style={{ display:'grid', gap:6 }}>
                  {uniqueCodes.map(code => {
                    const info = UCUM_MAP[code];
                    if (!info) return null;
                    // Л8: женские нормы (getLabNorm; без sex — UCUM 1-в-1)
                    const norm = getLabNorm(code, sex) ?? { lln: info.lln, uln: info.uln, unit: info.prefUnit, female: false };
                    const existing = existingCodes[code];
                    const val = values[code] ?? '';
                    // Проход 155: число и знак границы — из одного чтения. Сторону
                    // доказывает `boundProvesSide`, а не сравнение обрезанного числа:
                    // «>5» при норме 30–300 — не «ниже нормы», а «без вывода».
                    const typed = labFieldEntry(val);
                    const hasVal = !!typed;
                    const side = typed ? boundProvesSide(typed.bound, typed.value, norm.lln, norm.uln) : undefined;
                    const rowColor = hasVal
                      ? (side === 'high' ? '#ef4444' : side === 'low' ? '#f97316' : typed!.bound ? '#94a3b8' : 'var(--accent)')
                      : 'var(--text, #f8fafc)';
                    return (
                      <div key={code} style={{
                        display:'flex', alignItems:'center', gap:6, padding:'10px 10px', borderRadius:12, minHeight:48,
                        background: hasVal ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.08)' : existing ? 'rgba(59,130,246,0.08)' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border:`1px solid ${hasVal ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.18)' : existing ? 'rgba(59,130,246,0.16)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                      }}>
                        <span style={{ fontSize:11, fontWeight:700, minWidth:80, color: 'var(--text, #f8fafc)', flexShrink:0 }}>
                          {info.name}
                        </span>
                        <input
                          value={val}
                          onChange={e => handleValueChange(code, e.target.value)}
                          placeholder={existing ? labValueLabel(existing.value, existing.bound) : '—'}
                          type="text"
                          inputMode="decimal" aria-label={info.name}
                          style={{
                            width:64, padding:'8px 8px', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', minHeight:48,
                            borderRadius:10, color: rowColor,
                            fontSize:12, fontWeight:700, textAlign:'right',
                          }}
                        />
                        <span style={{ fontSize:10, color: 'var(--text, #f8fafc)', minWidth:32, fontWeight:600 }}>{info.prefUnit}</span>
                        <span data-female-lab-row={norm.female ? code : undefined} style={{ fontSize:10, color: 'var(--text, #f8fafc)', minWidth:56, fontWeight:600 }}>
                          {norm.lln}–{norm.uln}{norm.female ? ' ♀' : ''}
                        </span>
                        {existing && !hasVal && (
                          <span data-lab-bound={existing.bound ? 'yes' : undefined} style={{ fontSize:10, padding:'2px 6px', borderRadius:999, background:'rgba(59,130,246,0.15)', color:'#3b82f6', fontWeight:700 }}>
                            {labValueLabel(existing.value, existing.bound)} {info.prefUnit}
                          </span>
                        )}
                        {hasVal && (
                          <span style={{ fontSize:10, padding:'3px 7px', borderRadius:999, fontWeight:800,
                            background: side === 'high' ? 'rgba(239,68,68,0.15)' : side === 'low' ? 'rgba(249,115,22,0.15)' : typed!.bound ? 'rgba(148,163,184,0.18)' : 'rgba(0,230,138,0.15)',
                            color: rowColor,
                          }}>
                            {side === 'high' ? '↑' : side === 'low' ? '↓' : typed!.bound ?? '✓'}
                          </span>
                        )}
                        {/* Проход 155: в поле стоит текст, из которого числа нет — строка
                            выглядела незаполненной, а запись при сохранении исчезала. */}
                        {!hasVal && val.trim() !== '' && (
                          <span data-lab-unread-inline={code} style={{ fontSize:10, padding:'2px 6px', borderRadius:999, background:'rgba(245,158,11,0.15)', color:'#fbbf24', fontWeight:700 }}>
                            не число
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}

      <div style={{ height: 16 }} />
    </div>
  );
}
