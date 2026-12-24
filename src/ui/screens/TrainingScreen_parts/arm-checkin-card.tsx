import React, { useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import { loadArmCheckins, saveArmCheckin } from '../../../engines/arm/arm-weekly-checkin.engine';
import { ArmNotice } from './arm-ui-states';

/**
 * Компактная карточка еженедельного чек-ина и готовности в ARM v2.
 * Данные сразу питают Closed-Loop и контроль боли локтей.
 * Без raw hex и запрещённых APK API.
 */
export function ArmCheckinCard(props: { week?: number; onSaved?: () => void; onToast?: (msg: string) => void }) {
  const [energy, setEnergy] = useState(7);
  const [elbowPain, setElbowPain] = useState(0);
  const [sleepHours, setSleepHours] = useState('7.5');
  const [weightKg, setWeightKg] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const consent = armConsentGranted();
  const count = React.useMemo(() => {
    try {
      return loadArmCheckins().length;
    } catch {
      return 0;
    }
  }, [msg]);

  const submit = () => {
    if (!consent) {
      setMsg('Включите согласие на health-данные в Арм-диагностике, чтобы сохранять чек-ины.');
      return;
    }
    const sl = Number(sleepHours.replace(',', '.'));
    const wt = weightKg.trim() ? Number(weightKg.replace(',', '.')) : undefined;
    const saved = saveArmCheckin({
      id: `arm-ci-${Date.now()}`,
      week: Math.max(1, Number(props.week) || 1),
      dateIso: localIsoDate(),
      energy010: Math.max(0, Math.min(10, energy)),
      elbowPain010: Math.max(0, Math.min(10, elbowPain)),
      ...(Number.isFinite(sl) && sl > 0 && sl <= 24 ? { sleepHours: sl } : {}),
      ...(wt != null && Number.isFinite(wt) && wt > 25 && wt < 250 ? { weightKg: wt } : {}),
    });
    if (saved.length > 0) {
      const m = `Чек-ин сохранён (нед ${props.week || 1}): энергия ${energy}/10, боль локтя ${elbowPain}/10.`;
      setMsg(m);
      props.onToast?.(m);
      props.onSaved?.();
    } else {
      setMsg('Не удалось сохранить чек-ин (проверьте согласие/Storage).');
    }
  };

  return (
    <div className="av2-card" data-arm="v2-checkin-card">
      <div className="av2-row av2-row-between">
        <h3 className="av2-card-title" style={{ margin: 0 }}>
          Чек-ин готовности · нед {props.week || 1}
        </h3>
        <span className="av2-sub">Записей: {count}</span>
      </div>
      <p className="av2-sub">Кормит замкнутый цикл и предупреждения по связкам.</p>
      <div className="av2-stack" style={{ marginTop: 8 }}>
        <div className="av2-field">
          <span className="av2-label">Энергия (0–10): {energy}</span>
          <div className="av2-row">
            {[2, 4, 6, 7, 8, 9, 10].map((v) => (
              <button
                key={v}
                type="button"
                className="av2-chip"
                aria-pressed={energy === v}
                onClick={() => setEnergy(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div className="av2-field">
          <span className="av2-label">Боль локтя / связок (0–10): {elbowPain}</span>
          <div className="av2-row">
            {[0, 1, 2, 3, 4, 6, 8].map((v) => (
              <button
                key={v}
                type="button"
                className="av2-chip"
                aria-pressed={elbowPain === v}
                onClick={() => setElbowPain(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div className="av2-grid2">
          <label className="av2-field">
            <span className="av2-label">Сон, ч</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={sleepHours}
              onChange={(e) => setSleepHours(e.target.value)}
              aria-label="Сон часов"
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Вес тела, кг</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="необязательно"
              aria-label="Вес тела чек-ин"
            />
          </label>
        </div>
        <div className="av2-row">
          <button type="button" className="av2-btn av2-btn-primary" onClick={submit}>
            Сохранить чек-ин
          </button>
        </div>
        {msg ? <ArmNotice tone={consent ? 'ok' : 'warn'}>{msg}</ArmNotice> : null}
      </div>
    </div>
  );
}
