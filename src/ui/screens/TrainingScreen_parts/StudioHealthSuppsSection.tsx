/**
 * StudioHealthSuppsSection.tsx — раздел «БАД и препараты» студии «Здоровье» (HS-волна 1).
 *
 * S5 «Точечные расчёты»: те же 6 инструментов поддержки (`SupportCalcToolsHub`:
 * биодоступность, доза, синергия, тайминг, аналоги, паспорт вещества), что и в
 * «БАДах», без копирования кода. Кнопка «Калькулятор поддержки» в шапке хаба через
 * `onNavigate('support-calculator')` открывает главный AutoCalculator в Support.
 */
import React from 'react';
import { useDataLink } from '../../../core/data-link';
import { SupportCalcToolsHub } from '../SupportScreen_parts/SupportCalcToolsHub';
import { Note, StageTitle, Worksheet } from './StudioKit';

export interface StudioHealthSuppsSectionProps {
  onNavigate?: (tab: string) => void;
}

export const StudioHealthSuppsSection: React.FC<StudioHealthSuppsSectionProps> = ({ onNavigate }) => {
  const linked = useDataLink();
  const phase = String((linked.profile?.settings as { pharma?: { phase?: string } } | undefined)?.pharma?.phase || '');
  return (
    <div className="health-supps">
      <StageTitle
        title="БАД и препараты"
        hint="6 точечных расчётов поддержки: биодоступность, доза, синергия, тайминг, аналоги, паспорт вещества."
      />
      <Note tone="neutral" source="SupportCalcToolsHub — 6 режимов">
        Расчёты — помощник, а не назначение. Главный калькулятор поддержки остался в разделе «БАДы»: кнопка «Калькулятор
        поддержки» в шапке расчётов откроет его.
      </Note>
      <Worksheet
        label="Точечные расчёты"
        desc="Те же 6 инструментов, что в «БАДах», перенесены в студию без дублирования кода"
      >
        <SupportCalcToolsHub
          s={{}}
          labs={
            linked.labs as unknown as Array<{
              code?: string;
              name?: string;
              value?: number;
              unit?: string;
              date?: string;
            }>
          }
          course={
            linked.course as unknown as Array<{
              substanceId?: string;
              doseValue?: number;
              doseUnit?: string;
              frequency?: string | number;
              startWeek?: number;
              endWeek?: number;
            }>
          }
          phase={phase}
          onOpenMainCalculator={() => onNavigate?.('support-calculator')}
        />
      </Worksheet>
    </div>
  );
};

export default StudioHealthSuppsSection;
