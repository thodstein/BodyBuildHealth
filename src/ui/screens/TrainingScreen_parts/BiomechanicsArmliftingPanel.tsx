/**
 * BiomechanicsArmliftingPanel.tsx — вкладка «Армлифтинг» в «Биомеханика-лаборатории».
 *
 * Лениво монтируется только при открытой секции (BiomechanicsLabHub → section === 'armlift').
 * Контент: 17 дисциплин/снарядов (RT, Apollon Axle, Saxon, Hub, блоки, CoC, Silver Bullet,
 * толстый гриф, wrist roller, rim lift, two-hand pinch, stub и др.), 4 семейства хватов и
 * мышцы предплечья, правила/фазы/фолы из движков, калькулятор 1ПМ по удержанию, % WR/ориентира,
 * лесенка попыток, кривая удержания, антропометрия кисти, честность условий замера и профилактика.
 *
 * Источники — существующие ARM-движки (числа не дублируются):
 *  - `arm-platform.engine.ts`: PLATFORM_WR, platformWrFor/WrRef/IsInternal/RefLabel/PctUnit,
 *    planAttempts, scorePlatform;
 *  - `arm-pro5-platform-rules.engine.ts`: platformRuleFor, LMS_RULES_2026;
 *  - `armlift-failure-modes.engine.ts` + `armlift-attempt-timeline.engine.ts`: фазы и фолы;
 *  - `armlift-conditions.engine.ts`: честность замера; `armlift-hand.engine.ts`: рука + кривая;
 *  - `armlift-benchmarks.engine.ts`: внутренние уровни удержаний; `arm-grip.engine.ts`: оценка 1ПМ;
 *  - `arm-grip-rpe.engine.ts` / `armlift-mobility.engine.ts`: профилактика и ROM-ориентиры;
 *  - `arm-hub-shared.ts` / `exercise-catalog-arm.ts`: названия упражнений ARM-каталога.
 * Связки «дисциплина → хват → мышцы → упражнения» — `src/data/arm-biomechanics-armlift.ts`.
 *
 * Только токены темы, тап-таргеты >=44px, aria-pressed/aria-live, офлайн, без внешних URL.
 * Учебная модель и практика хвата — не медицинский диагноз и не лечение.
 */
import React, { useMemo, useState } from 'react';
import {
  platformIsInternal,
  platformPctUnit,
  platformRefLabel,
  platformWrFor,
  platformWrKnown,
  platformWrRef,
  planAttempts,
  scorePlatform,
} from '../../../engines/arm/arm-platform.engine';
import { platformRuleFor, LMS_RULES_2026 } from '../../../engines/arm/arm-pro5-platform-rules.engine';
import { faultsFor } from '../../../engines/arm/armlift-failure-modes.engine';
import { attemptTimelineFor } from '../../../engines/arm/armlift-attempt-timeline.engine';
import { estimateGripMax, getGripSpec, type ArmImplement } from '../../../engines/arm/arm-grip.engine';
import { assessArmliftHand, holdCurveFor } from '../../../engines/arm/armlift-hand.engine';
import { assessArmliftConditions, type ArmliftRtVersion } from '../../../engines/arm/armlift-conditions.engine';
import {
  ARMLIFT_LEVEL_RU,
  benchmarkFarmerHold,
  benchmarkPinchHold,
  type ArmliftTestLevel,
} from '../../../engines/arm/armlift-benchmarks.engine';
import { ARM_DISC_RU, armRu } from './arm-labels-ru';
import { armExerciseRu } from './arm-hub-shared';
import { ARM_EXERCISES_EN } from '../../../engines/arm/arm-exercises-en';
import { armDictLookup, armLocalize, useArmLang } from '../../../data/arm-i18n';
import { armliftEn, armliftEnTemplate } from './biomechanics-armlifting-en';
import {
  ARMLIFT_DISCIPLINES,
  ARMLIFT_DISCLAIMER,
  ARMLIFT_GRIP_TYPES,
  ARMLIFT_SAFETY,
  armliftCategoryRu,
  armliftDiscipline,
  armliftMuscleRu,
  type ArmliftCategory,
  type ArmliftDisciplineId,
} from '../../../data/arm-biomechanics-armlift';
import {
  ARM_BTN,
  ARM_BTN_ON,
  ARM_CARD,
  ARM_H,
  ARM_ROW,
  ARM_SMALL,
  ARM_TAG,
  ArmBulletList,
  ArmMetricBox,
  ArmNumField,
  ArmPanelHeader,
} from './BiomechanicsArmPanelShared';
import { dispatchTrainingOpenTab } from './training-open-tab';

const BiomechanicsArmAnatomy3D = React.lazy(() =>
  import('./BiomechanicsArmAnatomy3D').then((m) => ({ default: m.BiomechanicsArmAnatomy3D })),
);

export interface BiomechanicsArmliftingPanelProps {
  /** Пол из антропометрии профиля (для % WR/ориентира). */
  sex?: 'MALE' | 'FEMALE';
  /** Опциональный коллбек перехода к полнотелому 3D-разбору упражнения. */
  onOpen3D?: (slug: string) => void;
}

const ARMLIFT_3D_SLUG: Partial<Record<ArmliftDisciplineId, string>> = {
  rolling_thunder: 'rolling_thunder_lift',
  apollon_axle: 'apollon_axle_deadlift',
  thick_bar_deadlift: 'apollon_axle_deadlift',
  wrist_roller: 'barbell_wrist_curl',
};

const ROTATING_OR_WRIST_DISCS: ReadonlySet<ArmliftDisciplineId> = new Set([
  'rolling_thunder',
  'excalibur',
  'grandfather_clock',
  'wrist_roller',
]);

const CATEGORY_ORDER: ArmliftCategory[] = ['support', 'pinch', 'hub', 'crush', 'wrist'];

const RT_VERSIONS: Array<{ id: ArmliftRtVersion; label: string }> = [
  { id: 'unknown', label: 'не знаю' },
  { id: 'v1', label: 'V1' },
  { id: 'v2', label: 'V2' },
  { id: 'v3', label: 'V3' },
];

function parseNum(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function formatKg(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
}

/** ES-перевод строки движка/данных: ES-словарь ARM по точной русской строке, затем склейка « · ». */
function esArmliftParts(ru: string): string | undefined {
  const direct = armDictLookup('es', ru);
  if (direct != null) return direct;
  const parts = ru.split(' · ');
  if (parts.length > 1) {
    const out: string[] = [];
    for (const p of parts) {
      const one = armDictLookup('es', p);
      if (one == null) return undefined;
      out.push(one);
    }
    return out.join(' · ');
  }
  return undefined;
}

/** ES-перевод шаблонных строк движка (scorePlatform/holdCurve/conditions) по русской строке. */
function esArmliftTemplate(ru: string): string | undefined {
  // Составные префикс/суффикс разбираем ДО общего словаря: иначе общий шаблонный ключ
  // вида «Замер тренировочный: {0}» перехватит строку и даст другую формулировку.
  if (ru.startsWith('Замер тренировочный: ')) {
    const rest = ru.slice('Замер тренировочный: '.length);
    const body = esArmliftParts(rest);
    if (body != null) return `Medición solo de entrenamiento: ${body}`;
  }
  if (ru.endsWith(' (внутренний ориентир, не WR)')) {
    const head = ru.slice(0, -' (внутренний ориентир, не WR)'.length);
    const body = armDictLookup('es', head);
    if (body != null) return `${body} (referencia interna, no WR)`;
  }
  return esArmliftParts(ru);
}

export const BiomechanicsArmliftingPanel: React.FC<BiomechanicsArmliftingPanelProps> = ({ sex, onOpen3D }) => {
  const lang = useArmLang();
  const L = (ru: string, en?: string): string => armLocalize(lang, ru, en);
  const tri = (ru: string, en: string, es: string): string => (lang === 'es' ? es : lang === 'en' ? en : ru);
  /** Строка движка/данных ARM: RU — как есть; EN — словарь armliftEn; ES — ES-словарь ?? EN. */
  const armT = (ru: string): string => {
    if (lang === 'ru') return ru;
    const en = armliftEn('en', ru);
    return lang === 'en' ? en : (armDictLookup('es', ru) ?? en);
  };
  /** Шаблонная строка движка/данных ARM (числа, « · », префикс/суффикс). */
  const armTpl = (ru: string): string => {
    if (lang === 'ru') return ru;
    const en = armliftEnTemplate('en', ru);
    if (lang === 'en') return en;
    return esArmliftTemplate(ru) ?? en;
  };
  const sexParam = sex === 'FEMALE' ? 'female' : 'male';
  const [discId, setDiscId] = useState<ArmliftDisciplineId>('rolling_thunder');
  const [show3dGrip, setShow3dGrip] = useState(false);
  const [weightStr, setWeightStr] = useState('');
  const [holdStr, setHoldStr] = useState('');
  const [subHoldStr, setSubHoldStr] = useState('');
  const [targetStr, setTargetStr] = useState('');
  const [spanStr, setSpanStr] = useState('');
  const [palmStr, setPalmStr] = useState('');
  const [thumbStr, setThumbStr] = useState('');
  const [rtVersion, setRtVersion] = useState<ArmliftRtVersion>('unknown');
  const [uncalibrated, setUncalibrated] = useState(false);
  const [liquidChalk, setLiquidChalk] = useState(false);
  const [coldGym, setColdGym] = useState(false);

  const disc = useMemo(() => armliftDiscipline(discId), [discId]);
  const engineId = disc.engineId;

  const activeGripMuscleKeys = useMemo(() => {
    const keys = [...disc.muscles];
    if (ROTATING_OR_WRIST_DISCS.has(disc.id) && !keys.includes('pronators')) {
      keys.push('pronators');
    }
    return keys;
  }, [disc]);

  const openExercise3D = () => {
    const slug = ARMLIFT_3D_SLUG[disc.id] ?? disc.catalogExerciseIds[0] ?? disc.id;
    if (onOpen3D) {
      onOpen3D(slug);
      return;
    }
    dispatchTrainingOpenTab('biomechanics_lab');
    try {
      window.dispatchEvent(new CustomEvent('biomech-open-exercise', { detail: { slug } }));
    } catch {
      /* среда без window */
    }
  };

  const engineData = useMemo(() => {
    if (!engineId) {
      return {
        timeline: null,
        faults: [],
        rule: undefined,
        spec: undefined,
        wrKnown: false,
        wrM: 0,
        wrF: 0,
        wrRef: '',
        refLabel: armLocalize(lang, 'ориентир', 'benchmark'),
        pctUnit: armLocalize(lang, '% ориентира', '% of benchmark'),
        internal: false,
      } as const;
    }
    return {
      timeline: attemptTimelineFor(engineId),
      faults: faultsFor(engineId),
      rule: platformRuleFor(engineId),
      spec: getGripSpec(engineId),
      wrKnown: platformWrKnown(engineId),
      wrM: platformWrFor(engineId, 'male'),
      wrF: platformWrFor(engineId, 'female'),
      wrRef: armT(platformWrRef(engineId)),
      refLabel: armT(platformRefLabel(engineId)),
      pctUnit: armT(platformPctUnit(engineId)),
      internal: platformIsInternal(engineId),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineId, lang]);

  const faultLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of engineData.faults) map.set(f.id, armT(f.label));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineData.faults, lang]);

  const categoryLabel = (cat: ArmliftCategory): string => armT(armliftCategoryRu(cat));
  /** Название дисциплины в кикере: RU — из карты, EN/ES — «Armlifting» (не зависит от глобального локаля). */
  const disciplineKicker = lang === 'ru' ? armRu(ARM_DISC_RU, 'armlifting') : 'Armlifting';
  const exerciseLabel = (id: string): string => {
    const ru = armExerciseRu(id);
    return armLocalize(lang, ru, ARM_EXERCISES_EN[id]?.name ?? ru);
  };

  const weightKg = parseNum(weightStr);
  const holdSec = parseNum(holdStr);
  const subHoldSec = parseNum(subHoldStr);
  const targetKg = parseNum(targetStr);
  const spanCm = parseNum(spanStr);
  const palmCm = parseNum(palmStr);
  const thumbCm = parseNum(thumbStr);

  const gripImpl: ArmImplement = engineId && getGripSpec(engineId) ? (engineId as ArmImplement) : 'rolling_thunder';

  const oneRm =
    weightKg != null && holdSec != null && weightKg > 0 && holdSec > 0
      ? estimateGripMax(weightKg, holdSec, gripImpl)
      : null;

  const pctResult =
    weightKg != null && weightKg > 0 && engineId && engineData.wrKnown
      ? scorePlatform({
          implement: engineId,
          sex: sexParam,
          attempts: [{ attempt: 1, weightKg, success: true }],
        })
      : null;

  const attempts = targetKg != null && targetKg > 0 ? planAttempts(targetKg) : null;
  const holdCurve = holdCurveFor(holdSec, subHoldSec);
  const holdLevel: ArmliftTestLevel | null =
    holdSec != null && holdSec > 0
      ? disc.category === 'pinch' || disc.category === 'hub'
        ? benchmarkPinchHold(holdSec)
        : disc.category === 'support'
          ? benchmarkFarmerHold(holdSec)
          : null
      : null;
  const hand = assessArmliftHand({ implement: engineId, spanCm, palmCm, thumbCm });
  const conditions = assessArmliftConditions({
    implement: engineId ?? disc.id,
    rtVersion,
    uncalibratedPlates: uncalibrated,
    liquidChalk,
    coldGym,
  });

  const calcEntered = Boolean(weightStr.trim() || holdStr.trim() || subHoldStr.trim() || targetStr.trim());

  return (
    <section
      data-testid="biomech-armlifting-panel"
      aria-label={L('Армлифтинг: хват, снаряды и метрики', 'Armlifting: grip, implements and metrics')}
    >
      <ArmPanelHeader
        kicker={`${disciplineKicker.toUpperCase()} · ${L('ХВАТ И СНАРЯДЫ', 'GRIPS AND IMPLEMENTS')}`}
        title={L('Дисциплины, хваты и метрики', 'Disciplines, grips and metrics')}
        subtitle={L(
          'Снаряды и форматы, мышцы предплечья, техника и фолы, оценка 1ПМ по удержанию, % WR/ориентира и честность условий замера. WR и внутренние ориентиры разделены; всё считается локально, офлайн.',
          'Implements and formats, forearm muscles, technique and faults, 1RM estimate from hold time, % WR/benchmark and honest measurement conditions. WR and in-app benchmarks are kept separate; everything is calculated locally, offline.',
        )}
        chips={[
          L('17 дисциплин', '17 disciplines'),
          'support · pinch · crush',
          L('1ПМ по удержанию', '1RM from hold'),
          L('WR ≠ ориентир', 'WR ≠ benchmark'),
        ]}
      />

      {/* ── Дисциплины ── */}
      <div style={ARM_CARD} data-testid="armlift-disc-card">
        <div style={ARM_H}>{L('🏋️ Дисциплины и снаряды', '🏋️ Disciplines and implements')}</div>
        <div style={ARM_SMALL}>
          {L(
            'Выбери снаряд/формат: для движковых дисциплин подтянутся WR/ориентир, правила 2026, фазы и чек-лист фолов; для форматов без движка честно показывается «нет данных».',
            'Pick an implement/format: engine-backed disciplines pull in WR/benchmark, 2026 rules, phases and a fault checklist; formats without an engine honestly show "no data".',
          )}
        </div>
        {CATEGORY_ORDER.map((cat) => {
          const list = ARMLIFT_DISCIPLINES.filter((d) => d.category === cat);
          if (list.length === 0) return null;
          return (
            <div key={cat} style={{ marginTop: 8 }}>
              <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{categoryLabel(cat)}</div>
              <div
                style={{ ...ARM_ROW, marginTop: 4 }}
                role="group"
                aria-label={`${L('Дисциплины:', 'Disciplines:')} ${categoryLabel(cat)}`}
              >
                {list.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    data-testid={`armlift-disc-${d.id}`}
                    aria-pressed={discId === d.id}
                    style={discId === d.id ? ARM_BTN_ON : ARM_BTN}
                    onClick={() => setDiscId(d.id)}
                  >
                    {armT(d.nameRu)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        <div data-testid="armlift-disc-detail" style={{ marginTop: 10 }}>
          <div style={{ ...ARM_ROW, justifyContent: 'space-between' }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{armT(disc.nameRu)}</div>
            <span style={ARM_TAG}>{categoryLabel(disc.category)}</span>
          </div>
          <div style={{ ...ARM_SMALL, marginTop: 2 }}>{armT(disc.summaryRu)}</div>

          {engineData.spec && disc.id === engineId && (
            <div style={{ ...ARM_SMALL, marginTop: 4 }}>
              <b>{L('Снаряд:', 'Implement:')}</b> {engineData.spec.diameterMm} {L('мм', 'mm')} ·{' '}
              {engineData.spec.rotating ? L('вращается', 'rotating') : L('не вращается', 'fixed')} · {L('хват', 'grip')}{' '}
              {engineData.spec.allowedGrips.join('/')} · {L('лямки', 'straps')}{' '}
              {engineData.spec.strapsAllowed ? L('разрешены', 'allowed') : L('запрещены', 'not allowed')}
            </div>
          )}

          <div
            data-testid="armlift-reference"
            style={{
              ...ARM_SMALL,
              marginTop: 6,
              padding: '6px 8px',
              borderRadius: 8,
              background: 'var(--surface-2, rgba(255,255,255,0.04))',
            }}
          >
            {engineData.wrKnown ? (
              <>
                <div style={{ color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
                  {engineData.internal
                    ? L('Ориентир приложения', 'App benchmark')
                    : L('Мировой рекорд (WR)', 'World record (WR)')}
                  : {L('М', 'M')} {formatKg(engineData.wrM)} {L('кг', 'kg')} · {L('Ж', 'F')} {formatKg(engineData.wrF)}{' '}
                  {L('кг', 'kg')}
                </div>
                <div>
                  {engineData.internal
                    ? L('Внутренний ориентир приложения — не мировой рекорд.', 'In-app benchmark — not a world record.')
                    : L('Мировой рекорд (WR) по канону приложения.', 'World record (WR) per the app canon.')}
                </div>
                {engineData.wrRef && <div>{engineData.wrRef}</div>}
              </>
            ) : (
              <div>
                {L(
                  'Норматив/рекорд: нет данных — в приложении числовой ориентир для этого формата не задан.',
                  'Standard/record: no data — the app has no numeric benchmark for this format.',
                )}
              </div>
            )}
          </div>

          {engineData.rule && (
            <div data-testid="armlift-rule" style={{ marginTop: 6 }}>
              <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                {L('Правила 2026', 'Rules 2026')} · {armT(engineData.rule.name)}
              </div>
              <div style={ARM_SMALL}>
                <b>{L('Хват:', 'Grip:')}</b> {armT(engineData.rule.grip)}
              </div>
              <div style={ARM_SMALL}>
                <b>{L('Тайминг:', 'Timing:')}</b> {armT(engineData.rule.timing)}
              </div>
              <div style={ARM_SMALL}>
                <b>{L('Попытки:', 'Attempts:')}</b> {armT(engineData.rule.attempts)}
              </div>
            </div>
          )}

          <div style={{ marginTop: 8 }}>
            <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              {engineData.timeline
                ? L('Техника и фазы попытки', 'Technique and attempt phases')
                : L('Техника (практика) — движковых фаз нет', 'Technique (practice) — no engine phases')}
            </div>
            {engineData.timeline ? (
              engineData.timeline.map((phase) => (
                <div
                  key={phase.id}
                  data-testid={`armlift-phase-${phase.id}`}
                  style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '4px 0' }}
                >
                  <div style={{ ...ARM_SMALL, color: 'var(--text, #f8fafc)' }}>
                    <b>{armT(phase.label)}:</b> {armT(phase.good)}
                  </div>
                  {phase.faultIds.length > 0 && (
                    <div style={{ ...ARM_SMALL, color: '#f59e0b' }}>
                      {L('Фолы:', 'Faults:')} {phase.faultIds.map((id) => faultLabels.get(id) ?? id).join(' · ')}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div style={{ marginTop: 4 }}>
                {disc.cuesRu && disc.cuesRu.length > 0 && (
                  <ArmBulletList items={disc.cuesRu.map((s) => armT(s))} mark="✓" />
                )}
                {disc.mistakesRu && disc.mistakesRu.length > 0 && (
                  <ArmBulletList items={disc.mistakesRu.map((s) => armT(s))} mark="✕" color="#f59e0b" />
                )}
              </div>
            )}
          </div>

          {engineData.faults.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                {L(
                  'Чек-лист фолов снаряда (IronMind / Armlifting USA 2026)',
                  'Implement fault checklist (IronMind / Armlifting USA 2026)',
                )}
              </div>
              {engineData.faults.map((fault) => (
                <div key={fault.id} data-testid={`armlift-fault-${fault.id}`} style={{ ...ARM_SMALL, marginTop: 2 }}>
                  <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700 }}>{armT(fault.label)}</span> —{' '}
                  {armT(fault.cue)}.{' '}
                  <span>
                    {L('Правило:', 'Rule:')} {armT(fault.rule)}.
                  </span>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 8 }}>
            <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              {L('Мышцы и звенья (предплечье/кисть)', 'Muscles and segments (forearm/hand)')}
            </div>
            <div style={{ ...ARM_ROW, marginTop: 4 }}>
              {disc.muscles.map((m) => (
                <span key={m} style={ARM_TAG} data-testid={`armlift-muscle-${m}`}>
                  {armT(armliftMuscleRu(m))}
                </span>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 8 }}>
            <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              {L('Упражнения из ARM-каталога', 'Exercises from the ARM catalog')}
            </div>
            <div style={{ ...ARM_ROW, marginTop: 4 }}>
              {disc.catalogExerciseIds.map((id) => (
                <span key={id} style={ARM_TAG} data-testid={`armlift-ex-${id}`}>
                  {exerciseLabel(id)}
                </span>
              ))}
            </div>
          </div>

          <div style={{ ...ARM_ROW, marginTop: 10 }}>
            <button
              type="button"
              data-testid="armlift-3d-toggle"
              aria-pressed={show3dGrip}
              style={show3dGrip ? ARM_BTN_ON : ARM_BTN}
              onClick={() => setShow3dGrip((v) => !v)}
            >
              {show3dGrip
                ? tri('🧊 Скрыть 3D-мышцы хвата', '🧊 Hide 3D grip muscles', '🧊 Ocultar músculos 3D del agarre')
                : tri(
                    '🧊 3D-визуализатор мышц хвата',
                    '🧊 3D Grip Muscle Visualizer',
                    '🧊 Visualizador 3D de músculos del agarre',
                  )}
            </button>
            <button type="button" data-testid="armlift-open-3d-btn" style={ARM_BTN} onClick={openExercise3D}>
              {tri('🧬 3D-разбор упражнения', '🧬 3D exercise breakdown', '🧬 Análisis 3D del ejercicio')}
            </button>
          </div>

          {show3dGrip && (
            <div data-testid="armlift-3d-visualizer" style={{ marginTop: 8 }}>
              <React.Suspense
                fallback={
                  <div className="av2-hint" data-testid="armlift-3d-lazy-fallback">
                    {tri(
                      'Загрузка 3D-визуализатора мышц хвата…',
                      'Loading 3D grip muscle visualizer…',
                      'Cargando visualizador 3D de músculos del agarre…',
                    )}
                  </div>
                }
              >
                <BiomechanicsArmAnatomy3D
                  initialViewMode="muscles"
                  sex={sex === 'FEMALE' ? 'female' : 'male'}
                  customMuscleKeys={activeGripMuscleKeys}
                  customLabel={armT(disc.nameRu)}
                  customKicker={tri('АРМЛИФТИНГ · 3D-ХВАТ', 'ARMLIFTING · 3D GRIP', 'ARMLIFTING · AGARRE 3D')}
                  active
                />
              </React.Suspense>
            </div>
          )}
        </div>
      </div>

      {/* ── Хваты и мышцы ── */}
      <div style={ARM_CARD} data-testid="armlift-grips-card">
        <div style={ARM_H}>{L('✊ Хваты и мышцы предплечья', '✊ Grips and forearm muscles')}</div>
        <div style={ARM_SMALL}>
          {L(
            'Четыре семейства хвата: support, pinch, crush и кисть/предплечье. Hub канонически тренирует пул grip_pinch; каждое семейство — отдельный бюджет, не заменяет другое.',
            'Four grip families: support, pinch, crush and wrist/forearm. Hub classically trains the grip_pinch pool; each family is its own budget and does not replace another.',
          )}
        </div>
        {ARMLIFT_GRIP_TYPES.map((g) => (
          <div
            key={g.id}
            data-testid={`armlift-grip-${g.id}`}
            style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '6px 0' }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{armT(g.nameRu)}</div>
            <div style={{ ...ARM_SMALL, marginTop: 2 }}>{armT(g.summaryRu)}</div>
            <div style={{ ...ARM_SMALL, marginTop: 2 }}>
              <b>{L('Мышцы:', 'Muscles:')}</b> {g.muscles.map((m) => armT(armliftMuscleRu(m))).join(' · ')}
            </div>
            <div style={{ marginTop: 4 }}>
              <ArmBulletList items={g.cuesRu.map((s) => armT(s))} mark="✓" />
              <ArmBulletList items={g.mistakesRu.map((s) => armT(s))} mark="✕" color="#f59e0b" />
            </div>
          </div>
        ))}
      </div>

      {/* ── Калькулятор ── */}
      <div style={ARM_CARD} data-testid="armlift-calc-card">
        <div style={ARM_H}>{L('🧮 Калькулятор силы и удержания', '🧮 Strength and hold calculator')}</div>
        <div style={ARM_SMALL}>
          {L(
            'Оценка 1ПМ по удержанию — практическая эвристика (10 с ≈ 100%, далее −1%/с, пол 0.7), не доказательный протокол. % WR/ориентира считается по канону помоста; лесенка попыток — 90/96/102% от цели.',
            '1RM estimate from hold time is a practical heuristic (10 s ≈ 100%, then −1%/s, floor 0.7), not an evidence-based protocol. % WR/benchmark follows the platform canon; the attempt ladder is 90/96/102% of the target.',
          )}
        </div>
        <div style={{ ...ARM_ROW, marginTop: 6, alignItems: 'flex-end' }}>
          <ArmNumField
            label={L('Вес снаряда, кг', 'Implement weight, kg')}
            value={weightStr}
            onChange={setWeightStr}
            placeholder={L('напр. 60', 'e.g. 60')}
            testId="armlift-calc-weight"
          />
          <ArmNumField
            label={L('Удержание, с', 'Hold, s')}
            value={holdStr}
            onChange={setHoldStr}
            placeholder={L('напр. 10', 'e.g. 10')}
            testId="armlift-calc-hold"
          />
          <ArmNumField
            label={L('Холд 70%, с', 'Hold 70%, s')}
            value={subHoldStr}
            onChange={setSubHoldStr}
            placeholder={L('напр. 60', 'e.g. 60')}
            testId="armlift-calc-subhold"
          />
          <ArmNumField
            label={L('Цель, кг', 'Target, kg')}
            value={targetStr}
            onChange={setTargetStr}
            placeholder={L('напр. 100', 'e.g. 100')}
            testId="armlift-calc-target"
          />
        </div>
        <div style={{ marginTop: 8 }} data-testid="armlift-calc-results">
          {calcEntered ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 6 }}>
                <ArmMetricBox
                  label={
                    holdSec != null && holdSec > 0
                      ? L(`Оценка 1ПМ (${holdSec} с)`, `1RM estimate (${holdSec} s)`)
                      : L('Оценка 1ПМ', '1RM estimate')
                  }
                  value={oneRm != null ? `${formatKg(oneRm)} ${L('кг', 'kg')}` : '—'}
                  testId="armlift-calc-1rm"
                />
                <ArmMetricBox
                  label={L('Уровень удержания (внутренний бенчмарк)', 'Hold level (internal benchmark)')}
                  value={holdLevel ? armT(ARMLIFT_LEVEL_RU[holdLevel]) : '—'}
                  testId="armlift-calc-level"
                />
                <ArmMetricBox
                  label={engineData.wrKnown ? engineData.pctUnit : L('Ориентир/рекорд', 'Benchmark/record')}
                  value={pctResult ? `${pctResult.wrPct}%` : L('нет данных', 'no data')}
                  testId="armlift-calc-pct"
                />
                <ArmMetricBox
                  label={L('План попыток (90/96/102%)', 'Attempt plan (90/96/102%)')}
                  value={
                    attempts && attempts.length === 3
                      ? L(
                          `${formatKg(attempts[0])} / ${formatKg(attempts[1])} / ${formatKg(attempts[2])} кг`,
                          `${formatKg(attempts[0])} / ${formatKg(attempts[1])} / ${formatKg(attempts[2])} kg`,
                        )
                      : '—'
                  }
                  testId="armlift-calc-attempts"
                />
              </div>
              {pctResult && (
                <div style={{ ...ARM_SMALL, marginTop: 6 }}>
                  {armTpl(pctResult.note)}{' '}
                  {engineData.internal
                    ? L('Шкала — внутренний ориентир приложения, не WR.', 'The scale is an in-app benchmark, not WR.')
                    : ''}
                </div>
              )}
              {holdLevel && (
                <div style={{ ...ARM_SMALL, marginTop: 4 }}>
                  {L(
                    'Уровень удержания — внутренний бенчмарк приложения (armlift-benchmarks), не норматив федерации.',
                    'Hold level is an in-app benchmark (armlift-benchmarks), not a federation standard.',
                  )}
                </div>
              )}
              {holdCurve && (
                <div style={{ ...ARM_SMALL, marginTop: 4 }} data-testid="armlift-calc-curve">
                  <b>{L('Кривая удержания', 'Hold curve')}</b>{' '}
                  {L(`(соотношение 70%/макс = ${holdCurve.ratio}):`, `(70%/max ratio = ${holdCurve.ratio}):`)}{' '}
                  {armTpl(holdCurve.note)}
                </div>
              )}
            </>
          ) : (
            <div style={ARM_SMALL}>
              {L(
                'Введи вес и время удержания — появится оценка 1ПМ; цель — план попыток; второй холд — кривая удержания.',
                'Enter weight and hold time to get a 1RM estimate; the target gives the attempt plan; the second hold gives the hold curve.',
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Кисть ── */}
      <div style={ARM_CARD} data-testid="armlift-hand-card">
        <div style={ARM_H}>{L('🖐️ Кисть и антропометрия', '🖐️ Hand and anthropometry')}</div>
        <div style={ARM_SMALL}>
          {L(
            'Цена толстого грифа зависит от руки (размах, ладонь, большой палец) — это текстовая поправка к интерпретации, не штраф к %WR.',
            'The cost of a thick bar depends on the hand (span, palm, thumb) — this is a text note for interpretation, not a penalty to %WR.',
          )}
        </div>
        <div style={{ ...ARM_ROW, marginTop: 6, alignItems: 'flex-end' }}>
          <ArmNumField
            label={L('Размах кисти, см', 'Hand span, cm')}
            value={spanStr}
            onChange={setSpanStr}
            placeholder={L('напр. 21', 'e.g. 21')}
            testId="armlift-hand-span"
          />
          <ArmNumField
            label={L('Ладонь, см', 'Palm, cm')}
            value={palmStr}
            onChange={setPalmStr}
            placeholder={L('напр. 19', 'e.g. 19')}
            testId="armlift-hand-palm"
          />
          <ArmNumField
            label={L('Большой палец, см', 'Thumb, cm')}
            value={thumbStr}
            onChange={setThumbStr}
            placeholder={L('напр. 11', 'e.g. 11')}
            testId="armlift-hand-thumb"
          />
        </div>
        <div style={{ ...ARM_SMALL, marginTop: 6 }} aria-live="polite" data-testid="armlift-hand-note">
          {armTpl(hand.handNote)}
        </div>
        {hand.thickPenalty && (
          <div style={{ ...ARM_SMALL, marginTop: 2, color: '#f59e0b' }}>
            {L(
              'Толстый гриф объективно дорог этой руке — подбирай снаряд (текст, не штраф к %WR).',
              'A thick bar is objectively costly for this hand — pick your implement accordingly (text note, not a penalty to %WR).',
            )}
          </div>
        )}
      </div>

      {/* ── Условия замера ── */}
      <div style={ARM_CARD} data-testid="armlift-conditions-card">
        <div style={ARM_H}>{L('🧾 Честность условий замера', '🧾 Honesty of measurement conditions')}</div>
        <div style={ARM_SMALL}>
          {L(
            'Срыв на помосте — не всегда слабость: версия RT, некалиброванные диски, жидкий мел и холодный зал делают замер тренировочным (armlift-conditions).',
            'A slip on the platform is not always weakness: RT version, uncalibrated plates, liquid chalk and a cold gym make the measurement training-only (armlift-conditions).',
          )}
        </div>
        {engineId === 'rolling_thunder' && (
          <div style={{ marginTop: 6 }}>
            <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              {L('Версия Rolling Thunder', 'Rolling Thunder version')}
            </div>
            <div
              style={{ ...ARM_ROW, marginTop: 4 }}
              role="group"
              aria-label={L('Версия Rolling Thunder', 'Rolling Thunder version')}
            >
              {RT_VERSIONS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  data-testid={`armlift-rt-${v.id}`}
                  aria-pressed={rtVersion === v.id}
                  style={rtVersion === v.id ? ARM_BTN_ON : ARM_BTN}
                  onClick={() => setRtVersion(v.id)}
                >
                  {v.id === 'unknown' ? L('не знаю', 'not sure') : v.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div
          style={{ ...ARM_ROW, marginTop: 6 }}
          role="group"
          aria-label={L('Условия замера', 'Measurement conditions')}
        >
          <button
            type="button"
            data-testid="armlift-cond-uncalibrated"
            aria-pressed={uncalibrated}
            style={uncalibrated ? ARM_BTN_ON : ARM_BTN}
            onClick={() => setUncalibrated((v) => !v)}
          >
            {L('Диски не калиброваны', 'Uncalibrated plates')}
          </button>
          <button
            type="button"
            data-testid="armlift-cond-chalk"
            aria-pressed={liquidChalk}
            style={liquidChalk ? ARM_BTN_ON : ARM_BTN}
            onClick={() => setLiquidChalk((v) => !v)}
          >
            {L('Жидкий мел', 'Liquid chalk')}
          </button>
          <button
            type="button"
            data-testid="armlift-cond-cold"
            aria-pressed={coldGym}
            style={coldGym ? ARM_BTN_ON : ARM_BTN}
            onClick={() => setColdGym((v) => !v)}
          >
            {L('Холодный зал', 'Cold gym')}
          </button>
        </div>
        <div
          data-testid="armlift-conditions"
          aria-live="polite"
          style={{
            ...ARM_SMALL,
            marginTop: 6,
            fontWeight: 700,
            color: conditions.trainingOnly ? '#f59e0b' : '#22c55e',
          }}
        >
          {armTpl(conditions.conditionsNote)}
        </div>
      </div>

      {/* ── Профилактика ── */}
      <div style={ARM_CARD} data-testid="armlift-safety-card">
        <div style={ARM_H}>
          {L('🛡️ Профилактика и формат (не диагноз)', '🛡️ Prevention and format (not a diagnosis)')}
        </div>
        {ARMLIFT_SAFETY.map((item) => (
          <div
            key={item.id}
            data-testid={`armlift-safety-${item.id}`}
            style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '6px 0' }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{armT(item.titleRu)}</div>
            <div style={{ ...ARM_SMALL, marginTop: 2 }}>{armT(item.detailRu)}</div>
            <div style={{ ...ARM_SMALL, marginTop: 2, color: 'var(--text, #e2e8f0)' }}>→ {armT(item.cueRu)}</div>
            <div style={ARM_SMALL}>
              {L('Источник:', 'Source:')} {armT(item.sourceRu)}
            </div>
          </div>
        ))}
        <div style={{ ...ARM_SMALL, marginTop: 6, color: 'var(--text, #e2e8f0)' }} data-testid="armlift-lms-rules">
          <b>LMS 2026:</b> {armT(LMS_RULES_2026)}
        </div>
      </div>

      <div style={ARM_SMALL} data-testid="armlift-disclaimer">
        {armT(ARMLIFT_DISCLAIMER)}
      </div>
    </section>
  );
};

export default BiomechanicsArmliftingPanel;
