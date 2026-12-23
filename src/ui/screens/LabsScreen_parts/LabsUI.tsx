import React from 'react';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';
import { makeAlpha } from '../../native/accent';

// ═══════════════════════════════════════════════════════════════
// LabsUI — единая дизайн-система блока «Анализы»
// Glass + accent (за темой APK через --labs-accent, фолбэк минт) + системные цвета
// ═══════════════════════════════════════════════════════════════

export const LABS_ACCENT = 'var(--labs-accent, #00e68a)';
export const LABS_ACCENT_RGB = 'var(--labs-accent-rgb, 0,230,138)';
/** Единая реализация — native/accent.makeAlpha (сигнатура и выхлоп те же).
 * Лениво: прямой вызов на топ-левеле ронял прод-билд (TDZ — makeAlpha живёт
 * в main-чанке, LabsUI в labs-ui; порядок evaluation чанков не гарантирован). */
let labsAlphaCache: ((c: string, hexAlpha: string) => string) | null = null;
export const labsWithAlpha = (c: string, hexAlpha: string): string => {
  if (!labsAlphaCache) labsAlphaCache = makeAlpha(LABS_ACCENT, LABS_ACCENT_RGB);
  return labsAlphaCache(c, hexAlpha);
};
export const LABS_ACCENT_DIM = 'rgba(var(--labs-accent-rgb, 0,230,138), 0.12)';
export const LABS_ACCENT_BORDER = 'rgba(var(--labs-accent-rgb, 0,230,138), 0.22)';
export const LABS_ACCENT_SOFT = 'rgba(var(--labs-accent-rgb, 0,230,138), 0.06)';

export const LABS_SYS_COLOR: Record<string, string> = {
  hepatic: '#22c55e', renal: '#3b82f6', endocrine: '#a855f7',
  hematologic: '#ef4444', cardio: '#f97316', metabolic: '#eab308',
  reproductive: '#ec4899', neuro: '#14b8a6', other: '#6b7280',
  blood: '#ef4444', vessels: '#fb923c', ghigf: '#8b5cf6', ins_axis: '#f59e0b',
  thyroid: '#06b6d4', prostate: '#ec4899', skin: '#f97316', immunity: '#22c55e',
  musculoskeletal: '#84cc16', neuro_toxicity: '#14b8a6',
};

export const LABS_SYS_LABEL: Record<string, string> = {
  cardio: 'Сердце и сосуды', hepatic: 'Печень', renal: 'Почки',
  neuro: 'Нервная система', endocrine: 'Эндокринная', hematologic: 'Кровь',
  reproductive: 'Репродуктивная', musculoskeletal: 'Опорно-двиг.', metabolic: 'Метаболизм',
  ghigf: 'GH/IGF-1', ins_axis: 'Инсулин', neuro_toxicity: 'Нейротокс.', blood: 'Кровь',
  vessels: 'Сосуды', immunity: 'Иммунитет', thyroid: 'Щитовидная', prostate: 'Простата', skin: 'Кожа',
  other: 'Прочее',
};

export const LABS_SYS_ICON: Record<string, NativeIconName> = {
  hepatic: 'lungs', renal: 'kidney', endocrine: 'layers', hematologic: 'droplet',
  cardio: 'heart', metabolic: 'zap', reproductive: 'dot', neuro: 'cpu', other: 'file',
  blood: 'droplet', vessels: 'activity', ghigf: 'flask', ins_axis: 'syringe', thyroid: 'butterfly',
  prostate: 'search', skin: 'star', immunity: 'shield', musculoskeletal: 'move', neuro_toxicity: 'cpu',
};

export const LABS_SYSTEM_GROUPS: Record<string, string[]> = {
  hepatic: ['ALT','AST','GGT','ALP','BILIRUBIN_TOTAL','BIL','ALB','LDH','BILIRUBIN_DIRECT','BILIRUBIN_INDIRECT'],
  renal: ['CREATININE','BUN','EGFR','PROTEIN_TOTAL','TP','UA','UACR','K','NA','CA','P','MG'],
  endocrine: ['TT','TSH','FT3','FT4','E2','PRL','LH','FSH','SHBG','CORTISOL','INS','HOMA','IGF1','TOTAL_T3','TOTAL_T4','TG_AB','TPO_AB','THYROGLOBULIN'],
  hematologic: ['HGB','HCT','PLT','WBC','RBC','MCV','MCH','MCHC','RDW','IRON','TRANSFERRIN','TIBC','TRANSFERRIN_SAT','FERRITIN'],
  cardio: ['LDL','HDL','TG','CHOL','APO_B','APOB','APO_A1','APOA1','NON_HDL','LP_A','CRP','hsCRP','FIBRINOGEN','D_DIMER'],
  metabolic: ['GLUCOSE','GLU','HBA1C','INSULIN','HOMA_IR','VITD','VITAMIN_D','CALCIDIOL','B12','VITAMIN_B12','FOLATE','FOL'],
  urinalysis: ['URINE_SG','URINE_PH','URINE_PROTEIN_QR','URINE_GLUCOSE_QR','URINE_KETONES_QR','URINE_BILIRUBIN_QR','UROBILINOGEN_QR','URINE_NITRITE_QR','URINE_LEU_QR','URINE_BLOOD_QR','URINE_LEU','URINE_ERY','URINE_EPITHELIAL','URINE_CYLINDERS'],
  reproductive: ['PSA','DHEA_S','AMH','INHIBIN_B','PROGESTERONE','DHT','FT','TESTOSTERONE','ESTRADIOL'],
  neuro: ['HOMOCYSTEINE','BDNF','SEROTONIN','DOPAMINE','GABA','VITAMIN_B12','FOLATE','FOL'],
};

export function getLabsSystem(code: string): string {
  const upper = (code || '').toUpperCase();
  for (const [sys, codes] of Object.entries(LABS_SYSTEM_GROUPS)) {
    if (codes.includes(upper)) return sys;
  }
  return 'other';
}

// ── Карточки ──
// Athletic Precision: плоские поверхности на токенах, без стекла и blur.
const ATH_CARD_SHADOW = 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))';

export const LABS_CARD: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
  padding: 14,
  boxShadow: ATH_CARD_SHADOW,
};

export const LABS_CARD_FLAT: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
  padding: 12,
  boxShadow: ATH_CARD_SHADOW,
};

export const LABS_GLASS_HERO: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
};

// ── Пилюли / табы ──
// Athletic Precision: 48px тач, актив — accent-soft + accent-line, без градиентов и glow.
export const pillStyle = (active: boolean, color = LABS_ACCENT): React.CSSProperties => ({
  padding: '10px 16px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  fontSize: 12,
  fontWeight: 800,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  transition: 'background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease',
  flexShrink: 0,
  minHeight: 48,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  background: active
    ? color === LABS_ACCENT
      ? 'var(--accent-soft, rgba(0,230,138,0.14))'
      : labsWithAlpha(color, '22')
    : 'var(--surface-2, #181d26)',
  color: active ? (color === LABS_ACCENT ? 'var(--accent, #00e68a)' : color) : 'var(--text-dim, rgba(248,250,252,0.68))',
  border: active
    ? `1px solid ${color === LABS_ACCENT ? 'var(--accent-line, rgba(0,230,138,0.45))' : labsWithAlpha(color, '45')}`
    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  letterSpacing: active ? 0.2 : 0,
  boxShadow: 'none',
});

export const sysPillStyle = (active: boolean, color: string): React.CSSProperties => ({
  padding: '10px 14px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  fontSize: 11,
  fontWeight: 800,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  flexShrink: 0,
  minHeight: 48,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  background: active ? labsWithAlpha(color, '22') : 'var(--surface-2, #181d26)',
  color: active ? 'var(--text, #f8fafc)' : 'var(--text-dim, rgba(248,250,252,0.68))',
  border: `1px solid ${active ? labsWithAlpha(color, '45') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
  transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
  boxShadow: 'none',
});

// ── Мини-компоненты ──

export const LabsSectionHeader: React.FC<{ icon: React.ReactNode; title: string; subtitle?: string; right?: React.ReactNode; accent?: string }> = ({ icon, title, subtitle, right, accent = LABS_ACCENT }) => (
  <div className="labs-sec-head" style={{ display:'flex', alignItems:'center', gap:12, marginBottom:14, borderLeft:`3px solid ${accent}`, paddingLeft:12 }}>
    <div style={{
      width:42, height:42, borderRadius:'var(--ath-radius-sm, 10px)', display:'flex', alignItems:'center', justifyContent:'center',
      background: labsWithAlpha(accent, '18'), border:`1px solid ${labsWithAlpha(accent, '30')}`, color: accent, flexShrink:0,
    }}>{icon}</div>
    <div style={{ flex:1, minWidth:0 }}>
      <div style={{ fontSize:16, fontWeight:800, color:'var(--text, #f8fafc)', lineHeight:1.1, letterSpacing:-0.2 }}>{title}</div>
      {subtitle && <div style={{ fontSize:12, color:'var(--text-dim, rgba(248,250,252,0.68))', marginTop:3, lineHeight:1.5 }}>{subtitle}</div>}
    </div>
    {right}
  </div>
);

export const LabsKpiCard: React.FC<{ icon: React.ReactNode; label: string; value: string | number; sub?: string; color: string; accent?: string }> = ({ icon, label, value, sub, color }) => (
  <div className="labs-kpi" style={{
    background: 'var(--surface-1, #12161d)',
    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
    borderTop: `2px solid ${color}`,
    borderRadius: 'var(--ath-radius, 14px)',
    padding: '14px 8px 12px',
    textAlign: 'center',
    position: 'relative',
    overflow: 'hidden',
    boxShadow: ATH_CARD_SHADOW,
    minHeight: 104,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
  }}>
    <div style={{ position:'absolute', top:-12, right:-12, width:52, height:52, borderRadius:'50%', background: labsWithAlpha(color, '10') }} />
    <div style={{ marginBottom:6, color, display:'flex', justifyContent:'center' }}>{icon}</div>
    <div style={{ fontSize:26, fontWeight:900, color, lineHeight:1, fontVariantNumeric:'tabular-nums', letterSpacing:-0.5 }}>{value}</div>
    <div style={{ fontSize:9, fontWeight:800, color:'var(--text-dim, rgba(248,250,252,0.68))', marginTop:4, letterSpacing:0.6, textTransform:'uppercase', opacity:0.95 }}>{label}</div>
    {sub && <div style={{ fontSize:11, color:'var(--text-muted, rgba(248,250,252,0.58))', marginTop:2, fontWeight:600 }}>{sub}</div>}
  </div>
);

export const LabsProgressBar: React.FC<{ value: number; color?: string; height?: number; showPct?: boolean }> = ({ value, color = LABS_ACCENT, height = 6, showPct }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
    <div style={{ flex: 1, height, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', borderRadius: 999, overflow: 'hidden' }}>
      <div style={{ width: `${Math.max(0, Math.min(100, value))}%`, height: '100%', background: color, borderRadius: 999, transition: 'width 0.5s ease' }} />
    </div>
    {showPct && <span style={{ fontSize: 10, fontWeight: 800, color, minWidth: 28, textAlign: 'right' }}>{Math.round(value)}%</span>}
  </div>
);

export const LabsRing: React.FC<{ value: number; size?: number; stroke?: number; color?: string; bg?: string; children?: React.ReactNode }> = ({ value, size = 52, stroke = 5, color = LABS_ACCENT, bg = 'var(--surface-subtle, rgba(255,255,255,0.045))', children }) => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(100, value)) / 100);
  return (
    <div style={{ width: size, height: size, position: 'relative', flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={bg} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} style={{ transition: 'stroke-dashoffset 0.6s ease' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
        {children}
      </div>
    </div>
  );
};

export const LabsBadge: React.FC<{ color: string; bg?: string; children: React.ReactNode; small?: boolean }> = ({ color, bg, children, small }) => (
  <span style={{
    fontSize: small ? 8 : 9, fontWeight: 700, padding: small ? '1px 5px' : '2px 7px', borderRadius: 999,
    background: bg || labsWithAlpha(color, '18'), color, border: `1px solid ${labsWithAlpha(color, '30')}`, whiteSpace: 'nowrap',
  }}>{children}</span>
);

export const LabsEmpty: React.FC<{ icon: React.ReactNode; title: string; desc: string; action?: React.ReactNode }> = ({ icon, title, desc, action }) => (
  <div className="labs-empty" style={{ ...LABS_CARD_FLAT, textAlign: 'center', padding: 24, borderStyle: 'dashed' }}>
    <div style={{ marginBottom: 10, color: 'var(--text-dim, rgba(248,250,252,0.68))', display: 'flex', justifyContent: 'center', opacity: 0.9 }}>{icon}</div>
    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>{title}</div>
    <div style={{ fontSize: 12, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.5, marginBottom: action ? 12 : 0 }}>{desc}</div>
    {action}
  </div>
);

export function labsStatusColor(v: number, invert?: boolean): string {
  if (!invert) { if (v <= 25) return '#22c55e'; if (v <= 50) return '#eab308'; if (v <= 75) return '#f97316'; return '#ef4444'; }
  if (v >= 70) return '#22c55e'; if (v >= 40) return '#eab308'; return '#ef4444';
}
export function labsRiskLevel(v: number): 'low' | 'medium' | 'high' | 'critical' {
  if (v <= 25) return 'low'; if (v <= 50) return 'medium'; if (v <= 75) return 'high'; return 'critical';
}
export const labsRiskBg: Record<string, string> = {
  low: 'rgba(34,197,94,0.10)', medium: 'rgba(234,179,8,0.10)', high: 'rgba(249,115,22,0.10)', critical: 'rgba(239,68,68,0.10)',
};
export const labsRiskColor: Record<string, string> = {
  low: '#22c55e', medium: '#eab308', high: '#f97316', critical: '#ef4444',
};
