/**
 * StrengthSportOutsideStep.tsx — шаг «Вне зала» конструктора ТА/стронг
 * (вынесено из StrengthSportConstructor.tsx без изменения разметки).
 */
import React from 'react';
import type { OutsideLoad, OutsideLoadMetrics } from '../../../engines/outside-load.engine';
import { BbRowSwitch } from '../TrainingScreen_parts/training-ui';
import { Field, GroupHeading, Highlight, InfoBanner, SectionCard, TEXT_2, ZONE_RU, ruLabel } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export type StrengthSportOutsideStepProps = {
  outsideEnabled: boolean;
  setOutsideEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  outside: OutsideLoad | null;
  setOutside: React.Dispatch<React.SetStateAction<OutsideLoad | null>>;
  outsideMetrics: OutsideLoadMetrics | null;
  diaryLoad: number | null;
  acwr: { ratio: number; zone: string } | null;
  navRow: React.ReactNode;
};

export const StrengthSportOutsideStep: React.FC<StrengthSportOutsideStepProps> = ({
  outsideEnabled,
  setOutsideEnabled,
  outside,
  setOutside,
  outsideMetrics,
  diaryLoad,
  acwr,
  navRow,
}) => {
  const { L } = useSsT();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <SectionCard
        icon="🏃"
        title={L('Вне зала — поле / кроссфит')}
        subtitle={L('ACWR и объём зала ×')}
        accent={outsideEnabled}
      >
        <GroupHeading icon="📊" text={L('Нагрузка вне зала')} desc={L('Поле, кроссфит, GPP — декремент объёма зала')} />
        <BbRowSwitch
          checked={outsideEnabled}
          onChange={setOutsideEnabled}
          icon="🏃"
          accent="#30d158"
          ariaLabel={L('Учитывать внезальную нагрузку')}
          title={L('Учитывать внезальную нагрузку')}
          desc={outsideEnabled ? L('включено — объём зала корректируется') : L('выкл — только зал')}
        />
        {outsideEnabled && outside && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px,1fr))', gap: 10 }}>
              <Field label={L('Сессий / нед')} hint={`${outside.sessionsPerWeek}×`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="range"
                    aria-label={L('Вне зала: сессий в неделю')}
                    min={0}
                    max={6}
                    value={outside.sessionsPerWeek}
                    onChange={(e) => setOutside((o) => (o ? { ...o, sessionsPerWeek: Number(e.target.value) } : o))}
                    style={{ flex: 1, minHeight: 44 }}
                  />
                  <Highlight>{outside.sessionsPerWeek}×</Highlight>
                </div>
              </Field>
              <Field
                label={L('Длительность')}
                hint={L(`${outside.avgDurationMin} мин`, `${outside.avgDurationMin} min`)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="range"
                    aria-label={L('Вне зала: длительность, мин')}
                    min={30}
                    max={180}
                    step={10}
                    value={outside.avgDurationMin}
                    onChange={(e) => setOutside((o) => (o ? { ...o, avgDurationMin: Number(e.target.value) } : o))}
                    style={{ flex: 1, minHeight: 44 }}
                  />
                  <Highlight>{outside.avgDurationMin}′</Highlight>
                </div>
              </Field>
              <Field label="RPE" hint={`RPE ${outside.avgSRPE}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="range"
                    aria-label={L('Вне зала: RPE')}
                    min={1}
                    max={10}
                    value={outside.avgSRPE}
                    onChange={(e) => setOutside((o) => (o ? { ...o, avgSRPE: Number(e.target.value) } : o))}
                    style={{ flex: 1, minHeight: 44 }}
                  />
                  <Highlight color={outside.avgSRPE >= 8 ? '#ff3b30' : outside.avgSRPE >= 6 ? '#ff9f0a' : '#30d158'}>
                    RPE {outside.avgSRPE}
                  </Highlight>
                </div>
              </Field>
            </div>
            <InfoBanner
              tone={
                outsideMetrics?.interference === 'high'
                  ? 'warn'
                  : outsideMetrics?.interference === 'medium'
                    ? 'info'
                    : 'ok'
              }
            >
              {outsideMetrics ? (
                <span>
                  <Highlight color={outsideMetrics.interference === 'high' ? '#ff9f0a' : '#30d158'}>
                    {outsideMetrics.weeklyLoad} load
                  </Highlight>{' '}
                  {L('→ объём')} <Highlight>×{outsideMetrics.volumeMultiplier}</Highlight> (
                  {outsideMetrics.interference})
                </span>
              ) : (
                L('Вне зала: нет данных — объём 100%')
              )}
            </InfoBanner>
          </>
        )}
      </SectionCard>
      {diaryLoad != null &&
        (() => {
          // Волна 15: «высоко» — относительный сигнал ACWR (caution/dangerous),
          // а не абсолютный порог 30 (с v2 `load` — кг тоннажа, 7д почти всегда >30).
          const diaryHigh = acwr?.zone === 'caution' || acwr?.zone === 'dangerous';
          const diaryColor = diaryHigh ? '#ff9f0a' : acwr ? '#30d158' : TEXT_2;
          return (
            <div data-ss="diary-load">
              <InfoBanner tone={diaryHigh ? 'warn' : 'info'}>
                {L('Дневник: нагрузка 7д ≈')} <Highlight color={diaryColor}>{diaryLoad}</Highlight> {L('кг тоннажа')}{' '}
                {diaryHigh
                  ? L('— высоко относительно обычного, лёгкую неделю?')
                  : acwr
                    ? L('— в пределах обычного')
                    : L('— мало данных для ACWR')}{' '}
                {acwr && (
                  <span>
                    · ACWR <Highlight>{acwr.ratio}</Highlight> · {L(ruLabel(ZONE_RU, acwr.zone))}
                  </span>
                )}
              </InfoBanner>
            </div>
          );
        })()}
      {navRow}
    </div>
  );
};
