/**
 * cb-advanced-controls.tsx — C-P1-4 / C-P2-1: продвинутые контролы объёма,
 * прогрессии, разгрузки и калибровки MEV/MAV/MRV + недели поездки/отеля.
 *
 * Всё здесь — планировочные пресеты движка, а не медицинские нормы и не
 * предписания. Калибровка MEV/MAV/MRV строится только по прошлым планам
 * атлета (combat-mev-calibration) и остаётся личной настройкой.
 */
import React from 'react';
import type { CombatInput, CombatMevCalibration } from '../../../engines/combat/combat.types';
import {
  calibrateCombatMevFromPlans,
  clearCombatMevCalibration,
  saveCombatMevCalibration,
} from '../../../engines/combat/combat-mev-calibration';
import { loadCombatPlans } from '../../../engines/combat/combat-storage';
import { BTN_SMALL, ChipToggle, CombatPopupNumber, HINT_SM, TEXT_1, TEXT_2 } from './CombatUI';

export type CbVolumeRamp = 'off' | 'linear' | 'step';
export type CbVolumeWave = 'off' | 'weekly' | 'biweekly';
export type CbProgressionStrategy = 'standard' | 'double' | 'wave' | 'block';
export type CbDeloadType = 'standard' | 'pump' | 'neural' | 'full_rest' | 'mini';

export interface CbVolumeAdvancedCardProps {
  volumeGoal: CombatInput['volumeGoal'] | undefined;
  setVolumeGoal: (v: CombatInput['volumeGoal'] | undefined) => void;
  volumeRamp: CbVolumeRamp;
  setVolumeRamp: (v: CbVolumeRamp) => void;
  volumeWave: CbVolumeWave;
  setVolumeWave: (v: CbVolumeWave) => void;
  maxSessionMinutes: number | null;
  setMaxSessionMinutes: (v: number | null) => void;
  progressionStrategy: CbProgressionStrategy;
  setProgressionStrategy: (v: CbProgressionStrategy) => void;
  deloadType: CbDeloadType;
  setDeloadType: (v: CbDeloadType) => void;
  level: CombatInput['level'];
  calibration: CombatMevCalibration | null;
  onChangeCalibration: (cal: CombatMevCalibration | null) => void;
}

const VOLUME_GOAL_OPTIONS: { id: string; label: string }[] = [
  { id: 'auto', label: 'Авто' },
  { id: 'mev', label: 'MEV' },
  { id: 'mav', label: 'MAV' },
  { id: 'mrv', label: 'MRV' },
];

const VOLUME_RAMP_OPTIONS: { id: CbVolumeRamp; label: string }[] = [
  { id: 'off', label: 'Выкл' },
  { id: 'linear', label: 'Линейная' },
  { id: 'step', label: 'Ступенчатая' },
];

const VOLUME_WAVE_OPTIONS: { id: CbVolumeWave; label: string }[] = [
  { id: 'off', label: 'Выкл' },
  { id: 'weekly', label: 'Недельная' },
  { id: 'biweekly', label: '2-нед' },
];

const PROGRESSION_OPTIONS: { id: CbProgressionStrategy; label: string }[] = [
  { id: 'standard', label: 'Стандарт' },
  { id: 'double', label: 'Двойная' },
  { id: 'wave', label: 'Волновая' },
  { id: 'block', label: 'Блочная' },
];

const DELOAD_OPTIONS: { id: CbDeloadType; label: string }[] = [
  { id: 'standard', label: 'Стандарт' },
  { id: 'pump', label: 'Пампинг' },
  { id: 'neural', label: 'Нервная' },
  { id: 'full_rest', label: 'Полный отдых' },
  { id: 'mini', label: 'Мини' },
];

const GROUP_RU: Record<string, string> = {
  neck: 'Шея',
  grip: 'Хват',
  rotational: 'Кор/ротация',
  plyo: 'Плио',
  unilateral: 'Односторонние',
  legs: 'Ноги',
  push: 'Жим',
  pull: 'Тяга',
};

function formatCalibration(cal: CombatMevCalibration): string {
  return Object.entries(cal)
    .map(([group, v]) => `${GROUP_RU[group] || group} ${v.mev}/${v.mav}/${v.mrv}`)
    .join(' · ');
}

const ChipGroup: React.FC<{
  label: string;
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}> = ({ label, options, value, onChange }) => (
  <div className="cb-advanced-group">
    <div style={{ ...HINT_SM, color: TEXT_2, fontWeight: 700 }}>{label}</div>
    <div
      className="cb-advanced-chips"
      role="group"
      aria-label={label}
      style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}
    >
      {options.map((o) => (
        <ChipToggle key={o.id} active={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </ChipToggle>
      ))}
    </div>
  </div>
);

export const CbVolumeAdvancedCard: React.FC<CbVolumeAdvancedCardProps> = ({
  volumeGoal,
  setVolumeGoal,
  volumeRamp,
  setVolumeRamp,
  volumeWave,
  setVolumeWave,
  maxSessionMinutes,
  setMaxSessionMinutes,
  progressionStrategy,
  setProgressionStrategy,
  deloadType,
  setDeloadType,
  level,
  calibration,
  onChangeCalibration,
}) => {
  const [calMsg, setCalMsg] = React.useState('');
  const [localCal, setLocalCal] = React.useState<CombatMevCalibration | null>(null);

  React.useEffect(() => {
    if (!calibration) setLocalCal(null);
  }, [calibration]);

  const propCal = calibration && Object.keys(calibration).length > 0 ? calibration : null;
  const activeCal = propCal || localCal;

  const handleCalibrate = () => {
    try {
      const plans = loadCombatPlans();
      const cal = calibrateCombatMevFromPlans(plans, level);
      if (!cal || Object.keys(cal).length === 0) {
        setCalMsg('нет данных прошлых планов');
        return;
      }
      if (!saveCombatMevCalibration(cal)) {
        setCalMsg('не удалось сохранить калибровку (хранилище недоступно или переполнено)');
        return;
      }
      setLocalCal(cal);
      setCalMsg('');
      onChangeCalibration(cal);
    } catch {
      setCalMsg('нет данных прошлых планов');
    }
  };

  const handleReset = () => {
    try {
      clearCombatMevCalibration();
    } catch {
      /* no-op */
    }
    setLocalCal(null);
    setCalMsg('');
    onChangeCalibration(null);
  };

  return (
    <section
      className="cb-advanced-card"
      data-cb="volume-advanced"
      aria-label="Объём, прогрессия и разгрузка"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '12px 14px',
        borderRadius: 'var(--ath-radius, 14px)',
        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        fontSize: 12,
        color: TEXT_1,
      }}
    >
      <ChipGroup
        label="Объём"
        options={VOLUME_GOAL_OPTIONS}
        value={volumeGoal ?? 'auto'}
        onChange={(id) => setVolumeGoal(id === 'auto' ? undefined : (id as NonNullable<CombatInput['volumeGoal']>))}
      />
      <ChipGroup
        label="Рампа"
        options={VOLUME_RAMP_OPTIONS}
        value={volumeRamp}
        onChange={(id) => setVolumeRamp(id as CbVolumeRamp)}
      />
      <ChipGroup
        label="Волна"
        options={VOLUME_WAVE_OPTIONS}
        value={volumeWave}
        onChange={(id) => setVolumeWave(id as CbVolumeWave)}
      />
      <ChipGroup
        label="Прогрессия"
        options={PROGRESSION_OPTIONS}
        value={progressionStrategy}
        onChange={(id) => setProgressionStrategy(id as CbProgressionStrategy)}
      />
      <ChipGroup
        label="Разгрузка"
        options={DELOAD_OPTIONS}
        value={deloadType}
        onChange={(id) => setDeloadType(id as CbDeloadType)}
      />

      <div style={{ maxWidth: 220 }}>
        <CombatPopupNumber
          label="Лимит сессии"
          value={maxSessionMinutes ?? 0}
          min={0}
          max={180}
          suffix="мин"
          placeholder="без лимита"
          onChange={(v) => {
            const n = Number(v);
            if (!Number.isFinite(n) || n <= 0) setMaxSessionMinutes(null);
            else setMaxSessionMinutes(Math.max(30, Math.min(180, Math.round(n))));
          }}
        />
      </div>
      <div style={HINT_SM}>0/пусто — без лимита; диапазон 30–180 мин. Планировочные пресеты, не медицинские нормы.</div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          padding: '8px 10px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          background: 'rgba(167,139,250,0.06)',
          border: '1px solid rgba(167,139,250,0.16)',
        }}
      >
        <div style={{ ...HINT_SM, color: TEXT_2, fontWeight: 700 }}>MEV/MAV/MRV — личная калибровка</div>
        <div className="cb-advanced-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cb-advanced-btn"
            data-cb="mev-calibrate"
            onClick={handleCalibrate}
            style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, fontSize: 12, whiteSpace: 'normal', textAlign: 'left' }}
          >
            📐 Калибровать MEV/MAV/MRV по прошлым планам
          </button>
          <button
            type="button"
            className="cb-advanced-btn"
            data-cb="mev-reset"
            onClick={handleReset}
            style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, fontSize: 12 }}
          >
            Сбросить
          </button>
        </div>
        {calMsg && (
          <div className="cb-advanced-msg" data-cb="mev-cal-msg" role="status" aria-live="polite" style={HINT_SM}>
            {calMsg}
          </div>
        )}
        {activeCal && (
          <div className="cb-advanced-msg" data-cb="mev-cal-summary" style={{ ...HINT_SM, lineHeight: 1.45 }}>
            MEV/MAV/MRV: {formatCalibration(activeCal)}
          </div>
        )}
        <div style={HINT_SM}>личная планировочная калибровка по прошлым планам, не медицинская норма</div>
      </div>
    </section>
  );
};

export interface CbTravelWeeksProps {
  weeks: number;
  value: number[];
  onChange: (weeks: number[]) => void;
}

export const CbTravelWeeks: React.FC<CbTravelWeeksProps> = ({ weeks, value, onChange }) => {
  const total = Math.max(0, Math.min(52, Math.round(Number(weeks) || 0)));
  const selected = Array.isArray(value) ? value : [];
  const nums = Array.from({ length: total }, (_, i) => i + 1);
  const toggle = (w: number) => {
    if (selected.includes(w)) onChange(selected.filter((x) => x !== w));
    else onChange([...selected, w].sort((a, b) => a - b));
  };
  return (
    <div className="cb-travel-weeks" data-cb="travel-weeks">
      <div style={{ ...HINT_SM, color: TEXT_2, fontWeight: 700 }}>Недели поездки/отеля</div>
      <div
        className="cb-travel-chips"
        role="group"
        aria-label="Недели поездки/отеля"
        style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
      >
        {nums.map((w) => (
          <ChipToggle key={w} active={selected.includes(w)} onClick={() => toggle(w)}>
            {w}
          </ChipToggle>
        ))}
      </div>
      <div style={HINT_SM}>
        выбранные недели ограничивают отель только ими (даже если тумблер отеля включён); пусто + отель = весь план; без
        списка и без отеля — отель не применяется
      </div>
    </div>
  );
};

export default CbVolumeAdvancedCard;
