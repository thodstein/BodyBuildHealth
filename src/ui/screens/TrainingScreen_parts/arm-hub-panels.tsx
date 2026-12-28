/**
 * arm-hub-panels.tsx — панели хаба диагностики: шапка, контролы, вывод,
 * P0-блок, стол-полоса, CTA. Чистая презентация (props H: any), логика
 * живёт в ArmDiagnosticsHub. Строки и aria 1-в-1.
 *
 * Композиция 1-в-1 с ТА-хабом: HubHead = герой (иконка/заголовок/чипы/
 * параметры/как-пользоваться/тост), ряд табов с «Применить» живёт в
 * ArmDiagnosticsHub, HubActionBar = нижняя панель действий (применить +
 * экспорт), как в WLDiagnosticsHub.
 */
import React from 'react';
import { loadRedFlags, saveRedFlags } from '../../../engines/arm/arm-redflags.store';
import { ARM_MUSCLE_RU, ARM_MUSCLES } from '../../../engines/arm/arm-types';
import { ARM_WEAK_POINTS } from '../../../engines/arm/arm-biomechanics.engine';
import { aggregateArmVolume } from '../../../engines/arm/arm-volume.engine';
import { getArmLandmarks } from '../../../engines/arm/arm-volume-landmarks.engine';
import type { ArmWeakPoint } from '../../../engines/arm/arm-biomechanics.engine';
import { scoreLabel } from '../../../engines/arm/arm-scoring.engine';
import { simulateArmInjection } from '../../../engines/arm/arm-simulator.engine';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import { AdSec, AdGrid, AdField, AdChip, AdBtn, AdBanner } from './arm-design-system';

/* Blackline Lab: герой хаба — компактная лабораторная шапка (.dl-hero),
 * палитра/радиусы/токены — arm-diag-lab.css (scoped под .diag-studio .ds-workspace).
 * Строки, data-arm-хуки и aria — 1-в-1 прежние. */
const HUB_SECTION_GAP: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 };
import {
  LEVEL_OPTS,
  TAB_DEFS,
  benchLevelRu,
  wpLabelShort,
  muscleRu,
  causeRu,
  specKindRu,
  findingLevelRu,
  diaryStatusRu,
  armExerciseRu,
  fTestRu,
  HUB_TECHNIQUE_RU,
  matchPhaseRu,
} from './arm-hub-shared';
import { ruCount, ruAdjCount, RU_ADJ_DEAD, RU_FACTS, RU_MUSCLES, RU_POINTS, RU_SETS } from '../../../engines/ru-plural';

const TECHNIQUE_OPTS = [
  { id: 'balanced', label: 'Сбалансировано' },
  { id: 'hook', label: 'Хук' },
  { id: 'toproll', label: 'Топролл' },
  { id: 'press', label: 'Пресс' },
];

export function HubHead({ H }: { H: any }) {
  const { state, report, scoring, showScoring, weightClassAuto, benchRes, forceVecPro, toast, hasWeak } = H;
  const teen = state.ageBand === 'teen';
  const pressBeginner = state.level === 'beginner' && state.technique === 'press';
  return (
    <div className="dl-hero arm-hero" data-tone="amber" data-arm="hub-head">
      <div className="dl-hero-top">
        <div className="dl-hero-icon" aria-hidden>
          🤝
        </div>
        <div className="dl-hero-copy">
          <div className="dl-eyebrow">АРМ · ДИАГНОСТИКА</div>
          <h2 className="dl-title">Арм-диагностика — хаб движения PRO</h2>
          <p className="dl-desc">
            6 вкладок: хват · сила · кисть/ротация · давление · сухожилия и восстановление · коррекция — замеры, VBT,
            F/t (F100/F500), бенчмарки, утомление и сухожильный ACWR
          </p>
        </div>
        <div className="dl-hero-side arm-hero-side">
          <div className="arm-hero-stat">
            {hasWeak ? (
              <>
                <span className="dl-score-sub">БАЛАНС</span>
                <b className="arm-hero-stat-v">
                  {state.weakPoints.length
                    ? state.weakPoints.map((wp: string) => wpLabelShort(wp)).join(', ')
                    : report.weakMuscles.map((m: string) => muscleRu(m)).join(', ')}
                </b>
                <span className="arm-hero-stat-sub">
                  {ruAdjCount((report as any).weakPoints?.length || 0, RU_ADJ_DEAD, RU_POINTS)} ·{' '}
                  {ruCount(report.findings.length, RU_FACTS)}
                </span>
              </>
            ) : (
              <>
                <b className="arm-hero-stat-v">БАЛАНС</b>
                <span className="arm-hero-stat-sub">слабые зоны не выявлены</span>
              </>
            )}
          </div>
          {showScoring &&
            scoring &&
            (() => {
              const pct = Math.max(0, Math.min(100, Number(scoring.score) || 0));
              const col =
                scoring.level === 'ok'
                  ? 'var(--ad-green)'
                  : scoring.level === 'warn'
                    ? 'var(--ad-amber)'
                    : 'var(--ad-red)';
              const circ = 2 * Math.PI * 15;
              return (
                <div className="dl-score" data-arm="hub-score">
                  <span className="ad-score-ring" data-level={scoring.level} aria-hidden>
                    <svg width="68" height="68" viewBox="0 0 40 40" role="img" aria-label={`Скор ${scoring.score}`}>
                      <circle cx="20" cy="20" r="15" fill="none" stroke="var(--ad-edge2)" strokeWidth="5" />
                      <circle
                        cx="20"
                        cy="20"
                        r="15"
                        fill="none"
                        stroke={col}
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray={`${((circ * pct) / 100).toFixed(1)} ${circ.toFixed(1)}`}
                        transform="rotate(-90 20 20)"
                      />
                      <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="900" fill="var(--ad-text)">
                        {scoring.score}
                      </text>
                    </svg>
                  </span>
                  <span className="dl-score-sub">
                    {scoreLabel(scoring.score)} · v{Math.round(scoring.verification * 100)}%
                  </span>
                  {scoring.floors.length > 0 && <div className="ad-tip">{scoring.floors[0]}</div>}
                </div>
              );
            })()}
        </div>
      </div>
      <div className="dl-chips" data-arm="hub-tags">
        <span className="ad-tag">
          Стол {(report.tableRatio * 100).toFixed(0)}% (3/2/1) · Сухожилия {report.tendonLoad ?? '—'}/
          {report.tendonLimit ?? '—'} · WAF {weightClassAuto}кг
        </span>
        <span className="ad-tag">
          {benchLevelRu(benchRes.level)} · {Math.round(benchRes.avgScore * 10) / 10} (сила{' '}
          {forceVecPro.scoreReliable ? forceVecPro.totalScore : '—'})
        </span>
        {report.asymmetryPct != null && <span className="ad-tag">Асимметрия {report.asymmetryPct}%</span>}
      </div>
      <HubControls H={H} />
      {teen && (
        <AdBanner tone="bad">
          <b>⚠ 14–15 лет: зона отрыва медиального надмыщелка</b>
          <div>
            Резкая тяга сгибателей-пронаторов отрывает апофиз роста — боковое давление, спарринги и максимумы запрещены,
            только техника/ОФП + врач. Это скрининг, не диагноз.
          </div>
        </AdBanner>
      )}
      {pressBeginner && (
        <AdBanner tone="warn">
          <b>⚠ Новичкам пресс опасен</b>
          <div>Тендоны локтя рвутся от пресса из невыгодной позиции — только из нейтрали, начни с хука/топролла.</div>
        </AdBanner>
      )}
      <details className="arm-usage">
        <summary className="arm-usage-sum">
          <span className="arm-usage-chev" aria-hidden>
            ▸
          </span>
          <span className="arm-usage-title">ℹ️ Как пользоваться</span>
          <span className="arm-usage-meta">4 шага до плана</span>
        </summary>
        <div className="dl-callout arm-usage-body">
          <div>
            <b>1 Тело</b> — вес, хват (RT/Axle/Pinch), VBT · <b>2 Точки</b> — 1–3 мёртвые точки из 12 (подсветка ● = для
            твоей техники) · <b>3 Тесты</b> — 4 теста F/t + левая/правая + стол/шкала · <b>4 План</b> — причины → топ-3
            → «💉 Вставить» или «→ Применить в Арм-конструктор» внизу. Углы и замеры вводятся вручную; разбор видео по
            позе даёт диапазон углов, но не подсказывает точки.
          </div>
        </div>
      </details>
      {toast && <AdBanner tone="ok">{toast}</AdBanner>}
    </div>
  );
}

/** Параметры атлета: уровень/техника/вес/пол/возраст. Живёт в герое (как в ТА —
 *  перекрёстные входы не размазываны по табам), свёрнут по умолчанию,
 *  саммари всегда показывает текущие значения. */
export function HubControls({ H }: { H: any }) {
  const { state, setState, weightClassAuto } = H;
  const levelLabel = LEVEL_OPTS.find((o) => o.id === state.level)?.label || state.level;
  const techLabel = TECHNIQUE_OPTS.find((o) => o.id === state.technique)?.label || state.technique;
  return (
    <AdSec
      title="🧭 Параметры атлета"
      hook="hub-params"
      collapsible
      defaultOpen={false}
      summary={`${levelLabel} · ${techLabel} · ${state.bwKg || '—'} кг · ${state.sex === 'female' ? 'Ж' : 'М'}${state.ageBand === 'teen' ? ' · 14–15' : ''}`}
    >
      <div style={HUB_SECTION_GAP}>
        <div>
          <div className="ad-fl">Уровень</div>
          <div className="ad-chips">
            {LEVEL_OPTS.map((o) => (
              <AdChip
                key={o.id}
                active={state.level === o.id}
                onClick={() => setState((s: any) => ({ ...s, level: o.id }))}
              >
                {o.label}
              </AdChip>
            ))}
          </div>
        </div>
        <div>
          <div className="ad-fl">Техника</div>
          <div className="ad-chips">
            {TECHNIQUE_OPTS.map((o) => (
              <AdChip
                key={o.id}
                active={state.technique === o.id}
                onClick={() => setState((s: any) => ({ ...s, technique: o.id }))}
              >
                {o.label}
              </AdChip>
            ))}
          </div>
        </div>
        <AdGrid cols="2">
          <AdField label="Вес кг">
            <input
              inputMode="decimal"
              value={state.bwKg}
              onChange={(e) => setState((s: any) => ({ ...s, bwKg: e.target.value }))}
              placeholder="80"
            />
          </AdField>
          <AdField label="Класс WAF">
            <input value={weightClassAuto} readOnly />
          </AdField>
        </AdGrid>
        <div>
          <div className="ad-fl">Пол</div>
          <div className="ad-chips">
            {[
              { id: 'male', label: 'Мужской' },
              { id: 'female', label: 'Женский' },
            ].map((o) => (
              <AdChip
                key={o.id}
                active={state.sex === o.id}
                onClick={() => setState((s: any) => ({ ...s, sex: o.id }))}
              >
                {o.label}
              </AdChip>
            ))}
          </div>
        </div>
        <div>
          <div className="ad-fl">Возраст</div>
          <div className="ad-chips">
            <AdChip
              active={state.ageBand === 'adult'}
              onClick={() => setState((s: any) => ({ ...s, ageBand: s.ageBand === 'adult' ? '' : 'adult' }))}
            >
              Взрослый 16+
            </AdChip>
            <AdChip
              active={state.ageBand === 'teen'}
              tone="red"
              onClick={() => setState((s: any) => ({ ...s, ageBand: s.ageBand === 'teen' ? '' : 'teen' }))}
            >
              Подросток 14–15
            </AdChip>
          </div>
        </div>
      </div>
    </AdSec>
  );
}

/** Обычная неделя плана: не делод/тейпер/пик и weekMult ≥ 0.7 — те же
 *  предикаты, что у MEV-floor в arm-finalize.engine (недели < 0.7 намеренно
 *  ниже MEV, добивка «до минимума» стёрла бы волну 3/2/1). */
function isNormalArmWeek(wk: any): boolean {
  if (!wk) return false;
  if (wk.deload || wk.taper) return false;
  if (wk.phase === 'deload' || wk.phase === 'taper' || wk.phase === 'peaking') return false;
  const scale = Number(wk.weekMult);
  return !Number.isFinite(scale) || scale <= 0 || scale >= 0.7;
}

/** Покрытие MEV по реальному плану: direct-сеты каждой мышцы в обычных неделях
 *  против её MEV. Дефицитом считается мышца, у которой в неделе есть работа
 *  (sets > 0), но direct-сетов меньше MEV — 1-в-1 с honest-строкой
 *  arm-finalize.engine (below MEV после floor/капа/rebalance); показываем
 *  худшую (минимальную) неделю. Без плана — честная пометка «макет». */
function armBelowMevText(plan: any, level: string): string {
  const weeks: any[] = Array.isArray(plan?.weeks) ? plan.weeks : [];
  if (!weeks.length) return 'Покрытие MEV: макет (реального плана нет)';
  const normal = weeks.filter(isNormalArmWeek);
  if (!normal.length) return 'Покрытие MEV: нет обычных недель (делод/пик)';
  try {
    const below: Record<string, { sets: number; mev: number }> = {};
    for (const wk of normal) {
      const agg = aggregateArmVolume([wk]);
      for (const muscle of ARM_MUSCLES) {
        const sets = agg[muscle]?.directSets || 0;
        if (sets <= 0) continue;
        const mev = getArmLandmarks(level, muscle).mev;
        if (sets >= mev) continue;
        const prev = below[muscle];
        if (!prev || sets < prev.sets) below[muscle] = { sets, mev };
      }
    }
    const list = Object.entries(below);
    if (!list.length) return 'Покрытие MEV: в норме';
    const shown = list
      .slice(0, 5)
      .map(([muscle, v]) => `${muscleRu(muscle)}:${Math.round(v.sets * 10) / 10}/${v.mev}`)
      .join(', ');
    return `Покрытие MEV: ${ruCount(list.length, RU_MUSCLES)} ниже MEV: ${shown}`;
  } catch {
    return 'Покрытие MEV: нет данных по плану';
  }
}

export function HubOutput({ H }: { H: any }) {
  const { report, diag, state } = H;
  return (
    <>
      <AdSec title="🔬 Диагностика — мёртвые точки (12) + сустав/сухожилие">
        <div className="ad-muted">
          {report.findings
            .slice(0, 3)
            .map((f: any) => f.text)
            .join(' · ')}{' '}
          {report.asymmetryPct != null ? `· Асим ${report.asymmetryPct}%` : ''}{' '}
          {(report as any).weakPoints?.length
            ? `· точек ${(report as any).weakPoints.map((wp: string) => wpLabelShort(wp)).join(', ')}`
            : ''}
        </div>
        <div className="ad-muted" data-arm="below-mev">
          {armBelowMevText(H.armPlan, state.level)}
        </div>
        {report.findings.length > 3 && (
          <div className="ad-sec">
            {report.findings.map((f: any, i: number) => (
              <div
                key={i}
                className="ad-finding"
                data-level={f.level}
                style={{
                  color:
                    f.level === 'critical'
                      ? 'var(--ad-red)'
                      : f.level === 'warn'
                        ? 'var(--ad-amber)'
                        : 'var(--ad-green)',
                }}
              >
                • {f.text} {f.level !== 'ok' ? '(' + findingLevelRu(f.level) + ')' : ''}
              </div>
            ))}
          </div>
        )}
        {(diag as any).biomechCards?.length ? (
          <div className="ad-muted">
            Биомех-карточки ({(diag as any).biomechCards.length}:{' '}
            {(diag as any).biomechCards.map((c: any) => wpLabelShort(c.weakPoint)).join(', ')}) — полностью во вкладке
            «🤚 Кисть/Ротация» (углы + коррекции + VBT-пороги), здесь не дублируем.
          </div>
        ) : diag.priorities.length === 0 ? (
          <div className="ad-muted">
            Слабые зоны не выявлены — баланс.{' '}
            {H.dynamicReport && (H.dynamicReport as any).asymmetry ? `· ${(H.dynamicReport as any).tactic}` : ''}
          </div>
        ) : (
          <div className="ad-list">
            {diag.priorities.map((p: any, i: number) => (
              <div key={i} className="ad-sec ad-bio" data-valid="na">
                <div className="ad-row">
                  <span>
                    <b>{ARM_MUSCLE_RU[p.muscle as any] || p.muscle}</b>
                  </span>
                  <span className="ad-tag ad-angle">
                    MEV {getArmLandmarks(state.level, p.muscle).mev} · MAV {getArmLandmarks(state.level, p.muscle).mav}{' '}
                    · MRV {getArmLandmarks(state.level, p.muscle).mrv}
                  </span>
                </div>
                <div className="ad-muted">{p.reason}</div>
                <div className="ad-tip">{p.exercises.join(' · ')}</div>
                <div className="ad-muted">
                  Сухожилия: {getArmLandmarks(state.level, p.muscle).mrv <= 9 ? 'низкий лимит (плечо)' : 'в норме'}
                </div>
              </div>
            ))}
          </div>
        )}
        {(report as any).corrections?.length ? (
          <AdBanner tone="ok">
            <b>Инъекция в план (предпросмотр):</b>{' '}
            {(report as any).corrections
              .map(
                (c: any) =>
                  `${wpLabelShort(c.weakPoint)}→${armExerciseRu(c.exercises[0])} @${Math.round(c.intensityPct * 100)}% в ${c.dayTags[0]}`,
              )
              .join(' · ')}
            <div>
              Дней инъекции: {Array.from(new Set((report as any).corrections.map((c: any) => c.dayTags[0]))).join(', ')}{' '}
              · не больше 8 коррекций в день, бюджет скоринга{' '}
              {(report as any).scoring ? (report as any).scoring.score : '—'}
            </div>
          </AdBanner>
        ) : null}
        {H.dynamicReport && (H.dynamicReport as any).metrics && (
          <AdBanner tone="warn">
            <b>Динамика F/t:</b> средняя F/t {(H.dynamicReport as any).avgFt ?? '—'} кг/с · сумма{' '}
            {(H.dynamicReport as any).totalF ?? '—'} кг · тактика {(H.dynamicReport as any).tactic} ·{' '}
            {Object.entries((H.dynamicReport as any).metrics)
              .map(([k, v]: any) => (v ? `${fTestRu(k)}:${v.ftIndex}` : ''))
              .filter(Boolean)
              .join(' · ') || ''}
          </AdBanner>
        )}
      </AdSec>
    </>
  );
}

const RED_FLAGS: Array<{ id: string; label: string }> = [
  { id: 'pain', label: 'Острая боль' },
  { id: 'swell', label: 'Отёк' },
  { id: 'click', label: 'Щелчки в локте' },
  { id: 'numb', label: 'Онемение пальцев' },
  { id: 'fract', label: 'Перелом <6 мес' },
];

export function HubP0Panel({ H }: { H: any }) {
  const {
    state,
    armAudit,
    armWorst,
    armCausesP0,
    armTop3P0,
    armSpecP0,
    diaryTrendsP0,
    diarySuggestP0,
    toggleWeakPoint,
    handleInjectP0,
    injectMsg,
    criticalSideP0,
    specWeeks,
    setSpecWeeks,
    armPlan,
    setTab,
    corrV2,
  } = H;
  // PRO-3 P4: red-flags в персисте (he_arm_diag_redflags), а не только в useState
  const [redFlags, setRedFlags] = React.useState<string[]>(() => {
    try {
      return loadRedFlags();
    } catch {
      return [];
    }
  });
  const [redFlagsError, setRedFlagsError] = React.useState(false);
  const toggleRed = (id: string) => {
    const next = redFlags.includes(id) ? redFlags.filter((x) => x !== id) : [...redFlags, id];
    try {
      // [] = не сохранено (нет согласия/сбой хранилища); успешный пустой выбор возвращает [entry].
      const saved = saveRedFlags(next);
      if (!saved || saved.length === 0) {
        setRedFlagsError(true);
        return;
      }
    } catch {
      setRedFlagsError(true);
      return;
    }
    setRedFlagsError(false);
    setRedFlags(next);
  };
  return (
    <>
      <AdSec
        title="🚨 Red-flags — скрининг перед тестами"
        collapsible
        defaultOpen={false}
        summary={redFlags.length ? `🔴 ${redFlags.length}` : 'проверь себя'}
      >
        <div className="ad-chips" data-arm="red-flags">
          {RED_FLAGS.map((f) => (
            <AdChip key={f.id} active={redFlags.includes(f.id)} tone="red" onClick={() => toggleRed(f.id)}>
              {f.label}
            </AdChip>
          ))}
        </div>
        {redFlagsError && (
          <div className="ad-tip" data-arm="redflags-save-error" role="status">
            ⚠ Не сохранено: включите согласие на хранение замеров или хранилище недоступно
          </div>
        )}
        {redFlags.length > 0 ? (
          <AdBanner tone="bad">
            <b>🔴 Стоп: {redFlags.map((id) => RED_FLAGS.find((f) => f.id === id)?.label).join(', ')}</b>
            <div>
              Сначала врач + return-to-pull (вкладка «Сухожилие/Восстановление»), тесты — после. Это скрининг, не
              диагноз.
            </div>
            <AdBtn variant="danger" onClick={() => setTab('recovery')}>
              → К return-to-pull
            </AdBtn>
          </AdBanner>
        ) : (
          <div className="ad-muted">Ничего из списка? Можно тестироваться. Скрининг, не диагноз.</div>
        )}
      </AdSec>
      <AdSec title="🧬 P0 PRO — план → причины → топ-3 → спец-блок → инъекция">
        <div className="ad-muted">
          {armAudit
            ? `Аудит плана: покрытие ${armAudit.covered.length}/12 (${armAudit.coveragePct}%) · стол ${(armAudit.tableRatio * 100).toFixed(0)}% · статика ${armAudit.staticSets}/динамика ${armAudit.dynamicSets}${
                armAudit.duplicates.length
                  ? ` · дубли: ${armAudit.duplicates
                      .slice(0, 3)
                      .map((id: string) => armExerciseRu(id))
                      .join(', ')}`
                  : ''
              }`
            : 'Нет плана арм — собери в Арм-конструкторе; причины и топ-3 работают и без плана'}
          {armWorst ? ` · 🎯 худшая из выбранных: ${wpLabelShort(armWorst)}` : ''}
        </div>
        {armAudit && (
          <div data-arm="arm-coverage" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
            {ARM_WEAK_POINTS.map((wp: ArmWeakPoint) => {
              const sets = armAudit.byPoint[wp]?.sets ?? 0;
              const worst = armWorst === wp;
              const isSel = state.weakPoints.includes(wp);
              const label = wpLabelShort(wp);
              return (
                <button
                  key={wp}
                  type="button"
                  className="ad-chip"
                  aria-pressed={isSel}
                  aria-label={`${label}: ${ruCount(sets, RU_SETS)}`}
                  title={`${label} — ${ruCount(sets, RU_SETS)}${isSel ? ' · выбрана' : ''}`}
                  onClick={() => toggleWeakPoint(wp)}
                  data-covered={sets > 0 ? 'true' : 'false'}
                  data-worst={worst ? 'true' : 'false'}
                  style={{
                    background: worst
                      ? 'var(--dl-danger-soft, rgba(239,68,68,0.12))'
                      : sets > 0
                        ? 'var(--dl-ok-soft, rgba(34,197,94,0.10))'
                        : isSel
                          ? 'var(--dl-accent-soft, var(--accent-soft))'
                          : 'var(--dl-panel-3, rgba(255,255,255,0.04))',
                    border: `1px solid ${
                      worst
                        ? 'var(--dl-danger, rgba(239,68,68,0.35))'
                        : sets > 0
                          ? 'var(--dl-ok, rgba(34,197,94,0.25))'
                          : isSel
                            ? 'var(--dl-accent-line, var(--accent-line))'
                            : 'var(--dl-line, var(--ad-edge))'
                    }`,
                    color: worst
                      ? 'var(--dl-danger, var(--ad-red))'
                      : sets > 0
                        ? 'var(--dl-ok, var(--ad-green))'
                        : 'var(--dl-fg, var(--ad-text))',
                  }}
                >
                  {label} {sets}
                </button>
              );
            })}
          </div>
        )}
        {state.weakPoints.length > 0 && (
          <div className="ad-list">
            {state.weakPoints.map((wp: ArmWeakPoint) => {
              const cause = (armCausesP0 as any)[wp];
              const top = (armTop3P0 as any)[wp] || [];
              const sim = (() => {
                try {
                  const cs: Record<string, any> = cause && typeof cause.cause === 'string' ? { [wp]: cause.cause } : {};
                  // E2: те же флаги, что инъекция и таб (паритет Δ везде)
                  const simOpts: Record<string, any> = { level: (state as any)?.level };
                  if (Object.keys(cs).length) simOpts.causes = cs;
                  if ((corrV2 as any)?.tendonOverload) simOpts.tendonOverload = true;
                  if ((corrV2 as any)?.waveWeek != null) simOpts.waveWeek = (corrV2 as any).waveWeek;
                  return simulateArmInjection(armPlan as any, wp, null, simOpts);
                } catch {
                  return null;
                }
              })();
              return (
                <div key={wp} className="ad-sec ad-bio" data-valid={cause ? 'ok' : 'na'}>
                  <div>
                    <b>
                      {wpLabelShort(wp)}{' '}
                      {cause ? `· ${causeRu(cause.cause)} (${Math.round(cause.confidence * 100)}%)` : ''}
                    </b>
                  </div>
                  {cause && (
                    <div className="ad-volbar" aria-hidden>
                      <span style={{ width: `${Math.round(cause.confidence * 100)}%` }} />
                    </div>
                  )}
                  {cause && (
                    <div className="ad-muted">
                      {cause.evidence.join(' · ')} → <b>{cause.fix}</b>
                    </div>
                  )}
                  {top.length > 0 && (
                    <div className="ad-tip">
                      Топ-3: {top.map((t: any) => `${armExerciseRu(t.id)} (${t.score})`).join(' · ')}{' '}
                      {sim ? `· Δ ${sim.summary}` : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="ad-muted">
          {armSpecP0
            ? `${armSpecP0.summary} · волна: ${armSpecP0.weeks
                .slice(0, 4)
                .map((w: any) => `Н${w.week}:${specKindRu(w.kind)}`)
                .join(' ')}`
            : ''}
          {diaryTrendsP0.length
            ? ` · 📊 дневник: ${diaryTrendsP0.map((t: any) => `${muscleRu(t.muscle)} ${t.deltaPct}% (${diaryStatusRu(t.status)})`).join(', ')}`
            : ' · 📊 дневник: нет e1RM-тренда (нужны сессии 28-56д)'}
          {diarySuggestP0.length
            ? ` → подсказка: ${diarySuggestP0.map((wp: string) => wpLabelShort(wp)).join(', ')}`
            : ''}
        </div>
        <div className="ad-row">
          <AdField label="Нед спец-блока">
            <input inputMode="numeric" value={specWeeks} onChange={(e) => setSpecWeeks(e.target.value)} />
          </AdField>
          {armWorst && !state.weakPoints.includes(armWorst as any) && (
            <AdBtn variant="amber" data-arm="arm-worst" onClick={() => toggleWeakPoint(armWorst as any)}>
              🎯 Худшая в плане: {wpLabelShort(armWorst)} → разобрать
            </AdBtn>
          )}
          {diarySuggestP0.length > 0 && (
            <AdBtn
              variant="dark"
              onClick={() => {
                for (const p of diarySuggestP0.slice(0, 3))
                  if (!state.weakPoints.includes(p as any)) toggleWeakPoint(p as any);
              }}
            >
              📊 Дневник → в слабые (
              {diarySuggestP0
                .slice(0, 3)
                .map((wp: string) => wpLabelShort(wp))
                .join(', ')}
              )
            </AdBtn>
          )}
          <AdBtn variant="primary" block hero onClick={handleInjectP0}>
            💉 Вставить коррекции в план ({state.weakPoints.length || 0})
          </AdBtn>
          {criticalSideP0 && <span className="ad-tip">🔴 критично — боковое давление только ремень/изометрия</span>}
        </div>
        {injectMsg && (
          <AdBanner tone={injectMsg.startsWith('✓') || injectMsg.startsWith('↩') ? 'ok' : 'warn'}>{injectMsg}</AdBanner>
        )}
      </AdSec>
    </>
  );
}

export function HubTabNext({ H }: { H: any }) {
  const { tab, setTab } = H;
  const idx = Math.max(
    0,
    TAB_DEFS.findIndex((t) => t.id === tab),
  );
  const next = TAB_DEFS[(idx + 1) % TAB_DEFS.length];
  return (
    <div style={{ marginTop: 8 }}>
      <AdBtn variant="ghost" block aria-label="Следующий шаг диагностики" onClick={() => setTab(next.id)}>
        Шаг {idx + 1} из {TAB_DEFS.length} · Далее: {next.icon} {next.label} →
      </AdBtn>
    </div>
  );
}

const SCEN_KEY = 'he_arm_diag_scenarios';
// PRO-3 P5: полный снимок — все поля стейта + мобильность/боли/TIQ/матчап/бенчи.
// Legacy-снимки (только fields+weakPoints) грузятся с дефолтами, не крашатся.
type DiagScenario = {
  id: string;
  date: string;
  fields: Record<string, string>;
  weakPoints: string[];
  mob?: { fails: Record<string, boolean>; retest: string };
  pains?: { elbow: string; wrist: string; sleep: string };
  matchup?: { opp: string; hand: string; wd: string };
  tiq?: Array<Record<string, unknown>>;
  bench?: { level: string };
  /** Движение схватки P1–P6: только заполненное (строки как есть, флаги '1'). */
  movement?: Record<string, string>;
};

// Движение схватки: строковые ключи состояния хаба + флаги (dg* — boolean).
const MV_STR_KEYS = [
  'mvPhase',
  'mvDetail',
  'stReaction',
  'stFalse',
  'stCenter',
  'vecSR',
  'vecSP',
  'vecSB',
  'vecSS',
  'vecMR',
  'vecMP',
  'vecMB',
  'vecMS',
  'vecPR',
  'vecPP',
  'vecPB',
  'vecPS',
  'tsWrist',
  'tsPron',
  'tsRising',
  'tsPin',
  'tsR1',
  'tsR3',
  'flElbow',
  'flShoulder',
  'flPeg',
  'flClean',
  'flLosing',
  'dgElbow',
];
const MV_BOOL_KEYS = ['dgLosing', 'dgSideMax', 'dgFatigue', 'dgPress'];

function takeMovement(H: any): Record<string, string> | undefined {
  const m: Record<string, string> = {};
  try {
    for (const k of MV_STR_KEYS) {
      const v = H?.[k];
      if (typeof v === 'string' && v.trim()) m[k] = v.trim().slice(0, 120);
    }
    for (const b of MV_BOOL_KEYS) {
      if (H?.[b] === true) m[b] = '1';
    }
  } catch {
    /* noop */
  }
  return Object.keys(m).length ? m : undefined;
}

function loadMovement(H: any, m: Record<string, string> | undefined): void {
  if (!m || typeof m !== 'object') return;
  try {
    for (const k of MV_STR_KEYS) {
      if (typeof m[k] === 'string') {
        const set = H?.['set' + k[0].toUpperCase() + k.slice(1)];
        if (typeof set === 'function') set(m[k]);
      }
    }
    for (const b of MV_BOOL_KEYS) {
      const set = H?.['set' + b[0].toUpperCase() + b.slice(1)];
      if (typeof set === 'function') set(m[b] === '1');
    }
  } catch {
    /* noop */
  }
}
function loadScenarios(consent: boolean): DiagScenario[] {
  try {
    // 18.12.2026 (audit P2-9): проверяем фактический маркер согласия на момент
    // чтения/записи, а не только проп `consent` (он может устареть после wipe из другого хаба).
    if (!consent || !armConsentGranted()) return [];
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SCEN_KEY) : null;
    const j = raw ? JSON.parse(raw) : [];
    return Array.isArray(j) ? j.filter((s) => s && typeof s === 'object').slice(0, 6) : [];
  } catch {
    return [];
  }
}
function saveScenarios(list: DiagScenario[], consent: boolean): boolean {
  try {
    if (!consent || !armConsentGranted() || typeof localStorage === 'undefined') return false;
    localStorage.setItem(SCEN_KEY, JSON.stringify(list.slice(0, 6)));
    return true;
  } catch {
    return false;
  }
}

export function HubScenarios({ H }: { H: any }) {
  const {
    state,
    setState,
    setMob,
    setMobRetest,
    setPainElbow,
    setPainWrist,
    setSleepHours,
    setMuState,
    saveMu,
    setTiq,
    saveTiqAll,
    muState,
    tiq,
    mob,
    mobRetest,
    painElbow,
    painWrist,
    sleepHours,
    benchRes,
    consent,
  } = H;
  const [scens, setScens] = React.useState<DiagScenario[]>(() => loadScenarios(!!consent));
  const [scensError, setScensError] = React.useState(false);
  const take = () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const s: DiagScenario = {
      id: `${d.getTime()}`,
      date: `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
      fields: {
        rtKg: state.rtKg,
        axleKg: state.axleKg,
        axleImpl: state.axleImpl,
        excalKg: state.excalKg,
        pinchSec: state.pinchSec,
        sideKg: state.sideKg,
        backKg: state.backKg,
        leftKg: state.leftKg,
        rightKg: state.rightKg,
        bwKg: state.bwKg,
        sex: state.sex,
        ageBand: state.ageBand,
        technique: state.technique,
        level: state.level,
        elbowDeg: state.elbowDeg,
        forearmDeg: state.forearmDeg,
        wristDeg: state.wristDeg,
        direction: state.direction,
        vbtWeight: state.vbtWeight,
        vbtReps: state.vbtReps,
        vbtVel: state.vbtVel,
        vbtVel2: state.vbtVel2 || '',
        wristCurlLb: state.wristCurlLb,
        pronHoldSec: state.pronHoldSec,
        cupHoldSec: state.cupHoldSec,
        cocLevel: state.cocLevel,
        fingerKg: state.fingerKg,
        fingerMs: state.fingerMs,
        hammerKg: state.hammerKg,
        hammerMs: state.hammerMs,
        hookKg: state.hookKg,
        hookMs: state.hookMs,
        cupKg: state.cupKg,
        cupMs: state.cupMs,
      },
      weakPoints: [...state.weakPoints],
      // PRO-3 P5: P1-мобильность/боли/TIQ/матчап/бенч — в тот же снимок
      mob: { fails: { ...(mob || {}) }, retest: mobRetest || '' },
      pains: { elbow: painElbow || '', wrist: painWrist || '', sleep: sleepHours || '' },
      matchup: { opp: muState?.opp || 'unknown', hand: muState?.hand || 'unknown', wd: muState?.wd || '' },
      tiq: Array.isArray(tiq) ? tiq.map((b: any) => ({ ...b })) : [],
      bench: { level: benchRes?.level || '' },
      // Движение схватки P1–P6 — в тот же снимок (только заполненное)
      ...(takeMovement(H) ? { movement: takeMovement(H) } : {}),
    };
    const nextScens = [s, ...scens].slice(0, 6);
    setScens(nextScens);
    setScensError(!saveScenarios(nextScens, !!consent));
  };
  const load = (s: DiagScenario) => {
    setState((prev: any) => ({ ...prev, ...s.fields, weakPoints: [...s.weakPoints] }));
    try {
      if (s.mob) {
        for (const [k, v] of Object.entries(s.mob.fails || {})) setMob?.(k, !!v);
        if (s.mob.retest) setMobRetest?.(s.mob.retest);
      }
      if (s.pains) {
        if (s.pains.elbow) setPainElbow?.(s.pains.elbow);
        if (s.pains.wrist) setPainWrist?.(s.pains.wrist);
        if (s.pains.sleep) setSleepHours?.(s.pains.sleep);
      }
      if (s.matchup) {
        setMuState?.(s.matchup);
        try {
          saveMu?.(s.matchup);
        } catch {
          /* noop */
        }
      }
      if (Array.isArray(s.tiq)) {
        try {
          saveTiqAll ? saveTiqAll(s.tiq as any) : setTiq?.(s.tiq);
        } catch {
          /* noop */
        }
      }
      loadMovement(H, (s as DiagScenario).movement);
    } catch {
      /* noop */
    }
  };
  const drop = (id: string) => {
    const nextScens = scens.filter((s) => s.id !== id);
    setScens(nextScens);
    setScensError(!saveScenarios(nextScens, !!consent));
  };
  const deltaLine = (s: DiagScenario) => {
    const parts: string[] = [];
    const num = (a: string, b: string, label: string) => {
      const x = parseFloat(a);
      const y = parseFloat(b);
      if (Number.isFinite(x) && Number.isFinite(y) && x > 0 && y > 0 && x !== y)
        parts.push(`${label} ${y > x ? '+' : ''}${Math.round((y - x) * 10) / 10}`);
    };
    num(s.fields.rtKg, state.rtKg, 'RT');
    num(s.fields.excalKg, state.excalKg, 'Excal');
    num(s.fields.sideKg, state.sideKg, 'Side');
    num(s.fields.backKg, state.backKg, 'Back');
    num(s.fields.pinchSec, state.pinchSec, 'Pinch');
    const added = state.weakPoints.filter((w: string) => !s.weakPoints.includes(w));
    const gone = s.weakPoints.filter((w: string) => !state.weakPoints.includes(w));
    if (added.length) parts.push(`точки +${added.map((wp: string) => wpLabelShort(wp)).join('+')}`);
    if (gone.length) parts.push(`точки −${gone.map((wp: string) => wpLabelShort(wp)).join('−')}`);
    return parts.length ? `Δ vs сейчас: ${parts.join(' · ')}` : 'Δ vs сейчас: без изменений';
  };
  return (
    <>
      <AdSec
        title={`📸 Сценарии замеров (${scens.length}/6)`}
        collapsible
        defaultOpen={false}
        summary={scens.length ? 'было/стало' : 'сними сейчас'}
      >
        <div className="ad-row">
          <AdBtn variant="dark" onClick={take}>
            📸 Снапшот текущего
          </AdBtn>
          {scens.length === 0 && (
            <span className="ad-muted">Сними замер — через недели сравнишь прогресс RT/Side/точек.</span>
          )}
        </div>
        {scensError && (
          <div className="ad-tip" data-arm="scenarios-save-error" role="status">
            ⚠ Не сохранено: включите согласие на хранение замеров или хранилище недоступно
          </div>
        )}
        {scens.length > 0 && (
          <div className="ad-list">
            {scens.map((s) => (
              <div key={s.id} className="ad-sec" data-arm="scenario">
                <div className="ad-row">
                  <span>
                    <b>{s.date}</b>
                  </span>
                  <span className="ad-muted">
                    RT {s.fields.rtKg || '—'} · Side {s.fields.sideKg || '—'} · точки{' '}
                    {s.weakPoints.map((wp: string) => wpLabelShort(wp)).join(', ') || '—'}
                  </span>
                </div>
                {(s.bench?.level ||
                  s.matchup?.opp ||
                  (s.tiq && s.tiq.length) ||
                  (s as DiagScenario).movement?.mvPhase) && (
                  <div className="ad-muted">
                    Подробно: {s.bench?.level ? `бенч ${benchLevelRu(s.bench.level)}` : ''}
                    {s.bench?.level && (s.matchup?.opp || (s.tiq && s.tiq.length)) ? ' · ' : ''}
                    {s.matchup && s.matchup.opp !== 'unknown'
                      ? `матчап ${HUB_TECHNIQUE_RU[s.matchup.opp] || s.matchup.opp}`
                      : ''}
                    {s.matchup && s.matchup.opp !== 'unknown' && s.tiq && s.tiq.length ? ' · ' : ''}
                    {s.tiq && s.tiq.length ? `TIQ ${s.tiq.length}` : ''}
                    {((s.tiq && s.tiq.length) || (s.matchup && s.matchup.opp !== 'unknown')) &&
                    (s as DiagScenario).movement?.mvPhase
                      ? ' · '
                      : ''}
                    {(s as DiagScenario).movement?.mvPhase
                      ? `движение: фаза ${matchPhaseRu((s as DiagScenario).movement?.mvPhase)}`
                      : ''}
                  </div>
                )}
                <div className="ad-muted">{deltaLine(s)}</div>
                <div className="ad-row">
                  <AdBtn variant="dark" onClick={() => load(s)}>
                    📥 Загрузить
                  </AdBtn>
                  <AdBtn variant="dark" onClick={() => drop(s.id)}>
                    ✕
                  </AdBtn>
                </div>
              </div>
            ))}
          </div>
        )}
      </AdSec>
    </>
  );
}

export function HubAction({ H }: { H: any }) {
  const { applyToConstructor, state, diag, dynamicReport, report, criticalSideP0, armTop3P0 } = H;
  const pts: string[] = state.weakPoints.length ? state.weakPoints : [];
  const muscles: string[] = pts.length ? [] : diag.weakMuscles.slice(0, 2);
  const dynKeys: string[] =
    dynamicReport && (dynamicReport as any).metrics
      ? Object.entries((dynamicReport as any).metrics)
          .filter(([, v]) => !!v)
          .map(([k]) => k)
      : [];
  const days: string[] = Array.from(new Set(((report as any).corrections || []).map((c: any) => c.dayTags[0])));
  const hasPayload = pts.length > 0 || muscles.length > 0 || dynKeys.length > 0;
  const ptsLabels = pts.map((p) => wpLabelShort(p));
  const musclesLabels = muscles.map((m) => muscleRu(m));
  const label = ptsLabels.join(', ') || musclesLabels.join(', ') || (dynKeys.length ? 'динамика' : 'баланс');
  return (
    <AdSec
      title="📦 Что уедет в конструктор"
      hook="hub-bridge-preview"
      collapsible
      defaultOpen={false}
      summary={hasPayload ? label : 'пока пусто'}
    >
      {hasPayload ? (
        <div className="ad-muted">
          <div>
            Точки: {ptsLabels.join(', ') || '—'} · Мышцы: {musclesLabels.join(', ') || '—'} · Динамика:{' '}
            {dynKeys.map((k) => fTestRu(k)).join(', ') || '—'}
          </div>
          <div>
            Дни инъекции: {days.join(', ') || '—'} · Топ-коррекции:{' '}
            {pts.length
              ? pts
                  .map((p) => {
                    const topId = ((armTop3P0 as any)[p] || [])[0]?.id;
                    return `${wpLabelShort(p)}: ${topId ? armExerciseRu(topId) : '—'}`;
                  })
                  .join(' · ')
              : '—'}
          </div>
          <div>
            Гейты:{' '}
            {criticalSideP0
              ? '🔴 боковое давление ограничено — только ремень/изометрия'
              : '✓ плечо/бюджет/дубли — штатно'}
          </div>
        </div>
      ) : (
        <div className="ad-muted">
          Пока нечего отправлять — выбери 1–3 точки (шаг 2) или введи тесты хвата/силы (шаг 3). Пустой мост не полетит:
          конструктор честно скажет «не выявлены».
        </div>
      )}
      <div className="ad-muted">
        Мост в конструктор: выбранные точки, биомеханика, коррекции и скоринг уходят в планировщик; день, бюджет и плечо
        учтены.
      </div>
      {(diag as any).biomechCards?.length ? (
        <div className="ad-muted">
          Инъекция:{' '}
          {(diag as any).biomechCards
            .map((c: any) => `${wpLabelShort(c.weakPoint)}→${armExerciseRu(c.corrections[0])}`)
            .join(' · ')}{' '}
          · не больше 8 вставок в день, бюджет скоринга {(report as any).scoring?.score ?? '—'}
        </div>
      ) : null}
    </AdSec>
  );
}

/** Нижняя панель действий — 1-в-1 с ТА-хабом: «Применить» + экспорт.
 *  Кнопки в потоке в конце хаба (.ad-cta больше не липнет к низу — не перекрывает контент). */
export function HubActionBar({ H }: { H: any }) {
  const {
    applyToConstructor,
    state,
    diag,
    handleRollbackP0,
    hasInjectPrev,
    handleExportHtmlP0,
    handlePrintP0,
    handleExportCsvP0,
    handleExportIcsP0,
  } = H;
  const pts: string[] = state.weakPoints.length ? state.weakPoints : [];
  const muscles: string[] = pts.length ? [] : (diag?.weakMuscles || []).slice(0, 2);
  const label = pts.map((p) => wpLabelShort(p)).join(', ') || muscles.map((m) => muscleRu(m)).join(', ') || 'баланс';
  return (
    <div
      className="ad-cta dl-actionbar"
      data-arm="hub-action-bar"
      style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
    >
      <AdBtn
        variant="amber"
        hero
        data-arm="hub-apply-bottom"
        aria-label="Применить в Арм-конструктор"
        onClick={applyToConstructor}
        style={{ flex: '1 1 190px', minWidth: 0 }}
      >
        → Применить в Арм-конструктор ({label})
      </AdBtn>
      {hasInjectPrev && (
        <AdBtn variant="dark" data-arm="hub-rollback" onClick={handleRollbackP0}>
          ↩ Откат
        </AdBtn>
      )}
      <AdBtn variant="ghost" data-arm="export-html" onClick={handleExportHtmlP0}>
        🖨 HTML
      </AdBtn>
      <AdBtn variant="ghost" data-arm="export-print" onClick={handlePrintP0}>
        🖨 Печать
      </AdBtn>
      <AdBtn variant="ghost" data-arm="export-csv" onClick={handleExportCsvP0}>
        📥 CSV
      </AdBtn>
      <AdBtn variant="ghost" data-arm="export-ics" onClick={handleExportIcsP0}>
        📅 Календарь (.ics)
      </AdBtn>
    </div>
  );
}
