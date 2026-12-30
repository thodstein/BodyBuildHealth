/** StudioOplCard.tsx — карточка «OpenPowerlifting: история DOTS» студии нагрузки.
 * Офлайн-первый просмотр кэша соревнований (`he_opl_history` / `he_opl_name` —
 * те же ключи, что у PLToolsCard) и загрузка истории по кнопке (сеть только по
 * клику). Направление «Тренировочный журнал мастера»: примитивы StudioKit,
 * классы `.tstudio-opl-*`, токены темы, 44px-цели, без нативных select.
 */
import React, { useId, useMemo, useState } from 'react';
import { ruCount, RU_STARTS } from '../../../engines/ru-plural';
import { fetchOPLHistory, oplToDotsHistory, type OPLMeet } from '../../../engines/openpowerlifting-import.engine';
import {
  EmptyState,
  Field,
  LedgerTable,
  Note,
  StageTitle,
  StudioWorkbench,
  Worksheet,
  type LedgerColumn,
} from './StudioKit';
import './StudioOplCard.css';

const OPL_HISTORY_KEY = 'he_opl_history';
const OPL_NAME_KEY = 'he_opl_name';
const MAX_VISIBLE_MEETS = 10;
const MAX_CACHED_MEETS = 500;
const SPARKLINE_WINDOW = 30;
const MIN_NAME_LENGTH = 3;
const DASH = '—';

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function parseIsoDate(iso: string | null | undefined): [string, string, string] | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return [m[1], m[2], m[3]];
}

function fmtDateFull(iso: string | null | undefined): string {
  const p = parseIsoDate(iso);
  return p ? `${p[2]}.${p[1]}.${p[0]}` : iso || DASH;
}

function fmtDateShort(iso: string | null | undefined): string {
  const p = parseIsoDate(iso);
  return p ? `${p[2]}.${p[1]}` : iso || DASH;
}

/* ── Кэш OpenPowerlifting (те же ключи, что у PLToolsCard) ──────────────── */

function normalizeOplMeet(value: unknown): OPLMeet | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.date !== 'string' || raw.date.trim().length === 0) return null;
  if (typeof raw.dots !== 'number' || !Number.isFinite(raw.dots)) return null;
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  return {
    date: raw.date.trim(),
    federation: str(raw.federation).trim(),
    totalKg: num(raw.totalKg),
    bwKg: num(raw.bwKg),
    dots: raw.dots,
    squatKg: num(raw.squatKg),
    benchKg: num(raw.benchKg),
    deadliftKg: num(raw.deadliftKg),
  };
}

function sortMeetsNewestFirst(meets: OPLMeet[]): OPLMeet[] {
  return [...meets].sort((a, b) => b.date.localeCompare(a.date));
}

function capMeetsNewestFirst(meets: OPLMeet[]): OPLMeet[] {
  return sortMeetsNewestFirst(meets).slice(0, MAX_CACHED_MEETS);
}

function readRawValue(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function restoreRawValue(key: string, previous: string | null): void {
  if (previous == null) localStorage.removeItem(key);
  else localStorage.setItem(key, previous);
}

function readOplName(): string {
  try {
    return localStorage.getItem(OPL_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function readOplCache(): OPLMeet[] {
  try {
    const raw = localStorage.getItem(OPL_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const meets: OPLMeet[] = [];
    for (const item of parsed) {
      const meet = normalizeOplMeet(item);
      if (meet) meets.push(meet);
    }
    return capMeetsNewestFirst(meets);
  } catch {
    return [];
  }
}

/* ── Таблица и тренд DOTS ───────────────────────────────────────────────── */

const OPL_COLUMNS: LedgerColumn<OPLMeet>[] = [
  { key: 'date', label: 'Дата', render: (m) => fmtDateFull(m.date) },
  { key: 'federation', label: 'Федерация', render: (m) => (m.federation ? m.federation : DASH) },
  { key: 'dots', label: 'DOTS', align: 'right', render: (m) => fmtNum(m.dots, 1) },
];

function buildSparkline(points: { date: string; dots: number }[]): string | null {
  const windowPoints = points.slice(-SPARKLINE_WINDOW);
  if (windowPoints.length < 2) return null;
  const W = 280;
  const H = 56;
  const padX = 6;
  const padY = 8;
  let min = windowPoints[0].dots;
  let max = windowPoints[0].dots;
  for (const p of windowPoints) {
    if (p.dots < min) min = p.dots;
    if (p.dots > max) max = p.dots;
  }
  const range = max - min;
  return windowPoints
    .map((p, i) => {
      const x = padX + (i / (windowPoints.length - 1)) * (W - padX * 2);
      const y = range > 0 ? H - padY - ((p.dots - min) / range) * (H - padY * 2) : H / 2;
      const rx = Math.round(x * 10) / 10;
      const ry = Math.round(y * 10) / 10;
      return `${rx},${ry}`;
    })
    .join(' ');
}

/* ── Карточка ───────────────────────────────────────────────────────────── */

export const OplHistoryCard: React.FC = () => {
  const inputId = `tstudio-opl-name-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [name, setName] = useState<string>(() => readOplName());
  const [meets, setMeets] = useState<OPLMeet[]>(() => readOplCache());
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'signal' | 'warn' | 'danger'; text: string } | null>(null);
  const [saveWarning, setSaveWarning] = useState('');

  const shownMeets = useMemo(() => meets.slice(0, MAX_VISIBLE_MEETS), [meets]);
  const dotsHistory = useMemo(
    () => oplToDotsHistory(meets).filter((p) => Number.isFinite(p.dots) && p.dots > 0),
    [meets],
  );

  const trimmedName = name.trim();
  const canLoad = trimmedName.length >= MIN_NAME_LENGTH && !loading;

  const handleLoad = async () => {
    if (!canLoad) return;
    const query = trimmedName;
    setLoading(true);
    setFeedback(null);
    setSaveWarning('');
    try {
      const fetched = await fetchOPLHistory(query);
      if (!Array.isArray(fetched)) {
        setFeedback({
          tone: 'danger',
          text: 'Не удалось загрузить историю из OpenPowerlifting: неожиданный ответ. Сохранённый кэш не изменён.',
        });
        return;
      }
      const valid: OPLMeet[] = [];
      for (const item of fetched) {
        const meet = normalizeOplMeet(item);
        if (meet) valid.push(meet);
      }
      if (valid.length === 0) {
        setFeedback({
          tone: 'warn',
          text: `OpenPowerlifting не вернул данных по запросу «${query}» (имя не найдено или сеть недоступна). Сохранённый кэш не изменён.`,
        });
        return;
      }
      const sorted = capMeetsNewestFirst(valid);
      setMeets(sorted);
      const prevHistory = readRawValue(OPL_HISTORY_KEY);
      const prevName = readRawValue(OPL_NAME_KEY);
      let historyWritten = false;
      let nameWritten = false;
      try {
        localStorage.setItem(OPL_HISTORY_KEY, JSON.stringify(sorted));
        historyWritten = true;
        localStorage.setItem(OPL_NAME_KEY, query);
        nameWritten = true;
      } catch {
        let restored = true;
        if (historyWritten) {
          try {
            restoreRawValue(OPL_HISTORY_KEY, prevHistory);
          } catch {
            restored = false;
          }
        }
        if (nameWritten) {
          try {
            restoreRawValue(OPL_NAME_KEY, prevName);
          } catch {
            restored = false;
          }
        }
        setSaveWarning(
          restored
            ? 'История загружена, но сохранить её в кэш браузера не удалось (переполнение хранилища или приватный режим): кэш оставлен без изменений, после перезагрузки данные не сохранятся.'
            : 'История загружена, но сохранить её в кэш браузера не удалось (переполнение хранилища или приватный режим), и откатить частичную запись не вышло: после перезагрузки данные могут быть неполными.',
        );
      }
      setFeedback({
        tone: 'signal',
        text: `Загружено ${ruCount(sorted.length, RU_STARTS)} с OpenPowerlifting · ${query}`,
      });
    } catch (err) {
      const reason = err instanceof Error && err.message ? err.message : 'сеть недоступна';
      setFeedback({
        tone: 'danger',
        text: `Не удалось загрузить историю из OpenPowerlifting: ${reason}. Сохранённый кэш не изменён.`,
      });
    } finally {
      setLoading(false);
    }
  };

  const firstPoint = dotsHistory[0] ?? null;
  const lastPoint = dotsHistory[dotsHistory.length - 1] ?? null;
  const bestPoint = dotsHistory.reduce<{ date: string; dots: number } | null>(
    (best, p) => (best == null || p.dots > best.dots ? p : best),
    null,
  );
  const sparkline = buildSparkline(dotsHistory);
  const delta = firstPoint && lastPoint ? lastPoint.dots - firstPoint.dots : 0;
  const deltaText = `${delta > 0 ? '+' : ''}${fmtNum(delta, 1)}`;
  const sparklineLabel = dotsHistory
    .slice(-SPARKLINE_WINDOW)
    .map((p) => `${fmtDateShort(p.date)} ${fmtNum(p.dots, 1)}`)
    .join('; ');

  return (
    <StudioWorkbench className="tstudio-opl-card">
      <StageTitle
        title="OpenPowerlifting — история DOTS"
        hint="Кэш соревнований и тренд DOTS; загрузка по имени атлета — только по кнопке"
      />

      <Worksheet label="Загрузка" desc="Сеть только по нажатию кнопки; без сети показывается кэш">
        <div className="tstudio-opl-form">
          <Field
            label="Имя атлета в OpenPowerlifting"
            htmlFor={inputId}
            hint="Как на openpowerlifting.org · минимум 3 символа"
          >
            <input
              id={inputId}
              className="tstudio-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Имя Фамилия"
              autoComplete="off"
              disabled={loading}
              spellCheck={false}
            />
          </Field>
          <button
            type="button"
            className="tstudio-btn tstudio-opl-submit"
            data-kind="primary"
            onClick={() => {
              void handleLoad();
            }}
            disabled={!canLoad}
            aria-busy={loading || undefined}
          >
            Загрузить из OpenPowerlifting
          </button>
        </div>
        {loading ? (
          <p className="tstudio-small tstudio-muted tstudio-opl-loading" role="status">
            Загружаем историю из OpenPowerlifting…
          </p>
        ) : null}
        {feedback ? <Note tone={feedback.tone}>{feedback.text}</Note> : null}
        {saveWarning ? <Note tone="warn">{saveWarning}</Note> : null}
      </Worksheet>

      <Worksheet label="История стартов" desc="Сохранённые соревнования, новые сверху">
        {meets.length === 0 ? (
          <EmptyState
            title="Нет данных OpenPowerlifting"
            hint="Сохранённых стартов пока нет. Введите имя атлета и нажмите «Загрузить из OpenPowerlifting» — история сохранится в этом браузере и будет доступна без сети."
          />
        ) : (
          <>
            <p className="tstudio-opl-meta">
              {`В кэше ${ruCount(meets.length, RU_STARTS)}`}
              {meets.length > shownMeets.length ? ` · показаны последние ${shownMeets.length}` : ''}
            </p>
            {firstPoint && lastPoint && bestPoint ? (
              <div className="tstudio-opl-trend" data-opl="dots-trend">
                <p className="tstudio-opl-trend-line">
                  {dotsHistory.length >= 2
                    ? `DOTS от первого к последнему старту: ${fmtNum(firstPoint.dots, 1)} → ${fmtNum(lastPoint.dots, 1)} (${deltaText})`
                    : `DOTS на старте: ${fmtNum(lastPoint.dots, 1)}`}
                </p>
                <p className="tstudio-opl-trend-meta">
                  Лучший DOTS: {fmtNum(bestPoint.dots, 1)} ({fmtDateFull(bestPoint.date)})
                </p>
                {sparkline ? (
                  <svg
                    className="tstudio-opl-sparkline"
                    viewBox="0 0 280 56"
                    role="img"
                    aria-label={`График DOTS по стартам OpenPowerlifting: ${sparklineLabel}`}
                  >
                    <polyline className="tstudio-opl-sparkline-line" points={sparkline} />
                    {sparkline.split(' ').map((pt, i) => {
                      const [cx, cy] = pt.split(',');
                      return (
                        <circle key={`${pt}-${i}`} className="tstudio-opl-sparkline-dot" cx={cx} cy={cy} r={2.4} />
                      );
                    })}
                  </svg>
                ) : null}
              </div>
            ) : null}
            <LedgerTable
              ariaLabel="Старты OpenPowerlifting"
              className="tstudio-opl-ledger"
              columns={OPL_COLUMNS}
              rows={shownMeets}
              rowKey={(m, i) => `${m.date}-${i}`}
              empty="Нет данных OpenPowerlifting"
            />
          </>
        )}
      </Worksheet>

      <Note source="OpenPowerlifting (открытая база соревнований) — колонки даты/федерации/DOTS; каноническая формула DOTS в приложении — relative-strength.engine">
        Процентили и уровни — ориентир, не норматив: зависят от федерации, экипировки и состава участников. Данные
        хранятся локально в этом браузере.
      </Note>
    </StudioWorkbench>
  );
};

export default OplHistoryCard;
