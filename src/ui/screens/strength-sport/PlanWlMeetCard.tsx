/**
 * PlanWlMeetCard.tsx — карточка «Попытки ТА · IWF 1кг» StrengthSportPlanView
 * (вынесена из StrengthSportPlanView.tsx без изменения разметки).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  buildWLMeetPlan,
  wlAttemptRationale,
  WL_STRATEGY_PCT_LABEL,
} from '../../../engines/strength-sport/strength-sport-attempts.engine';
import { calcGAMX } from '../../../engines/strength-sport/strength-sport-gamx.engine';
import { attemptCardLine } from '../../../engines/strength-sport/strength-sport-ta-card.engine';
import { Badge, Highlight, SectionCard, TEXT_3 } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

type Props = {
  plan: StrengthSportPlan;
  bodyweight: number;
  sex: 'male' | 'female';
};

export const PlanWlMeetCard: React.FC<Props> = ({ plan, bodyweight, sex }) => {
  const { locale, L } = useSsT();
  if (!(
    plan.mode === 'weightlifting' &&
    (plan.workMax.snatch || 0) > 0 &&
    (plan.workMax.cleanJerk || (plan.workMax as any).clean || 0) > 0
  ))
    return null;
  // Стратегия из сборки (раньше всегда 'balanced' — выбор пользователя игнорировался).
  const wlStrategy = ((plan.inputSnapshot as any)?.contestStrategy || 'balanced') as
    'conservative' | 'balanced' | 'aggressive';
  const pctLabel = WL_STRATEGY_PCT_LABEL[wlStrategy] || WL_STRATEGY_PCT_LABEL.balanced;
  const entryTotalKg =
    Number((plan.inputSnapshot as any)?.entryTotalKg) > 0
      ? Number((plan.inputSnapshot as any).entryTotalKg)
      : undefined;
  // Один канон: сначала план, который уже посчитал движок; иначе — тот же движок с теми же входами.
  const meet =
    (plan as any).wlMeetPlan ||
    buildWLMeetPlan(
      plan.workMax.snatch as number,
      (plan.workMax.cleanJerk || (plan.workMax as any).clean) as number,
      wlStrategy,
      {
        bodyweight,
        sex,
        entryTotalKg,
        weighInHours: (plan.inputSnapshot as any)?.weightCutProtocolSS?.weighInType === 'same_day_2h' ? 2 : undefined,
      },
    );
  return meet ? (
    <div data-ss="attempts">
      <SectionCard
        icon="🏋️"
        title={L('Попытки ТА · IWF 1кг')}
        subtitle={L(`Тотал ${meet.total}кг`, `Total ${meet.total}kg`)}
        accent
        collapsible
        defaultOpen={false}
        summary={L(`Тотал ${meet.total}кг · ${pctLabel}`, `Total ${meet.total}kg · ${pctLabel}`)}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
            {L('Тотал')} <Highlight color="#0a84ff">{L(`${meet.total}кг`, `${meet.total}kg`)}</Highlight>
          </Badge>
          {meet.sinclair && (
            <Badge color="#30d158" bg="rgba(48,209,88,0.10)" border="rgba(48,209,88,0.18)">
              {L('Sinclair заявок')} <Highlight color="#30d158">{meet.sinclair}</Highlight>
            </Badge>
          )}
          {(() => {
            const g = calcGAMX(meet.total, bodyweight, sex);
            return g != null ? (
              <Badge color="#7dd3fc" bg="rgba(125,211,252,0.10)" border="rgba(125,211,252,0.20)">
                {L('GAMX заявок')} <Highlight color="#7dd3fc">{g}</Highlight>
              </Badge>
            ) : null;
          })()}
          <Badge>
            {L('вес')} {L(`${bodyweight}кг`, `${bodyweight}kg`)}
          </Badge>
        </div>
        <div style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.5 }}>
          ⏱ {attemptCardLine({}, locale)}{' '}
          {L('· 2:00 при двух подряд · уменьшение веса — только до старта таймера (TCRR 6.6.7-6.6.12)')}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div
            style={{
              background: 'var(--surface-2, #181d26)',
              padding: '14px 16px',
              borderRadius: 16,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--text, #f8fafc)',
                marginBottom: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              ⚡️ {L('Рывок')}{' '}
              <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
                {meet.total ? Math.round((meet.snatch.opener / meet.total) * 100) + '%' : ''}
              </Badge>
            </div>
            <div
              style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                fontSize: 15,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <Highlight color="#30d158">
                {meet.snatch.opener}
                {L('кг')}
              </Highlight>
              <span style={{ color: TEXT_3 }}>→</span>
              <Highlight color="#ff9f0a">
                {meet.snatch.second}
                {L('кг')}
              </Highlight>
              <span style={{ color: TEXT_3 }}>→</span>
              <Highlight color="#ff3b30">
                {meet.snatch.third}
                {L('кг')}
              </Highlight>
            </div>
            <div style={{ fontSize: 12, color: TEXT_3, marginTop: 6, lineHeight: 1.5 }}>
              {pctLabel} {L('от ПМ')}
            </div>
          </div>
          <div
            style={{
              background: 'var(--surface-2, #181d26)',
              padding: '14px 16px',
              borderRadius: 16,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--text, #f8fafc)',
                marginBottom: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              🏋️ {L('Толчок')}{' '}
              <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
                {meet.total ? Math.round((meet.cleanJerk.opener / meet.total) * 100) + '%' : ''}
              </Badge>
            </div>
            <div
              style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                fontSize: 15,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <Highlight color="#30d158">
                {meet.cleanJerk.opener}
                {L('кг')}
              </Highlight>
              <span style={{ color: TEXT_3 }}>→</span>
              <Highlight color="#ff9f0a">
                {meet.cleanJerk.second}
                {L('кг')}
              </Highlight>
              <span style={{ color: TEXT_3 }}>→</span>
              <Highlight color="#ff3b30">
                {meet.cleanJerk.third}
                {L('кг')}
              </Highlight>
            </div>
            <div style={{ fontSize: 12, color: TEXT_3, marginTop: 6, lineHeight: 1.5 }}>
              {pctLabel} {L('от ПМ')}
            </div>
          </div>
        </div>
        {meet.entryRuleWarning && (
          <div
            style={{
              fontSize: 12,
              color: '#ff9f0a',
              background: 'rgba(255,159,10,0.08)',
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid rgba(255,159,10,0.22)',
              marginBottom: 8,
            }}
          >
            ⚠ {meet.entryRuleWarning}
          </div>
        )}
        <div
          style={{
            fontSize: 13,
            color: 'var(--text, #f8fafc)',
            background: 'var(--surface-2, #181d26)',
            padding: '12px 14px',
            borderRadius: 14,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            lineHeight: 1.5,
          }}
        >
          {wlAttemptRationale(meet)
            .slice(0, 3)
            .map((t, i) => (
              <span key={i} style={{ marginRight: 8 }}>
                {t.includes('кг')
                  ? t.split(' ').map((w, j) =>
                      /[0-9]/.test(w) ? (
                        <Highlight key={j} color="#0a84ff">
                          {w}
                        </Highlight>
                      ) : (
                        w + ' '
                      ),
                    )
                  : t}
              </span>
            ))}
        </div>
      </SectionCard>
    </div>
  ) : null;
};
