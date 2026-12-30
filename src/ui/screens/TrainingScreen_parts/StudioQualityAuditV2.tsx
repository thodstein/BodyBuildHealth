/**
 * StudioQualityAuditV2.tsx — карточка «Аудит программы v2» (L-Q1) в студии
 * «Нагрузка → Качество». Только представление: расчёт делает чистый движок
 * quality-audit-v2.engine. Классы scoped `.tstudio-audit-v2-*`, токены темы,
 * без кнопок и без сырых hex/градиентов.
 */
import React from 'react';
import { LedgerTable, Note, StatusTag, Worksheet, type LedgerColumn } from './StudioKit';
import type {
  QualityAuditV2Check,
  QualityAuditV2Group,
  QualityAuditV2Issue,
  QualityAuditV2Result,
  QualityAuditV2Severity,
  QualityAuditV2Status,
} from '../../../engines/studios/quality-audit-v2.engine';
import './StudioQualityAuditV2.css';

const GROUP_LABEL: Record<QualityAuditV2Group, string> = {
  patterns: 'Паттерны',
  balance: 'Баланс',
  sfr: 'SFR',
  equipment: 'Оборудование',
  time: 'Время',
  injuries: 'Травмы',
};

const STATUS_META: Record<QualityAuditV2Status, { label: string; tone: 'neutral' | 'ok' | 'warn' | 'danger' }> = {
  ok: { label: 'OK', tone: 'ok' },
  warn: { label: 'Внимание', tone: 'warn' },
  issue: { label: 'Проблема', tone: 'danger' },
  skipped: { label: 'Пропущено', tone: 'neutral' },
};

const SEVERITY_META: Record<QualityAuditV2Severity, { label: string; tone: 'danger' | 'warn' | 'signal' }> = {
  high: { label: 'Высокий', tone: 'danger' },
  medium: { label: 'Средний', tone: 'warn' },
  low: { label: 'Низкий', tone: 'signal' },
};

const SEVERITY_RANK: Record<QualityAuditV2Severity, number> = { high: 0, medium: 1, low: 2 };

function textOrDash(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : '—';
}

function groupLabel(group: QualityAuditV2Group | string): string {
  return GROUP_LABEL[group as QualityAuditV2Group] || textOrDash(group);
}

export interface QualityAuditV2CardProps {
  audit: QualityAuditV2Result;
}

export const QualityAuditV2Card: React.FC<QualityAuditV2CardProps> = ({ audit }) => {
  const checks: QualityAuditV2Check[] = Array.isArray(audit?.checks) ? audit.checks : [];
  const issues: QualityAuditV2Issue[] = Array.isArray(audit?.issues) ? audit.issues : [];

  // Приоритеты всегда сверху high → medium → low, внутри уровня — по id (стабильно).
  const orderedIssues = [...issues].sort((a, b) => {
    const ra = SEVERITY_RANK[a?.severity] ?? 9;
    const rb = SEVERITY_RANK[b?.severity] ?? 9;
    if (ra !== rb) return ra - rb;
    const ai = textOrDash(a?.id);
    const bi = textOrDash(b?.id);
    if (ai < bi) return -1;
    if (ai > bi) return 1;
    return 0;
  });

  const columns: LedgerColumn<QualityAuditV2Check>[] = [
    {
      key: 'group',
      label: 'Группа',
      render: (row) => groupLabel(row?.group),
    },
    {
      key: 'label',
      label: 'Проверка',
      render: (row) => textOrDash(row?.label),
    },
    {
      key: 'status',
      label: 'Статус',
      render: (row) => {
        const meta = STATUS_META[row?.status] || { label: '—', tone: 'neutral' as const };
        return <StatusTag tone={meta.tone}>{meta.label}</StatusTag>;
      },
    },
    {
      key: 'value',
      label: 'Значение',
      render: (row) => textOrDash(row?.value),
    },
    {
      key: 'why',
      label: 'Почему',
      render: (row) => textOrDash(row?.why),
    },
  ];

  return (
    <Worksheet
      label="Аудит v2: паттерны · зал · время · травмы · SFR"
      desc="Покрытие паттернов, баланс push/pull, SFR, оборудование зала, время сессии и ограничения травм — с «почему» у каждой проверки"
    >
      <div className="tstudio-audit-v2" data-q="quality-audit-v2">
        <LedgerTable<QualityAuditV2Check>
          columns={columns}
          rows={checks}
          rowKey={(row, i) => `${row?.id || 'check'}-${i}`}
          empty="Проверок нет — нет данных программы."
          ariaLabel="Проверки аудита программы v2"
        />
        {orderedIssues.length > 0 ? (
          <section
            className="tstudio-audit-v2-issues"
            data-q="quality-audit-v2-issues"
            aria-label="Приоритеты аудита v2"
          >
            <h3 className="tstudio-audit-v2-title">Приоритеты</h3>
            <ol className="tstudio-audit-v2-list">
              {orderedIssues.map((issue, i) => {
                const sev = SEVERITY_META[issue?.severity] || { label: '—', tone: 'signal' as const };
                return (
                  <li
                    key={`${issue?.id || 'issue'}-${i}`}
                    className="tstudio-audit-v2-issue"
                    data-severity={issue?.severity || 'low'}
                    data-issue-id={issue?.id || undefined}
                  >
                    <div className="tstudio-audit-v2-issue-head">
                      <StatusTag tone={sev.tone}>{sev.label}</StatusTag>
                      <span className="tstudio-audit-v2-issue-group">{groupLabel(issue?.group)}</span>
                    </div>
                    <div className="tstudio-audit-v2-issue-msg">{textOrDash(issue?.message)}</div>
                    <div className="tstudio-audit-v2-issue-why">Почему: {textOrDash(issue?.why)}</div>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : null}
        <Note tone="neutral">
          Эвристики приложения — ориентир, не диагноз; пустой профиль зала не даёт ложных ошибок.
        </Note>
      </div>
    </Worksheet>
  );
};

export default QualityAuditV2Card;
