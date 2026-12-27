/**
 * ArmTechniqueCard.tsx — диагностика слабых звеньев (как PlDeadpointsBarPathCard).
 * Выбираешь где проваливаешься — получаешь рекомендации в слабые зоны.
 * Редизайн на arm-design-system; логика и строки 1-в-1.
 */
import { useState } from 'react';
import { diagnoseArmWeakPoint } from '../../../engines/arm/arm-weakpoint.engine';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import { ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { ruCount, RU_MUSCLES } from '../../../engines/ru-plural';
import { AdCard, AdChip, AdBtn, AdSec, AdSheetSelect } from './arm-design-system';
import { armExerciseRu } from './arm-hub-shared';

const STORAGE_KEY = 'he_arm_technique_card_v1';

export function ArmTechniqueCard({
  onApplyWeak,
  onSaveError,
}: {
  onApplyWeak?: (weak: string[]) => void;
  onSaveError?: () => void;
}) {
  const [fails, setFails] = useState<Record<string, boolean>>(() => {
    try {
      if (typeof localStorage === 'undefined' || !armConsentGranted()) return {};
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (j && typeof j === 'object' && !Array.isArray(j)) return j;
      }
    } catch {
      /* некорректный JSON или недоступный Storage — работаем с пустым профилем */
    }
    return {};
  });
  const [technique, setTechnique] = useState<string>('balanced');

  const diag = diagnoseArmWeakPoint({
    weakTest: {
      cupFails: !!fails.cup,
      risingFails: !!fails.rising,
      pronationFails: !!fails.pronation,
      supinationFails: !!fails.supination,
      sidePressureFails: !!fails.side,
      backPressureFails: !!fails.back,
    },
    technique,
  });

  const toggle = (k: string) => {
    const next = { ...fails, [k]: !fails[k] };
    setFails(next);
    if (armConsentGranted()) {
      try {
        if (typeof localStorage === 'undefined') throw new Error('no-storage');
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        onSaveError?.();
      }
    }
  };

  const apply = () => {
    if (onApplyWeak) onApplyWeak(diag.weakMuscles.slice(0, 2));
  };

  return (
    <div className="train-armtech ath-scope" data-arm="tech-card">
      <AdCard>
        <div className="ad-sec-t">🎯 Диагностика слабых звеньев</div>
        <p className="ad-muted">Где проваливаешься за столом? Отметь — получишь слабые мышцы и упражнения.</p>
        <div className="ad-row">
          <AdSheetSelect
            label="Техника"
            value={technique}
            onChange={setTechnique}
            options={[
              { id: 'balanced', label: 'Сбалансировано' },
              { id: 'hook', label: 'Хук', desc: 'давление через кулак' },
              { id: 'toproll', label: 'Топролл', desc: 'раскрытие кисти' },
              { id: 'press', label: 'Пресс', desc: 'жим плечом' },
            ]}
          />
        </div>
        {/* Аудит 2026-11: селект меняет только вход диагностики — план строит ArmAutoConstructor. */}
        <p className="ad-muted">Техника — только для диагностики (план не меняется).</p>
        <div className="ad-chips">
          {[
            ['cup', 'Кисть открывается (cup)'],
            ['rising', 'Пальцы уходят (rising)'],
            ['pronation', 'Топролл не держит'],
            ['supination', 'Хук проваливается'],
            ['side', 'Не дожимает боком'],
            ['back', 'Тяга на себя слабая'],
          ].map(([k, label]) => (
            <AdChip key={k} active={!!fails[k]} onClick={() => toggle(k)}>
              {label}
            </AdChip>
          ))}
        </div>
        {/* Аудит 2026-11: чипы grip/thumb/ulnar убраны — в ArmWeakTest нет полей thumb/ulnar,
            а pinch-диагноз вводится числом в карточке «Хват» (pinchHoldSec). */}
        <p className="ad-muted">
          Щипок (pinch), большой палец и локтевая/лучевая девиация здесь не оцениваются — щипок вводится в карточке
          «Хват».
        </p>
        {diag.priorities.length > 0 ? (
          <AdSec title="🎯 Найденные зоны" collapsible summary={ruCount(diag.priorities.length, RU_MUSCLES)}>
            <div className="ad-list" data-arm="tech-results">
              {diag.priorities.map((p, i) => (
                <div key={i} className="ad-sec ad-bio" data-valid="warn" data-arm="tech-result">
                  <div className="ad-row">
                    <span>
                      <b>{ARM_MUSCLE_RU[p.muscle] || p.muscle}</b>
                    </span>
                    <span className="ad-tag ad-angle">приоритет {i + 1}</span>
                  </div>
                  <div className="ad-muted">— {p.reason}</div>
                  <div className="ad-tip">{p.exercises.map((id) => armExerciseRu(id)).join(', ')}</div>
                </div>
              ))}
              <AdBtn variant="primary" block onClick={apply}>
                ➕ В слабые зоны
              </AdBtn>
            </div>
          </AdSec>
        ) : (
          <div className="ad-muted">Слабые звенья не выявлены — баланс.</div>
        )}
        {diag.rationale.length > 0 && (
          <AdSec title="📖 Обоснование" collapsible defaultOpen={false} summary={`${diag.rationale.length} причин`}>
            <div className="ad-muted">{diag.rationale.join(' · ')}</div>
          </AdSec>
        )}
      </AdCard>
    </div>
  );
}
