/**
 * support-medical-meta.ts — единое медицинское обрамление для веществ поддержки/плана (2026-12-23).
 *
 * Только композиция УЖЕ существующих реестров приложения:
 *  - `SUPPORT_DOSING` (показания, предупреждения, уровень доказательности, категория);
 *  - `EVIDENCE_DOSAGES` (противопоказания, ссылки);
 *  - `SUPPORT_CATALOG_DATA` (мониторинг, противопоказания, описание, формы);
 *  - `DEFAULT_DOSAGES` (доза по умолчанию, ссылки на дозу).
 *
 * Никаких новых медицинских чисел/фактов/источников здесь не появляется:
 * если в реестрах поля нет — возвращается честное «нет данных»/«индивидуально, определяет врач».
 * Дозы и схемы при этом НЕ удаляются и НЕ меняются.
 */

import { canonId } from '../engines/support-plan/shared-constants';
import { DEFAULT_DOSAGES } from './support-meta';
import { SUPPORT_CATALOG_DATA } from './support-catalog-data';
import './support-catalog-init';
import { getDosingRecord, isPrescriptionSupportId } from './support-dosing';
import { getEvidenceDosage } from './evidence-dosage-db';
import { formatDefaultDose } from './dose-units';
import {
  appendMedicalFrame,
  formatMedicalFrame,
  isRxProtocolText,
  MEDICAL_DISCLAIMER_RU,
  MEDICAL_INDIVIDUAL,
  MEDICAL_NO_DATA,
  MEDICAL_SOURCE_NONE,
} from './medical-protocol-meta';

export interface SupportMedicalFields {
  indication?: string;
  contraindications?: string;
  monitoring?: string;
  evidence?: string;
  source?: string;
  disclaimer?: string;
}

export interface SupportMedicalMeta extends SupportMedicalFields {
  id: string;
  name: string;
  rx: boolean;
  doseText?: string;
  indication: string;
  contraindications: string;
  monitoring: string;
  evidence: string;
  source: string;
  disclaimer: string;
  /** Текстовый блок медицинского обрамления (для карточек/печати). */
  frame: string;
  /** Доза/схема (если передана) + медицинское обрамление. */
  summary: string;
  /** Поля для PlanSubstance.medicalFields. */
  fields: SupportMedicalFields;
}

function catalogFor(id: string, cid: string) {
  return (
    SUPPORT_CATALOG_DATA[id] ||
    SUPPORT_CATALOG_DATA[cid] ||
    SUPPORT_CATALOG_DATA[id.toUpperCase()] ||
    SUPPORT_CATALOG_DATA[id.toLowerCase()]
  );
}

/** Мониторинг из каталога: `what` + опционально `when` (без выдуманных сроков/целей). */
function monitoringText(cat: ReturnType<typeof catalogFor>): string {
  const items = Array.isArray(cat?.monitoring) ? cat!.monitoring : [];
  const parts = items
    .map((m: any) => {
      if (typeof m === 'string') return m.trim();
      const what = String(m?.what || '').trim();
      const when = String(m?.when || '').trim();
      if (!what) return '';
      return when ? `${what} (${when})` : what;
    })
    .filter(Boolean);
  return Array.from(new Set(parts)).join('; ');
}

export function getSupportMedicalMeta(id: string, doseText?: string): SupportMedicalMeta {
  const raw = String(id || '').trim();
  const key = raw.toLowerCase();
  const cid = canonId(raw) || key;
  const rec = getDosingRecord(raw) || getDosingRecord(cid);
  const ev = getEvidenceDosage(raw) || getEvidenceDosage(key) || getEvidenceDosage(cid);
  const cat = catalogFor(raw, cid);
  const def = DEFAULT_DOSAGES[key] || DEFAULT_DOSAGES[cid] || DEFAULT_DOSAGES[raw];

  const resolvedId = rec?.id || cat?.id || cid || key;
  const name = rec?.nameRu || cat?.nameRu || rec?.name || cat?.name || (cid ? cid : key) || 'неизвестное вещество';

  const indications = Array.isArray(rec?.indications) ? rec!.indications : [];
  const warnings = Array.isArray(rec?.warnings) ? rec!.warnings : [];
  const rxText = [name, rec?.nameRu, rec?.name, cat?.nameRu, cat?.name, ...indications, ...warnings]
    .filter(Boolean)
    .join(' ');

  const rx =
    rec?.prescriptionOnly === true ||
    ev?.prescriptionOnly === true ||
    rec?.category === 'pharma' ||
    cat?.category?.includes('pharma') === true ||
    isPrescriptionSupportId(raw) ||
    isPrescriptionSupportId(cid) ||
    isRxProtocolText(rxText);

  const indication = indications.length > 0 ? indications.join(', ') : 'уточняется врачом';

  const contraParts = [
    ...(Array.isArray(ev?.contraindications) ? ev!.contraindications : []),
    ...(Array.isArray(cat?.contraindications) ? cat!.contraindications : []),
  ]
    .map((s: any) => String(s || '').trim())
    .filter(Boolean);
  const contraindications = Array.from(new Set(contraParts)).join('; ') || MEDICAL_INDIVIDUAL;

  const monitoring = monitoringText(cat) || MEDICAL_INDIVIDUAL;

  const evidence = rec?.evidenceLevel ? `уровень ${rec.evidenceLevel}` : MEDICAL_NO_DATA;

  const evRefs = (Array.isArray(ev?.references) ? ev!.references : [])
    .map((s: any) => String(s || '').trim())
    .filter(Boolean);
  const defRefs = (Array.isArray(def?.refs) ? def!.refs : []).map((s: any) => String(s || '').trim()).filter(Boolean);
  const source =
    (evRefs.length > 0 ? evRefs.join('; ') : defRefs.length > 0 ? defRefs.join('; ') : '') || MEDICAL_SOURCE_NONE;

  const resolvedDoseText = String(doseText || '').trim() || (def ? formatDefaultDose(cid, def.mg) : undefined);

  const fields: Required<SupportMedicalFields> = {
    indication,
    contraindications,
    monitoring,
    evidence,
    source,
    disclaimer: MEDICAL_DISCLAIMER_RU,
  };

  const frame = formatMedicalFrame({
    indication,
    rx,
    contraindications,
    monitoring,
    evidence,
    source,
    disclaimer: fields.disclaimer,
  });
  const summary = appendMedicalFrame(resolvedDoseText || name, {
    indication,
    rx,
    contraindications,
    monitoring,
    evidence,
    source,
    disclaimer: fields.disclaimer,
  });

  return {
    id: resolvedId,
    name,
    rx,
    doseText: resolvedDoseText,
    indication,
    contraindications,
    monitoring,
    evidence,
    source,
    disclaimer: fields.disclaimer,
    frame,
    summary,
    fields,
  };
}
