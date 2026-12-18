/**
 * SmEventPlanCard.tsx — план попыток по всем ивентам контест-пакета стронга.
 *
 * Каждая строка: регламент из пакета (вес / лестница / дистанция / cap) и
 * попытки, посчитанные движком от введённого ПМ. Это проекция, а не реальный
 * результат. Без контест-пакета — компактный фолбэк йок/лог из workMax, как
 * было в PlanView до этого.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type { SMContestEvent } from '../../../engines/strength-sport/strength-sport-contest.types';
import { CONTEST_FORMAT_RU } from '../../../engines/strength-sport/strength-sport-contest.types';
import {
  buildSMEventPlan,
  SM_EVENT_LABEL,
  SM_EVENT_STEP,
  type SMEventPlan,
} from '../../../engines/strength-sport/strength-sport-strongman-attempts.engine';
import { basePmFallbackKey, basePmFor } from '../../../engines/strength-sport/strength-sport-pool.engine';
import { ruCount, RU_EVENTS } from '../../../engines/ru-plural';
import { SectionCard, Badge, Highlight, TEXT_3 } from './StrengthUI';

type Props = { plan: StrengthSportPlan | null };

/** Medley-состав в пакете встречается как необязательный `events` у ивента. */
type MedleyEntry = { id?: string; weight?: number; distanceM?: number; timeCapS?: number };
type ContestEventMaybeMedley = SMContestEvent & { events?: MedleyEntry[] };

const STRATEGY_RU: Record<string, string> = {
  conservative: 'осторожная',
  balanced: 'сбалансированная',
  aggressive: 'агрессивная',
};

const fmtKg = (v?: number): string =>
  typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v * 10) / 10}` : '—';

const labelFor = (id: string): string => SM_EVENT_LABEL[id] || id || '—';
const stepFor = (id: string): number => SM_EVENT_STEP[id] || 2.5;
const formatFor = (event: SMContestEvent): string =>
  (CONTEST_FORMAT_RU as Record<string, string>)[event.format] || event.format || '—';

/**
 * Формат контеста → формат движка попыток. Регламент старта сильнее класса
 * EVENT_META: лог, который на этих соревнованиях жмут на повторы за 60 с,
 * не должен получать три попытки «к максимуму».
 */
const engineFormatFor = (fmt?: string): 'max' | 'reps' | 'medley' | 'height' | undefined => {
  if (!fmt) return undefined;
  if (fmt === 'max') return 'max';
  if (fmt === 'medley_distance' || fmt === 'medley_time' || fmt === 'carry' || fmt === 'hold') return 'medley';
  if (fmt === 'reps_60s' || fmt === 'reps_75s' || fmt === 'ladder' || fmt === 'loading_race') return 'reps';
  return undefined;
};

const attemptsLine = (opener: number, second: number, third: number): React.ReactNode => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'baseline',
      gap: 8,
      flexWrap: 'wrap',
      fontVariantNumeric: 'tabular-nums',
    }}
  >
    <Highlight color="#f59e0b">{fmtKg(opener)} кг</Highlight>
    <span style={{ color: TEXT_3 }}>→</span>
    <Highlight color="#f59e0b">{fmtKg(second)} кг</Highlight>
    <span style={{ color: TEXT_3 }}>→</span>
    <Highlight color="#f59e0b">{fmtKg(third)} кг</Highlight>
  </span>
);

/**
 * Попытки кг применимы только к max-формату. Для повторов/медли/высоты
 * движок отдаёт attemptsApplicable:false и готовые formatLines — их и печатаем.
 */
const eventAttempts = (eventPlan: SMEventPlan | null): React.ReactNode => {
  if (!eventPlan) {
    return <span style={{ fontSize: 11, color: TEXT_3 }}>ПМ не задан — попытки не рассчитаны</span>;
  }
  if (eventPlan.attemptsApplicable === false && eventPlan.formatLines?.length) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {eventPlan.formatLines.map((line, i) => (
          <div key={i} style={{ fontSize: 12, color: '#fff', lineHeight: 1.4 }}>
            {line}
          </div>
        ))}
      </div>
    );
  }
  return attemptsLine(eventPlan.attempts.opener, eventPlan.attempts.second, eventPlan.attempts.third);
};

const medleyLabel = (entry: MedleyEntry): string => {
  const parts = [labelFor(entry.id || '')];
  if (entry.weight != null) parts.push(`${fmtKg(entry.weight)} кг`);
  if (entry.distanceM != null) parts.push(`${entry.distanceM} м`);
  if (entry.timeCapS != null) parts.push(`cap ${entry.timeCapS} с`);
  return parts.join(' ');
};

const isMedleyEvent = (event: SMContestEvent): boolean => {
  const nested = (event as ContestEventMaybeMedley).events;
  return (Array.isArray(nested) && nested.length > 0) || String(event.format || '').includes('medley');
};

/** Состав medley: вложенный `events` пакета, иначе `implements`; null — регламент не задан. */
const contestMedleyText = (event: SMContestEvent): string | null => {
  const nested = (event as ContestEventMaybeMedley).events;
  if (Array.isArray(nested) && nested.length > 0) return nested.map(medleyLabel).join(' → ');
  if (Array.isArray(event.implements) && event.implements.length > 0) {
    return event.implements.map(labelFor).join(' → ');
  }
  return null;
};

export const SmEventPlanCard: React.FC<Props> = ({ plan }) => {
  if (!plan) return null;

  const contest = plan.inputSnapshot?.contest;
  const events: SMContestEvent[] = Array.isArray(contest?.events) ? contest!.events : [];
  const strategy = plan.inputSnapshot?.contestStrategy ?? 'balanced';

  // Фолбэк «как раньше»: йок/лог из workMax и medley первых carries event_day.
  const yoke = (plan.workMax as any)?.yokeWalk || (plan.workMax as any)?.deadlift;
  const log = (plan.workMax as any)?.logPress || (plan.workMax as any)?.overheadPress;
  const yPlan = yoke ? buildSMEventPlan('yoke_walk', yoke, strategy) : null;
  const lPlan = log ? buildSMEventPlan('log_press', log, strategy) : null;
  const medleyEx =
    plan.weeksData?.[0]?.sessions
      .find((s) => s.sessionTag === 'event_day')
      ?.exercises.filter((e) =>
        ['yoke_walk', 'farmers_walk_heavy', 'frame_carry', 'husafell_carry', 'sled_push_sprint'].includes(e.id),
      )
      .slice(0, 2) || [];

  const hasContest = events.length > 0;
  if (!hasContest && !yPlan && !lPlan && medleyEx.length < 2) return null;

  const honest = (
    <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.4, marginTop: 6 }}>
      Числа — проекция от введённого ПМ (basePmFor и попытки движка), не реальный результат.
    </div>
  );

  return (
    <div data-ss="attempts">
      <div data-ss="sm-event-plans">
        <SectionCard
          icon="🪨"
          title="Попытки стронг + Medley"
          subtitle={
            hasContest
              ? 'Попытки — проекция от введённого ПМ, не результат · регламент из контест-пакета'
              : 'шаг йок 10кг / лог 2.5кг · medley 90с переход cap 180с'
          }
          strong
          collapsible
          defaultOpen={false}
          summary={
            hasContest
              ? `${ruCount(events.length, RU_EVENTS)} · ${STRATEGY_RU[strategy] || strategy} · проекция от ПМ`
              : 'опенеры 90/96/102 · medley 90с'
          }
        >
          {hasContest ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Badge icon="🎯">Стратегия {STRATEGY_RU[strategy] || strategy}</Badge>
                <Badge icon="📋">Пакет · {ruCount(events.length, RU_EVENTS)}</Badge>
              </div>
              {events.map((event, i) => {
                const pm = basePmFor(event.id, plan.workMax);
                const pmFallbackKey = basePmFallbackKey(event.id, plan.workMax);
                const eventPlan = buildSMEventPlan(event.id, pm, strategy, engineFormatFor(event.format));
                const ladderReg =
                  Array.isArray(event.ladderWeights) && event.ladderWeights.length > 0 ? event.ladderWeights : null;
                const medley = isMedleyEvent(event) ? contestMedleyText(event) : undefined;
                return (
                  <div
                    key={`${event.id}-${i}`}
                    style={{
                      background: 'rgba(255,159,10,0.08)',
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: '0.5px solid rgba(255,159,10,0.18)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <b style={{ fontSize: 12, color: '#fff' }}>{labelFor(event.id)}</b>
                      <Badge>{formatFor(event)}</Badge>
                      <Badge>шаг {stepFor(event.id)} кг</Badge>
                    </div>
                    {eventAttempts(eventPlan)}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 10, color: TEXT_3 }}>
                      <span
                        data-demo-pm={pmFallbackKey ? '1' : undefined}
                        title={pmFallbackKey ? `ПМ не задан (${pmFallbackKey}) — демо-ПМ basePmFor` : undefined}
                      >
                        ПМ {fmtKg(pm)} кг{pmFallbackKey ? ' (демо-ПМ)' : ''}
                      </span>
                      {event.weight != null && <span>· регламент {fmtKg(event.weight)} кг</span>}
                      {ladderReg && <span>· регламент-лестница {ladderReg.map(fmtKg).join(' → ')} кг</span>}
                      {event.distanceM != null && <span>· дистанция {event.distanceM} м</span>}
                      {event.timeCapS != null && <span>· cap {event.timeCapS} с</span>}
                      {event.heightCm != null && <span>· высота {event.heightCm} см</span>}
                      {event.turn && <span>· разворот</span>}
                    </div>
                    {eventPlan?.ladder?.weights?.length ? (
                      <div style={{ fontSize: 10, color: TEXT_3 }}>
                        Лестница от ПМ: {eventPlan.ladder.weights.map((w) => `${fmtKg(w)} кг`).join(' → ')}
                      </div>
                    ) : null}
                    {medley !== undefined && (
                      <div style={{ fontSize: 10, color: TEXT_3 }}>
                        Состав medley: {medley || 'нет данных — регламент не задан'}
                      </div>
                    )}
                  </div>
                );
              })}
              {honest}
            </div>
          ) : (
            <div>
              <div
                style={{
                  display: 'grid',
                  // На узком APK-экране две колонки сжимают цепочку попыток до «87.5 →»
                  // с висящей стрелкой; auto-fit даёт одну колонку, когда места мало.
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: 10,
                }}
              >
                {yPlan && (
                  <div
                    style={{
                      background: 'rgba(255,159,10,0.08)',
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: '0.5px solid rgba(255,159,10,0.18)',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>
                      🚜 Йок {(yPlan.warmup[0] as any)?.distanceM || 20}м cap {(yPlan.warmup[0] as any)?.timeCapS || 60}
                      с
                    </div>
                    <div style={{ marginTop: 8, fontSize: 16 }}>{eventAttempts(yPlan)}</div>
                    {yPlan.ladder && (
                      <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>
                        Лестница: {yPlan.ladder.weights.slice(0, 3).join('→')}кг
                      </div>
                    )}
                  </div>
                )}
                {lPlan && (
                  <div
                    style={{
                      background: 'rgba(255,159,10,0.08)',
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: '0.5px solid rgba(255,159,10,0.18)',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>🪵 Лог</div>
                    <div style={{ marginTop: 8, fontSize: 16 }}>{eventAttempts(lPlan)}</div>
                  </div>
                )}
              </div>
              {medleyEx.length >= 2 && (
                <div
                  style={{
                    background: 'rgba(59,130,246,0.08)',
                    border: '0.5px solid rgba(59,130,246,0.18)',
                    padding: '8px 10px',
                    borderRadius: 10,
                    fontSize: 11,
                    color: TEXT_3,
                    marginTop: 10,
                  }}
                >
                  <b style={{ color: '#60a5fa' }}>Medley</b> ·{' '}
                  {medleyEx
                    .map((e) => `${e.name} ${e.weight}кг ${(e.workSets[0] as any)?.distanceM || 20}м`)
                    .join(' → ')}{' '}
                  <span style={{ color: TEXT_3 }}>· переход 90с · cap 180с</span>
                </div>
              )}
              {honest}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
};
