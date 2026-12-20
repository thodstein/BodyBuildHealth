/**
 * TravelWeekCard.tsx — командировочная адаптация недели в ручном ББ/hybrid-редакторе.
 *
 * Сворачиваемая секция (по умолчанию свёрнута, кнопка-заголовок 44px, aria-expanded).
 * Выбор недели, профиля инвентаря (loadGymProfiles) и отдельных единиц инвентаря;
 * превью `collectTravelPlan`; применение `adaptUserWeeksForTravel` через `onChange`.
 * Повтор с тем же инвентарём — no-op (replaced 0, «уже совместима»), без вызова onChange.
 * Нативный <select>/checkbox не используется (APK-safe чипы с aria-pressed).
 */
import React, { useMemo, useState } from 'react';
import type { UserWeek } from '../../../engines/user-program/user-program.types';
import type { GymProfile } from '../../../engines/bb/bb-gym-profiles.engine';
import { loadGymProfiles } from '../../../engines/bb/bb-gym-profiles.engine';
import {
  adaptUserWeeksForTravel,
  collectTravelPlan,
} from '../../../engines/manual-constructor/manual-bb-travel.engine';
import { localIsoDate } from '../../../core/local-date';
import { loadTrainingProfile } from './training-profile';
import { ACCENT, ACCENT_LINE, ACCENT_SOFT, BTN, CARD, DIM } from './training-ui';

type Tone = 'ok' | 'info' | 'warning' | 'error';

const STATUS_STYLE: Record<Tone, React.CSSProperties> = {
  ok: { color: '#4ade80', background: 'rgba(0,230,138,0.08)', border: '1px solid rgba(0,230,138,0.25)' },
  info: { color: '#93c5fd', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.28)' },
  warning: { color: '#fbbf24', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)' },
  error: { color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' },
};

const EQUIPMENT_CHIPS: Array<{ id: string; label: string }> = [
  { id: 'barbell', label: 'Штанга' },
  { id: 'dumbbell', label: 'Гантели' },
  { id: 'cable', label: 'Блок / кабель' },
  { id: 'machine', label: 'Тренажёр' },
  { id: 'kettlebell', label: 'Гиря' },
  { id: 'bodyweight', label: 'Свой вес' },
  { id: 'bands', label: 'Резинки' },
];
const EQUIP_ORDER = EQUIPMENT_CHIPS.map((e) => e.id);

function canonicalEquipment(list: string[]): string[] {
  const src = Array.isArray(list) ? list.map((x) => String(x || '').trim()).filter(Boolean) : [];
  const normalized = src.map((id) => (id === 'band' ? 'bands' : id));
  const out: string[] = [];
  for (const id of EQUIP_ORDER) if (normalized.includes(id)) out.push(id);
  for (const id of normalized) if (!out.includes(id)) out.push(id);
  return out;
}

function sameEquipment(a: string[], b: string[]): boolean {
  return JSON.stringify(canonicalEquipment(a)) === JSON.stringify(canonicalEquipment(b));
}

function chipStyle(active: boolean): React.CSSProperties {
  return {
    minHeight: 44,
    padding: '8px 12px',
    borderRadius: 10,
    border: active ? `1px solid ${ACCENT_LINE}` : '1px solid var(--border, rgba(255,255,255,0.1))',
    background: active ? ACCENT_SOFT : 'var(--surface-subtle, rgba(255,255,255,0.04))',
    color: active ? ACCENT : 'var(--text, #fff)',
    fontSize: 11,
    fontWeight: active ? 800 : 600,
    cursor: 'pointer',
    fontFamily: 'inherit',
    boxSizing: 'border-box',
    maxWidth: '100%',
    overflowWrap: 'anywhere',
    textAlign: 'center',
  };
}

function buildTravelOpts(level: string) {
  try {
    const prof = loadTrainingProfile();
    return {
      level: level || prof.level || 'intermediate',
      excludedExercises: prof.excludedExercises || [],
      mobilityRestrictions: prof.mobilityRestrictions || [],
      injuries: prof.injuries || [],
      avoidAxialLoad: !!prof.avoidAxialLoad,
      weekStartIso: localIsoDate(),
    };
  } catch {
    return { level: level || 'intermediate', weekStartIso: localIsoDate() };
  }
}

export interface TravelWeekCardProps {
  weeks: UserWeek[];
  onChange: (weeks: UserWeek[]) => void;
  showToast?: (msg: string) => void;
  level: string;
}

export const TravelWeekCard: React.FC<TravelWeekCardProps> = ({ weeks, onChange, showToast, level }) => {
  const [open, setOpen] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [status, setStatus] = useState<{ tone: Tone; text: string } | null>(null);

  const safeWeeks = Array.isArray(weeks) ? weeks : [];
  const activeWeek =
    selectedWeek != null && safeWeeks.some((w) => w.week === selectedWeek) ? selectedWeek : (safeWeeks[0]?.week ?? 1);
  const profiles = useMemo<GymProfile[]>(() => {
    try {
      return loadGymProfiles();
    } catch {
      return [];
    }
  }, []);

  const preview = useMemo(() => {
    if (equipment.length === 0 || safeWeeks.length === 0) return null;
    try {
      return collectTravelPlan(safeWeeks, equipment, { ...buildTravelOpts(level), week: activeWeek });
    } catch {
      return null;
    }
  }, [safeWeeks, equipment, activeWeek, level]);

  const canAdapt = equipment.length > 0 && safeWeeks.some((w) => w.week === activeWeek);

  const applyProfile = (p: GymProfile) => {
    setEquipment(canonicalEquipment(Array.isArray(p.equipment) ? p.equipment : []));
    setStatus(null);
  };

  const toggleEquipment = (id: string) => {
    setEquipment((prev) => {
      const base = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      return canonicalEquipment(base);
    });
    setStatus(null);
  };

  const handleAdapt = () => {
    if (!canAdapt) return;
    try {
      const res = adaptUserWeeksForTravel(safeWeeks, activeWeek, equipment, buildTravelOpts(level));
      if (res.replaced > 0) {
        onChange(res.weeks);
        setStatus({ tone: 'ok', text: res.rationale });
        showToast?.(res.rationale);
      } else {
        setStatus({ tone: 'info', text: res.rationale });
      }
    } catch {
      setStatus({ tone: 'error', text: '⚠ Не удалось адаптировать неделю под инвентарь.' });
    }
  };

  return (
    <section
      data-manual-bb-travel=""
      aria-label="Командировка — адаптация недели под инвентарь"
      style={{
        ...CARD,
        padding: 10,
        borderLeft: `3px solid ${ACCENT}`,
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      <button
        type="button"
        data-manual-bb-travel-toggle=""
        aria-expanded={open}
        aria-label="Командировка — адаптация недели под инвентарь"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '100%',
          minHeight: 44,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          padding: '8px 4px',
          background: 'none',
          border: 'none',
          color: 'var(--text, #fff)',
          cursor: 'pointer',
          fontFamily: 'inherit',
          textAlign: 'left',
          boxSizing: 'border-box',
        }}
      >
        <span aria-hidden style={{ fontSize: 16 }}>
          ✈️
        </span>
        <span style={{ fontSize: 12, fontWeight: 800, color: ACCENT, minWidth: 0, overflowWrap: 'anywhere' }}>
          Командировка / инвентарь недели
        </span>
        <span aria-hidden style={{ marginLeft: 'auto', fontSize: 11, color: DIM }}>
          {open ? '▾' : '▸'}
        </span>
      </button>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, paddingTop: 4 }}>
          <div style={{ fontSize: 10.5, color: DIM, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
            Замена несовместимых упражнений недели на доступные из каталога по той же мышце (уровень, травмы и
            ограничения профиля учитываются). Вес не-bw упражнений ×0.7 (мин 2 кг); bodyweight → 0 кг, разминка
            очищается. Повтор с тем же инвентарём безопасен.
          </div>

          <div style={{ fontSize: 10, fontWeight: 700, color: DIM }}>Неделя</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
            {safeWeeks.length === 0 ? (
              <span style={{ fontSize: 11, color: DIM }}>Нет недель</span>
            ) : (
              safeWeeks.map((w) => {
                const active = w.week === activeWeek;
                return (
                  <button
                    key={w.week}
                    type="button"
                    data-manual-bb-travel-week={String(w.week)}
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedWeek(w.week);
                      setStatus(null);
                    }}
                    style={chipStyle(active)}
                  >
                    Неделя {w.week}
                  </button>
                );
              })
            )}
          </div>

          <div style={{ fontSize: 10, fontWeight: 700, color: DIM }}>Профиль инвентаря</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
            {profiles.map((p) => {
              const active = sameEquipment(equipment, p.equipment || []);
              return (
                <button
                  key={p.id}
                  type="button"
                  data-manual-bb-travel-profile={p.id}
                  aria-pressed={active}
                  onClick={() => applyProfile(p)}
                  style={chipStyle(active)}
                >
                  {p.icon ? `${p.icon} ` : ''}
                  {p.name}
                </button>
              );
            })}
          </div>

          <div style={{ fontSize: 10, fontWeight: 700, color: DIM }}>Инвентарь</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
            {EQUIPMENT_CHIPS.map((e) => {
              const active = equipment.includes(e.id);
              return (
                <button
                  key={e.id}
                  type="button"
                  data-manual-bb-travel-equip={e.id}
                  aria-pressed={active}
                  onClick={() => toggleEquipment(e.id)}
                  style={chipStyle(active)}
                >
                  {e.label}
                </button>
              );
            })}
          </div>

          {equipment.length === 0 ? (
            <div
              data-manual-bb-travel-preview="0"
              style={{ fontSize: 11, color: DIM, lineHeight: 1.45, overflowWrap: 'anywhere' }}
            >
              Выберите профиль или инвентарь — покажем, какие упражнения недели {activeWeek} будут заменены.
            </div>
          ) : preview ? (
            <div
              data-manual-bb-travel-preview={String(preview.count)}
              style={{
                fontSize: 11,
                color: preview.count > 0 ? ACCENT : DIM,
                lineHeight: 1.45,
                overflowWrap: 'anywhere',
              }}
            >
              {preview.count > 0
                ? `Будет заменено упражнений: ${preview.count} (неделя ${activeWeek})${
                    preview.unmatched > 0 ? ` · без замены: ${preview.unmatched}` : ''
                  }.`
                : preview.unmatched > 0
                  ? `Несовместимых упражнений: ${preview.unmatched}, подходящих замен не найдено (неделя ${activeWeek}).`
                  : `Упражнения недели ${activeWeek} уже совместимы с выбранным инвентарём.`}
            </div>
          ) : null}

          <button
            type="button"
            data-manual-bb-travel-adapt=""
            aria-label={`Адаптировать неделю ${activeWeek} под выбранный инвентарь`}
            disabled={!canAdapt}
            onClick={handleAdapt}
            style={{
              ...BTN,
              minHeight: 44,
              padding: '10px 12px',
              fontSize: 12,
              borderRadius: 10,
              width: '100%',
              boxSizing: 'border-box',
              ...(!canAdapt ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
            }}
          >
            ✈️ Адаптировать неделю {activeWeek}
          </button>

          {status && (
            <div
              role={status.tone === 'ok' || status.tone === 'info' ? 'status' : 'alert'}
              data-manual-bb-travel-status={status.tone}
              style={{
                ...STATUS_STYLE[status.tone],
                fontSize: 10,
                lineHeight: 1.45,
                borderRadius: 8,
                padding: '6px 8px',
                overflowWrap: 'anywhere',
              }}
            >
              {status.text}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default TravelWeekCard;
