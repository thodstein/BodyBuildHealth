import React, { useMemo, useState } from 'react';
import { ARM_ES, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { localIsoDate } from '../../../core/local-date';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import {
  armCheckinTrend,
  loadArmCheckins,
  removeArmCheckin,
  saveArmCheckin,
  type ArmPainRedFlagId,
  type ArmPainRegion,
  type ArmPainTiming,
} from '../../../engines/arm/arm-weekly-checkin.engine';
import {
  ARM_PAIN_CLOSED_LOOP_DISCLAIMER,
  ARM_PAIN_CLOSED_LOOP_SOURCES,
  ARM_PAIN_RED_FLAGS,
  armPainDecisionLabel,
  evaluateArmPainClosedLoop,
  latestArmPainDecision,
  loadArmPainDecisions,
  saveArmPainDecision,
  shouldPromptArmPainDecision,
  type ArmPainDecision,
} from '../../../engines/arm/arm-pain-feedback.engine';
import { ArmBadge, ArmNotice } from './arm-ui-states';

const PAIN_TIMING_OPTIONS: Array<{ id: ArmPainTiming; ru: string; en: string }> = [
  { id: 'before', ru: 'До тренировки', en: 'Before training' },
  { id: 'during', ru: 'Во время', en: 'During training' },
  { id: 'morning', ru: 'Утром', en: 'Morning' },
];

const PAIN_REGION_OPTIONS: Array<{ id: ArmPainRegion; ru: string; en: string }> = [
  { id: 'elbow', ru: 'Локоть', en: 'Elbow' },
  { id: 'wrist', ru: 'Запястье', en: 'Wrist' },
  { id: 'shoulder', ru: 'Плечо', en: 'Shoulder' },
];

/** Пары «RU-строка движка → EN»: ES берёт точный ключ словаря, без рискованного шаблонного матчинга. */
function pickEngine(locale: ArmLang, ru: string, en: string): string {
  if (locale === 'ru') return ru;
  if (locale === 'en') return en;
  const direct = ARM_ES[ru];
  if (direct != null) return direct;
  return ARM_ES[ru.replace(/\s+/g, ' ').trim()] ?? en;
}

/** EN-текст строк тренда `armCheckinTrend` (RU-строки приходят из движка; RU-дефолт не меняется). */
function checkinTrendNoteEn(note: string): string {
  if (note === 'Чек-инов нет — сохраните первую неделю.') return 'No check-ins yet — save the first week.';
  let m = /^Вес стоит \((.+?) кг при цели (.+?)\): −0\.1…−0\.7%\/нед для сгонки\.$/.exec(note);
  if (m) return `Weight is stuck (${m[1]} kg vs target ${m[2]}): −0.1…−0.7%/wk for a weight cut.`;
  m = /^Вес растёт \(([+-]?[\d.]+) кг\): до старта нужен дефицит, не профицит\.$/.exec(note);
  if (m) return `Weight is rising (${m[1]} kg): a deficit is needed before the meet, not a surplus.`;
  m = /^Темп −(-?[\d.]+)%\/нед быстрее 0\.75% — риск силы и сухожилий, добавьте ккал\.$/.exec(note);
  if (m)
    return `Rate −${m[1].replace(/^-/, '')}%/wk is faster than 0.75% — risk to strength and tendons, add calories.`;
  m = /^Сгонка ([−-]?[\d.]+)%\/нед — в целевом коридоре\.$/.exec(note);
  if (m) return `Cut ${m[1]}%/wk — within the target range.`;
  m = /^Вес меняется ([−-]?[\d.]+)%\/нед — быстрее 0\.9%\/нед, проверьте питание\/воду\.$/.exec(note);
  if (m) return `Weight is changing ${m[1]}%/wk — faster than 0.9%/wk, check nutrition/water.`;
  m = /^Вес ([+-]?[\d.]+) кг за (\d+) нед — ровный тренд\.$/.exec(note);
  if (m) return `Weight ${m[1]} kg over ${m[2]} wk — steady trend.`;
  m = /^⛔ Боль локтя ([\d.]+)\/10 две недели — разгрузка и контроль \(PMM\)\.$/.exec(note);
  if (m) return `⛔ Elbow pain ${m[1]}/10 for two weeks — deload and monitor (PMM).`;
  m = /^Боль локтя ([\d.]+)\/10 — одна неделя ≥4, для сигнала разгрузки нужна вторая\.$/.exec(note);
  if (m) return `Elbow pain ${m[1]}/10 — one week ≥4, a second week is needed for the deload signal.`;
  m = /^Боль локтя ([\d.]+)\/10 — контроль в норме\.$/.exec(note);
  if (m) return `Elbow pain ${m[1]}/10 — control is normal.`;
  m = /^Энергия ([\d.]+)\/10 — проверьте сон\/ккал, объём под контроль\.$/.exec(note);
  if (m) return `Energy ${m[1]}/10 — check sleep/calories, keep volume in check.`;
  return /[А-Яа-яЁё]/.test(note) ? 'Check-in trend updated — review the recent check-ins.' : note;
}

/**
 * Компактная карточка еженедельного чек-ина и готовности в ARM v2.
 * Данные сразу питают Closed-Loop и контроль боли локтей/кисти/плеча: когда/где
 * болит, красные флаги и замкнутый контур решения (наблюдать / снизить объём /
 * стоп к врачу). Без raw hex и запрещённых APK API; это не диагноз.
 */
export function ArmCheckinCard(props: { week?: number; onSaved?: () => void; onToast?: (msg: string) => void }) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const decisionLabel = (a: ArmPainDecision['action']) =>
    pickEngine(locale, armPainDecisionLabel(a, 'ru'), armPainDecisionLabel(a, 'en'));
  const week = Math.max(1, Number(props.week) || 1);
  const [energy, setEnergy] = useState(7);
  const [elbowPain, setElbowPain] = useState(0);
  const [sleepHours, setSleepHours] = useState('7.5');
  const [weightKg, setWeightKg] = useState('');
  const [painTiming, setPainTiming] = useState<ArmPainTiming | null>(null);
  const [painRegion, setPainRegion] = useState<ArmPainRegion | null>(null);
  const [redFlags, setRedFlags] = useState<ArmPainRedFlagId[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [entries, setEntries] = useState(() => {
    try {
      return loadArmCheckins();
    } catch {
      return [];
    }
  });
  const [decisions, setDecisions] = useState<ArmPainDecision[]>(() => {
    try {
      return loadArmPainDecisions();
    } catch {
      return [];
    }
  });
  const consent = armConsentGranted();
  const trend = useMemo(() => {
    try {
      return armCheckinTrend(entries);
    } catch {
      return null;
    }
  }, [entries]);

  const persistedEval = useMemo(() => {
    try {
      return evaluateArmPainClosedLoop(entries);
    } catch {
      return null;
    }
  }, [entries]);

  // Превью красного флага из формы — стоп-панель до сохранения чек-ина.
  const evaluation = useMemo(() => {
    if (!persistedEval) return null;
    if (!redFlags.length) return persistedEval;
    try {
      const preview = evaluateArmPainClosedLoop([
        {
          id: 'arm-ci-preview',
          week,
          dateIso: localIsoDate(),
          ...(painTiming ? { painTiming } : {}),
          ...(painRegion ? { painRegion } : {}),
          redFlags,
        },
      ]);
      return {
        ...preview,
        painAvgLast2: persistedEval.painAvgLast2 ?? preview.painAvgLast2,
        redFlags: Array.from(new Set([...preview.redFlags, ...persistedEval.redFlags])),
      };
    } catch {
      return persistedEval;
    }
  }, [persistedEval, redFlags, painTiming, painRegion, week]);

  const latestDecision = useMemo(() => latestArmPainDecision(decisions), [decisions]);
  const weekDecision = useMemo(() => latestArmPainDecision(decisions, week), [decisions, week]);
  const shouldPrompt = evaluation
    ? shouldPromptArmPainDecision(evaluation, weekDecision ?? latestDecision, week)
    : false;

  const toggleRedFlag = (id: ArmPainRedFlagId) => {
    setRedFlags((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const submit = () => {
    if (!consent) {
      setMsg(
        t(
          'Включите согласие на health-данные в Арм-диагностике, чтобы сохранять чек-ины.',
          'Enable health-data consent in Arm Diagnostics to save check-ins.',
        ),
      );
      return;
    }
    const sl = sleepHours.trim() ? Number(sleepHours.replace(',', '.')) : undefined;
    const wt = weightKg.trim() ? Number(weightKg.replace(',', '.')) : undefined;
    if (sl != null && (!Number.isFinite(sl) || sl < 0 || sl > 16)) {
      setMsg(t('Сон должен быть числом 0–16 ч — проверьте поле.', 'Sleep must be 0–16 h — check the field.'));
      return;
    }
    if (wt != null && (!Number.isFinite(wt) || wt < 20 || wt > 300)) {
      setMsg(t('Вес должен быть числом 20–300 кг — проверьте поле.', 'Weight must be 20–300 kg — check the field.'));
      return;
    }
    const saved = saveArmCheckin({
      id: `arm-ci-${Date.now()}`,
      week,
      dateIso: localIsoDate(),
      energy010: Math.max(0, Math.min(10, energy)),
      elbowPain010: Math.max(0, Math.min(10, elbowPain)),
      ...(sl != null ? { sleepHours: sl } : {}),
      ...(wt != null ? { weightKg: wt } : {}),
      ...(painTiming ? { painTiming } : {}),
      ...(painRegion ? { painRegion } : {}),
      ...(redFlags.length ? { redFlags } : {}),
    });
    if (saved.length > 0) {
      setEntries(saved);
      const redFlagNames = redFlags
        .map((id) => {
          const flag = ARM_PAIN_RED_FLAGS.find((f) => f.id === id);
          return flag ? pickEngine(locale, flag.labelRu, flag.labelEn) : id;
        })
        .join(', ');
      const redFlagNote = redFlags.length
        ? t(
            ` Красные флаги: ${redFlagNames} — стоп-нагрузка и к врачу; это не диагноз.`,
            ` Red flags: ${redFlagNames} — stop loading and see a doctor; not a diagnosis.`,
          )
        : '';
      const m = t(
        `Чек-ин сохранён (нед ${props.week || 1}): энергия ${energy}/10, боль локтя ${elbowPain}/10.${redFlagNote}`,
        `Check-in saved (week ${props.week || 1}): energy ${energy}/10, elbow pain ${elbowPain}/10.${redFlagNote}`,
      );
      setMsg(m);
      props.onToast?.(m);
      props.onSaved?.();
    } else {
      setMsg(
        t(
          'Не удалось сохранить чек-ин (проверьте согласие/Storage).',
          'Could not save the check-in (check consent/Storage).',
        ),
      );
    }
  };

  const decide = (action: ArmPainDecision['action']) => {
    if (!consent) {
      const m = t(
        'Включите согласие на health-данные в Арм-диагностике, чтобы сохранять решения.',
        'Enable health-data consent in Arm Diagnostics to save decisions.',
      );
      setMsg(m);
      props.onToast?.(m);
      return;
    }
    if (!evaluation) return;
    const saved = saveArmPainDecision({
      id: `arm-pd-${Date.now()}`,
      week,
      dateIso: localIsoDate(),
      action,
      painAvgLast2: evaluation.painAvgLast2,
      redFlags: evaluation.redFlags,
      ...(evaluation.action === 'stop_and_doctor'
        ? { note: t('Стоп-нагрузка, к врачу', 'Stop loading, see a doctor') }
        : {}),
    });
    if (saved.length > 0) {
      setDecisions(saved);
      const label = decisionLabel(action);
      const m =
        evaluation.action === 'stop_and_doctor' && action === 'decline'
          ? t(
              'Стоп-нагрузка подтверждена: к врачу; это не диагноз.',
              'Stop loading acknowledged: see a doctor; not a diagnosis.',
            )
          : t(`Решение сохранено: ${label}.`, `Decision saved: ${label}.`);
      setMsg(m);
      props.onToast?.(m);
      props.onSaved?.();
    } else {
      setMsg(
        t(
          'Не удалось сохранить решение (проверьте согласие/Storage).',
          'Could not save decision (check consent/Storage).',
        ),
      );
    }
  };

  const remove = (id: string) => {
    try {
      const next = removeArmCheckin(id);
      if (next) {
        setEntries(next);
      } else {
        const m = t(
          'Не удалось удалить чек-ин (нет согласия или Storage недоступен).',
          'Could not delete the check-in (no consent or Storage unavailable).',
        );
        setMsg(m);
        props.onToast?.(m);
      }
    } catch {
      setMsg(t('Не удалось удалить чек-ин (ошибка Storage).', 'Could not delete the check-in (Storage error).'));
    }
  };

  return (
    <div className="av2-card" data-arm="v2-checkin-card">
      <div className="av2-row av2-row-between">
        <h3 className="av2-card-title" style={{ margin: 0 }}>
          {t(`Чек-ин готовности · нед ${props.week || 1}`, `Readiness check-in · wk ${props.week || 1}`)}
        </h3>
        <span className="av2-sub">
          {t('Записей', 'Records')}: {entries.length}
        </span>
      </div>
      <p className="av2-sub">
        {t(
          'Кормит замкнутый цикл и предупреждения по связкам. Боль локтя ≥4 две недели подряд — сигнал разгрузки.',
          'Feeds the closed loop and tendon warnings. Elbow pain ≥4 for two weeks in a row is a deload signal.',
        )}
      </p>
      {trend && entries.length > 0 ? (
        <div className="av2-summary-card" data-arm="checkin-trend" style={{ marginTop: 8 }}>
          <div className="av2-summary-title">{t('Тренд по чек-инам', 'Check-in trend')}</div>
          {trend.notes.map((n, i) => (
            <div key={i} className="av2-hint">
              {pickEngine(locale, n, checkinTrendNoteEn(n))}
            </div>
          ))}
        </div>
      ) : null}
      <div className="av2-stack" style={{ marginTop: 8 }}>
        <div className="av2-field">
          <span className="av2-label">{t(`Энергия (0–10): ${energy}`, `Energy (0–10): ${energy}`)}</span>
          <div className="av2-row">
            {[2, 4, 6, 7, 8, 9, 10].map((v) => (
              <button
                key={v}
                type="button"
                className="av2-chip"
                aria-pressed={energy === v}
                onClick={() => setEnergy(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div className="av2-field">
          <span className="av2-label">
            {t(`Боль локтя / связок (0–10): ${elbowPain}`, `Elbow / tendon pain (0–10): ${elbowPain}`)}
          </span>
          <div className="av2-row">
            {[0, 1, 2, 3, 4, 6, 8].map((v) => (
              <button
                key={v}
                type="button"
                className="av2-chip"
                aria-pressed={elbowPain === v}
                onClick={() => setElbowPain(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div className="av2-field">
          <span className="av2-label">{t('Когда болит', 'When it hurts')}</span>
          <div className="av2-row" role="group" aria-label={t('Когда болит', 'When it hurts')}>
            {PAIN_TIMING_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="av2-chip"
                aria-pressed={painTiming === opt.id}
                onClick={() => setPainTiming((cur) => (cur === opt.id ? null : opt.id))}
              >
                {t(opt.ru, opt.en)}
              </button>
            ))}
          </div>
        </div>
        <div className="av2-field">
          <span className="av2-label">{t('Где болит', 'Where it hurts')}</span>
          <div className="av2-row" role="group" aria-label={t('Где болит', 'Where it hurts')}>
            {PAIN_REGION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="av2-chip"
                aria-pressed={painRegion === opt.id}
                onClick={() => setPainRegion((cur) => (cur === opt.id ? null : opt.id))}
              >
                {t(opt.ru, opt.en)}
              </button>
            ))}
          </div>
        </div>
        <div className="av2-field">
          <span className="av2-label">{t('Красные флаги (стоп-нагрузка)', 'Red flags (stop loading)')}</span>
          <div className="av2-row" role="group" aria-label={t('Красные флаги', 'Red flags')}>
            {ARM_PAIN_RED_FLAGS.map((flag) => (
              <button
                key={flag.id}
                type="button"
                className="av2-chip"
                aria-pressed={redFlags.includes(flag.id)}
                title={pickEngine(locale, flag.actionRu, flag.actionEn)}
                onClick={() => toggleRedFlag(flag.id)}
              >
                {pickEngine(locale, flag.labelRu, flag.labelEn)}
              </button>
            ))}
          </div>
          {redFlags.length > 0 ? (
            <div className="av2-hint" role="status">
              {t(
                'Стоп-нагрузка: уберите провоцирующее движение и обратитесь к врачу; это не диагноз.',
                'Stop loading: remove the provoking movement and see a doctor; this is not a diagnosis.',
              )}
            </div>
          ) : null}
        </div>
        <div className="av2-grid2">
          <label className="av2-field">
            <span className="av2-label">{t('Сон, ч', 'Sleep, h')}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={sleepHours}
              onChange={(e) => setSleepHours(e.target.value)}
              aria-label={t('Сон часов', 'Sleep hours')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Вес тела, кг', 'Body weight, kg')}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder={t('необязательно', 'optional')}
              aria-label={t('Вес тела чек-ин', 'Check-in body weight')}
            />
          </label>
        </div>
        <div className="av2-row">
          <button type="button" className="av2-btn av2-btn-primary" onClick={submit}>
            {t('Сохранить чек-ин', 'Save check-in')}
          </button>
        </div>
        {msg ? <ArmNotice tone={consent ? 'ok' : 'warn'}>{msg}</ArmNotice> : null}
        {evaluation ? (
          <div data-arm="pain-closed-loop" data-severity={evaluation.severity}>
            <ArmNotice
              tone={
                evaluation.severity === 'stop'
                  ? 'danger'
                  : evaluation.severity === 'warn'
                    ? 'warn'
                    : evaluation.severity === 'caution'
                      ? 'warn'
                      : 'info'
              }
            >
              <div className="av2-row av2-row-between">
                <strong data-arm="pain-title">{pickEngine(locale, evaluation.titleRu, evaluation.titleEn)}</strong>
                {evaluation.required ? (
                  <ArmBadge tone={evaluation.severity === 'stop' ? 'danger' : 'warn'}>
                    {t('Нужно решение', 'Decision needed')}
                  </ArmBadge>
                ) : null}
              </div>
              <p className="av2-sub" style={{ marginTop: 6 }}>
                {pickEngine(locale, evaluation.bodyRu, evaluation.bodyEn)}
              </p>
              <ul className="av2-list" data-arm="pain-why">
                {evaluation.whyLinesRu.map((line, i) => (
                  <li key={i} className="av2-hint">
                    {pickEngine(locale, line, evaluation.whyLinesEn[i] || line)}
                  </li>
                ))}
              </ul>
              {weekDecision ? (
                <div className="av2-summary-card" data-arm="pain-decision-saved">
                  <span className="av2-hint">
                    {t('Ваш выбор: ', 'Your choice: ')}
                    {evaluation.action === 'stop_and_doctor' && weekDecision.action === 'decline'
                      ? t('Понятно, к врачу (сохранено)', 'Understood, see a doctor (saved)')
                      : `${decisionLabel(weekDecision.action)} (${t('сохранено', 'saved')})`}
                  </span>
                </div>
              ) : null}
              {shouldPrompt && evaluation.options.length > 0 ? (
                <div className="av2-row" data-arm="pain-actions" style={{ marginTop: 8 }}>
                  {evaluation.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={
                        evaluation.severity === 'stop'
                          ? 'av2-btn av2-btn-danger'
                          : opt.id === 'decline'
                            ? 'av2-btn av2-btn-ghost'
                            : 'av2-btn av2-btn-primary'
                      }
                      onClick={() => decide(opt.id)}
                    >
                      {pickEngine(locale, opt.labelRu, opt.labelEn)}
                    </button>
                  ))}
                </div>
              ) : null}
              <details data-arm="pain-sources" style={{ marginTop: 8 }}>
                <summary className="av2-hint">{t('Источники и ограничения', 'Sources and limitations')}</summary>
                <ul className="av2-list">
                  {ARM_PAIN_CLOSED_LOOP_SOURCES.map((s) => (
                    <li key={s.id} className="av2-hint">
                      <strong>{pickEngine(locale, s.citation, s.citationEn || s.citation)}</strong> —{' '}
                      {pickEngine(locale, s.note, s.noteEn)}
                    </li>
                  ))}
                </ul>
                <p className="av2-hint" style={{ marginBottom: 0 }}>
                  {pickEngine(
                    locale,
                    ARM_PAIN_CLOSED_LOOP_DISCLAIMER,
                    'Not a diagnosis or treatment: with persistent pain for 2–3 weeks or red flags, stop loading and see a doctor.',
                  )}
                </p>
              </details>
            </ArmNotice>
          </div>
        ) : null}
        {entries.length > 0 ? (
          <div data-arm="checkin-history">
            <span className="av2-label">{t('Последние чек-ины', 'Recent check-ins')}</span>
            <div className="av2-stack" style={{ marginTop: 4 }}>
              {entries.slice(0, 5).map((c) => {
                const deleteLabel = t('Удалить чек-ин недели', 'Delete check-in for week');
                const sleepWord = t('сон', 'sleep');
                const hourWord = t('ч', 'h');
                const weightWord = t('вес', 'weight');
                const kgWord = t('кг', 'kg');
                return (
                  <div key={c.id} className="av2-row av2-row-between" data-arm="checkin-row">
                    <span className="av2-hint">
                      {t('Нед', 'Wk')} {c.week} · {c.dateIso || '—'} · {t('энергия', 'energy')}{' '}
                      {typeof c.energy010 === 'number' ? c.energy010 : '—'}/10 · {t('боль локтя', 'elbow pain')}{' '}
                      {typeof c.elbowPain010 === 'number' ? c.elbowPain010 : '—'}/10
                      {typeof c.sleepHours === 'number' ? ` · ${sleepWord} ${c.sleepHours} ${hourWord}` : ''}
                      {typeof c.weightKg === 'number' ? ` · ${weightWord} ${c.weightKg} ${kgWord}` : ''}
                    </span>
                    <button
                      type="button"
                      className="av2-btn av2-btn-ghost"
                      aria-label={`${deleteLabel} ${c.week}`}
                      onClick={() => remove(c.id)}
                    >
                      {t('Удалить', 'Delete')}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
