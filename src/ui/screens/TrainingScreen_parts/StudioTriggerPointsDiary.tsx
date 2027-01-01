/**
 * StudioTriggerPointsDiary.tsx — вкладка «Дневник» (JT W5).
 *
 * Запись эпизода (дата, 1–3 области из 16, боль 0–10, мышца-кандидат, «что помогло»,
 * заметка ≤500) → `he_trigger_point_log_v1`; тренд 14 дней и Δ7, «частая область»,
 * heatmap «Моя карта боли», экспорт JSON и текстовой сводки для врача/тренера,
 * «в дневник симптомов сустава» (если область = сустав), сигнал `he-intel-updated`.
 *
 * `he_pain_diary` не дублируется. Дневник — не диагноз.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { BodyPainRegionId, TriggerMuscleDef } from '../../../data/myofascial/types';
import { painRegionLabel, painRegionMeta } from '../../../data/myofascial/mapping';
import { localIsoDate } from '../../../core/local-date';
import { saveTextFileApk } from '../../../core/apk-share';
import {
  TP_AREA_IDS,
  TP_LOG_DISCLAIMER_RU,
  TP_LOG_NOTE_MAX,
  buildTriggerPointExportJson,
  buildTriggerPointSummaryText,
  deleteTriggerPointEntry,
  loadTriggerPointLog,
  mostFrequentArea,
  saveTriggerPointEntry,
  triggerPointAreaStats,
  triggerPointTrendFromEntries,
  validateTriggerPointEntry,
  type TriggerPointLogEntry,
} from '../../../engines/studios/trigger-point-log.engine';
import { saveJointSymptomEntry } from '../../../engines/studios/joint-symptom-log.engine';
import { BarChart, EmptyState, Field, Note, StatusTag, Stepper, Worksheet } from './StudioKit';
import { useTpI18n } from './trigger-points-i18n';
import { appendDictatedText, isVoiceInputSupported, startVoiceDictation } from '../../../engines/studios/joints-voice';

export interface TpDiaryPanelProps {
  musclesById: Map<string, TriggerMuscleDef>;
  /** Области, выбранные в «Проверке» (предзаполнение формы). */
  initialAreas?: BodyPainRegionId[];
  /** Показать мышцу из дневника. */
  onOpenMuscle?: (id: string) => void;
  /** Для тестов/детерминизма: «сегодня». */
  now?: string;
}

type Tone = 'ok' | 'warn' | 'danger' | 'neutral';

function trendTone(direction: string): Tone {
  if (direction === 'improving') return 'ok';
  if (direction === 'worsening') return 'danger';
  return 'neutral';
}

function trendLabel(direction: string, t: (ru: string, en: string) => string): string {
  if (direction === 'improving') return t('улучшение', 'improving');
  if (direction === 'worsening') return t('ухудшение', 'worsening');
  if (direction === 'stable') return t('без изменений', 'stable');
  return t('нет данных', 'no data');
}

export const TpDiaryPanel: React.FC<TpDiaryPanelProps> = ({ musclesById, initialAreas, onOpenMuscle, now }) => {
  const { t, locale } = useTpI18n();
  const today = now || localIsoDate();
  const [tick, setTick] = useState(0);
  const entries = useMemo<TriggerPointLogEntry[]>(() => loadTriggerPointLog(), [tick]);

  const [date, setDate] = useState(today);
  const [areas, setAreas] = useState<BodyPainRegionId[]>(() => (initialAreas || []).slice(0, 3));
  const [pain, setPain] = useState(3);
  const [muscleQuery, setMuscleQuery] = useState('');
  const [muscleId, setMuscleId] = useState<string | null>(null);
  const [helped, setHelped] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [jointStatus, setJointStatus] = useState('');
  const [voiceSupported] = useState<boolean>(() => isVoiceInputSupported());
  const [voiceStatus, setVoiceStatus] = useState('');

  const dictate = () => {
    setVoiceStatus(t('Слушаю…', 'Listening…'));
    const ok = startVoiceDictation(
      (text) => setNote((prev) => appendDictatedText(prev, text, TP_LOG_NOTE_MAX)),
      (err) => setVoiceStatus(err ? t(`Голосовой ввод: ${err}`, `Voice input: ${err}`) : ''),
    );
    if (!ok)
      setVoiceStatus(t('Голосовой ввод недоступен в этом браузере.', 'Voice input is unavailable in this browser.'));
  };

  useEffect(() => {
    if (initialAreas && initialAreas.length) setAreas(initialAreas.slice(0, 3));
  }, [initialAreas]);

  const refresh = useCallback(() => setTick((x) => x + 1), []);

  const refreshMuscles = useMemo(() => {
    const q = muscleQuery.trim().toLowerCase();
    if (!q) return [] as TriggerMuscleDef[];
    const out: TriggerMuscleDef[] = [];
    for (const m of musclesById.values()) {
      const hay = `${m.name} ${m.nameRu || ''} ${m.id}`.toLowerCase();
      if (hay.includes(q)) out.push(m);
      if (out.length >= 8) break;
    }
    return out;
  }, [muscleQuery, musclesById]);

  const selectedMuscle = muscleId ? musclesById.get(muscleId) : undefined;
  const muscleName = useCallback(
    (id: string) => {
      const m = musclesById.get(id);
      return m ? (locale === 'en' ? m.name : m.nameRu || m.name) : id;
    },
    [musclesById, locale],
  );

  const trend = useMemo(() => triggerPointTrendFromEntries(entries, 14, today), [entries, today]);
  const stats = useMemo(() => triggerPointAreaStats(entries), [entries]);
  const frequent = useMemo(() => mostFrequentArea(entries), [entries]);
  const maxCount = useMemo(() => stats.reduce((n, s) => Math.max(n, s.count), 0), [stats]);
  const statByArea = useMemo(() => new Map(stats.map((s) => [s.area, s])), [stats]);

  const toggleArea = (id: BodyPainRegionId) => {
    setAreas((prev) => {
      if (prev.includes(id)) return prev.filter((a) => a !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const save = () => {
    const draft: Partial<TriggerPointLogEntry> = {
      date,
      areas,
      pain,
      muscleId: muscleId || undefined,
      helped: helped || undefined,
      note: note || undefined,
    };
    const check = validateTriggerPointEntry(draft);
    if (!check.ok) {
      setErrors(check.errors);
      setStatus('');
      return;
    }
    setErrors([]);
    saveTriggerPointEntry(draft);
    refresh();
    setStatus(t('Запись сохранена в дневник.', 'Entry saved to the diary.'));
    setHelped('');
    setNote('');
    try {
      window.dispatchEvent(new CustomEvent('he-intel-updated'));
    } catch {
      /* нет window (SSR/тесты) */
    }
  };

  const saveToJointDiary = () => {
    const joints: Array<{ joint: string; area: BodyPainRegionId }> = [];
    for (const a of areas) {
      for (const j of painRegionMeta(a)?.joints || []) {
        if (!joints.some((x) => x.joint === j)) joints.push({ joint: j, area: a });
      }
    }
    if (joints.length === 0) {
      setJointStatus(
        t(
          'Выбранные области не привязаны к суставу — запись в дневник сустава не создана.',
          'Selected areas are not mapped to a joint — nothing saved to the joint diary.',
        ),
      );
      return;
    }
    const valid = validateTriggerPointEntry({ date, areas, pain, note: note || undefined });
    if (!valid.ok) {
      setErrors(valid.errors);
      return;
    }
    for (const j of joints) {
      saveJointSymptomEntry({ date, joint: j.joint, pain, note: note ? note.slice(0, 500) : undefined });
    }
    setJointStatus(
      t(
        `Записано в дневник симптомов сустава: ${joints.map((j) => j.joint).join(', ')}.`,
        `Saved to joint symptom diary: ${joints.map((j) => j.joint).join(', ')}.`,
      ),
    );
  };

  const remove = (id: string) => {
    deleteTriggerPointEntry(id);
    refresh();
    setStatus(t('Запись удалена.', 'Entry deleted.'));
  };

  const exportJson = async () => {
    const out = await saveTextFileApk(
      'trigger-point-diary.json',
      buildTriggerPointExportJson(entries),
      'application/json;charset=utf-8',
    );
    setStatus(
      out === 'failed'
        ? t('Не удалось сохранить JSON.', 'Could not save JSON.')
        : t('JSON дневника сохранён.', 'Diary JSON saved.'),
    );
  };

  const exportText = async () => {
    const out = await saveTextFileApk(
      'trigger-point-summary.txt',
      buildTriggerPointSummaryText(entries, { muscleName: (id) => musclesById.get(id)?.name, now: today }),
      'text/plain;charset=utf-8',
    );
    setStatus(
      out === 'failed'
        ? t('Не удалось сохранить сводку.', 'Could not save the summary.')
        : t('Сводка для врача/тренера сохранена.', 'Doctor/trainer summary saved.'),
    );
  };

  const chartData = trend.points.map((p) => ({
    label: p.date.slice(8, 10) + '.' + p.date.slice(5, 7),
    value: p.pain,
  }));

  return (
    <div className="tp-diary">
      <Note tone="warn">{TP_LOG_DISCLAIMER_RU}</Note>

      <Worksheet
        label={t('Новая запись', 'New entry')}
        desc={t(
          'Дата, 1–3 области, боль 0–10, мышца-кандидат и что помогло.',
          'Date, 1–3 areas, pain 0–10, candidate muscle and what helped.',
        )}
      >
        <Field label={t('Дата', 'Date')} htmlFor="tp-diary-date">
          <input
            id="tp-diary-date"
            className="tp-input"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <div role="group" aria-label={t('Области боли', 'Pain areas')} className="tp-areas">
          {TP_AREA_IDS.map((id) => {
            const pressed = areas.includes(id);
            return (
              <button
                key={id}
                type="button"
                className="tp-area-btn"
                data-tp-diary-area={id}
                aria-pressed={pressed}
                disabled={!pressed && areas.length >= 3}
                onClick={() => toggleArea(id)}
              >
                {painRegionLabel(id, locale)}
              </button>
            );
          })}
        </div>
        <Field label={t(`Боль: ${pain} / 10`, `Pain: ${pain} / 10`)} htmlFor="tp-diary-pain">
          <Stepper
            label={t('Боль', 'Pain')}
            value={pain}
            onChange={(v) => setPain(Math.max(0, Math.min(10, Math.round(v))))}
            min={0}
            max={10}
            step={1}
            unit="/10"
          />
        </Field>
        <Field
          label={t('Мышца-кандидат (необязательно)', 'Candidate muscle (optional)')}
          hint={t('Начните вводить название мышцы — выберите из списка.', 'Type a muscle name and pick from the list.')}
          htmlFor="tp-diary-muscle"
        >
          <input
            id="tp-diary-muscle"
            className="tp-input"
            type="search"
            value={muscleQuery}
            onChange={(e) => setMuscleQuery(e.target.value)}
            placeholder={t('трапециевидная…', 'trapezius…')}
            autoComplete="off"
          />
          {selectedMuscle ? (
            <p className="tp-selected">
              <StatusTag tone="signal">{muscleName(selectedMuscle.id)}</StatusTag>
              <button type="button" className="tp-linkbtn" onClick={() => setMuscleId(null)}>
                {t('Убрать', 'Clear')}
              </button>
            </p>
          ) : refreshMuscles.length > 0 ? (
            <div className="tp-chiprow">
              {refreshMuscles.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="tp-chip"
                  onClick={() => {
                    setMuscleId(m.id);
                    setMuscleQuery('');
                  }}
                >
                  {locale === 'en' ? m.name : m.nameRu || m.name}
                </button>
              ))}
            </div>
          ) : null}
        </Field>
        <Field label={t('Что помогло', 'What helped')} htmlFor="tp-diary-helped">
          <input
            id="tp-diary-helped"
            className="tp-input"
            type="text"
            value={helped}
            onChange={(e) => setHelped(e.target.value)}
            placeholder={t('растяжка, массаж мячом, тепло…', 'stretch, ball massage, heat…')}
          />
        </Field>
        <Field
          label={t(`Заметка (${note.length}/${TP_LOG_NOTE_MAX})`, `Note (${note.length}/${TP_LOG_NOTE_MAX})`)}
          htmlFor="tp-diary-note"
        >
          <textarea
            id="tp-diary-note"
            className="tp-input tp-textarea"
            value={note}
            maxLength={TP_LOG_NOTE_MAX}
            rows={3}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {voiceSupported ? (
          <div className="tp-actions">
            <button type="button" className="tp-linkbtn" data-tp-voice="1" onClick={dictate}>
              {t('Надиктовать заметку', 'Dictate a note')}
            </button>
          </div>
        ) : null}
        {voiceStatus ? (
          <p className="tp-dim" role="status">
            {voiceStatus}
          </p>
        ) : null}

        {errors.length > 0 ? (
          <div className="tp-errors" role="alert">
            <ul>
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="tp-actions tp-actions-wrap">
          <button type="button" className="tp-btn" onClick={save}>
            {t('Сохранить запись', 'Save entry')}
          </button>
          <button type="button" className="tp-linkbtn" onClick={saveToJointDiary}>
            {t('Записать в дневник симптомов сустава', 'Save to joint symptom diary')}
          </button>
        </div>
        {status ? (
          <p className="tp-status" role="status">
            {status}
          </p>
        ) : null}
        {jointStatus ? (
          <p className="tp-status" role="status">
            {jointStatus}
          </p>
        ) : null}
      </Worksheet>

      <Worksheet
        label={t('Тренд 14 дней', '14-day trend')}
        desc={t(
          'Средняя боль по дням; Δ7 — разница с записью около недели назад.',
          'Average pain by day; Δ7 vs the entry about a week ago.',
        )}
      >
        {trend.points.length === 0 ? (
          <EmptyState
            title={t('Записей за 14 дней нет', 'No entries in 14 days')}
            hint={t(
              'Добавьте первую запись — тренд появится здесь.',
              'Add the first entry and the trend appears here.',
            )}
          />
        ) : (
          <>
            <div className="tp-metrics">
              <div className="tp-metric">
                <span className="tp-metric-k">{t('Последняя боль', 'Latest pain')}</span>
                <span className="tp-metric-v">{trend.latestPain}/10</span>
              </div>
              <div className="tp-metric">
                <span className="tp-metric-k">Δ7</span>
                <span className="tp-metric-v" data-direction={trend.direction}>
                  {trend.delta7 == null ? '—' : `${trend.delta7 > 0 ? '+' : ''}${trend.delta7}`}
                </span>
              </div>
              <div className="tp-metric">
                <span className="tp-metric-k">{t('Средняя 7 дн.', '7-day average')}</span>
                <span className="tp-metric-v">{trend.avg7 == null ? '—' : trend.avg7}/10</span>
              </div>
              <div className="tp-metric">
                <span className="tp-metric-k">{t('Направление', 'Direction')}</span>
                <span className="tp-metric-v">
                  <StatusTag tone={trendTone(trend.direction)}>{trendLabel(trend.direction, t)}</StatusTag>
                </span>
              </div>
            </div>
            <BarChart
              data={chartData}
              unit="/10"
              ariaLabel={t('Боль по дням за 14 дней', 'Pain by day over 14 days')}
            />
          </>
        )}
      </Worksheet>

      <Worksheet
        label={t('Моя карта боли', 'My pain map')}
        desc={t(
          'Частота и средняя боль по областям из дневника.',
          'Frequency and average pain by area from the diary.',
        )}
      >
        <div className="tp-heat" role="group" aria-label={t('Heatmap областей', 'Area heatmap')}>
          {TP_AREA_IDS.map((id) => {
            const s = statByArea.get(id);
            const level = s ? (maxCount <= 0 ? 0 : Math.min(3, Math.max(1, Math.ceil((s.count / maxCount) * 3)))) : 0;
            return (
              <div key={id} className="tp-heat-cell" data-tp-heat={id} data-level={level}>
                <span className="tp-heat-name">{painRegionLabel(id, locale)}</span>
                <span className="tp-heat-val">{s ? `${s.count}× · ${s.avgPain}/10` : '—'}</span>
              </div>
            );
          })}
        </div>
        {frequent ? (
          <p className="tp-count">
            {t('Частая область:', 'Most frequent area:')} <b>{painRegionLabel(frequent.area, locale)}</b> (
            {frequent.count}×, {t('средняя боль', 'average pain')} {frequent.avgPain}/10, {t('последняя', 'last')}{' '}
            {frequent.lastDate})
          </p>
        ) : null}
      </Worksheet>

      <Worksheet
        label={t(`Записи (${entries.length})`, `Entries (${entries.length})`)}
        desc={t(
          'Экспорт: JSON и текстовая сводка для врача/тренера.',
          'Export: JSON and a text summary for a doctor/trainer.',
        )}
      >
        <div className="tp-actions tp-actions-wrap">
          <button type="button" className="tp-linkbtn" onClick={exportJson}>
            {t('Экспорт JSON', 'Export JSON')}
          </button>
          <button type="button" className="tp-linkbtn" onClick={exportText}>
            {t('Сводка для врача/тренера (текст)', 'Doctor/trainer summary (text)')}
          </button>
        </div>
        {entries.length === 0 ? (
          <EmptyState title={t('Записей пока нет', 'No entries yet')} />
        ) : (
          <ul className="tp-diary-list">
            {[...entries].reverse().map((e) => (
              <li key={e.id} className="tp-diary-item" data-tp-entry={e.id}>
                <div className="tp-diary-head">
                  <strong>{e.date}</strong>
                  <StatusTag tone={e.pain >= 7 ? 'danger' : e.pain >= 4 ? 'warn' : 'ok'}>{e.pain}/10</StatusTag>
                  <span className="tp-dim">{e.areas.map((a) => painRegionLabel(a, locale)).join(', ')}</span>
                </div>
                {e.muscleId ? (
                  <p className="tp-diary-row">
                    {t('Мышца:', 'Muscle:')}{' '}
                    {onOpenMuscle ? (
                      <button type="button" className="tp-linkbtn" onClick={() => onOpenMuscle(e.muscleId as string)}>
                        {muscleName(e.muscleId)}
                      </button>
                    ) : (
                      muscleName(e.muscleId)
                    )}
                  </p>
                ) : null}
                {e.helped ? (
                  <p className="tp-diary-row">
                    <b>{t('Помогло:', 'Helped:')}</b> {e.helped}
                  </p>
                ) : null}
                {e.note ? (
                  <p className="tp-diary-row">
                    <b>{t('Заметка:', 'Note:')}</b> {e.note}
                  </p>
                ) : null}
                <div className="tp-actions">
                  <button type="button" className="tp-linkbtn" onClick={() => remove(e.id)}>
                    {t('Удалить', 'Delete')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Worksheet>
    </div>
  );
};
