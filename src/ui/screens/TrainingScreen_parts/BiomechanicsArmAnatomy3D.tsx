/**
 * BiomechanicsArmAnatomy3D.tsx — карточка «3D-анатомия руки» для вкладки «Армрестлинг».
 *
 * Показывает реальную локальную 3D-анатомию (`open-anatomy-{male,female}.glb` через
 * BiomechanicsOpenAnatomy3D): только выбранная сторона руки + плечевой пояс, техника
 * hook / toproll / press подсвечивает соответствующие группы мышц (amber). Честная
 * гранулярность: группы, а не отдельные мышцы; `core_anchor` — торс, в 3D-руке не
 * подсвечивается (пометка текстом). Модель статична; справочная анатомия, не диагноз.
 *
 * Тексты — RU/EN/ES через язык ARM (`useArmLang` + `armLocalize`: EN/ES-словари ARM-слоя),
 * без брендов/лицензий источников и без внешних URL.
 */
import React, { useMemo, useState } from 'react';
import { armLocalize, useArmLang } from '../../../data/arm-i18n';
import type { AnatomySex } from '../../../data/biomechanics/open-anatomy-map';
import {
  ARM_ANATOMY_BADGE_EN,
  ARM_ANATOMY_BADGE_RU,
  ARM_ANATOMY_EMPTY_TORSO_EN,
  ARM_ANATOMY_EMPTY_TORSO_RU,
  ARM_ANATOMY_FALLBACK_EN,
  ARM_ANATOMY_FALLBACK_RU,
  ARM_ANATOMY_GRANULARITY_EN,
  ARM_ANATOMY_GRANULARITY_RU,
  ARM_ANATOMY_HINT_EN,
  ARM_ANATOMY_HINT_RU,
  armAnatomyFocus,
  armAnatomyGroupLabel,
  armAnatomyVisibleKeys,
  armMuscleAnatomyKeys,
  armTechniqueAnatomyKeys,
  type ArmAnatomySide,
} from '../../../data/biomechanics/arm-anatomy-map';
import { ARM_WRESTLING_TECHNIQUES, type ArmWrestlingTechniqueId } from '../../../data/arm-biomechanics-wrestling';
import {
  ARM_MUSCLE_BADGE_EN,
  ARM_MUSCLE_BADGE_RU,
  ARM_MUSCLE_FALLBACK_EN,
  ARM_MUSCLE_FALLBACK_RU,
  ARM_MUSCLE_GRANULARITY_EN,
  ARM_MUSCLE_GRANULARITY_RU,
  ARM_MUSCLE_HINT_EN,
  ARM_MUSCLE_HINT_RU,
  ARM_MUSCLE_OUTSIDE_NOTE_EN,
  ARM_MUSCLE_OUTSIDE_NOTE_RU,
  armMuscleMeshLabel,
  armTechniqueMuscleLabels,
  armTechniqueMuscleMeshes,
} from '../../../data/biomechanics/arm-muscle-meshes';
import { ARM_MUSCLE_EN } from '../../../data/arm-programs-en';
import { ARM_MUSCLE_RU, ARM_TECHNIQUE_LABEL } from '../../../engines/arm/arm-types';
import { ARM_TECHNIQUE_LABELS_EN } from '../../../engines/arm/arm-technique-advisor.engine';
import { ARM_BTN, ARM_BTN_ON, ARM_CARD, ARM_H, ARM_ROW, ARM_SMALL, ARM_TAG } from './BiomechanicsArmPanelShared';
import { BiomechanicsOpenAnatomy3D } from './BiomechanicsOpenAnatomy3D';
import {
  ArmMuscles3D,
  resolveArmMuscleLabelsForKeys,
  resolveArmMuscleMeshesForKeys,
  type ArmMusclesPicked,
} from './ArmMuscles3D';
import './BiomechanicsArmAnatomy3D.css';

export interface BiomechanicsArmAnatomy3DProps {
  side?: ArmAnatomySide;
  sex?: AnatomySex;
  initialTechnique?: ArmWrestlingTechniqueId;
  /** Режим по умолчанию ('groups' для армрестлинга, 'muscles' для детальной визуализации хвата армлифтинга). */
  initialViewMode?: 'groups' | 'muscles';
  /** Произвольный набор ключей ARM-мышц (напр. активные мышцы выбранного снаряда армлифтинга). */
  customMuscleKeys?: readonly string[];
  /** Подпись активного снаряда/профиля при использовании `customMuscleKeys`. */
  customLabel?: string;
  /** Кикер карточки в кастомном режиме (напр. «АРМЛИФТИНГ · 3D-ХВАТ»). */
  customKicker?: string;
  active?: boolean;
  className?: string;
}

const SIDES: readonly ArmAnatomySide[] = ['r', 'l'];
const SEXES: readonly AnatomySex[] = ['male', 'female'];

const CHIP_BTN: React.CSSProperties = { ...ARM_BTN, textAlign: 'center' };
const CHIP_BTN_ON: React.CSSProperties = { ...ARM_BTN_ON, textAlign: 'center' };

export const BiomechanicsArmAnatomy3D: React.FC<BiomechanicsArmAnatomy3DProps> = ({
  side: sideProp,
  sex: sexProp,
  initialTechnique,
  initialViewMode,
  customMuscleKeys,
  customLabel,
  customKicker,
  active = true,
  className,
}) => {
  const lang = useArmLang();
  const t = (ru: string, en: string): string => armLocalize(lang, ru, en);
  const dataLocale: 'ru' | 'en' = lang === 'ru' ? 'ru' : 'en';
  const isCustom = Array.isArray(customMuscleKeys) && customMuscleKeys.length > 0;

  const [techniqueId, setTechniqueId] = useState<ArmWrestlingTechniqueId>(initialTechnique ?? 'hook');
  const [side, setSide] = useState<ArmAnatomySide>(sideProp ?? 'r');
  const [sex, setSex] = useState<AnatomySex>(sexProp ?? 'male');
  const [viewMode, setViewMode] = useState<'groups' | 'muscles'>(initialViewMode ?? 'groups');
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const [pickedMuscle, setPickedMuscle] = useState<ArmMusclesPicked | null>(null);

  const techKeys = useMemo(() => {
    if (!isCustom) return armTechniqueAnatomyKeys(techniqueId, side);
    const armKeys: string[] = [];
    const torsoKeys: string[] = [];
    const unmappedMuscles: string[] = [];
    for (const rawKey of customMuscleKeys ?? []) {
      const normalized = rawKey === 'finger_flexors' ? 'grip_support' : rawKey;
      const resolved = armMuscleAnatomyKeys(normalized, side);
      if (resolved.length === 0) {
        if (!unmappedMuscles.includes(rawKey)) unmappedMuscles.push(rawKey);
        continue;
      }
      for (const k of resolved) {
        if (k === 'abdominal_muscles') {
          if (!torsoKeys.includes(k)) torsoKeys.push(k);
        } else if (!armKeys.includes(k)) {
          armKeys.push(k);
        }
      }
    }
    return { anatomyKeys: [...armKeys, ...torsoKeys], armKeys, torsoKeys, unmappedMuscles };
  }, [isCustom, customMuscleKeys, techniqueId, side]);
  const visibleKeys = useMemo(() => armAnatomyVisibleKeys(side, techKeys.armKeys), [side, techKeys]);
  const focus = useMemo(() => armAnatomyFocus(side, sex), [side, sex]);
  const muscleLabels = useMemo(() => {
    const ru = isCustom
      ? resolveArmMuscleLabelsForKeys(customMuscleKeys ?? [], side, 'ru')
      : armTechniqueMuscleLabels(techniqueId, side, 'ru');
    if (lang === 'ru') return ru;
    const en = isCustom
      ? resolveArmMuscleLabelsForKeys(customMuscleKeys ?? [], side, 'en')
      : armTechniqueMuscleLabels(techniqueId, side, 'en');
    if (lang === 'en') return en;
    return ru.map((label, i) => armLocalize('es', label, en[i] ?? label));
  }, [isCustom, customMuscleKeys, techniqueId, side, lang]);
  const musclesOutside = useMemo(
    () =>
      isCustom
        ? resolveArmMuscleMeshesForKeys(customMuscleKeys ?? [], side).unmappedArmKeys
        : armTechniqueMuscleMeshes(techniqueId, side).unmappedArmKeys,
    [isCustom, customMuscleKeys, techniqueId, side],
  );

  const techniqueLabel = (id: ArmWrestlingTechniqueId): string =>
    armLocalize(lang, ARM_TECHNIQUE_LABEL[id] ?? id, ARM_TECHNIQUE_LABELS_EN[id] ?? id);
  const groupLabel = (key: string): string =>
    armLocalize(lang, armAnatomyGroupLabel(key, 'ru'), armAnatomyGroupLabel(key, 'en'));
  const muscleName = (key: string): string => armLocalize(lang, ARM_MUSCLE_RU[key] || key, ARM_MUSCLE_EN[key] || key);
  const muscleMeshLabel = (base: string): string =>
    armLocalize(lang, armMuscleMeshLabel(base, 'ru'), armMuscleMeshLabel(base, 'en'));
  const sideLabel = (s: ArmAnatomySide): string => (s === 'l' ? t('Левая', 'Left') : t('Правая', 'Right'));
  const sexLabel = (s: AnatomySex): string => (s === 'male' ? t('Муж', 'Male') : t('Жен', 'Female'));

  const chooseTechnique = (id: ArmWrestlingTechniqueId) => {
    setTechniqueId(id);
    setPickedKey(null);
    setPickedMuscle(null);
  };
  const chooseSide = (next: ArmAnatomySide) => {
    setSide(next);
    setPickedKey(null);
    setPickedMuscle(null);
  };
  const chooseMode = (next: 'groups' | 'muscles') => {
    setViewMode(next);
    setPickedKey(null);
    setPickedMuscle(null);
  };

  const rootClass = className ? `bia-card ${className}` : 'bia-card';

  return (
    <section
      className={rootClass}
      data-arm="arm-anatomy-3d"
      aria-label={t('3D-анатомия руки', 'Arm 3D anatomy')}
      style={ARM_CARD}
    >
      <div className="bia-head">
        <div style={{ ...ARM_SMALL, fontWeight: 800, letterSpacing: 0.5 }}>
          {customKicker ?? t('АРМРЕСТЛИНГ · 3D-АНАТОМИЯ', 'ARMWRESTLING · 3D ANATOMY')}
        </div>
        <h4 style={ARM_H}>
          {customLabel
            ? `${t('3D-анатомия руки', 'Arm 3D anatomy')} · ${customLabel}`
            : t('3D-анатомия руки', 'Arm 3D anatomy')}
        </h4>
        <div style={ARM_SMALL}>
          {viewMode === 'muscles'
            ? t(
                'Детальная локальная 3D-модель: отдельные мышцы выбранной стороны руки и плечевого пояса; техника подсвечивает конкретные мышцы. Модель статична — справочная анатомия, не диагноз.',
                'Detailed local 3D model: individual muscles of the selected arm side and shoulder girdle; the technique highlights specific muscles. Static model — reference anatomy, not a diagnosis.',
              )
            : t(
                'Локальная 3D-модель: выбранная сторона руки и плечевой пояс; техника подсвечивает группы мышц. Модель статична — справочная анатомия, не диагноз.',
                'Local 3D model: the selected side of the arm and shoulder girdle; the technique highlights muscle groups. Static model — reference anatomy, not a diagnosis.',
              )}
        </div>
      </div>

      <div className="bia-controls">
        <div
          className="bia-chip-row"
          role="group"
          aria-label={t('Режим 3D-модели', '3D model mode')}
          data-arm="arm-anatomy-3d-mode"
        >
          <button
            type="button"
            data-mode="groups"
            aria-pressed={viewMode === 'groups'}
            style={viewMode === 'groups' ? CHIP_BTN_ON : CHIP_BTN}
            onClick={() => chooseMode('groups')}
          >
            {t('Группы', 'Groups')}
          </button>
          <button
            type="button"
            data-mode="muscles"
            aria-pressed={viewMode === 'muscles'}
            style={viewMode === 'muscles' ? CHIP_BTN_ON : CHIP_BTN}
            onClick={() => chooseMode('muscles')}
          >
            {t('Мышцы (детально)', 'Muscles (detailed)')}
          </button>
        </div>
        {!isCustom && (
          <div
            className="bia-row"
            role="group"
            aria-label={t('Техника', 'Technique')}
            data-arm="arm-anatomy-3d-technique"
          >
            {ARM_WRESTLING_TECHNIQUES.map((tech) => (
              <button
                key={tech.id}
                type="button"
                data-technique={tech.id}
                aria-pressed={techniqueId === tech.id}
                style={techniqueId === tech.id ? CHIP_BTN_ON : CHIP_BTN}
                onClick={() => chooseTechnique(tech.id)}
              >
                {techniqueLabel(tech.id)}
              </button>
            ))}
          </div>
        )}
        <div className="bia-row">
          <div className="bia-chip-row" role="group" aria-label={t('Сторона', 'Side')} data-arm="arm-anatomy-3d-side">
            {SIDES.map((s) => (
              <button
                key={s}
                type="button"
                data-side={s}
                aria-pressed={side === s}
                style={side === s ? CHIP_BTN_ON : CHIP_BTN}
                onClick={() => chooseSide(s)}
              >
                {sideLabel(s)}
              </button>
            ))}
          </div>
          {viewMode === 'groups' && (
            <div
              className="bia-chip-row"
              role="group"
              aria-label={t('Пол модели', 'Model sex')}
              data-arm="arm-anatomy-3d-sex"
            >
              {SEXES.map((s) => (
                <button
                  key={s}
                  type="button"
                  data-sex={s}
                  aria-pressed={sex === s}
                  style={sex === s ? CHIP_BTN_ON : CHIP_BTN}
                  onClick={() => setSex(s)}
                >
                  {sexLabel(s)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bia-stage">
        {viewMode === 'muscles' ? (
          <ArmMuscles3D
            side={side}
            techniqueId={techniqueId}
            highlightMuscleKeys={isCustom ? customMuscleKeys : undefined}
            locale={dataLocale}
            active={active}
            fallbackText={t(ARM_MUSCLE_FALLBACK_RU, ARM_MUSCLE_FALLBACK_EN)}
            fallbackKicker={t('3D-МЫШЦЫ НЕДОСТУПНЫ', '3D MUSCLES UNAVAILABLE')}
            badgeText={t(ARM_MUSCLE_BADGE_RU, ARM_MUSCLE_BADGE_EN)}
            hintText={t(ARM_MUSCLE_HINT_RU, ARM_MUSCLE_HINT_EN)}
            onPickMuscle={(info) => setPickedMuscle(info)}
          />
        ) : (
          <BiomechanicsOpenAnatomy3D
            sex={sex}
            visibleKeys={visibleKeys}
            highlightedAnatomyKeys={techKeys.armKeys}
            focusTarget={focus.target}
            focusDistance={focus.distance}
            showSkin={false}
            showSkeleton
            showMuscles
            showOrgans={false}
            showVessels={false}
            showNerves={false}
            showHeatmap={false}
            showLabels={false}
            showCom={false}
            showGrid={false}
            active={active}
            onPickAnatomyKey={(key) => setPickedKey(key)}
            locale={dataLocale}
            fallbackText={t(ARM_ANATOMY_FALLBACK_RU, ARM_ANATOMY_FALLBACK_EN)}
            fallbackKicker={t('3D-АНАТОМИЯ НЕДОСТУПНА', '3D ANATOMY UNAVAILABLE')}
            badgeTitle={t(ARM_ANATOMY_BADGE_RU, ARM_ANATOMY_BADGE_EN)}
            hintText={t(ARM_ANATOMY_HINT_RU, ARM_ANATOMY_HINT_EN)}
          />
        )}
      </div>

      {viewMode === 'muscles' ? (
        <div data-arm="arm-anatomy-3d-muscles" className="bia-groups">
          <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            {t('Подсвеченные мышцы', 'Highlighted muscles')} · {customLabel ?? techniqueLabel(techniqueId)} ·{' '}
            {sideLabel(side)}
          </div>
          <ul className="bia-groups-list">
            {muscleLabels.map((label) => (
              <li key={label} className="bia-group-chip" style={ARM_TAG}>
                {label}
              </li>
            ))}
          </ul>
          {musclesOutside.length > 0 && (
            <div data-arm="arm-anatomy-3d-muscles-outside" style={{ ...ARM_SMALL, marginTop: 6 }}>
              {t(ARM_MUSCLE_OUTSIDE_NOTE_RU, ARM_MUSCLE_OUTSIDE_NOTE_EN)}:{' '}
              {musclesOutside.map((key) => muscleName(key)).join(' · ')}
            </div>
          )}
          <div data-arm="arm-anatomy-3d-muscles-sex-note" style={{ ...ARM_SMALL, marginTop: 6 }}>
            {t(
              'Детальный мышечный набор — одна анатомическая модель (мужская); переключатель пола относится к режиму «Группы».',
              'The detailed muscle set is one anatomical model (male); the sex switch applies to the Groups mode.',
            )}
          </div>
        </div>
      ) : (
        <div data-arm="arm-anatomy-3d-groups" className="bia-groups">
          <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            {t('Подсвеченные группы', 'Highlighted groups')} · {customLabel ?? techniqueLabel(techniqueId)} ·{' '}
            {sideLabel(side)}
          </div>
          <ul className="bia-groups-list">
            {techKeys.armKeys.map((key) => (
              <li key={key} className="bia-group-chip" data-anatomy-key={key} style={ARM_TAG}>
                {groupLabel(key)}
              </li>
            ))}
          </ul>
          {techKeys.unmappedMuscles.length > 0 && (
            <div data-arm="arm-anatomy-3d-unmapped" style={{ ...ARM_SMALL, marginTop: 6 }}>
              {t('Не сопоставлены с 3D-группами', 'Not mapped to 3D groups')}: {techKeys.unmappedMuscles.join(', ')}
            </div>
          )}
        </div>
      )}

      {techKeys.torsoKeys.length > 0 && (
        <div data-arm="arm-anatomy-3d-torso" className="bia-torso" style={{ ...ARM_SMALL, marginTop: 8 }}>
          <div>{t(ARM_ANATOMY_EMPTY_TORSO_RU, ARM_ANATOMY_EMPTY_TORSO_EN)}</div>
          <div style={{ marginTop: 2 }}>
            {t('Вне руки (торс)', 'Outside the arm (torso)')}:{' '}
            {techKeys.torsoKeys.map((key) => groupLabel(key)).join(' · ')}
          </div>
        </div>
      )}

      <div
        data-arm="arm-anatomy-picked"
        data-picked-key={pickedKey ?? undefined}
        data-picked-muscle={pickedMuscle?.base ?? undefined}
        className="bia-picked"
        aria-live="polite"
        style={{ ...ARM_SMALL, marginTop: 8 }}
      >
        {viewMode === 'muscles'
          ? pickedMuscle
            ? `${t('Выбрано в 3D', 'Picked in 3D')}: ${muscleMeshLabel(pickedMuscle.base)}`
            : t(
                'Клик по мышце в 3D — здесь появится подпись мышцы.',
                'Click a muscle in 3D — the muscle label appears here.',
              )
          : pickedKey
            ? `${t('Выбрано в 3D', 'Picked in 3D')}: ${groupLabel(pickedKey)}`
            : t(
                'Клик по мышце в 3D — здесь появится подпись группы.',
                'Click a muscle in 3D — the group label appears here.',
              )}
      </div>

      <div data-arm="arm-anatomy-3d-note" className="bia-note" style={{ ...ARM_SMALL, marginTop: 8 }}>
        {viewMode === 'muscles'
          ? t(ARM_MUSCLE_GRANULARITY_RU, ARM_MUSCLE_GRANULARITY_EN)
          : t(ARM_ANATOMY_GRANULARITY_RU, ARM_ANATOMY_GRANULARITY_EN)}
      </div>
      <div data-arm="arm-anatomy-3d-model-note" style={{ ...ARM_SMALL, marginTop: 4 }}>
        {t(ARM_ANATOMY_BADGE_RU, ARM_ANATOMY_BADGE_EN)} · {t('не диагноз', 'not a diagnosis')}
      </div>
    </section>
  );
};

export default BiomechanicsArmAnatomy3D;
