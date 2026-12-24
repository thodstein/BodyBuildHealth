import React, { Suspense, useState } from 'react';
import { ArmPlannerV2 } from './arm-planner-v2';
import { isArmFeatureEnabled } from '../../../engines/arm/arm-feature-flags';
import { ArmLoading } from './arm-ui-states';

const LazyArmAutoConstructor = React.lazy(() =>
  import('./ArmAutoConstructor').then((m) => ({ default: m.ArmAutoConstructor })),
);

/**
 * ARM-R09: точка входа ARM-планировщика в TrainingScreen.
 * По умолчанию — новый ARM-планировщик (два пути, режимы, объяснения, ПЭД);
 * классический конструктор подгружается лениво по кнопке (не раздувает бандл v2).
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
        <Suspense fallback={<ArmLoading text="Загрузка классического конструктора…" />}>
          <LazyArmAutoConstructor />
        </Suspense>
      </div>
    );
  }
  return <ArmPlannerV2 onExit={props.onExit} onOpenLegacy={() => setLegacy(true)} />;
}

export default ArmPlannerEntry;
