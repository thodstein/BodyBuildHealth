import { useMemo, useState } from 'react';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { ARM_ES, armLocalize, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { ARM_MUSCLE_EN } from '../../../data/arm-programs-en';
import { armExerciseName, armExerciseTargetMuscle } from '../../../engines/arm/arm-exercises-en';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { armExerciseWhy } from '../../../engines/arm/arm-exercise-why';
import { armEquipmentAllows } from '../../../engines/arm/arm-builder.engine';
import { scoreArmExerciseCandidate } from '../../../engines/arm/arm-exercise-selector.engine';
import { ARM_EQUIP_RU } from './arm-labels-ru';
import { ArmBadge, ArmSheet } from './arm-ui-states';

export type ArmCatalogExercise = (typeof ARM_EXERCISES)[number];

const EQUIP_EN: Record<string, string> = {
  bodyweight: 'Bodyweight',
  barbell: 'Barbell',
  dumbbell: 'Dumbbells',
  kettlebell: 'Kettlebell',
  cable: 'Cable',
  band: 'Resistance band',
  machine: 'Machine',
  grip_tool: 'Grip tool',
  table: 'Arm table',
  other: 'Other',
  none: 'No equipment',
};

const SWAP_TITLE_EN: Record<string, string> = {
  'Выбор / замена упражнения': 'Exercise picker / substitution',
  'Добавить упражнение': 'Add exercise',
  'Замена упражнения': 'Swap exercise',
  'Выберите упражнение для калибровки': 'Choose exercise for calibration',
  'Выберите упражнение в плато': 'Choose exercise for a plateau',
};

function pickExact(locale: ArmLang, ru: string, en: string): string {
  if (locale === 'ru') return ru;
  if (locale === 'en') return en;
  const direct = ARM_ES[ru];
  if (direct != null) return direct;
  return ARM_ES[ru.replace(/\s+/g, ' ').trim()] ?? en;
}

function swapTitle(title: string | undefined, locale: ArmLang): string {
  const fallbackRu = 'Выбор / замена упражнения';
  const fallbackEn = 'Exercise picker / substitution';
  if (!title) return pickExact(locale, fallbackRu, fallbackEn);
  const enTitle = SWAP_TITLE_EN[title] ?? (/[А-Яа-яЁё]/.test(title) ? fallbackEn : title);
  return pickExact(locale, title, enTitle);
}

function muscleLabel(muscle: unknown, locale: ArmLang): string {
  const key = String(muscle ?? '').trim();
  if (!key) return pickExact(locale, 'мышца', 'muscle');
  const ru = ARM_MUSCLE_RU[key] || ARM_MUSCLE_EN[key] || key.replace(/_/g, ' ');
  const en = ARM_MUSCLE_EN[key] || ARM_MUSCLE_RU[key] || key.replace(/_/g, ' ');
  return pickExact(locale, ru, en);
}

function equipLabel(equipment: unknown, locale: ArmLang): string {
  const key = String(equipment ?? '').trim();
  if (!key) return pickExact(locale, 'инвентарь', 'equipment');
  const ru = ARM_EQUIP_RU[key] || ARM_EQUIP_RU[key.toLowerCase()] || key.replace(/_/g, ' ');
  const en = EQUIP_EN[key] || EQUIP_EN[key.toLowerCase()] || key.replace(/_/g, ' ');
  return pickExact(locale, ru, en);
}

/**
 * Поисковая шторка выбора / замены упражнения ARM (все 167 упражнений каталога).
 * Без raw hex и запрещённых APK API.
 */
export function ArmExSwapSheet(props: {
  open: boolean;
  title?: string;
  targetMuscle?: string;
  currentExerciseId?: string;
  equipment?: string[];
  technique?: string;
  level?: string;
  avoidAxialLoad?: boolean;
  onSelect: (ex: ArmCatalogExercise) => void;
  onClose: () => void;
}) {
  const locale = useArmLang();
  const engLocale = locale === 'ru' ? 'ru' : 'en';
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<string>('all');
  const [onlyAllowedEquip, setOnlyAllowedEquip] = useState<boolean>(
    Array.isArray(props.equipment) && props.equipment.length > 0,
  );
  const [visibleLimit, setVisibleLimit] = useState(60);
  const resetLimit = () => setVisibleLimit(60);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const targetLow = String(props.targetMuscle || '').toLowerCase();
    const equipList = onlyAllowedEquip && Array.isArray(props.equipment) ? props.equipment : [];
    const list = ARM_EXERCISES.filter((ex) => {
      if (q) {
        const en = armExerciseName(ex.id, 'en');
        const enTarget = armExerciseTargetMuscle(ex.id, 'en');
        const es = armLocalize('es', ex.name);
        const esTarget = armLocalize('es', ex.targetMuscle || '');
        const hay =
          `${ex.name} ${ex.id} ${ex.targetMuscle || ''} ${ex.equipment || ''} ${ex.substitutionGroup || ''} ${en} ${enTarget} ${es} ${esTarget} ${equipLabel(ex.equipment, locale)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (muscleFilter !== 'all') {
        const sg = String(ex.substitutionGroup || '').toLowerCase();
        const mp = String(ex.movementPattern || '').toLowerCase();
        const tm = String(ex.targetMuscle || '').toLowerCase();
        const mKey = muscleFilter.toLowerCase();
        const hit =
          sg.includes(mKey.replace('wrist_', '').replace('grip_', '')) ||
          mp.includes(mKey.split('_')[0]) ||
          tm.includes((ARM_MUSCLE_RU[muscleFilter] || '').toLowerCase().slice(0, 5));
        if (!hit) return false;
      }
      if (equipList.length > 0 && !armEquipmentAllows(String(ex.equipment || ''), equipList)) return false;
      return true;
    });
    const opts = {
      style: props.technique || '',
      level: props.level || 'intermediate',
      avoidAxialLoad: props.avoidAxialLoad,
    };
    return list
      .map((ex) => {
        let score = scoreArmExerciseCandidate(ex, opts);
        const sg = String(ex.substitutionGroup || '').toLowerCase();
        if (
          targetLow &&
          (sg.includes(targetLow.split('_')[0]) ||
            String(ex.targetMuscle || '')
              .toLowerCase()
              .includes(targetLow))
        ) {
          score += 50;
        }
        if (ex.id === props.currentExerciseId) score -= 100;
        return { ex, score };
      })
      .sort(
        (a, b) => b.score - a.score || armLocalize(locale, a.ex.name).localeCompare(armLocalize(locale, b.ex.name)),
      );
  }, [
    query,
    muscleFilter,
    onlyAllowedEquip,
    props.equipment,
    props.targetMuscle,
    props.currentExerciseId,
    props.technique,
    props.level,
    props.avoidAxialLoad,
    locale,
  ]);

  return (
    <ArmSheet open={props.open} title={swapTitle(props.title, locale)} onClose={props.onClose}>
      <div className="av2-stack" data-arm="v2-swap-sheet">
        <input
          className="av2-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            resetLimit();
          }}
          placeholder={t('Поиск: пронация, молот, пинч, блок…', 'Search: pronation, hammer, pinch, cable…')}
          aria-label={t('Поиск упражнения', 'Exercise search')}
        />
        <div className="av2-row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="av2-chip"
            aria-pressed={muscleFilter === 'all'}
            onClick={() => {
              setMuscleFilter('all');
              resetLimit();
            }}
          >
            {t('Все', 'All')} ({ARM_EXERCISES.length})
          </button>
          {ARM_MUSCLES.map((m) => (
            <button
              key={m}
              type="button"
              className="av2-chip"
              aria-pressed={muscleFilter === m}
              onClick={() => {
                setMuscleFilter(muscleFilter === m ? 'all' : m);
                resetLimit();
              }}
            >
              {muscleLabel(m, locale)}
            </button>
          ))}
        </div>
        {Array.isArray(props.equipment) && props.equipment.length > 0 ? (
          <div className="av2-row">
            <button
              type="button"
              className="av2-chip"
              aria-pressed={onlyAllowedEquip}
              onClick={() => {
                setOnlyAllowedEquip((v) => !v);
                resetLimit();
              }}
            >
              {t('Только мой инвентарь', 'Only my equipment')}
            </button>
          </div>
        ) : null}
        <div style={{ maxHeight: '52vh', overflow: 'auto', display: 'grid', gap: 6 }}>
          {candidates.length === 0 ? (
            <p className="av2-sub">
              {t('Ничего не найдено. Сбросьте фильтр или поиск.', 'Nothing found. Reset the filter or search.')}
            </p>
          ) : (
            <>
              {candidates.slice(0, visibleLimit).map(({ ex }) => {
                const why = armExerciseWhy(ex.id, engLocale);
                const isCur = ex.id === props.currentExerciseId;
                const name = armLocalize(locale, ex.name, armExerciseName(ex.id, 'en') || ex.name);
                const targetMuscle = armLocalize(
                  locale,
                  ex.targetMuscle || 'ARM',
                  armExerciseTargetMuscle(ex.id, 'en') || ex.targetMuscle || 'ARM',
                );
                return (
                  <button
                    key={ex.id}
                    type="button"
                    className="av2-card av2-card-tight"
                    style={{
                      textAlign: 'left',
                      width: '100%',
                      minHeight: 48,
                      cursor: 'pointer',
                      marginBottom: 0,
                    }}
                    onClick={() => {
                      props.onSelect(ex);
                      props.onClose();
                    }}
                  >
                    <div className="av2-row av2-row-between">
                      <strong>{name}</strong>
                      <div className="av2-row">
                        {isCur ? <ArmBadge tone="info">{t('текущее', 'current')}</ArmBadge> : null}
                        <ArmBadge>{equipLabel(ex.equipment, locale)}</ArmBadge>
                        {ex.difficulty === 'advanced' ? <ArmBadge tone="warn">{t('про', 'advanced')}</ArmBadge> : null}
                      </div>
                    </div>
                    <p className="av2-sub" style={{ marginTop: 4 }}>
                      {targetMuscle} · {why?.what ? String(why.what).slice(0, 72) : t('Каталог ARM', 'ARM catalog')}
                    </p>
                  </button>
                );
              })}
              {candidates.length > visibleLimit ? (
                <button
                  type="button"
                  className="av2-btn av2-btn-ghost"
                  data-arm="v2-swap-show-more"
                  onClick={() => setVisibleLimit((v) => v + 60)}
                >
                  {t('Показать ещё', 'Show more')} ({candidates.length - visibleLimit})
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </ArmSheet>
  );
}
