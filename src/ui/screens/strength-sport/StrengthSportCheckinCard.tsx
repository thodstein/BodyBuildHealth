/**
 * StrengthSportCheckinCard.tsx — карточка «Чек-ин недели» шага «Качество»
 * (вынесено из StrengthSportConstructor.tsx без изменения разметки).
 */
import React from 'react';
import {
  scoreCheckin,
  pushCheckin,
  loadCheckins,
  saveCheckins,
  type SsCheckin,
} from '../../../engines/strength-sport/strength-sport-planner-pro.engine';
import { CHECKIN_LABEL_RU } from './strength-sport-constructor-helpers';
import { BTN_SMALL, Field, Highlight, InfoBanner, SectionCard } from './StrengthUI';

export type StrengthSportCheckinCardProps = {
  checkin: SsCheckin;
  setCheckin: React.Dispatch<React.SetStateAction<SsCheckin>>;
  setAutoDeload: React.Dispatch<React.SetStateAction<boolean>>;
  setMsg: (s: string) => void;
  clearMsgLater: (ms: number) => void;
};

export const StrengthSportCheckinCard: React.FC<StrengthSportCheckinCardProps> = ({
  checkin,
  setCheckin,
  setAutoDeload,
  setMsg,
  clearMsgLater,
}) => {
  return (
    <SectionCard
      icon="📋"
      title="Чек-ин недели"
      subtitle="Усталость · хват · спина · сон · аппетит (MyStrengthBook)"
      collapsible
      defaultOpen={false}
      summary={(() => {
        try {
          const s = scoreCheckin(checkin);
          return `${s.score}/5${s.suggestDeload ? ' · делод?' : ''}`;
        } catch {
          return '';
        }
      })()}
    >
      {
        (['eventFatigue', 'grip', 'back', 'sleep', 'appetite'] as const).map((k) => (
          <Field key={k} label={CHECKIN_LABEL_RU[k]} hint={`${checkin[k]}/5`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="range"
                aria-label={CHECKIN_LABEL_RU[k]}
                min={1}
                max={5}
                step={1}
                value={checkin[k]}
                onChange={(e) => setCheckin((s) => ({ ...s, [k]: Number(e.target.value) }))}
                style={{ flex: 1 }}
              />
              <Highlight color={checkin[k] <= 2 ? '#ff3b30' : checkin[k] <= 3 ? '#ff9f0a' : '#30d158'}>
                {checkin[k]}
              </Highlight>
            </div>
          </Field>
        )) as any
      }
      {(() => {
        try {
          const s = scoreCheckin(checkin);
          return s.suggestDeload ? (
            <InfoBanner tone="warn">
              Скор {s.score}/5 — делоды 4/7/11 включатся на следующей сборке (сохрани чек-ин){' '}
              <button
                type="button"
                onClick={() => {
                  setAutoDeload(true);
                  setMsg('✦ Делоды 4/7/11 включены');
                  clearMsgLater(2200);
                }}
                style={{ ...BTN_SMALL, marginLeft: 6 }}
              >
                Включить сейчас
              </button>
            </InfoBanner>
          ) : (
            <InfoBanner tone="info">Скор {s.score}/5 — восстановление в норме.</InfoBanner>
          );
        } catch {
          return null;
        }
      })()}
      <button
        type="button"
        onClick={() => {
          let ok = false;
          try {
            ok = saveCheckins(pushCheckin(loadCheckins(), checkin));
          } catch {
            ok = false;
          }
          if (ok) {
            setMsg('✦ Чек-ин сохранён');
            clearMsgLater(1800);
          } else {
            setMsg('⚠ Чек-ин не сохранён (квота/приватный режим)');
            clearMsgLater(3200);
          }
        }}
        style={{ ...BTN_SMALL, minHeight: 44 }}
      >
        💾 Сохранить чек-ин
      </button>
    </SectionCard>
  );
};
