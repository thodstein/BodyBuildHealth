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
import { useCombatI18n } from './combat-i18n';

type CombatL = (ru: string, en: string) => string;

const levelLabel = (level: CombatReadinessLevel, L: CombatL): string => {
  if (level === 'green') return L('зелёная', 'green');
  if (level === 'yellow') return L('жёлтая', 'yellow');
  return L('красная', 'red');
};

const DEFAULTS = { sleepHours: '8', soreness010: '0', energy010: '8', stress010: '0' };

const parseNumber = (v: string): number | null => {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const CombatReadinessCard: React.FC = () => {
  const { L } = useCombatI18n();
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
      setMsg(L('Заполните все поля', 'Fill in all fields'));
      return;
    }
    const record = saveCombatReadiness(draft);
    if (!record) {
      setMsg(L('Не удалось сохранить чек-ин', 'Failed to save check-in'));
      return;
    }
    setSaved(record);
    setMsg(
      L('✓ Чек-ин сохранён — применится при сборке плана', '✓ Check-in saved — it will apply when the plan is built'),
    );
  };

  const onClear = () => {
    clearCombatReadiness();
    setSaved(null);
    setMsg(
      L('Чек-ин очищен — план соберётся без коррекции', 'Check-in cleared — the plan will be built without adjustment'),
    );
  };

  return (
    <div data-cb="combat-readiness-card">
      <SectionCard
        icon="🎯"
        title={L('Готовность на сегодня', 'Readiness for today')}
        subtitle={L(
          'Сон/боль/энергия/стресс → объём, RIR и вес силовой части. Только на сегодня.',
          'Sleep/soreness/energy/stress → volume, RIR and strength-part load. Today only.',
        )}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
          <Field label={L('Сон, часов', 'Sleep, hours')}>
            <input
              type="number"
              aria-label={L('Сон, часов', 'Sleep, hours')}
              inputMode="decimal"
              min={0}
              max={14}
              step={0.5}
              value={sleepHours}
              onChange={(e) => setSleepHours(e.target.value)}
              style={INPUT}
            />
          </Field>
          <Field label={L('Боль 0–10', 'Soreness 0–10')}>
            <input
              type="number"
              aria-label={L('Боль 0–10', 'Soreness 0–10')}
              inputMode="numeric"
              min={0}
              max={10}
              step={1}
              value={soreness010}
              onChange={(e) => setSoreness010(e.target.value)}
              style={INPUT}
            />
          </Field>
          <Field label={L('Энергия 0–10', 'Energy 0–10')}>
            <input
              type="number"
              aria-label={L('Энергия 0–10', 'Energy 0–10')}
              inputMode="numeric"
              min={0}
              max={10}
              step={1}
              value={energy010}
              onChange={(e) => setEnergy010(e.target.value)}
              style={INPUT}
            />
          </Field>
          <Field label={L('Стресс 0–10', 'Stress 0–10')}>
            <input
              type="number"
              aria-label={L('Стресс 0–10', 'Stress 0–10')}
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
            {L('чек-ина на сегодня нет — вчерашний не действует', 'no check-in for today — yesterday’s does not apply')}
          </div>
        )}
        {saved && (
          <div data-cb="readiness-saved" style={HINT_SM}>
            {L(
              `Сохранён на сегодня: сон ${saved.sleepHours} ч · боль ${saved.soreness010}/10 · энергия ${saved.energy010}/10 · стресс ${saved.stress010}/10`,
              `Saved for today: sleep ${saved.sleepHours} h · soreness ${saved.soreness010}/10 · energy ${saved.energy010}/10 · stress ${saved.stress010}/10`,
            )}
          </div>
        )}

        {verdict && (
          <div data-cb="readiness-verdict" data-readiness-level={verdict.level}>
            <InfoBanner tone={verdict.level === 'green' ? 'ok' : 'warn'}>
              {L(
                `Готовность: ${levelLabel(verdict.level, L)} · ${verdict.score}/100`,
                `Readiness: ${levelLabel(verdict.level, L)} · ${verdict.score}/100`,
              )}
              <br />
              {L(
                `объём ×${verdict.volumeMultiplier} · RIR ${verdict.rirShift > 0 ? `+${verdict.rirShift}` : '0'} · вес ×${verdict.loadMultiplier}`,
                `volume ×${verdict.volumeMultiplier} · RIR ${verdict.rirShift > 0 ? `+${verdict.rirShift}` : '0'} · load ×${verdict.loadMultiplier}`,
              )}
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
            {L('💾 Сохранить чек-ин', '💾 Save check-in')}
          </button>
          <button
            type="button"
            onClick={onClear}
            style={{ ...BTN_GHOST, minHeight: 44, padding: '12px 16px', fontSize: 14 }}
          >
            {L('Очистить', 'Clear')}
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
