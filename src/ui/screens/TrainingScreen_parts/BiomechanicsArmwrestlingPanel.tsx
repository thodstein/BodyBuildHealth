/**
 * BiomechanicsArmwrestlingPanel.tsx — вкладка «Армрестлинг» в «Биомеханика-лаборатории».
 *
 * Лениво монтируется только при открытой секции (BiomechanicsLabHub → section === 'wrestling').
 * Контент: техники hook / toproll / press, 8 векторов и мышц, рычаги/ось кисть–локоть–плечо,
 * 12 мёртвых точек ARM_BIOMECH с рабочими углами, интерактивный чек-лист humerus и профилактика.
 *
 * Источники чисел/фактов — существующие ARM-движки приложения (не дублируются):
 *  - ARM_BIOMECH / autoValidateArmAngles / angleJointForWeakPoint / vbtThresholdForWeakPoint
 *    (`src/engines/arm/arm-biomechanics.engine.ts`);
 *  - ARM_TECHNIQUE_DRILLS (`arm-technique-curriculum.engine.ts`);
 *  - HUMERUS_CHECKS / checkHumerusChecklist (`arm-humerus-checklist.engine.ts`);
 *  - ARM_MUSCLE_RU (`arm-types.ts`), ARM_TECH_RU (`arm-labels-ru.ts`), WEAK_GROUPS / armExerciseRu
 *    (`arm-hub-shared.ts`), каталог упражнений (`src/core/exercise-catalog-arm.ts`).
 * Связки «техника → векторы → мышцы → слабые точки» — `src/data/arm-biomechanics-wrestling.ts`.
 *
 * Только токены темы, тап-таргеты >=44px, aria-pressed/aria-live, без сети и внешних URL.
 * Учебная модель и практика — не медицинский диагноз и не лечение.
 */
import React, { useMemo, useState } from 'react';
import { useLocale } from '../../../data/interactions-labels';
import {
  ARM_BIOMECH,
  angleJointForWeakPoint,
  autoValidateArmAngles,
  vbtThresholdForWeakPoint,
  type ArmWeakPoint,
} from '../../../engines/arm/arm-biomechanics.engine';
import { ARM_TECHNIQUE_DRILLS } from '../../../engines/arm/arm-technique-curriculum.engine';
import { HUMERUS_CHECKS, checkHumerusChecklist } from '../../../engines/arm/arm-humerus-checklist.engine';
import { ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { ARM_TECH_RU } from './arm-labels-ru';
import { WEAK_GROUPS, armExerciseRu } from './arm-hub-shared';
import {
  ARM_WRESTLING_DISCLAIMER,
  ARM_WRESTLING_LEVERS,
  ARM_WRESTLING_SAFETY,
  ARM_WRESTLING_TECHNIQUES,
  ARM_WRESTLING_VECTORS,
  ARM_WRESTLING_LEVERAGE_RU,
  armWrestlingTechnique,
  armWrestlingVector,
  type ArmWrestlingTechniqueId,
} from '../../../data/arm-biomechanics-wrestling';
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

type HumerusMark = 'pass' | 'fail' | undefined;

const BiomechanicsArmAnatomy3D = React.lazy(() =>
  import('./BiomechanicsArmAnatomy3D').then((m) => ({ default: m.BiomechanicsArmAnatomy3D })),
);
const ArmWrestlingMatch3D = React.lazy(() =>
  import('./ArmWrestlingMatch3D').then((m) => ({ default: m.ArmWrestlingMatch3D })),
);

const ANGLE_JOINT_RU: Record<'wrist' | 'elbow' | 'forearm' | 'none', string> = {
  wrist: 'кисть',
  elbow: 'локоть',
  forearm: 'предплечье',
  none: 'без угла (техника/нагрузка)',
};

function parseAngle(raw: string): number | undefined {
  const s = raw.trim().replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values));
}

export const BiomechanicsArmwrestlingPanel: React.FC = () => {
  const locale = useLocale();
  const t = (ru: string, en: string) => (locale === 'en' ? en : ru);
  const [mode, setMode] = useState<'guide' | '3d' | 'match'>('guide');
  const [techniqueId, setTechniqueId] = useState<ArmWrestlingTechniqueId>('hook');
  const [weakPointId, setWeakPointId] = useState<ArmWeakPoint>('cup_start');
  const [wristStr, setWristStr] = useState('');
  const [armElbow, setArmElbow] = useState('');
  const [armForearm, setArmForearm] = useState('');
  const [humerusMarks, setHumerusMarks] = useState<Record<string, HumerusMark>>({});

  const technique = useMemo(() => armWrestlingTechnique(techniqueId), [techniqueId]);
  const weakPoint = ARM_BIOMECH[weakPointId];

  const techniqueVectors = useMemo(() => technique.vectors.map((id) => armWrestlingVector(id)), [technique]);

  const techniqueDrills = useMemo(
    () => technique.drillIds.map((id) => ARM_TECHNIQUE_DRILLS.find((d) => d.id === id)).filter(Boolean),
    [technique],
  );

  const techniqueExercises = useMemo(() => {
    const ids = uniqueStrings(technique.weakPoints.flatMap((wp) => ARM_BIOMECH[wp]?.corrections ?? []));
    return ids.map((id) => ({ id, name: armExerciseRu(id) }));
  }, [technique]);

  const weakPointExercises = useMemo(
    () => weakPoint.corrections.map((id) => ({ id, name: armExerciseRu(id) })),
    [weakPoint],
  );

  const angleResults = useMemo(() => {
    const wrist = parseAngle(wristStr);
    const elbow = parseAngle(armElbow);
    const forearm = parseAngle(armForearm);
    if (wrist == null && elbow == null && forearm == null) return [];
    return autoValidateArmAngles({ wrist, elbow, forearm });
  }, [wristStr, armElbow, armForearm]);

  const humerusResult = useMemo(() => {
    const failed = HUMERUS_CHECKS.filter((c) => humerusMarks[c.id] === 'fail').map((c) => c.id);
    const passed = HUMERUS_CHECKS.filter((c) => humerusMarks[c.id] === 'pass').map((c) => c.id);
    return checkHumerusChecklist(failed, passed);
  }, [humerusMarks]);

  const chooseTechnique = (id: ArmWrestlingTechniqueId) => {
    setTechniqueId(id);
    const next = armWrestlingTechnique(id);
    if (!next.weakPoints.includes(weakPointId) && next.weakPoints.length > 0) {
      setWeakPointId(next.weakPoints[0]);
    }
  };

  const markHumerus = (id: string, mark: Exclude<HumerusMark, undefined>) => {
    setHumerusMarks((prev) => ({ ...prev, [id]: prev[id] === mark ? undefined : mark }));
  };

  const angleJoint = angleJointForWeakPoint(weakPointId);
  const vbt = vbtThresholdForWeakPoint(weakPointId);
  const angleFilled = Boolean(wristStr.trim() || armElbow.trim() || armForearm.trim());

  return (
    <section data-testid="biomech-armwrestling-panel" aria-label="Армрестлинг: биомеханика стола">
      <ArmPanelHeader
        kicker="АРМРЕСТЛИНГ · БИОМЕХАНИКА СТОЛА"
        title="Векторы, рычаги и техника"
        subtitle="Техники hook / toproll / press, 8 векторов и мышц, рабочие ориентиры углов, 12 слабых точек и профилактика. Числа и упражнения — из ARM-движков приложения; всё считается локально, офлайн."
        chips={['hook · toproll · press', '8 векторов', '12 слабых точек', 'не диагноз']}
      />

      {/* ── Режим: справочник или 3D-анатомия руки (3D монтируется только на своей вкладке) ── */}
      <div style={{ ...ARM_CARD, padding: '10px 12px' }} data-testid="armw-mode-switch">
        <div
          style={ARM_ROW}
          role="group"
          aria-label={t('Режим раздела: справочник или 3D-анатомия', 'Section mode: guide or 3D anatomy')}
        >
          <button
            type="button"
            data-testid="biomech-armwrestling-mode-guide"
            aria-pressed={mode === 'guide'}
            style={mode === 'guide' ? { ...ARM_BTN_ON, textAlign: 'center' } : { ...ARM_BTN, textAlign: 'center' }}
            onClick={() => setMode('guide')}
          >
            {t('Справочник', 'Guide')}
          </button>
          <button
            type="button"
            data-testid="biomech-armwrestling-mode-3d"
            aria-pressed={mode === '3d'}
            style={mode === '3d' ? { ...ARM_BTN_ON, textAlign: 'center' } : { ...ARM_BTN, textAlign: 'center' }}
            onClick={() => setMode('3d')}
          >
            {t('3D-анатомия', '3D anatomy')}
          </button>
          <button
            type="button"
            data-testid="biomech-armwrestling-mode-match"
            aria-pressed={mode === 'match'}
            style={mode === 'match' ? { ...ARM_BTN_ON, textAlign: 'center' } : { ...ARM_BTN, textAlign: 'center' }}
            onClick={() => setMode('match')}
          >
            {t('Борьба за столом', 'Table match')}
          </button>
        </div>
      </div>

      {mode === '3d' && (
        <React.Suspense
          fallback={
            <div className="av2-hint" data-testid="armw-3d-lazy-fallback">
              {t('Загрузка 3D-анатомии руки…', 'Loading arm 3D anatomy…')}
            </div>
          }
        >
          <BiomechanicsArmAnatomy3D initialTechnique={techniqueId} active />
        </React.Suspense>
      )}

      {mode === 'match' && (
        <React.Suspense
          fallback={
            <div className="av2-hint" data-testid="armw-match-lazy-fallback">
              {t('Загрузка симуляции борьбы за столом…', 'Loading table match simulation…')}
            </div>
          }
        >
          <ArmWrestlingMatch3D
            techniqueId={techniqueId}
            weakPointId={weakPointId}
            wristStr={wristStr}
            elbowStr={armElbow}
            forearmStr={armForearm}
            onTechniqueChange={chooseTechnique}
            onWeakPointChange={(wp) => setWeakPointId(wp)}
            onAngleChange={(field, value) => {
              if (field === 'wrist') setWristStr(value);
              else if (field === 'elbow') setArmElbow(value);
              else setArmForearm(value);
            }}
            active
          />
        </React.Suspense>
      )}

      {mode === 'guide' && (
        <>
          {/* ── Техники ── */}
          <div style={ARM_CARD} data-testid="armw-technique-card">
            <div style={ARM_H}>🥊 Техника: выбери стиль</div>
            <div style={ARM_ROW} role="group" aria-label="Техника армрестлинга">
              {ARM_WRESTLING_TECHNIQUES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`armw-technique-${t.id}`}
                  aria-pressed={techniqueId === t.id}
                  style={techniqueId === t.id ? ARM_BTN_ON : ARM_BTN}
                  onClick={() => chooseTechnique(t.id)}
                >
                  {ARM_TECH_RU[t.id] ?? t.id}
                </button>
              ))}
            </div>

            <div data-testid="armw-technique-detail" style={{ marginTop: 8 }}>
              <div style={{ ...ARM_ROW, justifyContent: 'space-between' }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  {ARM_TECH_RU[technique.id] ?? technique.id} · {technique.taglineRu}
                </div>
                <span style={ARM_TAG}>{ARM_WRESTLING_LEVERAGE_RU[technique.leverage]}</span>
              </div>
              <div style={{ ...ARM_SMALL, marginTop: 4 }}>{technique.summaryRu}</div>

              <div style={{ ...ARM_ROW, marginTop: 8 }}>
                <span style={ARM_TAG}>Векторы</span>
                {techniqueVectors.map((v) => (
                  <span key={v.id} style={ARM_TAG}>
                    {v.nameRu}
                  </span>
                ))}
              </div>
              <div style={{ ...ARM_ROW, marginTop: 6 }}>
                <span style={ARM_TAG}>Мышцы</span>
                {technique.muscles.map((m) => (
                  <span key={m} style={ARM_TAG}>
                    {ARM_MUSCLE_RU[m] ?? m}
                  </span>
                ))}
              </div>
              <div style={{ ...ARM_SMALL, marginTop: 6 }}>
                <b>Когда:</b> {technique.whenRu}
              </div>

              <div style={{ marginTop: 8 }}>
                <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  Дриллы техники (ARM_TECHNIQUE_DRILLS)
                </div>
                {techniqueDrills.map((drill) =>
                  drill ? (
                    <div
                      key={drill.id}
                      data-testid={`armw-drill-${drill.id}`}
                      style={{
                        borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        padding: '6px 0',
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                        {drill.name} <span style={ARM_SMALL}>· {drill.focus}</span>
                      </div>
                      <div style={{ ...ARM_SMALL, marginTop: 2 }}>Подсказки: {drill.cues.join(' · ')}</div>
                      <div style={{ ...ARM_SMALL, color: '#f59e0b' }}>Ошибки: {drill.errors.join(' · ')}</div>
                    </div>
                  ) : null,
                )}
              </div>

              <div style={{ marginTop: 8 }}>
                <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  Рабочие углы техники (ориентиры практики ARM_BIOMECH, не норматив)
                </div>
                {technique.weakPoints.map((wp) => {
                  const bio = ARM_BIOMECH[wp];
                  if (!bio) return null;
                  return (
                    <div
                      key={wp}
                      data-testid={`armw-angle-${wp}`}
                      style={{ display: 'flex', justifyContent: 'space-between', gap: 8, ...ARM_SMALL }}
                    >
                      <span>{bio.label}</span>
                      <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {bio.angleRangeDeg[0]}–{bio.angleRangeDeg[1]}° · {ANGLE_JOINT_RU[angleJointForWeakPoint(wp)]}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: 8 }}>
                <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                  Упражнения из ARM-каталога
                </div>
                <div style={{ ...ARM_ROW, marginTop: 4 }}>
                  {techniqueExercises.map((ex) => (
                    <span key={ex.id} style={ARM_TAG} data-testid={`armw-ex-${ex.id}`}>
                      {ex.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ── Векторы и мышцы ── */}
          <div style={ARM_CARD} data-testid="armw-vectors-card">
            <div style={ARM_H}>🧭 Векторы и мышцы: 8 ключевых качеств</div>
            <div style={ARM_SMALL}>
              Вектор — направление усилия и рычаг, а не «отдельная мышца». Слабые точки ведут в ARM_BIOMECH (углы, кью,
              упражнения); мышцы — из ARM_MUSCLE_RU.
            </div>
            {ARM_WRESTLING_VECTORS.map((v) => {
              const usedIn = ARM_WRESTLING_TECHNIQUES.filter((t) => t.vectors.includes(v.id)).map(
                (t) => ARM_TECH_RU[t.id] ?? t.id,
              );
              return (
                <div
                  key={v.id}
                  data-testid={`armw-vector-${v.id}`}
                  style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '8px 0' }}
                >
                  <div style={{ ...ARM_ROW, justifyContent: 'space-between' }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{v.nameRu}</div>
                    <span style={ARM_TAG}>{ARM_WRESTLING_LEVERAGE_RU[v.leverage]}</span>
                  </div>
                  <div style={{ ...ARM_SMALL, marginTop: 2 }}>{v.shortRu}</div>
                  <div style={{ ...ARM_SMALL, marginTop: 4 }}>
                    <b>Сустав/сегмент:</b> {v.jointRu} · <b>Техники:</b> {usedIn.join(', ')}
                  </div>
                  <div style={{ ...ARM_SMALL, marginTop: 2 }}>
                    <b>Мышцы:</b> {v.muscles.map((m) => ARM_MUSCLE_RU[m] ?? m).join(' · ')}
                  </div>
                  {v.weakPoints.length > 0 && (
                    <div style={{ ...ARM_SMALL, marginTop: 2 }}>
                      <b>Слабые точки:</b> {v.weakPoints.map((wp) => ARM_BIOMECH[wp]?.label ?? wp).join(' · ')}
                    </div>
                  )}
                  <div style={{ marginTop: 4 }}>
                    <ArmBulletList items={v.cuesRu} mark="✓" />
                    <ArmBulletList items={v.mistakesRu} mark="✕" color="#f59e0b" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── Рычаги и ось ── */}
          <div style={ARM_CARD} data-testid="armw-levers-card">
            <div style={ARM_H}>📐 Рычаги, ось и постановка</div>
            {ARM_WRESTLING_LEVERS.map((lever) => (
              <div
                key={lever.id}
                data-testid={`armw-lever-${lever.id}`}
                style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '6px 0' }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{lever.titleRu}</div>
                <div style={{ ...ARM_SMALL, marginTop: 2 }}>{lever.detailRu}</div>
                <div style={{ ...ARM_SMALL, marginTop: 2, color: 'var(--text, #e2e8f0)' }}>→ {lever.cueRu}</div>
                <div style={ARM_SMALL}>Источник: {lever.sourceRu}</div>
              </div>
            ))}
          </div>

          {/* ── Быстрый чек углов ── */}
          <div style={ARM_CARD} data-testid="armw-angle-check">
            <div style={ARM_H}>📏 Углы: быстрый чек по ARM_BIOMECH</div>
            <div style={ARM_SMALL}>
              Введи текущие углы (градусы) — движок сверит их с диапазонами мёртвых точек и подскажет кью. Это ориентиры
              практики, не норматив и не диагноз.
            </div>
            <div style={{ ...ARM_ROW, marginTop: 6, alignItems: 'flex-end' }}>
              <ArmNumField
                label="Кисть, °"
                value={wristStr}
                onChange={setWristStr}
                testId="armw-angle-wrist"
                placeholder="напр. 10"
              />
              <ArmNumField
                label="Локоть, °"
                value={armElbow}
                onChange={setArmElbow}
                testId="armw-angle-elbow"
                placeholder="напр. 100"
              />
              <ArmNumField
                label="Предплечье, °"
                value={armForearm}
                onChange={setArmForearm}
                testId="armw-angle-forearm"
                placeholder="напр. 90"
              />
              {angleFilled && (
                <button
                  type="button"
                  style={ARM_BTN}
                  onClick={() => {
                    setWristStr('');
                    setArmElbow('');
                    setArmForearm('');
                  }}
                  data-testid="armw-angle-reset"
                >
                  Сбросить
                </button>
              )}
            </div>
            {angleResults.length > 0 ? (
              <div style={{ marginTop: 6 }} aria-live="polite" data-testid="armw-angle-results">
                {angleResults.map((r) => (
                  <div
                    key={r.weakPoint}
                    data-testid={`armw-angle-result-${r.weakPoint}`}
                    style={{ ...ARM_SMALL, color: r.valid ? '#22c55e' : '#f59e0b' }}
                  >
                    {r.valid ? '✓' : '⚠'} {r.recommendation}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ ...ARM_SMALL, marginTop: 6 }}>
                {angleFilled
                  ? 'Нет углов, к которым применим диапазон (или значение не число).'
                  : 'Введи угол — появится сверка с диапазонами.'}
              </div>
            )}
          </div>

          {/* ── Слабые точки ── */}
          <div style={ARM_CARD} data-testid="armw-weakpoints-card">
            <div style={ARM_H}>🎯 12 слабых точек и упражнения</div>
            {WEAK_GROUPS.map((group) => (
              <div key={group.title} style={{ marginBottom: 6 }}>
                <div style={{ ...ARM_SMALL, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{group.title}</div>
                <div style={{ ...ARM_ROW, marginTop: 4 }} role="group" aria-label={`Слабые точки: ${group.title}`}>
                  {group.points.map((wp) => (
                    <button
                      key={wp}
                      type="button"
                      data-testid={`armw-wp-${wp}`}
                      aria-pressed={weakPointId === wp}
                      style={weakPointId === wp ? ARM_BTN_ON : ARM_BTN}
                      onClick={() => setWeakPointId(wp)}
                    >
                      {ARM_BIOMECH[wp]?.label ?? wp}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <div data-testid="armw-wp-detail" style={{ marginTop: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{weakPoint.label}</div>
              <div style={{ ...ARM_SMALL, marginTop: 2 }}>
                <b>Сустав:</b> {weakPoint.joint} · <b>Диапазон:</b> {weakPoint.angleRangeDeg[0]}–
                {weakPoint.angleRangeDeg[1]}° · <b>Валидация:</b> {ANGLE_JOINT_RU[angleJoint]}
              </div>
              <div style={{ ...ARM_SMALL, marginTop: 2 }}>
                <b>Ключевой сустав:</b> {weakPoint.keyJoint}
              </div>
              <div style={{ ...ARM_SMALL, marginTop: 2 }}>
                <b>Слабые мышцы:</b> {weakPoint.weakMuscles.map((m) => ARM_MUSCLE_RU[m] ?? m).join(' · ')}
              </div>
              <div style={{ ...ARM_SMALL, marginTop: 4 }}>{weakPoint.biomechanicalReason}</div>
              <div style={{ ...ARM_SMALL, marginTop: 4, color: 'var(--text, #e2e8f0)' }}>
                <b>Кью:</b> {weakPoint.loadCues}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                  gap: 6,
                  marginTop: 6,
                }}
              >
                <ArmMetricBox
                  label="Целевая интенсивность (эвристика)"
                  value={`${Math.round(weakPoint.intensityPct * 100)}%`}
                />
                <ArmMetricBox label="VBT внимание / стоп" value={`${vbt.warnPct}% / ${vbt.stopPct}%`} />
              </div>
              <div style={{ ...ARM_SMALL, marginTop: 6 }}>
                <b>Упражнения (ARM-каталог):</b>
              </div>
              <div style={{ ...ARM_ROW, marginTop: 4 }}>
                {weakPointExercises.map((ex) => (
                  <span key={ex.id} style={ARM_TAG} data-testid={`armw-wp-ex-${ex.id}`}>
                    {ex.name}
                  </span>
                ))}
              </div>
              {weakPoint.references.length > 0 && (
                <div style={{ ...ARM_SMALL, marginTop: 6 }}>
                  Практика/источники движка: {weakPoint.references.join(' · ')}
                </div>
              )}
            </div>
          </div>

          {/* ── Профилактика / humerus ── */}
          <div style={ARM_CARD} data-testid="armw-safety-card">
            <div style={ARM_H}>🛡️ Ошибки и профилактика (не диагноз)</div>
            <div style={ARM_SMALL}>
              Чек-лист humerus перед тяжёлым столом: любой «проблема» — стоп тяжёлого стола сегодня (логика
              checkHumerusChecklist). Отмечай пункты кнопками.
            </div>
            <div data-testid="armw-humerus-checklist" style={{ marginTop: 6 }}>
              {HUMERUS_CHECKS.map((c) => {
                const mark = humerusMarks[c.id];
                return (
                  <div
                    key={c.id}
                    style={{
                      borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      padding: '6px 0',
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                      {c.label} <span style={ARM_SMALL}>· {c.hint}</span>
                    </div>
                    <div style={{ ...ARM_ROW, marginTop: 4 }} role="group" aria-label={`${c.label}: отметка`}>
                      <button
                        type="button"
                        data-testid={`armw-humerus-${c.id}-pass`}
                        aria-pressed={mark === 'pass'}
                        aria-label={`${c.label}: ок`}
                        style={mark === 'pass' ? ARM_BTN_ON : ARM_BTN}
                        onClick={() => markHumerus(c.id, 'pass')}
                      >
                        ✓ Ок
                      </button>
                      <button
                        type="button"
                        data-testid={`armw-humerus-${c.id}-fail`}
                        aria-pressed={mark === 'fail'}
                        aria-label={`${c.label}: проблема`}
                        style={mark === 'fail' ? { ...ARM_BTN_ON, borderColor: '#f59e0b', color: '#f59e0b' } : ARM_BTN}
                        onClick={() => markHumerus(c.id, 'fail')}
                      >
                        ✕ Проблема
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div
              data-testid="armw-humerus-status"
              aria-live="polite"
              style={{
                ...ARM_SMALL,
                marginTop: 6,
                fontWeight: 700,
                color: humerusResult.stopLine ? '#f59e0b' : humerusResult.ok ? '#22c55e' : 'var(--text-muted, #94a3b8)',
              }}
            >
              {humerusResult.stopLine
                ? humerusResult.stopLine
                : humerusResult.ok
                  ? `✓ Чек-лист пройден: ${humerusResult.assessed}/${humerusResult.total} — ось и позиция в порядке.`
                  : `Оценено ${humerusResult.assessed}/${humerusResult.total} — отметь все ${humerusResult.total} пунктов (Ок/Проблема).`}
            </div>

            <div style={{ marginTop: 8 }}>
              {ARM_WRESTLING_SAFETY.map((item) => (
                <div
                  key={item.id}
                  data-testid={`armw-safety-${item.id}`}
                  style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '6px 0' }}
                >
                  <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{item.titleRu}</div>
                  <div style={{ ...ARM_SMALL, marginTop: 2 }}>{item.detailRu}</div>
                  <div style={{ ...ARM_SMALL, marginTop: 2, color: 'var(--text, #e2e8f0)' }}>→ {item.cueRu}</div>
                  <div style={ARM_SMALL}>Источник: {item.sourceRu}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={ARM_SMALL} data-testid="armw-disclaimer">
            {ARM_WRESTLING_DISCLAIMER}
          </div>
        </>
      )}
    </section>
  );
};

export default BiomechanicsArmwrestlingPanel;
