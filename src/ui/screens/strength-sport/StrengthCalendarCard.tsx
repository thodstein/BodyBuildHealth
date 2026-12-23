/**
 * StrengthCalendarCard.tsx — офлайн-календарь плана ТА/стронга (P2):
 * недели, даты сессий, отметка старта и экспорт .ics. Даты — локальный ISO-канон.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { sessionDateIso, downloadStrengthIcs } from '../../../engines/strength-sport/strength-sport-export';
import { isIsoDate } from '../../../core/local-date';
import { SectionCard, Badge, PHASE_RU, SESSION_TAG_RU, TEXT_3, BTN_SMALL } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export interface StrengthCalendarCardProps {
  plan: StrengthSportPlan | null;
  onExportIcs?: () => boolean | void | Promise<boolean | void>;
}

const VOLUME_TAG_RU: Record<string, string> = {
  high: 'высокая',
  base: 'базовая',
  low: 'низкая',
};

const VOLUME_TAG_EN: Record<string, string> = {
  high: 'high',
  base: 'base',
  low: 'low',
};

const PHASE_EN: Record<string, string> = {
  accumulation: 'Accumulation',
  intensification: 'Intensification',
  peaking: 'Peak',
  deload: 'Deload',
  transition: 'Transition',
  taper: 'Taper',
  integration: 'Integration',
};

const SESSION_TAG_EN: Record<string, string> = {
  snatch_day: 'Snatch',
  clean_day: 'Clean & Jerk',
  strength_day: 'Strength',
  technique_day: 'Technique',
  pull_day: 'Pulls',
  accessory_day: 'Accessory',
  overhead_day: 'Press',
  deadlift_day: 'Deadlift',
  event_day: 'Events',
  squat_day: 'Squat',
  oly_day: 'Olympic',
  cond_day: 'Conditioning',
  mock_meet: 'Mock meet',
  jerk_day: 'Clean & Jerk',
};

export const StrengthCalendarCard: React.FC<StrengthCalendarCardProps> = ({ plan, onExportIcs }) => {
  const { L } = useSsT();
  const [icsMsg, setIcsMsg] = React.useState<string | null>(null);
  if (!plan) return null;

  const phaseText = (phase: string): string => L(PHASE_RU[phase] ?? phase, PHASE_EN[phase] ?? phase);
  const tagText = (tag: string): string => L(SESSION_TAG_RU[tag] ?? tag, SESSION_TAG_EN[tag] ?? tag);
  const volText = (tag: string): string => L(VOLUME_TAG_RU[tag] ?? tag, VOLUME_TAG_EN[tag] ?? tag);

  const weeksData = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const totalSessions = weeksData.reduce((sum, wk) => sum + (Array.isArray(wk?.sessions) ? wk.sessions.length : 0), 0);
  const weeksCount = weeksData.length || plan.weeks || 0;
  const snap: any = (plan as any).inputSnapshot;
  const rawComp = snap?.competitionDate ?? (plan as any).competitionDate;
  const compDate = typeof rawComp === 'string' && isIsoDate(rawComp) ? rawComp : null;
  const hasSessionOnComp = compDate
    ? weeksData.some((wk) =>
        (Array.isArray(wk?.sessions) ? wk.sessions : []).some((sess) => sessionDateIso(plan, wk, sess) === compDate),
      )
    : false;

  return (
    <div data-ss="calendar-card">
      <SectionCard
        icon="🗓️"
        title={L('Календарь плана', 'Plan calendar')}
        subtitle={L('недели · даты сессий · офлайн', 'weeks · session dates · offline')}
        collapsible
        lazyBody
        defaultOpen={false}
        summary={L(
          `${weeksCount} нед · ${totalSessions} сессий`,
          `${weeksCount} wk · ${totalSessions} ${totalSessions === 1 ? 'session' : 'sessions'}`,
        )}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--text, #f8fafc)' }}>
          {weeksData.map((wk) => {
            const sessions = Array.isArray(wk?.sessions) ? wk.sessions : [];
            const sorted = sessions
              .map((sess) => {
                const rawIso = sessionDateIso(plan, wk, sess);
                return { sess, iso: rawIso && isIsoDate(rawIso) ? rawIso : null };
              })
              .sort((a, b) => {
                if (a.iso && b.iso && a.iso !== b.iso) return a.iso < b.iso ? -1 : 1;
                if (a.iso && !b.iso) return -1;
                if (!a.iso && b.iso) return 1;
                return (a.sess.day ?? 0) - (b.sess.day ?? 0);
              });
            return (
              <div
                key={`${wk.week}-${wk.phase}`}
                data-calendar-week={wk.week}
                style={{
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  borderRadius: 12,
                  padding: '8px 10px',
                  background: 'var(--surface-2, #181d26)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700 }}>
                    {L(`Неделя ${wk.week} · ${phaseText(wk.phase)}`, `Week ${wk.week} · ${phaseText(wk.phase)}`)}
                  </span>
                  {wk.taper && <Badge>{L('Тапер', 'Taper')}</Badge>}
                  {wk.deload && <Badge>{L('Разгрузка', 'Deload')}</Badge>}
                  {wk.volumeTag && (
                    <Badge>{L(`Объём: ${volText(wk.volumeTag)}`, `Volume: ${volText(wk.volumeTag)}`)}</Badge>
                  )}
                </div>
                {sorted.length === 0 ? (
                  <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>{L('Сессий нет', 'No sessions')}</div>
                ) : (
                  sorted.map(({ sess, iso }, idx) => {
                    const dayText = iso ?? L(`День ${sess.day}`, `Day ${sess.day}`);
                    const exerciseCount = Array.isArray(sess.exercises) ? sess.exercises.length : 0;
                    return (
                      <div
                        key={`${sess.day}-${sess.sessionTag}-${idx}`}
                        data-calendar-session
                        data-session-date={iso ?? ''}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                          padding: '6px 8px',
                          borderRadius: 10,
                          background: 'var(--surface-2, #181d26)',
                          fontSize: 12,
                          lineHeight: 1.4,
                        }}
                      >
                        <span style={{ flex: 1, minWidth: 140 }}>
                          {L(
                            `${dayText} · ${tagText(sess.sessionTag)} · ${sess.character} · ${exerciseCount} упр.`,
                            `${dayText} · ${tagText(sess.sessionTag)} · ${sess.character} · ${exerciseCount} ex.`,
                          )}
                        </span>
                        {compDate && iso === compDate && (
                          <Badge color="#30D158" bg="rgba(48,209,88,0.14)" border="rgba(48,209,88,0.3)">
                            {L('Старт', 'Competition')}
                          </Badge>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}

          {compDate && !hasSessionOnComp && (
            <div
              data-calendar-competition
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                padding: '8px 10px',
                borderRadius: 12,
                border: '1px solid rgba(48,209,88,0.3)',
                background: 'rgba(48,209,88,0.08)',
                fontSize: 12,
                color: 'var(--text, #f8fafc)',
              }}
            >
              <span style={{ flex: 1 }}>
                {L(
                  `${compDate} · Старт соревнования · время условное (09:00)`,
                  `${compDate} · Competition day · time is tentative (09:00)`,
                )}
              </span>
              <Badge color="#30D158" bg="rgba(48,209,88,0.14)" border="rgba(48,209,88,0.3)">
                {L('Старт', 'Competition')}
              </Badge>
            </div>
          )}

          <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
            {L(
              'Даты — локальный календарь; время тренировок 09:00/18:00, старта 09:00, взвешивания 07:00 условное — уточните расписание. Календарь работает офлайн.',
              'Dates use the local calendar; session times 09:00/18:00, competition 09:00 and weigh-in 07:00 are tentative — check the schedule. The calendar works offline.',
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="calendar-ics"
              onClick={async () => {
                try {
                  const r = onExportIcs
                    ? await onExportIcs()
                    : await downloadStrengthIcs(plan, (plan.inputSnapshot as any)?.startDate);
                  setIcsMsg(
                    r === false
                      ? L('⚠ .ics не сформирован', '⚠ .ics not generated')
                      : L('Файл .ics сформирован', 'File .ics generated'),
                  );
                } catch {
                  setIcsMsg(L('⚠ .ics не сформирован', '⚠ .ics not generated'));
                }
              }}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              {L('📅 Скачать .ics', '📅 Download .ics')}
            </button>
            {icsMsg && (
              <span
                data-calendar-ics-status
                role="status"
                aria-live="polite"
                style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
              >
                {icsMsg}
              </span>
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
