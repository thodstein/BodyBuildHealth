/**
 * cb-gym-inventory.tsx — G8: инвентарь зала в конструкторе единоборств.
 *
 * Карточка не считает вес сама: она только собирает «что физически есть в зале»
 * (гриф, пары блинов, гантели, гири, резинки), сохраняет в localStorage и отдаёт
 * родителю, чтобы следующая сборка передала инвентарь в движок. Пустые поля не
 * подставляют значения по умолчанию — пустой инвентарь = прежний снап по снаряду.
 *
 * 44px min-height у полей/кнопок — требование APK-слоя (native-safe tap target).
 */
import React from 'react';
import {
  clearCombatInventory,
  formatCombatPlatePairs,
  formatCombatWeightList,
  parseCombatPlatePairsText,
  parseCombatWeightListText,
  saveCombatInventory,
  type CombatInventory,
} from '../../../engines/combat/combat-inventory';
import { SectionCard, Field, Divider, INPUT, BTN_PRIMARY, BTN_GHOST, HINT_SM, ACCENT } from './CombatUI';

/** Для конструктора: снимок сохранённого инвентаря при первом рендере. */
export { loadCombatInventory } from '../../../engines/combat/combat-inventory';
export type { CombatInventory } from '../../../engines/combat/combat-inventory';

const SAFE_INPUT: React.CSSProperties = {
  ...INPUT,
  minHeight: 44,
  padding: '10px 12px',
  fontSize: 15,
};

const SAFE_BTN: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 16px',
  fontSize: 14,
  borderRadius: 'var(--ath-radius-sm, 10px)',
};

/** «20» / «20,5» → число; пусто/мусор → undefined (не 0). */
function textNumber(text: string): number | undefined {
  const t = text.trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

function describeSaved(inv: CombatInventory | null): string {
  if (!inv) return 'Инвентарь не задан — прежний шаг снаряда';
  const parts: string[] = [];
  if (inv.barWeight != null) parts.push(`гриф ${inv.barWeight} кг`);
  const plates = inv.platePairs ? Object.keys(inv.platePairs).length : 0;
  if (plates) parts.push(`блины: ${plates} вид.`);
  if (inv.dbSteps?.length) parts.push(`гантели: ${inv.dbSteps.length} вес.`);
  if (inv.kbWeights?.length) parts.push(`гири: ${inv.kbWeights.join('/')} кг`);
  if (inv.bands?.length) parts.push(`резинки: ${inv.bands.length}`);
  return parts.length ? `Сохранено: ${parts.join(' · ')}` : 'Инвентарь не задан — прежний шаг снаряда';
}

export const CbGymInventory: React.FC<{
  value: CombatInventory | null;
  onChange: (inv: CombatInventory | null) => void;
}> = ({ value, onChange }) => {
  const [barText, setBarText] = React.useState(() => (value?.barWeight != null ? String(value.barWeight) : ''));
  const [platesText, setPlatesText] = React.useState(() => formatCombatPlatePairs(value?.platePairs));
  const [dbText, setDbText] = React.useState(() => formatCombatWeightList(value?.dbSteps));
  const [kbText, setKbText] = React.useState(() => formatCombatWeightList(value?.kbWeights));
  const [bandsText, setBandsText] = React.useState(() => formatCombatWeightList(value?.bands));
  const [status, setStatus] = React.useState(() => describeSaved(value));
  const mountedRef = React.useRef(false);

  const draftInventory = (): CombatInventory => ({
    barWeight: textNumber(barText),
    platePairs: parseCombatPlatePairsText(platesText) ?? undefined,
    dbSteps: parseCombatWeightListText(dbText) ?? undefined,
    kbWeights: parseCombatWeightListText(kbText) ?? undefined,
    bands: parseCombatWeightListText(bandsText) ?? undefined,
  });

  // P3: введённый инвентарь применяется сразу (без «забыл нажать Сохранить»):
  // иначе сборка шла со старым значением, а карточка показывала новый ввод.
  React.useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const saved = saveCombatInventory(draftInventory());
    onChange(saved);
    setStatus(describeSaved(saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barText, platesText, dbText, kbText, bandsText]);

  const save = () => {
    const saved = saveCombatInventory(draftInventory());
    onChange(saved);
    setStatus(describeSaved(saved));
  };

  const clear = () => {
    clearCombatInventory();
    onChange(null);
    setBarText('');
    setPlatesText('');
    setDbText('');
    setKbText('');
    setBandsText('');
    setStatus(describeSaved(null));
  };

  return (
    <SectionCard
      id="cb-gym-inventory"
      icon="🏋️"
      title="Инвентарь зала"
      subtitle="Реальные веса вашего зала — чтобы снап не выдавал недостижимый вес"
    >
      <div data-cb-gym-inventory style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Field label="Вес грифа, кг" hint="Пусто — без грифа блины не применяются, шаг 2,5 кг">
          <input
            aria-label="Вес грифа"
            inputMode="decimal"
            placeholder="напр. 20"
            value={barText}
            onChange={(e) => setBarText(e.target.value)}
            style={SAFE_INPUT}
          />
        </Field>
        <Field label="Блины: пары" hint="формат 25:1, 20:1, 15:1 — вес : число пар">
          <input
            aria-label="Пары блинов"
            inputMode="text"
            placeholder="напр. 25:1, 20:1, 15:1"
            value={platesText}
            onChange={(e) => setPlatesText(e.target.value)}
            style={SAFE_INPUT}
          />
        </Field>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <Field label="Гантели: доступные веса" hint="через запятую; пусто — шаг 2 кг">
          <input
            aria-label="Доступные гантели"
            inputMode="text"
            placeholder="напр. 10, 12, 14, 16"
            value={dbText}
            onChange={(e) => setDbText(e.target.value)}
            style={SAFE_INPUT}
          />
        </Field>
        <Field label="Гири, кг" hint="через запятую; пусто — 8/16/24/32">
          <input
            aria-label="Гири"
            inputMode="text"
            placeholder="напр. 10, 14, 18, 22"
            value={kbText}
            onChange={(e) => setKbText(e.target.value)}
            style={SAFE_INPUT}
          />
        </Field>
        <Field label="Резинки" hint="справка: вес на резинках в кг не округляется">
          <input
            aria-label="Резинки"
            inputMode="text"
            placeholder="напр. 1, 2, 3"
            value={bandsText}
            onChange={(e) => setBandsText(e.target.value)}
            style={SAFE_INPUT}
          />
        </Field>
      </div>
      <Divider />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          onClick={save}
          className="cb-gym-save"
          style={{ ...BTN_PRIMARY, ...SAFE_BTN, flex: '1 1 160px' }}
        >
          Сохранить инвентарь
        </button>
        <button
          type="button"
          onClick={clear}
          className="cb-gym-clear"
          style={{ ...BTN_GHOST, ...SAFE_BTN, flex: '0 1 auto' }}
        >
          Сбросить
        </button>
      </div>
      <div data-cb-gym-status style={{ ...HINT_SM, marginTop: 6 }}>
        {status}
      </div>
      <div style={{ ...HINT_SM, marginTop: 4, color: ACCENT }}>
        Это инвентарь зала: влияет на шаг веса, не медицинская норма.
      </div>
    </SectionCard>
  );
};
