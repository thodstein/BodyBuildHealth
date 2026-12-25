import React, { useMemo, useState } from 'react';
import {
  buildArmAnnualCsv,
  buildArmAnnualIcs,
  buildArmAnnualTimeline,
  type ArmAnnualPeakInput,
} from '../../../engines/arm/arm-annual-model';
import { saveCsvApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { ArmBadge, ArmNotice } from './arm-ui-states';
import { ARM_PHASE_RU, armRu } from './arm-labels-ru';
import { formatArmIsoDateRu } from '../../../engines/arm/arm-plan-progress';

export function ArmAnnualTimelineV2(props: {
  initialWeeks?: number;
  initialStartDate?: string;
  initialPeaks?: ArmAnnualPeakInput[];
  onApplyPeaks?: (peaks: ArmAnnualPeakInput[], weeks: number, startDate?: string) => void;
}) {
  const [weeksText, setWeeksText] = useState<string>(String(props.initialWeeks || 16));
  const weeks = Math.max(4, Math.min(52, Math.round(Number(weeksText) || 16)));
  const [startDate, setStartDate] = useState<string>(props.initialStartDate || '');
  const [peakText, setPeakText] = useState<string>(() => {
    if (Array.isArray(props.initialPeaks) && props.initialPeaks.length > 0) {
      return props.initialPeaks
        .map((p) => `${p.week}:${p.priority || 'B'}:${p.name || `Старт (нед ${p.week})`}`)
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
      out.push({ week, priority, name: name.join(':').trim() || `Старт (нед ${week})` });
    }
    return { peaks: out, invalidLines: bad };
  }, [peakText]);
  const model = useMemo(
    () => buildArmAnnualTimeline({ weeks, startDate: startDate || undefined, peaks }),
    [weeks, startDate, peaks],
  );
  const exportCsv = async () => {
    try {
      const out = await saveCsvApk(`arm-annual-${weeks}w.csv`, buildArmAnnualCsv(model));
      setExportMsg(`CSV года: ${shareOutcomeLabel(out)}.`);
    } catch (e: any) {
      setExportMsg(`Ошибка экспорта CSV: ${String(e?.message || e)}`);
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
      setExportMsg(
        hasDatedEvents
          ? `Календарь ICS: ${shareOutcomeLabel(out)}.`
          : 'Календарь ICS сохранён без событий: укажите дату старта (YYYY-MM-DD), чтобы появились даты пиков/блоков.',
      );
    } catch (e: any) {
      setExportMsg(`Ошибка экспорта ICS: ${String(e?.message || e)}`);
    }
  };
  return (
    <div data-arm="v2-annual">
      <div className="av2-card">
        <h3 className="av2-card-title">Годовой план и мультипик</h3>
        <div className="av2-grid2">
          <label className="av2-field">
            <span className="av2-label">Недель в году (4–52)</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={weeksText}
              onChange={(e) => setWeeksText(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
              onBlur={() => setWeeksText(String(weeks))}
              aria-label="Недель в году"
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Дата старта</span>
            <input
              className="av2-input"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value.trim())}
              aria-label="Дата старта года"
            />
            <span className="av2-hint">Необязательно; нужна для дат пиков и блоков в календаре.</span>
          </label>
        </div>
        <label className="av2-field" style={{ marginTop: 12 }}>
          <span className="av2-label">Пики: неделя:приоритет(A/B/C):название (по строке)</span>
          <textarea
            className="av2-textarea"
            value={peakText}
            onChange={(e) => setPeakText(e.target.value)}
            aria-label="Пики года"
            placeholder={'8:A:Главный старт\n16:B:Второй старт'}
          />
          <span className="av2-hint">
            Пусто — пиков нет, только блоки. Пример: 8:A:Чемпионат мира (нед 8, приоритет A).
          </span>
        </label>
      </div>
      {invalidLines.length ? (
        <ArmNotice tone="warn">
          Пропущено строк ({invalidLines.length}): {invalidLines.slice(0, 3).join(' · ')} — нужен формат
          неделя:приоритет:название.
        </ArmNotice>
      ) : null}
      {model.warnings.length ? <ArmNotice tone="warn">{model.warnings.join(' · ')}</ArmNotice> : null}
      <div className="av2-card">
        <h3 className="av2-card-title">Таймлайн</h3>
        <div className="av2-weeks" role="list" aria-label="Недели годового плана">
          {model.weeks.map((w) => (
            <div
              key={w.week}
              role="listitem"
              className="av2-week-btn"
              title={`Н${w.week}: ${armRu(ARM_PHASE_RU, w.phase)}${w.dateIso ? ` · ${formatArmIsoDateRu(w.dateIso)}` : ''}${w.peak ? ` · пик ${w.peak.name}` : ''}`}
              style={{ cursor: 'default' }}
            >
              <span>Н{w.week}</span>
              <span>
                {w.phase === 'accumulation'
                  ? 'база'
                  : w.phase === 'intensification'
                    ? 'интенс'
                    : w.phase === 'deload'
                      ? 'делод'
                      : w.phase === 'peaking'
                        ? 'пик'
                        : 'восст'}
              </span>
              {w.peak ? <span>🏁{w.peak.priority}</span> : null}
            </div>
          ))}
        </div>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <ArmBadge tone="ok">база</ArmBadge>
          <ArmBadge tone="info">интенсификация</ArmBadge>
          <ArmBadge tone="warn">делод/тейпер</ArmBadge>
          <ArmBadge tone="danger">пик</ArmBadge>
        </div>
      </div>
      <div className="av2-card">
        <h3 className="av2-card-title">Блоки</h3>
        <ul>
          {model.blocks.map((b) => (
            <li key={b.id}>
              <strong>{b.title}</strong> · {b.weeks} нед · {armRu(ARM_PHASE_RU, b.phase)} · {b.focus}
            </li>
          ))}
        </ul>
        {model.peaks.length ? (
          <ul>
            {model.peaks.map((p) => (
              <li key={`${p.week}-${p.priority}`}>
                Пик «{p.name}» — неделя {p.week}, приоритет {p.priority}
                {p.dateIso ? `, дата ${p.dateIso}` : ''}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="av2-sub">{model.rationale.join(' ')}</p>
        {exportMsg ? <ArmNotice>{exportMsg}</ArmNotice> : null}
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button type="button" className="av2-btn" onClick={() => void exportCsv()}>
            CSV года
          </button>
          <button type="button" className="av2-btn" onClick={() => void exportIcs()}>
            Календарь ICS
          </button>
          {props.onApplyPeaks ? (
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              onClick={() => props.onApplyPeaks?.(peaks, weeks, startDate || undefined)}
            >
              Применить пики к плану
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
