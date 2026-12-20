/**
 * GymProfileSheet.tsx — профили зала: гриф, блины, шаг гантелей/тренажёров,
 * несколько залов (дом/зал). Профиль питает степперы веса, калькулятор блинов
 * и рекомендации «следующий подход».
 */
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  activeGymProfile,
  deleteGymProfile,
  loadGymProfiles,
  normalizeGymProfile,
  saveGymProfile,
  setActiveGymProfile,
  type GymProfile,
} from '../../../../engines/gym-profile.engine';
import { getProfileUnits, kgToLb, lbToKg, weightUnitLabel, type ProfileUnits } from '../../../../core/profile-units';

export interface GymProfileSheetProps {
  open: boolean;
  onClose: () => void;
  onProfileChanged?: (profile: GymProfile) => void;
}

const DEFAULT_PLATE_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
const EXAMPLE_PLATE_KG = [25, 20, 10, 5, 2.5];

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Оборудование профиля (шаг 0.25 кг, блины 1.25 кг) конвертируем с 2 знаками:
 * однознаковый weightToDisplay превратил бы 1.25 кг → 2.8 lb → 1.3 кг.
 * Канон хранения/движков остаётся в кг; метрика показывает сырые кг.
 */
const equipmentKgText = (kg: number, units: ProfileUnits): string => {
  if (!Number.isFinite(kg)) return String(kg);
  return units === 'imperial' ? String(round2(kgToLb(kg))) : String(kg);
};

const equipmentTextKg = (raw: string, units: ProfileUnits): number | null => {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return units === 'imperial' ? round2(lbToKg(n)) : n;
};

const platesTextFromKg = (platesKg: number[], units: ProfileUnits): string =>
  platesKg.map((kg) => equipmentKgText(kg, units)).join(', ');

const parsePlatesText = (raw: string, units: ProfileUnits): number[] => {
  const nums = raw
    .split(/[;,\s]+/)
    .map((s) => equipmentTextKg(s, units))
    .filter((n): n is number => n !== null && n > 0 && n <= 500);
  return [...new Set(nums)].sort((a, b) => b - a).slice(0, 20);
};

const INPUT: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  minHeight: 44,
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.14)',
  background: 'rgba(255,255,255,0.05)',
  color: '#fff',
  fontSize: 13,
  fontWeight: 600,
};

const LABEL: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 700,
  color: 'rgba(255,255,255,0.72)',
  marginBottom: 5,
};

const BTN: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 14px',
  borderRadius: 12,
  border: 'none',
  background: 'var(--accent, #00e68a)',
  color: '#0a0a0a',
  fontWeight: 800,
  fontSize: 13,
  cursor: 'pointer',
};

const GHOST: React.CSSProperties = {
  ...BTN,
  background: 'rgba(255,255,255,0.05)',
  color: '#fff',
  border: '1px solid rgba(255,255,255,0.14)',
};

export const GymProfileSheet: React.FC<GymProfileSheetProps> = ({ open, onClose, onProfileChanged }) => {
  const units = getProfileUnits();
  const unitLabel = weightUnitLabel(units);
  const [profiles, setProfiles] = useState<GymProfile[]>(() => loadGymProfiles());
  const [activeId, setActiveId] = useState<string>(() => activeGymProfile().id);
  const [draft, setDraft] = useState<GymProfile>(() => activeGymProfile());
  const [barText, setBarText] = useState<string>(() => equipmentKgText(draft.barWeightKg, units));
  const [dbStepText, setDbStepText] = useState<string>(() => equipmentKgText(draft.dumbbellStepKg, units));
  const [machineStepText, setMachineStepText] = useState<string>(() => equipmentKgText(draft.machineStepKg, units));
  const [platesText, setPlatesText] = useState<string>(() => platesTextFromKg(draft.platesKg, units));
  const [error, setError] = useState('');

  const applyDraft = (p: GymProfile) => {
    setDraft(p);
    setBarText(equipmentKgText(p.barWeightKg, units));
    setDbStepText(equipmentKgText(p.dumbbellStepKg, units));
    setMachineStepText(equipmentKgText(p.machineStepKg, units));
    setPlatesText(platesTextFromKg(p.platesKg, units));
  };

  useEffect(() => {
    if (!open) return;
    const list = loadGymProfiles();
    const act = activeGymProfile(list);
    setProfiles(list);
    setActiveId(act.id);
    setDraft(act);
    setBarText(equipmentKgText(act.barWeightKg, units));
    setDbStepText(equipmentKgText(act.dumbbellStepKg, units));
    setMachineStepText(equipmentKgText(act.machineStepKg, units));
    setPlatesText(platesTextFromKg(act.platesKg, units));
    setError('');
  }, [open, units]);

  const selected = useMemo(
    () => profiles.find((p) => p.id === activeId) || profiles[0] || draft,
    [profiles, activeId, draft],
  );

  const pickProfile = (id: string) => {
    const p = profiles.find((x) => x.id === id);
    if (!p) return;
    setActiveId(id);
    applyDraft(p);
    setActiveGymProfile(id);
    setError('');
    onProfileChanged?.(p);
  };

  const onSave = () => {
    const plates = parsePlatesText(platesText, units);
    if (plates.length === 0) {
      setError(`Укажите хотя бы один блин (через запятую), например: ${platesTextFromKg(EXAMPLE_PLATE_KG, units)}`);
      return;
    }
    const barWeightKg = equipmentTextKg(barText, units) ?? draft.barWeightKg;
    const dumbbellStepKg = equipmentTextKg(dbStepText, units) ?? draft.dumbbellStepKg;
    const machineStepKg = equipmentTextKg(machineStepText, units) ?? draft.machineStepKg;
    const clean = normalizeGymProfile(
      {
        ...draft,
        barWeightKg,
        dumbbellStepKg,
        machineStepKg,
        platesKg: plates,
        id: draft.id || activeId,
      },
      activeId,
    );
    if (!clean) {
      setError('Название зала не может быть пустым');
      return;
    }
    const next = saveGymProfile(clean);
    setProfiles(next);
    setActiveGymProfile(clean.id);
    setActiveId(clean.id);
    applyDraft(clean);
    setError('');
    onProfileChanged?.(clean);
  };

  const onAddNew = () => {
    const base = selected;
    const id = `gym_${Date.now().toString(36)}`;
    const created = normalizeGymProfile(
      {
        ...base,
        id,
        name: base.name === 'Зал' ? 'Новый зал' : `${base.name} 2`,
      },
      id,
    );
    if (!created) return;
    const next = saveGymProfile(created);
    setProfiles(next);
    setActiveId(created.id);
    setActiveGymProfile(created.id);
    applyDraft(created);
    onProfileChanged?.(created);
  };

  const onDelete = () => {
    if (profiles.length <= 1) return;
    const next = deleteGymProfile(activeId);
    setProfiles(next);
    const act = activeGymProfile(next);
    setActiveId(act.id);
    applyDraft(act);
    setActiveGymProfile(act.id);
    onProfileChanged?.(act);
  };

  if (!open) return null;

  const platesPlaceholder = platesTextFromKg(DEFAULT_PLATE_KG, units);

  const sheet = (
    <div
      data-sheet="gym-profile"
      role="dialog"
      aria-modal="true"
      aria-label="Профиль зала"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9600,
        background: 'rgba(0,0,0,0.62)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '12px 12px calc(12px + env(safe-area-inset-bottom, 0px))',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 460,
          maxHeight: '86vh',
          overflowY: 'auto',
          background: '#141821',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 18,
          padding: 14,
          boxShadow: '0 18px 44px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <div style={{ flex: 1, minWidth: 0, color: '#fff', fontSize: 15, fontWeight: 800 }}>🏋️ Профиль зала</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть профиль зала"
            style={{ ...GHOST, minWidth: 44, padding: '8px 10px' }}
          >
            ✕
          </button>
        </div>

        <div style={{ color: 'rgba(255,255,255,0.65)', fontSize: 11, lineHeight: 1.4, marginBottom: 10 }}>
          Шаг веса, гриф и блины используются в степперах, калькуляторе блинов и рекомендации «следующий подход».
        </div>

        <div
          role="tablist"
          aria-label="Профили зала"
          style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}
        >
          {profiles.map((p) => {
            const active = p.id === activeId;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-act="gym-profile-pick"
                data-profile-id={p.id}
                onClick={() => pickProfile(p.id)}
                style={{
                  flex: '0 0 auto',
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 12,
                  border: active ? '1px solid var(--accent, #00e68a)' : '1px solid rgba(255,255,255,0.12)',
                  background: active ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                  color: active ? 'var(--accent, #00e68a)' : '#fff',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {p.name}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" data-act="gym-profile-add" onClick={onAddNew} style={{ ...GHOST, flex: 1 }}>
            ＋ Новый зал
          </button>
          <button
            type="button"
            data-act="gym-profile-delete"
            onClick={onDelete}
            disabled={profiles.length <= 1}
            style={{ ...GHOST, flex: 1, opacity: profiles.length <= 1 ? 0.45 : 1, color: '#fca5a5' }}
          >
            Удалить
          </button>
        </div>

        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <label style={LABEL} htmlFor="gym-profile-name">
              Название
            </label>
            <input
              id="gym-profile-name"
              style={INPUT}
              value={draft.name}
              maxLength={40}
              onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label style={LABEL} htmlFor="gym-profile-bar">
                Вес грифа, {unitLabel}
              </label>
              <input
                id="gym-profile-bar"
                style={INPUT}
                type="text"
                inputMode="decimal"
                value={barText}
                onChange={(e) => {
                  const raw = e.target.value;
                  setBarText(raw);
                  const kg = equipmentTextKg(raw, units);
                  if (kg !== null) setDraft((p) => ({ ...p, barWeightKg: kg }));
                }}
              />
            </div>
            <div>
              <label style={LABEL} htmlFor="gym-profile-db">
                Шаг гантелей, {unitLabel}
              </label>
              <input
                id="gym-profile-db"
                style={INPUT}
                type="text"
                inputMode="decimal"
                value={dbStepText}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDbStepText(raw);
                  const kg = equipmentTextKg(raw, units);
                  if (kg !== null) setDraft((p) => ({ ...p, dumbbellStepKg: kg }));
                }}
              />
            </div>
          </div>
          <div>
            <label style={LABEL} htmlFor="gym-profile-machine">
              Шаг тренажёров/блоков, {unitLabel}
            </label>
            <input
              id="gym-profile-machine"
              style={INPUT}
              type="text"
              inputMode="decimal"
              value={machineStepText}
              onChange={(e) => {
                const raw = e.target.value;
                setMachineStepText(raw);
                const kg = equipmentTextKg(raw, units);
                if (kg !== null) setDraft((p) => ({ ...p, machineStepKg: kg }));
              }}
            />
          </div>
          <div>
            <label style={LABEL} htmlFor="gym-profile-plates">
              Блины ({unitLabel} на сторону, через запятую)
            </label>
            <input
              id="gym-profile-plates"
              style={INPUT}
              type="text"
              inputMode="decimal"
              value={platesText}
              placeholder={platesPlaceholder}
              onChange={(e) => setPlatesText(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div role="alert" style={{ marginTop: 8, color: '#fca5a5', fontSize: 11, fontWeight: 600 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button type="button" data-act="gym-profile-save" onClick={onSave} style={{ ...BTN, flex: 2 }}>
            ✓ Сохранить
          </button>
          <button type="button" onClick={onClose} style={{ ...GHOST, flex: 1 }}>
            Готово
          </button>
        </div>
      </div>
    </div>
  );
  // Шторка поверх полноэкранного «Зал-фокуса» (портал в body, z 9600).
  return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
};
