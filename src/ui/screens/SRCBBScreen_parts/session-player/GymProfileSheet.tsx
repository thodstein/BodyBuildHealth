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

export interface GymProfileSheetProps {
  open: boolean;
  onClose: () => void;
  onProfileChanged?: (profile: GymProfile) => void;
}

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
  const [profiles, setProfiles] = useState<GymProfile[]>(() => loadGymProfiles());
  const [activeId, setActiveId] = useState<string>(() => activeGymProfile().id);
  const [draft, setDraft] = useState<GymProfile>(() => activeGymProfile());
  const [platesText, setPlatesText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const list = loadGymProfiles();
    const act = activeGymProfile(list);
    setProfiles(list);
    setActiveId(act.id);
    setDraft(act);
    setPlatesText(act.platesKg.join(', '));
    setError('');
  }, [open]);

  const selected = useMemo(
    () => profiles.find((p) => p.id === activeId) || profiles[0] || draft,
    [profiles, activeId, draft],
  );

  const pickProfile = (id: string) => {
    const p = profiles.find((x) => x.id === id);
    if (!p) return;
    setActiveId(id);
    setDraft(p);
    setPlatesText(p.platesKg.join(', '));
    setActiveGymProfile(id);
    setError('');
    onProfileChanged?.(p);
  };

  const parsePlates = (raw: string): number[] => {
    const nums = raw
      .split(/[;,\s]+/)
      .map((s) => Number(s.replace(',', '.')))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= 500);
    return [...new Set(nums)].sort((a, b) => b - a).slice(0, 20);
  };

  const onSave = () => {
    const plates = parsePlates(platesText);
    if (plates.length === 0) {
      setError('Укажите хотя бы один блин (через запятую), например: 25, 20, 10, 5, 2.5');
      return;
    }
    const clean = normalizeGymProfile({ ...draft, platesKg: plates, id: draft.id || activeId }, activeId);
    if (!clean) {
      setError('Название зала не может быть пустым');
      return;
    }
    const next = saveGymProfile(clean);
    setProfiles(next);
    setActiveGymProfile(clean.id);
    setActiveId(clean.id);
    setDraft(clean);
    setPlatesText(clean.platesKg.join(', '));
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
    setDraft(created);
    setPlatesText(created.platesKg.join(', '));
    onProfileChanged?.(created);
  };

  const onDelete = () => {
    if (profiles.length <= 1) return;
    const next = deleteGymProfile(activeId);
    setProfiles(next);
    const act = activeGymProfile(next);
    setActiveId(act.id);
    setDraft(act);
    setPlatesText(act.platesKg.join(', '));
    setActiveGymProfile(act.id);
    onProfileChanged?.(act);
  };

  if (!open) return null;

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
                Вес грифа, кг
              </label>
              <input
                id="gym-profile-bar"
                style={INPUT}
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step={0.5}
                value={draft.barWeightKg}
                onChange={(e) => setDraft((p) => ({ ...p, barWeightKg: Number(e.target.value) || 0 }))}
              />
            </div>
            <div>
              <label style={LABEL} htmlFor="gym-profile-db">
                Шаг гантелей, кг
              </label>
              <input
                id="gym-profile-db"
                style={INPUT}
                type="number"
                inputMode="decimal"
                min={0.25}
                max={25}
                step={0.25}
                value={draft.dumbbellStepKg}
                onChange={(e) => setDraft((p) => ({ ...p, dumbbellStepKg: Number(e.target.value) || 2.5 }))}
              />
            </div>
          </div>
          <div>
            <label style={LABEL} htmlFor="gym-profile-machine">
              Шаг тренажёров/блоков, кг
            </label>
            <input
              id="gym-profile-machine"
              style={INPUT}
              type="number"
              inputMode="decimal"
              min={0.25}
              max={50}
              step={0.25}
              value={draft.machineStepKg}
              onChange={(e) => setDraft((p) => ({ ...p, machineStepKg: Number(e.target.value) || 5 }))}
            />
          </div>
          <div>
            <label style={LABEL} htmlFor="gym-profile-plates">
              Блины (кг на сторону, через запятую)
            </label>
            <input
              id="gym-profile-plates"
              style={INPUT}
              type="text"
              inputMode="decimal"
              value={platesText}
              placeholder="25, 20, 15, 10, 5, 2.5, 1.25"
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
