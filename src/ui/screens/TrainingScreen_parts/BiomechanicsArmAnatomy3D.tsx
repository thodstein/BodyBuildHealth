/**
 * BiomechanicsArmAnatomy3D.tsx — карточка «3D-анатомия руки» для вкладки «Армрестлинг».
 *
 * Показывает реальную локальную 3D-анатомию (`open-anatomy-{male,female}.glb` через
 * BiomechanicsOpenAnatomy3D): только выбранная сторона руки + плечевой пояс, техника
 * hook / toproll / press подсвечивает соответствующие группы мышц (amber). Честная
 * гранулярность: группы, а не отдельные мышцы; `core_anchor` — торс, в 3D-руке не
 * подсвечивается (пометка текстом). Модель статична; справочная анатомия, не диагноз.
 *
 * Тексты — RU/EN (`useLocale` + `pick`), без брендов/лицензий источников и без внешних URL.
 */
import React, { useMemo, useState } from 'react';
import { pick, useLocale } from '../../../data/interactions-labels';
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
  armTechniqueAnatomyKeys,
  type ArmAnatomySide,
} from '../../../data/biomechanics/arm-anatomy-map';
import { ARM_WRESTLING_TECHNIQUES, type ArmWrestlingTechniqueId } from '../../../data/arm-biomechanics-wrestling';
import { ARM_TECHNIQUE_LABEL } from '../../../engines/arm/arm-types';
import { ARM_TECHNIQUE_LABELS_EN } from '../../../engines/arm/arm-technique-advisor.engine';
import { ARM_BTN, ARM_BTN_ON, ARM_CARD, ARM_H, ARM_ROW, ARM_SMALL, ARM_TAG } from './BiomechanicsArmPanelShared';
import { BiomechanicsOpenAnatomy3D } from './BiomechanicsOpenAnatomy3D';
import './BiomechanicsArmAnatomy3D.css';

export interface BiomechanicsArmAnatomy3DProps {
  side?: ArmAnatomySide;
  sex?: AnatomySex;
  initialTechnique?: ArmWrestlingTechniqueId;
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
  active = true,
  className,
}) => {
  const locale = useLocale();
  const t = <T,>(ru: T, en: T): T => pick(locale, ru, en);

  const [techniqueId, setTechniqueId] = useState<ArmWrestlingTechniqueId>(initialTechnique ?? 'hook');
  const [side, setSide] = useState<ArmAnatomySide>(sideProp ?? 'r');
  const [sex, setSex] = useState<AnatomySex>(sexProp ?? 'male');
  const [pickedKey, setPickedKey] = useState<string | null>(null);

  const techKeys = useMemo(() => armTechniqueAnatomyKeys(techniqueId, side), [techniqueId, side]);
  const visibleKeys = useMemo(() => armAnatomyVisibleKeys(side, techKeys.armKeys), [side, techKeys]);
  const focus = useMemo(() => armAnatomyFocus(side, sex), [side, sex]);

  const techniqueLabel = (id: ArmWrestlingTechniqueId): string =>
    locale === 'en' ? (ARM_TECHNIQUE_LABELS_EN[id] ?? id) : (ARM_TECHNIQUE_LABEL[id] ?? id);
  const sideLabel = (s: ArmAnatomySide): string => (s === 'l' ? t('Левая', 'Left') : t('Правая', 'Right'));
  const sexLabel = (s: AnatomySex): string => (s === 'male' ? t('Муж', 'Male') : t('Жен', 'Female'));

  const chooseTechnique = (id: ArmWrestlingTechniqueId) => {
    setTechniqueId(id);
    setPickedKey(null);
  };
  const chooseSide = (next: ArmAnatomySide) => {
    setSide(next);
    setPickedKey(null);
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
          {t('АРМРЕСТЛИНГ · 3D-АНАТОМИЯ', 'ARMWRESTLING · 3D ANATOMY')}
        </div>
        <h4 style={ARM_H}>{t('3D-анатомия руки', 'Arm 3D anatomy')}</h4>
        <div style={ARM_SMALL}>
          {t(
            'Локальная 3D-модель: выбранная сторона руки и плечевой пояс; техника подсвечивает группы мышц. Модель статична — справочная анатомия, не диагноз.',
            'Local 3D model: the selected side of the arm and shoulder girdle; the technique highlights muscle groups. Static model — reference anatomy, not a diagnosis.',
          )}
        </div>
      </div>

      <div className="bia-controls">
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
        </div>
      </div>

      <div className="bia-stage">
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
          locale={locale === 'en' ? 'en' : 'ru'}
          fallbackText={t(ARM_ANATOMY_FALLBACK_RU, ARM_ANATOMY_FALLBACK_EN)}
          fallbackKicker={t('3D-АНАТОМИЯ НЕДОСТУПНА', '3D ANATOMY UNAVAILABLE')}
          badgeTitle={t(ARM_ANATOMY_BADGE_RU, ARM_ANATOMY_BADGE_EN)}
          hintText={t(ARM_ANATOMY_HINT_RU, ARM_ANATOMY_HINT_EN)}
        />
      </div>

      <div data-arm="arm-anatomy-3d-groups" className="bia-groups">
        <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
          {t('Подсвеченные группы', 'Highlighted groups')} · {techniqueLabel(techniqueId)} · {sideLabel(side)}
        </div>
        <ul className="bia-groups-list">
          {techKeys.armKeys.map((key) => (
            <li key={key} className="bia-group-chip" data-anatomy-key={key} style={ARM_TAG}>
              {armAnatomyGroupLabel(key, locale)}
            </li>
          ))}
        </ul>
        {techKeys.unmappedMuscles.length > 0 && (
          <div data-arm="arm-anatomy-3d-unmapped" style={{ ...ARM_SMALL, marginTop: 6 }}>
            {t('Не сопоставлены с 3D-группами', 'Not mapped to 3D groups')}: {techKeys.unmappedMuscles.join(', ')}
          </div>
        )}
      </div>

      {techKeys.torsoKeys.length > 0 && (
        <div data-arm="arm-anatomy-3d-torso" className="bia-torso" style={{ ...ARM_SMALL, marginTop: 8 }}>
          <div>{t(ARM_ANATOMY_EMPTY_TORSO_RU, ARM_ANATOMY_EMPTY_TORSO_EN)}</div>
          <div style={{ marginTop: 2 }}>
            {t('Вне руки (торс)', 'Outside the arm (torso)')}:{' '}
            {techKeys.torsoKeys.map((key) => armAnatomyGroupLabel(key, locale)).join(' · ')}
          </div>
        </div>
      )}

      <div
        data-arm="arm-anatomy-picked"
        data-picked-key={pickedKey ?? undefined}
        className="bia-picked"
        aria-live="polite"
        style={{ ...ARM_SMALL, marginTop: 8 }}
      >
        {pickedKey
          ? `${t('Выбрано в 3D', 'Picked in 3D')}: ${armAnatomyGroupLabel(pickedKey, locale)}`
          : t(
              'Клик по мышце в 3D — здесь появится подпись группы.',
              'Click a muscle in 3D — the group label appears here.',
            )}
      </div>

      <div data-arm="arm-anatomy-3d-note" className="bia-note" style={{ ...ARM_SMALL, marginTop: 8 }}>
        {t(ARM_ANATOMY_GRANULARITY_RU, ARM_ANATOMY_GRANULARITY_EN)}
      </div>
      <div data-arm="arm-anatomy-3d-model-note" style={{ ...ARM_SMALL, marginTop: 4 }}>
        {t(ARM_ANATOMY_BADGE_RU, ARM_ANATOMY_BADGE_EN)} · {t('не диагноз', 'not a diagnosis')}
      </div>
    </section>
  );
};

export default BiomechanicsArmAnatomy3D;
