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

type Props = { plan: StrengthSportPlan | null };

const KIND_RU: Record<StrengthSportStrongmanMockKind, string> = {
  max: 'Макс',
  reps: 'Повторы/время',
  carry: 'Переноска',
  ladder: 'Лестница',
  medley: 'Медли',
};

const STRATEGY_RU: Record<string, string> = {
  conservative: 'осторожная',
  balanced: 'сбалансированная',
  aggressive: 'агрессивная',
};

const fmtKg = (v?: number): string =>
  typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v * 10) / 10}` : '—';

const eventDetail = (e: StrengthSportStrongmanMockEvent): React.ReactNode => {
  if (e.kind === 'max' && e.attempts?.length) {
    return (
      <span>
        попытки{' '}
        {e.attempts.map((a, i) => (
          <React.Fragment key={`${e.id}-a${i}`}>
            {i > 0 ? ' / ' : ''}
            {i === e.attempts!.length - 1 ? <Highlight color="#f59e0b">{fmtKg(a)} кг</Highlight> : `${fmtKg(a)} кг`}
          </React.Fragment>
        ))}
        {e.pm ? <span style={{ color: TEXT_3 }}> · ПМ {fmtKg(e.pm)} кг</span> : null}
      </span>
    );
  }
  if (e.kind === 'ladder' && e.ladder?.length) {
    return <span>ступени {e.ladder.map((w) => `${fmtKg(w)} кг`).join(' → ')}</span>;
  }
  if (e.kind === 'medley' && e.medley) {
    return (
      <span>
        {e.medley.events
          .map(
            (x) => `${SM_EVENT_LABEL[x.id] || x.id} ${fmtKg(x.weight)} кг${x.distanceM ? ` · ${x.distanceM} м` : ''}`,
          )
          .join(' → ')}
        {e.medley.totalTimeS > 0 ? ` · ≈${e.medley.totalTimeS} с / cap ${e.medley.timeCapS} с` : ' · время: нет данных'}
      </span>
    );
  }
  return (
    <span>
      {fmtKg(e.weight)} кг
      {e.reps && e.reps > 1 ? ` × ${e.reps}` : ''}
      {e.distanceM ? ` · ${e.distanceM} м` : ''}
      {e.timeCapS ? ` · cap ${e.timeCapS} с` : ''}
      {e.pct ? <span style={{ color: TEXT_3 }}> · {e.pct}% ПМ</span> : null}
    </span>
  );
};

export const TaStrongmanMockCard: React.FC<Props> = ({ plan }) => {
  const mock = plan?.strongmanMock;
  if (!mock || !mock.events.length) return null;
  return (
    <div data-ss="sm-event-mock">
      <SectionCard icon="🪨" title="Mock-старт (стронг)" subtitle="симуляция ивентов · не IWF 3+3">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Badge icon="🎯">Стратегия {STRATEGY_RU[mock.strategy] || mock.strategy}</Badge>
            <Badge icon="⚖️">
              Сумма весов <Highlight color="#f59e0b">{mock.totalLoadKg} кг</Highlight>
            </Badge>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {mock.events.map((e) => (
              <div key={e.id} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <b>{e.label}</b>
                  <Badge>{KIND_RU[e.kind] || e.kind}</Badge>
                </div>
                <div style={{ color: '#fff' }}>{eventDetail(e)}</div>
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
              ? 'Это симуляция соревновательного дня, не официальный старт; веса — из mock-недели (проценты от ПМ), не прогноз результата.'
              : 'Это проекция по ПМ для параметрического пика: mock-недели с фактическими весами нет; не официальный старт и не прогноз результата.'}
          </InfoBanner>
          <div style={{ fontSize: 10, color: TEXT_3 }}>{mock.note}</div>
        </div>
      </SectionCard>
    </div>
  );
};
