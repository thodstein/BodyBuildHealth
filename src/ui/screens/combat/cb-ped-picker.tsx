/**
 * cb-ped-picker.tsx — C-P1-2: управляемый ПЕД-контекст конструктора единоборств.
 *
 * Только пользовательский ввод для планировочного контекста объёма (классы,
 * дозы как данные пользователя, фаза). Планировщик не назначает дозы и ПКТ,
 * не даёт мг-рекомендаций и не заменяет врача. Гейт 18+ — зеркало гейта
 * движка: до 18 лет контролы заблокированы.
 */
import React from 'react';
import { ACCENT, BTN_SMALL, ChipToggle, HINT_SM, INPUT, TEXT_1, TEXT_2 } from './CombatUI';

export type CbPedPhase = 'on' | 'cruise' | 'pct' | 'off';

interface PedClassDef {
  id: 'aas' | 'gh' | 'insulin' | 'mgf' | 'igf1';
  label: string;
  unit: string;
}

/** Ключи доз — ровно те, что читает adaptForPEDsCombat. */
const PED_CLASSES: PedClassDef[] = [
  { id: 'aas', label: 'ААС', unit: 'мг' },
  { id: 'gh', label: 'ГР', unit: 'IU' },
  { id: 'insulin', label: 'Инсулин', unit: 'IU' },
  { id: 'mgf', label: 'MGF', unit: 'ед.' },
  { id: 'igf1', label: 'IGF-1', unit: 'ед.' },
];

const PED_PHASES: { id: CbPedPhase; label: string }[] = [
  { id: 'on', label: 'На курсе' },
  { id: 'cruise', label: 'Круиз' },
  { id: 'pct', label: 'ПКТ' },
  { id: 'off', label: 'Вне курса' },
];

export interface CbPedPickerProps {
  classes: string[];
  doses: Record<string, number>;
  phase: CbPedPhase;
  age: number;
  sex: 'male' | 'female';
  onChangeClasses: (classes: string[]) => void;
  onChangeDose: (cls: string, value: number) => void;
  onChangePhase: (phase: CbPedPhase) => void;
  /** Полная очистка ПЕД-контекста (классы, дозы, фаза) — доступна и до 18 лет. */
  onClear?: () => void;
}

export const CbPedPicker: React.FC<CbPedPickerProps> = ({
  classes,
  doses,
  phase,
  age,
  sex,
  onChangeClasses,
  onChangeDose,
  onChangePhase,
  onClear,
}) => {
  const underage = Number(age) < 18;
  const selected = Array.isArray(classes) ? classes : [];
  const hasContext = selected.length > 0 || Object.values(doses || {}).some((v) => Number(v) > 0) || phase !== 'on';

  const toggleClass = (id: string) => {
    if (underage) return;
    if (selected.includes(id)) {
      onChangeClasses(selected.filter((c) => c !== id));
      // Снятый класс не должен оставлять «висящую» дозу в состоянии.
      onChangeDose(id, 0);
    } else onChangeClasses([...selected, id]);
  };

  const handleClear = () => {
    if (onClear) {
      onClear();
      return;
    }
    onChangeClasses([]);
    const keys = new Set([...selected, ...Object.keys(doses || {})]);
    for (const k of keys) onChangeDose(k, 0);
    if (phase !== 'on') onChangePhase('on');
  };

  return (
    <section
      className="cb-ped-picker"
      data-cb="ped-picker"
      aria-label="ПЕД-контекст: классы и фаза"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '12px 14px',
        borderRadius: 'var(--ath-radius, 14px)',
        background: 'rgba(167,139,250,0.06)',
        border: '1px solid rgba(167,139,250,0.18)',
        borderLeft: `4px solid ${ACCENT}`,
        fontSize: 12,
        color: TEXT_1,
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>💊 ПЕД-контекст: классы и фаза</div>

      {underage && (
        <div
          className="cb-ped-warning"
          role="note"
          style={{
            fontSize: 11,
            lineHeight: 1.5,
            color: 'var(--warning, #ffa502)',
            background: 'rgba(245,158,11,0.10)',
            border: '1px solid rgba(245,158,11,0.26)',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            padding: '8px 10px',
          }}
        >
          ⚠ PED-контекст недоступен до 18 лет — гейт движка; вопросы — к врачу
        </div>
      )}

      {sex === 'female' && (
        <div
          className="cb-ped-warning"
          role="note"
          style={{
            fontSize: 11,
            lineHeight: 1.5,
            color: 'var(--warning, #ffa502)',
            background: 'rgba(245,158,11,0.10)',
            border: '1px solid rgba(245,158,11,0.26)',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            padding: '8px 10px',
          }}
        >
          ⚠ Женский ПЕД-контекст: риски и наблюдение врача; планировщик не назначает схемы
        </div>
      )}

      <div style={{ ...HINT_SM, color: TEXT_2, fontWeight: 700 }}>Классы</div>
      <div
        className="cb-ped-classes"
        role="group"
        aria-label="Классы ПЕД-контекста"
        style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}
      >
        {PED_CLASSES.map((cls) => (
          <ChipToggle
            key={cls.id}
            active={selected.includes(cls.id)}
            disabled={underage}
            onClick={() => toggleClass(cls.id)}
          >
            {cls.label}
          </ChipToggle>
        ))}
      </div>

      {!underage &&
        PED_CLASSES.filter((cls) => selected.includes(cls.id)).map((cls) => {
          const raw = Number(doses?.[cls.id]);
          const value = Number.isFinite(raw) && raw > 0 ? String(raw) : '';
          return (
            <div key={cls.id} className="cb-ped-dose-row">
              <span style={{ fontSize: 11, color: TEXT_2, fontWeight: 700 }}>
                Доза · {cls.label}, {cls.unit}
              </span>
              <input
                className="cb-ped-dose-input"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                disabled={underage}
                aria-label={`Доза ${cls.label} (${cls.unit})`}
                placeholder="0"
                value={value}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onChangeDose(cls.id, Number.isFinite(v) && v > 0 ? v : 0);
                }}
                style={{ ...INPUT, minHeight: 44, fontSize: 16, width: 120 }}
              />
              {value === '' && (
                <span className="cb-ped-dose-hint" style={{ ...HINT_SM, color: TEXT_2, fontSize: 11, lineHeight: 1.4 }}>
                  без дозы класс не влияет на объём — планировщик не подставляет дозу
                </span>
              )}
            </div>
          );
        })}

      <div style={{ ...HINT_SM, color: TEXT_2, fontWeight: 700 }}>Фаза</div>
      <div
        className="cb-ped-phase"
        role="group"
        aria-label="Фаза ПЕД-контекста"
        style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}
      >
        {PED_PHASES.map((p) => (
          <ChipToggle
            key={p.id}
            active={phase === p.id}
            disabled={underage}
            onClick={() => {
              if (!underage) onChangePhase(p.id);
            }}
          >
            {p.label}
          </ChipToggle>
        ))}
      </div>

      {hasContext && (
        <button
          type="button"
          className="cb-ped-clear"
          data-cb="ped-clear"
          onClick={handleClear}
          style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, fontSize: 12 }}
        >
          Очистить ПЕД-контекст
        </button>
      )}

      <div className="cb-ped-disclaimer" style={HINT_SM}>
        Планировщик не назначает дозы и ПКТ; введённые дозы — ваши данные только для контекста объёма (не медицинская
        рекомендация). Вопросы здоровья, анализов и антидопинговых правил — к врачу.
      </div>
    </section>
  );
};

export default CbPedPicker;
