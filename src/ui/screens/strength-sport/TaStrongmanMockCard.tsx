/**
 * TaStrongmanMockCard.tsx — карточка mock-старта стронга: симуляция ивентов по
 * фактической mock-неделе плана (лог/тяга/переноски/камни/медли). Это НЕ IWF
 * 3+3 и не официальный старт: только отображение уже посчитанного plan.strongmanMock.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type {
  StrengthSportStrongmanMockEvent,
  StrengthSportStrongmanMockKind,
} from '../../../engines/strength-sport/strength-sport-sm-mock.engine';
import { SectionCard, Badge, InfoBanner, Highlight, TEXT_3 } from './StrengthUI';
import { SM_EVENT_LABEL } from '../../../engines/strength-sport/strength-sport-strongman-attempts.engine';
import { useSsT } from './strength-sport-i18n';

type Props = { plan: StrengthSportPlan | null };
type Translate = (ru: string, en?: string) => string;

const KIND_RU: Record<StrengthSportStrongmanMockKind, string> = {
  max: 'Макс',
  reps: 'Повторы/время',
  carry: 'Переноска',
  ladder: 'Лестница',
  medley: 'Медли',
};

const KIND_EN: Record<StrengthSportStrongmanMockKind, string> = {
  max: 'Max',
  reps: 'Reps/time',
  carry: 'Carry',
  ladder: 'Ladder',
  medley: 'Medley',
};

const STRATEGY_RU: Record<string, string> = {
  conservative: 'осторожная',
  balanced: 'сбалансированная',
  aggressive: 'агрессивная',
};

const STRATEGY_EN: Record<string, string> = {
  conservative: 'conservative',
  balanced: 'balanced',
  aggressive: 'aggressive',
};

const fmtKg = (v?: number): string =>
  typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v * 10) / 10}` : '—';

const eventDetail = (e: StrengthSportStrongmanMockEvent, L: Translate): React.ReactNode => {
  const kg = (v?: number): string => L(`${fmtKg(v)} кг`, `${fmtKg(v)} kg`);
  if (e.kind === 'max' && e.attempts?.length) {
    return (
      <span>
        {L('попытки', 'attempts')}{' '}
        {e.attempts.map((a, i) => (
          <React.Fragment key={`${e.id}-a${i}`}>
            {i > 0 ? ' / ' : ''}
            {i === e.attempts!.length - 1 ? <Highlight color="#f59e0b">{kg(a)}</Highlight> : kg(a)}
          </React.Fragment>
        ))}
        {e.pm ? (
          <span style={{ color: TEXT_3 }}>{L(` · ПМ ${fmtKg(e.pm)} кг`, ` · 1RM ${fmtKg(e.pm)} kg`)}</span>
        ) : null}
      </span>
    );
  }
  if (e.kind === 'ladder' && e.ladder?.length) {
    return (
      <span>
        {L('ступени', 'steps')} {e.ladder.map((w) => kg(w)).join(' → ')}
      </span>
    );
  }
  if (e.kind === 'medley' && e.medley) {
    return (
      <span>
        {e.medley.events
          .map((x) =>
            L(
              `${SM_EVENT_LABEL[x.id] || x.id} ${fmtKg(x.weight)} кг${x.distanceM ? ` · ${x.distanceM} м` : ''}`,
              `${SM_EVENT_LABEL[x.id] || x.id} ${fmtKg(x.weight)} kg${x.distanceM ? ` · ${x.distanceM} m` : ''}`,
            ),
          )
          .join(' → ')}
        {e.medley.totalTimeS > 0
          ? L(
              ` · ≈${e.medley.totalTimeS} с / cap ${e.medley.timeCapS} с`,
              ` · ≈${e.medley.totalTimeS} s / cap ${e.medley.timeCapS} s`,
            )
          : L(' · время: нет данных', ' · time: no data')}
      </span>
    );
  }
  return (
    <span>
      {kg(e.weight)}
      {e.reps && e.reps > 1 ? ` × ${e.reps}` : ''}
      {e.distanceM ? L(` · ${e.distanceM} м`, ` · ${e.distanceM} m`) : ''}
      {e.timeCapS ? L(` · cap ${e.timeCapS} с`, ` · cap ${e.timeCapS} s`) : ''}
      {e.pct ? (
        <span style={{ color: TEXT_3 }}>
          {' '}
          · {e.pct}% {L('ПМ', '1RM')}
        </span>
      ) : null}
    </span>
  );
};

export const TaStrongmanMockCard: React.FC<Props> = ({ plan }) => {
  const { L } = useSsT();
  const mock = plan?.strongmanMock;
  if (!mock || !mock.events.length) return null;
  return (
    <div data-ss="sm-event-mock">
      <SectionCard
        icon="🪨"
        title={L('Mock-старт (стронг)', 'Mock meet (strongman)')}
        subtitle={L('симуляция ивентов · не IWF 3+3', 'event simulation · not IWF 3+3')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Badge icon="🎯">
              {L(
                `Стратегия ${STRATEGY_RU[mock.strategy] || mock.strategy}`,
                `Strategy ${STRATEGY_EN[mock.strategy] || mock.strategy}`,
              )}
            </Badge>
            <Badge icon="⚖️">
              {L('Сумма весов', 'Total weight')}{' '}
              <Highlight color="#f59e0b">
                {mock.totalLoadKg} {L('кг', 'kg')}
              </Highlight>
            </Badge>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {mock.events.map((e) => (
              <div key={e.id} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <b>{e.label}</b>
                  <Badge>{L(KIND_RU[e.kind] || e.kind, KIND_EN[e.kind] || e.kind)}</Badge>
                </div>
                <div style={{ color: 'var(--text, #f8fafc)' }}>{eventDetail(e, L)}</div>
                {e.note ? <div style={{ fontSize: 10, color: TEXT_3 }}>{e.note}</div> : null}
              </div>
            ))}
          </div>
          {mock.warnings.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {mock.warnings.slice(0, 3).map((w, i) => (
                <InfoBanner key={`w${i}`} tone="warn">
                  {w}
                </InfoBanner>
              ))}
            </div>
          )}
          <InfoBanner tone="info">
            {mock.week
              ? L(
                  'Это симуляция соревновательного дня, не официальный старт; веса — из mock-недели (проценты от ПМ), не прогноз результата.',
                  'This is a competition-day simulation, not an official meet; weights come from the mock week (percentages of 1RM), not a result forecast.',
                )
              : L(
                  'Это проекция по ПМ для параметрического пика: mock-недели с фактическими весами нет; не официальный старт и не прогноз результата.',
                  'This is a projection by 1RM for a parametric peak: there is no mock week with actual weights; not an official meet and not a result forecast.',
                )}
          </InfoBanner>
          <div style={{ fontSize: 10, color: TEXT_3 }}>{mock.note}</div>
        </div>
      </SectionCard>
    </div>
  );
};
