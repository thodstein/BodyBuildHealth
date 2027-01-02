/**
 * DiagnosticCasesPanel.tsx — вкладка «Кейсы» студии диагностики (волна 4).
 *
 * Сквозной локальный кейс: список «Мои кейсы», карточка кейса по шести этапам,
 * планировщик ретеста (дата/условия/дельта), напоминания (локальное уведомление
 * + .ics), экспорт отчёта (HTML-печать, CSV, JSON) и импорт JSON.
 *
 * Всё офлайн: `he_diag_cases_v1` в localStorage, без сети и без облака. Кейс
 * только связывает результаты движков (движки остаются источником расчётов:
 * «Собрать из текущих данных» вызывает адаптер направления).
 */
import React, { useMemo, useState } from 'react';
import { printHtmlApk, saveCsvApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';
import { Icon } from '../../kit/Icon';
import {
  canPersistDiagCases,
  caseStageCoverage,
  createDiagCase,
  diagId,
  effectiveCaseStatus,
  importDiagCases,
  loadDiagCases,
  nextCaseRetest,
  removeDiagCase,
  upsertDiagCase,
  type DiagCaseRetest,
  type DiagCaseStatus,
  type DiagnosticCase,
} from './diagnostic-studio-case';
import { applySnapshotToCase, defaultRetestDue, retestDueMs } from './diagnostic-studio-case-sync';
import { loadDirectionSnapshot } from './diagnostic-studio-adapters';
import { buildDiagReportBundle } from './diagnostic-studio-report';
import {
  buildDiagRetestIcs,
  cancelDiagRetestReminders,
  scheduleDiagRetestReminders,
} from './diagnostic-studio-reminders';
import { DIAG_DIRECTIONS_BY_ID, DIAG_STAGES, type DiagDirectionId, type DiagStageId } from './diagnostic-studio-model';
import {
  DIAG_DIRECTION_EN,
  DIAG_STAGE_EN,
  diagCount,
  diagDate,
  diagDateTime,
  diagDueLabel,
  useDiagT,
} from './diagnostic-studio-i18n';

export interface DiagnosticCasesPanelProps {
  cases: DiagnosticCase[];
  onChange: (next: DiagnosticCase[]) => void;
  onOpenDirection: (direction: DiagDirectionId, stage?: DiagStageId | null) => void;
  /** Стартовое направление для формы «Новый кейс». */
  initialDirection?: DiagDirectionId;
}

const STATUS_TONE: Record<DiagCaseStatus, string> = {
  draft: 'muted',
  active: 'info',
  'retest-due': 'warn',
  closed: 'muted',
};

function statusRu(s: DiagCaseStatus): string {
  return s === 'draft' ? 'черновик' : s === 'active' ? 'активен' : s === 'retest-due' ? 'пора на ретест' : 'закрыт';
}
function statusEn(s: DiagCaseStatus): string {
  return s === 'draft' ? 'draft' : s === 'active' ? 'active' : s === 'retest-due' ? 'retest due' : 'closed';
}

const toneChip = (tone: string): string =>
  tone === 'ok'
    ? 'dg-chip--ok'
    : tone === 'warn'
      ? 'dg-chip--warn'
      : tone === 'danger'
        ? 'dg-chip--danger'
        : tone === 'info'
          ? 'dg-chip--info'
          : '';

function shortId(id: string): string {
  return id.length > 12 ? `…${id.slice(-10)}` : id;
}

export const DiagnosticCasesPanel: React.FC<DiagnosticCasesPanelProps> = ({
  cases,
  onChange,
  onOpenDirection,
  initialDirection = 'bb',
}) => {
  const { locale, t } = useDiagT();
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'detail'; id: string }>({ kind: 'list' });
  const [newDir, setNewDir] = useState<DiagDirectionId>(initialDirection);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [importText, setImportText] = useState('');
  const [retestFact, setRetestFact] = useState('');
  const [retestDue, setRetestDue] = useState(() => defaultRetestDue(28));
  const [retestCond, setRetestCond] = useState('');
  const [deltaDraft, setDeltaDraft] = useState<Record<string, string>>({});

  const nowMs = Date.now();
  const active = view.kind === 'detail' ? (cases.find((c) => c.id === view.id) ?? null) : null;

  const sorted = useMemo(() => [...cases].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)), [cases]);

  const dirTitle = (d: DiagDirectionId): string =>
    locale === 'en' ? DIAG_DIRECTION_EN[d] : (DIAG_DIRECTIONS_BY_ID[d]?.title ?? d);
  const stageName = (id: DiagStageId): string => {
    const s = DIAG_STAGES.find((x) => x.id === id);
    return locale === 'en' ? DIAG_STAGE_EN[id] : (s?.label ?? id);
  };

  const storageFailMsg = t(
    'Хранилище недоступно (приватный режим/квота) — изменения кейса не сохранятся',
    'Storage unavailable (private mode/quota) — case changes will not persist',
  );

  /** Сохранить кейс; false — запись невозможна/не удалась (UI честно скажет). */
  const commit = (c: DiagnosticCase): boolean => {
    if (!canPersistDiagCases()) return false;
    const next = upsertDiagCase({ ...c, updatedAt: new Date().toISOString() });
    onChange(next);
    return loadDiagCases().some((x) => x.id === c.id);
  };

  const createCase = () => {
    if (!canPersistDiagCases()) {
      setMessage(storageFailMsg);
      return;
    }
    const c = createDiagCase(newDir);
    onChange(upsertDiagCase(c));
    setView({ kind: 'detail', id: c.id });
    setMessage('');
  };

  const deleteCase = (id: string) => {
    const target = cases.find((c) => c.id === id);
    if (target) void cancelDiagRetestReminders(target);
    if (!canPersistDiagCases()) {
      setMessage(storageFailMsg);
      return;
    }
    onChange(removeDiagCase(id));
    setConfirmDelete(null);
    if (view.kind === 'detail' && view.id === id) setView({ kind: 'list' });
    setMessage(t('Кейс удалён', 'Case deleted'));
  };

  const addRetest = (c: DiagnosticCase) => {
    const fact = retestFact.trim();
    if (!fact) {
      setMessage(t('Укажи метрику/факт для повторной проверки', 'Specify the metric/fact to retest'));
      return;
    }
    if (retestDueMs(retestDue) == null) {
      setMessage(t('Некорректная дата ретеста', 'Invalid retest date'));
      return;
    }
    const rt: DiagCaseRetest = {
      id: diagId('rt'),
      factId: fact,
      dueAt: retestDue,
      ...(retestCond.trim() ? { conditions: retestCond.trim() } : {}),
    };
    if (!commit({ ...c, retests: [...c.retests, rt] })) {
      setMessage(storageFailMsg);
      return;
    }
    setRetestFact('');
    setRetestCond('');
    setMessage(t('Ретест запланирован', 'Retest scheduled'));
  };

  const markRetestDone = (c: DiagnosticCase, rt: DiagCaseRetest) => {
    if (
      !commit({
        ...c,
        retests: c.retests.map((r) => (r.id === rt.id ? { ...r, doneAt: new Date().toISOString() } : r)),
      })
    ) {
      setMessage(storageFailMsg);
      return;
    }
    void cancelDiagRetestReminders({ ...c, retests: [rt] });
    setMessage(t('Ретест отмечен выполненным', 'Retest marked as done'));
  };

  const saveDelta = (c: DiagnosticCase, rt: DiagCaseRetest) => {
    const raw = (deltaDraft[rt.id] ?? '').replace(',', '.').trim();
    const num = Number(raw);
    if (!raw || !Number.isFinite(num)) {
      setMessage(t('Δ должно быть числом', 'Δ must be a number'));
      return;
    }
    if (
      !commit({
        ...c,
        retests: c.retests.map((r) =>
          r.id === rt.id ? { ...r, delta: num, doneAt: r.doneAt ?? new Date().toISOString() } : r,
        ),
      })
    ) {
      setMessage(storageFailMsg);
      return;
    }
    setMessage(t('Δ сохранена', 'Δ saved'));
  };

  const removeRetest = (c: DiagnosticCase, rt: DiagCaseRetest) => {
    if (!commit({ ...c, retests: c.retests.filter((r) => r.id !== rt.id) })) {
      setMessage(storageFailMsg);
      return;
    }
    void cancelDiagRetestReminders({ ...c, retests: [rt] });
  };

  const collectFromData = async (c: DiagnosticCase) => {
    setBusy(true);
    setMessage('');
    try {
      const snap = await loadDirectionSnapshot(c.direction, new Date());
      const next = applySnapshotToCase(c, snap, new Date());
      if (!commit(next)) {
        setMessage(storageFailMsg);
        return;
      }
      setMessage(t('Кейс обновлён из текущих данных направления', 'Case updated from the current direction data'));
    } catch {
      setMessage(t('Не удалось собрать данные направления', 'Failed to collect direction data'));
    } finally {
      setBusy(false);
    }
  };

  const exportReport = async (c: DiagnosticCase, kind: 'html' | 'csv' | 'json') => {
    const bundle = buildDiagReportBundle(c, { locale, now: new Date() });
    let out;
    if (kind === 'html')
      out = await printHtmlApk(bundle.html, `${bundle.fileNameBase}.html`, bundle.csv.replace(/^\uFEFF/, ''));
    else if (kind === 'csv') out = await saveCsvApk(`${bundle.fileNameBase}.csv`, bundle.csv);
    else out = await saveTextFileApk(`${bundle.fileNameBase}.json`, bundle.json, 'application/json;charset=utf-8');
    setMessage(shareOutcomeLabel(out, locale));
  };

  const exportIcs = async (c: DiagnosticCase) => {
    const stamp = localIsoDate();
    const out = await saveTextFileApk(
      `diag-retest-${c.direction}-${stamp}.ics`,
      buildDiagRetestIcs(c, new Date(), locale),
      'text/calendar;charset=utf-8',
    );
    setMessage(shareOutcomeLabel(out, locale));
  };

  const remind = async (c: DiagnosticCase) => {
    const res = await scheduleDiagRetestReminders(c, Date.now(), locale);
    if (res.scheduled > 0) {
      setMessage(
        t(`Уведомлений поставлено: ${res.scheduled}`, `Notifications scheduled: ${res.scheduled}`) +
          (res.skipped ? ` · ${t('пропущено (дата прошла)', 'skipped (past due)')}: ${res.skipped}` : ''),
      );
    } else if (res.failed > 0 || !res.supported) {
      setMessage(
        t(
          'Локальные уведомления на этой платформе недоступны — используйте «В календарь (.ics)»',
          'Local notifications are unavailable on this platform — use “To calendar (.ics)”',
        ),
      );
    } else if (res.skipped > 0) {
      setMessage(
        t('Все ретесты уже просрочены — напоминание не ставим', 'All retests are overdue — no reminder scheduled'),
      );
    } else {
      setMessage(t('Нет незакрытых ретестов для напоминания', 'No pending retests to remind about'));
    }
  };

  const runImport = () => {
    if (!canPersistDiagCases()) {
      setMessage(storageFailMsg);
      return;
    }
    const res = importDiagCases(importText);
    if (res.error === 'invalid-json') {
      setMessage(t('Импорт: некорректный JSON', 'Import: invalid JSON'));
      return;
    }
    onChange(loadDiagCases());
    setImportText('');
    setMessage(
      t(
        `Импорт: добавлено ${res.added}, обновлено ${res.updated}, пропущено ${res.skipped}`,
        `Import: added ${res.added}, updated ${res.updated}, skipped ${res.skipped}`,
      ),
    );
  };

  const statusChip = (c: DiagnosticCase) => {
    const st = effectiveCaseStatus(c, nowMs);
    return (
      <span className={`dg-chip ${toneChip(STATUS_TONE[st])}`} data-case-status={st}>
        {locale === 'en' ? statusEn(st) : statusRu(st)}
      </span>
    );
  };

  const coverageRow = (c: DiagnosticCase) => {
    const cov = caseStageCoverage(c);
    return (
      <div className="dg-case-coverage" aria-label={t('Покрытие этапов кейса', 'Case stage coverage')}>
        {DIAG_STAGES.map((s) => (
          <span
            key={s.id}
            className={`dg-case-cov ${cov[s.id] ? 'dg-case-cov--on' : ''}`}
            data-case-cov={s.id}
            data-on={cov[s.id] ? '1' : '0'}
            title={`${s.num} ${stageName(s.id)}: ${cov[s.id] ? t('закрыт', 'done') : '—'}`}
          >
            {s.num}
          </span>
        ))}
      </div>
    );
  };

  // ── Detail ────────────────────────────────────────────────────────────
  if (active) {
    const c = active;
    const st = effectiveCaseStatus(c, nowMs);
    const nextRt = nextCaseRetest(c);
    const cov = caseStageCoverage(c);
    const pendingCount = c.retests.filter((r) => !r.doneAt).length;
    return (
      <div className="dg-cases dg-case-detail" data-diag-cases="detail" data-case-id={c.id}>
        <div className="dg-cases-head">
          <button
            type="button"
            className="dg-btn dg-btn--ghost"
            data-case-action="back"
            onClick={() => {
              setView({ kind: 'list' });
              setMessage('');
            }}
          >
            <Icon name="chevronLeft" size={16} />
            {t('Кейсы', 'Cases')}
          </button>
          <div className="dg-cases-title-wrap">
            <div className="dg-overline">{t('ДИАГНОСТИЧЕСКИЙ КЕЙС', 'DIAGNOSTIC CASE')}</div>
            <div className="dg-h3" role="heading" aria-level={3}>
              {dirTitle(c.direction)}
            </div>
            <div className="dg-cases-meta">
              {statusChip(c)}
              <span className="dg-chip dg-chip--quiet">{shortId(c.id)}</span>
              <span className="dg-chip dg-chip--quiet">
                {t('создан', 'created')} {diagDate(c.createdAt)} · {t('обновлён', 'updated')}{' '}
                {diagDateTime(c.updatedAt)}
              </span>
            </div>
          </div>
        </div>

        {coverageRow(c)}
        {nextRt ? (
          <p className="dg-cases-next" data-case-next-retest="1">
            {t('Ближайший ретест', 'Next retest')}: <b>{nextRt.factId}</b> · {diagDate(nextRt.dueAt)} ·{' '}
            {diagDueLabel(locale, nextRt.dueAt, nowMs).text}
          </p>
        ) : null}

        <div className="dg-case-toolbar">
          <button
            type="button"
            className="dg-btn dg-btn--primary"
            data-case-action="collect"
            disabled={busy}
            onClick={() => void collectFromData(c)}
          >
            {busy ? t('Собираем…', 'Collecting…') : t('Собрать из текущих данных', 'Collect from current data')}
          </button>
          <button
            type="button"
            className="dg-btn dg-btn--soft"
            data-case-action="open-direction"
            onClick={() => onOpenDirection(c.direction, 'diagnose')}
          >
            {t('Открыть направление', 'Open direction')} →
          </button>
          <button
            type="button"
            className="dg-btn dg-btn--soft"
            data-case-action="report-html"
            onClick={() => void exportReport(c, 'html')}
          >
            {t('Отчёт (печать/PDF)', 'Report (print/PDF)')}
          </button>
          <button
            type="button"
            className="dg-btn dg-btn--soft"
            data-case-action="report-csv"
            onClick={() => void exportReport(c, 'csv')}
          >
            CSV
          </button>
          <button
            type="button"
            className="dg-btn dg-btn--soft"
            data-case-action="report-json"
            onClick={() => void exportReport(c, 'json')}
          >
            JSON
          </button>
          <button
            type="button"
            className="dg-btn dg-btn--soft"
            data-case-action="ics"
            onClick={() => void exportIcs(c)}
          >
            {t('В календарь (.ics)', 'To calendar (.ics)')}
          </button>
          <button
            type="button"
            className="dg-btn dg-btn--soft"
            data-case-action="remind"
            onClick={() => void remind(c)}
            disabled={pendingCount === 0}
          >
            {t('Напомнить', 'Remind')}
          </button>
        </div>

        {message ? (
          <div className="dg-cases-msg" role="status" data-case-msg="1">
            {message}
          </div>
        ) : null}

        <div className="dg-callout" data-tone="info" role="note">
          {t(
            'Кейс — не диагноз. Причины здесь гипотезы с уверенностью; красные флаги — повод остановиться и обратиться к врачу.',
            'A case is not a diagnosis. Causes here are hypotheses with confidence; red flags mean stop and consult a doctor.',
          )}
        </div>

        {c.redFlags.length ? (
          <div className="dg-callout" data-tone="danger" role="alert" data-case-redflags="1">
            <b>{t('Красные флаги:', 'Red flags:')}</b> {c.redFlags.map((f) => f.label ?? f.action).join(' · ')}
          </div>
        ) : null}

        {/* 01 Факты */}
        <section className="dg-case-section" data-case-section="diagnose">
          <div className="dg-section-title" role="heading" aria-level={4}>
            {t('01 · Диагностика — факты', '01 · Diagnostics — facts')}
          </div>
          {c.facts.length ? (
            <ul className="dg-fact-list">
              {c.facts.map((f) => (
                <li key={f.id} className="dg-fact">
                  <span className="dg-fact-label">{f.label}</span>
                  <span className="dg-fact-value">
                    {String(f.value)}
                    {f.unit ? ` ${f.unit}` : ''}
                  </span>
                  <span className="dg-fact-meta">{diagDate(f.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dg-muted">
              {t(
                'Фактов пока нет — нажми «Собрать из текущих данных».',
                'No facts yet — hit “Collect from current data”.',
              )}
            </p>
          )}
        </section>

        {/* 02 Гипотезы */}
        <section className="dg-case-section" data-case-section="cause">
          <div className="dg-section-title" role="heading" aria-level={4}>
            {t('02 · Причина — гипотезы', '02 · Cause — hypotheses')}
          </div>
          {c.hypotheses.length ? (
            <ul className="dg-hyp-list">
              {c.hypotheses.map((h) => (
                <li key={h.id} className="dg-hyp">
                  <div className="dg-hyp-top">
                    <span className="dg-hyp-label">{h.label}</span>
                    <span
                      className={`dg-chip ${
                        h.confidence === 'high'
                          ? 'dg-chip--ok'
                          : h.confidence === 'medium'
                            ? 'dg-chip--warn'
                            : 'dg-chip--muted'
                      }`}
                    >
                      {t('уверенность', 'confidence')}:{' '}
                      {h.confidence === 'high'
                        ? t('высокая', 'high')
                        : h.confidence === 'medium'
                          ? t('средняя', 'medium')
                          : t('низкая', 'low')}
                    </span>
                  </div>
                  {h.supportingNotes?.length ? (
                    <div className="dg-hyp-line">
                      <b>{t('Сигналы:', 'Signals:')}</b> {h.supportingNotes.join(' · ')}
                    </div>
                  ) : null}
                  {h.contradictingNotes?.length ? (
                    <div className="dg-hyp-line dg-hyp-line--against">
                      <b>{t('Против:', 'Against:')}</b> {h.contradictingNotes.join(' · ')}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="dg-muted">{t('Данных для гипотез недостаточно.', 'Not enough data for hypotheses.')}</p>
          )}
        </section>

        {/* 03 Коррекции */}
        <section className="dg-case-section" data-case-section="correct">
          <div className="dg-section-title" role="heading" aria-level={4}>
            {t('03 · Коррекция', '03 · Correction')}
          </div>
          {c.corrections.length ? (
            <div className="dg-corr-list">
              {c.corrections.map((k) => (
                <article key={k.id} className="dg-corr">
                  <header className="dg-corr-head">
                    <span className={`dg-prio dg-prio--${k.priority}`}>P{k.priority}</span>
                    <div className="dg-corr-title" role="heading" aria-level={4}>
                      {k.title}
                    </div>
                  </header>
                  {k.dose ? <p className="dg-corr-dose">{k.dose}</p> : null}
                  {k.cue ? (
                    <p className="dg-corr-line">
                      <b>{t('Кью', 'Cue')}:</b> {k.cue}
                    </p>
                  ) : null}
                  {k.appliedAt ? (
                    <p className="dg-corr-line">
                      <span className="dg-chip dg-chip--ok">
                        {t('перенесено в план', 'applied to plan')}: {diagDate(k.appliedAt)}
                      </span>
                    </p>
                  ) : null}
                </article>
              ))}
            </div>
          ) : (
            <p className="dg-muted">{t('Коррекции пока не выбраны.', 'No corrections yet.')}</p>
          )}
        </section>

        {/* 04 Упражнения */}
        <section className="dg-case-section" data-case-section="exercise">
          <div className="dg-section-title" role="heading" aria-level={4}>
            {t('04 · Упражнения', '04 · Exercises')}
          </div>
          {c.exercises.length ? (
            <ul className="dg-case-list">
              {c.exercises.map((e) => (
                <li key={e.id}>
                  <b>{e.title}</b>
                  {e.dosage ? ` — ${e.dosage}` : ''}
                  {e.cue ? ` · ${e.cue}` : ''}
                </li>
              ))}
            </ul>
          ) : (
            <p className="dg-muted">{t('Упражнения не подобраны.', 'No exercises selected.')}</p>
          )}
        </section>

        {/* 05 Техника */}
        <section className="dg-case-section" data-case-section="technique">
          <div className="dg-section-title" role="heading" aria-level={4}>
            {t('05 · Техника', '05 · Technique')}
          </div>
          {c.technique ? (
            <ul className="dg-case-list">
              <li>
                <b>{t('Ошибка', 'Error')}:</b> {c.technique.error}
              </li>
              <li>
                <b>{t('Подсказка', 'Cue')}:</b> {c.technique.cue}
              </li>
              {c.technique.drill ? (
                <li>
                  <b>{t('Дрилл', 'Drill')}:</b> {c.technique.drill}
                </li>
              ) : null}
              {c.technique.recheck ? (
                <li>
                  <b>{t('Проверка', 'Recheck')}:</b> {c.technique.recheck}
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="dg-muted">{t('Сценарий техники не заполнен.', 'Technique scenario is empty.')}</p>
          )}
        </section>

        {/* 06 Динамика / ретесты */}
        <section className="dg-case-section" data-case-section="retest">
          <div className="dg-section-title" role="heading" aria-level={4}>
            {t('06 · Динамика — ретесты', '06 · Dynamics — retests')}
          </div>
          {c.retests.length ? (
            <ul className="dg-retest-list">
              {c.retests.map((r) => {
                const due = diagDueLabel(locale, r.dueAt, nowMs);
                return (
                  <li key={r.id} className="dg-retest-item" data-case-retest={r.id} data-done={r.doneAt ? '1' : '0'}>
                    <div className="dg-retest-item-main">
                      <b>{r.factId}</b>
                      <span className="dg-retest-item-meta">
                        {t('срок', 'due')}: {diagDate(r.dueAt)}
                        {!r.doneAt ? ` · ${due.text}` : ''}
                        {r.conditions ? ` · ${t('условия', 'conditions')}: ${r.conditions}` : ''}
                        {r.doneAt ? ` · ${t('выполнен', 'done')}: ${diagDate(r.doneAt)}` : ''}
                        {r.delta !== undefined ? ` · Δ ${r.delta}${r.unit ? ` ${r.unit}` : ''}` : ''}
                      </span>
                    </div>
                    <div className="dg-retest-item-actions">
                      {!r.doneAt ? (
                        <button
                          type="button"
                          className="dg-btn dg-btn--soft"
                          data-case-action="retest-done"
                          onClick={() => markRetestDone(c, r)}
                        >
                          {t('Готово', 'Done')}
                        </button>
                      ) : null}
                      <input
                        className="dg-input dg-retest-delta"
                        inputMode="decimal"
                        placeholder="Δ"
                        aria-label={`${t('Дельта по ретесту', 'Retest delta')}: ${r.factId}`}
                        data-case-input="delta"
                        value={deltaDraft[r.id] ?? (r.delta !== undefined ? String(r.delta) : '')}
                        onChange={(ev) => setDeltaDraft((d) => ({ ...d, [r.id]: ev.target.value }))}
                      />
                      <button
                        type="button"
                        className="dg-btn dg-btn--ghost"
                        data-case-action="retest-delta"
                        onClick={() => saveDelta(c, r)}
                      >
                        Δ
                      </button>
                      <button
                        type="button"
                        className="dg-btn dg-btn--ghost"
                        data-case-action="retest-remove"
                        aria-label={`${t('Убрать ретест', 'Remove retest')}: ${r.factId}`}
                        onClick={() => removeRetest(c, r)}
                      >
                        <Icon name="x" size={16} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="dg-muted">{t('Ретесты пока не запланированы.', 'No retests planned yet.')}</p>
          )}

          <div className="dg-retest-form" data-case-retest-form="1">
            <div className="dg-subhead">{t('Запланировать ретест', 'Plan a retest')}</div>
            <div className="dg-retest-form-row">
              <label className="dg-field">
                <span>{t('Метрика / факт', 'Metric / fact')}</span>
                <input
                  className="dg-input"
                  data-case-input="retest-fact"
                  placeholder={t('например, OHS, e1RM присед, RT кг', 'e.g. OHS, squat e1RM, RT kg')}
                  value={retestFact}
                  onChange={(e) => setRetestFact(e.target.value)}
                  maxLength={120}
                />
              </label>
              <label className="dg-field">
                <span>{t('Дата', 'Date')}</span>
                <input
                  className="dg-input"
                  type="date"
                  data-case-input="retest-due"
                  value={retestDue}
                  onChange={(e) => setRetestDue(e.target.value)}
                />
              </label>
              <label className="dg-field dg-field--wide">
                <span>{t('Условия (для сопоставимости)', 'Conditions (comparability)')}</span>
                <input
                  className="dg-input"
                  data-case-input="retest-cond"
                  placeholder={t('то же время дня, та же обувь/снаряд', 'same time of day, same gear')}
                  value={retestCond}
                  onChange={(e) => setRetestCond(e.target.value)}
                  maxLength={160}
                />
              </label>
              <button
                type="button"
                className="dg-btn dg-btn--primary"
                data-case-action="retest-add"
                onClick={() => addRetest(c)}
              >
                + {t('Добавить', 'Add')}
              </button>
            </div>
          </div>
        </section>

        <div className="dg-case-danger">
          {confirmDelete === c.id ? (
            <>
              <span>{t('Удалить кейс безвозвратно?', 'Delete the case permanently?')}</span>
              <button
                type="button"
                className="dg-btn dg-btn--primary"
                data-case-action="delete-yes"
                onClick={() => deleteCase(c.id)}
              >
                {t('Да, удалить', 'Yes, delete')}
              </button>
              <button
                type="button"
                className="dg-btn dg-btn--ghost"
                data-case-action="delete-no"
                onClick={() => setConfirmDelete(null)}
              >
                {t('Отмена', 'Cancel')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="dg-btn dg-btn--ghost"
              data-case-action="delete"
              onClick={() => setConfirmDelete(c.id)}
            >
              {t('Удалить кейс', 'Delete case')}
            </button>
          )}
        </div>

        {cov.diagnose && !cov.retest ? (
          <p className="dg-stage-footnote">
            {t(
              'Шесть этапов закрываются данными и ретестом: добавь повторную проверку с датой — появится динамика «до/после».',
              'The six stages close with data and a retest: add a dated recheck to get before/after dynamics.',
            )}
          </p>
        ) : null}
      </div>
    );
  }

  // ── List ──────────────────────────────────────────────────────────────
  return (
    <div className="dg-cases" data-diag-cases="list">
      <div className="dg-cases-head">
        <div className="dg-cases-title-wrap">
          <div className="dg-overline">{t('МОИ КЕЙСЫ', 'MY CASES')}</div>
          <div className="dg-h3" role="heading" aria-level={3}>
            {t('Сквозные диагностические кейсы', 'End-to-end diagnostic cases')}
          </div>
          <p className="dg-hint">
            {t(
              'Локальные кейсы: факты → гипотезы → коррекции → упражнения → техника → ретест. Без облака и без сети.',
              'Local cases: facts → hypotheses → corrections → exercises → technique → retest. No cloud, no network.',
            )}
          </p>
        </div>
        <div className="dg-cases-count">
          {diagCount(locale, cases.length, ['кейс', 'кейса', 'кейсов'], ['case', 'cases'])}
        </div>
      </div>

      <div className="dg-cases-new">
        <div className="dg-subhead">{t('Новый кейс', 'New case')}</div>
        <div className="dg-cases-dirs" role="group" aria-label={t('Направление кейса', 'Case direction')}>
          {(['bb', 'movement', 'wl', 'strongman', 'arm', 'armlift'] as DiagDirectionId[]).map((d) => (
            <button
              key={d}
              type="button"
              className={`dg-rail-btn ${newDir === d ? 'dg-rail-btn--active' : ''}`}
              aria-pressed={newDir === d}
              data-case-dir={d}
              onClick={() => setNewDir(d)}
            >
              <Icon name={DIAG_DIRECTIONS_BY_ID[d].iconName} size={16} className="dg-rail-icon" />
              <span className="dg-rail-label">{dirTitle(d)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="dg-btn dg-btn--primary" data-case-action="create" onClick={createCase}>
          + {t('Создать кейс', 'Create case')}
        </button>
      </div>

      {message ? (
        <div className="dg-cases-msg" role="status" data-case-msg="1">
          {message}
        </div>
      ) : null}

      {sorted.length ? (
        <ul className="dg-case-list">
          {sorted.map((c) => {
            const next = nextCaseRetest(c);
            const cov = caseStageCoverage(c);
            const done = Object.values(cov).filter(Boolean).length;
            return (
              <li key={c.id} className="dg-case-item" data-case-item={c.id}>
                <div className="dg-case-item-head">
                  <b className="dg-case-item-title">{dirTitle(c.direction)}</b>
                  {statusChip(c)}
                  <span className="dg-chip dg-chip--quiet">{shortId(c.id)}</span>
                </div>
                <div className="dg-case-item-meta">
                  {t('обновлён', 'updated')} {diagDate(c.updatedAt)} · {t('этапов', 'stages')} {done}/6
                  {next
                    ? ` · ${t('ретест', 'retest')}: ${next.factId} · ${diagDate(next.dueAt)} (${diagDueLabel(locale, next.dueAt, nowMs).text})`
                    : ` · ${t('ретест не назначен', 'no retest planned')}`}
                </div>
                {coverageRow(c)}
                <div className="dg-case-item-actions">
                  <button
                    type="button"
                    className="dg-btn dg-btn--primary"
                    data-case-action="open"
                    onClick={() => {
                      setView({ kind: 'detail', id: c.id });
                      setMessage('');
                    }}
                  >
                    {t('Открыть', 'Open')}
                  </button>
                  {confirmDelete === c.id ? (
                    <>
                      <button
                        type="button"
                        className="dg-btn dg-btn--soft"
                        data-case-action="delete-yes"
                        onClick={() => deleteCase(c.id)}
                      >
                        {t('Да, удалить', 'Yes, delete')}
                      </button>
                      <button
                        type="button"
                        className="dg-btn dg-btn--ghost"
                        data-case-action="delete-no"
                        onClick={() => setConfirmDelete(null)}
                      >
                        {t('Отмена', 'Cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="dg-btn dg-btn--ghost"
                      data-case-action="delete"
                      onClick={() => setConfirmDelete(c.id)}
                    >
                      {t('Удалить', 'Delete')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="dg-stage-empty" data-diag-cases-empty="1">
          {t(
            'Кейсов пока нет. Создай первый — или собери его из направления на этапе «Диагностика».',
            'No cases yet. Create the first one — or build it from a direction on the “Diagnostics” stage.',
          )}
        </div>
      )}

      <div className="dg-cases-import">
        <div className="dg-subhead">{t('Импорт кейса (JSON)', 'Import case (JSON)')}</div>
        <textarea
          className="dg-textarea"
          data-case-input="import"
          rows={3}
          placeholder={t('Вставь JSON кейса (экспорт «JSON»)', 'Paste case JSON (from “JSON” export)')}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
        />
        <button
          type="button"
          className="dg-btn dg-btn--soft"
          data-case-action="import"
          onClick={runImport}
          disabled={!importText.trim()}
        >
          {t('Импортировать', 'Import')}
        </button>
      </div>
    </div>
  );
};

export default DiagnosticCasesPanel;
