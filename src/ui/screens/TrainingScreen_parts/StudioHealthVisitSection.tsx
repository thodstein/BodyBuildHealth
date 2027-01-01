/**
 * StudioHealthVisitSection.tsx — раздел «Визит и документы» студии «Здоровье»
 * (Training Ledger v2, HS-волна).
 *
 * V1 Подготовка к визиту: одностраничник `buildVisitReport` → автономный HTML
 *    (`renderVisitReportHtml`, печать/PDF через `printHtmlApk`) и текст
 *    (`visitReportToText`, копирование через `shareOrCopyText`), превью ключевых полей.
 * V2 Вопросы и «открытое»: детерминированные вопросы врачу (`buildVisitQuestions`)
 *    + свои вопросы/статусы «спросил/ответил» (`visit-questions.ts`, localStorage).
 * V3 Документы: реестр метаданных (`health-documents.ts`), OCR-разбор выбранного
 *    в сессии файла через существующий `processUploadedFile` → очередь импорта
 *    (`lab-import-queue.ts`) → «Подтвердить». Без выдуманных распознанных значений:
 *    нет строк — статус остаётся «вручную», очередь не пополняется.
 *
 * Все данные — из `useDataLink()` и существующих localStorage-ключей; нет данных —
 * «—» / «нет данных». Обновление после изменения localStorage — `storage` + tick.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import './StudioHealthVisit.css';
import { useDataLink } from '../../../core/data-link';
import { getAvgBp } from '../../../core/bp-hr-data';
import { PHARMA_DB } from '../../../core/pharma-database';
import { localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { printHtmlApk } from '../../../core/apk-share';
import { evaluateClinicalRiskScores, type Score2Region } from '../../../engines/clinical-risk-scores';
import { getUnifiedHealthEntries } from '../../../engines/health-diary.engine';
import { ruForm } from '../../../engines/ru-plural';
import type { HealthLensPharmaInput } from '../../../engines/studios/health-lens';
import {
  buildVisitReport,
  renderVisitReportHtml,
  visitReportToText,
  type VisitReportLabsItem,
} from '../../../engines/studios/health-visit-report';
import {
  VISIT_QUESTION_SOURCE_LABELS,
  VISIT_QUESTION_STATUSES,
  VISIT_QUESTION_STATUS_LABELS,
  VISIT_QUESTIONS_KEY,
  addUserVisitQuestion,
  buildVisitQuestions,
  loadVisitQuestionState,
  mergeVisitQuestions,
  removeUserVisitQuestion,
  setVisitQuestionStatus,
  type VisitQuestion,
  type VisitQuestionStatus,
} from '../../../engines/studios/visit-questions';
import {
  HEALTH_DOCUMENTS_KEY,
  HEALTH_DOCUMENT_KINDS,
  HEALTH_DOCUMENT_KIND_LABELS,
  HEALTH_DOCUMENT_STATUSES,
  HEALTH_DOCUMENT_STATUS_LABELS,
  addDocument,
  confirmDocument,
  enqueueDocumentLabs,
  filterDocuments,
  listDocuments,
  removeDocument,
  type HealthDocument,
  type HealthDocumentKind,
  type HealthDocumentStatus,
  type ParsedDocumentLab,
} from '../../../engines/studios/health-documents';
import { shareOrCopyText } from '../NutritionScreen_parts/IndividualPlan/planner-day-print';
import {
  ActionRow,
  EmptyState,
  Field,
  LedgerTable,
  MetricFigure,
  Note,
  SegTextTabs,
  StageTitle,
  StatusTag,
  Worksheet,
} from './StudioKit';

export interface StudioHealthVisitSectionProps {
  onOpenSection?: (section: string) => void;
}

interface ProfilePersonalLike {
  age?: unknown;
  sex?: unknown;
  height?: unknown;
  weight?: unknown;
}

interface PharmaSubstanceLike {
  id?: unknown;
  name?: unknown;
  doseMg?: unknown;
  unit?: unknown;
  route?: unknown;
}

interface SupplementLike {
  name?: unknown;
  doseMg?: unknown;
  doseUnit?: unknown;
}

interface MedicationLike {
  name?: unknown;
  doseMg?: unknown;
  doseUnit?: unknown;
  frequency?: unknown;
}

interface ProfileSettingsLike {
  personal?: ProfilePersonalLike;
  pharma?: { phase?: unknown; currentSubstances?: PharmaSubstanceLike[] };
  nutrition?: {
    currentSupplements?: SupplementLike[];
    currentMedications?: MedicationLike[];
    supplementStack?: { subs?: Array<{ id?: unknown; name?: unknown; dose?: unknown; timing?: unknown }> };
  };
  health?: { contraindications?: { diabetes?: unknown; cvd?: unknown }; previousCVD?: unknown };
  lifestyle?: { smoke?: unknown };
}

interface Score2Prefs {
  region?: Score2Region;
  smoker?: boolean | null;
  bpTx?: boolean | null;
  statin?: boolean | null;
  dmAge?: number | null;
}

const SCORE2_PREFS_KEY = 'he_score2_prefs_v1';
const SCORE2_REGIONS: readonly Score2Region[] = ['low', 'moderate', 'high', 'very_high'];
const STORAGE_KEYS = new Set<string>([
  VISIT_QUESTIONS_KEY,
  HEALTH_DOCUMENTS_KEY,
  'he_health_diary',
  'he_lab_import_queue_v1',
  SCORE2_PREFS_KEY,
]);
const AGE_FORMS = ['год', 'года', 'лет'] as const;
const MED_FREQ_LABELS: Record<string, string> = {
  daily: 'ежедневно',
  '2x_day': '2 раза в день',
  '1x_week': '1 раз в неделю',
  prn: 'по потребности',
};
const EMPTY_DOCS: HealthDocument[] = [];

function isScore2Region(v: unknown): v is Score2Region {
  return typeof v === 'string' && (SCORE2_REGIONS as readonly string[]).includes(v);
}

/** Те же предпочтения SCORE2/PREVENT, что читает блок «Риски» (`he_score2_prefs_v1`). */
function readScore2Prefs(): Score2Prefs {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SCORE2_PREFS_KEY) : null;
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const rec = parsed as Record<string, unknown>;
    const prefs: Score2Prefs = {};
    if (isScore2Region(rec.region)) prefs.region = rec.region;
    if (typeof rec.smoker === 'boolean' || rec.smoker === null) prefs.smoker = rec.smoker;
    if (typeof rec.bpTx === 'boolean' || rec.bpTx === null) prefs.bpTx = rec.bpTx;
    if (typeof rec.statin === 'boolean' || rec.statin === null) prefs.statin = rec.statin;
    if (rec.dmAge === null) prefs.dmAge = null;
    else if (typeof rec.dmAge === 'number' && Number.isFinite(rec.dmAge) && rec.dmAge > 0) prefs.dmAge = rec.dmAge;
    return prefs;
  } catch {
    return {};
  }
}

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

function fmtDate(iso?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '—';
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} КБ`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} МБ`;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function ageLabel(age: number | null): string {
  return age != null ? `${age} ${ruForm(age, AGE_FORMS)}` : '—';
}

function sexLabel(sex: 'male' | 'female' | null): string {
  return sex === 'male' ? 'мужской' : sex === 'female' ? 'женский' : '—';
}

function labStatusLabel(status: VisitReportLabsItem['status']): string {
  if (status === 'critical_high') return 'критически высоко';
  return status === 'high' ? 'выше нормы' : 'ниже нормы';
}

function docStatusTone(status: HealthDocumentStatus): 'neutral' | 'ok' | 'warn' {
  if (status === 'confirmed') return 'ok';
  if (status === 'ocr_ai') return 'warn';
  return 'neutral';
}

function questionPriorityTone(priority: VisitQuestion['priority']): 'danger' | 'warn' | 'neutral' {
  if (priority === 1) return 'danger';
  if (priority === 2) return 'warn';
  return 'neutral';
}

export const StudioHealthVisitSection: React.FC<StudioHealthVisitSectionProps> = ({ onOpenSection }) => {
  const linked = useDataLink();
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e || e.key == null || STORAGE_KEYS.has(e.key)) setTick((t) => t + 1);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const today = localIsoDate();
  const now = useMemo(() => parseLocalIsoDate(today) || new Date(), [today]);

  const settings = (linked.profile?.settings || {}) as unknown as ProfileSettingsLike;
  const personal = settings.personal || {};
  const ageNum = Number(personal.age);
  const age =
    typeof personal.age === 'number' && Number.isFinite(ageNum) && ageNum > 0 && ageNum < 130
      ? Math.round(ageNum)
      : null;
  const sex: 'male' | 'female' | null = personal.sex === 'female' ? 'female' : personal.sex === 'male' ? 'male' : null;
  const heightCm =
    typeof personal.height === 'number' && Number.isFinite(personal.height) && personal.height > 0
      ? personal.height
      : null;
  const weightKg =
    typeof personal.weight === 'number' && Number.isFinite(personal.weight) && personal.weight > 0
      ? personal.weight
      : null;
  const pharma = settings.pharma && typeof settings.pharma === 'object' ? settings.pharma : null;
  const phase = typeof pharma?.phase === 'string' ? pharma.phase : '';

  // ── Текущие препараты / лекарства / БАД — только из реальных полей профиля/курса ──
  const preparations = useMemo<Array<{ name: string; detail?: string }>>(() => {
    const out: Array<{ name: string; detail?: string }> = [];
    const pharmaDb = PHARMA_DB as unknown as Record<string, { name?: string } | undefined>;
    const rawList = Array.isArray(pharma?.currentSubstances) ? pharma!.currentSubstances! : [];
    for (const s of rawList) {
      const name = String(s?.name ?? s?.id ?? '').trim();
      if (!name) continue;
      const dose = Number(s?.doseMg);
      const unit = String(s?.unit ?? '').trim();
      const parts: string[] = [];
      if (Number.isFinite(dose) && dose > 0) {
        parts.push(`доза в профиле: ${Math.round(dose * 100) / 100}${unit ? ` ${unit}` : ''}`);
      }
      if (s?.route === 'inject') parts.push('инъекции');
      else if (s?.route === 'oral') parts.push('орально');
      out.push(parts.length > 0 ? { name, detail: parts.join(' · ') } : { name });
    }
    for (const c of Array.isArray(linked.course) ? linked.course : []) {
      const id = String(c?.substanceId ?? '').trim();
      if (!id) continue;
      const name = String(pharmaDb[id]?.name || id);
      const dose = Number(c?.doseValue);
      const unit = String(c?.doseUnit ?? '').trim();
      const detail =
        Number.isFinite(dose) && dose > 0
          ? `доза в профиле: ${Math.round(dose * 100) / 100}${unit ? ` ${unit}` : ''}`
          : undefined;
      out.push(detail ? { name, detail } : { name });
    }
    return out;
  }, [pharma, linked.course]);

  const medications = useMemo<Array<{ name: string; detail?: string }>>(() => {
    const out: Array<{ name: string; detail?: string }> = [];
    const list = Array.isArray(settings.nutrition?.currentMedications) ? settings.nutrition!.currentMedications! : [];
    for (const m of list) {
      const name = String(m?.name ?? '').trim();
      if (!name) continue;
      const dose = Number(m?.doseMg);
      const unit = String(m?.doseUnit ?? '').trim();
      const parts: string[] = [];
      if (Number.isFinite(dose) && dose > 0) parts.push(`${Math.round(dose * 100) / 100}${unit ? ` ${unit}` : ''}`);
      const freq = MED_FREQ_LABELS[String(m?.frequency ?? '')];
      if (freq) parts.push(freq);
      out.push(parts.length > 0 ? { name, detail: parts.join(' · ') } : { name });
    }
    return out;
  }, [settings.nutrition]);

  const supplements = useMemo<Array<{ name: string; detail?: string }>>(() => {
    const out: Array<{ name: string; detail?: string }> = [];
    const list = Array.isArray(settings.nutrition?.currentSupplements) ? settings.nutrition!.currentSupplements! : [];
    for (const s of list) {
      const name = String(s?.name ?? '').trim();
      if (!name) continue;
      const dose = Number(s?.doseMg);
      const unit = String(s?.doseUnit ?? '').trim();
      const detail =
        Number.isFinite(dose) && dose > 0 ? `${Math.round(dose * 100) / 100}${unit ? ` ${unit}` : ''}` : undefined;
      out.push(detail ? { name, detail } : { name });
    }
    const stack = settings.nutrition?.supplementStack?.subs;
    if (Array.isArray(stack)) {
      for (const s of stack) {
        const name = String(s?.name ?? s?.id ?? '').trim();
        if (!name) continue;
        const parts = [String(s?.dose ?? '').trim(), String(s?.timing ?? '').trim()].filter(Boolean);
        out.push(parts.length > 0 ? { name, detail: parts.join(' · ') } : { name });
      }
    }
    return out;
  }, [settings.nutrition]);

  // ── Клинические риск-скоры: те же входы, что у блока «Риски» ──
  const clinicalRisk = useMemo(() => {
    const prefs = readScore2Prefs();
    const health = settings.health;
    const profileSmoke = settings.lifestyle?.smoke === true;
    const smoker =
      prefs.smoker === null ? undefined : prefs.smoker !== undefined ? prefs.smoker : profileSmoke ? true : undefined;
    const diabetes = health?.contraindications?.diabetes === true;
    const establishedCvd = health?.contraindications?.cvd === true || health?.previousCVD === true;
    const bmi =
      heightCm !== null && weightKg !== null
        ? (() => {
            const value = weightKg / (heightCm / 100) ** 2;
            return Number.isFinite(value) && value > 0 ? Math.round(value * 10) / 10 : undefined;
          })()
        : undefined;
    let sbp: number | undefined;
    try {
      const avg = getAvgBp(7);
      if (avg && typeof avg.systolic === 'number' && Number.isFinite(avg.systolic) && avg.systolic > 0) {
        sbp = avg.systolic;
      }
    } catch {
      // дневник АД недоступен/повреждён — САД считаем отсутствующим, без суррогата
      sbp = undefined;
    }
    return evaluateClinicalRiskScores({
      labs: linked.labs,
      age: age ?? undefined,
      sex: sex ?? undefined,
      course: Array.isArray(linked.course) ? linked.course.map((c) => ({ substanceId: c?.substanceId })) : [],
      smoker,
      sbp,
      score2Region: prefs.region,
      diabetes,
      establishedCvd,
      bmi,
      bpTreat: prefs.bpTx === true ? true : prefs.bpTx === false ? false : undefined,
      statin: prefs.statin === true ? true : prefs.statin === false ? false : undefined,
      diabetesAge: prefs.dmAge ?? undefined,
    });
  }, [linked.labs, linked.course, linked.profile, tick]);

  const diaryEntries = useMemo(() => {
    try {
      return getUnifiedHealthEntries();
    } catch {
      return [];
    }
  }, [tick, linked.profile]);

  const interpretations = useMemo(() => linked.labAnalysis?.interpretations || [], [linked.labAnalysis]);

  // ── V2: вопросы и «открытое» ──
  const questionState = useMemo(() => loadVisitQuestionState(), [tick]);
  const generatedQuestions = useMemo(
    () =>
      buildVisitQuestions({
        now,
        labs: linked.labs,
        labInterpretations: interpretations,
        phase,
        risk: clinicalRisk,
        diaryEntries,
        currentPreparations: preparations.map((m) => m.name),
        currentMedications: medications.map((m) => m.name),
        currentSupplements: supplements.map((m) => m.name),
      }),
    [now, linked.labs, interpretations, phase, clinicalRisk, diaryEntries, preparations, medications, supplements],
  );
  const questions = useMemo(
    () => mergeVisitQuestions(generatedQuestions, questionState),
    [generatedQuestions, questionState],
  );

  // ── V1: отчёт ──
  const report = useMemo(
    () =>
      buildVisitReport({
        now,
        patient: { age, sex, heightCm, weightKg },
        pharma: (pharma || null) as unknown as HealthLensPharmaInput | null,
        preparations,
        medications,
        supplements,
        diaryEntries,
        labs: linked.labs,
        labInterpretations: interpretations,
        phase: phase || null,
        risk: clinicalRisk,
        questions,
      }),
    [
      now,
      age,
      sex,
      heightCm,
      weightKg,
      pharma,
      preparations,
      medications,
      supplements,
      diaryEntries,
      linked.labs,
      interpretations,
      phase,
      clinicalRisk,
      questions,
    ],
  );

  // ── V3: документы ──
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const documents = useMemo<HealthDocument[]>(() => {
    try {
      return listDocuments();
    } catch {
      return EMPTY_DOCS;
    }
  }, [tick]);

  return (
    <div className="health-visit">
      <StageTitle
        title="Визит и документы"
        hint="Подготовка к приёму, вопросы врачу и реестр документов с проверкой OCR — по вашим данным, без диагнозов."
      />

      <VisitReportWorksheet
        report={report}
        documentsCount={documents.length}
        openQuestions={questions.filter((q) => q.status === 'open').length}
        onOpenSection={onOpenSection}
      />

      <VisitQuestionsWorksheet questions={questions} onChanged={refresh} />

      <VisitDocumentsWorksheet documents={documents} onChanged={refresh} onOpenSection={onOpenSection} />
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// V1. Подготовка к визиту
// ─────────────────────────────────────────────────────────────────────────────

const VisitReportWorksheet: React.FC<{
  report: ReturnType<typeof buildVisitReport>;
  documentsCount: number;
  openQuestions: number;
  onOpenSection?: (section: string) => void;
}> = ({ report, documentsCount, openQuestions, onOpenSection }) => {
  const [actionState, setActionState] = useState<{ ok: boolean; message: string } | null>(null);

  const labColumns = [
    {
      key: 'marker',
      label: 'Маркер',
      render: (row: VisitReportLabsItem) => (
        <span className="hv-lab-cell">
          <span className="hv-lab-name">{row.name}</span> <span className="hv-lab-code">{row.code}</span>
        </span>
      ),
    },
    {
      key: 'value',
      label: 'Значение',
      align: 'right' as const,
      render: (row: VisitReportLabsItem) => (
        <span className="hv-lab-value">
          {fmtNum(row.value)}
          {row.unit ? ` ${row.unit}` : ''}
        </span>
      ),
    },
    {
      key: 'date',
      label: 'Дата',
      render: (row: VisitReportLabsItem) => <span className="hv-lab-date">{row.date ? fmtDate(row.date) : '—'}</span>,
    },
    {
      key: 'status',
      label: 'Статус',
      render: (row: VisitReportLabsItem) => (
        <StatusTag tone={row.status === 'critical_high' ? 'danger' : 'warn'}>{labStatusLabel(row.status)}</StatusTag>
      ),
    },
  ];

  const onPrint = async () => {
    try {
      const html = renderVisitReportHtml(report);
      const text = visitReportToText(report);
      const outcome = await printHtmlApk(html, 'health-visit.html', text);
      if (outcome === 'failed') {
        setActionState({
          ok: false,
          message: 'Не удалось напечатать: разрешите всплывающие окна и буфер обмена или скопируйте текст.',
        });
        return;
      }
      setActionState({
        ok: true,
        message:
          outcome === 'saved'
            ? 'Открыто окно печати (или HTML-файл сохранён в «Документы»).'
            : 'Текст отчёта скопирован — вставьте его в документ или отправьте врачу.',
      });
    } catch {
      setActionState({ ok: false, message: 'Не удалось подготовить печать отчёта.' });
    }
  };

  const onCopyText = async () => {
    try {
      const ok = await shareOrCopyText('Подготовка к визиту', visitReportToText(report));
      setActionState({
        ok,
        message: ok ? 'Текст отчёта скопирован.' : 'Не удалось скопировать — проверьте разрешение буфера обмена.',
      });
    } catch {
      setActionState({ ok: false, message: 'Не удалось скопировать текст отчёта.' });
    }
  };

  const medsAll = [
    ...report.medications.preparations,
    ...report.medications.medications,
    ...report.medications.supplements,
  ];
  const riskHigh = report.risk ? report.risk.blocks.filter((b) => b.status === 'high').length : 0;
  const riskAttention = report.risk ? report.risk.blocks.filter((b) => b.status === 'attention').length : 0;

  return (
    <Worksheet
      label="Подготовка к визиту"
      desc="Одностраничник для приёма: жалобы, препараты и БАД, анализы вне нормы, просроченная профилактика, риск-скоры и вопросы."
    >
      <div className="hv-metrics">
        <MetricFigure
          value={report.labs.outOfRange}
          label="анализов вне нормы"
          tone={
            report.labs.critical > 0
              ? 'danger'
              : report.labs.outOfRange > 0
                ? 'warn'
                : report.labs.totalMarkers > 0
                  ? 'ok'
                  : 'neutral'
          }
        />
        <MetricFigure
          value={report.prevention.overdue.length}
          label="просрочено"
          tone={report.prevention.overdue.length > 0 ? 'danger' : 'ok'}
        />
        <MetricFigure value={openQuestions} label="открытых вопросов" />
        <MetricFigure value={documentsCount} label="документов" />
      </div>

      <ul className="hv-preview" aria-label="Ключевые поля подготовки к визиту">
        <li className="hv-preview-item">
          <b>Пациент:</b> {ageLabel(report.patient.age)} · пол {sexLabel(report.patient.sex)} · линза ААС «
          {report.patient.lens.label}»{report.patient.phase ? ` · фаза ${report.patient.phase}` : ''}
        </li>
        <li className="hv-preview-item">
          <b>Жалобы за {report.complaints.windowDays} дней:</b>{' '}
          {report.complaints.zones.length > 0
            ? report.complaints.zones
                .map((z) => `${z.label} — средняя ${fmtNum(z.avg)}/10, пик ${fmtNum(z.max)}/10, ${z.days} дн.`)
                .join('; ')
            : 'нет данных'}
          {report.complaints.symptoms.length > 0
            ? ` · симптомы: ${report.complaints.symptoms.map((s) => `${s.name} (${s.count} дн.)`).join(', ')}`
            : ''}
        </li>
        <li className="hv-preview-item">
          <b>Препараты, лекарства и БАД:</b>{' '}
          {medsAll.length > 0
            ? `${medsAll.map((m) => m.name).join(', ')}${report.medications.supplements.length > 0 ? ` (в т.ч. БАД: ${report.medications.supplements.length})` : ''}`
            : 'нет данных'}
        </li>
        <li className="hv-preview-item">
          <b>Просроченная профилактика:</b>{' '}
          {report.prevention.overdue.length > 0
            ? report.prevention.overdue.map((p) => `${p.title}${p.dueDate ? ` (срок ${p.dueDate})` : ''}`).join('; ')
            : 'нет'}
        </li>
        <li className="hv-preview-item">
          <b>Риск-скоры:</b>{' '}
          {report.risk
            ? `блоков ${report.risk.blocks.length} · отклонений ${riskHigh} · внимание ${riskAttention}`
            : 'нет данных'}
        </li>
      </ul>

      <LedgerTable<VisitReportLabsItem>
        columns={labColumns}
        rows={report.labs.items}
        rowKey={(row) => `${row.code}-${row.status}`}
        ariaLabel="Последние анализы вне нормы"
        empty={
          <EmptyState
            title={report.labs.totalMarkers === 0 ? 'Анализов пока нет' : 'Отклонений вне нормы нет'}
            hint={
              report.labs.totalMarkers === 0
                ? 'Загрузите бланк в разделе «Анализы» — отклонения с датами появятся в отчёте и вопросах врачу.'
                : 'Все разобранные маркеры в пределах нормы приложения.'
            }
          />
        }
      />
      {report.labs.date ? (
        <p className="hv-muted">
          Последний бланк: {fmtDate(report.labs.date)} · маркеров: {report.labs.totalMarkers}.
        </p>
      ) : null}

      <Note tone="neutral" source="данные приложения">
        {report.disclaimer}
      </Note>

      <ActionRow>
        <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => void onPrint()}>
          Печать / PDF
        </button>
        <button type="button" className="tstudio-btn" onClick={() => void onCopyText()}>
          Скопировать текст
        </button>
        {onOpenSection ? (
          <>
            <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('labs')}>
              Открыть анализы
            </button>
            <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('prevention')}>
              Профилактика
            </button>
            <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('body')}>
              Тело и боль
            </button>
          </>
        ) : null}
      </ActionRow>
      {actionState ? (
        <p
          className="hv-status hv-report-status"
          role="status"
          data-ok={actionState.ok ? '1' : '0'}
          data-status-for="report"
        >
          {actionState.message}
        </p>
      ) : null}
    </Worksheet>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// V2. Вопросы и «открытое»
// ─────────────────────────────────────────────────────────────────────────────

const VisitQuestionsWorksheet: React.FC<{
  questions: VisitQuestion[];
  onChanged: () => void;
}> = ({ questions, onChanged }) => {
  const [filter, setFilter] = useState<'all' | VisitQuestionStatus>('all');
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const counts = useMemo(() => {
    const out: Record<'all' | VisitQuestionStatus, number> = { all: questions.length, open: 0, asked: 0, answered: 0 };
    for (const q of questions) out[q.status] += 1;
    return out;
  }, [questions]);

  const filtered = useMemo(
    () => (filter === 'all' ? questions : questions.filter((q) => q.status === filter)),
    [questions, filter],
  );

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) {
      setNotice({ ok: false, message: 'Введите текст вопроса.' });
      return;
    }
    const created = addUserVisitQuestion(draft);
    if (!created) {
      setNotice({ ok: false, message: 'Не удалось сохранить вопрос (хранилище недоступно).' });
      return;
    }
    setDraft('');
    setNotice({ ok: true, message: 'Вопрос добавлен в список.' });
    onChanged();
  };

  const onStatus = (q: VisitQuestion, status: VisitQuestionStatus) => {
    if (q.status === status) return;
    if (setVisitQuestionStatus(q.id, status)) {
      setNotice({ ok: true, message: `Статус вопроса: «${VISIT_QUESTION_STATUS_LABELS[status]}».` });
      onChanged();
    } else {
      setNotice({ ok: false, message: 'Не удалось сохранить статус вопроса.' });
    }
  };

  const onRemove = (q: VisitQuestion) => {
    if (removeUserVisitQuestion(q.id)) {
      setNotice({ ok: true, message: 'Свой вопрос удалён.' });
      onChanged();
    } else {
      setNotice({ ok: false, message: 'Не удалось удалить вопрос.' });
    }
  };

  return (
    <Worksheet
      label="Вопросы и «открытое»"
      desc="Вопросы врачу по вашим данным (анализы, профилактика, риск-скоры, жалобы, препараты/БАД) и свои вопросы; отметьте «спросил / ответил»."
    >
      <SegTextTabs<'all' | VisitQuestionStatus>
        items={[
          { id: 'all', label: `Все (${counts.all})` },
          ...VISIT_QUESTION_STATUSES.map((st) => ({
            id: st,
            label: `${VISIT_QUESTION_STATUS_LABELS[st]} (${counts[st]})`,
          })),
        ]}
        value={filter}
        onChange={setFilter}
        ariaLabel="Фильтр вопросов по статусу"
        idPrefix="hv-q-filter"
      />

      {filtered.length === 0 ? (
        <EmptyState
          title={questions.length === 0 ? 'Вопросов пока нет' : 'В этом статусе вопросов нет'}
          hint={
            questions.length === 0
              ? 'Добавьте свой вопрос ниже — он сохранится и попадёт в подготовку к визиту.'
              : 'Переключите фильтр статуса или добавьте свой вопрос.'
          }
        />
      ) : (
        <ul className="hv-q-list" aria-label="Вопросы врачу">
          {filtered.map((q) => (
            <li
              key={q.id}
              className="hv-q-item"
              data-question-id={q.id}
              data-source={q.source}
              data-priority={q.priority}
              data-status={q.status}
            >
              <div className="hv-q-head">
                <StatusTag tone={questionPriorityTone(q.priority)}>P{q.priority}</StatusTag>
                <StatusTag tone="neutral">{VISIT_QUESTION_SOURCE_LABELS[q.source]}</StatusTag>
                <StatusTag tone={q.status === 'answered' ? 'ok' : q.status === 'asked' ? 'signal' : 'neutral'}>
                  {VISIT_QUESTION_STATUS_LABELS[q.status]}
                </StatusTag>
              </div>
              <p className="hv-q-text">{q.text}</p>
              <p className="hv-q-reason">{q.reason}</p>
              <div className="hv-q-actions" role="group" aria-label={`Статус вопроса: ${q.text.slice(0, 48)}`}>
                {VISIT_QUESTION_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className="hv-chip"
                    aria-pressed={q.status === st}
                    onClick={() => onStatus(q, st)}
                  >
                    {VISIT_QUESTION_STATUS_LABELS[st]}
                  </button>
                ))}
                {q.source === 'user' ? (
                  <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onRemove(q)}>
                    Удалить
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="hv-q-form" onSubmit={onSubmit}>
        <Field
          label="Свой вопрос врачу"
          htmlFor="hv-new-question"
          hint="Например: «Нужно ли пересдать ферритин через 8 недель?». Вопрос сохраняется в этом браузере."
        >
          <div className="hv-q-form-row">
            <input
              id="hv-new-question"
              type="text"
              className="tstudio-input hv-q-input"
              placeholder="Что спросить у врача"
              aria-label="Новый вопрос врачу"
              maxLength={400}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className="tstudio-btn" data-kind="primary">
              Добавить вопрос
            </button>
          </div>
        </Field>
      </form>
      {notice ? (
        <p className="hv-status hv-q-status" role="status" data-ok={notice.ok ? '1' : '0'} data-status-for="questions">
          {notice.message}
        </p>
      ) : null}
    </Worksheet>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// V3. Документы
// ─────────────────────────────────────────────────────────────────────────────

const VisitDocumentsWorksheet: React.FC<{
  documents: HealthDocument[];
  onChanged: () => void;
  onOpenSection?: (section: string) => void;
}> = ({ documents, onChanged, onOpenSection }) => {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<HealthDocumentKind>('lab');
  const [date, setDate] = useState<string>(() => localIsoDate());
  const [clinic, setClinic] = useState('');
  const [notes, setNotes] = useState('');
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const sessionFilesRef = useRef<Map<string, File>>(new Map());
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<HealthDocumentKind | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<HealthDocumentStatus | 'all'>('all');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasSessionFile = (id: string): boolean => sessionFilesRef.current.has(id);

  const statusCounts = useMemo(() => {
    const out: Record<'all' | HealthDocumentStatus, number> = {
      all: documents.length,
      manual: 0,
      ocr_ai: 0,
      confirmed: 0,
    };
    for (const d of documents) out[d.status] += 1;
    return out;
  }, [documents]);

  const visible = useMemo(
    () => filterDocuments(documents, { kind: kindFilter, status: statusFilter, query }),
    [documents, kindFilter, statusFilter, query],
  );

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files.length > 0 ? e.target.files[0] : null;
    setPickedFile(file);
  };

  const onAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedTitle = title.trim() || (pickedFile ? pickedFile.name : '');
    if (!resolvedTitle) {
      setNotice({ ok: false, message: 'Укажите название документа или выберите файл.' });
      return;
    }
    const created = addDocument({
      title: resolvedTitle,
      kind,
      date: date || localIsoDate(),
      clinic,
      notes,
      fileName: pickedFile ? pickedFile.name : '',
      fileSize: pickedFile ? pickedFile.size : 0,
    });
    if (!created) {
      setNotice({ ok: false, message: 'Не удалось сохранить документ (хранилище недоступно).' });
      return;
    }
    if (pickedFile) sessionFilesRef.current.set(created.id, pickedFile);
    const hadFile = !!pickedFile;
    setTitle('');
    setKind('lab');
    setDate(localIsoDate());
    setClinic('');
    setNotes('');
    setPickedFile(null);
    setFileInputKey((k) => k + 1);
    setNotice({
      ok: true,
      message: hadFile
        ? `Документ «${created.title}» добавлен. Файл доступен для OCR, пока открыт этот экран.`
        : `Документ «${created.title}» добавлен без файла (только метаданные).`,
    });
    onChanged();
  };

  const onParse = async (doc: HealthDocument) => {
    const file = sessionFilesRef.current.get(doc.id);
    if (!file) {
      setNotice({
        ok: false,
        message:
          'Файл не выбран в этой сессии — выберите файл заново или внесите строки в очередь импорта вручную. Статус не изменён.',
      });
      return;
    }
    setBusyId(doc.id);
    setNotice(null);
    try {
      const { processUploadedFile } = await import('../../../core/ocr-engine');
      const result = await withTimeout(
        processUploadedFile(file, { purpose: 'labs' }),
        120000,
        'OCR не ответил за 120 секунд',
      );
      if (!mountedRef.current) return;
      const parsed: ParsedDocumentLab[] = [];
      for (const l of Array.isArray(result?.labs) ? result.labs : []) {
        if (!l || typeof l.code !== 'string' || !l.code.trim() || !Number.isFinite(Number(l.value))) continue;
        const item: ParsedDocumentLab = { code: l.code, value: Number(l.value) };
        if (l.name) item.name = l.name;
        if (l.unit) item.unit = l.unit;
        if (Number.isFinite(Number(l.refLow))) item.refLow = Number(l.refLow);
        if (Number.isFinite(Number(l.refHigh))) item.refHigh = Number(l.refHigh);
        parsed.push(item);
      }
      if (parsed.length === 0) {
        const warn = Array.isArray(result?.warnings) && result.warnings.length > 0 ? ` (${result.warnings[0]})` : '';
        setNotice({
          ok: false,
          message: `Распознать значения не удалось${warn}. В очередь импорта ничего не добавлено, статус остался «вручную».`,
        });
        return;
      }
      const res = enqueueDocumentLabs(doc.id, parsed, {
        date: result?.date || doc.date,
        source: `Документ: ${doc.fileName || doc.title} (OCR)`,
      });
      if (res.queued === 0) {
        setNotice({
          ok: false,
          message: 'Не удалось добавить распознанные строки в очередь импорта. Статус не изменён.',
        });
        return;
      }
      setNotice({
        ok: true,
        message: `Распознано строк: ${res.queued} (${res.codes.join(', ')}). Документ помечен «Распознан ИИ · проверьте», строки ждут проверки в очереди импорта.`,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : String(err);
      setNotice({
        ok: false,
        message: `OCR недоступен: ${msg}. В очередь импорта ничего не добавлено, статус остался «вручную».`,
      });
    } finally {
      if (mountedRef.current) {
        setBusyId(null);
        onChanged();
      }
    }
  };

  const onConfirm = (doc: HealthDocument) => {
    const updated = confirmDocument(doc.id);
    if (!updated) {
      setNotice({ ok: false, message: 'Не удалось подтвердить документ.' });
      return;
    }
    setNotice({ ok: true, message: `Документ «${doc.title}» подтверждён.` });
    onChanged();
  };

  const onRemove = (doc: HealthDocument) => {
    if (!removeDocument(doc.id)) {
      setNotice({ ok: false, message: 'Не удалось удалить документ.' });
      return;
    }
    sessionFilesRef.current.delete(doc.id);
    setNotice({ ok: true, message: `Документ «${doc.title}» удалён.` });
    onChanged();
  };

  return (
    <Worksheet
      label="Документы"
      desc="PDF/фото → проверка → привязка к анализам: в реестре только имя и размер файла; распознанные строки уходят в очередь импорта."
    >
      <Note tone="neutral" source="реестр he_health_documents_v1">
        Файл не сохраняется в браузере — в реестр пишутся только название, тип, дата, клиника, заметка, имя и размер
        файла. «Разобрать (OCR)» работает по файлу, выбранному в этой сессии; распознанные строки попадают в очередь
        импорта «Анализов» для проверки. Никаких выдуманных значений: не распозналось — статус остаётся «вручную».
      </Note>

      <form className="hv-doc-form" onSubmit={onAdd}>
        <div className="hv-doc-form-grid">
          <Field label="Название" htmlFor="hv-doc-title">
            <input
              id="hv-doc-title"
              type="text"
              className="tstudio-input"
              placeholder="Например: Биохимия, январь"
              aria-label="Название документа"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Дата документа" htmlFor="hv-doc-date">
            <input
              id="hv-doc-date"
              type="date"
              className="tstudio-input"
              aria-label="Дата документа"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label="Клиника" htmlFor="hv-doc-clinic">
            <input
              id="hv-doc-clinic"
              type="text"
              className="tstudio-input"
              placeholder="Лаборатория или клиника"
              aria-label="Клиника"
              maxLength={160}
              value={clinic}
              onChange={(e) => setClinic(e.target.value)}
            />
          </Field>
          <Field label="Заметка" htmlFor="hv-doc-notes">
            <input
              id="hv-doc-notes"
              type="text"
              className="tstudio-input"
              placeholder="Что внутри, что проверить"
              aria-label="Заметка к документу"
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </div>

        <div className="hv-field-row">
          <span className="hv-row-label">Тип документа</span>
          <div className="hv-chip-row" role="group" aria-label="Тип документа">
            {HEALTH_DOCUMENT_KINDS.map((k) => (
              <button key={k} type="button" className="hv-chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {HEALTH_DOCUMENT_KIND_LABELS[k]}
              </button>
            ))}
          </div>
        </div>

        <Field
          label="Файл (PDF или фото)"
          htmlFor="hv-doc-file"
          hint="В реестр сохраняются только имя и размер; содержимое в localStorage не пишется."
        >
          <input
            key={fileInputKey}
            id="hv-doc-file"
            type="file"
            accept="application/pdf,image/*"
            className="hv-file-input"
            aria-label="Файл документа"
            onChange={onPickFile}
          />
        </Field>
        {pickedFile ? (
          <p className="hv-file-picked" data-picked-file="1">
            Выбран файл: {pickedFile.name} ({formatFileSize(pickedFile.size)})
          </p>
        ) : null}

        <ActionRow>
          <button type="submit" className="tstudio-btn" data-kind="primary">
            Добавить документ
          </button>
        </ActionRow>
      </form>

      {documents.length > 0 ? (
        <div className="hv-doc-filters">
          <Field label="Поиск по названию" htmlFor="hv-doc-search">
            <input
              id="hv-doc-search"
              type="search"
              className="tstudio-input"
              placeholder="Название, клиника или файл"
              aria-label="Поиск документов"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Field>
          <div className="hv-field-row">
            <span className="hv-row-label">Тип</span>
            <div className="hv-chip-row" role="group" aria-label="Фильтр по типу документа">
              <button
                type="button"
                className="hv-chip"
                aria-pressed={kindFilter === 'all'}
                onClick={() => setKindFilter('all')}
              >
                Все типы
              </button>
              {HEALTH_DOCUMENT_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className="hv-chip"
                  aria-pressed={kindFilter === k}
                  onClick={() => setKindFilter(k)}
                >
                  {HEALTH_DOCUMENT_KIND_LABELS[k]}
                </button>
              ))}
            </div>
          </div>
          <SegTextTabs<'all' | HealthDocumentStatus>
            items={[
              { id: 'all', label: `Все (${statusCounts.all})` },
              ...HEALTH_DOCUMENT_STATUSES.map((st) => ({
                id: st,
                label: `${HEALTH_DOCUMENT_STATUS_LABELS[st]} (${statusCounts[st]})`,
              })),
            ]}
            value={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Фильтр документов по статусу"
            idPrefix="hv-doc-status"
          />
        </div>
      ) : null}

      {documents.length === 0 ? (
        <EmptyState
          title="Документов нет"
          hint="Добавьте бланк анализов, заключение или снимок — сохранятся метаданные, а PDF/фото можно разобрать через OCR и передать строки в очередь импорта."
        />
      ) : visible.length === 0 ? (
        <EmptyState title="Ничего не найдено" hint="Измените поиск или сбросьте фильтры типа/статуса." />
      ) : (
        <ul className="hv-doc-list" aria-label="Реестр документов">
          {visible.map((d) => (
            <li key={d.id} className="hv-doc" data-doc-id={d.id} data-kind={d.kind} data-status={d.status}>
              <div className="hv-doc-head">
                <strong className="hv-doc-title">{d.title}</strong>
                <StatusTag tone={docStatusTone(d.status)}>{HEALTH_DOCUMENT_STATUS_LABELS[d.status]}</StatusTag>
                <StatusTag tone="neutral">{HEALTH_DOCUMENT_KIND_LABELS[d.kind]}</StatusTag>
              </div>
              <p className="hv-doc-meta">
                {d.date ? fmtDate(d.date) : '—'}
                {d.clinic ? ` · ${d.clinic}` : ''}
                {d.fileName ? ` · ${d.fileName} (${formatFileSize(d.fileSize)})` : ' · без файла'}
              </p>
              {d.notes ? <p className="hv-doc-notes">{d.notes}</p> : null}
              {d.linkedLabCodes.length > 0 ? (
                <p className="hv-doc-links">
                  <b>Связанные анализы:</b> {d.linkedLabCodes.join(', ')}
                </p>
              ) : null}

              {d.status === 'manual' && !hasSessionFile(d.id) ? (
                <p className="hv-doc-hint">
                  Файл не выбран в этой сессии: OCR недоступен без повторного выбора файла — документ можно подтвердить
                  вручную или внести строки в очередь импорта в «Анализах».
                </p>
              ) : null}
              {d.status === 'ocr_ai' ? (
                <p className="hv-doc-hint">
                  Распознанные строки переданы в очередь импорта — проверьте значения в разделе «Анализы» и подтвердите
                  документ.
                </p>
              ) : null}

              <div className="hv-doc-actions" role="group" aria-label={`Действия с документом: ${d.title}`}>
                {d.status === 'manual' ? (
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-kind="primary"
                    disabled={busyId === d.id || !hasSessionFile(d.id)}
                    onClick={() => void onParse(d)}
                  >
                    {busyId === d.id ? 'Распознаём…' : 'Разобрать (OCR)'}
                  </button>
                ) : null}
                {d.status !== 'confirmed' ? (
                  <button type="button" className="tstudio-btn" onClick={() => onConfirm(d)}>
                    Подтвердить
                  </button>
                ) : null}
                {d.status === 'ocr_ai' && onOpenSection ? (
                  <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('labs')}>
                    Открыть очередь импорта
                  </button>
                ) : null}
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onRemove(d)}>
                  Удалить
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {notice ? (
        <p
          className="hv-status hv-doc-status"
          role="status"
          data-ok={notice.ok ? '1' : '0'}
          data-status-for="documents"
        >
          {notice.message}
        </p>
      ) : null}
    </Worksheet>
  );
};

export default StudioHealthVisitSection;
