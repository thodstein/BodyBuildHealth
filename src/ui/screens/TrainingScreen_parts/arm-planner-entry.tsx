import React, { useState } from 'react';
import { ArmPlannerV2 } from './arm-planner-v2';
import { ArmAutoConstructor } from './ArmAutoConstructor';
import { isArmFeatureEnabled } from '../../../engines/arm/arm-feature-flags';

/**
 * ARM-R09: точка входа ARM-планировщика в TrainingScreen.
 * По умолчанию — новый ARM-планировщик (два пути, режимы, объяснения, ПЭД);
 * классический конструктор остаётся доступен кнопкой (все прежние PRO-инструменты).
 */
export function ArmPlannerEntry(props: { onExit?: () => void }) {
  const [legacy, setLegacy] = useState(() => !isArmFeatureEnabled('armPlannerV2'));
  if (legacy) {
    return (
      <div data-arm="legacy-constructor">
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <button type="button" className="ath-btn ath-btn--ghost" onClick={() => setLegacy(false)}>
            ← Новый ARM-планировщик
          </button>
        </div>
        <ArmAutoConstructor />
      </div>
    );
  }
  return <ArmPlannerV2 onExit={props.onExit} onOpenLegacy={() => setLegacy(true)} />;
}

export default ArmPlannerEntry;
