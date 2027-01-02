/**
 * PlateCalcTab.tsx — ЕДИНСТВЕННЫЙ калькулятор блинов проекта.
 * Все фичи: метрические/имперские, 8 типов грифов, пресеты, 1ПМ-%,
 * кастомные блины, SVG-визуализация, раскладка, порядок, разминка,
 * экспорт отчёта, Apply в план.
 * Движок: gym-competition.engine (calculatePlates / getPlateLoadingOrder / warmupPlateSequence).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ruCount, RU_PLATES } from '../../../engines/ru-plural';
import {
  calculatePlates,
  getPlateLoadingOrder,
  warmupPlateSequence,
  reversePlateWeight,
  nearestLoadable,
  percentTargets,
  loadPlateHistory,
  pushPlateHistory,
  loadPlateLocations,
  savePlateLocation,
  removePlateLocation,
  getActivePlateLocationId,
  setActivePlateLocationId,
  type WeightUnit,
  type PlateInventory,
  type PlateLocation,
} from '../../../engines/gym-competition.engine';
import {
  barbellStepKg,
  GYM_ACTIVE_PROFILE_KEY,
  GYM_PROFILES_KEY,
  type GymProfile,
} from '../../../engines/gym-profile.engine';
import { GymProfileSheet } from '../SRCBBScreen_parts/session-player/GymProfileSheet';
import { PopupNumber, PopupSelect, ExpandableCard, MetricCard } from '../SRCBBScreen_parts/TrainingPopups';
import { consumePendingPlateWeight } from '../../../engines/pro/intel-signals.engine';
import { copyOrShareText } from '../../../core/apk-share';
import { readActiveGym } from './useGymSummary';

const ACCENT = '#00e68a';
const DIM = '#fff';
const SMALL: React.CSSProperties = { color: '#fff', fontSize: 11, lineHeight: 1.45 };
const H: React.CSSProperties = { fontSize: 14, fontWeight: 700, color: ACCENT, margin: '4px 0 8px' };
const CARD: React.CSSProperties = {
  padding: 14,
  borderRadius: 12,
  background: 'rgba(24,24,27,0.4)',
  border: '1px solid rgba(255,255,255,0.05)',
  marginBottom: 12,
};
const ROW: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '6px 0',
  borderBottom: '1px solid rgba(255,255,255,0.04)',
  fontSize: 12,
  color: '#fff',
};

type Unit = 'metric' | 'imperial';

const METRIC_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
const IMPERIAL_PLATES = [45, 35, 25, 10, 5, 2.5];

/** К2: экспортирован для теста паритета метрика/империя (оба — 8 грифов). */
export const BAR_TYPES: Record<Unit, { id: string; label: string; weight: number }[]> = {
  metric: [
    { id: 'men_olympic', label: 'Мужской олимпийский (20 кг)', weight: 20 },
    { id: 'women_olympic', label: 'Женский олимпийский (15 кг)', weight: 15 },
    { id: 'ez_curl', label: 'EZ-гриф (10 кг)', weight: 10 },
    { id: 'technique', label: 'Технический (5 кг)', weight: 5 },
    { id: 'standard', label: 'Стандартный (7 кг)', weight: 7 },
    { id: 'trap_bar', label: 'Трап-гриф (25 кг)', weight: 25 },
    { id: 'ssb', label: 'SSB Safety Squat Bar (20 кг)', weight: 20 },
    { id: 'swiss_bar', label: 'Swiss/Multi-grip (15 кг)', weight: 15 },
  ],
  imperial: [
    { id: 'men_olympic', label: 'Мужской олимпийский (45 фн)', weight: 45 },
    { id: 'women_olympic', label: 'Женский олимпийский (35 фн)', weight: 35 },
    { id: 'ez_curl', label: 'EZ-гриф (15 фн)', weight: 15 },
    { id: 'technique', label: 'Технический гриф (10 фн)', weight: 10 },
    { id: 'standard', label: 'Стандартный гриф (15 фн)', weight: 15 },
    { id: 'trap_bar', label: 'Трэп/Хекс-гриф (55 фн)', weight: 55 },
    { id: 'ssb', label: 'SSB Safety Squat Bar (45 фн)', weight: 45 },
    { id: 'swiss_bar', label: 'Swiss/Multi-grip (35 фн)', weight: 35 },
  ],
};

const BAR_PRESETS_BOTH: Record<string, { kg: number; lb: number }> = {
  men_olympic: { kg: 20, lb: 45 },
  women_olympic: { kg: 15, lb: 35 },
  ez_curl: { kg: 10, lb: 15 },
  standard: { kg: 7, lb: 15 },
  trap_bar: { kg: 25, lb: 55 },
  ssb: { kg: 20, lb: 45 },
  swiss_bar: { kg: 15, lb: 35 },
  technique: { kg: 5, lb: 10 },
};

const KG_TO_LB = 2.20462262;
function kgToLb(kg: number) {
  return Math.round(kg * KG_TO_LB * 10) / 10;
}
function lbToKg(lb: number) {
  return Math.round((lb / KG_TO_LB) * 10) / 10;
}
/** Канонические кг (initialWeight / вес упражнения) → отображаемые единицы. */
function kgToDisplay(kg: number, unit: Unit) {
  return unit === 'imperial' ? kgToLb(kg) : kg;
}

/** id типа грифа из BAR_PRESETS_BOTH по каноническому весу в кг ('custom', если совпадения нет). */
function barIdForWeightKg(kg: number): string {
  const hit = Object.keys(BAR_PRESETS_BOTH).find((id) => BAR_PRESETS_BOTH[id].kg === kg);
  return hit || 'custom';
}

/**
 * Набор блинов профиля в отображаемых единицах.
 * Дефолтный «Зал» в имперском режиме сохраняет прежний стандартный lb-набор
 * (45/35/25/10/5/2.5), кастомный профиль конвертируется кг → lb.
 */
function platesForUnit(profile: GymProfile, unit: Unit): number[] {
  const kg = (profile?.platesKg || [])
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => b - a);
  if (kg.length === 0) return unit === 'metric' ? METRIC_PLATES : IMPERIAL_PLATES;
  if (unit === 'metric') return kg;
  if (kg.join(',') === METRIC_PLATES.join(',')) return IMPERIAL_PLATES;
  const converted = [...new Set(kg.map(kgToLb).filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => b - a);
  return converted.length > 0 ? converted : IMPERIAL_PLATES;
}

const unitOpts = [
  { id: 'metric', label: 'Метрические (кг)', desc: 'кг · блины 25/20/15/10/5/2.5/1.25 кг' },
  { id: 'imperial', label: 'Имперские (фн)', desc: 'фн · блины 45/35/25/10/5/2.5/1.25 фн' },
];

export interface PlateCalcTabProps {
  /** Начальный вес из плана (синхронизируется при изменении) */
  initialWeight?: number;
  /** Колбэк: применить фактический доступный вес к плану */
  onApply?: (actualWeight: number, exerciseId?: string) => void;
  /** Метка для кнопки Apply (зависит от контекста) */
  applyLabel?: string;
  /** Упражнения текущей сессии (проведение тренировки): id, название, рабочий вес */
  exerciseOptions?: { id: string; label: string; weight?: number }[];
}

export const PlateCalcTab: React.FC<PlateCalcTabProps> = ({ initialWeight, onApply, applyLabel, exerciseOptions }) => {
  const [unit, setUnit] = useState<Unit>('metric');
  const [gymProfile, setGymProfile] = useState<GymProfile>(() => readActiveGym());
  const [gymOpen, setGymOpen] = useState(false);
  const [barId, setBarId] = useState(() => barIdForWeightKg(gymProfile.barWeightKg));
  const [barWeight, setBarWeight] = useState(() => gymProfile.barWeightKg);
  const [targetWeight, setTargetWeight] = useState(100);
  const [customPlates, setCustomPlates] = useState<string>('');
  const [oneRM, setOneRM] = useState<number>(0);
  const [applied, setApplied] = useState(false);
  const [selectedExercise, setSelectedExercise] = useState<string>('');
  const [collars, setCollars] = useState<number>(0);
  const [inventoryText, setInventoryText] = useState<string>('');
  const [reverseMode, setReverseMode] = useState(false);
  const [reverseStack, setReverseStack] = useState<Array<{ plate: number; count: number }>>([]);
  const [presetName, setPresetName] = useState<string>('');
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [weightHistory, setWeightHistory] = useState<number[]>(() => loadPlateHistory());
  // Ж2: локации (дом/зал/гараж) — свой гриф/блины/замки/инвентарь на каждую
  const [locations, setLocations] = useState<PlateLocation[]>(() => loadPlateLocations());
  const [activeLocId, setActiveLocId] = useState<string | null>(() => getActivePlateLocationId());
  const [showLocForm, setShowLocForm] = useState(false);
  const [locName, setLocName] = useState('');
  const applyLocation = useCallback((loc: PlateLocation) => {
    setBarId('custom');
    setBarWeight(loc.barWeight);
    setCustomPlates(loc.plates || '');
    setCollars(loc.collars || 0);
    setInventoryText(loc.inventoryText || '');
    setActiveLocId(loc.id);
    setActivePlateLocationId(loc.id);
  }, []);
  const saveToLocation = useCallback(() => {
    if (!activeLocId) return;
    const cur = locations.find((l) => l.id === activeLocId);
    if (!cur) return;
    setLocations(savePlateLocation({ ...cur, barWeight, plates: customPlates, collars, inventoryText }));
  }, [activeLocId, locations, barWeight, customPlates, collars, inventoryText]);
  const lastPushedRef = React.useRef<number>(0);
  // Д2: история целевых весов — пишется при смене веса (дедуп подряд идущих)
  useEffect(() => {
    if (targetWeight > 0 && targetWeight !== lastPushedRef.current) {
      lastPushedRef.current = targetWeight;
      setWeightHistory(pushPlateHistory(targetWeight));
    }
  }, [targetWeight]);
  const [savedPresets, setSavedPresets] = useState<
    Array<{
      id: number;
      name: string;
      unit: string;
      barWeight: number;
      targetWeight: number;
      plates?: string;
      collars?: number;
    }>
  >(() => {
    try {
      return JSON.parse(localStorage.getItem('he_plate_presets') || '[]');
    } catch {
      return [];
    }
  });

  // Канонические кг (initialWeight / exerciseOptions[].weight) читаем в актуальной
  // системе единиц через ref: переключение unit не должно перезапускать эффекты
  // и сбрасывать отредактированный targetWeight (его конвертирует onChange селекта).
  const unitRef = React.useRef<Unit>(unit);
  useEffect(() => {
    unitRef.current = unit;
  }, [unit]);

  // X-09: смена зала (в самой шторке или из другого окна по storage) → гриф/блины/шаг пересчитываются.
  const applyGymProfile = useCallback((profile: GymProfile) => {
    setGymProfile(profile);
    const u = unitRef.current;
    setBarWeight(u === 'metric' ? profile.barWeightKg : kgToLb(profile.barWeightKg));
    setBarId(barIdForWeightKg(profile.barWeightKg));
    setCustomPlates('');
  }, []);
  const refreshGymProfile = useCallback(() => {
    applyGymProfile(readActiveGym());
  }, [applyGymProfile]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === GYM_PROFILES_KEY || e.key === GYM_ACTIVE_PROFILE_KEY) refreshGymProfile();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshGymProfile]);

  useEffect(() => {
    if (initialWeight && initialWeight > 0) setTargetWeight(kgToDisplay(initialWeight, unitRef.current));
  }, [initialWeight]);

  // Сквозной переход 1RM -> Блины (вес передаётся через intel-signals.engine)
  useEffect(() => {
    const pending = consumePendingPlateWeight();
    if (pending && pending > 0) {
      setTargetWeight(kgToDisplay(pending, unitRef.current));
    }
  }, []);

  // Синхронизация селектора упражнений (проведение тренировки)
  useEffect(() => {
    if (!exerciseOptions || exerciseOptions.length === 0) return;
    setSelectedExercise((prev) => (exerciseOptions.some((o) => o.id === prev) ? prev : exerciseOptions[0].id));
  }, [exerciseOptions]);

  const selectedOpt = exerciseOptions?.find((o) => o.id === selectedExercise);
  const selectedOptId = selectedOpt?.id;
  const selectedOptWeight = selectedOpt?.weight;
  useEffect(() => {
    if (selectedOptWeight && selectedOptWeight > 0) setTargetWeight(kgToDisplay(selectedOptWeight, unitRef.current));
  }, [selectedOptId, selectedOptWeight]);

  const availablePlates = useMemo(
    () =>
      customPlates.trim()
        ? customPlates
            .split(/[\s,]+/)
            .map(Number)
            .filter((n) => n > 0)
        : platesForUnit(gymProfile, unit),
    [unit, customPlates, gymProfile],
  );

  // X-09: шаг рабочего веса = два самых маленьких блина отображаемого набора (кг или фн).
  // Имперский дефолтный набор 45…2.5 фн → 2×2.5 = 5 фн (а не пересчёт 2.5 кг → 5.5 фн).
  const gymStepDisplay = useMemo(() => {
    const displayPlates = platesForUnit(gymProfile, unit)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);
    const minPlate = displayPlates.length > 0 ? Math.min(...displayPlates) : unit === 'metric' ? 1.25 : 2.5;
    const step = Math.round(minPlate * 2 * 100) / 100;
    return step > 0 ? Math.max(0.25, step) : unit === 'metric' ? 2.5 : 5;
  }, [gymProfile, unit]);
  // Канонический кг-шаг профиля — только для подписи/логики в кг.
  const gymStepKg = useMemo(() => {
    try {
      return barbellStepKg(gymProfile);
    } catch {
      return 2.5;
    }
  }, [gymProfile]);

  // P4: инвентарь «номинал:пары» (напр. «25:1, 20:2») → всего блинов = пары×2
  const inventory: PlateInventory | undefined = useMemo(() => {
    if (!inventoryText.trim()) return undefined;
    const out: PlateInventory = {};
    inventoryText.split(/[\s,]+/).forEach((tok) => {
      const m = tok.match(/^(\d+(?:\.\d+)?):(\d+)$/);
      if (m) out[Number(m[1])] = Math.max(0, Number(m[2])) * 2;
    });
    return Object.keys(out).length > 0 ? out : undefined;
  }, [inventoryText]);

  const barOptions = useMemo(
    () =>
      BAR_TYPES[unit].map((b) => ({
        id: b.id,
        label: b.label,
        desc: `${b.weight} ${unit === 'metric' ? 'кг' : 'фн'}`,
      })),
    [unit],
  );

  const applyBar = (id: string) => {
    setBarId(id);
    const b = BAR_TYPES[unit].find((x) => x.id === id);
    if (b) setBarWeight(b.weight);
  };

  const applyBarPreset = (id: string) => {
    setBarId(id);
    const p = BAR_PRESETS_BOTH[id];
    if (p) setBarWeight(unit === 'metric' ? p.kg : p.lb);
  };

  const wUnit: WeightUnit = unit === 'metric' ? 'kg' : 'lbs';
  const isDumbbellSelected = useMemo(() => {
    const lbl = (selectedOpt?.label || '').toLowerCase();
    return lbl.includes('гантел') || lbl.includes('dumbbell');
  }, [selectedOpt]);
  const effectiveBarWeight = isDumbbellSelected ? (unit === 'metric' ? 2 : 5) : barWeight;
  const plateOpts = useMemo(
    () => ({ collarsKg: isDumbbellSelected ? 0 : collars, inventory }),
    [collars, inventory, isDumbbellSelected],
  );
  const plates = useMemo(
    () => calculatePlates(targetWeight, effectiveBarWeight, wUnit, availablePlates, plateOpts),
    [targetWeight, effectiveBarWeight, wUnit, availablePlates, plateOpts],
  );
  const order = useMemo(
    () => getPlateLoadingOrder(targetWeight, effectiveBarWeight, wUnit, plateOpts),
    [targetWeight, effectiveBarWeight, wUnit, plateOpts],
  );
  const warmup = useMemo(
    () => warmupPlateSequence(targetWeight, effectiveBarWeight, wUnit, availablePlates, plateOpts),
    [targetWeight, effectiveBarWeight, wUnit, availablePlates, plateOpts],
  );
  const nearest = useMemo(
    () =>
      plates.deviation !== 0
        ? nearestLoadable(targetWeight, effectiveBarWeight, wUnit, availablePlates, plateOpts)
        : null,
    [plates.deviation, targetWeight, effectiveBarWeight, wUnit, availablePlates, plateOpts],
  );
  const pctTable = useMemo(() => percentTargets(oneRM, effectiveBarWeight), [oneRM, effectiveBarWeight]);
  const reverseTotal = useMemo(
    () => reversePlateWeight(reverseStack, effectiveBarWeight, isDumbbellSelected ? 0 : collars),
    [reverseStack, effectiveBarWeight, collars, isDumbbellSelected],
  );
  const displayAlt = unit === 'metric' ? `${kgToLb(targetWeight)} фн` : `${lbToKg(targetWeight)} кг`;
  const deviation = Math.abs(plates.deviation);
  const devColor = deviation < 0.5 ? ACCENT : deviation > 2 ? '#ef4444' : '#f59e0b';
  const unitLabel = unit === 'metric' ? 'кг' : 'фн';
  const sideWeight = Math.round(((targetWeight - effectiveBarWeight) / 2) * 10) / 10;
  const platesPerSideSum = plates.platesPerSide.reduce((s, p) => s + p.plate * p.count, 0);

  const handleApply = useCallback(() => {
    if (!onApply) return;
    setApplied(true);
    // onApply ждёт канонические кг (как и SessionPlayer/VolumeHub), а plates считает в единицах display.
    const actualKg = unit === 'imperial' ? lbToKg(plates.actualWeight) : plates.actualWeight;
    onApply(actualKg, exerciseOptions ? selectedExercise : undefined);
    setTimeout(() => setApplied(false), 1800);
  }, [onApply, plates.actualWeight, exerciseOptions, selectedExercise, unit]);

  return (
    <div className="train-plates" style={{ maxWidth: 720, margin: '0 auto', padding: 12, color: '#fff' }}>
      {/* Заголовок + Apply */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={H}>🧮 Калькулятор блинов</div>
        {onApply && (
          <button
            type="button"
            onClick={handleApply}
            disabled={applied}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              fontWeight: 700,
              fontSize: 12,
              cursor: applied ? 'default' : 'pointer',
              background: applied ? 'rgba(0,230,138,0.2)' : ACCENT,
              color: applied ? ACCENT : '#000',
              transition: 'all .2s',
            }}
          >
            {applied ? '✓ Применено' : applyLabel || '✅ Применить к плану'}
          </button>
        )}
      </div>
      <div style={{ ...SMALL, color: '#fff', marginBottom: 10 }}>
        Расчёт набора блинов {isDumbbellSelected ? 'на гантель (2× по одной)' : 'на гриф'} под рабочий вес. Все системы
        единиц, 8 типов грифов, 1ПМ-пресеты, SVG-визуализация, разминка, порядок навешивания, экспорт.
        {initialWeight && (
          <span style={{ color: ACCENT }}>
            {' '}
            · Вес из плана: {kgToDisplay(initialWeight, unit)} {unitLabel}
            {isDumbbellSelected ? ' ×2 гантели' : ''}
          </span>
        )}
        {selectedOpt && <span style={{ color: ACCENT }}> · Упражнение: {selectedOpt.label}</span>}
        {isDumbbellSelected && (
          <span
            style={{ color: '#f59e0b', marginLeft: 6, fontWeight: 700 }}
          >{`· гантели: рукоять ${effectiveBarWeight} ${unitLabel}, расчёт на одну гантель (${effectiveBarWeight} ${unitLabel})`}</span>
        )}
      </div>

      {/* X-09: активный зал и инвентарь (gym-profile.engine) */}
      <div
        style={{
          ...CARD,
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
        data-gym="active-profile"
      >
        <div style={SMALL} data-gym="active-line">
          Расчёт по активному залу: <b>{gymProfile.name}</b> · гриф {gymProfile.barWeightKg} кг · шаг{' '}
          {unit === 'metric' ? gymStepKg : gymStepDisplay} {unitLabel}
          {unit === 'imperial' ? ` (${gymStepKg} кг)` : ''}
        </div>
        <button
          type="button"
          data-gym="open-profile"
          onClick={() => setGymOpen(true)}
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            border: '1px solid rgba(0,230,138,0.35)',
            background: 'rgba(0,230,138,0.08)',
            color: ACCENT,
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 700,
            minHeight: 44,
          }}
        >
          Зал и инвентарь
        </button>
      </div>

      {/* Ж2: локации */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
          📍 Локация: гриф/блины/замки свои для каждого зала
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {locations.map((l) => (
            <span
              key={l.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 4px 4px 10px',
                borderRadius: 8,
                border: activeLocId === l.id ? '1px solid ' + ACCENT : '1px solid rgba(255,255,255,0.10)',
                background: activeLocId === l.id ? 'rgba(0,230,138,0.10)' : 'rgba(255,255,255,0.03)',
              }}
            >
              <button
                type="button"
                onClick={() => applyLocation(l)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: activeLocId === l.id ? ACCENT : '#fff',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                  minHeight: 36,
                }}
              >
                📍 {l.name} · {l.barWeight}
              </button>
              <button
                type="button"
                onClick={() => {
                  const rest = removePlateLocation(l.id);
                  setLocations(rest);
                  if (activeLocId === l.id) {
                    setActiveLocId(null);
                    setActivePlateLocationId(null);
                  }
                }}
                aria-label={`Удалить локацию ${l.name}`}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#ef4444',
                  cursor: 'pointer',
                  fontSize: 11,
                  minHeight: 36,
                  minWidth: 36,
                }}
              >
                ✕
              </button>
            </span>
          ))}
          {!showLocForm ? (
            <button
              type="button"
              onClick={() => {
                setLocName('');
                setShowLocForm(true);
              }}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px dashed rgba(0,230,138,0.35)',
                background: 'transparent',
                color: ACCENT,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                minHeight: 36,
              }}
            >
              ＋ Локация
            </button>
          ) : (
            <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
              <input
                type="text"
                value={locName}
                onChange={(e) => setLocName(e.target.value)}
                placeholder="Дом / Зал"
                style={{
                  width: 110,
                  background: '#18181b',
                  color: '#fff',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 6,
                  padding: '8px',
                  fontSize: 12,
                }}
              />
              <button
                type="button"
                onClick={() => {
                  const loc: PlateLocation = {
                    id: 'loc' + Date.now(),
                    name: locName.trim() || 'Зал',
                    barWeight,
                    plates: customPlates,
                    collars,
                    inventoryText,
                  };
                  setLocations(savePlateLocation(loc));
                  applyLocation(loc);
                  setShowLocForm(false);
                }}
                style={{
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: 'none',
                  background: ACCENT,
                  color: '#000',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 11,
                }}
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setShowLocForm(false)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'transparent',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                ✕
              </button>
            </span>
          )}
          {activeLocId && (
            <button
              type="button"
              onClick={saveToLocation}
              title="Записать текущие гриф/блины/замки в активную локацию"
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid rgba(59,130,246,0.3)',
                background: 'rgba(59,130,246,0.08)',
                color: '#60a5fa',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                minHeight: 36,
              }}
            >
              💾 В локацию
            </button>
          )}
        </div>
      </div>

      {/* ⚙️ Параметры */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>⚙️ Параметры</div>
        {exerciseOptions && exerciseOptions.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            <PopupSelect
              label="Упражнение текущей сессии"
              value={selectedExercise}
              options={exerciseOptions.map((o) => ({
                id: o.id,
                label: o.label,
                desc:
                  o.weight && o.weight > 0
                    ? `рабочий вес ${kgToDisplay(o.weight, unit)} ${unitLabel}`
                    : 'вес тела/без веса',
              }))}
              onChange={(v) => setSelectedExercise(v as string)}
            />
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <PopupSelect
            label="Система единиц"
            value={unit}
            options={unitOpts}
            onChange={(v) => {
              const nu = v as Unit;
              // P4: конвертация вместо сброса в 100 — ввод не теряется
              if (nu !== unit) {
                setTargetWeight(nu === 'metric' ? lbToKg(targetWeight) : kgToLb(targetWeight));
                setBarWeight(nu === 'metric' ? lbToKg(barWeight) : kgToLb(barWeight));
              }
              setUnit(nu);
            }}
          />
          <PopupSelect
            label="Тип грифа"
            value={barId}
            options={
              barId === 'custom'
                ? [...barOptions, { id: 'custom', label: 'Свой вес', desc: 'ручной ввод ниже' }]
                : barOptions
            }
            onChange={(v) => applyBar(v as string)}
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <PopupNumber
            label={`Рабочий вес (${unitLabel})`}
            value={targetWeight}
            min={barWeight}
            max={800}
            step={gymStepDisplay}
            suffix={` ${unitLabel}`}
            onChange={setTargetWeight}
          />
          <PopupNumber
            label={`Вес грифа (${unitLabel})`}
            value={barWeight}
            min={1}
            max={60}
            suffix={` ${unitLabel}`}
            onChange={(v) => {
              setBarWeight(v || 0);
              setBarId('custom');
            }}
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <PopupSelect
            label="Замки (пара)"
            value={String(collars)}
            options={[
              { id: '0', label: 'Без замков', desc: '0' },
              {
                id: unit === 'metric' ? '2.5' : '5',
                label: unit === 'metric' ? 'Стандарт 2.5 кг' : 'Стандарт 5 фн',
                desc: 'пара',
              },
              {
                id: unit === 'metric' ? '1.25' : '2.5',
                label: unit === 'metric' ? 'Малые 1.25 кг' : 'Малые 2.5 фн',
                desc: 'пара',
              },
            ]}
            onChange={(v) => setCollars(Number(v))}
          />
          <div>
            <div style={{ fontSize: 10, color: DIM, marginBottom: 3 }}>Инвентарь «номинал:пары» (пусто = зал)</div>
            <input
              type="text"
              value={inventoryText}
              placeholder="напр.: 25:1, 20:2"
              onChange={(e) => setInventoryText(e.target.value)}
              style={{
                background: '#18181b',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 8,
                padding: '10px',
                minHeight: 40,
                width: '100%',
                boxSizing: 'border-box' as const,
                fontSize: 12,
              }}
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          <button
            type="button"
            onClick={() => setReverseMode((v) => !v)}
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid rgba(168,85,247,0.3)',
              background: reverseMode ? 'rgba(168,85,247,0.15)' : 'rgba(168,85,247,0.06)',
              color: '#a855f7',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            {reverseMode ? '✓ Обратный режим: что на штанге?' : '⇄ Обратный режим: что на штанге?'}
          </button>
        </div>
        {reverseMode && (
          <div
            style={{
              marginBottom: 8,
              padding: 8,
              background: 'rgba(168,85,247,0.05)',
              borderRadius: 8,
              border: '1px solid rgba(168,85,247,0.15)',
            }}
          >
            <div style={{ fontSize: 10, color: DIM, marginBottom: 6 }}>
              Тап — +блин на сторону, повторный ряд — сброс. Итого:{' '}
              <b style={{ color: '#a855f7' }}>
                {reverseTotal} {unitLabel}
              </b>
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {availablePlates.map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() =>
                    setReverseStack((prev) => {
                      const f = prev.find((x) => x.plate === p);
                      if (f) return prev.map((x) => (x.plate === p ? { ...x, count: x.count + 1 } : x));
                      return [...prev, { plate: p, count: 1 }];
                    })
                  }
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: 'rgba(255,255,255,0.04)',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setReverseStack([])}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(239,68,68,0.25)',
                  background: 'rgba(239,68,68,0.08)',
                  color: '#ef4444',
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                Сброс
              </button>
              <button
                type="button"
                onClick={() => setTargetWeight(reverseTotal)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(0,230,138,0.3)',
                  background: 'rgba(0,230,138,0.08)',
                  color: ACCENT,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                → В целевой вес
              </button>
            </div>
          </div>
        )}
        {/* Быстрые пресеты грифов */}
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 10, color: DIM, marginBottom: 3 }}>Быстрый выбор грифа</div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {['men_olympic', 'women_olympic', 'ez_curl', 'trap_bar', 'ssb', 'swiss_bar', 'technique', 'standard'].map(
              (id) => {
                const p = BAR_PRESETS_BOTH[id];
                const w = unit === 'metric' ? p.kg : p.lb;
                const label =
                  id === 'men_olympic'
                    ? 'Ол.'
                    : id === 'women_olympic'
                      ? 'Жен.'
                      : id === 'ez_curl'
                        ? 'EZ'
                        : id === 'trap_bar'
                          ? 'Трап'
                          : id === 'ssb'
                            ? 'SSB'
                            : id === 'swiss_bar'
                              ? 'Swiss'
                              : id === 'technique'
                                ? 'Техн.'
                                : 'Станд.';
                return (
                  <button
                    type="button"
                    key={id}
                    onClick={() => applyBarPreset(id)}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 6,
                      fontSize: 10,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: barId === id ? '1px solid ' + ACCENT : '1px solid rgba(255,255,255,0.08)',
                      background: barId === id ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.02)',
                      color: barId === id ? ACCENT : '#fff',
                    }}
                  >
                    {label} {w}
                  </button>
                );
              },
            )}
          </div>
        </div>
        {/* 1ПМ-% пресеты */}
        <div
          style={{
            marginBottom: 8,
            padding: 8,
            background: 'rgba(59,130,246,0.04)',
            borderRadius: 6,
            border: '1px solid rgba(59,130,246,0.1)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <input
              type="number"
              min={0}
              max={1000}
              placeholder={`1ПМ (${unitLabel})`}
              value={oneRM || ''}
              onChange={(e) => setOneRM(+e.target.value || 0)}
              style={{
                width: 70,
                background: '#18181b',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 6,
                padding: '5px 6px',
                fontSize: 10,
                textAlign: 'center',
              }}
            />
            <span style={{ fontSize: 10, color: DIM }}>1ПМ для расчёта рабочего веса по проценту</span>
            {oneRM > 0 && (
              <button
                type="button"
                onClick={() => setOneRM(0)}
                style={{
                  marginLeft: 'auto',
                  background: 'transparent',
                  border: 'none',
                  color: '#ef4444',
                  cursor: 'pointer',
                  fontSize: 10,
                }}
              >
                ✕
              </button>
            )}
          </div>
          {oneRM > 0 && pctTable.length > 0 && (
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {pctTable.map((p) => {
                const ok =
                  calculatePlates(p.weight, effectiveBarWeight, wUnit, availablePlates, plateOpts).deviation === 0;
                return (
                  <button
                    type="button"
                    key={p.pct}
                    onClick={() => setTargetWeight(p.weight)}
                    title={`${p.weight} ${unitLabel}${ok ? ' — собирается точно' : ' — nearest см. сводку'}`}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(59,130,246,0.2)',
                      background: 'rgba(59,130,246,0.06)',
                      color: '#60a5fa',
                      cursor: 'pointer',
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  >
                    {p.pct}%{ok ? '' : '≈'}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 10, color: DIM, marginBottom: 3 }}>
              Доступные блины (через запятую, {unitLabel})
            </div>
            <input
              type="text"
              value={customPlates}
              placeholder="напр.: 25,20,15,10,5,2.5"
              onChange={(e) => setCustomPlates(e.target.value)}
              style={{
                background: '#18181b',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 8,
                padding: '10px',
                minHeight: 40,
                width: '100%',
                boxSizing: 'border-box' as const,
                fontSize: 12,
              }}
            />
          </div>
          {customPlates.trim() && (
            <button
              type="button"
              onClick={() => setCustomPlates('')}
              style={{
                padding: '6px 10px',
                borderRadius: 6,
                border: '1px solid rgba(239,68,68,0.2)',
                background: 'rgba(239,68,68,0.08)',
                color: '#ef4444',
                cursor: 'pointer',
                fontSize: 10,
                whiteSpace: 'nowrap',
              }}
            >
              Сброс
            </button>
          )}
        </div>
        <div style={{ ...SMALL, marginTop: 6, color: ACCENT }}>≈ альтернативная система: {displayAlt}</div>
        {weightHistory.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 10, color: DIM, marginBottom: 4 }}>🕘 Недавние веса (тап — recall)</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {weightHistory.map((w) => (
                <button
                  type="button"
                  key={w}
                  onClick={() => setTargetWeight(w)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: targetWeight === w ? '1px solid ' + ACCENT : '1px solid rgba(255,255,255,0.10)',
                    background: targetWeight === w ? 'rgba(0,230,138,0.10)' : 'rgba(255,255,255,0.03)',
                    color: targetWeight === w ? ACCENT : '#fff',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    minHeight: 36,
                  }}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 🎯 Сводка */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
        <MetricCard title="Целевой вес" icon="🎯" accent={ACCENT}>
          <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>{targetWeight}</div>
          <div style={SMALL}>{unitLabel}</div>
        </MetricCard>
        <MetricCard title="Фактический" icon="✅" accent={ACCENT}>
          <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>{plates.actualWeight}</div>
          <div style={SMALL}>{unitLabel}</div>
        </MetricCard>
        <MetricCard title="Отклонение" icon="📊" accent={devColor}>
          <div style={{ fontSize: 20, fontWeight: 800, color: devColor }}>
            {plates.deviation > 0 ? '+' : ''}
            {plates.deviation}
          </div>
          <div style={SMALL}>{unitLabel}</div>
        </MetricCard>
      </div>

      {nearest && (nearest.down !== null || nearest.up !== null) && (
        <div style={{ ...CARD, background: 'rgba(245,158,11,0.05)', borderColor: 'rgba(245,158,11,0.2)' }}>
          <div style={{ fontSize: 11, color: '#f59e0b', fontWeight: 700 }}>
            ⚠ Точно не собирается (отклонение {plates.deviation > 0 ? '+' : ''}
            {plates.deviation} {unitLabel}). Ближайшие:
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            {nearest.down !== null && (
              <button
                type="button"
                onClick={() => setTargetWeight(nearest.down!)}
                style={{
                  flex: 1,
                  padding: 10,
                  borderRadius: 8,
                  border: '1px solid rgba(245,158,11,0.3)',
                  background: 'rgba(245,158,11,0.08)',
                  color: '#f59e0b',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                ↓ {nearest.down} {unitLabel}
              </button>
            )}
            {nearest.up !== null && (
              <button
                type="button"
                onClick={() => setTargetWeight(nearest.up!)}
                style={{
                  flex: 1,
                  padding: 10,
                  borderRadius: 8,
                  border: '1px solid rgba(245,158,11,0.3)',
                  background: 'rgba(245,158,11,0.08)',
                  color: '#f59e0b',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                ↑ {nearest.up} {unitLabel}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 📐 Раскладка блинов */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 6 }}>
          📐 Раскладка блинов на сторону
        </div>
        {plates.platesPerSide.length === 0 ? (
          <div style={SMALL}>Вес ≤ вес грифа: блины не нужны.</div>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            {plates.platesPerSide.map((p, i) => (
              <div key={i} style={{ ...ROW, borderBottom: 'none' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: p.plate >= 20 ? '#ef4444' : p.plate >= 10 ? '#f59e0b' : '#3b82f6',
                      border: '2px solid #fff',
                      textAlign: 'center',
                      lineHeight: '24px',
                      fontSize: 10,
                      fontWeight: 800,
                      color: '#fff',
                    }}
                  >
                    {p.plate}
                  </span>
                  <span>
                    Блин {p.plate} {unitLabel}
                  </span>
                </span>
                <b style={{ color: ACCENT }}>×{p.count} на сторону</b>
              </div>
            ))}
            <div style={{ ...ROW, borderBottom: 'none', marginTop: 4 }}>
              <span>Всего блинов:</span>
              <b>{plates.totalPlates} шт</b>
            </div>
          </div>
        )}
      </div>

      {/* 📐 Порядок навешивания */}
      <ExpandableCard
        title="📐 Порядок навешивания (пошагово)"
        accent={ACCENT}
        short="Порядок навешивания блинов на гриф по шагам"
      >
        {order.map((s, i) => (
          <div key={i} style={{ ...SMALL, padding: '3px 0' }}>
            {s}
          </div>
        ))}
      </ExpandableCard>

      {/* 🏋️ SVG-визуализация */}
      {plates.platesPerSide.length > 0 && (
        <div style={CARD}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>🏋️ Визуализация грифа</div>
          <svg width="100%" height="64" viewBox="0 0 320 64" style={{ overflow: 'visible' }}>
            {(() => {
              const barW = 200,
                barH = 6,
                cx = 160,
                cy = 32;
              const platesList = plates.platesPerSide;
              const plateColor = (p: number) => (p >= 20 ? '#ef4444' : p >= 10 ? '#f59e0b' : '#3b82f6');
              const plateW = (p: number) => (p >= 25 ? 10 : p >= 15 ? 8 : p >= 5 ? 6 : 4);
              const els: React.ReactNode[] = [];
              let xL = cx - barW / 2,
                xR = cx + barW / 2;
              const sl = 8;
              els.push(
                <rect
                  key="bar"
                  x={cx - barW / 2}
                  y={cy - barH / 2}
                  width={barW}
                  height={barH}
                  fill="rgba(255,255,255,0.25)"
                  rx={2}
                />,
              );
              els.push(
                <rect
                  key="slL"
                  x={xL - sl}
                  y={cy - barH / 2 - 4}
                  width={sl}
                  height={barH + 8}
                  fill="rgba(255,255,255,0.15)"
                />,
              );
              els.push(
                <rect
                  key="slR"
                  x={xR}
                  y={cy - barH / 2 - 4}
                  width={sl}
                  height={barH + 8}
                  fill="rgba(255,255,255,0.15)"
                />,
              );
              xL -= sl;
              xR += sl;
              platesList.forEach((p, idx) => {
                const w = plateW(p.plate);
                for (let j = 0; j < p.count; j++) {
                  xL -= w;
                  els.push(
                    <rect
                      key={`pl-${idx}-${j}`}
                      x={xL}
                      y={cy - 14}
                      width={w}
                      height={28}
                      fill={plateColor(p.plate)}
                      stroke="#fff"
                      strokeWidth={0.5}
                      rx={1}
                    />,
                  );
                  if (p.plate >= 5)
                    els.push(
                      <text
                        key={`tx-${idx}-${j}`}
                        x={xL + w / 2}
                        y={cy + 2}
                        textAnchor="middle"
                        fill="#fff"
                        fontSize={9}
                        fontWeight={700}
                      >
                        {p.plate}
                      </text>,
                    );
                  xR += w;
                  els.push(
                    <rect
                      key={`pr-${idx}-${j}`}
                      x={xR - w}
                      y={cy - 14}
                      width={w}
                      height={28}
                      fill={plateColor(p.plate)}
                      stroke="#fff"
                      strokeWidth={0.5}
                      rx={1}
                    />,
                  );
                  if (p.plate >= 5)
                    els.push(
                      <text
                        key={`txr-${idx}-${j}`}
                        x={xR - w / 2}
                        y={cy + 2}
                        textAnchor="middle"
                        fill="#fff"
                        fontSize={9}
                        fontWeight={700}
                      >
                        {p.plate}
                      </text>,
                    );
                }
              });
              els.push(
                <text key="bar-label" x={cx} y={58} textAnchor="middle" fill="#fff" fontSize={9}>
                  Гриф {barWeight} {unitLabel} · {plates.totalPlates} × 2 = {plates.totalPlates * 2} блинов
                </text>,
              );
              return els;
            })()}
          </svg>
        </div>
      )}

      {/* 📐 Формула */}
      <div style={{ ...CARD, background: 'rgba(59,130,246,0.04)', borderColor: 'rgba(59,130,246,0.15)' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#60a5fa', marginBottom: 6 }}>📐 Формула</div>
        <div style={{ fontSize: 13, color: '#fff', fontWeight: 600 }}>
          {isDumbbellSelected
            ? `${targetWeight} ${unitLabel} = гантель ${effectiveBarWeight} ${unitLabel} + ${sideWeight} ${unitLabel}/сторона ×2 гантели (итого ${targetWeight * 2} ${unitLabel})`
            : `${targetWeight} ${unitLabel} = гриф ${effectiveBarWeight} ${unitLabel} + ${sideWeight} ${unitLabel}/сторона`}
        </div>
        <div style={{ ...SMALL, marginTop: 4 }}>
          {plates.platesPerSide.length > 0
            ? `Блины на сторону: ${plates.platesPerSide.map((p) => `${p.plate} ${unitLabel} × ${p.count}`).join(' + ')} = ${platesPerSideSum} ${unitLabel} · всего: ${plates.totalPlates} шт`
            : 'Вес ≤ вес грифа: блины не нужны.'}
        </div>
        <div style={{ ...SMALL, marginTop: 2, color: devColor }}>
          Фактический: {plates.actualWeight} {unitLabel} (отклонение: {plates.deviation > 0 ? '+' : ''}
          {plates.deviation} {unitLabel})
        </div>
      </div>

      {/* 🔥 Разминка с умным перевешиванием блинов */}
      <ExpandableCard
        title="🔥 Разминка к рабочему весу"
        accent={ACCENT}
        short="Разминочные подходы и подсказки по перевешиванию блинов"
      >
        {warmup.map((w, idx) => {
          const prevW = idx > 0 ? warmup[idx - 1].weight : effectiveBarWeight;
          const prevMap = new Map<number, number>();
          for (const p of calculatePlates(prevW, effectiveBarWeight, wUnit, availablePlates, plateOpts).platesPerSide) {
            prevMap.set(p.plate, p.count);
          }
          const curMap = new Map<number, number>();
          for (const p of calculatePlates(w.weight, effectiveBarWeight, wUnit, availablePlates, plateOpts)
            .platesPerSide) {
            curMap.set(p.plate, p.count);
          }
          const allSizes = Array.from(new Set([...prevMap.keys(), ...curMap.keys()])).sort((a, b) => b - a);
          const diffs: string[] = [];
          for (const sz of allSizes) {
            const d = (curMap.get(sz) || 0) - (prevMap.get(sz) || 0);
            if (d > 0) diffs.push(`+${d}×${sz}`);
            else if (d < 0) diffs.push(`${d}×${sz}`);
          }
          return (
            <div key={w.set} style={{ ...ROW, flexDirection: 'column', alignItems: 'stretch', gap: 2 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>
                  Сет {w.set}:{' '}
                  <b style={{ color: ACCENT }}>
                    {w.weight} {unitLabel}
                  </b>{' '}
                  × {w.reps}
                </span>
                <span style={{ color: '#fff', fontSize: 10 }}>
                  {w.plates} · отдых {w.restMin} мин
                </span>
              </div>
              {diffs.length > 0 && (
                <div style={{ fontSize: 10, color: '#93c5fd' }}>🔄 На сторону: {diffs.join(' · ')}</div>
              )}
            </div>
          );
        })}
        <div style={{ ...SMALL, marginTop: 6 }}>
          Рабочий:{' '}
          <b style={{ color: ACCENT }}>
            {targetWeight} {unitLabel}
          </b>
        </div>
      </ExpandableCard>

      {/* 💾 Пресеты и экспорт */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>💾 Пресеты и экспорт</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {!showPresetForm ? (
            <button
              type="button"
              onClick={() => {
                setPresetName(`Вес ${targetWeight} ${unitLabel}`);
                setShowPresetForm(true);
              }}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: `1px solid ${ACCENT}33`,
                background: `${ACCENT}0d`,
                color: ACCENT,
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: 11,
              }}
            >
              ＋ Сохранить
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 6, flex: 1, alignItems: 'center' }}>
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Название пресета"
                style={{
                  flex: 1,
                  background: '#18181b',
                  color: '#fff',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 6,
                  padding: '8px 10px',
                  fontSize: 12,
                }}
              />
              <button
                type="button"
                onClick={() => {
                  const name = presetName.trim() || `Вес ${targetWeight} ${unitLabel}`;
                  const item = { id: Date.now(), name, unit, barWeight, targetWeight, plates: customPlates, collars };
                  const arr = [item, ...savedPresets].slice(0, 20);
                  setSavedPresets(arr);
                  try {
                    localStorage.setItem('he_plate_presets', JSON.stringify(arr));
                  } catch {
                    /* ignore */
                  }
                  setShowPresetForm(false);
                }}
                style={{
                  padding: '8px 14px',
                  borderRadius: 6,
                  border: 'none',
                  background: ACCENT,
                  color: '#000',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 11,
                }}
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setShowPresetForm(false)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'transparent',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                ✕
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              const lines: string[] = [];
              lines.push('=== Калькулятор блинов — Отчёт ===');
              lines.push(`Дата: ${new Date().toLocaleDateString('ru-RU')}`);
              lines.push(`Система: ${unit === 'metric' ? 'Метрические (кг)' : 'Имперские (фн)'}`);
              lines.push(`Гриф: ${barWeight} ${unitLabel}`);
              lines.push(`Целевой вес: ${targetWeight} ${unitLabel} (≈ ${displayAlt})`);
              lines.push(`Фактический вес: ${plates.actualWeight} ${unitLabel}`);
              lines.push(`Отклонение: ${plates.deviation > 0 ? '+' : ''}${plates.deviation} ${unitLabel}`);
              if (plates.platesPerSide.length > 0) {
                lines.push('Блины на сторону:');
                plates.platesPerSide.forEach((p) => lines.push(`  ${p.plate} ${unitLabel} × ${p.count}`));
                lines.push(`Всего: ${plates.totalPlates} × 2 = ${ruCount(plates.totalPlates * 2, RU_PLATES)}`);
              }
              lines.push('');
              lines.push('Разминка:');
              warmup.forEach((w) => lines.push(`  Сет ${w.set}: ${w.weight} ${unitLabel} × ${w.reps}`));
              void copyOrShareText(lines.join('\n'), 'Калькулятор блинов — Отчёт');
            }}
            style={{
              minHeight: 44,
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid rgba(168,85,247,0.3)',
              background: 'rgba(168,85,247,0.08)',
              color: '#a855f7',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: 11,
            }}
          >
            📋 Экспорт
          </button>
        </div>
        {savedPresets.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {savedPresets.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: 6,
                  background: 'rgba(255,255,255,0.02)',
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.04)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (p.unit === 'metric' && unit !== 'metric') {
                      setUnit('metric');
                      setBarWeight(p.barWeight);
                      setTargetWeight(p.targetWeight);
                    } else if (p.unit === 'imperial' && unit !== 'imperial') {
                      setUnit('imperial');
                      setBarWeight(p.barWeight);
                      setTargetWeight(p.targetWeight);
                    } else {
                      setBarWeight(p.barWeight);
                      setTargetWeight(p.targetWeight);
                    }
                    if (p.plates) setCustomPlates(p.plates);
                    if (typeof p.collars === 'number') setCollars(p.collars);
                  }}
                  style={{
                    flex: 1,
                    textAlign: 'left',
                    background: 'transparent',
                    border: 'none',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  <strong style={{ color: ACCENT }}>{p.name}</strong>
                  <span style={{ color: '#fff', marginLeft: 6 }}>
                    {p.targetWeight} {p.unit === 'metric' ? 'кг' : 'фн'} · гриф {p.barWeight}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const arr = savedPresets.filter((x) => x.id !== p.id);
                    setSavedPresets(arr);
                    try {
                      localStorage.setItem('he_plate_presets', JSON.stringify(arr));
                    } catch {
                      /* ignore */
                    }
                  }}
                  style={{
                    padding: '2px 6px',
                    borderRadius: 4,
                    border: '1px solid rgba(239,68,68,0.2)',
                    background: 'rgba(239,68,68,0.08)',
                    color: '#ef4444',
                    cursor: 'pointer',
                    fontSize: 10,
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ fontSize: 10, color: DIM, marginTop: 12, lineHeight: 1.4 }}>
        Жадный алгоритм: блин большего номинала — первым (минимум числа блинов). Если отклонение &gt; 2 {unitLabel} —
        добавьте блины мелких номиналов (1.25 {unitLabel} или 2.5 {unitLabel}).
      </div>
      <GymProfileSheet
        open={gymOpen}
        onClose={() => setGymOpen(false)}
        onProfileChanged={(profile) => applyGymProfile(profile)}
      />
    </div>
  );
};

export default PlateCalcTab;
