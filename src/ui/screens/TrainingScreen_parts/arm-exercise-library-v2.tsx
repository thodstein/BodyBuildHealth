/**
 * arm-exercise-library-v2.tsx — библиотека 167 ARM-упражнений для пользователя:
 * поиск, фильтры по зоне/оборудованию, карточка с «что/зачем/ошибка», инструкцией,
 * безопасностью, альтернативами и источниками. Офлайн, без внешних запросов.
 */
import React, { useMemo, useState } from 'react';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import type { Exercise } from '../../../core/types';
import { ARM_ES, armLocalize, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import {
  ARM_EXERCISES_EN,
  armExerciseName,
  armExerciseTargetMuscle,
  type ArmLocale,
} from '../../../engines/arm/arm-exercises-en';
import { armExerciseWhy, type ArmExerciseWhy } from '../../../engines/arm/arm-exercise-why';
import { armExerciseInstruction, type ArmExerciseInstruction } from '../../../engines/arm/arm-exercise-instructions';
import { armExerciseQuality, type ArmExerciseQuality } from '../../../engines/arm/arm-exercise-quality';
import { armExerciseGuide, type ArmExerciseGuide } from '../../../engines/arm/arm-exercise-guide';
import {
  ARM_EQUIP_RU,
  ARM_EXERCISE_DIFFICULTY_RU,
  ARM_EXERCISE_TYPE_RU,
  ARM_JOINT_STRESS_RU,
  ARM_TABLE_TRANSFER_RU,
} from './arm-labels-ru';
import { ArmBadge, ArmEmptyState, ArmSheet } from './arm-ui-states';
import { ArmExerciseMedia } from './arm-exercise-media';
import { ARM_EXERCISE_MEDIA_MAP, isArm3dDemoKind } from '../../../data/exercise-arm-media';

interface ExerciseRow {
  ex: Exercise;
  name: string;
  targetMuscle: string;
  why: ArmExerciseWhy | null;
  instruction: ArmExerciseInstruction | null;
  quality: ArmExerciseQuality | null;
  guide: ArmExerciseGuide | null;
  group: string;
}

const GROUP_OF_SUB: Record<string, string> = {
  cup_iso: 'wrist',
  wrist_ext: 'wrist',
  wrist_roll: 'wrist',
  ulnar_iso: 'wrist',
  radial_iso: 'wrist',
  thumb_iso: 'wrist',
  pronation: 'rot',
  supination: 'rot',
  pron_sup: 'rot',
  rising: 'rot',
  side_press: 'table',
  back_drag: 'table',
  hook_drag: 'table',
  grip_support: 'grip',
  grip_pinch: 'grip',
  grip_crush: 'grip',
  hammer: 'arms',
  bicep_curl: 'arms',
  bicep_curl_long: 'arms',
  bicep_curl_short: 'arms',
  reverse_curl: 'arms',
  shoulder_ext: 'arms',
  shoulder_int: 'arms',
  core_anti: 'core',
  legs_anchor: 'core',
};

const GROUPS: Array<{ id: string; ru: string; en: string }> = [
  { id: 'all', ru: 'Все зоны', en: 'All zones' },
  { id: 'wrist', ru: 'Кисть и предплечье', en: 'Wrist & forearm' },
  { id: 'rot', ru: 'Пронация / супинация', en: 'Pronation / supination' },
  { id: 'table', ru: 'Стол и давление', en: 'Table & pressure' },
  { id: 'grip', ru: 'Хват и снаряды', en: 'Grip & tools' },
  { id: 'arms', ru: 'Бицепс и плечо', en: 'Biceps & shoulder' },
  { id: 'core', ru: 'Кор и ноги', en: 'Core & legs' },
];

const EQUIPMENT_ORDER = ['dumbbell', 'cable', 'band', 'barbell', 'grip_tool', 'machine', 'kettlebell', 'bodyweight'];

const INST_EVIDENCE: Record<string, { ru: string; en: string }> = {
  practice: { ru: 'практика (с PMID/DOI)', en: 'practice (with PMID/DOI)' },
  heuristic: { ru: 'эвристика', en: 'heuristic' },
  project_method: { ru: 'методика проекта', en: 'project method' },
};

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
const DIFFICULTY_EN: Record<string, string> = {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  enhanced: 'enhanced',
};
const TYPE_EN: Record<string, string> = {
  compound: 'compound',
  isolation: 'isolation',
  static: 'isometric',
  cardio: 'cardio',
  mobility: 'mobility',
};
const JOINT_STRESS_EN: Record<string, string> = {
  low: 'low joint stress',
  medium: 'medium joint stress',
  high: 'high joint stress',
};
const TABLE_TRANSFER_EN: Record<string, string> = {
  direct: 'direct table transfer',
  partial: 'partial table transfer',
  general: 'general base',
};

function mapLabel(
  mapRu: Record<string, string>,
  mapEn: Record<string, string>,
  value: unknown,
  locale: ArmLang,
  fallback = '—',
): string {
  const key = String(value ?? '').trim();
  if (!key) return fallback;
  const lk = key.toLowerCase();
  const ru = mapRu[key] || mapRu[lk] || key;
  const en = mapEn[key] || mapEn[lk] || ru;
  if (locale === 'ru') return ru;
  if (locale === 'en') return en;
  const direct = ARM_ES[ru];
  if (direct != null) return direct;
  return ARM_ES[ru.replace(/\s+/g, ' ').trim()] ?? en;
}

function buildRows(locale: ArmLang): ExerciseRow[] {
  const engLocale: ArmLocale = locale === 'ru' ? 'ru' : 'en';
  return ARM_EXERCISES.map((ex) => ({
    ex,
    name: armLocalize(locale, armExerciseName(ex.id, 'ru'), armExerciseName(ex.id, 'en')),
    targetMuscle: armLocalize(locale, armExerciseTargetMuscle(ex.id, 'ru'), armExerciseTargetMuscle(ex.id, 'en')),
    why: armExerciseWhy(ex.id, engLocale),
    instruction: armExerciseInstruction(ex.id, engLocale),
    quality: armExerciseQuality(ex.id, engLocale),
    guide: armExerciseGuide(ex.id, engLocale),
    group: GROUP_OF_SUB[String(ex.substitutionGroup || '')] || 'arms',
  }));
}

function groupLabel(id: string, locale: ArmLang): string {
  const g = GROUPS.find((x) => x.id === id);
  if (!g) return armPick(locale, 'Другое', 'Other');
  return armPick(locale, g.ru, g.en);
}

function evidenceLabel(evidence: string, locale: ArmLang): string {
  const ev = INST_EVIDENCE[evidence];
  if (!ev) return armPick(locale, 'методика', 'method');
  return armPick(locale, ev.ru, ev.en);
}

export function ArmExerciseLibraryV2(props: { onBack: () => void }) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');
  const [equip, setEquip] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rows = useMemo(() => buildRows(locale), [locale]);

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (group !== 'all' && r.group !== group) return false;
      if (equip !== 'all' && String(r.ex.equipment || '') !== equip) return false;
      if (!query) return true;
      const en = ARM_EXERCISES_EN[r.ex.id];
      const esName = armLocalize('es', r.ex.name);
      const esTarget = armLocalize('es', r.ex.targetMuscle || '');
      const hay =
        `${r.ex.name} ${r.ex.id} ${r.ex.targetMuscle || ''} ${r.ex.technique || ''} ${r.ex.comments || ''} ${r.ex.substitutionGroup || ''} ${r.name} ${r.targetMuscle} ${en?.name || ''} ${en?.targetMuscle || ''} ${en?.technique || ''} ${en?.comments || ''} ${esName} ${esTarget} ${r.why?.what || ''} ${r.why?.why || ''}`.toLowerCase();
      return hay.includes(query);
    });
  }, [rows, q, group, equip]);

  const selected = selectedId ? rows.find((r) => r.ex.id === selectedId) || null : null;
  const activeFilters = (group !== 'all' ? 1 : 0) + (equip !== 'all' ? 1 : 0);

  const resetFilters = () => {
    setQ('');
    setGroup('all');
    setEquip('all');
  };

  return (
    <div data-arm="v2-exercise-library">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">
            {t('Упражнения ARM', 'ARM exercises')} · {ARM_EXERCISES.length}
          </h2>
          <p className="av2-sub">
            {t(
              'Полный каталог: техника, «что/зачем/ошибка», безопасность, альтернативы и ориентиры отдыха. Работает офлайн.',
              'Full catalog: technique, "what/why/mistake", safety, alternatives and rest guidance. Works offline.',
            )}
          </p>
        </div>
        <div className="av2-actions">
          <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onBack}>
            {t('← На главную', '← Home')}
          </button>
        </div>
      </div>

      <div className="av2-card av2-card-tight">
        <div className="av2-filter-row">
          <input
            className="av2-input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t(
              'Поиск: кисть, пронация, rolling thunder, хват…',
              'Search: wrist, pronation, rolling thunder, grip…',
            )}
            aria-label={t('Поиск по упражнениям ARM', 'Search ARM exercises')}
          />
          {activeFilters > 0 ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={resetFilters}>
              {t('Сбросить', 'Reset')} ({activeFilters})
            </button>
          ) : null}
        </div>
        <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label={t('Зона упражнения', 'Exercise zone')}>
          {GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              className="av2-chip av2-chip-sm"
              aria-pressed={group === g.id}
              onClick={() => setGroup(g.id)}
            >
              {t(g.ru, g.en)}
            </button>
          ))}
        </div>
        <div
          className="av2-scroll-row av2-chip-scroll"
          role="group"
          aria-label={t('Оборудование упражнения', 'Exercise equipment')}
        >
          <button
            type="button"
            className="av2-chip av2-chip-sm"
            aria-pressed={equip === 'all'}
            onClick={() => setEquip('all')}
          >
            {t('Любой инвентарь', 'Any equipment')}
          </button>
          {EQUIPMENT_ORDER.filter((id) => rows.some((r) => r.ex.equipment === id)).map((id) => (
            <button
              key={id}
              type="button"
              className="av2-chip av2-chip-sm"
              aria-pressed={equip === id}
              onClick={() => setEquip(id)}
            >
              {mapLabel(ARM_EQUIP_RU, EQUIP_EN, id, locale)}
            </button>
          ))}
        </div>
        <p className="av2-sub" style={{ marginTop: 8 }} data-arm="v2-exercise-count">
          {t('Показано:', 'Showing:')} {list.length} {t('из', 'of')} {ARM_EXERCISES.length}
          {q.trim() ? t(` · запрос «${q.trim()}»`, ` · query "${q.trim()}"`) : ''}
        </p>
      </div>

      {list.length === 0 ? (
        <ArmEmptyState
          title={t('Упражнения не найдены', 'No exercises found')}
          text={t(
            'Измените запрос или сбросьте фильтры — в каталоге 167 упражнений по всем зонам ARM.',
            'Change the query or reset filters — the catalog has 167 exercises across all ARM zones.',
          )}
          actionLabel={t('Сбросить фильтры', 'Reset filters')}
          onAction={resetFilters}
        />
      ) : (
        <div className="av2-exercise-grid">
          {list.map((r) => (
            <button
              key={r.ex.id}
              type="button"
              className="av2-exercise-card"
              data-arm="v2-exercise-card"
              onClick={() => setSelectedId(r.ex.id)}
            >
              <ArmExerciseMedia exerciseId={r.ex.id} compact />
              <span className="av2-exercise-card-head">
                <span className="av2-exercise-card-name">{r.name}</span>
                {r.quality ? (
                  <span
                    className="av2-badge av2-badge-info"
                    title={t('Эвристика стимул/усталость, не норма', 'Stimulus/fatigue heuristic, not a norm')}
                  >
                    Tier {r.quality.tier} · SFR {r.quality.sfr}/5
                  </span>
                ) : null}
              </span>
              <span className="av2-sub">{r.targetMuscle || 'ARM'}</span>
              <span className="av2-row" style={{ gap: 6 }}>
                <ArmBadge>{mapLabel(ARM_EQUIP_RU, EQUIP_EN, r.ex.equipment, locale)}</ArmBadge>
                <ArmBadge>{groupLabel(r.group, locale)}</ArmBadge>
                <ArmBadge>{mapLabel(ARM_EXERCISE_DIFFICULTY_RU, DIFFICULTY_EN, r.ex.difficulty, locale)}</ArmBadge>
              </span>
              {r.why?.why ? <span className="av2-exercise-why">{r.why.why}</span> : null}
              <span className="av2-exercise-open">{t('Открыть технику →', 'Open technique →')}</span>
            </button>
          ))}
        </div>
      )}

      <ArmSheet
        open={!!selected}
        onClose={() => setSelectedId(null)}
        title={selected?.name || t('Упражнение', 'Exercise')}
      >
        {selected ? (
          <div data-arm="v2-exercise-detail">
            <div className="av2-row" style={{ marginBottom: 8 }}>
              <ArmBadge tone="info">{selected.targetMuscle || 'ARM'}</ArmBadge>
              <ArmBadge>{mapLabel(ARM_EQUIP_RU, EQUIP_EN, selected.ex.equipment, locale)}</ArmBadge>
              <ArmBadge>{groupLabel(selected.group, locale)}</ArmBadge>
              <ArmBadge>{mapLabel(ARM_EXERCISE_DIFFICULTY_RU, DIFFICULTY_EN, selected.ex.difficulty, locale)}</ArmBadge>
              <ArmBadge>{mapLabel(ARM_EXERCISE_TYPE_RU, TYPE_EN, selected.ex.type, locale)}</ArmBadge>
              {selected.ex.jointStress ? (
                <ArmBadge tone={selected.ex.jointStress === 'high' ? 'warn' : 'muted'}>
                  {mapLabel(
                    ARM_JOINT_STRESS_RU,
                    JOINT_STRESS_EN,
                    selected.ex.jointStress === 'med' ? 'medium' : selected.ex.jointStress,
                    locale,
                  )}
                </ArmBadge>
              ) : null}
            </div>

            <ArmExerciseMedia exerciseId={selected.ex.id} />

            {selected.guide ? (
              <div className="av2-card av2-card-tight" data-arm="guide-video-description">
                <div className="av2-row av2-row-between" style={{ marginBottom: 6 }}>
                  <span className="av2-label">{t('Видео-описание', 'Video description')}</span>
                  <ArmBadge tone={selected.guide.video.kind === 'licensed' ? 'ok' : 'info'}>
                    {selected.guide.video.kind === 'licensed'
                      ? (() => {
                          const demoKind = ARM_EXERCISE_MEDIA_MAP[selected.ex.id]?.kind;
                          return isArm3dDemoKind(demoKind || '')
                            ? t('3D-анимация', '3D animation')
                            : t('видео-демонстрация', 'video demonstration');
                        })()
                      : t('техническая анимация', 'technical animation')}
                  </ArmBadge>
                </div>
                <h4 className="av2-sub-title" style={{ marginTop: 0 }}>
                  {selected.guide.video.title}
                </h4>
                <p data-arm="guide-video-description-text">{selected.guide.video.description}</p>
                <h4 className="av2-sub-title">{t('Фазы', 'Phases')}</h4>
                <ul className="av2-list" data-arm="guide-video-chapters">
                  {selected.guide.video.chapters.map((chapter, i) => (
                    <li key={i}>
                      <span className="av2-label">{chapter.label}:</span> {chapter.text}
                    </li>
                  ))}
                </ul>
                <h4 className="av2-sub-title">{t('На что смотреть', 'What to watch')}</h4>
                <ul className="av2-list" data-arm="guide-video-watch">
                  {selected.guide.video.whatToWatch.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
                <p className="av2-hint" data-arm="guide-video-disclaimer">
                  {selected.guide.video.disclaimer}
                </p>
              </div>
            ) : null}

            {selected.guide ? (
              <div className="av2-detail-block" data-arm="ex-guide">
                <h3 className="av2-sub-title" style={{ marginTop: 0 }}>
                  {t('Полный гайд по упражнению', 'Full exercise guide')}
                </h3>
                <p data-arm="guide-summary">{selected.guide.summary}</p>
                <div className="av2-row" style={{ gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
                  <ArmBadge tone="info">{selected.guide.equipmentLabel}</ArmBadge>
                  <ArmBadge>{selected.guide.movementLabel}</ArmBadge>
                  <ArmBadge>{selected.guide.difficultyLabel}</ArmBadge>
                </div>
                <p className="av2-sub" data-arm="guide-target-muscles">
                  {t('Целевые мышцы и звенья:', 'Target muscles and links:')} {selected.guide.targetMuscles.join(' · ')}
                </p>
                <h4 className="av2-sub-title">{t('Пошаговое выполнение', 'Step-by-step execution')}</h4>
                <ol className="av2-list" data-arm="guide-steps">
                  {selected.guide.executionSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <h4 className="av2-sub-title">{t('Дыхание, темп и отдых', 'Breathing, tempo and rest')}</h4>
                <p data-arm="guide-breathing">{selected.guide.breathing}</p>
                <p data-arm="guide-tempo">{selected.guide.tempo}</p>
                <p data-arm="guide-rest">{selected.guide.rest}</p>
                <h4 className="av2-sub-title">{t('Подсказки', 'Cues')}</h4>
                <ul className="av2-list" data-arm="guide-cues">
                  {selected.guide.cues.map((cue, i) => (
                    <li key={i}>{cue}</li>
                  ))}
                </ul>
                <h4 className="av2-sub-title">{t('Частые ошибки', 'Common mistakes')}</h4>
                <ul className="av2-list" data-arm="guide-mistakes">
                  {selected.guide.mistakes.map((mistake, i) => (
                    <li key={i}>{mistake}</li>
                  ))}
                </ul>
                <h4 className="av2-sub-title">{t('Безопасность', 'Safety')}</h4>
                <ul className="av2-list" data-arm="guide-safety">
                  {selected.guide.safety.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
                <h4 className="av2-sub-title">{t('Альтернативы', 'Alternatives')}</h4>
                <ul className="av2-list" data-arm="guide-alternatives">
                  {selected.guide.alternatives.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
                <h4 className="av2-sub-title">{t('Прогрессия и регрессия', 'Progression and regression')}</h4>
                <p data-arm="guide-progression">{selected.guide.progression}</p>
                <p data-arm="guide-regression">{selected.guide.regression}</p>
                <h4 className="av2-sub-title">{t('Источники и доказательность', 'Sources and evidence')}</h4>
                <p className="av2-hint" data-arm="guide-evidence">
                  {selected.guide.evidence}
                </p>
                <ul className="av2-list" data-arm="guide-sources">
                  {selected.guide.sources.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {selected.quality ? (
              <div className="av2-card av2-card-tight" data-arm="ex-quality">
                <div className="av2-row av2-row-between">
                  <strong>{t('Профиль качества (эвристика)', 'Quality profile (heuristic)')}</strong>
                  <span className="av2-badge av2-badge-info">
                    Tier {selected.quality.tier} · SFR {selected.quality.sfr}/5
                  </span>
                </div>
                <p className="av2-sub">
                  {selected.quality.rationale} ·{' '}
                  {mapLabel(ARM_TABLE_TRANSFER_RU, TABLE_TRANSFER_EN, selected.quality.tableTransfer, locale)} ·{' '}
                  {t('суставы:', 'joints:')}{' '}
                  {mapLabel(ARM_JOINT_STRESS_RU, JOINT_STRESS_EN, selected.quality.jointStress, locale)} ·{' '}
                  {t('техника:', 'technique:')}{' '}
                  {selected.quality.technicalDemand === 'high'
                    ? t('высокая', 'high')
                    : selected.quality.technicalDemand === 'medium'
                      ? t('средняя', 'medium')
                      : t('низкая', 'low')}
                </p>
                <p className="av2-cap">
                  {t('Источник:', 'Source:')} {selected.quality.source}
                </p>
              </div>
            ) : null}

            {selected.why ? (
              <div className="av2-detail-block">
                <h3 className="av2-card-title">{t('Что развивает', 'What it develops')}</h3>
                <p>{selected.why.what}</p>
                <h3 className="av2-card-title" style={{ marginTop: 8 }}>
                  {t('Зачем в ARM', 'Why it matters in ARM')}
                </h3>
                <p>{selected.why.why}</p>
                <h3 className="av2-card-title" style={{ marginTop: 8 }}>
                  {t('Типичная ошибка', 'Typical mistake')}
                </h3>
                <p>{selected.why.mistakes}</p>
              </div>
            ) : null}

            {selected.instruction ? (
              <div className="av2-detail-block" data-arm="ex-instruction">
                <h3 className="av2-card-title">{t('Техника выполнения', 'How to perform')}</h3>
                <p>
                  <strong>{t('Исходное положение:', 'Starting position:')}</strong> {selected.instruction.setup}
                </p>
                <p>
                  <strong>{t('Выполнение:', 'Execution:')}</strong> {selected.instruction.execution}
                </p>
                <p>
                  <strong>{t('Дыхание:', 'Breathing:')}</strong> {selected.instruction.breathing}
                </p>
                <p>
                  <strong>{t('Отдых:', 'Rest:')}</strong> {selected.instruction.rest}
                </p>
                <p>
                  <strong>{t('Темп/акценты:', 'Tempo / emphasis:')}</strong> {selected.instruction.tempo}
                </p>
                {selected.instruction.cues.length ? (
                  <>
                    <h3 className="av2-card-title" style={{ marginTop: 10 }}>
                      {t('Подсказки', 'Cues')}
                    </h3>
                    <ul className="av2-list">
                      {selected.instruction.cues.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {selected.instruction.mistakes.length ? (
                  <>
                    <h3 className="av2-card-title" style={{ marginTop: 10 }}>
                      {t('Ошибки', 'Mistakes')}
                    </h3>
                    <ul className="av2-list">
                      {selected.instruction.mistakes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {selected.instruction.safety.length ? (
                  <>
                    <h3 className="av2-card-title" style={{ marginTop: 10 }}>
                      {t('Безопасность', 'Safety')}
                    </h3>
                    <ul className="av2-list">
                      {selected.instruction.safety.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {selected.instruction.alternatives.length ? (
                  <>
                    <h3 className="av2-card-title" style={{ marginTop: 10 }}>
                      {t('Альтернативы', 'Alternatives')}
                    </h3>
                    <ul className="av2-list">
                      {selected.instruction.alternatives.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <p className="av2-cap" style={{ marginTop: 10 }}>
                  {t('Источник:', 'Source:')} {selected.instruction.source} · {t('опора:', 'basis:')}{' '}
                  {evidenceLabel(selected.instruction.evidence, locale)}
                </p>
              </div>
            ) : null}

            <div className="av2-row" style={{ marginTop: 12 }}>
              <button type="button" className="av2-btn av2-btn-primary" onClick={() => setSelectedId(null)}>
                {t('Понятно', 'Got it')}
              </button>
            </div>
          </div>
        ) : null}
      </ArmSheet>
    </div>
  );
}
