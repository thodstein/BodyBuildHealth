/**
 * DiagnosticStagePanel.tsx — панель выбранного этапа внутри направления.
 *
 * Показывает сводку этапа из снимка адаптера (`DiagDirectionSnapshot`):
 *  01 Диагностика — факты, пробелы, красные флаги;
 *  02 Причина — гипотезы с уверенностью и сигналами (не диагноз);
 *  03 Коррекция — единые карточки коррекций (приоритет, цель, доза, кью,
 *     регрессия/прогрессия, «открыть вкладку → в план», лаборатория упражнений);
 *  04 Упражнения — карточки упражнений и deep-link в лабораторию/биомеханику;
 *  05 Техника — сценарий «ошибка → подсказка → дрилл → повторная проверка»;
 *  06 Динамика — серии истории, честные дельты, кнопки повторного теста.
 *
 * Панель не считает пороги сама: всё приходит из движков через адаптеры.
 */
import React from 'react';
import { Icon } from '../../kit/Icon';
import type { DiagDirectionId, DiagStageId } from './diagnostic-studio-model';
import { DIAG_DIRECTIONS_BY_ID, DIAG_STAGES } from './diagnostic-studio-model';
import type { DiagConfidence } from './diagnostic-studio-case';
import type { DiagDirectionSnapshot, DiagTone } from './diagnostic-studio-stages';
import { evidenceForStage, evidenceIdLine, evidenceOrNull, type DiagEvidenceEntry } from './diagnostic-studio-evidence';
import { buildDiagExplain } from './diagnostic-studio-explain';
import { DIAG_STAGE_EN, DIAG_STAGE_SHORT_EN, diagDate, useDiagT, type DiagLocale } from './diagnostic-studio-i18n';

export interface DiagnosticStagePanelProps {
  direction: DiagDirectionId;
  stage: DiagStageId;
  snapshot: DiagDirectionSnapshot | null;
  loading: boolean;
  error?: string | null;
  onRefresh: () => void;
  onClose: () => void;
  onOpenTab: (tabId: string) => void;
  onOpenExercise: (exerciseId: string) => void;
  onOpenBiomechanics: () => void;
  /** Видео-разбор (CV-лаборатория) — существующий on-device модуль. */
  onOpenVideo?: () => void;
  /** Активный кейс направления (если уже создан). */
  caseId?: string | null;
  onSaveToCase?: () => void;
  caseBusy?: boolean;
  caseNote?: string | null;
  onOpenCases?: () => void;
}

const confTone = (c: DiagConfidence): DiagTone => (c === 'high' ? 'ok' : c === 'medium' ? 'warn' : 'muted');

const toneDot = (tone: DiagTone): string =>
  tone === 'ok' ? '●' : tone === 'danger' ? '▲' : tone === 'warn' ? '◆' : tone === 'info' ? '●' : '○';

function confLabelOf(locale: DiagLocale, c: DiagConfidence): string {
  if (locale === 'en') return c === 'high' ? 'high' : c === 'medium' ? 'medium' : 'low';
  return c === 'high' ? 'высокая' : c === 'medium' ? 'средняя' : 'низкая';
}

function kindLabel(locale: DiagLocale, kind: string): string {
  const ru: Record<string, string> = {
    test: 'тест',
    measure: 'замер',
    video: 'видео',
    diary: 'дневник',
    profile: 'профиль',
  };
  const en: Record<string, string> = {
    test: 'test',
    measure: 'measure',
    video: 'video',
    diary: 'diary',
    profile: 'profile',
  };
  return (locale === 'en' ? en : ru)[kind] ?? kind;
}

function factValueLabel(v: string, locale: DiagLocale): string {
  const s = String(v ?? '').trim();
  if (s === 'true') return locale === 'en' ? 'yes' : 'да';
  if (s === 'false') return locale === 'en' ? 'no' : 'нет';
  return s;
}

const isTrueText = (v: string): boolean => String(v ?? '').trim() === 'true';

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="dg-stage-empty" data-diag-stage-empty="1">
    {children}
  </div>
);

export const DiagnosticStagePanel: React.FC<DiagnosticStagePanelProps> = ({
  direction,
  stage,
  snapshot,
  loading,
  error,
  onRefresh,
  onClose,
  onOpenTab,
  onOpenExercise,
  onOpenBiomechanics,
  onOpenVideo,
  caseId,
  onSaveToCase,
  caseBusy,
  caseNote,
  onOpenCases,
}) => {
  const { locale, t } = useDiagT();
  const stageDef = DIAG_STAGES.find((s) => s.id === stage) ?? DIAG_STAGES[0];
  const dirMeta = DIAG_DIRECTIONS_BY_ID[direction];
  const stageTitle = locale === 'en' ? DIAG_STAGE_EN[stage] : stageDef.label;
  const tabLabelOf = (tabId: string): string => dirMeta?.tabs.find((x) => x.id === tabId)?.label ?? tabId;
  const stageTab = dirMeta?.stageTab?.[stage];

  const confT = (c: DiagConfidence) => confLabelOf(locale, c);

  // Источники: из снимка направления + релевантные выбранному этапу (реестр).
  const evidenceIds = new Set<string>([...(snapshot?.evidenceIds ?? []), ...evidenceForStage(stage).map((e) => e.id)]);
  const evidenceEntries = Array.from(evidenceIds)
    .map((id) => evidenceOrNull(id))
    .filter((e): e is DiagEvidenceEntry => !!e);
  const explain = snapshot && !loading && !error ? buildDiagExplain(snapshot, locale) : null;

  const body = () => {
    if (loading) {
      return (
        <div className="dg-stage-loading" role="status" data-diag-stage-loading="1">
          <span className="dg-spinner" aria-hidden="true" />
          {t('Считаем этап по данным хаба и движков…', 'Computing stage from hub data and engines…')}
        </div>
      );
    }
    if (error) {
      return (
        <div className="dg-callout" data-tone="warn" role="alert" data-diag-stage-error="1">
          {error}
        </div>
      );
    }
    if (!snapshot) {
      return <Empty>{t('Данных пока нет — этап пуст.', 'No data yet — stage is empty.')}</Empty>;
    }

    const s = snapshot;

    if (stage === 'diagnose') {
      return (
        <div className="dg-stage-body" data-diag-stage-body="diagnose">
          {s.redFlags.length ? (
            <div className="dg-callout" data-tone="danger" role="alert" data-diag-redflags="1">
              <b>{t('Красные флаги:', 'Red flags:')}</b> {s.redFlags.join(' · ')}
            </div>
          ) : null}
          {s.facts.length ? (
            <ul className="dg-fact-list">
              {s.facts.map((f) => (
                <li key={f.id} className="dg-fact" data-diag-fact={f.id}>
                  <span className="dg-fact-kind">{kindLabel(locale, f.kind)}</span>
                  <span className="dg-fact-label">{f.label}</span>
                  <span className={`dg-fact-value ${isTrueText(f.value) ? 'dg-fact-value--yes' : ''}`}>
                    {factValueLabel(f.value, locale)}
                  </span>
                  {f.at ? <span className="dg-fact-meta">{diagDate(f.at)}</span> : null}
                  {f.sourceRef ? <span className="dg-fact-src">{f.sourceRef}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              {t(
                'Фактов пока нет — сначала пройди скрининг/замеры в хабе.',
                'No facts yet — run screening/tests in the hub first.',
              )}
            </Empty>
          )}
          {s.gaps.length ? (
            <div className="dg-gaps">
              <div className="dg-subhead">{t('Чего не хватает', 'What is missing')}</div>
              <ul className="dg-gap-list">
                {s.gaps.map((g) => (
                  <li key={g.id} className="dg-gap" data-diag-gap={g.id}>
                    <span>{g.label}</span>
                    {g.tab ? (
                      <button
                        type="button"
                        className="dg-linkbtn"
                        data-diag-gap-action={g.id}
                        onClick={() => onOpenTab(g.tab as string)}
                      >
                        {t('Заполнить в хабе', 'Fill in hub')} → {tabLabelOf(g.tab)}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      );
    }

    if (stage === 'cause') {
      return (
        <div className="dg-stage-body" data-diag-stage-body="cause">
          <div className="dg-callout" data-tone="info" role="note" data-diag-cause-note="1">
            {t(
              'Гипотеза — не диагноз. Уверенность показывает, насколько сильны сигналы движка, а не подтверждённый диагноз.',
              'A hypothesis is not a diagnosis. Confidence reflects how strong the engine signals are, not a confirmed diagnosis.',
            )}
          </div>
          {s.hypotheses.length ? (
            <ul className="dg-hyp-list">
              {s.hypotheses.map((h) => (
                <li key={h.id} className="dg-hyp" data-diag-hyp={h.id}>
                  <div className="dg-hyp-top">
                    <span className="dg-hyp-label">{h.label}</span>
                    <span className={`dg-chip dg-chip--${confTone(h.confidence)}`}>
                      {t('уверенность', 'confidence')}: {confT(h.confidence)}
                    </span>
                  </div>
                  {h.supporting.length ? (
                    <div className="dg-hyp-line">
                      <b>{t('За:', 'For:')}</b> {h.supporting.join(' · ')}
                    </div>
                  ) : null}
                  {h.contradicting?.length ? (
                    <div className="dg-hyp-line dg-hyp-line--against">
                      <b>{t('Против:', 'Against:')}</b> {h.contradicting.join(' · ')}
                    </div>
                  ) : null}
                  {h.causeRef ? <div className="dg-hyp-ref">{h.causeRef}</div> : null}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              {t(
                'Данных недостаточно для гипотез — сначала заполни факты на этапе «Диагностика».',
                'Not enough data for hypotheses — fill facts on the “Diagnostics” stage first.',
              )}
            </Empty>
          )}
        </div>
      );
    }

    if (stage === 'correct') {
      return (
        <div className="dg-stage-body" data-diag-stage-body="correct">
          {s.corrections.length ? (
            <div className="dg-corr-list">
              {s.corrections.map((c) => (
                <article key={c.id} className="dg-corr" data-diag-corr={c.id}>
                  <header className="dg-corr-head">
                    <span className={`dg-prio dg-prio--${c.priority}`}>P{c.priority}</span>
                    <div className="dg-corr-title" role="heading" aria-level={4}>
                      {c.title}
                    </div>
                  </header>
                  {c.goal ? (
                    <p className="dg-corr-line">
                      <b>{t('Цель', 'Goal')}:</b> {c.goal}
                    </p>
                  ) : null}
                  {c.dose ? (
                    <p className="dg-corr-dose" data-diag-corr-dose="1">
                      {c.dose}
                    </p>
                  ) : null}
                  {c.cue ? (
                    <p className="dg-corr-line">
                      <b>{t('Кью', 'Cue')}:</b> {c.cue}
                    </p>
                  ) : null}
                  {c.regression || c.progression ? (
                    <p className="dg-corr-line">
                      <b>{t('Регрессия', 'Regression')}:</b> {c.regression ?? '—'} ·{' '}
                      <b>{t('Прогрессия', 'Progression')}:</b> {c.progression ?? '—'}
                    </p>
                  ) : null}
                  {c.why && c.why !== c.cue ? <p className="dg-corr-why">{c.why}</p> : null}
                  <div className="dg-corr-actions">
                    {c.targetTab ? (
                      <button
                        type="button"
                        className="dg-btn dg-btn--primary"
                        data-diag-corr-action="tab"
                        onClick={() => onOpenTab(c.targetTab as string)}
                      >
                        {t('Открыть', 'Open')}: {tabLabelOf(c.targetTab)} → {t('в план', 'to plan')}
                      </button>
                    ) : null}
                    {c.exerciseId ? (
                      <button
                        type="button"
                        className="dg-btn dg-btn--soft"
                        data-diag-corr-action="lab"
                        onClick={() => onOpenExercise(c.exerciseId as string)}
                      >
                        {t('Упражнение в лаборатории', 'Exercise in the lab')}
                      </button>
                    ) : null}
                  </div>
                  {c.sourceRef ? <div className="dg-corr-src">{c.sourceRef}</div> : null}
                </article>
              ))}
            </div>
          ) : (
            <Empty>
              {t(
                'Коррекции появятся, когда будет причина и данные. Заполни факты и проверь этап «Причина».',
                'Corrections appear when cause and data exist. Fill facts and check the “Cause” stage.',
              )}
            </Empty>
          )}
          <p className="dg-stage-footnote">
            {t(
              'Доза — из движка хаба. Перенос в план выполняется на вкладке хаба (кнопка на карточке).',
              'Dose comes from the hub engine. Transfer to plan happens on the hub tab (card button).',
            )}
          </p>
        </div>
      );
    }

    if (stage === 'exercise') {
      return (
        <div className="dg-stage-body" data-diag-stage-body="exercise">
          {s.exercises.length ? (
            <div className="dg-ex-list">
              {s.exercises.map((e) => (
                <article key={e.id} className="dg-ex" data-diag-ex={e.id}>
                  <div className="dg-ex-title" role="heading" aria-level={4}>
                    {e.title}
                  </div>
                  {e.target ? <div className="dg-ex-target">{e.target}</div> : null}
                  {e.dosage ? <div className="dg-ex-dose">{e.dosage}</div> : null}
                  {e.cue ? (
                    <div className="dg-ex-line">
                      <b>{t('Кью', 'Cue')}:</b> {e.cue}
                    </div>
                  ) : null}
                  {e.regression || e.progression ? (
                    <div className="dg-ex-line">
                      <b>{t('Регрессия', 'Regression')}:</b> {e.regression ?? '—'} ·{' '}
                      <b>{t('Прогрессия', 'Progression')}:</b> {e.progression ?? '—'}
                    </div>
                  ) : null}
                  {e.equipment ? (
                    <div className="dg-ex-line">
                      <b>{t('Оборудование', 'Equipment')}:</b> {e.equipment}
                    </div>
                  ) : null}
                  <div className="dg-corr-actions">
                    {e.exerciseId ? (
                      <button
                        type="button"
                        className="dg-btn dg-btn--soft"
                        data-diag-ex-action="lab"
                        onClick={() => onOpenExercise(e.exerciseId as string)}
                      >
                        {t('Лаборатория упражнений', 'Exercise lab')} →
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="dg-btn dg-btn--ghost"
                      data-diag-ex-action="biomech"
                      onClick={onOpenBiomechanics}
                    >
                      {t('Биомеханика · 3D', 'Biomechanics · 3D')} →
                    </button>
                  </div>
                  {e.sourceRef ? <div className="dg-corr-src">{e.sourceRef}</div> : null}
                </article>
              ))}
            </div>
          ) : (
            <Empty>
              {t(
                'Упражнения не подобраны: нужны слабая фаза/зона и данные. Открой «Коррекцию» и проверь причину.',
                'No exercises selected: a weak phase/zone and data are needed. Check “Correction” and the cause.',
              )}
            </Empty>
          )}
        </div>
      );
    }

    if (stage === 'technique') {
      const tech = s.technique;
      return (
        <div className="dg-stage-body" data-diag-stage-body="technique">
          {tech ? (
            <ol className="dg-tech" data-diag-tech="1">
              <li className="dg-tech-step">
                <span className="dg-tech-num">1</span>
                <div>
                  <b>{t('Ошибка', 'Error')}</b>
                  <p>{tech.error}</p>
                </div>
              </li>
              <li className="dg-tech-step">
                <span className="dg-tech-num">2</span>
                <div>
                  <b>{t('Подсказка', 'Cue')}</b>
                  <p>{tech.cue}</p>
                </div>
              </li>
              {tech.drill ? (
                <li className="dg-tech-step">
                  <span className="dg-tech-num">3</span>
                  <div>
                    <b>{t('Дрилл / ограничение', 'Drill / restriction')}</b>
                    <p>{tech.drill}</p>
                  </div>
                </li>
              ) : null}
              {tech.recheck ? (
                <li className="dg-tech-step">
                  <span className="dg-tech-num">{tech.drill ? '4' : '3'}</span>
                  <div>
                    <b>{t('Повторная проверка', 'Recheck')}</b>
                    <p>{tech.recheck}</p>
                  </div>
                </li>
              ) : null}
            </ol>
          ) : (
            <Empty>
              {t(
                'Сценарий техники пока пуст: нет ошибки/углов/видео для разбора. Заполни видео или углы в хабе.',
                'Technique scenario is empty: no error/angles/video yet. Add video or angles in the hub.',
              )}
            </Empty>
          )}
          {tech?.sourceRef ? <div className="dg-corr-src">{tech.sourceRef}</div> : null}
          <div className="dg-corr-actions">
            {stageTab ? (
              <button
                type="button"
                className="dg-btn dg-btn--soft"
                data-diag-tech-action="tab"
                onClick={() => onOpenTab(stageTab)}
              >
                {t('Открыть вкладку', 'Open tab')}: {tabLabelOf(stageTab)} →
              </button>
            ) : null}
            <button
              type="button"
              className="dg-btn dg-btn--ghost"
              data-diag-tech-action="biomech"
              onClick={onOpenBiomechanics}
            >
              {t('Биомеханика · 3D', 'Biomechanics · 3D')} →
            </button>
            {onOpenVideo ? (
              <button
                type="button"
                className="dg-btn dg-btn--ghost"
                data-diag-tech-action="video"
                onClick={onOpenVideo}
              >
                {t('Видео-разбор (CV)', 'Video analysis (CV)')} →
              </button>
            ) : null}
          </div>
        </div>
      );
    }

    // stage === 'retest'
    return (
      <div className="dg-stage-body" data-diag-stage-body="retest">
        {s.dynamics.deltas.length ? (
          <ul className="dg-dyn-deltas">
            {s.dynamics.deltas.map((d) => (
              <li key={d.id} className={`dg-dyn-delta dg-dyn-delta--${d.tone}`} data-diag-delta={d.id}>
                <span className="dg-dyn-mark" aria-hidden="true">
                  {toneDot(d.tone)}
                </span>
                <span className="dg-dyn-delta-label">{d.label}</span>
                <span className="dg-dyn-delta-text">{d.text}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {s.dynamics.series.length ? (
          <div className="dg-dyn-series-list">
            {s.dynamics.series.map((ser) => {
              const pts = ser.points.slice(-6);
              const last = ser.points[ser.points.length - 1];
              const first = ser.points[0];
              return (
                <div key={ser.id} className="dg-dyn-series" data-diag-series={ser.id}>
                  <div className="dg-dyn-series-head">
                    <b>{ser.label}</b>
                    <span className="dg-dyn-series-meta">
                      {ser.points.length} {t('точек', 'points')}
                      {ser.unit ? ` · ${ser.unit}` : ''}
                    </span>
                  </div>
                  <div className="dg-dyn-points" aria-hidden="true">
                    {pts.map((p, idx) => (
                      <span key={`${p.at}-${idx}`} className="dg-dyn-point">
                        {p.value}
                      </span>
                    ))}
                  </div>
                  <div className="dg-dyn-range">
                    {diagDate(first?.at)} → {diagDate(last?.at)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
        {s.dynamics.retests.length ? (
          <div className="dg-retests">
            <div className="dg-subhead">{t('Повторный тест', 'Retest')}</div>
            <div className="dg-retest-btns">
              {s.dynamics.retests.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="dg-btn dg-btn--soft"
                  data-diag-retest={r.id}
                  onClick={() => (r.tab ? onOpenTab(r.tab) : undefined)}
                  disabled={!r.tab}
                  title={r.hint}
                >
                  {t('Повторить', 'Retest')}: {r.label}
                  {r.tab ? ' →' : ''}
                </button>
              ))}
            </div>
            {s.dynamics.retests
              .filter((r) => r.hint)
              .map((r) => (
                <div key={`${r.id}-hint`} className="dg-retest-hint">
                  <b>{r.label}:</b> {r.hint}
                </div>
              ))}
          </div>
        ) : null}
        {!s.dynamics.deltas.length && !s.dynamics.series.length ? (
          <Empty>
            {s.dynamics.note ??
              t(
                'Истории пока нет — сравнивать нечего. Сохрани первый замер и повтори тест.',
                'No history yet — nothing to compare. Save the first measurement and retest.',
              )}
          </Empty>
        ) : s.dynamics.note ? (
          <p className="dg-stage-footnote">{s.dynamics.note}</p>
        ) : null}
        <p className="dg-stage-footnote">
          {t(
            'Дельта показывается только при сопоставимых метрике, единицах и условиях; иначе — честное «сравнение недоступно».',
            'A delta is shown only for comparable metric, units and conditions; otherwise an honest “comparison unavailable”.',
          )}
        </p>
      </div>
    );
  };

  return (
    <section
      className="dg-stage-panel"
      aria-label={`${t('Этап', 'Stage')}: ${stageTitle}`}
      data-diag-stage-panel={stage}
      data-diag-stage-panel-direction={direction}
    >
      <div className="dg-stage-panel-head">
        <div className="dg-stage-panel-title-wrap">
          <div className="dg-stage-panel-kicker">
            {t('ЭТАП', 'STAGE')} {stageDef.num} · {stageTitle.toUpperCase()}
          </div>
          <div className="dg-stage-panel-title" role="heading" aria-level={3}>
            <Icon name={stageDef.iconName} size={20} className="dg-stage-panel-title-icon" />
            <span>{stageTitle}</span>
          </div>
          <p className="dg-stage-panel-hint">{locale === 'en' ? DIAG_STAGE_SHORT_EN[stage] : stageDef.short}</p>
        </div>
        <div className="dg-stage-panel-actions">
          <button type="button" className="dg-btn dg-btn--ghost" data-diag-stage-action="refresh" onClick={onRefresh}>
            <Icon name="refresh" size={16} />
            {t('Обновить', 'Refresh')}
          </button>
          <button
            type="button"
            className="dg-btn dg-btn--ghost"
            data-diag-stage-action="close"
            onClick={onClose}
            aria-label={t('Скрыть панель этапа', 'Hide stage panel')}
          >
            <Icon name="x" size={16} />
            {t('Скрыть', 'Hide')}
          </button>
        </div>
      </div>

      {snapshot?.note && !loading ? (
        <p className="dg-stage-note" data-diag-stage-note="1">
          {snapshot.note}
        </p>
      ) : null}

      {body()}

      <details className="dg-evidence" data-diag-evidence="1">
        <summary>
          {t('Реестр доказательности', 'Evidence registry')} · {evidenceEntries.length || '—'}
        </summary>
        {evidenceEntries.length ? (
          <ul className="dg-evidence-list">
            {evidenceEntries.map((e) => (
              <li key={e.id}>
                <b>{e.title}</b> — {e.level}; {evidenceIdLine(e)}
                {e.caveat ? <span className="dg-evidence-caveat"> · {e.caveat}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="dg-evidence-empty">{t('нет данных', 'no data')}</p>
        )}
      </details>

      {explain ? (
        <details className="dg-explain" data-diag-explain="1">
          <summary>
            {t('Объяснение словами (пересказ фактов · без сети)', 'Plain-language explanation (facts only · offline)')}
          </summary>
          <ul className="dg-explain-list">
            {explain.lines.map((l, idx) => (
              <li key={idx} className={`dg-explain-line dg-explain-line--${l.kind}`} data-diag-explain-kind={l.kind}>
                {l.text}
              </li>
            ))}
          </ul>
          <p className="dg-explain-note">{explain.disclaimer}</p>
        </details>
      ) : null}

      {onSaveToCase ? (
        <div className="dg-stage-case" data-diag-stage-case="1">
          <div className="dg-stage-case-info">
            {caseId ? (
              <>
                {t('Кейс', 'Case')}: <code>{caseId.slice(-10)}</code>
              </>
            ) : (
              t('Активного кейса по направлению нет', 'No active case for this direction')
            )}
          </div>
          <div className="dg-stage-case-actions">
            <button
              type="button"
              className="dg-btn dg-btn--soft"
              data-diag-stage-action="to-case"
              onClick={onSaveToCase}
              disabled={!!caseBusy || loading || !snapshot}
            >
              {caseBusy
                ? t('Сохраняем…', 'Saving…')
                : caseId
                  ? t('Обновить кейс из данных', 'Update case from data')
                  : t('Создать кейс из данных', 'Create case from data')}
            </button>
            {onOpenCases ? (
              <button
                type="button"
                className="dg-btn dg-btn--ghost"
                data-diag-stage-action="cases"
                onClick={onOpenCases}
              >
                {t('Кейсы', 'Cases')} →
              </button>
            ) : null}
          </div>
          {caseNote ? (
            <div className="dg-stage-case-note" role="status">
              {caseNote}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

export default DiagnosticStagePanel;
