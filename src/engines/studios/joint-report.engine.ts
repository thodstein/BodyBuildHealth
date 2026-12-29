/**
 * joint-report.engine.ts — J-06: отчёт по суставам (текст + JSON) из переданных данных.
 *
 * Чистый детерминированный движок: НЕ читает storage, всё берёт из `JointReportInput`.
 * Секции: сводка по суставам (последняя боль, тренд), красные флаги, тесты/ретесты,
 * приверженность протоколам (28 дней), дисклеймер «не диагноз».
 * Пустые данные дают честное «Нет данных», а не выдуманные значения.
 * При заданном `generatedAt` текст и JSON полностью детерминированы.
 *
 * @module joint-report-engine
 */

import { isIsoDate, localIsoDate } from '../../core/local-date';
import {
  JOINT_LABELS_RU,
  detectJointRedFlags,
  jointSymptomTrendFromEntries,
  validateSymptomEntry,
  type JointRedFlag,
  type JointSymptomEntry,
  type JointSymptomTrendDirection,
} from './joint-symptom-log.engine';
import {
  TEST_BATTERY,
  compareRetestFromResults,
  type JointTestResult,
  type RetestComparison,
  type TestSide,
} from './test-battery.engine';
import { protocolAdherenceFromJournal, type JointProtocol, type ProtocolCompletion } from './protocol-scheduler.engine';

export interface JointReportInput {
  generatedAt?: string;
  symptoms: JointSymptomEntry[];
  tests?: JointTestResult[];
  protocols?: { journal: ProtocolCompletion[]; protocols: JointProtocol[] };
  redFlags?: JointRedFlag[];
}

export interface JointReportSummaryRow {
  joint: string;
  label: string;
  entries: number;
  lastDate: string | null;
  latestPain: number | null;
  delta7: number | null;
  avg7: number | null;
  trend: JointSymptomTrendDirection;
}

export interface JointReportTestRow {
  testId: string;
  joint: string;
  side: TestSide;
  name: string;
  unit: string;
  measurements: number;
  firstDate: string | null;
  firstValue: number | null;
  latestDate: string | null;
  latestValue: number | null;
  delta: number | null;
  pctDelta: number | null;
  direction: RetestComparison['direction'];
}

export interface JointReportProtocolRow {
  id: string;
  title: string;
  joint: string;
  planned: number;
  done: number;
  pct: number;
  lastDone: string | null;
}

export interface JointReportModel {
  version: string;
  generatedAt: string;
  disclaimer: string;
  joints: JointReportSummaryRow[];
  redFlags: JointRedFlag[];
  tests: JointReportTestRow[];
  protocols: JointReportProtocolRow[];
}

const REPORT_VERSION = 'joint-report.v1';
const REPORT_TITLE = 'Отчёт по суставам (не диагноз)';
const REPORT_DISCLAIMER =
  'Это не диагноз и не медицинская рекомендация: отчёт основан на ваших записях дневника симптомов и тестов. ' +
  'Решения по нагрузке и лечению принимайте с врачом или специалистом; при острой боли, отёке, онемении или слабости остановите нагрузку и обратитесь к врачу.';

const TREND_RU: Record<JointSymptomTrendDirection, string> = {
  improving: 'улучшение',
  worsening: 'ухудшение',
  stable: 'стабильно',
  no_data: 'нет данных',
};

function resolveGeneratedAt(input: JointReportInput): string {
  const raw = typeof input?.generatedAt === 'string' ? input.generatedAt.trim() : '';
  if (raw && (isIsoDate(raw) || isIsoDate(raw.slice(0, 10)))) return raw;
  return localIsoDate();
}

function reportDateOnly(generatedAt: string): string {
  const head = generatedAt.slice(0, 10);
  return isIsoDate(head) ? head : localIsoDate();
}

function fmtNum(v: number | null, suffix = ''): string {
  return v === null ? '—' : `${v}${suffix}`;
}

function fmtSigned(v: number | null): string {
  if (v === null) return '—';
  return `${v > 0 ? '+' : ''}${v}`;
}

function buildJointSummaries(symptoms: JointSymptomEntry[], day: string): JointReportSummaryRow[] {
  const joints = new Set<string>();
  for (const s of symptoms) {
    if (s && typeof s === 'object' && typeof s.joint === 'string' && s.joint.trim()) joints.add(s.joint.trim());
  }
  const rows: JointReportSummaryRow[] = [];
  for (const joint of [...joints].sort((a, b) => a.localeCompare(b))) {
    const valid: JointSymptomEntry[] = [];
    for (const s of symptoms) {
      if (!s || typeof s !== 'object') continue;
      const res = validateSymptomEntry(s);
      if (!res.ok || !res.entry) continue;
      if (res.entry.joint !== joint || res.entry.date > day) continue;
      valid.push(res.entry);
    }
    if (valid.length === 0) continue;
    valid.sort((a, b) => a.date.localeCompare(b.date));
    const latest = valid[valid.length - 1];
    const trend = jointSymptomTrendFromEntries(valid, joint, 14, day);
    rows.push({
      joint,
      label: JOINT_LABELS_RU[joint] ?? joint,
      entries: valid.length,
      lastDate: latest.date,
      latestPain: latest.pain,
      delta7: trend.delta7,
      avg7: trend.avg7,
      trend: trend.trend,
    });
  }
  return rows;
}

function buildTestSummaries(tests: JointTestResult[]): JointReportTestRow[] {
  const battery = new Map(TEST_BATTERY.map((t) => [t.id, t]));
  const keys = new Map<string, { testId: string; joint: string; side: TestSide }>();
  for (const raw of tests) {
    if (!raw || typeof raw !== 'object') continue;
    const testId = typeof raw.testId === 'string' ? raw.testId.trim() : '';
    const joint = typeof raw.joint === 'string' ? raw.joint.trim() : '';
    const side: TestSide = raw.side === 'L' || raw.side === 'R' ? raw.side : 'bilateral';
    if (!testId || !joint) continue;
    keys.set(`${testId}|${joint}|${side}`, { testId, joint, side });
  }
  const sortedKeys = [...keys.values()].sort(
    (a, b) => a.joint.localeCompare(b.joint) || a.testId.localeCompare(b.testId) || a.side.localeCompare(b.side),
  );
  const rows: JointReportTestRow[] = [];
  for (const key of sortedKeys) {
    const cmp = compareRetestFromResults(tests, key.testId, key.joint, key.side);
    if (cmp.history.length === 0) continue;
    const item = battery.get(key.testId);
    rows.push({
      testId: key.testId,
      joint: key.joint,
      side: key.side,
      name: cmp.latest?.testName || item?.name || key.testId,
      unit: cmp.latest?.unit || item?.unit || '',
      measurements: cmp.history.length,
      firstDate: cmp.first?.date ?? null,
      firstValue: cmp.first?.value ?? null,
      latestDate: cmp.latest?.date ?? null,
      latestValue: cmp.latest?.value ?? null,
      delta: cmp.delta,
      pctDelta: cmp.pctDelta,
      direction: cmp.direction,
    });
  }
  return rows;
}

function buildProtocolSummaries(protocolsInput: JointReportInput['protocols'], day: string): JointReportProtocolRow[] {
  if (!protocolsInput || !Array.isArray(protocolsInput.protocols)) return [];
  const journal = Array.isArray(protocolsInput.journal) ? protocolsInput.journal : [];
  const rows: JointReportProtocolRow[] = [];
  const seen = new Set<string>();
  for (const p of protocolsInput.protocols) {
    if (!p || typeof p !== 'object') continue;
    const id = typeof p.id === 'string' ? p.id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const adh = protocolAdherenceFromJournal(journal, p, 28, day);
    rows.push({
      id,
      title: typeof p.title === 'string' && p.title.trim() ? p.title.trim() : id,
      joint: typeof p.joint === 'string' ? p.joint : '',
      planned: adh.planned,
      done: adh.done,
      pct: adh.pct,
      lastDone: adh.lastDone,
    });
  }
  return rows;
}

function buildRedFlags(input: JointReportInput): JointRedFlag[] {
  if (Array.isArray(input.redFlags)) {
    return input.redFlags
      .filter(
        (f): f is JointRedFlag =>
          !!f && typeof f === 'object' && typeof f.text === 'string' && f.text.trim().length > 0,
      )
      .map((f) => ({
        id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : 'red_flag',
        text: f.text.trim(),
        urgent: Boolean(f.urgent),
      }));
  }
  const out: JointRedFlag[] = [];
  const seen = new Set<string>();
  const symptoms = Array.isArray(input.symptoms) ? input.symptoms : [];
  for (const s of symptoms) {
    if (!s || typeof s !== 'object') continue;
    for (const flag of detectJointRedFlags({ pain: s.pain, swelling: s.swelling, note: s.note })) {
      if (seen.has(flag.id)) continue;
      seen.add(flag.id);
      out.push(flag);
    }
  }
  return out;
}

function buildReportModel(input: JointReportInput): JointReportModel {
  const safeInput: JointReportInput = input && typeof input === 'object' ? input : { symptoms: [] };
  const generatedAt = resolveGeneratedAt(safeInput);
  const day = reportDateOnly(generatedAt);
  const symptoms = Array.isArray(safeInput.symptoms) ? safeInput.symptoms : [];
  const tests = Array.isArray(safeInput.tests) ? safeInput.tests : [];

  return {
    version: REPORT_VERSION,
    generatedAt,
    disclaimer: REPORT_DISCLAIMER,
    joints: buildJointSummaries(symptoms, day),
    redFlags: buildRedFlags(safeInput),
    tests: buildTestSummaries(tests),
    protocols: buildProtocolSummaries(safeInput.protocols, day),
  };
}

export function buildJointReportText(input: JointReportInput): string {
  const model = buildReportModel(input);
  const lines: string[] = [];

  lines.push(REPORT_TITLE);
  lines.push(`Дата: ${model.generatedAt}`);
  lines.push('');

  lines.push('Сводка по суставам:');
  if (model.joints.length === 0) {
    lines.push('- Нет данных');
  } else {
    for (const j of model.joints) {
      lines.push(
        `- ${j.label} (${j.joint}): последняя боль ${fmtNum(j.latestPain, '/10')} (запись ${j.lastDate ?? '—'}), ` +
          `тренд: ${j.trend} (${TREND_RU[j.trend]}), Δ7: ${fmtSigned(j.delta7)}, ` +
          `среднее за 7 дн.: ${fmtNum(j.avg7)}, записей: ${j.entries}`,
      );
    }
  }
  lines.push('');

  lines.push('Красные флаги:');
  if (model.redFlags.length === 0) {
    lines.push('- Красных флагов нет.');
  } else {
    for (const f of model.redFlags) lines.push(`- ${f.urgent ? '[СРОЧНО] ' : ''}${f.text}`);
  }
  lines.push('');

  lines.push('Тесты и ретесты:');
  if (model.tests.length === 0) {
    lines.push('- Нет данных');
  } else {
    for (const t of model.tests) {
      const unit = t.unit ? ` ${t.unit}` : '';
      if (t.measurements < 2) {
        lines.push(
          `- ${t.name} (${t.joint}, ${t.side}): ${fmtNum(t.latestValue, unit)} от ${t.latestDate ?? '—'}; ` +
            'замеров: 1, ретестов нет (no_data)',
        );
      } else {
        lines.push(
          `- ${t.name} (${t.joint}, ${t.side}): ${fmtNum(t.latestValue, unit)} от ${t.latestDate ?? '—'}, ` +
            `было ${fmtNum(t.firstValue, unit)} от ${t.firstDate ?? '—'}, Δ ${fmtSigned(t.delta)}` +
            `${t.pctDelta !== null ? ` (${t.pctDelta > 0 ? '+' : ''}${t.pctDelta}%)` : ''}, ` +
            `направление: ${t.direction}, замеров: ${t.measurements}`,
        );
      }
    }
  }
  lines.push('');

  lines.push('Приверженность протоколам (28 дней):');
  if (model.protocols.length === 0) {
    lines.push('- Нет данных');
  } else {
    for (const p of model.protocols) {
      lines.push(
        `- ${p.title} (${p.id}): выполнено ${p.done} из ${p.planned} (${p.pct}%), последнее: ${p.lastDone ?? '—'}`,
      );
    }
  }
  lines.push('');

  lines.push('Дисклеймер:');
  lines.push(model.disclaimer);
  return lines.join('\n');
}

export function buildJointReportJson(input: JointReportInput): string {
  return JSON.stringify(buildReportModel(input), null, 2);
}
