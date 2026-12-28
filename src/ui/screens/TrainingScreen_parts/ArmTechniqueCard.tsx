/**
 * ArmTechniqueCard.tsx — диагностика слабых звеньев (как PlDeadpointsBarPathCard).
 * Выбираешь где проваливаешься — получаешь рекомендации в слабые зоны.
 * Редизайн на arm-design-system; логика и строки 1-в-1.
 */
import { useState } from 'react';
import { diagnoseArmWeakPoint } from '../../../engines/arm/arm-weakpoint.engine';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import { ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { armExerciseName } from '../../../engines/arm/arm-exercises-en';
import { ruCount, RU_MUSCLES } from '../../../engines/ru-plural';
import { AdCard, AdChip, AdBtn, AdSec, AdSheetSelect } from './arm-design-system';
import { armExerciseRu } from './arm-hub-shared';
import { armL, armLDeep, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';

const STORAGE_KEY = 'he_arm_technique_card_v1';

function muscleCount(n: number, locale: ArmLang): string {
  if (locale === 'ru') return ruCount(n, RU_MUSCLES);
  if (locale === 'es') return `${n} ${n === 1 ? 'músculo' : 'músculos'}`;
  return `${n} ${n === 1 ? 'muscle' : 'muscles'}`;
}

function reasonCount(n: number, locale: ArmLang): string {
  if (locale === 'ru') return `${n} причин`;
  if (locale === 'es') return `${n} ${n === 1 ? 'razón' : 'razones'}`;
  return `${n} ${n === 1 ? 'reason' : 'reasons'}`;
}

function exerciseTitle(id: string, locale: ArmLang): string {
  return armPick(locale, armExerciseRu(id), armExerciseName(id, 'en'));
}

export function ArmTechniqueCard({
  onApplyWeak,
  onSaveError,
}: {
  onApplyWeak?: (weak: string[]) => void;
  onSaveError?: () => void;
}) {
  const locale = useArmLang();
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
        <div className="ad-sec-t">{armL('🎯 Диагностика слабых звеньев')}</div>
        <p className="ad-muted">{armL('Где проваливаешься за столом? Отметь — получишь слабые мышцы и упражнения.')}</p>
        <div className="ad-row">
          <AdSheetSelect
            label={armL('Техника')}
            value={technique}
            onChange={setTechnique}
            options={[
              { id: 'balanced', label: armL('Сбалансировано') },
              { id: 'hook', label: armL('Хук'), desc: armL('давление через кулак') },
              { id: 'toproll', label: armL('Топролл'), desc: armL('раскрытие кисти') },
              { id: 'press', label: armL('Пресс'), desc: armL('жим плечом') },
            ]}
          />
        </div>
        {/* Аудит 2026-11: селект меняет только вход диагностики — план строит ArmAutoConstructor. */}
        <p className="ad-muted">{armL('Техника — только для диагностики (план не меняется).')}</p>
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
              {armL(label)}
            </AdChip>
          ))}
        </div>
        {/* Аудит 2026-11: чипы grip/thumb/ulnar убраны — в ArmWeakTest нет полей thumb/ulnar,
            а pinch-диагноз вводится числом в карточке «Хват» (pinchHoldSec). */}
        <p className="ad-muted">
          {armL(
            'Щипок (pinch), большой палец и локтевая/лучевая девиация здесь не оцениваются — щипок вводится в карточке «Хват».',
          )}
        </p>
        {diag.priorities.length > 0 ? (
          <AdSec title={armL('🎯 Найденные зоны')} collapsible summary={muscleCount(diag.priorities.length, locale)}>
            <div className="ad-list" data-arm="tech-results">
              {diag.priorities.map((p, i) => (
                <div key={i} className="ad-sec ad-bio" data-valid="warn" data-arm="tech-result">
                  <div className="ad-row">
                    <span>
                      <b>{armL(ARM_MUSCLE_RU[p.muscle] || p.muscle)}</b>
                    </span>
                    <span className="ad-tag ad-angle">
                      {armL('приоритет')} {i + 1}
                    </span>
                  </div>
                  <div className="ad-muted">— {armL(p.reason)}</div>
                  <div className="ad-tip">{p.exercises.map((id) => exerciseTitle(id, locale)).join(', ')}</div>
                </div>
              ))}
              <AdBtn variant="primary" block onClick={apply}>
                {armL('➕ В слабые зоны')}
              </AdBtn>
            </div>
          </AdSec>
        ) : (
          <div className="ad-muted">{armL('Слабые звенья не выявлены — баланс.')}</div>
        )}
        {diag.rationale.length > 0 && (
          <AdSec
            title={armL('📖 Обоснование')}
            collapsible
            defaultOpen={false}
            summary={reasonCount(diag.rationale.length, locale)}
          >
            <div className="ad-muted">{armLDeep(diag.rationale).join(' · ')}</div>
          </AdSec>
        )}
      </AdCard>
    </div>
  );
}
