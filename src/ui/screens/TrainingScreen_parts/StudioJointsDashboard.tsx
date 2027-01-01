/**
 * StudioJointsDashboard.tsx — JT W11–W13: дашборд студии «Суставы» (SX-01),
 * единый поиск ⌘K (SX-02), ортопедическая батарея (SX-07), мини-квиз (SX-10),
 * напоминания (SX-14), бэкап/восстановление (SX-15), избранное/недавние (SX-16),
 * корреляции с сессиями движения (SX-13).
 *
 * Только представление + вызовы движков; данные — локальные (localStorage).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveTextFileApk } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';
import {
  JOINTS_DASHBOARD_DEFAULT_COUNTS,
  buildJointsDashboard,
  type JointsDashboardCounts,
} from '../../../engines/studios/joints-studio-dashboard';
import {
  JOINTS_SEARCH_SUGGESTIONS,
  searchJointsStudio,
  type JointsSearchData,
  type JointsSearchHit,
  type JointsSearchSection,
} from '../../../engines/studios/joints-studio-search';
import { exportJointsBackupJson, importJointsBackupJson } from '../../../engines/studios/joints-backup';
import {
  JOINTS_REMINDER_DEFS,
  loadJointsReminders,
  updateJointsReminder,
  type JointsReminderKind,
  type JointsReminderSetting,
} from '../../../engines/studios/joints-reminders';
import {
  ORTHO_DISCLAIMER_RU,
  ORTHO_RESULT_LABELS,
  ORTHO_TESTS,
  deleteOrthoResult,
  latestOrthoResults,
  loadOrthoResults,
  saveOrthoResult,
  type OrthoResultValue,
  type OrthoTestResult,
} from '../../../engines/studios/joint-ortho-tests';
import { TRIGGER_QUIZ, checkQuizAnswer, quizScore } from '../../../data/studios/trigger-quiz';
import { painRegionLabel } from '../../../data/myofascial/mapping';
import { EmptyState, Field, Note } from './StudioKit';
import { useTpI18n } from './trigger-points-i18n';
import './StudioJointsDashboard.css';

export type JointsExtraSection =
  'map' | 'muscles' | 'check' | 'exercises' | 'guides' | 'studies' | 'movement' | 'diary';

export interface StudioJointsDashboardProps {
  counts?: Partial<JointsDashboardCounts>;
  searchData: JointsSearchData;
  onOpenSection: (section: JointsExtraSection, target?: string) => void;
  onClose?: () => void;
  now?: string;
  nowIso?: string;
}

const RECENT_SECTION: Record<string, JointsExtraSection> = {
  muscle: 'muscles',
  trigger_point: 'muscles',
  area: 'map',
  guide: 'guides',
  study: 'studies',
  exercise: 'exercises',
  movement_mode: 'movement',
};

const KIND_LABEL: Record<JointsSearchHit['kind'], string> = {
  area: 'Область',
  muscle: 'Мышца',
  trigger_point: 'ТТ',
  guide: 'Гайд',
  study: 'Исследование',
  exercise: 'Упражнение',
  movement_mode: 'Движение',
};

export const StudioJointsDashboard: React.FC<StudioJointsDashboardProps> = ({
  counts,
  searchData,
  onOpenSection,
  onClose,
  now,
  nowIso,
}) => {
  const { t } = useTpI18n();
  const [tick, setTick] = useState(0);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [reminders, setReminders] = useState<JointsReminderSetting[]>(() => loadJointsReminders());
  const [orthoList, setOrthoList] = useState<OrthoTestResult[]>(() => loadOrthoResults());
  const [orthoTest, setOrthoTest] = useState(ORTHO_TESTS[0].id);
  const [orthoSide, setOrthoSide] = useState<'left' | 'right' | 'both'>('left');
  const [orthoResult, setOrthoResult] = useState<OrthoResultValue>('negative');
  const [orthoNote, setOrthoNote] = useState('');
  const [status, setStatus] = useState('');
  const [quizIdx, setQuizIdx] = useState<number | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Array<number | null>>(Array(TRIGGER_QUIZ.length).fill(null));

  const model = useMemo(
    () => buildJointsDashboard({ now, nowIso, counts: counts ?? JOINTS_DASHBOARD_DEFAULT_COUNTS }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [now, nowIso, counts, tick],
  );

  const refresh = useCallback(() => setTick((x) => x + 1), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hits = useMemo(() => searchJointsStudio(query, searchData, { limit: 24 }), [query, searchData]);
  const latestOrtho = useMemo(() => latestOrthoResults(), [orthoList]);

  const toggleReminder = (kind: JointsReminderKind, enabled: boolean) => {
    setReminders(updateJointsReminder(kind, { enabled }));
    refresh();
  };

  const setReminderTime = (kind: JointsReminderKind, time: string) => {
    setReminders(updateJointsReminder(kind, { time }));
    refresh();
  };

  const exportBackup = async () => {
    const out = await saveTextFileApk(
      'joints-studio-backup.json',
      exportJointsBackupJson(nowIso),
      'application/json;charset=utf-8',
    );
    setStatus(
      out === 'failed'
        ? t('Не удалось сохранить бэкап.', 'Could not save the backup.')
        : t('Бэкап студии сохранён.', 'Studio backup saved.'),
    );
  };

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = importJointsBackupJson(text);
      if (!res.ok) {
        setStatus(t(`Импорт отклонён: ${res.errors.join('; ')}`, `Import rejected: ${res.errors.join('; ')}`));
        return;
      }
      setStatus(t(`Импортировано ключей: ${res.importedKeys}.`, `Imported keys: ${res.importedKeys}.`));
      setReminders(loadJointsReminders());
      setOrthoList(loadOrthoResults());
      refresh();
    } catch (err) {
      setStatus(
        t('Не удалось прочитать файл бэкапа.', 'Could not read the backup file.') +
          ' ' +
          (err instanceof Error ? err.message : ''),
      );
    }
  };

  const saveOrtho = () => {
    const res = saveOrthoResult({
      testId: orthoTest,
      date: localIsoDate(),
      side: orthoSide,
      result: orthoResult,
      note: orthoNote || undefined,
    });
    if (!res.ok) {
      setStatus(res.errors.join('; '));
      return;
    }
    setOrthoList(res.list);
    setOrthoNote('');
    setStatus(t('Результат теста сохранён.', 'Test result saved.'));
    refresh();
  };

  const removeOrtho = (id: string) => {
    setOrthoList(deleteOrthoResult(id));
    refresh();
  };

  const openHit = (hit: JointsSearchHit) => {
    onOpenSection(hit.section, hit.target);
  };

  const quizQ = quizIdx != null ? TRIGGER_QUIZ[quizIdx] : null;
  const quizDone = quizIdx != null && quizIdx >= TRIGGER_QUIZ.length;
  const score = quizScore(quizAnswers);

  return (
    <div className="jts-dash" data-jts-dashboard="1">
      <div className="jts-dash-head">
        <p className="tp-sec-title">{t('Дашборд студии суставов', 'Joints studio dashboard')}</p>
        {onClose ? (
          <button type="button" className="tp-linkbtn" onClick={onClose}>
            {t('Свернуть дашборд', 'Collapse dashboard')}
          </button>
        ) : null}
      </div>

      {/* SX-02: единый поиск ⌘K */}
      <Field
        label={t('Поиск по студии (Ctrl/⌘+K)', 'Studio search (Ctrl/⌘+K)')}
        hint={t(
          'Мышцы, ТТ, области, гайды, исследования, упражнения, режимы движения.',
          'Muscles, TrPs, areas, guides, studies, exercises, movement modes.',
        )}
        htmlFor="jts-search"
      >
        <input
          id="jts-search"
          ref={searchRef}
          className="tp-input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(
            'например: трапециевидная, между лопатками, dry needling…',
            'e.g. trapezius, between shoulder blades, dry needling…',
          )}
          autoComplete="off"
        />
      </Field>
      {query.trim().length >= 2 ? (
        <div
          className="jts-search-hits"
          role="region"
          aria-label={t('Результаты поиска студии', 'Studio search results')}
        >
          {hits.length === 0 ? (
            <EmptyState
              title={t('Ничего не найдено', 'Nothing found')}
              hint={t('Попробуйте другую фразу.', 'Try another phrase.')}
            />
          ) : (
            <ul className="jts-hit-list">
              {hits.map((h) => (
                <li key={`${h.kind}:${h.id}`}>
                  <button
                    type="button"
                    className="jts-hit"
                    data-jts-hit={`${h.kind}:${h.id}`}
                    onClick={() => openHit(h)}
                  >
                    <span className="tp-tag">{KIND_LABEL[h.kind]}</span>
                    <span className="jts-hit-text">
                      <strong>{h.title}</strong>
                      <span className="tp-dim">{h.subtitle}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="tp-chiprow" role="group" aria-label={t('Подсказки поиска', 'Search suggestions')}>
          {JOINTS_SEARCH_SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="tp-chip" onClick={() => setQuery(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Быстрые входы */}
      <div className="tp-chiprow" role="group" aria-label={t('Быстрые входы', 'Quick entries')}>
        {(
          [
            ['map', t('Где болит', 'Where it hurts')],
            ['check', t('Проверка', 'Check')],
            ['muscles', t('Мышцы', 'Muscles')],
            ['exercises', t('Упражнения', 'Exercises')],
            ['guides', t('Гайды', 'Guides')],
            ['studies', t('Наука', 'Research')],
            ['movement', t('Движение', 'Movement')],
            ['diary', t('Дневник', 'Diary')],
          ] as Array<[JointsExtraSection, string]>
        ).map(([sec, label]) => (
          <button key={sec} type="button" className="tp-chip" data-jts-quick={sec} onClick={() => onOpenSection(sec)}>
            {label}
          </button>
        ))}
      </div>

      {/* Сейчас болит + тренд + последнее движение */}
      <div className="jts-cards">
        <article className="jts-card">
          <p className="jts-card-k">{t('Сейчас болит', 'Pain now')}</p>
          {model.painNow.triggerLatest ? (
            <p className="jts-card-v">
              {model.painNow.triggerLatest.date} · {model.painNow.triggerLatest.pain}/10 ·{' '}
              {model.painNow.triggerLatest.areas.map((a) => painRegionLabel(a, 'ru')).join(', ')}
            </p>
          ) : (
            <p className="tp-dim">{t('Записей в дневнике ТТ нет', 'No trigger-point diary entries')}</p>
          )}
          {model.painNow.jointLatest ? (
            <p className="jts-card-v tp-dim">
              {t('Сустав', 'Joint')}: {model.painNow.jointLatest.joint} · {model.painNow.jointLatest.date} ·{' '}
              {model.painNow.jointLatest.pain}/10
            </p>
          ) : null}
          <p className="tp-dim">
            {t('За 7 дней', 'Last 7 days')}: {model.painNow.trigger7d} {t('записей ТТ', 'TrP entries')} ·{' '}
            {model.painNow.joint7d} {t('сустав', 'joint')}
          </p>
        </article>

        <article className="jts-card">
          <p className="jts-card-k">{t('Тренд 14 дней', '14-day trend')}</p>
          {model.triggerTrend.latestPain != null ? (
            <p className="jts-card-v">
              {model.triggerTrend.latestPain}/10 · Δ7{' '}
              {model.triggerTrend.delta7 == null
                ? '—'
                : `${model.triggerTrend.delta7 > 0 ? '+' : ''}${model.triggerTrend.delta7}`}{' '}
              ·{' '}
              {model.triggerTrend.direction === 'improving'
                ? t('улучшение', 'improving')
                : model.triggerTrend.direction === 'worsening'
                  ? t('ухудшение', 'worsening')
                  : model.triggerTrend.direction === 'stable'
                    ? t('без изменений', 'stable')
                    : t('нет данных', 'no data')}
            </p>
          ) : (
            <p className="tp-dim">{t('Нет записей за 14 дней', 'No entries in 14 days')}</p>
          )}
          {model.weakLinks.length > 0 ? (
            <p className="jts-card-v tp-dim">
              {t('Слабые звенья:', 'Weak links:')} {model.weakLinks.map((w) => `${w.joint} ${w.pain}/10`).join(', ')}
            </p>
          ) : (
            <p className="tp-dim">
              {t('Слабых звеньев нет (или нет записей ≥5/10)', 'No weak links (or no entries ≥5/10)')}
            </p>
          )}
          <p className="tp-dim">
            {t('Мои ТТ', 'My TrPs')}: {model.myPoints.total} ({t('болезненных', 'tender')} {model.myPoints.tender})
          </p>
        </article>

        <article className="jts-card">
          <p className="jts-card-k">{t('Последнее движение', 'Last movement')}</p>
          {model.lastMovement ? (
            <p className="jts-card-v">
              {model.lastMovement.date} · {model.lastMovement.mode} ·{' '}
              {model.lastMovement.summary.repCount != null
                ? `${t('повторов', 'reps')}: ${model.lastMovement.summary.repCount}`
                : model.lastMovement.summary.stepCount != null
                  ? `${t('шагов', 'steps')}: ${model.lastMovement.summary.stepCount}`
                  : t('анализ', 'analysis')}
              {model.lastMovement.summary.kneeMinDeg != null
                ? ` · ${t('мин. угол', 'min angle')} ${model.lastMovement.summary.kneeMinDeg}°`
                : ''}
            </p>
          ) : (
            <p className="tp-dim">{t('Сессий движения пока нет', 'No movement sessions yet')}</p>
          )}
          <p className="tp-dim">
            {t('Сессий', 'Sessions')}: {model.movementCount} · {t('орто-тесты', 'ortho tests')}: {model.ortho.total} (
            {t('положительных', 'positive')} {model.ortho.positives})
          </p>
          <p className="tp-dim">
            {t('Избранное', 'Favorites')}: {model.favorites} · {t('недавние', 'recent')}: {model.recent.length}
          </p>
        </article>
      </div>

      {/* SX-13: корреляции */}
      <Note tone="neutral">
        {t('Связь боли и сессий движения: ', 'Pain vs movement sessions: ')}
        {model.correlation.sufficient
          ? t(
              `в окнах после сессий средняя боль ${model.correlation.avgPainInWindows}/10 против ${model.correlation.avgPainBaseline}/10 вне окон (Δ ${model.correlation.delta}). `,
              `mean pain in post-session windows ${model.correlation.avgPainInWindows}/10 vs ${model.correlation.avgPainBaseline}/10 outside (Δ ${model.correlation.delta}). `,
            )
          : ''}
        {model.correlation.noteRu}
      </Note>

      {/* SX-16: недавние */}
      {model.recent.length > 0 ? (
        <div className="tp-chiprow" role="group" aria-label={t('Недавние', 'Recent')}>
          {model.recent.map((r) => (
            <button
              key={`${r.kind}:${r.id}`}
              type="button"
              className="tp-chip"
              data-jts-recent={`${r.kind}:${r.id}`}
              onClick={() => onOpenSection(RECENT_SECTION[r.kind] || 'map', r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>
      ) : null}

      {/* SX-14: напоминания */}
      <section className="jts-block" aria-label={t('Напоминания', 'Reminders')}>
        <p className="tp-sec-title">{t('Напоминания (локально)', 'Reminders (local)')}</p>
        <div className="jts-rem-list">
          {JOINTS_REMINDER_DEFS.map((d) => {
            const s = reminders.find((r) => r.kind === d.kind);
            if (!s) return null;
            const next = model.reminders.find((r) => r.setting.kind === d.kind);
            return (
              <div key={d.kind} className="jts-rem" data-jts-reminder={d.kind}>
                <button
                  type="button"
                  className="tp-chip"
                  aria-pressed={s.enabled}
                  onClick={() => toggleReminder(d.kind, !s.enabled)}
                >
                  {s.enabled ? t('Вкл', 'On') : t('Выкл', 'Off')}
                </button>
                <span className="jts-rem-name">{d.ru}</span>
                <input
                  className="tp-input jts-rem-time"
                  type="time"
                  value={s.time}
                  aria-label={`${d.ru}: ${t('время', 'time')}`}
                  onChange={(e) => setReminderTime(d.kind, e.target.value)}
                />
                <span className="tp-dim">{next ? next.at.replace('T', ' ') : '—'}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* SX-15: бэкап */}
      <section className="jts-block" aria-label={t('Бэкап студии', 'Studio backup')}>
        <p className="tp-sec-title">{t('Бэкап и восстановление', 'Backup & restore')}</p>
        <div className="tp-actions tp-actions-wrap">
          <button type="button" className="tp-btn" onClick={exportBackup}>
            {t('Экспорт JSON', 'Export JSON')}
          </button>
          <label className="jts-file-label">
            <span>{t('Импорт JSON', 'Import JSON')}</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={onImportFile}
              aria-label={t('Импорт бэкапа JSON', 'Import backup JSON')}
            />
          </label>
        </div>
        <p className="tp-dim">
          {t(
            'Ключи: дневники, сессии движения, избранное, мои ТТ, орто-тесты, напоминания.',
            'Keys: diaries, movement sessions, favorites, my TrPs, ortho tests, reminders.',
          )}
        </p>
      </section>

      {/* SX-07: ортопедические тесты */}
      <section className="jts-block" aria-label={t('Ортопедические тесты', 'Orthopedic tests')}>
        <p className="tp-sec-title">{t('Батарея ортопедических тестов', 'Orthopedic test battery')}</p>
        <Note tone="warn">{ORTHO_DISCLAIMER_RU}</Note>
        <div className="tp-chiprow" role="group" aria-label={t('Тест', 'Test')}>
          {ORTHO_TESTS.map((test) => (
            <button
              key={test.id}
              type="button"
              className="tp-chip"
              data-jts-ortho-test={test.id}
              aria-pressed={orthoTest === test.id}
              onClick={() => setOrthoTest(test.id)}
            >
              {test.name}
              {latestOrtho[test.id] ? ` · ${ORTHO_RESULT_LABELS[latestOrtho[test.id]!.result].ru[0]}` : ''}
            </button>
          ))}
        </div>
        {(() => {
          const def = ORTHO_TESTS.find((x) => x.id === orthoTest);
          if (!def) return null;
          return (
            <div className="jts-ortho-def">
              <p className="jts-card-v">
                <strong>{def.name}</strong> ({def.nameEn}) — {def.purpose}
              </p>
              <ol className="tp-block-steps">
                {def.howTo.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <p className="tp-dim">
                <b>{t('Положительно:', 'Positive:')}</b> {def.positive}
              </p>
              <p className="tp-dim">
                <b>{t('Осторожно:', 'Caution:')}</b> {def.caution}
              </p>
            </div>
          );
        })()}
        <div className="tp-chiprow" role="group" aria-label={t('Сторона', 'Side')}>
          {(['left', 'right', 'both'] as const).map((sd) => (
            <button
              key={sd}
              type="button"
              className="tp-chip"
              aria-pressed={orthoSide === sd}
              onClick={() => setOrthoSide(sd)}
            >
              {sd === 'left' ? t('Слева', 'Left') : sd === 'right' ? t('Справа', 'Right') : t('С обеих', 'Both')}
            </button>
          ))}
        </div>
        <div className="tp-chiprow" role="group" aria-label={t('Результат', 'Result')}>
          {(['positive', 'negative', 'unclear'] as const).map((r) => (
            <button
              key={r}
              type="button"
              className="tp-chip"
              aria-pressed={orthoResult === r}
              onClick={() => setOrthoResult(r)}
            >
              {ORTHO_RESULT_LABELS[r].ru}
            </button>
          ))}
        </div>
        <input
          className="tp-input"
          type="text"
          value={orthoNote}
          onChange={(e) => setOrthoNote(e.target.value)}
          placeholder={t('Заметка (необязательно)', 'Note (optional)')}
          aria-label={t('Заметка к тесту', 'Test note')}
        />
        <div className="tp-actions">
          <button type="button" className="tp-btn" onClick={saveOrtho}>
            {t('Сохранить результат теста', 'Save test result')}
          </button>
        </div>
        {orthoList.length > 0 ? (
          <ul className="jts-ortho-hist">
            {orthoList.slice(0, 5).map((r) => (
              <li key={r.id}>
                <span>
                  {r.date} · {ORTHO_TESTS.find((x) => x.id === r.testId)?.name || r.testId} · {r.side} ·{' '}
                  {ORTHO_RESULT_LABELS[r.result].ru}
                  {r.note ? ` · ${r.note}` : ''}
                </span>
                <button type="button" className="tp-linkbtn" onClick={() => removeOrtho(r.id)}>
                  {t('Удалить', 'Delete')}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {/* SX-10: мини-квиз */}
      <section className="jts-block" aria-label={t('Мини-квиз', 'Mini quiz')}>
        <p className="tp-sec-title">{t('Проверь себя', 'Test yourself')}</p>
        {quizIdx == null ? (
          <div className="tp-actions">
            <button
              type="button"
              className="tp-btn"
              onClick={() => {
                setQuizAnswers(Array(TRIGGER_QUIZ.length).fill(null));
                setQuizIdx(0);
              }}
            >
              {t('Начать квиз (10 вопросов)', 'Start the quiz (10 questions)')}
            </button>
          </div>
        ) : quizDone ? (
          <div className="jts-quiz" data-jts-quiz="done">
            <p className="jts-card-v" role="status">
              {t(`Результат: ${score.correct} из ${score.total}`, `Score: ${score.correct} of ${score.total}`)}
            </p>
            <button type="button" className="tp-btn" onClick={() => setQuizIdx(0)}>
              {t('Пройти заново', 'Restart')}
            </button>
          </div>
        ) : quizQ ? (
          <div className="jts-quiz" data-jts-quiz={quizIdx}>
            <p className="jts-card-v">
              {quizIdx + 1}/{TRIGGER_QUIZ.length}. {quizQ.question}
            </p>
            <div className="tp-chiprow">
              {quizQ.options.map((opt, i) => {
                const chosen = quizAnswers[quizIdx];
                const answered = chosen != null;
                return (
                  <button
                    key={i}
                    type="button"
                    className="tp-chip"
                    disabled={answered}
                    aria-pressed={chosen === i}
                    onClick={() => {
                      if (answered) return;
                      setQuizAnswers((prev) => prev.map((v, idx) => (idx === quizIdx ? i : v)));
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {quizAnswers[quizIdx] != null ? (
              <div className="jts-quiz-feedback" role="status">
                <p className="jts-card-v">
                  {checkQuizAnswer(quizQ, quizAnswers[quizIdx] as number)
                    ? t('Верно! ', 'Correct! ')
                    : t('Неверно. ', 'Wrong. ')}
                  {quizQ.explanation}
                </p>
                <button type="button" className="tp-btn" onClick={() => setQuizIdx(quizIdx + 1)}>
                  {quizIdx + 1 >= TRIGGER_QUIZ.length
                    ? t('Показать результат', 'Show score')
                    : t('Следующий вопрос', 'Next question')}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {status ? (
        <p className="tp-status" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
};

export default StudioJointsDashboard;
