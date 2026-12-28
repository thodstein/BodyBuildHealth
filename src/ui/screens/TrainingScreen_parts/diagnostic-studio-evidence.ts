/**
 * diagnostic-studio-evidence.ts — реестр доказательности студии (волна 5).
 *
 * Правило студии: рядом с порогом/нормой/утверждением либо проверяемый
 * источник (PMID/DOI/URL + уровень + дата сверки), либо честное «нет данных».
 * Никаких чисел «из головы»: то, что не подтверждено внешним источником,
 * остаётся без числа и помечается «нет данных».
 *
 * Источники сверены 28.12.2026 по `docs/DIAGNOSTIC-STUDIO-RESEARCH-2026-12-28.md`
 * (Europe PMC / WHO / официальные страницы). Это ориентиры и рамки, а не
 * диагноз и не индивидуальная рекомендация.
 */
import type { DiagStageId } from './diagnostic-studio-model';

export interface DiagEvidenceEntry {
  id: string;
  /** Короткое название на русском. */
  title: string;
  /** Что именно подтверждает источник (без домыслов). */
  claim: string;
  /** Уровень/тип доказательности словами источника. */
  level: string;
  url?: string;
  pmid?: string;
  doi?: string;
  /** Где в студии используется (этапы маршрута). */
  stages: DiagStageId[];
  /** Дата сверки метаданных. */
  verifiedAt: string;
  /** Оговорка: границы применимости. */
  caveat?: string;
}

export const DIAG_EVIDENCE_VERIFIED_AT = '2026-12-28';

export const DIAG_EVIDENCE: readonly DiagEvidenceEntry[] = [
  {
    id: 'acsm-preparticipation-2015',
    title: 'ACSM: предэкранирование перед нагрузкой (Riebe, 2015)',
    claim:
      'Перед нагрузкой смотрят три фактора: текущая активность; симптомы/известные сердечно-сосудистые, метаболические или почечные заболевания; планируемая интенсивность.',
    level: 'Рекомендация консенсуса ACSM (не РКИ)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/26473759/',
    pmid: '26473759',
    doi: '10.1249/MSS.0000000000000664',
    stages: ['diagnose', 'correct'],
    verifiedAt: DIAG_EVIDENCE_VERIFIED_AT,
    caveat: 'Абстракт сверен через Europe PMC; это рамка ворот, а не расчёт риска.',
  },
  {
    id: 'acsm-screening-2013',
    title: 'ACSM: обновление скрининга перед нагрузкой (Thompson, 2013)',
    claim: 'Скрининг выявляет повышенный риск сердечно-сосудистых событий, не создавая лишних барьеров для активности.',
    level: 'Рекомендация консенсуса ACSM',
    url: 'https://pubmed.ncbi.nlm.nih.gov/23851406/',
    pmid: '23851406',
    doi: '10.1249/JSR.0b013e31829a68cf',
    stages: ['diagnose'],
    verifiedAt: DIAG_EVIDENCE_VERIFIED_AT,
  },
  {
    id: 'silbernagel-pain-monitor-2007',
    title: 'Модель мониторинга боли (Silbernagel, 2007)',
    claim:
      'При ахилловой тендинопатии можно продолжать нагрузку с контролем боли; по частоте улучшения не было значимых отличий от активного отдыха (n=19 против n=19).',
    level: 'РКИ, заявленный уровень 1 по абстракту (n=38)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/17307888/',
    pmid: '17307888',
    doi: '10.1177/0363546506298279',
    stages: ['retest', 'correct'],
    verifiedAt: DIAG_EVIDENCE_VERIFIED_AT,
    caveat:
      'Конкретная популяция (ахиллово сухожилие). Не переносить пороги боли 0–10 механически на все случаи; в динамике сравниваем «до/после».',
  },
  {
    id: 'berned-return-to-sport-2016',
    title: 'Возврат к спорту как континуум (Ardern / Bern, 2016)',
    claim:
      'Возврат к спорту — многофакторный процесс управления риском, идущий параллельно восстановлению; это не одноразовое решение по одному баллу.',
    level: 'Консенсус 17 экспертов (First World Congress in Sports Physical Therapy)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/27226389/',
    pmid: '27226389',
    doi: '10.1136/bjsports-2016-096278',
    stages: ['retest'],
    verifiedAt: DIAG_EVIDENCE_VERIFIED_AT,
  },
  {
    id: 'nasm-ces',
    title: 'Коррекционная последовательность NASM (CES)',
    claim:
      'Inhibit → lengthen → activate → integrate: сначала снять гипертонус, затем удлинить, активировать слабое звено и встроить в движение.',
    level: 'Обучающий материал вендора (NASM), не клиническая рекомендация',
    url: 'https://www.nasm.org/resource-center/blog/recovery/a-guide-to-nasms-corrective-exercise-continuum',
    stages: ['correct', 'exercise'],
    verifiedAt: DIAG_EVIDENCE_VERIFIED_AT,
    caveat:
      'Страница отдала 406 при прямом запросе; тезис сверен по официальному описанию CES. Ориентир последовательности, не жёсткий протокол.',
  },
  {
    id: 'fms-scoring',
    title: 'FMS: критерии оценки движения',
    claim: '7 паттернов, оценка 0–3, три clearing-теста, асимметрия сторон; pain-clearing важнее суммы баллов.',
    level: 'Скрининг-инструмент; не диагностический тест и не доказанный предиктор травм',
    url: 'https://static1.squarespace.com/static/5078313ae4b0e7addb844764/t/5341ae32e4b047d0e06fc53e/1396813362350/fms+scoring+criteria,+score+sheet+&+verbal+instructions.pdf',
    stages: ['diagnose', 'retest'],
    verifiedAt: DIAG_EVIDENCE_VERIFIED_AT,
    caveat: 'В UI показываем как скрининг, а не диагноз и не приговор «риск травмы».',
  },
  {
    id: 'who-icf',
    title: 'ВОЗ: Международная классификация функционирования (ICF)',
    claim: 'Разделять функции/структуры тела, активность и участие — а не только симптом.',
    level: 'Международная классификация ВОЗ',
    url: 'https://www.who.int/standards/classifications/international-classification-of-functioning-disability-and-health',
    stages: ['diagnose', 'retest'],
    verifiedAt: DIAG_EVIDENCE_VERIFIED_AT,
  },
  {
    id: 'jospt-lbp-cpg-2021',
    title: 'JOSPT: клинические рекомендации при боли в пояснице (2021)',
    claim: 'Сначала образование, активность и упражнения — а не ярлыки и пассивные «чудеса».',
    level: 'Clinical Practice Guideline (JOSPT)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/34719942/',
    pmid: '34719942',
    doi: '10.2519/jospt.2021.0304',
    stages: ['correct'],
    verifiedAt: DIAG_EVIDENCE_VERIFIED_AT,
    caveat: 'Метаданные сверены через Europe PMC; полный PDF не разбирался.',
  },
] as const;

export const DIAG_EVIDENCE_BY_ID: Record<string, DiagEvidenceEntry> = Object.fromEntries(
  DIAG_EVIDENCE.map((e) => [e.id, e]),
);

/** Источник по id или null — вызывающий код обязан показать «нет данных». */
export function evidenceOrNull(id: string | null | undefined): DiagEvidenceEntry | null {
  if (!id) return null;
  return DIAG_EVIDENCE_BY_ID[id] ?? null;
}

export function evidenceForStage(stage: DiagStageId): DiagEvidenceEntry[] {
  return DIAG_EVIDENCE.filter((e) => e.stages.includes(stage));
}

/** Короткая строка-идентификатор источника: PMID/DOI или URL. */
export function evidenceIdLine(e: DiagEvidenceEntry): string {
  if (e.pmid && e.doi) return `PMID ${e.pmid} · DOI ${e.doi}`;
  if (e.pmid) return `PMID ${e.pmid}`;
  if (e.doi) return `DOI ${e.doi}`;
  return e.url ?? '';
}

/** Честная подпись, когда источника/порога нет. */
export const DIAG_NO_DATA = 'нет данных';

/** Базовый набор источников, на котором стоит маршрут студии (рамка, не диагноз). */
export const DIAG_CORE_EVIDENCE_IDS = [
  'acsm-preparticipation-2015',
  'nasm-ces',
  'silbernagel-pain-monitor-2007',
  'berned-return-to-sport-2016',
] as const;
