import React, { useMemo, useState } from 'react';
import {
  buildArmAnnualCsv,
  buildArmAnnualIcs,
  buildArmAnnualTimeline,
  type ArmAnnualPeakInput,
} from '../../../engines/arm/arm-annual-model';
import { saveCsvApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { armL, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { ArmBadge, ArmNotice } from './arm-ui-states';
import { ARM_PHASE_RU, armRu } from './arm-labels-ru';
import { formatArmIsoDateRu } from '../../../engines/arm/arm-plan-progress';
import { ArmCompetitionCalendarPanel } from './arm-competition-calendar-panel';

function annualPhaseShort(phase: unknown, t: (ru: string, en: string) => string): string {
  switch (String(phase || '')) {
    case 'accumulation':
      return t('база', 'base');
    case 'intensification':
      return t('интенс', 'intense');
    case 'deload':
      return t('делод', 'deload');
    case 'peaking':
      return t('пик', 'peak');
    default:
      return t('восст', 'recovery');
  }
}

/** EN-текст предупреждений годового таймлайна (RU-строки приходят из движка). */
function annualWarningText(warning: string, locale: ArmLang): string {
  if (locale === 'ru') return warning;
  let enText = warning;
  const clamped = /^Пик «(.*)»: неделя (\d+) вне 1–(\d+) — приведена к (\d+)\.$/.exec(warning);
  if (clamped)
    enText = `Peak "${clamped[1] || clamped[2]}": week ${clamped[2]} outside 1–${clamped[3]} — clamped to ${clamped[4]}.`;
  else {
    const priority = /^Пик «(.*)»: приоритет «(.*)» не A\/B\/C — принят B\.$/.exec(warning);
    if (priority) enText = `Peak "${priority[1]}": priority "${priority[2]}" is not A/B/C — set to B.`;
    else {
      const taper = /^Пик «(.*)»: окно тейпера \((\d+) нед\) выходит за старт плана — усечено\.$/.exec(warning);
      if (taper) enText = `Peak "${taper[1]}": taper window (${taper[2]} weeks) crosses the plan start — trimmed.`;
      else if (warning.startsWith('Дата старта некорректна')) {
        enText = 'Start date is invalid (YYYY-MM-DD required) — dates were not calculated.';
      }
    }
  }
  return locale === 'en' ? enText : armPick(locale, warning, enText);
}

export function ArmAnnualTimelineV2(props: {
  initialWeeks?: number;
  initialStartDate?: string;
  initialPeaks?: ArmAnnualPeakInput[];
  onApplyPeaks?: (peaks: ArmAnnualPeakInput[], weeks: number, startDate?: string) => void;
}) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const [weeksText, setWeeksText] = useState<string>(String(props.initialWeeks || 16));
  const weeks = Math.max(4, Math.min(52, Math.round(Number(weeksText) || 16)));
  const [startDate, setStartDate] = useState<string>(props.initialStartDate || '');
  const [peakText, setPeakText] = useState<string>(() => {
    if (Array.isArray(props.initialPeaks) && props.initialPeaks.length > 0) {
      return props.initialPeaks
        .map((p) => `${p.week}:${p.priority || 'B'}:${p.name || t(`Старт (нед ${p.week})`, `Meet (week ${p.week})`)}`)
        .join('\n');
    }
    return '';
  });
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const { peaks, invalidLines } = useMemo<{ peaks: ArmAnnualPeakInput[]; invalidLines: string[] }>(() => {
    const out: ArmAnnualPeakInput[] = [];
    const bad: string[] = [];
    for (const rawLine of peakText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const [w, pr, ...name] = line.split(':');
      const week = Number(w);
      if (!Number.isFinite(week) || week <= 0 || !pr) {
        bad.push(line);
        continue;
      }
      const priority = pr === 'A' || pr === 'B' || pr === 'C' ? pr : 'B';
      out.push({
        week,
        priority,
        name: name.join(':').trim() || t(`Старт (нед ${week})`, `Meet (week ${week})`),
      });
    }
    return { peaks: out, invalidLines: bad };
  }, [peakText, locale]);
  const model = useMemo(
    () => buildArmAnnualTimeline({ weeks, startDate: startDate || undefined, peaks }),
    [weeks, startDate, peaks],
  );
  const exportCsv = async () => {
    try {
      const out = await saveCsvApk(`arm-annual-${weeks}w.csv`, buildArmAnnualCsv(model));
      const outcome = armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'));
      setExportMsg(t(`CSV года: ${outcome}.`, `Annual CSV: ${outcome}.`));
    } catch (e: any) {
      setExportMsg(
        t(`Ошибка экспорта CSV: ${String(e?.message || e)}`, `CSV export error: ${String(e?.message || e)}`),
      );
    }
  };
  const exportIcs = async () => {
    try {
      const out = await saveTextFileApk(
        `arm-annual-${weeks}w.ics`,
        buildArmAnnualIcs(model),
        'text/calendar;charset=utf-8',
      );
      const hasDatedEvents =
        model.weeks.some((w) => !!w.dateIso) && (model.peaks.length > 0 || model.blocks.length > 0);
      const outcome = armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'));
      setExportMsg(
        hasDatedEvents
          ? t(`Календарь ICS: ${outcome}.`, `ICS calendar: ${outcome}.`)
          : t(
              'Календарь ICS сохранён без событий: укажите дату старта (YYYY-MM-DD), чтобы появились даты пиков/блоков.',
              'ICS calendar saved without events: enter a start date (YYYY-MM-DD) so peak/block dates appear.',
            ),
      );
    } catch (e: any) {
      setExportMsg(
        t(`Ошибка экспорта ICS: ${String(e?.message || e)}`, `ICS export error: ${String(e?.message || e)}`),
      );
    }
  };
  return (
    <div data-arm="v2-annual">
      <div className="av2-card">
        <h3 className="av2-card-title">{t('Годовой план и мультипик', 'Annual plan and multi-peak')}</h3>
        <div className="av2-grid2">
          <label className="av2-field">
            <span className="av2-label">{t('Недель в году (4–52)', 'Weeks in the year (4–52)')}</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={weeksText}
              onChange={(e) => setWeeksText(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
              onBlur={() => setWeeksText(String(weeks))}
              aria-label={t('Недель в году', 'Weeks in the year')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Дата старта', 'Start date')}</span>
            <input
              className="av2-input"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value.trim())}
              aria-label={t('Дата старта года', 'Year start date')}
            />
            <span className="av2-hint">
              {t(
                'Необязательно; нужна для дат пиков и блоков в календаре.',
                'Optional; needed for peak and block dates in the calendar.',
              )}
            </span>
          </label>
        </div>
        <label className="av2-field" style={{ marginTop: 12 }}>
          <span className="av2-label">
            {t('Пики: неделя:приоритет(A/B/C):название (по строке)', 'Peaks: week:priority(A/B/C):name (one per line)')}
          </span>
          <textarea
            className="av2-textarea"
            value={peakText}
            onChange={(e) => setPeakText(e.target.value)}
            aria-label={t('Пики года', 'Year peaks')}
            placeholder={t('8:A:Главный старт\n16:B:Второй старт', '8:A:Main meet\n16:B:Second meet')}
          />
          <span className="av2-hint">
            {t(
              'Пусто — пиков нет, только блоки. Пример: 8:A:Чемпионат мира (нед 8, приоритет A).',
              'Empty — no peaks, blocks only. Example: 8:A:World Championships (week 8, priority A).',
            )}
          </span>
        </label>
      </div>
      {invalidLines.length ? (
        <ArmNotice tone="warn">
          {t(
            `Пропущено строк (${invalidLines.length}): ${invalidLines.slice(0, 3).join(' · ')} — нужен формат неделя:приоритет:название.`,
            `Skipped lines (${invalidLines.length}): ${invalidLines.slice(0, 3).join(' · ')} — expected week:priority:name.`,
          )}
        </ArmNotice>
      ) : null}
      {model.warnings.length ? (
        <ArmNotice tone="warn">
          {model.warnings
            .map((w, i) =>
              locale === 'ru' ? w : armPick(locale, w, model.warningsEn?.[i] || annualWarningText(w, 'en')),
            )
            .join(' · ')}
        </ArmNotice>
      ) : null}
      <div className="av2-card">
        <h3 className="av2-card-title">{t('Таймлайн', 'Timeline')}</h3>
        <div className="av2-weeks" role="list" aria-label={t('Недели годового плана', 'Annual plan weeks')}>
          {model.weeks.map((w) => {
            const weekLabel = t(`Н${w.week}`, `W${w.week}`);
            const dateLabel = w.dateIso ? (locale === 'ru' ? formatArmIsoDateRu(w.dateIso) : w.dateIso) : '';
            return (
              <div
                key={w.week}
                role="listitem"
                className="av2-week-btn"
                title={`${weekLabel}: ${armL(armRu(ARM_PHASE_RU, w.phase))}${dateLabel ? ` · ${dateLabel}` : ''}${w.peak ? ` · ${t('пик', 'peak')} ${w.peak.name}` : ''}`}
                style={{ cursor: 'default' }}
              >
                <span>{weekLabel}</span>
                <span>{annualPhaseShort(w.phase, t)}</span>
                {w.peak ? <span>🏁{w.peak.priority}</span> : null}
              </div>
            );
          })}
        </div>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <ArmBadge tone="ok">{t('база', 'base')}</ArmBadge>
          <ArmBadge tone="info">{t('интенсификация', 'intensification')}</ArmBadge>
          <ArmBadge tone="warn">{t('делод/тейпер', 'deload/taper')}</ArmBadge>
          <ArmBadge tone="danger">{t('пик', 'peak')}</ArmBadge>
        </div>
      </div>
      <div className="av2-card">
        <h3 className="av2-card-title">{t('Блоки', 'Blocks')}</h3>
        <ul>
          {model.blocks.map((b) => (
            <li key={b.id}>
              <strong>{locale === 'ru' ? b.title : armPick(locale, b.title, b.titleEn || b.title)}</strong> · {b.weeks}{' '}
              {t('нед', 'wk')} · {armL(armRu(ARM_PHASE_RU, b.phase))} ·{' '}
              {locale === 'ru' ? b.focus : armPick(locale, b.focus, b.focusEn || b.focus)}
            </li>
          ))}
        </ul>
        {model.peaks.length ? (
          <ul>
            {model.peaks.map((p) => (
              <li key={`${p.week}-${p.priority}`}>
                {t(
                  `Пик «${p.name}» — неделя ${p.week}, приоритет ${p.priority}${p.dateIso ? `, дата ${p.dateIso}` : ''}`,
                  `Peak "${p.name}" — week ${p.week}, priority ${p.priority}${p.dateIso ? `, date ${p.dateIso}` : ''}`,
                )}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="av2-sub">
          {(locale !== 'ru' && model.rationaleEn?.length ? model.rationaleEn : model.rationale).join(' ')}
        </p>
        {exportMsg ? <ArmNotice>{exportMsg}</ArmNotice> : null}
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button type="button" className="av2-btn" onClick={() => void exportCsv()}>
            {t('CSV года', 'Annual CSV')}
          </button>
          <button type="button" className="av2-btn" onClick={() => void exportIcs()}>
            {t('Календарь ICS', 'ICS calendar')}
          </button>
          {props.onApplyPeaks ? (
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              onClick={() => props.onApplyPeaks?.(peaks, weeks, startDate || undefined)}
            >
              {t('Применить пики к плану', 'Apply peaks to plan')}
            </button>
          ) : null}
        </div>
      </div>
      <ArmCompetitionCalendarPanel initialFromIso={startDate || undefined} />
    </div>
  );
}
