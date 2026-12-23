/** VolumeHub.tsx — ЕДИНЫЙ хаб объёма без дублей (полированный, как Интеллект).
 *  Объединяет VolumeOptimizerTab (MEV/MAV/MRV), TonnageCalcTab (тоннаж/КПШ/УОИ) и PlateCalcTab (блины).
 *  Единый персистентный VolumeInput (localStorage), живые KPI на карточках, 44px тачи.
 */
import React, { useMemo, useState, useEffect } from 'react';
import { VolumeOptimizerTab, DEFAULT_VOLUME_ROWS, type VolumeDivision } from './VolumeOptimizerTab';
import { TonnageCalcTab } from './TonnageCalcTab';
import { PlateCalcTab } from './PlateCalcTab';
import { getExerciseById } from '../../../core/exercise-catalog';
import type { ProExerciseRow } from '../../../engines/volume-optimizer-pro.engine';
import { ruCount } from '../../../engines/ru-plural';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';

const ACCENT = '#00e68a';
const ROWS_KEY = 'he_volume_hub_rows_v1';
const RU_ROWS: readonly [string, string, string] = ['строка', 'строки', 'строк'];
const GLASS: React.CSSProperties = {
  background: 'rgba(24,24,27,0.42)',
  border: '1px solid rgba(255,255,255,0.07)',
  backdropFilter: 'blur(12px)',
  transition: 'all 0.18s ease',
};
const CARD: React.CSSProperties = {
  ...GLASS,
  borderRadius: 14,
  padding: 12,
  marginBottom: 10,
  transition: 'all 0.18s ease',
};

type HubMode = 'volume' | 'tonnage' | 'plates';

const MODE_DEFS: Array<{ m: HubMode; label: string; icon: string; desc: string; accent: string; hint: string }> = [
  {
    m: 'volume',
    label: 'Объём',
    icon: '📐',
    accent: '#22c55e',
    desc: 'MEV/MAV/MRV, оптимизация, SFR, прогрессия',
    hint: 'По мышцам · сеты vs MEV/MAV/MRV · частота · SFR',
  },
  {
    m: 'tonnage',
    label: 'Тоннаж',
    icon: '⚖️',
    accent: '#3b82f6',
    desc: 'Тоннаж/КПШ/УОИ, Прилепин + INOL',
    hint: 'вес×репы×сеты · INOL · зоны Прилепина · становая ×0.75',
  },
  {
    m: 'plates',
    label: 'Блины',
    icon: '🥞',
    accent: '#f59e0b',
    desc: 'Грифы 8 типов, блины, %1RM, разминка',
    hint: 'Подбор блинов · 1RM-пресеты · SVG грифа · разминка',
  },
];

function queryHubInit(initialMode?: HubMode, initialWeight?: number): { mode: HubMode; weight?: number } {
  if (typeof window === 'undefined') return { mode: initialMode ?? 'volume', weight: initialWeight };
  try {
    const q = new URLSearchParams(window.location.search);
    const m = q.get('volmode');
    const mode: HubMode = m === 'tonnage' || m === 'plates' || m === 'volume' ? m : (initialMode ?? 'volume');
    const wRaw = q.get('weight');
    const w = wRaw !== null ? Number(wRaw) : initialWeight;
    return { mode, weight: typeof w === 'number' && w > 0 ? w : undefined };
  } catch {
    return { mode: initialMode ?? 'volume', weight: initialWeight };
  }
}

function loadSavedRows(): ProExerciseRow[] {
  try {
    const raw = localStorage.getItem(ROWS_KEY);
    if (!raw) return DEFAULT_VOLUME_ROWS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_VOLUME_ROWS;
  } catch {
    return DEFAULT_VOLUME_ROWS;
  }
}

export const VolumeHub: React.FC<{
  initialMode?: HubMode;
  initialWeight?: number;
  division?: VolumeDivision;
  calVersion?: number;
}> = ({ initialMode, initialWeight, division, calVersion }) => {
  const [queryInit] = useState(() =>
    queryHubInit(initialMode ?? (division === 'pl' ? 'tonnage' : undefined), initialWeight),
  );
  const [mode, setMode] = useState<HubMode>(queryInit.mode);
  const [rowsEdited, setRowsEdited] = useState(false);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  const active = MODE_DEFS.find((d) => d.m === mode)!;

  const [hubRows, setHubRows] = useState<ProExerciseRow[]>(loadSavedRows);
  useEffect(() => {
    try {
      localStorage.setItem(ROWS_KEY, JSON.stringify(hubRows));
      notifyIntelUpdated();
    } catch { /* ignore */ }
  }, [hubRows]);

  const updateRows: React.Dispatch<React.SetStateAction<ProExerciseRow[]>> = (next) => {
    setRowsEdited(true);
    setHubRows(next);
  };

  const totalSets = useMemo(() => hubRows.reduce((s, r) => s + (Number(r.sets) || 0), 0), [hubRows]);
  const totalTonnage = useMemo(
    () => Math.round(hubRows.reduce((s, r) => s + (Number(r.weight) || 0) * (Number(r.reps) || 0) * (Number(r.sets) || 0), 0)),
    [hubRows],
  );
  const topWeight = useMemo(() => hubRows.reduce((m, r) => Math.max(m, r.weight || 0), 0), [hubRows]);
  const plateExercises = useMemo(
    () =>
      hubRows.map((r) => {
        const ex = getExerciseById(r.exerciseId) as { name?: string } | undefined;
        return { id: r.id, label: ex?.name || r.exerciseId, weight: r.weight > 0 ? r.weight : undefined };
      }),
    [hubRows],
  );

  const handlePlateApply = (actualWeight: number, exerciseId?: string) => {
    if (!exerciseId) return;
    updateRows((prev) => prev.map((r) => (r.id === exerciseId ? { ...r, weight: actualWeight } : r)));
  };

  const kpiText = (m: HubMode) =>
    m === 'volume'
      ? `${totalSets} сет. · ${hubRows.length} упр.`
      : m === 'tonnage'
        ? `${totalTonnage.toLocaleString('ru-RU')} кг`
        : topWeight > 0
          ? `пик ${topWeight} кг`
          : '—';

  return (
    <div
      className="train-volumehub"
      style={{ padding: '10px 8px 18px', color: '#fff', maxWidth: 760, margin: '0 auto' }}
    >
      {/* header */}
      <div
        style={{
          ...CARD,
          padding: '14px 14px 12px',
          background: 'linear-gradient(135deg,rgba(34,197,94,0.10),rgba(59,130,246,0.07))',
          border: '1px solid rgba(34,197,94,0.18)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: -18,
            right: -18,
            width: 110,
            height: 110,
            borderRadius: 110,
            background: 'radial-gradient(circle,rgba(34,197,94,0.16),transparent 70%)',
            pointerEvents: 'none',
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'linear-gradient(135deg,#00e68a,#00c853)',
              color: '#000',
              fontWeight: 900,
              fontSize: 16,
            }}
          >
            📐
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#fff', lineHeight: 1 }}>Объём — единый хаб</div>
            <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.3 }}>
              MEV/MAV/MRV + тоннаж/КПШ + блины — один расчёт без дублей
            </div>
          </div>
          <span
            style={{
              fontSize: 10,
              padding: '4px 8px',
              borderRadius: 20,
              background: 'rgba(34,197,94,0.12)',
              border: '1px solid rgba(34,197,94,0.22)',
              color: ACCENT,
              fontWeight: 800,
              whiteSpace: 'nowrap',
            }}
          >
            без дублей
          </span>
        </div>
        <div
          style={{
            fontSize: 10,
            color: '#fff',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 10,
            padding: '8px 10px',
            lineHeight: 1.45,
          }}
        >
          <b style={{ color: '#fff' }}>Как читать:</b> «Объём» — по мышцам (сеты vs MEV/MAV/MRV, частота). «Тоннаж» —
          вес×репы×сеты + INOL + зоны Прилепина. «Блины» — подбор блинов под гриф/вес, 1RM-% пресеты, SVG. Строки
          сохраняются автоматически и общие для всех 3 вкладок. Источники: Israetel MEV/MAV/MRV, Helms 2019,
          Schoenfeld 2017, Prilepin 1974 + Hristov INOL.
        </div>
      </div>

      {/* summary strip — семантические кнопки с живыми KPI */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 6, marginBottom: 10 }}>
        {MODE_DEFS.map((d) => {
          const isActive = mode === d.m;
          return (
            <button
              key={d.m}
              type="button"
              onClick={() => setMode(d.m)}
              aria-pressed={isActive}
              style={{
                ...CARD,
                marginBottom: 0,
                padding: 10,
                textAlign: 'left',
                cursor: 'pointer',
                borderTop: isActive ? `1px solid ${d.accent}55` : '1px solid rgba(255,255,255,0.07)',
                borderRight: isActive ? `1px solid ${d.accent}55` : '1px solid rgba(255,255,255,0.07)',
                borderBottom: isActive ? `1px solid ${d.accent}55` : '1px solid rgba(255,255,255,0.07)',
                borderLeft: `3px solid ${d.accent}`,
                background: isActive ? `${d.accent}12` : 'rgba(24,24,27,0.42)',
                minHeight: 72,
              }}
            >
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: d.accent,
                  letterSpacing: 0.4,
                  textTransform: 'uppercase',
                }}
              >
                {d.icon} {d.label}
              </div>
              <div style={{ fontSize: 12, fontWeight: 900, color: '#fff', lineHeight: 1.2, marginTop: 4 }}>
                {kpiText(d.m)}
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', marginTop: 4, lineHeight: 1.3 }}>{d.desc}</div>
            </button>
          );
        })}
      </div>

      {/* навигация по блокам */}
      <div
        style={{
          position: 'static',
          margin: '-2px -8px 10px',
          padding: '8px',
          background: 'rgba(10,10,12,0.72)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          scrollbarWidth: 'none',
        }}
      >
        {MODE_DEFS.map(({ m, label, icon, desc }) => {
          const isActive = mode === m;
          const accent = MODE_DEFS.find((x) => x.m === m)!.accent;
          return (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              title={desc}
              style={{
                flex: '0 0 auto',
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 20,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 800,
                whiteSpace: 'nowrap',
                border: isActive ? `1px solid ${accent}` : '1px solid rgba(255,255,255,0.08)',
                background: isActive ? `${accent}18` : 'rgba(255,255,255,0.04)',
                color: isActive ? accent : '#fff',
                transition: 'all 0.16s',
              }}
            >
              <span>{icon}</span> {label}
            </button>
          );
        })}
      </div>

      {/* content */}
      <div style={{ ...CARD, padding: 0, overflow: 'hidden', background: 'rgba(24,24,27,0.30)' }}>
        <div
          style={{
            padding: '8px 10px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: `${active.accent}18`,
              border: `1px solid ${active.accent}33`,
              fontSize: 14,
            }}
          >
            {active.icon}
          </span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 900, color: active.accent }}>
              {active.label} · {active.desc}
            </div>
            <div style={{ fontSize: 10, color: '#fff' }}>{active.hint}</div>
          </div>
        </div>
        <div style={{ padding: 10 }}>
          {mode === 'volume' && (
            <VolumeOptimizerTab rows={hubRows} onRowsChange={updateRows} division={division} calVersion={calVersion} />
          )}
          {mode === 'tonnage' && <TonnageCalcTab sharedRows={hubRows} onSharedRowsChange={updateRows} />}
          {mode === 'plates' && (
            <PlateCalcTab
              initialWeight={!rowsEdited && queryInit.weight ? queryInit.weight : topWeight > 0 ? topWeight : undefined}
              exerciseOptions={plateExercises}
              onApply={handlePlateApply}
              applyLabel="✅ Вернуть вес в строки"
            />
          )}
        </div>
      </div>

      {/* конвейер-навигация */}
      <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
        {mode !== 'volume' && (
          <button
            type="button"
            onClick={() => setMode('volume')}
            style={{
              flex: 1,
              padding: 10,
              borderRadius: 10,
              border: '1px solid rgba(34,197,94,0.3)',
              background: 'rgba(34,197,94,0.07)',
              color: '#22c55e',
              fontWeight: 800,
              fontSize: 11,
              cursor: 'pointer',
              minHeight: 44,
            }}
          >
            ← Объём
          </button>
        )}
        {mode !== 'tonnage' && (
          <button
            type="button"
            onClick={() => setMode('tonnage')}
            style={{
              flex: 1,
              padding: 10,
              borderRadius: 10,
              border: '1px solid rgba(59,130,246,0.3)',
              background: 'rgba(59,130,246,0.07)',
              color: '#60a5fa',
              fontWeight: 800,
              fontSize: 11,
              cursor: 'pointer',
              minHeight: 44,
            }}
          >
            {mode === 'volume' ? 'Строки → Тоннаж' : '→ Тоннаж'}
          </button>
        )}
        {mode !== 'plates' && (
          <button
            type="button"
            onClick={() => setMode('plates')}
            style={{
              flex: 1,
              padding: 10,
              borderRadius: 10,
              border: '1px solid rgba(245,158,11,0.3)',
              background: 'rgba(245,158,11,0.07)',
              color: '#f59e0b',
              fontWeight: 800,
              fontSize: 11,
              cursor: 'pointer',
              minHeight: 44,
            }}
          >
            {mode === 'tonnage' ? 'Вес → Блины' : '→ Блины'}
          </button>
        )}
      </div>

      <div style={{ fontSize: 10, color: '#fff', textAlign: 'center', marginTop: 10, lineHeight: 1.45, opacity: 0.9 }}>
        Строки общие: «Объём», «Тоннаж» и «Блины» — три проекции одного VolumeInput ({ruCount(hubRows.length, RU_ROWS)}). Deep-link:
        ?volmode=volume|tonnage|plates&amp;weight=КГ.
      </div>
    </div>
  );
};

export default VolumeHub;
