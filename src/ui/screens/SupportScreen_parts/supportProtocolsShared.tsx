// @ts-nocheck
/**
 * supportProtocolsShared.tsx — обновлённая визуальная система протоколов.
 * Карточки с глубиной, чипы крупнее, типографика 12-13px, консистентные отступы.
 */
import React from 'react';
import { NUTRIENT_LIMITS_V2 } from '../../../engines/support-limits';
import {
  MEDICAL_DISCLAIMER_RU,
  MEDICAL_NOT_PRESCRIPTION_SHORT,
  isRxProtocolText,
  medicalRowNote,
} from '../../../data/medical-protocol-meta';

const baseCard: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  borderRadius: 'var(--ath-radius, 14px)',
  padding: 14,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
};

export const cardBg: React.CSSProperties = { ...baseCard };

export const pillActive = (c: string): React.CSSProperties => ({
  padding: '8px 14px',
  borderRadius: 20,
  fontSize: 12,
  fontWeight: 800,
  whiteSpace: 'nowrap' as const,
  cursor: 'pointer',
  background: c,
  color: 'var(--accent-contrast, #06281c)',
  border: `1px solid ${c}`,
  boxShadow: 'none',
  minHeight: 34,
  display: 'inline-flex',
  alignItems: 'center',
});

export const pillInactive = (): React.CSSProperties => ({
  padding: '8px 14px',
  borderRadius: 20,
  fontSize: 12,
  fontWeight: 600,
  whiteSpace: 'nowrap' as const,
  cursor: 'pointer',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text-secondary, rgba(248,250,252,0.82))',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  minHeight: 34,
  display: 'inline-flex',
  alignItems: 'center',
});

export const PhaseLabel: React.FC<{ label: string; color: string }> = ({ label, color }) => (
  <span className="sup-phaselabel" style={{ fontSize: 11, fontWeight: 800, padding: '3px 8px', borderRadius: 20, background: color + '18', color, border: `1px solid ${color}30` }}>{label}</span>
);

// ── UL-контур таблиц протоколов (проход 36) ───────────────────────────────
// Таблицы протоколов — клинические диапазоны (магний 400–600, цинк 50, B6 25).
// Правило проекта: такие диапазоны остаются, но верхняя граница выше предела
// реестра печатается С ПРЕДЕЛОМ РЯДОМ, а не «молча». Здесь один парсер
// «имя строки → вещество реестра»: иначе подпись пришлось бы дублировать в
// каждой таблице и она бы снова разошлась с `NUTRIENT_LIMITS_V2`.

type UlProbe = { re: RegExp; nutrient: string; short: string; unit: 'mg' | 'mcg' | 'iu'; iuToTarget?: number };

const UL_PROBES: UlProbe[] = [
  { re: /магн|magnesium/i, nutrient: 'magnesium', short: 'Mg', unit: 'mg' },
  { re: /цинк|zinc/i, nutrient: 'zinc', short: 'Zn', unit: 'mg' },
  { re: /пиридокс|\bp5p\b|\bb6\b/i, nutrient: 'vitamin_b6', short: 'B6', unit: 'mg' },
  { re: /витамин\s*d|\bd3\b|холекальциферол/i, nutrient: 'vitamin_d', short: 'D', unit: 'iu' },
  { re: /селен|selenium|\bse\b/i, nutrient: 'selenium', short: 'Se', unit: 'mcg' },
  // Реестр витамина E — мг α-токоферола; в протоколах доза часто в МЕ.
  { re: /витамин\s*e|токоферол|tocopherol/i, nutrient: 'vitamin_e', short: 'E', unit: 'mg', iuToTarget: 0.67 },
  { re: /желез|\biron\b/i, nutrient: 'iron', short: 'Fe', unit: 'mg' },
];

const UL_UNIT_RU: Record<string, string> = { mg: 'мг', mcg: 'мкг', iu: 'МЕ' };

/** Единица из текста дозы → базовая ('mg' | 'mcg' | 'iu'). */
function doseUnitOf(raw: string): 'mg' | 'mcg' | 'iu' | null {
  const u = raw.toLowerCase().replace(/\s+/g, '');
  if (u === 'мг' || u === 'mg') return 'mg';
  if (u === 'мкг' || u === 'mcg' || u === 'µg' || u === 'мкгэ') return 'mcg';
  if (u === 'ме' || u === 'iu' || u === 'ме') return 'iu';
  return null;
}

const DOSE_RE = /(\d+(?:[.,]\d+)?)\s*(?:[-–—]\s*(\d+(?:[.,]\d+)?))?\s*(мкг|мг|mg|mcg|µg|МЕ|IU)/gi;

/**
 * Верхняя граница дозы строки выше UL реестра → подпись «выше UL N ед.».
 * `null` — строка не про нутриент с пределом, доза вес-зависимая (мг/кг) или
 * в пределах: тогда таблица остаётся клинической и ничего не печатаем.
 * Для комбинированной строки («Магний + B6») проверяются все пробы разом.
 */
export function doseUlHint(name: string, dose: string): string | null {
  const text = `${name || ''} ${dose || ''}`;
  const probes = UL_PROBES.filter(p => p.re.test(name || '') || p.re.test(dose || ''));
  if (!probes.length) return null;
  if (/\/\s*кг/i.test(text)) return null; // вес-зависимую дозу без веса не сравниваем

  const hits: Array<{ short: string; text: string }> = [];
  for (const probe of probes) {
    const lim = NUTRIENT_LIMITS_V2[probe.nutrient];
    if (!lim || !(lim.value > 0) || lim.kind === 'NotEstablished') continue;

    let max = 0;
    DOSE_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = DOSE_RE.exec(text)) !== null) {
      const unit = doseUnitOf(m[3]);
      if (!unit) continue;
      const nums = [m[1], m[2]].filter(Boolean).map(s => parseFloat(String(s).replace(',', '.')));
      const hi = Math.max(...nums);
      let v: number | null = null;
      if (unit === probe.unit) v = hi;
      else if (unit === 'iu' && probe.iuToTarget) v = hi * probe.iuToTarget;
      else if (unit === 'mg' && probe.unit === 'mcg') v = hi * 1000;
      else if (unit === 'mcg' && probe.unit === 'mg') v = hi / 1000;
      if (v == null) continue;
      if (v > max) max = v;
    }
    if (max > lim.value) {
      // SafeLevel (железо) — НЕ порог токсичности: реестр прямо запрещает
      // показывать дозу железа как «превышение нормы» (см. note записи iron).
      const word = lim.kind === 'SafeLevel' ? 'Safe Level' : 'UL';
      hits.push({ short: probe.short, text: `выше ${word} ${lim.value} ${UL_UNIT_RU[lim.unit] || ''}`.trim() });
    }
  }
  if (!hits.length) return null;
  // Одна проба — без префикса (читается как обычная пометка); несколько —
  // с короткими именами, иначе непонятно, чей это предел.
  if (hits.length === 1) return hits[0].text;
  return hits.map(h => `${h.short} ${h.text}`).join(' · ');
}

/** Плашка «выше UL» рядом с дозой строки протокола. */
export const DoseUlBadge: React.FC<{ name?: string; dose?: string }> = ({ name, dose }) => {
  const hint = doseUlHint(name || '', dose || '');
  if (!hint) return null;
  // Железо: EFSA не установила UL — 40 мг это safe level. Подсказка не должна
  // читаться как «токсичная доза».
  const isSafe = hint.includes('Safe Level');
  return (
    <span
      data-dose-ul
      title={isSafe
        ? 'EFSA 2024: UL для железа НЕ установлен, 40 мг — «safe level» (уровень, выше которого не наблюдали побочных эффектов). Перегрузка оценивается по ферритину/TSAT/HCT, а не по дозе'
        : 'Клинический диапазон протокола превышает верхний предел добавок — приём выше предела только по назначению/курсом'}
      style={{ fontSize: 10, fontWeight: 800, color: isSafe ? '#38bdf8' : '#f59e0b', background: isSafe ? 'rgba(56,189,248,0.12)' : 'rgba(245,158,11,0.12)', border: isSafe ? '1px solid rgba(56,189,248,0.28)' : '1px solid rgba(245,158,11,0.28)', borderRadius: 20, padding: '2px 7px', whiteSpace: 'nowrap' }}
    >
      ⚠ {hint}
    </span>
  );
};

// ── Медицинское обрамление строк протоколов (2026-12-23) ──────────────────
// Дозы/схемы/примечания НЕ удаляются: каждая строка получает Rx-бейдж и
// медицинскую строку «справочно/ Rx — только по назначению врача» + доказательность,
// если она уже явно стоит в примечании ([A]/[B]/[C]/[D]); иначе — ничего не выдумываем.

/** Авто-Rx: явный rx важнее; иначе 💊 в имени или рецептурный термин в имени/примечании. */
export function isRxItem(name?: string, note?: string, rx?: boolean): boolean {
  if (rx != null) return !!rx;
  return /💊/.test(String(name || '')) || isRxProtocolText(`${name || ''} ${note || ''}`);
}

/** Уровень доказательности из явной метки в примечании ([A]/[B]/[C]/[D]); иначе undefined. */
export function evidenceLevelFromNote(note?: string): string | undefined {
  const m = String(note || '').match(/\[([ABCD])(?=[\s\]—–-])/);
  return m ? `уровень ${m[1]} (см. примечание)` : undefined;
}

/** Строка мед-обрамления позиции: Rx/справочно + врач + доказательность только из явной метки. */
export function medicalLineFor(
  name?: string,
  note?: string,
  opts?: { rx?: boolean; evidence?: string; source?: string },
): string {
  const rx = isRxItem(name, note, opts?.rx);
  const evidence = opts?.evidence ?? evidenceLevelFromNote(note);
  const source = opts?.source ?? '';
  return medicalRowNote({ name, note, rx, evidence, source });
}

/** Компактный бейдж рецептурной позиции; для не-рецептурных возвращает null. */
export const RxBadge: React.FC<{ name?: string; note?: string; rx?: boolean }> = ({ name, note, rx }) => {
  if (!isRxItem(name, note, rx)) return null;
  return (
    <span data-rx-badge title="Рецептурный препарат: только по назначению врача после осмотра и анализов" style={{ fontSize: 10, fontWeight: 800, color: '#fca5a5', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.28)', borderRadius: 20, padding: '2px 7px', whiteSpace: 'nowrap' }}>
      💊 Rx — только по назначению врача
    </span>
  );
};

export const ItemRow: React.FC<{ name: string; dose: string; timing: string; note: string; color: string; rx?: boolean; evidence?: string; source?: string }> = ({ name, dose, timing, note, color, rx, evidence, source }) => (
  <div className="sup-itemrow" style={{ padding: '10px 12px', borderRadius: 12, marginBottom: 6, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', minWidth: 0, display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>{name}<RxBadge name={name} note={note} rx={rx} /></span>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color }}>{dose}</span>
        <DoseUlBadge name={name} dose={dose} />
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', padding: '3px 8px', borderRadius: 20, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.06)' }}>{timing}</span>
      </div>
    </div>
    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', lineHeight: 1.4, marginTop: 4 }}>{note}</div>
    <div data-medical-note style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', lineHeight: 1.4, marginTop: 4 }}>{medicalLineFor(name, note, { rx, evidence, source })}</div>
  </div>
);

export const triageBadge = (tier: 'ess' | 'rec' | 'opt') => {
  const cfg: Record<string, { label: string; color: string; bg: string }> = {
    ess: { label: '🔴 Обязательно', color: '#ef4444', bg: 'rgba(239,68,68,0.12)' },
    rec: { label: '🟡 Рекомендовано', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
    opt: { label: '🟢 Опционально', color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
  };
  const c = cfg[tier];
  return <span style={{ fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 20, background: c.bg, color: c.color, border: `1px solid ${c.color}28`, marginLeft: 6 }}>{c.label}</span>;
};

export const phaseBadge = (phase: string) => {
  const colors: Record<string, string> = { blast: '#ef4444', cruise: '#f59e0b', pct: '#22c55e', bridge: '#6366f1', trt: '#3b82f6' };
  return <span style={{ fontSize: 10, fontWeight: 800, padding: '3px 7px', borderRadius: 20, background: (colors[phase] || '#888') + '18', color: colors[phase] || '#888', border: `1px solid ${(colors[phase] || '#888')}25`, marginLeft: 6 }}>{phase === 'blast' ? 'Курс' : phase === 'cruise' ? 'Крейсер' : phase === 'pct' ? 'ПКТ' : phase === 'bridge' ? 'Мост' : phase === 'trt' ? 'TRT' : phase}</span>;
};

export const ItemRowTriage: React.FC<{ name: string; dose: string; timing: string; note: string; color: string; tier?: 'ess' | 'rec' | 'opt'; phase?: string; rx?: boolean; evidence?: string; source?: string }> = ({ name, dose, timing, note, color, tier, phase, rx, evidence, source }) => (
  <div style={{ padding: '10px 12px', borderRadius: 12, marginBottom: 6, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>{name}<RxBadge name={name} note={note} rx={rx} />{tier ? triageBadge(tier) : null}{phase ? phaseBadge(phase) : null}</span>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span style={{ fontSize: 12, fontWeight: 800, color }}>{dose}</span>
        <DoseUlBadge name={name} dose={dose} />
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', padding: '3px 8px', borderRadius: 20, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.06)' }}>{timing}</span>
      </div>
    </div>
    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', lineHeight: 1.4, marginTop: 4 }}>{note}</div>
    <div data-medical-note style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', lineHeight: 1.4, marginTop: 4 }}>{medicalLineFor(name, note, { rx, evidence, source })}</div>
  </div>
);

export const renderRow = (x: any, i: number, color: string) => (
  <div key={i} style={{ padding: '10px 12px', borderRadius: 12, marginBottom: 6, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>{x.n}<RxBadge name={x.n} note={x.o} rx={x.rx} /></span>
      {x.d ? <span style={{ fontSize: 11, fontWeight: 700, color, background: `${color}14`, padding: '2px 7px', borderRadius: 20, border: `1px solid ${color}22` }}>{x.d}</span> : null}
      <DoseUlBadge name={x.n} dose={x.d} />
      <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>· {x.t}</span>
    </div>
    {x.o ? <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginTop: 4, padding: '6px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', borderLeft: `3px solid ${color}55` }}>💡 {x.o}</div> : null}
    <div data-medical-note style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', lineHeight: 1.4, marginTop: 4 }}>{medicalLineFor(x.n, x.o, { rx: x.rx, evidence: x.evidence, source: x.source })}</div>
  </div>
);

export const renderPhase = (p: any, i: number) => (
  <div key={i} style={{ borderRadius: 'var(--ath-radius, 14px)', background: 'var(--surface-1, #12161d)', border: '1px solid ' + p.color + '22', padding: 14 }}>
    <div style={{ fontSize: 13, fontWeight: 850, color: p.color, letterSpacing: '-0.2px' }}>{p.phase}</div>
    <div style={{ fontSize: 11, fontWeight: 700, color: p.color + 'CC', marginBottom: 4 }}>{p.label}</div>
    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginBottom: 6, padding: '6px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.03)' }}>{p.condition}</div>
    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', marginBottom: 10, lineHeight: 1.45 }}>{p.desc}</div>
    {p.items.map((x: any, xi: number) => (
      <div key={xi} style={{ padding: '9px 10px', borderRadius: 10, marginBottom: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>{x.name}<RxBadge name={x.name} note={x.note} rx={x.rx} /></span>
          <span style={{ fontSize: 11, color: p.color, fontWeight: 800, background: `${p.color}14`, padding: '2px 7px', borderRadius: 20, border: `1px solid ${p.color}22` }}>{x.dose}</span>
          <DoseUlBadge name={x.name} dose={x.dose} />
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>· {x.timing}</span>
        </div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 4, lineHeight: 1.4 }}>{x.note}</div>
        <div data-medical-note style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', lineHeight: 1.4, marginTop: 4 }}>{medicalLineFor(x.name, x.note, { rx: x.rx, evidence: x.evidence, source: x.source })}</div>
      </div>
    ))}
  </div>
);

export const timingBlock = (protocol: string, slots: Array<{ time: string; items: Array<{ n: string; why: string }> }>) => (
  <div style={cardBg}>
    <div style={{ fontSize: 13, fontWeight: 800, color: '#60a5fa', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ width: 28, height: 28, borderRadius: 10, background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>⏰</span> Тайминг приёма
    </div>
    {slots.map((slot: any, si: number) => (
      <div key={si} style={{ padding: '10px 12px', borderRadius: 12, marginBottom: 8, background: 'rgba(59,130,246,0.06)', border: '1px solid rgba(59,130,246,0.12)' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: '#60a5fa', marginBottom: 6 }}>{slot.time}</div>
        {slot.items.map((x: any, xi: number) => (
          <div key={xi} style={{ padding: '8px 10px', borderRadius: 10, marginBottom: 4, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.04)' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>{x.n}</span>
            <DoseUlBadge name={x.n} />
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginLeft: 8 }}>— {x.why}</span>
          </div>
        ))}
      </div>
    ))}
  </div>
);

export const monitoringBlock = (markers: Array<{ marker: string; target: string; when: string; action: string }>) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <div style={cardBg}>
      <div style={{ fontSize: 13, fontWeight: 800, color: '#60a5fa', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 28, height: 28, borderRadius: 10, background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>🧪</span> Лабораторный мониторинг
      </div>
      {markers.map((m: any, i: number) => (
        <div key={i} style={{ padding: '12px', borderRadius: 12, marginBottom: 8, background: 'rgba(59,130,246,0.05)', border: '1px solid rgba(59,130,246,0.10)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#60a5fa', minWidth: 0 }}>{m.marker}</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa', background: 'rgba(59,130,246,0.12)', padding: '3px 8px', borderRadius: 20, border: '1px solid rgba(59,130,246,0.18)' }}>{m.when}</span>
          </div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', marginBottom: 6 }}><b style={{ color: '#60a5fa' }}>Цель: {m.target}</b></div>
          <div style={{ fontSize: 11, color: '#93c5fd', lineHeight: 1.4, padding: '8px 10px', borderRadius: 10, background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.12)' }}>💡 {m.action}</div>
        </div>
      ))}
    </div>
  </div>
);

export const RX_NOTE = ' 💊 рецептурно — только по назначению врача';

// ── P1-аудит 2026-09 (план SUPPORT-PROTOCOLS-AUDIT-PLAN): единые дисклеймеры ──
export const PROTOCOL_DISCLAIMER_TEXT = 'Справочник, а не назначение: примерные ориентиры доз и фаз. Любые рецептурные позиции (💊) — только по назначению врача после очных анализов. Фазы 3–4 — только врач. В/в формы — только стационар.';

/** Единый дисклеймер «примерный справочник» — в шапку каждого протокола. */
export const ProtocolDisclaimer: React.FC = () => (
  <div style={{ borderRadius: 14, padding: '12px 14px', background: 'rgba(148,163,184,0.08)', border: '1px solid rgba(148,163,184,0.25)' }}>
    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>📋 {PROTOCOL_DISCLAIMER_TEXT}</div>
  </div>
);

/** Медицинская рамка для каждого протокола: справочник + не назначение + легенда Rx (2026-12-23). */
export const ProtocolMedicalDiscipline: React.FC = () => (
  <div data-medical-discipline style={{ borderRadius: 14, padding: '12px 14px', background: 'rgba(148,163,184,0.08)', border: '1px solid rgba(148,163,184,0.25)' }}>
    <div style={{ fontSize: 11, fontWeight: 800, color: '#fca5a5', marginBottom: 4, lineHeight: 1.45 }}>💊 Rx = рецептурный; дозы/схемы — справочные ориентиры, не назначение</div>
    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>📋 {PROTOCOL_DISCLAIMER_TEXT}</div>
    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', lineHeight: 1.5, marginTop: 4 }}>{MEDICAL_DISCLAIMER_RU}</div>
  </div>
);

/** Гейт «Фазы 3–4 — только врач»: ставится перед фазовыми блоками с рецептурными позициями. */
export const Phase34RxGate: React.FC = () => (
  <div style={{ borderRadius: 14, padding: '12px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)' }}>
    <div style={{ fontSize: 11, fontWeight: 800, color: '#fca5a5', lineHeight: 1.5 }}>🛑 Фазы 3–4 — только врач: рецептурные позиции (💊) ниже не являются самоназначением. Дозы — ориентиры для обсуждения с врачом после анализов, а не схема приёма.</div>
  </div>
);

/** Гейт «В/в — только стационар»: ставится в протоколы с внутривенными формами. */
export const IvStationaryGate: React.FC = () => (
  <div style={{ borderRadius: 14, padding: '12px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)' }}>
    <div style={{ fontSize: 11, fontWeight: 800, color: '#fca5a5', lineHeight: 1.5 }}>🏥 Внутривенные формы — только стационар: дома не вводить. Ниже — справочные названия, а не домашняя схема.</div>
  </div>
);

// ── P4-аудит 2026-09: живой сумматор кросс-модульных капов ──
// Проход 25 (2026-11): капы питательных веществ берутся из ЕДИНОГО реестра
// пределов (`NUTRIENT_LIMITS_V2`), а не держатся своей копией. Было: магний 800
// при UL 350, цинк 50 при UL 40, NAC 4000 при клиническом капе движка 2400 —
// калькулятор писал «норма» на суммах, которые план/UL-контур считают перебором.
// B6 — исключение: 100 мг это ПОТОЛОК ПРОТОКОЛА (пролактин), EFSA UL 12 мг
// подписан в label; решение продукта — предупреждать, а не молча капать.
export const CROSS_CAPS: Array<{ key: string; label: string; cap: number; unit: string; step: number }> = [
  { key: 'nac', label: 'NAC (потолок протокола; движок капит 2400)', cap: 4000, unit: 'мг/сут', step: 100 },
  { key: 'mg', label: 'Магний (сумма всех модулей; UL добавок)', cap: NUTRIENT_LIMITS_V2.magnesium.value, unit: 'мг/сут', step: 50 },
  { key: 'telmi', label: 'Телмисартан (все модули)', cap: 80, unit: 'мг/сут', step: 10 },
  { key: 'zn', label: 'Цинк (сумма всех модулей; UL)', cap: NUTRIENT_LIMITS_V2.zinc.value, unit: 'мг/сут', step: 5 },
  { key: 'cu', label: 'Медь (обязательна при Zn ≥25 мг)', cap: 2, unit: 'мг/сут', step: 0.5 },
  { key: 'b6', label: 'Витамин B6 (потолок протокола; EFSA UL 12 мг)', cap: 100, unit: 'мг/сут', step: 10 },
  { key: 'd3', label: 'Витамин D3 (хронически; UL)', cap: NUTRIENT_LIMITS_V2.vitamin_d.value, unit: 'МЕ/сут', step: 500 },
  { key: 'se', label: 'Селен (сумма всех модулей; UL)', cap: NUTRIENT_LIMITS_V2.selenium.value, unit: 'мкг/сут', step: 25 },
  { key: 'omega', label: 'Омега-3 (EPA+DHA, сумма; >4 г — осознанно)', cap: 6, unit: 'г/сут', step: 0.5 },
  { key: 'ashwa', label: 'Ашваганда (сумма всех модулей)', cap: 600, unit: 'мг/сут', step: 100 },
];

/** Живой калькулятор кросс-капов: впишите СУММАРНЫЕ сутки из всех протоколов — покажет превышения. */
export const CrossCapCalculator: React.FC = () => {
  const [vals, setVals] = React.useState<Record<string, number>>({ nac: 0, mg: 0, telmi: 0, zn: 0, cu: 0, b6: 0, d3: 0, se: 0, omega: 0, ashwa: 0 });
  const over = CROSS_CAPS.filter((c) => (vals[c.key] || 0) > c.cap);
  const znVals = vals.zn || 0;
  return (
    <div data-capcalc="root" style={{ borderRadius: 14, padding: '12px 14px', background: 'rgba(59,130,246,0.06)', border: '1px solid rgba(59,130,246,0.18)' }}>
      <div style={{ fontSize: 12, fontWeight: 850, color: '#60a5fa', marginBottom: 4 }}>🧮 Кросс-капы: просуммируйте дозы из ВСЕХ протоколов</div>
      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginBottom: 8, lineHeight: 1.4 }}>Баннеры лимитов в протоколах — статичны. Впишите сюда свои суммарные сутки: калькулятор подсветит превышение.</div>
      {CROSS_CAPS.map((c) => {
        const v = vals[c.key] || 0;
        const isOver = v > c.cap;
        return (
          <div key={c.key} data-capcalc={c.key} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', flex: '1 1 160px' }}>{c.label} (кап {c.cap} {c.unit})</span>
            <input
              type="number" min={0} step={c.step} value={v}
              aria-label={c.label}
              onChange={(e) => setVals((p) => ({ ...p, [c.key]: Math.max(0, Number(e.target.value) || 0) }))}
              style={{ width: 90, padding: '8px 10px', borderRadius: 8, fontSize: 14, background: 'rgba(255,255,255,0.06)', color: '#fff', border: `1px solid ${isOver ? '#ef4444' : 'rgba(255,255,255,0.12)'}` }}
            />
            <span style={{ fontSize: 11, fontWeight: 800, color: isOver ? '#ef4444' : '#22c55e' }}>
              {isOver ? `ПРЕВЫШЕНИЕ: ${v} / ${c.cap}` : `${v} / ${c.cap} — норма`}
            </span>
          </div>
        );
      })}
      {over.length > 0 && (
        <div style={{ fontSize: 11, fontWeight: 800, color: '#fca5a5', marginTop: 6 }}>
          🛑 Превышено позиций: {over.length} — снизьте суммарную дозу до капа, иначе риск из баннеров протоколов ({over.map((c) => c.label).join('; ')})
        </div>
      )}
      {znVals >= 25 && (vals.cu || 0) === 0 && (
        <div data-capcalc="cu-missing" style={{ fontSize: 11, fontWeight: 800, color: '#fcd34d', marginTop: 6 }}>
          ⚠ Zn {znVals} мг/сут без меди: при цинке ≥25 мг/сут медь 1-2 мг/сут ОБЯЗАТЕЛЬНА (цинк ↑ металлотионеин → блок всасывания Cu). Без меди 2-3 мес — дефицит Cu: анемия, нейропатия, ↓ ЛПВП. Дозы выше UL 40 мг — только курсом 8-12 нед под контролем Cu/церулоплазмина, не годами
        </div>
      )}
    </div>
  );
};

export const StopBanner: React.FC<{ title: string; thresholds: string[] }> = ({ title, thresholds }) => (
  <div style={{ borderRadius: 'var(--ath-radius, 14px)', padding: '14px', background: 'var(--danger-soft, rgba(255,71,87,0.14))', border: '1px solid rgba(239,68,68,0.22)' }}>
    <div style={{ fontSize: 12, fontWeight: 850, color: '#ef4444', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 24, height: 24, borderRadius: 8, background: 'rgba(239,68,68,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>🛑</span> {title}</div>
    {thresholds.map((t: string, i: number) => (
      <div key={i} style={{ fontSize: 11, color: '#fca5a5', lineHeight: 1.5, marginBottom: 3, paddingLeft: 8, borderLeft: '2px solid rgba(239,68,68,0.25)' }}>• {t}</div>
    ))}
  </div>
);

export const ContraBanner: React.FC<{ items: string[] }> = ({ items }) => (
  <div style={{ borderRadius: 'var(--ath-radius, 14px)', padding: '14px', background: 'var(--warn-soft, rgba(255,165,2,0.14))', border: '1px solid rgba(245,158,11,0.22)' }}>
    <div style={{ fontSize: 12, fontWeight: 850, color: '#f59e0b', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 24, height: 24, borderRadius: 8, background: 'rgba(245,158,11,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>⚠️</span> Что НЕ назначать / противопоказания</div>
    {items.map((t: string, i: number) => (
      <div key={i} style={{ fontSize: 11, color: '#fcd34d', lineHeight: 1.5, marginBottom: 3, paddingLeft: 8, borderLeft: '2px solid rgba(245,158,11,0.25)' }}>• {t}</div>
    ))}
  </div>
);

export const CrossModuleLimitBanner: React.FC<{ substance: string; limit: string; current: string; warning: string }> = ({ substance, limit, current, warning }) => (
  <div style={{ borderRadius: 'var(--ath-radius, 14px)', padding: '14px', background: 'var(--danger-soft, rgba(255,71,87,0.14))', border: '1px solid rgba(239,68,68,0.28)' }}>
    <div style={{ fontSize: 12, fontWeight: 850, color: '#ef4444', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 24, height: 24, borderRadius: 8, background: 'rgba(239,68,68,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 }}>🚫</span> Кросс-модульный лимит: {substance}</div>
    <div style={{ fontSize: 11, color: '#fca5a5', lineHeight: 1.5, marginBottom: 2 }}>• Текущая сумма из нескольких протоколов: <b>{current}</b></div>
    <div style={{ fontSize: 11, color: '#fca5a5', lineHeight: 1.5, marginBottom: 2 }}>• Максимум по всем модулям: <b>{limit}</b></div>
    <div style={{ fontSize: 11, color: '#fca5a5', lineHeight: 1.5 }}>• {warning}</div>
  </div>
);

export const PROTOCOL_CARDS = [
  { id:'symptoms', icon:'🩺', label:'Симптомы', desc:'Поиск и коррекция симптомов: база решений, дневник, приверженность', color:'#ef4444', system:'Общее', tags:['Симптомы','Решения','Дневник','Лабы'], kind:'reference' },
  { id:'emergency', icon:'🚑', label:'Экстренные состояния', desc:'Когда ехать в больницу: боль в груди, одышка, ТГВ, инсульт, ЖКТ-кровотечение, анафилаксия', color:'#ef4444', system:'Общее', tags:['Скорая','Инфаркт','ТЭЛА','Инсульт'], kind:'reference' },
  { id:'interactions', icon:'💬', label:'Взаимодействия', desc:'Единая матрица лекарственных взаимодействий: критические, высокие, средние пары', color:'#ef4444', system:'Общее', tags:['Статины','НПВС','GLP-1','Каберголин'], kind:'reference' },
  { id:'women', icon:'♀️', label:'Женщины и ААС', desc:'Вирилизация и Virilization Score, дозы ААС/пептидов/SARMs, примерные протоколы поддержки, женские лабы, таймлайн, либидо, контрацепция', color:'#f472b6', system:'Репродуктивная', tags:['Вирилизация','Дозы','Поддержка','Лабы','Либидо','Контрацепция'], kind:'reference' },
  { id:'cost', icon:'💰', label:'Оптимизация стоимости', desc:'Тир-подход: core/advanced/optional. На чём нельзя экономить, что можно отложить', color:'#22c55e', system:'Общее', tags:['Бюджет','Core','Advanced','Optional'], kind:'reference' },
  { id:'neuro', icon:'🧠', label:'Нейропротекция', desc:'Нейротоксичность ААС: механизмы, калькулятор риска, протокол', color:'#06b6d4', system:'ЦНС', tags:['Нейротоксичность','BDNF','ГАМК','Глутамат'] },
  { id:'cardio', icon:'❤️', label:'Кардио', desc:'СС-защита: АД, липиды, фиброз, аритмии на ААС', color:'#ef4444', system:'ССС', tags:['АД','Липиды','Аритмия','Фиброз'] },
  { id:'hepatic', icon:'🫁', label:'Печень', desc:'Гепатопротекция: 17α-алкилированные, ферменты, стеатоз', color:'#84cc16', system:'Печень', tags:['АЛТ/АСТ','Холестаз','Стеатоз'] },
  { id:'renal', icon:'💧', label:'Почки', desc:'Нефропротекция: RAAS, протеинурия, СКФ, электролиты', color:'#3b82f6', system:'Почки', tags:['СКФ','Протеинурия','RAAS'] },
  { id:'joints', icon:'🦴', label:'Суставы', desc:'Здоровье суставов: коллаген, гиалуронан, сухожилия', color:'#22c55e', system:'ОДА', tags:['Коллаген','Сухожилия','Воспаление'] },
  { id:'acne', icon:'🔴', label:'Акне', desc:'Андроген-индуцированное акне: топика, системная, рубцы', color:'#f97316', system:'Кожа', tags:['Андрогены','Себум','Рубцы'] },
  { id:'injections', icon:'💉', label:'Инъекции', desc:'Техника, осложнения, постинъекционные абсцессы', color:'#14b8a6', system:'Общее', tags:['Техника','Абсцесс','Стерильность'], kind:'reference' },
  { id:'thyroid', icon:'🦋', label:'Тиреоидный', desc:'Щитовидная железа: T3/T4/ТТГ на ААС, GH, диете', color:'#ec4899', system:'Эндокринная', tags:['ТТГ','T3/T4','GH','Гипотиреоз'] },
  { id:'immune', icon:'🛡️', label:'Иммунитет', desc:'Иммунная модуляция: SHBG, микроорганизмы, вакцинация', color:'#6366f1', system:'Иммунная', tags:['Инфекции','Вакцинация','SHBG'] },
  { id:'e2', icon:'🔬', label:'Эстрадиол', desc:'Контроль E2: AI, SERM, гинекомастия, стероидный баланс', color:'#f472b6', system:'Гормоны', tags:['Ароматаза','AI','SERM','Гинекомастия'] },
  { id:'sleep', icon:'💤', label:'Сон', desc:'Качество сна: мелатонин, GABA, кортизол, HPA-ось', color:'#8b5cf6', system:'Нервная', tags:['Мелатонин','ГАМК','Кортизол'] },
  { id:'detox', icon:'🧬', label:'Детокс', desc:'Фаза II детокса: метилирование, глутатион, Nrf2', color:'#22d3ee', system:'Печень', tags:['Глутатион','Метилирование','Nrf2'] },
  { id:'gh', icon:'🫀', label:'GH/IGF-1', desc:'Гормон роста: соматопауза, IGF-1, метаболические эффекты', color:'#2dd4bf', system:'Эндокринная', tags:['GH','IGF-1','Соматопауза'] },
  { id:'glp1', icon:'🍪', label:'GLP-1', desc:'Инкретины: GLP-1, вес, глюкоза, липиды, вискеральный жир', color:'#f59e0b', system:'Метаболизм', tags:['GLP-1','Вес','Глюкоза','Липиды'] },
  { id:'hemato', icon:'🩸', label:'Гематология', desc:'Гематокрит, вязкость крови, тромбоциты, эритроцитоз', color:'#ef4444', system:'Кровь', tags:['HCT','Тромбоциты','Вязкость'] },
  { id:'metabolic', icon:'⚖️', label:'Метаболизм', desc:'Инсулин, липиды, глюкоза, мочевая кислота, гомоцистеин', color:'#f59e0b', system:'Метаболизм', tags:['ИР','Липиды','Глюкоза','Гомоцистеин'] },
  { id:'gi', icon:'🫀', label:'ЖКТ', desc:'Желудочно-кишечный тракт: кишечник, всасывание, микробиом', color:'#84cc16', system:'ЖКТ', tags:['Микробиом','Всасывание','Проницаемость'] },
  { id:'hair', icon:'💇', label:'Кожа/Волосы', desc:'Андрогенетическая алопеция, кожа, себум, акне', color:'#f97316', system:'Кожа', tags:['Алопеция','DHT','Андрогены'] },
  { id:'electrolytes', icon:'⚡', label:'Электролиты', desc:'K⁺/Na⁺/Mg²⁺/Ca²⁺: коррекция, экстренная помощь', color:'#ef4444', system:'Общее', tags:['K⁺','Mg²⁺','Экстренная'] },
  { id:'prolactin', icon:'🤱', label:'Пролактин', desc:'Гиперпролактинемия: каберголин, B6, фазы по PRL', color:'#ec4899', system:'Гормоны', tags:['PRL','Каберголин','D2-агонист'] },
  { id:'adaptogen', icon:'🌿', label:'Адаптогены/HPA', desc:'Кортизол: фазы, HPA-ось, аддисонический криз', color:'#22c55e', system:'Нервная', tags:['Кортизол','HPA','Адаптогены'] },
  { id:'mito', icon:'⚡', label:'Митохондрии', desc:'NAD⁺/CoQ10/PQQ: митохондриальный биогенез, энергия', color:'#06b6d4', system:'Метаболизм', tags:['NAD⁺','CoQ10','Митохондрии'] },
  { id:'steatosis', icon:'🫁', label:'Стеатоз', desc:'НАЖБП/ХБП: берберин, TUDCA, омега-3 EPA', color:'#84cc16', system:'Печень', tags:['НАЖБП','Стеатоз','Фиброз'] },
  { id:'raas', icon:'🫀', label:'RAAS (АД/Почки)', desc:'Ренин-ангиотензин: АД, протеинурия, ХБП, фиброз', color:'#3b82f6', system:'ССС', tags:['АД','RAAS','Протеинурия'] },
  { id:'peptide', icon:'🧬', label:'Пептиды', desc:'GHRP, BPC-157, ноотропы, иммунные — справочник', color:'#2dd4bf', system:'Общее', tags:['GHRP','BPC-157','Ноотропы'], kind:'reference' },
  { id:'postcycle', icon:'🔄', label:'Постцикл', desc:'Реабилитация после курса: липиды, HCT, HPTA, нейро', color:'#8b5cf6', system:'Общее', tags:['HPTA','ПКТ','Липиды','Гематокрит'] },
  { id:'pct', icon:'💊', label:'ПКТ', desc:'Послекурсовая терапия: SERM, hCG, HPTA-восстановление', color:'#22c55e', system:'Гормоны', tags:['ПКТ','SERM','hCG','HPTA'] },
  { id:'fertility', icon:'👶', label:'Фертильность', desc:'Репродуктивное здоровье: спермограмма, гормоны, DFI', color:'#ec4899', system:'Репродуктивная', tags:['Сперма','Гормоны','DFI','ЭКО'] },
  { id:'hrt', icon:'🔄', label:'ГЗТ (HRT)', desc:'Заместительная гормональная терапия: протоколы, мониторинг', color:'#f59e0b', system:'Гормоны', tags:['ГЗТ','TRT','Замещение'] },
];

// ── PRE-CYCLE CHECKLIST + STOP-TABLE (аудит 2026-09: единая точка входа перед курсом) ──
export const PRE_CYCLE_LABS: Array<{ marker: string; target: string }> = [
  { marker:'АД (среднее 7 дней, утро+вечер)', target:'<130/85' },
  { marker:'Липиды: ЛПВП / ЛПНП / ТГ', target:'ЛПВП >40 · ЛПНП <130 · ТГ <150 мг/дл' },
  { marker:'Печень: АЛТ / АСТ / ГГТ / ЩФ / билирубин', target:'АЛТ/АСТ <40 (♀ <31) · ГГТ <55 (♀ <31) · ЩФ <130 · бил <17.1 мкмоль/л' },
  { marker:'Кровь: Hct / Hb / PLT / фибриноген', target:'Hct 42-50% (♀ 36-48) · Hb 13.5-17.5 (♀ 12-15) · PLT 150-350' },
  { marker:'Гормоны: T общ / E2 / PRL / ЛГ / ФСГ (канон: пг/мл для E2/T, мМЕ/л для PRL, нмоль/л для T)', target:'E2 20-60 пг/мл (73-220 пмоль/л) · PRL <320 мМЕ/л (<15 нг/мл) · T 12-30 нмоль/л' },
  { marker:'E2 и общий T — метод (иммуноанализ лжёт)', target:'Предпочтительно LC-MS/MS; на ЕCLIA Е2 <40 пг/мл и T на нандролоне — ненадёжны' },
  { marker:'Креатин моногидрат 3-5 г/сут — базис (уровень C)', target:'Сила/объём, нейтрален к СС-риску. ⚠ Поднимает креатинин на 5-15% — отметить приём/дозу/дату отмены, иначе ложная «ХБП». С цистатином C всегда' },
  { marker:'Почки: креатинин / СКФ + цистатин C (масса >100 кг или приём креатина)', target:'СКФ >90 · UACR <30' },
  { marker:'Глюкоза натощак / HbA1c', target:'<5.6 ммоль/л · <6.0%' },
  { marker:'K⁺ / Na⁺ / Mg²⁺', target:'K 3.5-5.0 · Na 135-145 · Mg >0.75' },
  { marker:'ЭКГ (+ ЭХО при стаже ААС / GH / дозах >1 г/нед)', target:'QTc <450м/<460ж · ФВ >55%' },
  { marker:'ПСА (мужчины >40)', target:'<2.5 нг/мл' },
  { marker:'Биотин в приёме — отменить перед забором', target:'Пауза ≥72 ч (5 мг) / ≥3-4 сут (10 мг+): ломает ТТГ/тропонин/ферритин/ПСА/ПРЛ' },
  { marker:'Забор крови: условия', target:'Утро 7-9 ч, натощак, после обычной воды, без тренировки/сауны/алкоголя накануне ≥24 ч' },
  { marker:'Спермограмма (при планах фертильности)', target:'До курса (база для ПКТ)' },
  { marker:'УЗИ ЖКБ (перед берберином/УДХК/TUDCA)', target:'Нет камней/сладжа (иначе — колика)' },
];

export const STOP_COURSE_TABLE: Array<{ cond: string; action: string }> = [
  { cond:'АД >160/100', action:'Стоп курса' },
  { cond:'ЛПВП <20 мг/дл', action:'Немедленный стоп' },
  { cond:'Hct >54% (♀ >52%; симптомы гипервязкости — раньше)', action:'Дозу ААС ↓/стоп; флеботомия — с врачом по ситуации' },
  { cond:'АЛТ/АСТ >5×ВГН или билирубин >34 мкмоль/л', action:'Стоп оральных + гепатолог' },
  { cond:'E2: ♂ >120 + симптомы / <20 (перелечили); ♀ >800 / <30 (на ИА <20)', action:'AI-титрация / отмена AI (у женщин не обнулять)' },
  { cond:'PRL >2000 + головные боли/поля зрения (♀ >1500)', action:'МРТ + эндокринолог' },
  { cond:'K⁺ >5.5 / <3.0 · Na⁺ <125', action:'Экстренная коррекция (см. Электролиты Ф4)' },
  { cond:'Глюкоза >11.1 / HbA1c >6.5%', action:'Эндокринолог (СД)' },
  { cond:'Боль в груди / одышка / ТГВ-признаки / мелена / анафилаксия', action:'103/112 немедленно (см. Экстренные)' },
];

export const PreCycleChecklist: React.FC = () => (
  <div style={{ borderRadius:14, padding:'12px 14px', background:'rgba(34,197,94,0.07)', border:'1px solid rgba(34,197,94,0.22)' }}>
    <div style={{ fontSize:12, fontWeight:850, color:'#22c55e', marginBottom:8 }}>✅ Pre-cycle чеклист — сдать ДО курса (иначе фазы не от чего титровать)</div>
    {PRE_CYCLE_LABS.map((x, i) => (
      <div key={i} style={{ fontSize:11, color:'rgba(255,255,255,0.75)', lineHeight:1.5, paddingLeft:8, borderLeft:'2px solid rgba(34,197,94,0.25)', marginBottom:3 }}>
        • {x.marker} — <b style={{color:'#22c55e'}}>{x.target}</b>
      </div>
    ))}
    <div style={{ fontSize:12, fontWeight:850, color:'#ef4444', margin:'10px 0 8px' }}>🛑 Стоп-таблица — отмена курса + врач</div>
    {STOP_COURSE_TABLE.map((x, i) => (
      <div key={i} style={{ fontSize:11, color:'#fca5a5', lineHeight:1.5, paddingLeft:8, borderLeft:'2px solid rgba(239,68,68,0.25)', marginBottom:3 }}>
        • {x.cond} — <b>{x.action}</b>
      </div>
    ))}
  </div>
);

export const EVIDENCE_LEGEND = 'Уровни доказательности в протоколах: A — РКИ/гайды/лейблы (телмисартан, УДХК 13-15 мг/кг, эзетимиб, каберголин, вирилизация по лейблам ААС); B — когорты/мета-анализы и суррогатные исходы (силимарин, берберин-глюкоза, омега-3 — только ↓ТГ, MACE не снижает по STRENGTH); C — механизм/консенсус без РКИ у мужчин на ААС (DIM, кальций-D-глюкарат, NMN/NR, PQQ, D-рибоза, ГАМК, красный рис — нет CV-пользы, ниацин по исходам — не замена препаратам). Теги [A]/[B]/[C] в карточках — уровень именно этого утверждения.';
