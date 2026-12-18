/**
 * StrengthCalendarCard.tsx — офлайн-календарь плана ТА/стронга (P2):
 * недели, даты сессий, отметка старта и экспорт .ics. Даты — локальный ISO-канон.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { sessionDateIso, downloadStrengthIcs } from '../../../engines/strength-sport/strength-sport-export';
import { isIsoDate } from '../../../core/local-date';
import { SectionCard, Badge, PHASE_RU, SESSION_TAG_RU, TEXT_3, BTN_SMALL } from './StrengthUI';

export interface StrengthCalendarCardProps {
  plan: StrengthSportPlan | null;
  onExportIcs?: () => boolean | void | Promise<boolean | void>;
}

const VOLUME_TAG_RU: Record<string, string> = {
  high: 'высокая',
  base: 'базовая',
  low: 'низкая',
};

export const StrengthCalendarCard: React.FC<StrengthCalendarCardProps> = ({ plan, onExportIcs }) => {
  const [icsMsg, setIcsMsg] = React.useState<string | null>(null);
  if (!plan) return null;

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
        title="Календарь плана"
        subtitle="недели · даты сессий · офлайн"
        collapsible
        lazyBody
        defaultOpen={false}
        summary={`${weeksCount} нед · ${totalSessions} сессий`}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: '#fff' }}>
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
                  border: '0.5px solid rgba(84,84,88,0.34)',
                  borderRadius: 12,
                  padding: '8px 10px',
                  background: 'rgba(58,58,60,0.30)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700 }}>{`Неделя ${wk.week} · ${PHASE_RU[wk.phase] ?? wk.phase}`}</span>
                  {wk.taper && <Badge>Тапер</Badge>}
                  {wk.deload && <Badge>Разгрузка</Badge>}
                  {wk.volumeTag && <Badge>{`Объём: ${VOLUME_TAG_RU[wk.volumeTag] ?? wk.volumeTag}`}</Badge>}
                </div>
                {sorted.length === 0 ? (
                  <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>Сессий нет</div>
                ) : (
                  sorted.map(({ sess, iso }, idx) => (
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
                        background: 'rgba(255,255,255,0.03)',
                        fontSize: 12,
                        lineHeight: 1.4,
                      }}
                    >
                      <span style={{ flex: 1, minWidth: 140 }}>
                        {`${iso ?? `День ${sess.day}`} · ${SESSION_TAG_RU[sess.sessionTag] ?? sess.sessionTag} · ${sess.character} · ${Array.isArray(sess.exercises) ? sess.exercises.length : 0} упр.`}
                      </span>
                      {compDate && iso === compDate && (
                        <Badge color="#30D158" bg="rgba(48,209,88,0.14)" border="rgba(48,209,88,0.3)">
                          Старт
                        </Badge>
                      )}
                    </div>
                  ))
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
                border: '0.5px solid rgba(48,209,88,0.3)',
                background: 'rgba(48,209,88,0.08)',
                fontSize: 12,
                color: '#fff',
              }}
            >
              <span style={{ flex: 1 }}>{`${compDate} · Старт соревнования · время условное (09:00)`}</span>
              <Badge color="#30D158" bg="rgba(48,209,88,0.14)" border="rgba(48,209,88,0.3)">
                Старт
              </Badge>
            </div>
          )}

          <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
            Даты — локальный календарь; время тренировок 09:00/18:00, старта 09:00, взвешивания 07:00 условное —
            уточните расписание. Календарь работает офлайн.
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
                  setIcsMsg(r === false ? '⚠ .ics не сформирован' : 'Файл .ics сформирован');
                } catch {
                  setIcsMsg('⚠ .ics не сформирован');
                }
              }}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              📅 Скачать .ics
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
