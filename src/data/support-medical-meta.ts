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
import { DEFAULT_DOSAGES, resolveCanonicalId } from './support-meta';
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

/** Служебные «корзины» CANONICAL_ID_MAP — не конкретное вещество (в каталоге это заглушка). */
const GENERIC_CANONICAL_TARGETS = new Set(['pharma']);

/**
 * Исходные ключи `CANONICAL_ID_MAP` с известной ошибочной целью (аудит 23.12.2026:
 * `VIT_CHOLINE* → vitamin_c`, `VIT_NADH → nmn`, `VIT_K1 → vitamin_k2` и т.п.).
 * Для них канон НЕ используется как источник метаданных: иначе холин/NADH/K1
 * получили бы чужое имя, дозу и источник. Сама карта не меняется (решение владельца).
 */
const BAD_CANONICAL_SOURCES = new Set([
  'VIT_CHOLINE',
  'VIT_CHOLINE_CDP',
  'VIT_CHOLINE_ALPHA',
  'VIT_CHOLINE_COMPLEX',
  'VIT_NADH',
  'VIT_B15_PANGAMATE',
  'VIT_C_RALA',
  'VIT_K1',
  'PEP_MITO_NADH',
  'MIN_SILICON_CHOLINE',
]);

/**
 * Кандидаты id для поиска по реестрам: исходный, canonId и канон из CANONICAL_ID_MAP
 * (например VIT_B12_METHYL → vitamin_b12). Только сопоставление, без новых фактов/чисел.
 */
function idCandidates(raw: string, key: string, cid: string): string[] {
  const out: string[] = [];
  const add = (v: string | undefined | null) => {
    const s = String(v || '').trim();
    if (!s) return;
    if (!out.includes(s)) out.push(s);
    const low = s.toLowerCase();
    if (!out.includes(low)) out.push(low);
  };
  add(raw);
  add(key);
  add(cid);
  if (!BAD_CANONICAL_SOURCES.has(raw.toUpperCase())) {
    for (const v of [raw, raw.toUpperCase(), key, key.toUpperCase(), cid, cid.toUpperCase()]) {
      const r = resolveCanonicalId(v);
      if (r && !GENERIC_CANONICAL_TARGETS.has(r.toLowerCase())) add(r);
    }
  }
  return out;
}

function firstOf<T>(ids: string[], fn: (id: string) => T | null | undefined): T | undefined {
  for (const id of ids) {
    const v = fn(id);
    if (v) return v;
  }
  return undefined;
}

/** Мониторинг из каталога: `what` + опционально `when` (без выдуманных сроков/целей). */
function monitoringText(cat: ReturnType<typeof catalogFor> | undefined): string {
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
  const candidates = idCandidates(raw, key, cid);
  const rec = firstOf(candidates, (c) => getDosingRecord(c));
  const ev = firstOf(candidates, (c) => getEvidenceDosage(c));
  const cat = firstOf(candidates, (c) => catalogFor(c, canonId(c) || c));
  const defKey = candidates.find((c) => DEFAULT_DOSAGES[c] != null);
  const def = defKey ? DEFAULT_DOSAGES[defKey] : undefined;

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
    candidates.some((c) => isPrescriptionSupportId(c)) ||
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
  const defRefs: string[] = [];
  for (const c of candidates) {
    const d = DEFAULT_DOSAGES[c];
    if (!d || (def && d.mg !== def.mg)) continue;
    for (const s of Array.isArray(d.refs) ? d.refs : []) {
      const t = String(s || '').trim();
      if (t && !defRefs.includes(t)) defRefs.push(t);
    }
  }
  const source =
    (evRefs.length > 0 ? evRefs.join('; ') : defRefs.length > 0 ? defRefs.join('; ') : '') || MEDICAL_SOURCE_NONE;

  const resolvedDoseText =
    String(doseText || '').trim() || (def ? formatDefaultDose(defKey || cid, def.mg) : undefined);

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
