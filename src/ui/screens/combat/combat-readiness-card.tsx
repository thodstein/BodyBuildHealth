/**
 * combat-readiness-card.tsx — G3: компактная карточка утреннего чек-ина
 * готовности в конструкторе единоборств.
 *
 * Карточка пишет чек-ин только на СЕГОДНЯ (`he_combat_readiness_v1`) и честно
 * показывает, что вчерашний чек-ин не действует. Сборка плана читает storage
 * в момент клика, поэтому карточке не нужно пробрасывать состояние наверх.
 * Нативные контролы: обычные number-input + кнопки ≥44 px, без <select>.
 */
import React from 'react';
import { localIsoDate } from '../../../core/local-date';
import {
  clearCombatReadiness,
  evaluateCombatReadiness,
  readCombatReadiness,
  saveCombatReadiness,
  type CombatReadinessCheckin,
  type CombatReadinessLevel,
} from '../../../engines/combat/combat-readiness.engine';
import { SectionCard, Field, InfoBanner, BTN_PRIMARY, BTN_GHOST, INPUT, HINT_SM } from './CombatUI';

const LEVEL_RU: Record<CombatReadinessLevel, string> = {
  green: 'зелёная',
  yellow: 'жёлтая',
  red: 'красная',
};

const DEFAULTS = { sleepHours: '8', soreness010: '0', energy010: '8', stress010: '0' };

const parseNumber = (v: string): number | null => {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const CombatReadinessCard: React.FC = () => {
  const [sleepHours, setSleepHours] = React.useState(DEFAULTS.sleepHours);
  const [soreness010, setSoreness010] = React.useState(DEFAULTS.soreness010);
  const [energy010, setEnergy010] = React.useState(DEFAULTS.energy010);
  const [stress010, setStress010] = React.useState(DEFAULTS.stress010);
  const [saved, setSaved] = React.useState<CombatReadinessCheckin | null>(null);
  const [msg, setMsg] = React.useState('');

  // Дата-гейт: readCombatReadiness сам вернёт null для вчерашнего/битого чек-ина.
  React.useEffect(() => {
    const today = readCombatReadiness();
    if (!today) return;
    setSaved(today);
    setSleepHours(String(today.sleepHours));
    setSoreness010(String(today.soreness010));
    setEnergy010(String(today.energy010));
    setStress010(String(today.stress010));
  }, []);

  const draft = React.useMemo<CombatReadinessCheckin | null>(() => {
    const sleep = parseNumber(sleepHours);
    const soreness = parseNumber(soreness010);
    const energy = parseNumber(energy010);
    const stress = parseNumber(stress010);
    if (sleep == null || soreness == null || energy == null || stress == null) return null;
    return { date: localIsoDate(), sleepHours: sleep, soreness010: soreness, energy010: energy, stress010: stress };
  }, [sleepHours, soreness010, energy010, stress010]);

  const verdict = React.useMemo(() => (draft ? evaluateCombatReadiness(draft) : null), [draft]);

  const onSave = () => {
    if (!draft) {
      setMsg('Заполните все поля');
      return;
    }
    const record = saveCombatReadiness(draft);
    if (!record) {
      setMsg('Не удалось сохранить чек-ин');
      return;
    }
    setSaved(record);
    setMsg('✓ Чек-ин сохранён — применится при сборке плана');
  };

  const onClear = () => {
    clearCombatReadiness();
    setSaved(null);
    setMsg('Чек-ин очищен — план соберётся без коррекции');
  };

  return (
    <div data-cb="combat-readiness-card">
      <SectionCard
        icon="🎯"
        title="Готовность на сегодня"
        subtitle="Сон/боль/энергия/стресс → объём, RIR и вес силовой части. Только на сегодня."
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
          <Field label="Сон, часов">
            <input
              type="number"
              aria-label="Сон, часов"
              inputMode="decimal"
              min={0}
              max={14}
              step={0.5}
              value={sleepHours}
              onChange={(e) => setSleepHours(e.target.value)}
              style={INPUT}
            />
          </Field>
          <Field label="Боль 0–10">
            <input
              type="number"
              aria-label="Боль 0–10"
              inputMode="numeric"
              min={0}
              max={10}
              step={1}
              value={soreness010}
              onChange={(e) => setSoreness010(e.target.value)}
              style={INPUT}
            />
          </Field>
          <Field label="Энергия 0–10">
            <input
              type="number"
              aria-label="Энергия 0–10"
              inputMode="numeric"
              min={0}
              max={10}
              step={1}
              value={energy010}
              onChange={(e) => setEnergy010(e.target.value)}
              style={INPUT}
            />
          </Field>
          <Field label="Стресс 0–10">
            <input
              type="number"
              aria-label="Стресс 0–10"
              inputMode="numeric"
              min={0}
              max={10}
              step={1}
              value={stress010}
              onChange={(e) => setStress010(e.target.value)}
              style={INPUT}
            />
          </Field>
        </div>

        {!saved && (
          <div data-cb="readiness-stale" style={HINT_SM}>
            чек-ина на сегодня нет — вчерашний не действует
          </div>
        )}
        {saved && (
          <div data-cb="readiness-saved" style={HINT_SM}>
            Сохранён на сегодня: сон {saved.sleepHours} ч · боль {saved.soreness010}/10 · энергия {saved.energy010}/10 ·
            стресс {saved.stress010}/10
          </div>
        )}

        {verdict && (
          <div data-cb="readiness-verdict" data-readiness-level={verdict.level}>
            <InfoBanner tone={verdict.level === 'green' ? 'ok' : 'warn'}>
              Готовность: {LEVEL_RU[verdict.level]} · {verdict.score}/100
              <br />
              объём ×{verdict.volumeMultiplier} · RIR {verdict.rirShift > 0 ? `+${verdict.rirShift}` : '0'} · вес ×
              {verdict.loadMultiplier}
            </InfoBanner>
            {verdict.reasons.length > 0 && (
              <ul style={{ ...HINT_SM, margin: '6px 0 0', paddingLeft: 18 }}>
                {verdict.reasons.map((reason, i) => (
                  <li key={i}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onSave}
            style={{ ...BTN_PRIMARY, minHeight: 44, padding: '12px 16px', fontSize: 14 }}
          >
            💾 Сохранить чек-ин
          </button>
          <button
            type="button"
            onClick={onClear}
            style={{ ...BTN_GHOST, minHeight: 44, padding: '12px 16px', fontSize: 14 }}
          >
            Очистить
          </button>
        </div>
        {msg && (
          <div role="status" style={HINT_SM}>
            {msg}
          </div>
        )}
      </SectionCard>
    </div>
  );
};
