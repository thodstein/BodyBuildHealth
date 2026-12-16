/**
 * TaReferencePanel.tsx — короткий IWF-справочник для ТА-планировщика.
 * Только факты с источниками (TCRR 2025, IWF LA28 03.11.2025, Sinclair 2025-2028).
 */
import React from 'react';
import { SectionCard, Highlight, TEXT_3 } from './StrengthUI';
import { attemptCardLine } from '../../../engines/strength-sport/strength-sport-ta-card.engine';

export const TaReferencePanel: React.FC = () => (
  <SectionCard
    icon="📖"
    title="IWF: категории, GAMX/Sinclair, попытки"
    subtitle="Данные проверены 28.11.2026"
    collapsible
    defaultOpen={false}
    summary="2026 · Sinclair 2025-2028 · 20-кг правило"
  >
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: '#fff', lineHeight: 1.55 }}>
      <div>
        <b>Категории с 01.08.2026.</b> М: <Highlight color="#7dd3fc">60/65/70/75/85/95/110/+110</Highlight> · Ж:{' '}
        <Highlight color="#7dd3fc">49/53/57/61/69/77/86/+86</Highlight>. Youth 13-17 — свой набор (М
        55/60/65/70/75/85/95/+95; Ж 45/49/53/57/61/69/77/+77).
      </div>
      <div>
        <b>Sinclair 2025-2028</b> (Poretti Rev 1.0): М A=0.700767819, b=201.159 · Ж A=0.674107991, b=163.918. При весе
        выше b коэффициент = 1. С 22.04.2026 IWF официально ведёт <b>GAMX + Robi</b>; Sinclair — метрика сравнения, не
        «текущий официальный» показатель.
      </div>
      <div>
        <b>GAMX</b> (официальная система IWF с 22.04.2026): 1000 = медиана; BCCG-модель по массе тела и полу, параметры
        senior total. В отчёте GAMX считается по ПМ плана, в карточке попыток — по тоталу заявок.
      </div>
      <div>
        <b>Попытки:</b> 3 + 3; шаг 1 кг; после успеха автоматически +1 кг; <b>20-кг правило</b> — сумма первых попыток ≥
        заявленного тотала −20 кг; {attemptCardLine()}; в 2-минутной ситуации декларация в первые 30 с, иначе изменения
        теряются; уменьшение — только до старта таймера; взвешивание начинается за 2 ч и длится 1 ч.
      </div>
      <div data-ss="calc-availability">
        <b>Калькуляторы:</b> доступны GAMX (IWF 22.04.2026), Sinclair 2025–2028 (Poretti Rev 1.0), Q-Points (Huebner et
        al., MSSE 2023) и Q-Masters (IMWA 2025). <b>Robi points</b> — официальная формула IWF не опубликована/не
        подтверждена в приложении → <b>нет данных</b> (упрощённая оценка не используется); <b>BVDG</b> — открытых
        официальных таблиц нет → <b>нет данных</b>; <b>рекорды и квалификационные нормативы</b> — проверяемого
        справочника с датой нет → <b>нет данных</b>.
      </div>
      <div style={{ fontSize: 11, color: TEXT_3 }}>
        Источники: IWF TCRR 2025 §6.4.1, §6.6.2-6.6.12 (зеркало worldlift.org/iwf/docs/iwf-tcrr.pdf); IWF «Bodyweight
        categories for LA28» 03.11.2025; M. Poretti «Sinclair Coefficients 2025-2028» Rev 1.0; IWF GAMX 22.04.2026;
        OWLCMS GAMX2 (NPOSL-3.0); IMWA Handbook 2025/26.
      </div>
    </div>
  </SectionCard>
);
