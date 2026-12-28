/**
 * ArmGripCard.tsx — карточка хвата (Rolling Thunder / Pinch / Side / Back).
 * Редизайн на arm-design-system; логика и строки 1-в-1.
 */
import React, { useEffect, useRef, useState } from 'react';
import { diagnoseArmWeakPoint } from '../../../engines/arm/arm-weakpoint.engine';
import { gripVolumeFor } from '../../../engines/arm/arm-grip.engine';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import {
  seedArmFieldsFromMeasurements,
  syncHubFieldsToArmMeasurements,
} from '../../../engines/arm/arm-measurements-bridge';
import { ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { ruCount, RU_MUSCLES } from '../../../engines/ru-plural';
import { AdCard, AdGrid, AdField, AdBtn, AdSec } from './arm-design-system';
import { armL, useArmLang, type ArmLang } from '../../../data/arm-i18n';

function muscleCount(n: number, locale: ArmLang): string {
  if (locale === 'ru') return ruCount(n, RU_MUSCLES);
  if (locale === 'es') return `${n} ${n === 1 ? 'músculo' : 'músculos'}`;
  return `${n} ${n === 1 ? 'muscle' : 'muscles'}`;
}

/** Аудит 2026-11: карточка размонтируется при уходе с шага (ArmAutoConstructor — чужая зона),
 *  поэтому ввод переживает ремаунт через localStorage. Чтение и запись — только с согласием
 *  на хранение замеров; очищенное поле сохраняется пустым (не воскресает старый замер). */
const GRIP_KEY = 'he_arm_grip_card_v1';
type GripValues = { rt: string; pinch: string; side: string; back: string };
const EMPTY_GRIP: GripValues = { rt: '', pinch: '', side: '', back: '' };
function loadGripValues(): GripValues {
  try {
    if (typeof localStorage === 'undefined') return EMPTY_GRIP;
    if (!armConsentGranted()) return EMPTY_GRIP;
    const raw = localStorage.getItem(GRIP_KEY);
    // ARM-R15: если карточка ещё не сохранялась, пустые поля берём из единого профиля замеров;
    // сохранённые (включая намеренно очищенные) значения не перетираются.
    if (!raw) {
      const seeded = seedArmFieldsFromMeasurements(EMPTY_GRIP as Record<string, any>);
      return { rt: seeded.rt || '', pinch: seeded.pinch || '', side: seeded.side || '', back: seeded.back || '' };
    }
    const j = JSON.parse(raw || '{}');
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    return { rt: str(j?.rt), pinch: str(j?.pinch), side: str(j?.side), back: str(j?.back) };
  } catch {
    return EMPTY_GRIP;
  }
}

/** Единый writer: все поля, включая пустые (очистка поля не воскрешает старый замер). */
function saveGripValues(values: GripValues): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    if (!armConsentGranted()) return false;
    let prev: any = {};
    try {
      const raw = localStorage.getItem(GRIP_KEY);
      prev = raw ? JSON.parse(raw) : {};
    } catch {
      prev = {};
    }
    localStorage.setItem(
      GRIP_KEY,
      JSON.stringify({ rt: values.rt, pinch: values.pinch, side: values.side, back: values.back }),
    );
    // ARM-R15: RT/Side/Back синхронизируются с единым профилем замеров (pinch здесь — секунды, не кг);
    // очищенное пользователем поле удаляется из профиля и не воскресает.
    syncHubFieldsToArmMeasurements(
      { rt: values.rt, side: values.side, back: values.back },
      {
        previous: {
          rt: typeof prev?.rt === 'string' ? prev.rt : '',
          side: typeof prev?.side === 'string' ? prev.side : '',
          back: typeof prev?.back === 'string' ? prev.back : '',
        },
      },
    );
    return true;
  } catch {
    return false;
  }
}

export function ArmGripCard({
  onApplyWeak,
  onSaveError,
}: {
  onApplyWeak?: (weak: string[]) => void;
  onSaveError?: () => void;
}) {
  const locale = useArmLang();
  const [vals, setVals] = useState<GripValues>(loadGripValues);
  const { rt, pinch, side, back } = vals;
  const valsRef = useRef(vals);
  const dirtyRef = useRef(false);
  const onSaveErrorRef = useRef(onSaveError);
  onSaveErrorRef.current = onSaveError;
  const setField = (k: keyof GripValues) => (e: React.ChangeEvent<HTMLInputElement>) => {
    dirtyRef.current = true;
    setVals((v) => ({ ...v, [k]: e.target.value }));
  };

  useEffect(() => {
    valsRef.current = vals;
    if (!dirtyRef.current) return;
    const t = setTimeout(() => {
      if (saveGripValues(valsRef.current)) dirtyRef.current = false;
      else if (armConsentGranted()) onSaveErrorRef.current?.();
    }, 400);
    return () => clearTimeout(t);
  }, [vals.rt, vals.pinch, vals.side, vals.back]);

  // P2: уход со шага раньше 400 мс не теряет правку — синхронный flush на unmount.
  useEffect(
    () => () => {
      if (!dirtyRef.current) return;
      if (saveGripValues(valsRef.current)) dirtyRef.current = false;
      else if (armConsentGranted()) onSaveErrorRef.current?.();
    },
    [],
  );

  const rtKg = parseFloat(rt);
  const pinchSec = parseFloat(pinch);
  const sideKg = parseFloat(side);
  const backKg = parseFloat(back);

  const diag = diagnoseArmWeakPoint({
    weakTest: {
      gripSupportMaxKg: Number.isFinite(rtKg) ? rtKg : undefined,
      pinchHoldSec: Number.isFinite(pinchSec) ? pinchSec : undefined,
      sidePressureFails: Number.isFinite(sideKg) ? sideKg < 30 : undefined,
      backPressureFails: Number.isFinite(backKg) ? backKg < 40 : undefined,
    },
  });

  const volRT = gripVolumeFor('rolling_thunder', 'intermediate');
  const volAxle = gripVolumeFor('apollon_axle', 'intermediate');

  const apply = () => {
    if (onApplyWeak) onApplyWeak(diag.weakMuscles.slice(0, 2));
  };

  return (
    <div className="train-armgrip ath-scope" data-arm="grip-card">
      <AdCard>
        <div className="ad-sec-t">{armL('✊ Хват — диагностика')}</div>
        <p className="ad-muted">
          {armL(
            'Введи максимумы — увидишь слабые зоны хвата. Support (RT) · pinch · crush — объёмы и PRO-гейты подтянутся сами.',
          )}
        </p>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Rolling Thunder (кг)')}>
            <input value={rt} onChange={setField('rt')} placeholder="60" inputMode="decimal" />
          </AdField>
          <AdField label={armL('Pinch hold (с)')}>
            <input value={pinch} onChange={setField('pinch')} placeholder="15" inputMode="decimal" />
          </AdField>
          <AdField label={armL('Side кг (блок)')}>
            <input value={side} onChange={setField('side')} placeholder="30" inputMode="decimal" />
          </AdField>
          <AdField label={armL('Back кг (тяга)')}>
            <input value={back} onChange={setField('back')} placeholder="50" inputMode="decimal" />
          </AdField>
        </AdGrid>
        <p className="ad-muted">
          {armL('Рекоменд объём: RT')} {volRT.sets}×{armL(volRT.reps)} · Axle {volAxle.sets}×{armL(volAxle.reps)}{' '}
          {armL('· Pinch/Side/Back — см. PRO-гейты (4 слоя)')}
        </p>
        {diag.priorities.length > 0 ? (
          <AdSec title={armL('🎯 Найденные зоны')} collapsible summary={muscleCount(diag.priorities.length, locale)}>
            <div className="ad-list" data-arm="grip-results">
              {diag.priorities.map((p, i) => (
                <div key={i} className="ad-sec ad-bio" data-valid="warn" data-arm="grip-result">
                  <div className="ad-row">
                    <span>
                      <b>{armL(ARM_MUSCLE_RU[p.muscle] || p.muscle)}</b>
                    </span>
                    <span className="ad-tag ad-angle">
                      {armL('приоритет')} {i + 1}
                    </span>
                  </div>
                  <div className="ad-muted">— {armL(p.reason)}</div>
                </div>
              ))}
              <AdBtn variant="primary" block onClick={apply}>
                {armL('➕ В слабые зоны')}
              </AdBtn>
            </div>
          </AdSec>
        ) : (
          <div className="ad-muted">{armL('Введи данные для диагностики.')}</div>
        )}
      </AdCard>
    </div>
  );
}
