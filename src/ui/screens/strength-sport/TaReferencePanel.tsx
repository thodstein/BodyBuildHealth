/**
 * TaReferencePanel.tsx — короткий IWF-справочник для ТА-планировщика.
 * Только факты с источниками (TCRR 2025, IWF LA28 03.11.2025, Sinclair 2025-2028).
 */
import React from 'react';
import { SectionCard, Highlight, TEXT_3 } from './StrengthUI';
import { attemptCardLine } from '../../../engines/strength-sport/strength-sport-ta-card.engine';
import { useSsT } from './strength-sport-i18n';

export const TaReferencePanel: React.FC = () => {
  const { locale, L } = useSsT();
  return (
    <SectionCard
      icon="📖"
      title={L('IWF: категории, GAMX/Sinclair, попытки', 'IWF: categories, GAMX/Sinclair, attempts')}
      subtitle={L('Данные проверены 28.11.2026', 'Data verified 28.11.2026')}
      collapsible
      defaultOpen={false}
      summary={L('2026 · Sinclair 2025-2028 · 20-кг правило', '2026 · Sinclair 2025-2028 · 20 kg rule')}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.55 }}>
        <div>
          <b>{L('Категории с 01.08.2026.', 'Categories from 01.08.2026.')}</b> {L('М:', 'M:')}{' '}
          <Highlight color="#7dd3fc">60/65/70/75/85/95/110/+110</Highlight> · {L('Ж:', 'W:')}{' '}
          <Highlight color="#7dd3fc">49/53/57/61/69/77/86/+86</Highlight>.{' '}
          {L(
            'Youth 13-17 — свой набор (М 55/60/65/70/75/85/95/+95; Ж 45/49/53/57/61/69/77/+77).',
            'Youth 13-17 — their own set (M 55/60/65/70/75/85/95/+95; W 45/49/53/57/61/69/77/+77).',
          )}
        </div>
        <div>
          <b>Sinclair 2025-2028</b>{' '}
          {L(
            '(Poretti Rev 1.0): М A=0.700767819, b=201.159 · Ж A=0.674107991, b=163.918. При весе выше b коэффициент = 1. С 22.04.2026 IWF официально ведёт',
            '(Poretti Rev 1.0): M A=0.700767819, b=201.159 · W A=0.674107991, b=163.918. For bodyweight above b the coefficient = 1. Since 22.04.2026 IWF officially uses',
          )}{' '}
          <b>GAMX + Robi</b>
          {L(
            '; Sinclair — метрика сравнения, не «текущий официальный» показатель.',
            '; Sinclair is a comparison metric, not the “current official” indicator.',
          )}
        </div>
        <div>
          <b>GAMX</b>{' '}
          {L(
            '(официальная система IWF с 22.04.2026): 1000 = медиана; BCCG-модель по массе тела и полу, параметры senior total. В отчёте GAMX считается по ПМ плана, в карточке попыток — по тоталу заявок.',
            '(official IWF system since 22.04.2026): 1000 = median; BCCG model by bodyweight and sex, senior total parameters. In the report GAMX is calculated from the plan 1RM; in the attempts card — from the declared total.',
          )}
        </div>
        <div>
          <b>{L('Попытки:', 'Attempts:')}</b>{' '}
          {L(
            '3 + 3; шаг 1 кг; после успеха автоматически +1 кг;',
            '3 + 3; 1 kg increments; after a successful lift automatically +1 kg;',
          )}{' '}
          <b>{L('20-кг правило', '20 kg rule')}</b>{' '}
          {L(
            '— сумма первых попыток ≥ заявленного тотала −20 кг;',
            '— the sum of opening attempts ≥ declared total −20 kg;',
          )}{' '}
          {attemptCardLine({}, locale)}
          {L(
            '; в 2-минутной ситуации декларация в первые 30 с, иначе изменения теряются; уменьшение — только до старта таймера; взвешивание начинается за 2 ч и длится 1 ч.',
            '; in a 2-minute situation the declaration must be made in the first 30 s, otherwise changes are lost; weight reduction is allowed only before the timer starts; weigh-in starts 2 h before and lasts 1 h.',
          )}
        </div>
        <div data-ss="calc-availability">
          <b>{L('Калькуляторы:', 'Calculators:')}</b>{' '}
          {L(
            'доступны GAMX (IWF 22.04.2026), Sinclair 2025–2028 (Poretti Rev 1.0), Q-Points (Huebner et al., MSSE 2023) и Q-Masters (IMWA 2025).',
            'available: GAMX (IWF 22.04.2026), Sinclair 2025–2028 (Poretti Rev 1.0), Q-Points (Huebner et al., MSSE 2023) and Q-Masters (IMWA 2025).',
          )}{' '}
          <b>Robi points</b>{' '}
          {L(
            '— официальная формула IWF не опубликована/не подтверждена в приложении →',
            '— the official IWF formula is not published/confirmed in the app →',
          )}{' '}
          <b>{L('нет данных', 'no data')}</b>{' '}
          {L('(упрощённая оценка не используется);', '(a simplified estimate is not used);')} <b>BVDG</b>{' '}
          {L('— открытых официальных таблиц нет →', '— no open official tables →')} <b>{L('нет данных', 'no data')}</b>;{' '}
          <b>{L('рекорды и квалификационные нормативы', 'records and qualification standards')}</b>{' '}
          {L('— проверяемого справочника с датой нет →', '— no verifiable dated reference →')}{' '}
          <b>{L('нет данных', 'no data')}</b>.
        </div>
        <div style={{ fontSize: 11, color: TEXT_3 }}>
          {L(
            'Источники: IWF TCRR 2025 §6.4.1, §6.6.2-6.6.12 (зеркало worldlift.org/iwf/docs/iwf-tcrr.pdf); IWF «Bodyweight categories for LA28» 03.11.2025; M. Poretti «Sinclair Coefficients 2025-2028» Rev 1.0; IWF GAMX 22.04.2026; OWLCMS GAMX2 (NPOSL-3.0); IMWA Handbook 2025/26.',
            'Sources: IWF TCRR 2025 §6.4.1, §6.6.2-6.6.12 (mirror worldlift.org/iwf/docs/iwf-tcrr.pdf); IWF “Bodyweight categories for LA28” 03.11.2025; M. Poretti “Sinclair Coefficients 2025-2028” Rev 1.0; IWF GAMX 22.04.2026; OWLCMS GAMX2 (NPOSL-3.0); IMWA Handbook 2025/26.',
          )}
        </div>
      </div>
    </SectionCard>
  );
};
