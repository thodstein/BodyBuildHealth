/**
 * cb-presets.tsx — C-P2-5: пресеты оборудования, плит/инвентаря и методик
 * для конструктора единоборств.
 *
 * Пресеты — удобный старт и шаг веса снаряда, а не норматив и не медицинская
 * рекомендация (`COMBAT_PRESET_NOTE`). Все значения берутся из движка
 * `combat-presets.ts`; нативных select/checkbox нет.
 */
import React from 'react';
import {
  COMBAT_EQUIPMENT_PRESETS,
  COMBAT_METHOD_PRESETS,
  COMBAT_PLATE_PRESETS,
  COMBAT_PRESET_NOTE,
  applyCombatEquipmentPreset,
  applyCombatMethodPreset,
  applyCombatPlatePreset,
} from '../../../engines/combat/combat-presets';
import type { CombatInput } from '../../../engines/combat/combat.types';
import type { CombatInventory } from '../../../engines/combat/combat-inventory';
import { BTN_SMALL, HINT_SM, TEXT_1, TEXT_2 } from './CombatUI';

export interface CbPresetsCardProps {
  onApplyEquipment: (equipment: string[]) => void;
  onApplyPlate: (inventory: CombatInventory) => void;
  onApplyMethod: (patch: Partial<CombatInput>) => void;
}

const PRESET_BTN: React.CSSProperties = {
  ...BTN_SMALL,
  minHeight: 44,
  minWidth: 44,
  padding: '10px 12px',
  fontSize: 12,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 3,
  whiteSpace: 'normal',
  textAlign: 'left',
};

const GROUP_TITLE: React.CSSProperties = { ...HINT_SM, color: TEXT_2, fontWeight: 700 };

export const CbPresetsCard: React.FC<CbPresetsCardProps> = ({ onApplyEquipment, onApplyPlate, onApplyMethod }) => {
  return (
    <section
      className="cb-presets-card"
      data-cb="presets"
      aria-label="Пресеты оборудования, плит и методик"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: TEXT_1 }}
    >
      <div
        className="cb-preset-group"
        role="group"
        aria-label="Пресеты оборудования"
        style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
      >
        <div style={GROUP_TITLE}>Оборудование</div>
        <div
          className="cb-preset-list"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}
        >
          {COMBAT_EQUIPMENT_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="cb-preset-btn"
              data-cb="preset-equipment"
              data-preset-id={p.id}
              onClick={() => {
                const res = applyCombatEquipmentPreset(p.id);
                if (res?.ok) onApplyEquipment(res.equipment);
              }}
              style={PRESET_BTN}
            >
              <span className="cb-preset-label">{p.label}</span>
              <span className="cb-preset-desc">{p.desc}</span>
            </button>
          ))}
        </div>
      </div>

      <div
        className="cb-preset-group"
        role="group"
        aria-label="Пресеты плит и инвентаря"
        style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
      >
        <div style={GROUP_TITLE}>Плиты и инвентарь</div>
        <div
          className="cb-preset-list"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}
        >
          {COMBAT_PLATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="cb-preset-btn"
              data-cb="preset-plate"
              data-preset-id={p.id}
              onClick={() => {
                const inv = applyCombatPlatePreset(p.id);
                if (inv) onApplyPlate(inv);
              }}
              style={PRESET_BTN}
            >
              <span className="cb-preset-label">{p.label}</span>
              <span className="cb-preset-desc">{p.desc}</span>
            </button>
          ))}
        </div>
      </div>

      <div
        className="cb-preset-group"
        role="group"
        aria-label="Пресеты методик"
        style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
      >
        <div style={GROUP_TITLE}>Методики</div>
        <div
          className="cb-preset-list"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}
        >
          {COMBAT_METHOD_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="cb-preset-btn"
              data-cb="preset-method"
              data-preset-id={p.id}
              onClick={() => {
                const res = applyCombatMethodPreset(p.id);
                if (res?.ok) onApplyMethod(res.patch);
              }}
              style={PRESET_BTN}
            >
              <span className="cb-preset-label">{p.label}</span>
              <span className="cb-preset-desc">{p.desc}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="cb-preset-note" style={HINT_SM}>
        {COMBAT_PRESET_NOTE}
      </div>
    </section>
  );
};

export default CbPresetsCard;
