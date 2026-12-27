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
import { ARM_DISC_RU } from './arm-labels-ru';
import { armExerciseRu } from './arm-hub-shared';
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

export interface BiomechanicsArmliftingPanelProps {
  /** Пол из антропометрии профиля (для % WR/ориентира). */
  sex?: 'MALE' | 'FEMALE';
}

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

export const BiomechanicsArmliftingPanel: React.FC<BiomechanicsArmliftingPanelProps> = ({ sex }) => {
  const sexParam = sex === 'FEMALE' ? 'female' : 'male';
  const [discId, setDiscId] = useState<ArmliftDisciplineId>('rolling_thunder');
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
        refLabel: 'ориентир',
        pctUnit: '% ориентира',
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
      wrRef: platformWrRef(engineId),
      refLabel: platformRefLabel(engineId),
      pctUnit: platformPctUnit(engineId),
      internal: platformIsInternal(engineId),
    };
  }, [engineId]);

  const faultLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of engineData.faults) map.set(f.id, f.label);
    return map;
  }, [engineData.faults]);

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
    <section data-testid="biomech-armlifting-panel" aria-label="Армлифтинг: хват, снаряды и метрики">
      <ArmPanelHeader
        kicker={`${ARM_DISC_RU.armlifting.toUpperCase()} · ХВАТ И СНАРЯДЫ`}
        title="Дисциплины, хваты и метрики"
        subtitle="Снаряды и форматы, мышцы предплечья, техника и фолы, оценка 1ПМ по удержанию, % WR/ориентира и честность условий замера. WR и внутренние ориентиры разделены; всё считается локально, офлайн."
        chips={['17 дисциплин', 'support · pinch · crush', '1ПМ по удержанию', 'WR ≠ ориентир']}
      />

      {/* ── Дисциплины ── */}
      <div style={ARM_CARD} data-testid="armlift-disc-card">
        <div style={ARM_H}>🏋️ Дисциплины и снаряды</div>
        <div style={ARM_SMALL}>
          Выбери снаряд/формат: для движковых дисциплин подтянутся WR/ориентир, правила 2026, фазы и чек-лист фолов; для
          форматов без движка честно показывается «нет данных».
        </div>
        {CATEGORY_ORDER.map((cat) => {
          const list = ARMLIFT_DISCIPLINES.filter((d) => d.category === cat);
          if (list.length === 0) return null;
          return (
            <div key={cat} style={{ marginTop: 8 }}>
              <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                {armliftCategoryRu(cat)}
              </div>
              <div
                style={{ ...ARM_ROW, marginTop: 4 }}
                role="group"
                aria-label={`Дисциплины: ${armliftCategoryRu(cat)}`}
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
                    {d.nameRu}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        <div data-testid="armlift-disc-detail" style={{ marginTop: 10 }}>
          <div style={{ ...ARM_ROW, justifyContent: 'space-between' }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{disc.nameRu}</div>
            <span style={ARM_TAG}>{armliftCategoryRu(disc.category)}</span>
          </div>
          <div style={{ ...ARM_SMALL, marginTop: 2 }}>{disc.summaryRu}</div>

          {engineData.spec && disc.id === engineId && (
            <div style={{ ...ARM_SMALL, marginTop: 4 }}>
              <b>Снаряд:</b> {engineData.spec.diameterMm} мм · {engineData.spec.rotating ? 'вращается' : 'не вращается'}{' '}
              · хват {engineData.spec.allowedGrips.join('/')} · лямки{' '}
              {engineData.spec.strapsAllowed ? 'разрешены' : 'запрещены'}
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
                  {engineData.internal ? 'Ориентир приложения' : 'Мировой рекорд (WR)'}: М {formatKg(engineData.wrM)} кг
                  · Ж {formatKg(engineData.wrF)} кг
                </div>
                <div>
                  {engineData.internal
                    ? 'Внутренний ориентир приложения — не мировой рекорд.'
                    : 'Мировой рекорд (WR) по канону приложения.'}
                </div>
                {engineData.wrRef && <div>{engineData.wrRef}</div>}
              </>
            ) : (
              <div>Норматив/рекорд: нет данных — в приложении числовой ориентир для этого формата не задан.</div>
            )}
          </div>

          {engineData.rule && (
            <div data-testid="armlift-rule" style={{ marginTop: 6 }}>
              <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                Правила 2026 · {engineData.rule.name}
              </div>
              <div style={ARM_SMALL}>
                <b>Хват:</b> {engineData.rule.grip}
              </div>
              <div style={ARM_SMALL}>
                <b>Тайминг:</b> {engineData.rule.timing}
              </div>
              <div style={ARM_SMALL}>
                <b>Попытки:</b> {engineData.rule.attempts}
              </div>
            </div>
          )}

          <div style={{ marginTop: 8 }}>
            <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              {engineData.timeline ? 'Техника и фазы попытки' : 'Техника (практика) — движковых фаз нет'}
            </div>
            {engineData.timeline ? (
              engineData.timeline.map((phase) => (
                <div
                  key={phase.id}
                  data-testid={`armlift-phase-${phase.id}`}
                  style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '4px 0' }}
                >
                  <div style={{ ...ARM_SMALL, color: 'var(--text, #f8fafc)' }}>
                    <b>{phase.label}:</b> {phase.good}
                  </div>
                  {phase.faultIds.length > 0 && (
                    <div style={{ ...ARM_SMALL, color: '#f59e0b' }}>
                      Фолы: {phase.faultIds.map((id) => faultLabels.get(id) ?? id).join(' · ')}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div style={{ marginTop: 4 }}>
                {disc.cuesRu && disc.cuesRu.length > 0 && <ArmBulletList items={disc.cuesRu} mark="✓" />}
                {disc.mistakesRu && disc.mistakesRu.length > 0 && (
                  <ArmBulletList items={disc.mistakesRu} mark="✕" color="#f59e0b" />
                )}
              </div>
            )}
          </div>

          {engineData.faults.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                Чек-лист фолов снаряда (IronMind / Armlifting USA 2026)
              </div>
              {engineData.faults.map((fault) => (
                <div key={fault.id} data-testid={`armlift-fault-${fault.id}`} style={{ ...ARM_SMALL, marginTop: 2 }}>
                  <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700 }}>{fault.label}</span> — {fault.cue}.{' '}
                  <span>Правило: {fault.rule}.</span>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 8 }}>
            <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              Мышцы и звенья (предплечье/кисть)
            </div>
            <div style={{ ...ARM_ROW, marginTop: 4 }}>
              {disc.muscles.map((m) => (
                <span key={m} style={ARM_TAG} data-testid={`armlift-muscle-${m}`}>
                  {armliftMuscleRu(m)}
                </span>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 8 }}>
            <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              Упражнения из ARM-каталога
            </div>
            <div style={{ ...ARM_ROW, marginTop: 4 }}>
              {disc.catalogExerciseIds.map((id) => (
                <span key={id} style={ARM_TAG} data-testid={`armlift-ex-${id}`}>
                  {armExerciseRu(id)}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Хваты и мышцы ── */}
      <div style={ARM_CARD} data-testid="armlift-grips-card">
        <div style={ARM_H}>✊ Хваты и мышцы предплечья</div>
        <div style={ARM_SMALL}>
          Четыре семейства хвата: support, pinch, crush и кисть/предплечье. Hub канонически тренирует пул grip_pinch;
          каждое семейство — отдельный бюджет, не заменяет другое.
        </div>
        {ARMLIFT_GRIP_TYPES.map((g) => (
          <div
            key={g.id}
            data-testid={`armlift-grip-${g.id}`}
            style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '6px 0' }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{g.nameRu}</div>
            <div style={{ ...ARM_SMALL, marginTop: 2 }}>{g.summaryRu}</div>
            <div style={{ ...ARM_SMALL, marginTop: 2 }}>
              <b>Мышцы:</b> {g.muscles.map((m) => armliftMuscleRu(m)).join(' · ')}
            </div>
            <div style={{ marginTop: 4 }}>
              <ArmBulletList items={g.cuesRu} mark="✓" />
              <ArmBulletList items={g.mistakesRu} mark="✕" color="#f59e0b" />
            </div>
          </div>
        ))}
      </div>

      {/* ── Калькулятор ── */}
      <div style={ARM_CARD} data-testid="armlift-calc-card">
        <div style={ARM_H}>🧮 Калькулятор силы и удержания</div>
        <div style={ARM_SMALL}>
          Оценка 1ПМ по удержанию — практическая эвристика (10 с ≈ 100%, далее −1%/с, пол 0.7), не доказательный
          протокол. % WR/ориентира считается по канону помоста; лесенка попыток — 90/96/102% от цели.
        </div>
        <div style={{ ...ARM_ROW, marginTop: 6, alignItems: 'flex-end' }}>
          <ArmNumField
            label="Вес снаряда, кг"
            value={weightStr}
            onChange={setWeightStr}
            placeholder="напр. 60"
            testId="armlift-calc-weight"
          />
          <ArmNumField
            label="Удержание, с"
            value={holdStr}
            onChange={setHoldStr}
            placeholder="напр. 10"
            testId="armlift-calc-hold"
          />
          <ArmNumField
            label="Холд 70%, с"
            value={subHoldStr}
            onChange={setSubHoldStr}
            placeholder="напр. 60"
            testId="armlift-calc-subhold"
          />
          <ArmNumField
            label="Цель, кг"
            value={targetStr}
            onChange={setTargetStr}
            placeholder="напр. 100"
            testId="armlift-calc-target"
          />
        </div>
        <div style={{ marginTop: 8 }} data-testid="armlift-calc-results">
          {calcEntered ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 6 }}>
                <ArmMetricBox
                  label={`Оценка 1ПМ${holdSec != null && holdSec > 0 ? ` (${holdSec} с)` : ''}`}
                  value={oneRm != null ? `${formatKg(oneRm)} кг` : '—'}
                  testId="armlift-calc-1rm"
                />
                <ArmMetricBox
                  label="Уровень удержания (внутренний бенчмарк)"
                  value={holdLevel ? ARMLIFT_LEVEL_RU[holdLevel] : '—'}
                  testId="armlift-calc-level"
                />
                <ArmMetricBox
                  label={engineData.wrKnown ? engineData.pctUnit : 'Ориентир/рекорд'}
                  value={pctResult ? `${pctResult.wrPct}%` : 'нет данных'}
                  testId="armlift-calc-pct"
                />
                <ArmMetricBox
                  label="План попыток (90/96/102%)"
                  value={
                    attempts && attempts.length === 3
                      ? `${formatKg(attempts[0])} / ${formatKg(attempts[1])} / ${formatKg(attempts[2])} кг`
                      : '—'
                  }
                  testId="armlift-calc-attempts"
                />
              </div>
              {pctResult && (
                <div style={{ ...ARM_SMALL, marginTop: 6 }}>
                  {pctResult.note} {engineData.internal ? 'Шкала — внутренний ориентир приложения, не WR.' : ''}
                </div>
              )}
              {holdLevel && (
                <div style={{ ...ARM_SMALL, marginTop: 4 }}>
                  Уровень удержания — внутренний бенчмарк приложения (armlift-benchmarks), не норматив федерации.
                </div>
              )}
              {holdCurve && (
                <div style={{ ...ARM_SMALL, marginTop: 4 }} data-testid="armlift-calc-curve">
                  <b>Кривая удержания</b> (соотношение 70%/макс = {holdCurve.ratio}): {holdCurve.note}
                </div>
              )}
            </>
          ) : (
            <div style={ARM_SMALL}>
              Введи вес и время удержания — появится оценка 1ПМ; цель — план попыток; второй холд — кривая удержания.
            </div>
          )}
        </div>
      </div>

      {/* ── Кисть ── */}
      <div style={ARM_CARD} data-testid="armlift-hand-card">
        <div style={ARM_H}>🖐️ Кисть и антропометрия</div>
        <div style={ARM_SMALL}>
          Цена толстого грифа зависит от руки (размах, ладонь, большой палец) — это текстовая поправка к интерпретации,
          не штраф к %WR.
        </div>
        <div style={{ ...ARM_ROW, marginTop: 6, alignItems: 'flex-end' }}>
          <ArmNumField
            label="Размах кисти, см"
            value={spanStr}
            onChange={setSpanStr}
            placeholder="напр. 21"
            testId="armlift-hand-span"
          />
          <ArmNumField
            label="Ладонь, см"
            value={palmStr}
            onChange={setPalmStr}
            placeholder="напр. 19"
            testId="armlift-hand-palm"
          />
          <ArmNumField
            label="Большой палец, см"
            value={thumbStr}
            onChange={setThumbStr}
            placeholder="напр. 11"
            testId="armlift-hand-thumb"
          />
        </div>
        <div style={{ ...ARM_SMALL, marginTop: 6 }} aria-live="polite" data-testid="armlift-hand-note">
          {hand.handNote}
        </div>
        {hand.thickPenalty && (
          <div style={{ ...ARM_SMALL, marginTop: 2, color: '#f59e0b' }}>
            Толстый гриф объективно дорог этой руке — подбирай снаряд (текст, не штраф к %WR).
          </div>
        )}
      </div>

      {/* ── Условия замера ── */}
      <div style={ARM_CARD} data-testid="armlift-conditions-card">
        <div style={ARM_H}>🧾 Честность условий замера</div>
        <div style={ARM_SMALL}>
          Срыв на помосте — не всегда слабость: версия RT, некалиброванные диски, жидкий мел и холодный зал делают замер
          тренировочным (armlift-conditions).
        </div>
        {engineId === 'rolling_thunder' && (
          <div style={{ marginTop: 6 }}>
            <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>Версия Rolling Thunder</div>
            <div style={{ ...ARM_ROW, marginTop: 4 }} role="group" aria-label="Версия Rolling Thunder">
              {RT_VERSIONS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  data-testid={`armlift-rt-${v.id}`}
                  aria-pressed={rtVersion === v.id}
                  style={rtVersion === v.id ? ARM_BTN_ON : ARM_BTN}
                  onClick={() => setRtVersion(v.id)}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div style={{ ...ARM_ROW, marginTop: 6 }} role="group" aria-label="Условия замера">
          <button
            type="button"
            data-testid="armlift-cond-uncalibrated"
            aria-pressed={uncalibrated}
            style={uncalibrated ? ARM_BTN_ON : ARM_BTN}
            onClick={() => setUncalibrated((v) => !v)}
          >
            Диски не калиброваны
          </button>
          <button
            type="button"
            data-testid="armlift-cond-chalk"
            aria-pressed={liquidChalk}
            style={liquidChalk ? ARM_BTN_ON : ARM_BTN}
            onClick={() => setLiquidChalk((v) => !v)}
          >
            Жидкий мел
          </button>
          <button
            type="button"
            data-testid="armlift-cond-cold"
            aria-pressed={coldGym}
            style={coldGym ? ARM_BTN_ON : ARM_BTN}
            onClick={() => setColdGym((v) => !v)}
          >
            Холодный зал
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
          {conditions.conditionsNote}
        </div>
      </div>

      {/* ── Профилактика ── */}
      <div style={ARM_CARD} data-testid="armlift-safety-card">
        <div style={ARM_H}>🛡️ Профилактика и формат (не диагноз)</div>
        {ARMLIFT_SAFETY.map((item) => (
          <div
            key={item.id}
            data-testid={`armlift-safety-${item.id}`}
            style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '6px 0' }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{item.titleRu}</div>
            <div style={{ ...ARM_SMALL, marginTop: 2 }}>{item.detailRu}</div>
            <div style={{ ...ARM_SMALL, marginTop: 2, color: 'var(--text, #e2e8f0)' }}>→ {item.cueRu}</div>
            <div style={ARM_SMALL}>Источник: {item.sourceRu}</div>
          </div>
        ))}
        <div style={{ ...ARM_SMALL, marginTop: 6, color: 'var(--text, #e2e8f0)' }} data-testid="armlift-lms-rules">
          <b>LMS 2026:</b> {LMS_RULES_2026}
        </div>
      </div>

      <div style={ARM_SMALL} data-testid="armlift-disclaimer">
        {ARMLIFT_DISCLAIMER}
      </div>
    </section>
  );
};

export default BiomechanicsArmliftingPanel;
