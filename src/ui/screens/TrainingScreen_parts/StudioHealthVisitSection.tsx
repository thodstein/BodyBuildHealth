/**
 * StudioHealthVisitSection.tsx — раздел «Визит и документы» студии «Здоровье»
 * (Training Ledger v2, HS-волна).
 *
 * V1 Подготовка к визиту: одностраничник `buildVisitReport` → автономный HTML
 *    (`renderVisitReportHtml`, печать/PDF через `printHtmlApk`) и текст
 *    (`visitReportToText`, копирование через `shareOrCopyText`), превью ключевых полей.
 * V2 Вопросы и «открытое»: детерминированные вопросы врачу (`buildVisitQuestions`)
 *    + свои вопросы/статусы «спросил/ответил» (`visit-questions.ts`, localStorage).
 * V3 Документы: реестр метаданных (`health-documents.ts`), сам файл — локально
 *    в IndexedDB (`health-document-files.ts`, до 25 МБ), OCR-разбор сохранённого
 *    или выбранного в сессии файла через существующий `processUploadedFile` →
 *    очередь импорта (`lab-import-queue.ts`) → «Подтвердить». Без выдуманных
 *    распознанных значений: нет строк — статус остаётся «вручную», очередь не
 *    пополняется.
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
import {
  HEALTH_DOCUMENT_FILE_MAX_BYTES,
  listDocumentFileIds,
  loadDocumentFile,
  removeDocumentFile,
  saveDocumentFile,
} from '../../../engines/studios/health-document-files';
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
import { useHealthT } from './health-studio-i18n';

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
const MED_FREQ_LABELS_EN: Record<string, string> = {
  daily: 'daily',
  '2x_day': 'twice a day',
  '1x_week': 'once a week',
  prn: 'as needed',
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

function formatFileSize(bytes: number, t: (ru: string, en: string) => string): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return t('0 Б', '0 B');
  if (bytes < 1024) return `${Math.round(bytes)} ${t('Б', 'B')}`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} ${t('КБ', 'KB')}`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} ${t('МБ', 'MB')}`;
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

function ageLabel(age: number | null, t: (ru: string, en: string) => string): string {
  if (age == null) return '—';
  return t(`${age} ${ruForm(age, AGE_FORMS)}`, `${age} ${age === 1 ? 'year' : 'years'}`);
}

function sexLabel(sex: 'male' | 'female' | null, t: (ru: string, en: string) => string): string {
  return sex === 'male' ? t('мужской', 'male') : sex === 'female' ? t('женский', 'female') : '—';
}

function labStatusLabel(status: VisitReportLabsItem['status'], t: (ru: string, en: string) => string): string {
  if (status === 'critical_high') return t('критически высоко', 'critically high');
  return status === 'high' ? t('выше нормы', 'above normal') : t('ниже нормы', 'below normal');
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
  const { t } = useHealthT();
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
        const doseText = `${Math.round(dose * 100) / 100}${unit ? ` ${unit}` : ''}`;
        parts.push(t(`доза в профиле: ${doseText}`, `profile dose: ${doseText}`));
      }
      if (s?.route === 'inject') parts.push(t('инъекции', 'injections'));
      else if (s?.route === 'oral') parts.push(t('орально', 'oral'));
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
          ? t(
              `доза в профиле: ${Math.round(dose * 100) / 100}${unit ? ` ${unit}` : ''}`,
              `profile dose: ${Math.round(dose * 100) / 100}${unit ? ` ${unit}` : ''}`,
            )
          : undefined;
      out.push(detail ? { name, detail } : { name });
    }
    return out;
  }, [pharma, linked.course, t]);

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
      const freqKey = String(m?.frequency ?? '');
      const freq = MED_FREQ_LABELS[freqKey];
      if (freq) parts.push(t(freq, MED_FREQ_LABELS_EN[freqKey] || freq));
      out.push(parts.length > 0 ? { name, detail: parts.join(' · ') } : { name });
    }
    return out;
  }, [settings.nutrition, t]);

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
        title={t('Визит и документы', 'Visit & docs')}
        hint={t(
          'Подготовка к приёму, вопросы врачу и реестр документов с проверкой OCR — по вашим данным, без диагнозов.',
          'Visit prep, questions for the doctor and document registry with OCR check — from your data, no diagnoses.',
        )}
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
  const { t } = useHealthT();
  const [actionState, setActionState] = useState<{ ok: boolean; message: string } | null>(null);

  const labColumns = [
    {
      key: 'marker',
      label: t('Маркер', 'Marker'),
      render: (row: VisitReportLabsItem) => (
        <span className="hv-lab-cell">
          <span className="hv-lab-name">{row.name}</span> <span className="hv-lab-code">{row.code}</span>
        </span>
      ),
    },
    {
      key: 'value',
      label: t('Значение', 'Value'),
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
      label: t('Дата', 'Date'),
      render: (row: VisitReportLabsItem) => <span className="hv-lab-date">{row.date ? fmtDate(row.date) : '—'}</span>,
    },
    {
      key: 'status',
      label: t('Статус', 'Status'),
      render: (row: VisitReportLabsItem) => (
        <StatusTag tone={row.status === 'critical_high' ? 'danger' : 'warn'}>{labStatusLabel(row.status, t)}</StatusTag>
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
          message: t(
            'Не удалось напечатать: разрешите всплывающие окна и буфер обмена или скопируйте текст.',
            'Could not print: allow pop-ups and clipboard or copy the text.',
          ),
        });
        return;
      }
      setActionState({
        ok: true,
        message:
          outcome === 'saved'
            ? t(
                'Открыто окно печати (или HTML-файл сохранён в «Документы»).',
                'Print window opened (or HTML file saved to “Documents”).',
              )
            : t(
                'Текст отчёта скопирован — вставьте его в документ или отправьте врачу.',
                'Report text copied — paste it into a document or send it to your doctor.',
              ),
      });
    } catch {
      setActionState({
        ok: false,
        message: t('Не удалось подготовить печать отчёта.', 'Could not prepare report print.'),
      });
    }
  };

  const onCopyText = async () => {
    try {
      const ok = await shareOrCopyText(t('Подготовка к визиту', 'Visit prep'), visitReportToText(report));
      setActionState({
        ok,
        message: ok
          ? t('Текст отчёта скопирован.', 'Report text copied.')
          : t(
              'Не удалось скопировать — проверьте разрешение буфера обмена.',
              'Could not copy — check clipboard permission.',
            ),
      });
    } catch {
      setActionState({ ok: false, message: t('Не удалось скопировать текст отчёта.', 'Could not copy report text.') });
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
      label={t('Подготовка к визиту', 'Visit prep')}
      desc={t(
        'Одностраничник для приёма: жалобы, препараты и БАД, анализы вне нормы, просроченная профилактика, риск-скоры и вопросы.',
        'One-pager for the appointment: complaints, meds and supplements, out-of-range labs, overdue prevention, risk scores and questions.',
      )}
    >
      <div className="hv-metrics">
        <MetricFigure
          value={report.labs.outOfRange}
          label={t('анализов вне нормы', 'out-of-range labs')}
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
          label={t('просрочено', 'overdue')}
          tone={report.prevention.overdue.length > 0 ? 'danger' : 'ok'}
        />
        <MetricFigure value={openQuestions} label={t('открытых вопросов', 'open questions')} />
        <MetricFigure value={documentsCount} label={t('документов', 'documents')} />
      </div>

      <ul className="hv-preview" aria-label={t('Ключевые поля подготовки к визиту', 'Key visit prep fields')}>
        <li className="hv-preview-item">
          <b>{t('Пациент:', 'Patient:')}</b> {ageLabel(report.patient.age, t)} · {t('пол', 'sex')}{' '}
          {sexLabel(report.patient.sex, t)} · {t('линза ААС', 'AAS lens')} «{report.patient.lens.label}»
          {report.patient.phase ? ` · ${t('фаза', 'phase')} ${report.patient.phase}` : ''}
        </li>
        <li className="hv-preview-item">
          <b>
            {t(
              `Жалобы за ${report.complaints.windowDays} дней:`,
              `Complaints over ${report.complaints.windowDays} days:`,
            )}
          </b>{' '}
          {report.complaints.zones.length > 0
            ? report.complaints.zones
                .map((z) =>
                  t(
                    `${z.label} — средняя ${fmtNum(z.avg)}/10, пик ${fmtNum(z.max)}/10, ${z.days} дн.`,
                    `${z.label} — average ${fmtNum(z.avg)}/10, peak ${fmtNum(z.max)}/10, ${z.days} days`,
                  ),
                )
                .join('; ')
            : t('нет данных', 'no data')}
          {report.complaints.symptoms.length > 0
            ? ` · ${t('симптомы:', 'symptoms:')} ${report.complaints.symptoms
                .map((s) => t(`${s.name} (${s.count} дн.)`, `${s.name} (${s.count} days)`))
                .join(', ')}`
            : ''}
        </li>
        <li className="hv-preview-item">
          <b>{t('Препараты, лекарства и БАД:', 'Meds, medications and supplements:')}</b>{' '}
          {medsAll.length > 0
            ? `${medsAll.map((m) => m.name).join(', ')}${
                report.medications.supplements.length > 0
                  ? t(
                      ` (в т.ч. БАД: ${report.medications.supplements.length})`,
                      ` (incl. supplements: ${report.medications.supplements.length})`,
                    )
                  : ''
              }`
            : t('нет данных', 'no data')}
        </li>
        <li className="hv-preview-item">
          <b>{t('Просроченная профилактика:', 'Overdue prevention:')}</b>{' '}
          {report.prevention.overdue.length > 0
            ? report.prevention.overdue
                .map((p) =>
                  t(
                    `${p.title}${p.dueDate ? ` (срок ${p.dueDate})` : ''}`,
                    `${p.title}${p.dueDate ? ` (due ${p.dueDate})` : ''}`,
                  ),
                )
                .join('; ')
            : t('нет', 'none')}
        </li>
        <li className="hv-preview-item">
          <b>{t('Риск-скоры:', 'Risk scores:')}</b>{' '}
          {report.risk
            ? t(
                `блоков ${report.risk.blocks.length} · отклонений ${riskHigh} · внимание ${riskAttention}`,
                `blocks ${report.risk.blocks.length} · high ${riskHigh} · attention ${riskAttention}`,
              )
            : t('нет данных', 'no data')}
        </li>
      </ul>

      <LedgerTable<VisitReportLabsItem>
        columns={labColumns}
        rows={report.labs.items}
        rowKey={(row) => `${row.code}-${row.status}`}
        ariaLabel={t('Последние анализы вне нормы', 'Latest out-of-range labs')}
        empty={
          <EmptyState
            title={
              report.labs.totalMarkers === 0
                ? t('Анализов пока нет', 'No labs yet')
                : t('Отклонений вне нормы нет', 'No out-of-range deviations')
            }
            hint={
              report.labs.totalMarkers === 0
                ? t(
                    'Загрузите бланк в разделе «Анализы» — отклонения с датами появятся в отчёте и вопросах врачу.',
                    'Upload a lab report in the “Labs” section — deviations with dates will appear in the report and doctor questions.',
                  )
                : t(
                    'Все разобранные маркеры в пределах нормы приложения.',
                    'All parsed markers are within the app reference range.',
                  )
            }
          />
        }
      />
      {report.labs.date ? (
        <p className="hv-muted">
          {t(
            `Последний бланк: ${fmtDate(report.labs.date)} · маркеров: ${report.labs.totalMarkers}.`,
            `Last lab report: ${fmtDate(report.labs.date)} · markers: ${report.labs.totalMarkers}.`,
          )}
        </p>
      ) : null}

      <Note tone="neutral" source={t('данные приложения', 'app data')}>
        {report.disclaimer}
      </Note>

      <ActionRow>
        <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => void onPrint()}>
          {t('Печать / PDF', 'Print / PDF')}
        </button>
        <button type="button" className="tstudio-btn" onClick={() => void onCopyText()}>
          {t('Скопировать текст', 'Copy text')}
        </button>
        {onOpenSection ? (
          <>
            <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('labs')}>
              {t('Открыть анализы', 'Open labs')}
            </button>
            <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('prevention')}>
              {t('Профилактика', 'Prevention')}
            </button>
            <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('body')}>
              {t('Тело и боль', 'Body & pain')}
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
  const { t } = useHealthT();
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
      setNotice({ ok: false, message: t('Введите текст вопроса.', 'Enter question text.') });
      return;
    }
    const created = addUserVisitQuestion(draft);
    if (!created) {
      setNotice({
        ok: false,
        message: t(
          'Не удалось сохранить вопрос (хранилище недоступно).',
          'Could not save the question (storage unavailable).',
        ),
      });
      return;
    }
    setDraft('');
    setNotice({ ok: true, message: t('Вопрос добавлен в список.', 'Question added to the list.') });
    onChanged();
  };

  const onStatus = (q: VisitQuestion, status: VisitQuestionStatus) => {
    if (q.status === status) return;
    if (setVisitQuestionStatus(q.id, status)) {
      setNotice({
        ok: true,
        message: t(
          `Статус вопроса: «${VISIT_QUESTION_STATUS_LABELS[status]}».`,
          `Question status: “${VISIT_QUESTION_STATUS_LABELS[status]}”.`,
        ),
      });
      onChanged();
    } else {
      setNotice({
        ok: false,
        message: t('Не удалось сохранить статус вопроса.', 'Could not save the question status.'),
      });
    }
  };

  const onRemove = (q: VisitQuestion) => {
    if (removeUserVisitQuestion(q.id)) {
      setNotice({ ok: true, message: t('Свой вопрос удалён.', 'Your question removed.') });
      onChanged();
    } else {
      setNotice({ ok: false, message: t('Не удалось удалить вопрос.', 'Could not remove the question.') });
    }
  };

  return (
    <Worksheet
      label={t('Вопросы и «открытое»', 'Questions & open items')}
      desc={t(
        'Вопросы врачу по вашим данным (анализы, профилактика, риск-скоры, жалобы, препараты/БАД) и свои вопросы; отметьте «спросил / ответил».',
        'Questions for the doctor from your data (labs, prevention, risk scores, complaints, meds/supplements) and your own questions; mark “asked / answered”.',
      )}
    >
      <SegTextTabs<'all' | VisitQuestionStatus>
        items={[
          { id: 'all', label: t(`Все (${counts.all})`, `All (${counts.all})`) },
          ...VISIT_QUESTION_STATUSES.map((st) => ({
            id: st,
            label: `${VISIT_QUESTION_STATUS_LABELS[st]} (${counts[st]})`,
          })),
        ]}
        value={filter}
        onChange={setFilter}
        ariaLabel={t('Фильтр вопросов по статусу', 'Question filter by status')}
        idPrefix="hv-q-filter"
      />

      {filtered.length === 0 ? (
        <EmptyState
          title={
            questions.length === 0
              ? t('Вопросов пока нет', 'No questions yet')
              : t('В этом статусе вопросов нет', 'No questions with this status')
          }
          hint={
            questions.length === 0
              ? t(
                  'Добавьте свой вопрос ниже — он сохранится и попадёт в подготовку к визиту.',
                  'Add your own question below — it will be saved and included in the visit prep.',
                )
              : t(
                  'Переключите фильтр статуса или добавьте свой вопрос.',
                  'Change the status filter or add your own question.',
                )
          }
        />
      ) : (
        <ul className="hv-q-list" aria-label={t('Вопросы врачу', 'Questions for the doctor')}>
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
              <div
                className="hv-q-actions"
                role="group"
                aria-label={t(`Статус вопроса: ${q.text.slice(0, 48)}`, `Question status: ${q.text.slice(0, 48)}`)}
              >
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
                    {t('Удалить', 'Delete')}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="hv-q-form" onSubmit={onSubmit}>
        <Field
          label={t('Свой вопрос врачу', 'Your question for the doctor')}
          htmlFor="hv-new-question"
          hint={t(
            'Например: «Нужно ли пересдать ферритин через 8 недель?». Вопрос сохраняется в этом браузере.',
            'For example: “Should I retest ferritin in 8 weeks?”. The question is saved in this browser.',
          )}
        >
          <div className="hv-q-form-row">
            <input
              id="hv-new-question"
              type="text"
              className="tstudio-input hv-q-input"
              placeholder={t('Что спросить у врача', 'What to ask the doctor')}
              aria-label={t('Новый вопрос врачу', 'New question for the doctor')}
              maxLength={400}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className="tstudio-btn" data-kind="primary">
              {t('Добавить вопрос', 'Add question')}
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
  const { t } = useHealthT();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<HealthDocumentKind>('lab');
  const [date, setDate] = useState<string>(() => localIsoDate());
  const [clinic, setClinic] = useState('');
  const [notes, setNotes] = useState('');
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const sessionFilesRef = useRef<Map<string, File>>(new Map());
  const [storedIds, setStoredIds] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<HealthDocumentKind | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<HealthDocumentStatus | 'all'>('all');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const removedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    void (async () => {
      let ids: string[] = [];
      try {
        ids = await listDocumentFileIds();
      } catch {
        ids = [];
      }
      if (cancelled || !mountedRef.current) return;
      setStoredIds(new Set(ids));
    })();
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, []);

  const hasSessionFile = (id: string): boolean => sessionFilesRef.current.has(id);
  const hasFileFor = (id: string): boolean => hasSessionFile(id) || storedIds.has(id);
  const rememberStoredId = (id: string) => {
    setStoredIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };
  const forgetStoredId = (id: string) => {
    setStoredIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const persistPickedFile = async (docId: string, file: File, docTitle: string) => {
    let saved = false;
    try {
      saved = await saveDocumentFile(docId, file, { name: file.name });
    } catch {
      saved = false;
    }
    if (!mountedRef.current) return;
    if (removedIdsRef.current.has(docId)) {
      void removeDocumentFile(docId);
      return;
    }
    if (saved) {
      rememberStoredId(docId);
      setNotice({
        ok: true,
        message: t(
          `Документ «${docTitle}» добавлен. Файл сохранён локально на этом устройстве — OCR доступен и после перезагрузки.`,
          `Document “${docTitle}” added. The file is saved locally on this device — OCR is available after reload too.`,
        ),
      });
    } else {
      setNotice({
        ok: false,
        message: t(
          `Документ «${docTitle}» добавлен. Файл сохранить не удалось (в этой сессии OCR доступен, после перезагрузки — нет).`,
          `Document “${docTitle}” added. The file could not be saved (OCR works in this session, not after reload).`,
        ),
      });
    }
  };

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
      setNotice({
        ok: false,
        message: t('Укажите название документа или выберите файл.', 'Enter a document title or choose a file.'),
      });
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
      setNotice({
        ok: false,
        message: t(
          'Не удалось сохранить документ (хранилище недоступно).',
          'Could not save the document (storage unavailable).',
        ),
      });
      return;
    }
    const fileToSave = pickedFile;
    if (fileToSave) sessionFilesRef.current.set(created.id, fileToSave);
    setTitle('');
    setKind('lab');
    setDate(localIsoDate());
    setClinic('');
    setNotes('');
    setPickedFile(null);
    setFileInputKey((k) => k + 1);
    setNotice({
      ok: true,
      message: fileToSave
        ? t(
            `Документ «${created.title}» добавлен. Сохраняем файл локально на этом устройстве…`,
            `Document “${created.title}” added. Saving the file locally on this device…`,
          )
        : t(
            `Документ «${created.title}» добавлен без файла (только метаданные).`,
            `Document “${created.title}” added without a file (metadata only).`,
          ),
    });
    if (fileToSave) void persistPickedFile(created.id, fileToSave, created.title);
    onChanged();
  };

  const onParse = async (doc: HealthDocument) => {
    setBusyId(doc.id);
    setNotice(null);
    let file: File | null = sessionFilesRef.current.get(doc.id) || null;
    if (!file) {
      try {
        file = await loadDocumentFile(doc.id);
      } catch {
        file = null;
      }
      if (!mountedRef.current) return;
      if (!file) {
        setBusyId(null);
        setNotice({
          ok: false,
          message: t(
            'Файл не найден на этом устройстве — выберите файл заново при добавлении документа или внесите строки в очередь импорта вручную. Статус не изменён.',
            'File not found on this device — choose the file again when adding the document or enter rows into the import queue manually. Status unchanged.',
          ),
        });
        return;
      }
      sessionFilesRef.current.set(doc.id, file);
      rememberStoredId(doc.id);
    }
    try {
      const { processUploadedFile } = await import('../../../core/ocr-engine');
      const result = await withTimeout(
        processUploadedFile(file, { purpose: 'labs' }),
        120000,
        t('OCR не ответил за 120 секунд', 'OCR did not respond within 120 seconds'),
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
          message: t(
            `Распознать значения не удалось${warn}. В очередь импорта ничего не добавлено, статус остался «вручную».`,
            `Could not recognise values${warn}. Nothing was added to the import queue, status stays “manual”.`,
          ),
        });
        return;
      }
      const res = enqueueDocumentLabs(doc.id, parsed, {
        date: result?.date || doc.date,
        source: t(`Документ: ${doc.fileName || doc.title} (OCR)`, `Document: ${doc.fileName || doc.title} (OCR)`),
      });
      if (res.queued === 0) {
        setNotice({
          ok: false,
          message: t(
            'Не удалось добавить распознанные строки в очередь импорта. Статус не изменён.',
            'Could not add recognised rows to the import queue. Status unchanged.',
          ),
        });
        return;
      }
      setNotice({
        ok: true,
        message: t(
          `Распознано строк: ${res.queued} (${res.codes.join(', ')}). Документ помечен «Распознан ИИ · проверьте», строки ждут проверки в очереди импорта.`,
          `Recognised rows: ${res.queued} (${res.codes.join(', ')}). Document marked “AI recognised · check”, rows await review in the import queue.`,
        ),
      });
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : String(err);
      setNotice({
        ok: false,
        message: t(
          `OCR недоступен: ${msg}. В очередь импорта ничего не добавлено, статус остался «вручную».`,
          `OCR unavailable: ${msg}. Nothing was added to the import queue, status stays “manual”.`,
        ),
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
      setNotice({ ok: false, message: t('Не удалось подтвердить документ.', 'Could not confirm the document.') });
      return;
    }
    setNotice({
      ok: true,
      message: t(`Документ «${doc.title}» подтверждён.`, `Document “${doc.title}” confirmed.`),
    });
    onChanged();
  };

  const onRemove = (doc: HealthDocument) => {
    if (!removeDocument(doc.id)) {
      setNotice({ ok: false, message: t('Не удалось удалить документ.', 'Could not delete the document.') });
      return;
    }
    removedIdsRef.current.add(doc.id);
    sessionFilesRef.current.delete(doc.id);
    void removeDocumentFile(doc.id);
    forgetStoredId(doc.id);
    setNotice({ ok: true, message: t(`Документ «${doc.title}» удалён.`, `Document “${doc.title}” deleted.`) });
    onChanged();
  };

  return (
    <Worksheet
      label={t('Документы', 'Documents')}
      desc={t(
        'PDF/фото → проверка → привязка к анализам: в реестре метаданные, файл — локально на этом устройстве; распознанные строки уходят в очередь импорта.',
        'PDF/photo → check → link to labs: metadata in the registry, file stored locally on this device; recognised rows go to the import queue.',
      )}
    >
      <Note
        tone="neutral"
        source={t(
          'реестр he_health_documents_v1 (localStorage) · файлы в IndexedDB на этом устройстве',
          'registry he_health_documents_v1 (localStorage) · files in IndexedDB on this device',
        )}
      >
        {t(
          `В реестре хранятся только метаданные: название, тип, дата, клиника, заметка, имя и размер файла. Сам файл (PDF или фото, до ${formatFileSize(HEALTH_DOCUMENT_FILE_MAX_BYTES, t)}) сохраняется локально на этом устройстве в IndexedDB — на сервер ничего не уходит. «Разобрать (OCR)» работает по сохранённому файлу и после перезагрузки: распознанные строки попадают в очередь импорта «Анализов» для проверки. Никаких выдуманных значений: не распозналось — статус остаётся «вручную».`,
          `The registry stores metadata only: title, type, date, clinic, note, file name and size. The file itself (PDF or photo, up to ${formatFileSize(HEALTH_DOCUMENT_FILE_MAX_BYTES, t)}) is stored locally on this device in IndexedDB — nothing goes to a server. “Parse (OCR)” works on the saved file even after reload: recognised rows go to the “Labs” import queue for review. No invented values: if nothing was recognised, the status stays “manual”.`,
        )}
      </Note>

      <form className="hv-doc-form" onSubmit={onAdd}>
        <div className="hv-doc-form-grid">
          <Field label={t('Название', 'Title')} htmlFor="hv-doc-title">
            <input
              id="hv-doc-title"
              type="text"
              className="tstudio-input"
              placeholder={t('Например: Биохимия, январь', 'For example: Biochemistry, January')}
              aria-label={t('Название документа', 'Document title')}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label={t('Дата документа', 'Document date')} htmlFor="hv-doc-date">
            <input
              id="hv-doc-date"
              type="date"
              className="tstudio-input"
              aria-label={t('Дата документа', 'Document date')}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label={t('Клиника', 'Clinic')} htmlFor="hv-doc-clinic">
            <input
              id="hv-doc-clinic"
              type="text"
              className="tstudio-input"
              placeholder={t('Лаборатория или клиника', 'Laboratory or clinic')}
              aria-label={t('Клиника', 'Clinic')}
              maxLength={160}
              value={clinic}
              onChange={(e) => setClinic(e.target.value)}
            />
          </Field>
          <Field label={t('Заметка', 'Note')} htmlFor="hv-doc-notes">
            <input
              id="hv-doc-notes"
              type="text"
              className="tstudio-input"
              placeholder={t('Что внутри, что проверить', 'What is inside, what to check')}
              aria-label={t('Заметка к документу', 'Document note')}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </div>

        <div className="hv-field-row">
          <span className="hv-row-label">{t('Тип документа', 'Document type')}</span>
          <div className="hv-chip-row" role="group" aria-label={t('Тип документа', 'Document type')}>
            {HEALTH_DOCUMENT_KINDS.map((k) => (
              <button key={k} type="button" className="hv-chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {HEALTH_DOCUMENT_KIND_LABELS[k]}
              </button>
            ))}
          </div>
        </div>

        <Field
          label={t('Файл (PDF или фото)', 'File (PDF or photo)')}
          htmlFor="hv-doc-file"
          hint={t(
            `Файл до ${formatFileSize(HEALTH_DOCUMENT_FILE_MAX_BYTES, t)} сохраняется локально на этом устройстве (IndexedDB); в localStorage — только имя и размер.`,
            `File up to ${formatFileSize(HEALTH_DOCUMENT_FILE_MAX_BYTES, t)} is stored locally on this device (IndexedDB); localStorage keeps only the name and size.`,
          )}
        >
          <input
            key={fileInputKey}
            id="hv-doc-file"
            type="file"
            accept="application/pdf,image/*"
            className="hv-file-input"
            aria-label={t('Файл документа', 'Document file')}
            onChange={onPickFile}
          />
        </Field>
        {pickedFile ? (
          <p className="hv-file-picked" data-picked-file="1">
            {t('Выбран файл:', 'File selected:')} {pickedFile.name} ({formatFileSize(pickedFile.size, t)})
          </p>
        ) : null}

        <ActionRow>
          <button type="submit" className="tstudio-btn" data-kind="primary">
            {t('Добавить документ', 'Add document')}
          </button>
        </ActionRow>
      </form>

      {documents.length > 0 ? (
        <div className="hv-doc-filters">
          <Field label={t('Поиск по названию', 'Search by title')} htmlFor="hv-doc-search">
            <input
              id="hv-doc-search"
              type="search"
              className="tstudio-input"
              placeholder={t('Название, клиника или файл', 'Title, clinic or file')}
              aria-label={t('Поиск документов', 'Search documents')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Field>
          <div className="hv-field-row">
            <span className="hv-row-label">{t('Тип', 'Type')}</span>
            <div
              className="hv-chip-row"
              role="group"
              aria-label={t('Фильтр по типу документа', 'Filter by document type')}
            >
              <button
                type="button"
                className="hv-chip"
                aria-pressed={kindFilter === 'all'}
                onClick={() => setKindFilter('all')}
              >
                {t('Все типы', 'All types')}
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
              { id: 'all', label: t(`Все (${statusCounts.all})`, `All (${statusCounts.all})`) },
              ...HEALTH_DOCUMENT_STATUSES.map((st) => ({
                id: st,
                label: `${HEALTH_DOCUMENT_STATUS_LABELS[st]} (${statusCounts[st]})`,
              })),
            ]}
            value={statusFilter}
            onChange={setStatusFilter}
            ariaLabel={t('Фильтр документов по статусу', 'Document filter by status')}
            idPrefix="hv-doc-status"
          />
        </div>
      ) : null}

      {documents.length === 0 ? (
        <EmptyState
          title={t('Документов нет', 'No documents')}
          hint={t(
            'Добавьте бланк анализов, заключение или снимок — сохранятся метаданные, а PDF/фото можно разобрать через OCR и передать строки в очередь импорта.',
            'Add a lab report, conclusion or scan — metadata will be saved, and a PDF/photo can be parsed via OCR and sent to the import queue.',
          )}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          title={t('Ничего не найдено', 'Nothing found')}
          hint={t(
            'Измените поиск или сбросьте фильтры типа/статуса.',
            'Change the search or reset the type/status filters.',
          )}
        />
      ) : (
        <ul className="hv-doc-list" aria-label={t('Реестр документов', 'Document registry')}>
          {visible.map((d) => (
            <li
              key={d.id}
              className="hv-doc"
              data-doc-id={d.id}
              data-kind={d.kind}
              data-status={d.status}
              data-stored-file={storedIds.has(d.id) ? '1' : '0'}
            >
              <div className="hv-doc-head">
                <strong className="hv-doc-title">{d.title}</strong>
                <StatusTag tone={docStatusTone(d.status)}>{HEALTH_DOCUMENT_STATUS_LABELS[d.status]}</StatusTag>
                <StatusTag tone="neutral">{HEALTH_DOCUMENT_KIND_LABELS[d.kind]}</StatusTag>
              </div>
              <p className="hv-doc-meta">
                {d.date ? fmtDate(d.date) : '—'}
                {d.clinic ? ` · ${d.clinic}` : ''}
                {d.fileName ? ` · ${d.fileName} (${formatFileSize(d.fileSize, t)})` : ` · ${t('без файла', 'no file')}`}
              </p>
              {d.notes ? <p className="hv-doc-notes">{d.notes}</p> : null}
              {d.linkedLabCodes.length > 0 ? (
                <p className="hv-doc-links">
                  <b>{t('Связанные анализы:', 'Linked labs:')}</b> {d.linkedLabCodes.join(', ')}
                </p>
              ) : null}

              {storedIds.has(d.id) ? (
                <p className="hv-doc-hint" data-stored-file="1">
                  {t(
                    'Файл сохранён локально на этом устройстве — OCR доступен и после перезагрузки.',
                    'The file is saved locally on this device — OCR is available after reload too.',
                  )}
                </p>
              ) : null}
              {d.status === 'manual' && !hasFileFor(d.id) ? (
                <p className="hv-doc-hint">
                  {t(
                    'Файл не найден на этом устройстве: чтобы разобрать документ через OCR, добавьте файл заново; документ можно подтвердить вручную или внести строки в очередь импорта в «Анализах».',
                    'File not found on this device: to parse the document via OCR, add the file again; you can confirm the document manually or enter rows into the import queue in “Labs”.',
                  )}
                </p>
              ) : null}
              {d.status === 'ocr_ai' ? (
                <p className="hv-doc-hint">
                  {t(
                    'Распознанные строки переданы в очередь импорта — проверьте значения в разделе «Анализы» и подтвердите документ.',
                    'Recognised rows were sent to the import queue — check the values in the “Labs” section and confirm the document.',
                  )}
                </p>
              ) : null}

              <div
                className="hv-doc-actions"
                role="group"
                aria-label={t(`Действия с документом: ${d.title}`, `Document actions: ${d.title}`)}
              >
                {d.status === 'manual' ? (
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-kind="primary"
                    disabled={busyId === d.id || !hasFileFor(d.id)}
                    onClick={() => void onParse(d)}
                  >
                    {busyId === d.id ? t('Распознаём…', 'Recognising…') : t('Разобрать (OCR)', 'Parse (OCR)')}
                  </button>
                ) : null}
                {d.status !== 'confirmed' ? (
                  <button type="button" className="tstudio-btn" onClick={() => onConfirm(d)}>
                    {t('Подтвердить', 'Confirm')}
                  </button>
                ) : null}
                {d.status === 'ocr_ai' && onOpenSection ? (
                  <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('labs')}>
                    {t('Открыть очередь импорта', 'Open import queue')}
                  </button>
                ) : null}
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onRemove(d)}>
                  {t('Удалить', 'Delete')}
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
