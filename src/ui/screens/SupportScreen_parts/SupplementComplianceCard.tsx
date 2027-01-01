// ════════════════════════════════════════════════════════════════════════════
//  SupplementComplianceCard — Календарь комплаенса приёма БАДов
//  Подключается как вкладка в SupportDiaryView.
//  F-01: честная семантика (сегодня = календарный день, до старта не пропуски).
//  F-08: недельные бары — кнопки с aria/клавиатурой, тач-цель ≥44px.
//  F-13: цвета — токены --sd-* (dark/light/amoled).
// ════════════════════════════════════════════════════════════════════════════

import React, { useEffect, useMemo, useState } from 'react';
import { L, LF, useLocale } from './support-diary-i18n';
import { computeCompliance, getComplianceWeekLabel } from '../../../engines/supplement-compliance.engine';
import { SUPPORT_CATALOG_DATA } from '../../../data/support-catalog-data';
import '../../../data/support-catalog-init';
import {
  expirationScheduling,
  loadSupReminderSettings,
  needsRefill,
  type SupReminderSettings,
} from '../../../core/support-reminders';

/** Человеческое имя вещества: движок отдаёт id, custom_ — ручное название. */
function subDisplayName(id: string): string {
  if (id.startsWith('custom_')) return id.slice('custom_'.length);
  const cat = SUPPORT_CATALOG_DATA[id];
  return cat?.nameRu || cat?.name || id;
}

const GLASS_CARD: React.CSSProperties = {
  background: 'var(--sd-card)',
  borderRadius: 16,
  border: '1px solid var(--sd-border-soft)',
  boxShadow: 'var(--sd-shadow)',
};

function adherenceColor(pct: number): string {
  if (pct >= 90) return 'var(--sd-green)';
  if (pct >= 70) return 'var(--sd-warn)';
  if (pct >= 50) return 'var(--sd-orange)';
  return 'var(--sd-danger)';
}

function formatRefillAmount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/**
 * Бейджи medTimer-расширения: «Заканчивается» (остаток <= порога) и
 * «Истекает срок» / «Истёк срок годности» (expirationScheduling).
 * `settings` не передан → читает he_sup_reminder_v1; пустые настройки → null.
 */
export const SupMedTimerBadges: React.FC<{ settings?: SupReminderSettings | null; now?: Date }> = ({
  settings,
  now,
}) => {
  const active = useMemo(() => (settings === undefined ? loadSupReminderSettings() : settings), [settings]);
  if (!active) return null;
  const nowDate = now ?? new Date();
  const badges: { key: 'refill' | 'expiry'; tone: 'warn' | 'danger'; status: string; text: string }[] = [];
  if (active.refill && needsRefill(active.refill)) {
    const unit = active.refill.unit ? ` ${active.refill.unit}` : '';
    badges.push({
      key: 'refill',
      tone: 'warn',
      status: 'refill',
      text: `Заканчивается: осталось ${formatRefillAmount(active.refill.amount)}${unit} (порог ${formatRefillAmount(active.refill.threshold)})`,
    });
  }
  const exp = expirationScheduling(active, nowDate);
  if (exp.status === 'expired') {
    badges.push({
      key: 'expiry',
      tone: 'danger',
      status: 'expired',
      text: `Истёк срок годности: ${exp.expiresAt || ''}`,
    });
  } else if (exp.status === 'expiring') {
    const days = exp.daysLeft ?? 0;
    badges.push({
      key: 'expiry',
      tone: 'warn',
      status: 'expiring',
      text:
        days === 0
          ? `Истекает срок годности сегодня: ${exp.expiresAt || ''}`
          : `Истекает срок годности через ${days} дн.: ${exp.expiresAt || ''}`,
    });
  }
  if (badges.length === 0) return null;
  return (
    <div data-sup="medtimer-badges" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {badges.map((b) => (
        <span
          key={b.key}
          data-sup={`medtimer-badge-${b.key}`}
          data-status={b.status}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '5px 10px',
            borderRadius: 999,
            fontSize: 10,
            fontWeight: 700,
            lineHeight: 1.3,
            color: 'var(--sd-text)',
            background: b.tone === 'danger' ? 'var(--sd-danger-soft)' : 'var(--sd-warn-soft)',
            border: `1px solid ${b.tone === 'danger' ? 'var(--sd-danger-border)' : 'var(--sd-warn-border)'}`,
          }}
        >
          {b.text}
        </span>
      ))}
    </div>
  );
};

/**
 * SupplementComplianceCard — Календарь комплаенса приёма БАДов.
 * Читает данные из he_support_diary (через computeCompliance).
 */
export const SupplementComplianceCard: React.FC<{ planSubs?: string[]; reminderSettings?: SupReminderSettings }> = ({
  planSubs,
  reminderSettings,
}) => {
  const locale = useLocale();
  const [daysBack] = useState(28);
  const [expandedWeek, setExpandedWeek] = useState<number | null>(null);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const check = () => setMobile(window.innerWidth <= 480);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // planSubs приходит новым массивом каждый рендер — ключ стабилизирует расчёт
  const planKey = (planSubs || []).join('|');
  const data = useMemo(
    () => computeCompliance(daysBack, planSubs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [daysBack, planKey],
  );
  const settings = useMemo(() => reminderSettings ?? loadSupReminderSettings(), [reminderSettings]);

  if (data.activeSubstances.length === 0) {
    return (
      <div
        className="sup-compliance"
        style={{
          padding: 20,
          borderRadius: 16,
          background: 'var(--sd-card)',
          border: '1px solid var(--sd-border-soft)',
          boxShadow: 'var(--sd-shadow)',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--sd-text)', marginBottom: 6 }}>
          {L('📋 Комплаенс приёма')}
        </div>
        <div style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--sd-text)', marginBottom: 8 }}>
          {L('Нет активных назначений. Добавьте препараты в разделе «Симптомы» → «Решить симптом».')}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <SupMedTimerBadges settings={settings} />
        </div>
      </div>
    );
  }

  const stats = [
    { label: L('Дней с назначениями'), value: data.totalDaysTracked || 0, icon: '📅' },
    { label: L('Пропущено приёмов'), value: data.missedDoses || 0, icon: '❌' },
    { label: L('Средняя серия'), value: `${LF('{n} дн.', { n: data.avgStreak || 0 })}`, icon: '🔥' },
    { label: L('Стабильность'), value: `${data.consistencyScore || 0}%`, icon: '📊' },
  ];

  const todayAdh = data.today?.adherence ?? 0;
  const weekAdh = data.overall7d;
  const monthAdh = data.overall30d;
  const weeksShown = data.weeks.slice(-4);

  return (
    <div className="sup-compliance" style={{ padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <SupMedTimerBadges settings={settings} />
      {/* ── Hero Summary ── */}
      <div
        className="sd-compliance-hero"
        style={{
          display: 'grid',
          gridTemplateColumns: mobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
          gap: 8,
        }}
      >
        <div
          style={{
            padding: '10px 8px',
            borderRadius: 12,
            background: 'var(--sd-card-soft)',
            border: '1px solid var(--sd-border-soft)',
            textAlign: 'center',
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3 }}>
            {L('Сегодня')}
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--sd-text)', marginTop: 2, lineHeight: 1.15 }}>
            {todayAdh}%
          </div>
          <div style={{ fontSize: 10, marginTop: 2 }}>
            {data.today?.taken ?? 0}/{data.today?.total ?? 0} {L('принято')}
          </div>
        </div>
        <div
          style={{
            padding: '10px 8px',
            borderRadius: 12,
            background: 'var(--sd-card-soft)',
            border: '1px solid var(--sd-border-soft)',
            textAlign: 'center',
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3 }}>
            {L('7 дней')}
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--sd-text)', marginTop: 2, lineHeight: 1.15 }}>
            {weekAdh}%
          </div>
          <div style={{ fontSize: 10, marginTop: 2 }}>{L('среднее за неделю')}</div>
        </div>
        <div
          style={{
            padding: '10px 8px',
            borderRadius: 12,
            background: 'var(--sd-card-soft)',
            border: '1px solid var(--sd-border-soft)',
            textAlign: 'center',
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3 }}>
            {L('30 дней')}
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--sd-text)', marginTop: 2, lineHeight: 1.15 }}>
            {monthAdh}%
          </div>
          <div style={{ fontSize: 10, marginTop: 2 }}>{L('среднее за месяц')}</div>
        </div>
        <div
          style={{
            padding: '10px 8px',
            borderRadius: 12,
            background: 'var(--sd-card-soft)',
            border: '1px solid var(--sd-border-soft)',
            textAlign: 'center',
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3 }}>
            {L('Серия')}
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--sd-text)', marginTop: 2, lineHeight: 1.15 }}>
            {data.streak}
          </div>
          <div style={{ fontSize: 10, marginTop: 2 }}>{L('дней подряд ≥80%')}</div>
        </div>
      </div>
      <div data-sup="compliance-note" style={{ fontSize: 10, lineHeight: 1.5 }}>
        {L(
          'Комплаенс считается с даты старта отслеживания; день без записи после старта — пропуск. Серия — дни подряд с комплаенсом ≥80%.',
        )}
      </div>

      {/* Детальная статистика */}
      <div
        className="sd-compliance-stats"
        style={{
          display: 'grid',
          gridTemplateColumns: mobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
          gap: 8,
        }}
      >
        {stats.map((stat, i) => (
          <div
            key={i}
            style={{
              padding: '10px 8px',
              borderRadius: 12,
              background: 'var(--sd-card-soft)',
              border: '1px solid var(--sd-border-soft)',
              textAlign: 'center',
              minWidth: 0,
            }}
          >
            <div style={{ fontSize: 15, marginBottom: 2 }}>{stat.icon}</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--sd-text-strong)' }}>{stat.value}</div>
            <div style={{ fontSize: 10, marginTop: 2 }}>{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Достижения */}
      {data.achievements && data.achievements.length > 0 && (
        <div style={{ ...GLASS_CARD, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--sd-text-strong)', marginBottom: 8 }}>
            {L('🏆 Достижения')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {data.achievements.map((ach, i) => (
              <div
                key={i}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: ach.unlockedAt ? 'var(--sd-accent-soft)' : 'var(--sd-card-soft)',
                  border: `1px solid ${ach.unlockedAt ? 'var(--sd-accent-border)' : 'var(--sd-border-soft)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flex: 1,
                  minWidth: 150,
                }}
              >
                <span style={{ fontSize: 20 }}>{ach.icon}</span>
                <div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: ach.unlockedAt ? 'var(--sd-accent)' : 'var(--sd-text-mid)',
                    }}
                  >
                    {ach.title}
                  </div>
                  <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 2 }}>{ach.description}</div>
                  {!ach.unlockedAt && ach.progress !== undefined && (
                    <div style={{ marginTop: 4, height: 3, borderRadius: 2, background: 'var(--sd-track)' }}>
                      <div
                        style={{
                          height: '100%',
                          borderRadius: 2,
                          background: 'var(--sd-accent)',
                          width: `${ach.progress}%`,
                          transition: 'width 0.3s',
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* График по веществам */}
      <div style={{ ...GLASS_CARD, padding: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--sd-text-strong)', marginBottom: 8 }}>
          {L('📊 Комплаенс по веществам (7 дней)')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {data.activeSubstances.map((sub, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, fontSize: 11, color: 'var(--sd-text-soft)' }}>{subDisplayName(sub.id)}</div>
              <div style={{ width: 100, height: 8, borderRadius: 4, background: 'var(--sd-track)' }}>
                <div
                  style={{
                    height: '100%',
                    borderRadius: 4,
                    background:
                      sub.adherence7d >= 80
                        ? 'var(--sd-accent)'
                        : sub.adherence7d >= 50
                          ? 'var(--sd-warn)'
                          : 'var(--sd-danger)',
                    width: `${sub.adherence7d}%`,
                    transition: 'width 0.3s',
                  }}
                />
              </div>
              <div style={{ fontSize: 10, color: 'var(--sd-text-dim)', minWidth: 32, textAlign: 'right' }}>
                {sub.adherence7d}%
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Weekly bars (кнопки: клавиатура/скринридер, min-height 44) ── */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', minHeight: 64 }}>
        {weeksShown.map((w, i) => (
          <button
            key={i}
            type="button"
            data-sup="compliance-week-bar"
            aria-expanded={expandedWeek === i}
            aria-label={LF('{week}: {pct}%, принято {taken}/{total}', {
              week: getComplianceWeekLabel(w, locale),
              pct: w.overallAdherence,
              taken: w.totalTaken,
              total: w.totalAssigned,
            })}
            onClick={() => setExpandedWeek(expandedWeek === i ? null : i)}
            style={{
              flex: 1,
              cursor: 'pointer',
              border: 'none',
              background: 'transparent',
              padding: 0,
              minHeight: 44,
              display: 'flex',
              alignItems: 'flex-end',
              fontFamily: 'inherit',
            }}
          >
            <span
              style={{
                display: 'flex',
                width: '100%',
                borderRadius: '6px 6px 0 0',
                background: adherenceColor(w.overallAdherence),
                height: `${Math.max(8, (w.overallAdherence / 100) * 60)}px`,
                transition: 'height 0.3s',
                alignItems: 'flex-end',
                justifyContent: 'center',
                paddingBottom: 4,
                boxSizing: 'border-box',
              }}
            >
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  color: 'var(--sd-on-chart)',
                  textShadow: '0 1px 2px rgba(0,0,0,0.3)',
                }}
              >
                {w.overallAdherence}%
              </span>
            </span>
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
        {weeksShown.map((w, i) => (
          <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: 9, color: 'var(--sd-text-dim)' }}>
            {getComplianceWeekLabel(w, locale)}
          </div>
        ))}
      </div>

      {/* ── Expanded week detail ── */}
      {expandedWeek !== null &&
        weeksShown[expandedWeek] &&
        (() => {
          const w = weeksShown[expandedWeek];
          return (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--sd-tint)',
                border: '1px solid var(--sd-border-soft)',
              }}
            >
              <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--sd-text-strong)', marginBottom: 6 }}>
                {getComplianceWeekLabel(w, locale)} {L('· Принято')} {w.totalTaken}/{w.totalAssigned} (
                {w.overallAdherence}%)
              </div>
              <div style={{ display: 'flex', gap: 3 }}>
                {w.days.map((d) => {
                  const col = d.total === 0 ? 'var(--sd-track)' : adherenceColor(d.adherence);
                  return (
                    <div
                      key={d.date}
                      title={`${d.date}: ${d.adherence}% (${d.taken}/${d.total})`}
                      style={{
                        flex: 1,
                        padding: '4px 0',
                        borderRadius: 4,
                        textAlign: 'center',
                        background: col,
                        fontSize: 9,
                        fontWeight: 700,
                        color: d.total === 0 ? 'var(--sd-text-dim)' : 'var(--sd-on-chart)',
                        cursor: 'default',
                      }}
                    >
                      {new Date(`${d.date}T00:00:00`).getDate()}
                      <div style={{ fontSize: 9, marginTop: 1, opacity: 0.8 }}>
                        {d.taken}/{d.total}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

      {/* ── Active substances ── */}
      <div style={{ marginTop: 4 }}>
        <div
          style={{
            fontSize: 9,
            fontWeight: 700,
            color: 'var(--sd-text-dim)',
            marginBottom: 4,
            textTransform: 'uppercase',
            letterSpacing: 0.3,
          }}
        >
          {L('Активные назначения (')}
          {data.activeSubstances.length})
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {data.activeSubstances.map((s) => (
            <div
              key={s.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '4px 8px',
                borderRadius: 6,
                background: 'var(--sd-tint)',
                border: '1px solid var(--sd-border-soft)',
                gap: 8,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 9, fontWeight: 600, color: 'var(--sd-text-strong)' }}>
                  {subDisplayName(s.id)}
                </div>
                <div style={{ fontSize: 9, color: 'var(--sd-text-dim)' }}>
                  {[
                    s.dose,
                    s.startedAt ? LF('с {date}', { date: s.startedAt.split('T')[0] }) : L('ещё нет отметок приёма'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div
                  style={{
                    width: 40,
                    height: 4,
                    borderRadius: 2,
                    background: 'var(--sd-track)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${s.adherence7d}%`,
                      height: '100%',
                      borderRadius: 2,
                      background: adherenceColor(s.adherence7d),
                    }}
                  />
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, color: adherenceColor(s.adherence7d) }}>
                  {s.adherence7d}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── SVG trend mini-chart (14 days) ── */}
      {data.weeks.length > 0 &&
        (() => {
          const last14 = data.weeks.flatMap((w) => w.days).slice(-14);
          if (last14.length < 2) return null;
          const maxH = 40;
          const w = 240;
          const pad = { l: 28, r: 8, t: 4, b: 14 };
          const plotW = w - pad.l - pad.r;
          const plotH = maxH - pad.t - pad.b;
          const pts = last14.map((d, i) => ({
            x: pad.l + (i / Math.max(1, last14.length - 1)) * plotW,
            y: pad.t + plotH - (d.adherence / 100) * plotH,
            adh: d.adherence,
          }));
          const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
          const areaD = `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${pad.t + plotH} L ${pts[0].x.toFixed(1)} ${pad.t + plotH} Z`;

          return (
            <svg viewBox={`0 0 ${w} ${maxH}`} style={{ width: '100%', maxWidth: w }}>
              {[0, 25, 50, 75, 100].map((pct) => {
                const y = pad.t + plotH - (pct / 100) * plotH;
                return (
                  <g key={pct}>
                    <line
                      x1={pad.l}
                      y1={y}
                      x2={pad.l + plotW}
                      y2={y}
                      stroke="var(--sd-border-soft)"
                      strokeWidth={0.5}
                    />
                    <text
                      x={pad.l - 4}
                      y={y}
                      textAnchor="end"
                      fontSize={9}
                      fill="var(--sd-text)"
                      dominantBaseline="middle"
                    >
                      {pct}%
                    </text>
                  </g>
                );
              })}
              <path d={areaD} fill="var(--sd-accent-soft)" />
              <path
                d={pathD}
                fill="none"
                stroke="var(--sd-accent)"
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {pts.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={1.5} fill={adherenceColor(p.adh)} />
              ))}
              {pts
                .filter((_, i) => i % 3 === 0 || i === pts.length - 1)
                .map((p, i) => {
                  const day = last14.filter((_, ii) => ii % 3 === 0 || ii === last14.length - 1)[i];
                  if (!day) return null;
                  const d = new Date(`${day.date}T00:00:00`);
                  return (
                    <text key={i} x={p.x} y={maxH - 2} textAnchor="middle" fontSize={9} fill="var(--sd-text)">
                      {d.getDate()}/{d.getMonth() + 1}
                    </text>
                  );
                })}
            </svg>
          );
        })()}

      {/* ── Legend (согласована с adherenceColor) ── */}
      <div
        style={{
          display: 'flex',
          gap: 10,
          justifyContent: 'center',
          fontSize: 10,
          color: 'var(--sd-text)',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: 'var(--sd-green)',
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          90-100% {L('— отлично')}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: 'var(--sd-warn)',
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          70-89% {L('— хорошо')}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: 'var(--sd-orange)',
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          50-69% {L('— средне')}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: 'var(--sd-danger)',
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          &lt;50% {L('— требует улучшения')}
        </span>
      </div>
    </div>
  );
};

export default SupplementComplianceCard;
