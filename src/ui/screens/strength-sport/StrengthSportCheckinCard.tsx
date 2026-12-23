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
import { useSsT } from './strength-sport-i18n';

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
  const { L } = useSsT();
  return (
    <SectionCard
      icon="📋"
      title={L('Чек-ин недели')}
      subtitle={L('Усталость · хват · спина · сон · аппетит (MyStrengthBook)')}
      collapsible
      defaultOpen={false}
      summary={(() => {
        try {
          const s = scoreCheckin(checkin);
          return L(
            `${s.score}/5${s.suggestDeload ? ' · делод?' : ''}`,
            `${s.score}/5${s.suggestDeload ? ' · deload?' : ''}`,
          );
        } catch {
          return '';
        }
      })()}
    >
      {
        (['eventFatigue', 'grip', 'back', 'sleep', 'appetite'] as const).map((k) => (
          <Field key={k} label={L(CHECKIN_LABEL_RU[k])} hint={`${checkin[k]}/5`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="range"
                aria-label={L(CHECKIN_LABEL_RU[k])}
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
              {L(
                `Скор ${s.score}/5 — делоды 4/7/11 включатся на следующей сборке (сохрани чек-ин)`,
                `Score ${s.score}/5 — deloads 4/7/11 will turn on at the next build (save the check-in)`,
              )}{' '}
              <button
                type="button"
                onClick={() => {
                  setAutoDeload(true);
                  setMsg(L('✦ Делоды 4/7/11 включены'));
                  clearMsgLater(2200);
                }}
                style={{ ...BTN_SMALL, marginLeft: 6 }}
              >
                {L('Включить сейчас')}
              </button>
            </InfoBanner>
          ) : (
            <InfoBanner tone="info">
              {L(`Скор ${s.score}/5 — восстановление в норме.`, `Score ${s.score}/5 — recovery is normal.`)}
            </InfoBanner>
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
            setMsg(L('✦ Чек-ин сохранён'));
            clearMsgLater(1800);
          } else {
            setMsg(L('⚠ Чек-ин не сохранён (квота/приватный режим)'));
            clearMsgLater(3200);
          }
        }}
        style={{ ...BTN_SMALL, minHeight: 44 }}
      >
        {L('💾 Сохранить чек-ин')}
      </button>
    </SectionCard>
  );
};
