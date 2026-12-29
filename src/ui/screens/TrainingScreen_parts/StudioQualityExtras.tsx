/** StudioQualityExtras.tsx — блоки студии качества плана: шапка оценки,
 * очередь авто-исправлений и сравнение двух программ.
 *
 * Только представление: оценка, замечания, правки и diff приходят пропсами
 * (структурные типы ниже, без импорта движков). Направление «Тренировочный
 * журнал мастера»: примитивы StudioKit, классы `.tstudio-quality-*`,
 * токены темы, 44px-цели, без нативных контролов.
 */
import React from 'react';
import {
  ActionRow,
  EmptyState,
  LedgerTable,
  Note,
  StageTitle,
  StatusTag,
  StudioWorkbench,
  Worksheet,
  type LedgerColumn,
} from './StudioKit';
import './TrainingStudio.css';
import './StudioQualityExtras.css';

const DASH = '—';

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function fmtSigned(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  if (rounded === 0) return '0';
  return `${rounded > 0 ? '+' : ''}${fmtNum(rounded, digits)}`;
}

function textOrDash(v: string | null | undefined): string {
  return typeof v === 'string' && v.trim() ? v.trim() : DASH;
}

/* ── Шапка оценки качества ─────────────────────────────────────────────── */

export interface QualityMastheadProps {
  score: number | null;
  grade?: string;
  delta?: number | null;
  topIssues: { id?: string; severity?: 'critical' | 'warning' | 'info' | string; message: string }[];
  onExplain?: () => void;
}

type IssueSeverityMeta = { label: string; tone: 'danger' | 'warn' | 'signal' };

const ISSUE_SEVERITY: Record<string, IssueSeverityMeta> = {
  critical: { label: 'Критично', tone: 'danger' },
  warning: { label: 'Внимание', tone: 'warn' },
  info: { label: 'Инфо', tone: 'signal' },
};

function issueSeverityMeta(severity?: string): IssueSeverityMeta {
  return (severity && ISSUE_SEVERITY[severity]) || ISSUE_SEVERITY.info;
}

export const QualityMasthead: React.FC<QualityMastheadProps> = ({ score, grade, delta, topIssues, onExplain }) => {
  const hasScore = score != null && typeof score === 'number' && Number.isFinite(score);
  const scoreText = hasScore ? fmtNum(score, 0) : DASH;
  const gradeText = typeof grade === 'string' && grade.trim() ? grade.trim() : '';

  const hasDelta = delta != null && typeof delta === 'number' && Number.isFinite(delta);
  const deltaText = hasDelta ? fmtSigned(delta, 1) : DASH;
  const deltaHint = !hasDelta
    ? 'нет данных о прошлой оценке'
    : delta > 0
      ? 'выше прошлой оценки'
      : delta < 0
        ? 'ниже прошлой оценки'
        : 'без изменений';
  const deltaTone = !hasDelta ? 'neutral' : delta > 0 ? 'ok' : delta < 0 ? 'warn' : 'neutral';

  const issues = Array.isArray(topIssues) ? topIssues.slice(0, 3) : [];

  return (
    <StudioWorkbench className="tstudio-quality-masthead">
      <StageTitle title="Качество плана" hint="Оценка 0–100, динамика и главные замечания." />

      <div className="tstudio-quality-hero">
        <div className="tstudio-quality-score">
          <div className="tstudio-quality-score-v tstudio-serif">
            {scoreText}
            {hasScore ? <small>/ 100</small> : null}
          </div>
          {hasScore && gradeText ? (
            <div className="tstudio-quality-grade">{gradeText}</div>
          ) : !hasScore ? (
            <div className="tstudio-quality-grade">Оценка не рассчитана</div>
          ) : null}
        </div>
        <div className="tstudio-quality-side">
          <div className="tstudio-quality-delta" data-tone={deltaTone}>
            <span className="tstudio-quality-delta-v">{deltaText}</span>
            <span className="tstudio-quality-delta-t">{deltaHint}</span>
          </div>
        </div>
      </div>

      {!hasScore ? (
        <Note tone="neutral">
          Оценка ещё не рассчитана: данных для проверки плана пока нет — постройте или загрузите план, чтобы увидеть
          балл и замечания.
        </Note>
      ) : null}

      <Worksheet label="Главные замечания" desc="Топ-3 по важности">
        {issues.length === 0 ? (
          <p className="tstudio-quality-none">Замечаний нет — план соответствует проверкам.</p>
        ) : (
          <ul className="tstudio-quality-issues" aria-label="Главные замечания">
            {issues.map((issue, i) => {
              const meta = issueSeverityMeta(issue.severity);
              return (
                <li className="tstudio-quality-issue" key={issue.id ?? `${i}-${issue.message}`}>
                  <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
                  <span className="tstudio-quality-issue-msg">{issue.message}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Worksheet>

      {onExplain ? (
        <ActionRow>
          <button type="button" className="tstudio-btn" onClick={onExplain}>
            Как считается оценка
          </button>
        </ActionRow>
      ) : null}
    </StudioWorkbench>
  );
};

/* ── Очередь авто-исправлений ──────────────────────────────────────────── */

export interface AutoFixItem {
  id: string;
  kind: string;
  title: string;
  reason: string;
  setsDelta?: number;
  dayIndex?: number;
  exerciseName?: string;
}

export interface AutoFixDiffLine {
  field: string;
  before: string;
  after: string;
}

export interface AutoFixDiff {
  fixId: string;
  title?: string;
  summary?: string;
  changed?: boolean;
  lines: AutoFixDiffLine[];
}

export interface AutoFixQueueProps {
  fixes: AutoFixItem[];
  diff?: AutoFixDiff | null;
  onPreview: (fixId: string) => void;
  onApply: (fixId: string) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  appliedCount?: number;
}

const DIFF_COLUMNS: LedgerColumn<AutoFixDiffLine>[] = [
  { key: 'field', label: 'Поле', render: (line) => line.field || DASH },
  { key: 'before', label: 'Было', render: (line) => line.before || DASH },
  {
    key: 'after',
    label: 'Стало',
    render: (line) => (
      <>
        <span className="tstudio-quality-diff-arrow" aria-hidden="true">
          →{' '}
        </span>
        {line.after || DASH}
      </>
    ),
  },
];

export const AutoFixQueue: React.FC<AutoFixQueueProps> = ({
  fixes,
  diff,
  onPreview,
  onApply,
  onUndo,
  canUndo,
  appliedCount,
}) => {
  const hasApplied = appliedCount != null && typeof appliedCount === 'number' && Number.isFinite(appliedCount);
  const list = Array.isArray(fixes) ? fixes : [];
  const changed = diff ? diff.changed !== false : false;
  const diffLines = diff && Array.isArray(diff.lines) ? diff.lines : [];

  return (
    <StudioWorkbench className="tstudio-quality-autofix">
      <StageTitle title="Авто-исправления" hint="Готовые правки плана: покажите diff и примените." />

      {hasApplied ? <p className="tstudio-quality-applied">Применено исправлений: {appliedCount}</p> : null}

      {list.length === 0 ? (
        <EmptyState title="Авто-исправлений нет" hint="План уже соответствует правилам — правок не требуется." />
      ) : (
        <ul className="tstudio-quality-fix-list" aria-label="Список авто-исправлений">
          {list.map((fix) => {
            const meta: string[] = [];
            if (fix.exerciseName) meta.push(fix.exerciseName);
            if (typeof fix.dayIndex === 'number' && Number.isFinite(fix.dayIndex)) meta.push(`День ${fix.dayIndex}`);
            if (typeof fix.setsDelta === 'number' && Number.isFinite(fix.setsDelta)) {
              meta.push(`Подходы: ${fmtSigned(fix.setsDelta, 0)}`);
            }
            return (
              <li className="tstudio-quality-fix" key={fix.id} data-fix-id={fix.id}>
                <div className="tstudio-quality-fix-head">
                  <h3 className="tstudio-quality-fix-title">{fix.title || 'Правка плана'}</h3>
                  <StatusTag tone="neutral">{fix.kind || 'Правка'}</StatusTag>
                </div>
                <p className="tstudio-quality-fix-reason">{fix.reason || DASH}</p>
                {meta.length > 0 ? (
                  <div className="tstudio-quality-fix-meta">
                    {meta.map((m, i) => (
                      <span key={`${fix.id}-meta-${i}`}>{m}</span>
                    ))}
                  </div>
                ) : null}
                <ActionRow>
                  <button type="button" className="tstudio-btn" onClick={() => onPreview(fix.id)}>
                    Показать diff
                  </button>
                  <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => onApply(fix.id)}>
                    Применить
                  </button>
                </ActionRow>
              </li>
            );
          })}
        </ul>
      )}

      {diff ? (
        <section className="tstudio-quality-diff" aria-label="Diff исправления">
          <div className="tstudio-quality-diff-head">
            <h3 className="tstudio-quality-diff-title">{diff.title || 'Изменения плана'}</h3>
            {diff.summary ? <p className="tstudio-quality-diff-summary">{diff.summary}</p> : null}
          </div>
          {diff.changed === false ? (
            <div className="tstudio-quality-diff-none">
              <StatusTag tone="neutral">Изменений нет</StatusTag>
              <p className="tstudio-quality-none">План уже соответствует этому исправлению — применять нечего.</p>
            </div>
          ) : diffLines.length > 0 ? (
            <LedgerTable
              ariaLabel="Diff исправления"
              className="tstudio-quality-diff-table"
              columns={DIFF_COLUMNS}
              rows={diffLines}
              rowKey={(line, i) => `${line.field}-${i}`}
              empty="Строк изменений нет"
            />
          ) : (
            <p className="tstudio-quality-none">Строк изменений нет</p>
          )}
        </section>
      ) : null}

      {onUndo ? (
        <ActionRow>
          <button type="button" className="tstudio-btn" disabled={!canUndo} onClick={onUndo}>
            Отменить последнее
          </button>
        </ActionRow>
      ) : null}
    </StudioWorkbench>
  );
};

/* ── Сравнение двух программ ───────────────────────────────────────────── */

export interface CompareProgramSide {
  title: string;
  score?: number | null;
  days?: number;
  sets?: number;
  tonnageHint?: string;
  muscles?: { name: string; sets: number }[];
  patterns?: string[];
  equipment?: string[];
  frequency?: number | null;
}

export interface ProgramCompareProps {
  a: CompareProgramSide;
  b: CompareProgramSide;
  onSwap?: () => void;
}

function fmtScore(v: number | null | undefined): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  return `${fmtNum(v, 0)} / 100`;
}

function fmtCount(v: number | null | undefined): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  return fmtNum(v, 0);
}

function fmtFrequency(v: number | null | undefined): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  return `${fmtNum(v, 1)}×/нед`;
}

interface MuscleCompareRow {
  name: string;
  a: number;
  b: number;
}

function buildMuscleRows(a: CompareProgramSide['muscles'], b: CompareProgramSide['muscles']): MuscleCompareRow[] {
  const listA = Array.isArray(a) ? a : [];
  const listB = Array.isArray(b) ? b : [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const item of [...listA, ...listB]) {
    if (!item || typeof item.name !== 'string' || !item.name || seen.has(item.name)) continue;
    seen.add(item.name);
    names.push(item.name);
  }
  const setsOf = (list: { name: string; sets: number }[], name: string): number => {
    const hit = list.find((item) => item && item.name === name);
    const value = hit ? Number(hit.sets) : 0;
    return Number.isFinite(value) ? value : 0;
  };
  return names.map((name) => ({ name, a: setsOf(listA, name), b: setsOf(listB, name) }));
}

function muscleDelta(aSets: number, bSets: number): { text: string; diff: 'more' | 'less' | 'same' } {
  if (aSets === bSets) return { text: 'одинаково', diff: 'same' };
  const diff = Math.abs(aSets - bSets);
  if (aSets > bSets) return { text: `A больше на ${fmtNum(diff, 1)}`, diff: 'more' };
  return { text: `A меньше на ${fmtNum(diff, 1)}`, diff: 'less' };
}

const CompareChips: React.FC<{ items?: string[] }> = ({ items }) => {
  const list = Array.isArray(items) ? items.filter((item) => typeof item === 'string' && item.trim()) : [];
  if (list.length === 0) return <span className="tstudio-muted">{DASH}</span>;
  return (
    <ul className="tstudio-quality-chips">
      {list.map((item, i) => (
        <li className="tstudio-quality-chip" key={`${item}-${i}`}>
          {item}
        </li>
      ))}
    </ul>
  );
};

export const ProgramCompare: React.FC<ProgramCompareProps> = ({ a, b, onSwap }) => {
  const muscleRows = buildMuscleRows(a.muscles, b.muscles);

  return (
    <StudioWorkbench className="tstudio-quality-compare">
      <StageTitle title="Сравнение программ" hint="Журнал различий: A и B по ключевым метрикам." />

      <div className="tstudio-ledger-wrap">
        <table className="tstudio-ledger tstudio-quality-compare-table" aria-label="Сравнение программ A и B">
          <thead>
            <tr>
              <th scope="col">Показатель</th>
              <th scope="col">A · {a.title || DASH}</th>
              <th scope="col">B · {b.title || DASH}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Оценка</th>
              <td>{fmtScore(a.score)}</td>
              <td>{fmtScore(b.score)}</td>
            </tr>
            <tr>
              <th scope="row">Дни</th>
              <td>{fmtCount(a.days)}</td>
              <td>{fmtCount(b.days)}</td>
            </tr>
            <tr>
              <th scope="row">Сетов</th>
              <td>{fmtCount(a.sets)}</td>
              <td>{fmtCount(b.sets)}</td>
            </tr>
            <tr>
              <th scope="row">Частота</th>
              <td>{fmtFrequency(a.frequency)}</td>
              <td>{fmtFrequency(b.frequency)}</td>
            </tr>
            <tr>
              <th scope="row">Тоннаж</th>
              <td>{textOrDash(a.tonnageHint)}</td>
              <td>{textOrDash(b.tonnageHint)}</td>
            </tr>
            <tr>
              <th scope="row">Паттерны</th>
              <td>
                <CompareChips items={a.patterns} />
              </td>
              <td>
                <CompareChips items={b.patterns} />
              </td>
            </tr>
            <tr>
              <th scope="row">Оборудование</th>
              <td>
                <CompareChips items={a.equipment} />
              </td>
              <td>
                <CompareChips items={b.equipment} />
              </td>
            </tr>
            {muscleRows.length === 0 ? (
              <tr>
                <th scope="row">Мышцы</th>
                <td>{DASH}</td>
                <td>{DASH}</td>
              </tr>
            ) : (
              muscleRows.map((row) => {
                const delta = muscleDelta(row.a, row.b);
                return (
                  <tr key={`muscle-${row.name}`} className="tstudio-quality-compare-muscle">
                    <th scope="row">Мышцы · {row.name}</th>
                    <td>{fmtNum(row.a, 1)}</td>
                    <td>
                      <span className="tstudio-quality-compare-val">{fmtNum(row.b, 1)}</span>
                      <span className="tstudio-quality-compare-delta" data-diff={delta.diff}>
                        {delta.text}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {onSwap ? (
        <ActionRow>
          <button type="button" className="tstudio-btn" onClick={onSwap}>
            Поменять A/B
          </button>
        </ActionRow>
      ) : null}
    </StudioWorkbench>
  );
};
