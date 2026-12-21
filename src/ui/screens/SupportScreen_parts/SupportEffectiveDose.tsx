/**
 * SupportEffectiveDose.tsx — ТОЧЕЧНЫЙ помощник «Расчёт дозы», а не второй калькулятор поддержки.
 *
 * Позиционирование (docs/SUPPORT-CALC-HUB-MASTER-PLAN-2026-12.md §0.1):
 *  - главный калькулятор — калькулятор поддержки (`AutoCalculator` + `support-plan/*`);
 *  - здесь отвечаем на один вопрос про ОДНО вещество: окно, единица, UL, ориентир плана;
 *  - ААС/рецептурные/пептиды не дозируются: карточка «это не БАД» + переход в главный калькулятор;
 *  - параметры пользователя читаются из `settings.personal` по кнопке, без тихих дефолтов;
 *  - анализы — через `lab-bridge` (существующие `normalizeFlatLabs` + `computeTierAdjustments`).
 *
 * Числа не придумываются: окно/предел — `doseWindowFor` + реестр, доза плана —
 * `resolvePlanDoseDisplay`, лаб-титрование — `TierTitration.factor`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  type EnrichedEntry,
  type FormWithBio,
  PERSONAL_ADJUSTERS,
  bioColor,
  THERAPEUTIC_WINDOWS,
  buildBioavailabilityCatalog,
  detectFormBioKey,
} from './SupportBioavailabilityData';
import { PopupSelect } from '../../components/PopupXxx';
import { S } from './SupportShared';
import { useCalcT } from '../support-calc-i18n';
import {
  doseWindowFor,
  personDoseHints,
  bioEvidenceFor,
  bioEvidenceLabel,
  limitUnitRu,
} from '../../../engines/support-hub-evidence.engine';
import { NUTRIENT_LIMIT_INFO } from '../../../engines/support-plan/types';
import { resolveNutrient } from '../../../engines/support-limits';
import { resolvePlanDoseDisplay } from '../../../engines/support-plan/substances';
import { getProfile, onProfileChange } from '../../../core/profile-manager';
import { PHARMA_DB } from '../../../core/pharma-database';
import { spaceOf, spaceLabelRu, type SubstanceSpace } from '../../../engines/support-hub/spaces';
import { resolveFormBioKey } from '../../../engines/support-hub/form-bio';
import {
  unitOfWindow,
  statusOf,
  formatDose,
  unitStep,
  type DoseUnit,
  type DoseStatus,
} from '../../../engines/support-hub/dose-units';
import { readProfilePerson, type ProfileRead, type ParamSource } from '../../../engines/support-hub/profile-bridge';
import { buildLabBridge, type LabBridgeResult } from '../../../engines/support-hub/lab-bridge';
import {
  elementFraction,
  elementMgFromSalt,
  saltMgFromElement,
  ELEMENT_SALT_ASSUMPTION,
} from '../../../engines/support-hub/element-salt';
import { buildAasContext } from '../../../engines/support-hub/aas-context';
import { MedicalDisclaimer } from './MedicalDisclaimer';
import { SupportVerifiedPrices } from './SupportVerifiedPrices';

// ─── Therapeutic ranges (справочник; экспортируется для тестов и паспорта) ───
export const DOSE_RANGES: Record<string, { therMin: number; therMax: number; label: string; unit: string }> = {
  nac: { therMin: 600, therMax: 1800, label: 'N-ацетилцистеин', unit: 'мг' },
  tudca: { therMin: 500, therMax: 1500, label: 'TUDCA', unit: 'мг' },
  milk_thistle: { therMin: 280, therMax: 840, label: 'Силимарин', unit: 'мг' },
  alpha_lipoic: { therMin: 300, therMax: 600, label: 'Альфа-липоевая кислота', unit: 'мг' },
  curcumin: { therMin: 500, therMax: 2000, label: 'Куркумин (с пиперином)', unit: 'мг' },
  coq10: { therMin: 100, therMax: 400, label: 'Коэнзим Q10', unit: 'мг' },
  omega3: { therMin: 2000, therMax: 6000, label: 'Омега-3 (EPA+DHA)', unit: 'мг' },
  berberine: { therMin: 500, therMax: 1500, label: 'Берберин', unit: 'мг' },
  magnesium: { therMin: 300, therMax: 600, label: 'Магний (элемент)', unit: 'мг' },
  zinc: { therMin: 15, therMax: 50, label: 'Цинк (элемент)', unit: 'мг' },
  vitamin_d3: { therMin: 1000, therMax: 5000, label: 'Витамин D3', unit: 'МЕ' },
  b12: { therMin: 500, therMax: 2000, label: 'B12', unit: 'мкг' },
  folate: { therMin: 400, therMax: 1000, label: 'Фолат', unit: 'мкг' },
  iron: { therMin: 18, therMax: 65, label: 'Железо (элемент)', unit: 'мг' },
  creatine: { therMin: 3000, therMax: 5000, label: 'Креатин', unit: 'мг' },
  ashwagandha: { therMin: 300, therMax: 600, label: 'Ашваганда', unit: 'мг' },
  rhodiola: { therMin: 200, therMax: 600, label: 'Родиола', unit: 'мг' },
};

/** Строка справочника: диапазон + предел реестра рядом (не разрешение). */
export function doseRangeText(key: string): string {
  const r = DOSE_RANGES[key];
  if (!r) return '';
  const canon = resolveNutrient(key);
  const info = canon ? NUTRIENT_LIMIT_INFO[canon] : undefined;
  let limit = '';
  if (info && info.kind === 'UL') limit = ` · UL ${info.value} ${limitUnitRu(info.unit)}`;
  else if (info && info.kind === 'SafeLevel') limit = ` · Safe Level ${info.value} ${limitUnitRu(info.unit)}`;
  return `${r.label}: ${r.therMin}–${r.therMax} ${r.unit}${limit}`;
}

/** Где всасывание действительно лимитирует эффект — только там показываем «усвоено». */
const ABSORPTION_LIMITED = new Set([
  'magnesium',
  'zinc',
  'iron',
  'calcium',
  'curcumin',
  'omega3',
  'vitamin_b12',
  'folate',
  'coq10',
  'selenium',
  'alpha_lipoic',
  'nac',
  'creatine',
]);

/** Семейство вещества для absorbed-подписи (id каталога может быть с солью/формой). */
function familyOf(id: string): string {
  const k = (id || '').toLowerCase();
  if (/iron|^fe($|_)|желез|ферр/.test(k)) return 'iron';
  if (/zinc|^zn($|_)|цинк/.test(k)) return 'zinc';
  if (/magnesium|^mg($|_)|магн/.test(k)) return 'magnesium';
  if (/calcium|^ca($|_)|кальц/.test(k)) return 'calcium';
  if (/b12|cobalamin|кобаламин/.test(k)) return 'vitamin_b12';
  if (/folate|folic|фолат|фолиев/.test(k)) return 'folate';
  if (/vitamin_d|^d3($|_)|холекальциферол/.test(k)) return 'vitamin_d3';
  if (/omega|омега/.test(k)) return 'omega3';
  if (/curcumin|куркумин/.test(k)) return 'curcumin';
  if (/creatine|креатин/.test(k)) return 'creatine';
  if (/nac|ацетилцистеин/.test(k)) return 'nac';
  if (/coq10|ubiquinol|убихинол/.test(k)) return 'coq10';
  return k;
}

interface StoredDose {
  subId: string;
  formIdx: number;
  dose: number;
}

/** Чтение старого `he_bio_dose_v1` (sub1Id/dose1/form1Idx) без падений. */
function readStoredDose(): StoredDose {
  try {
    const p: any = JSON.parse(localStorage.getItem('he_bio_dose_v1') || 'null');
    if (!p || typeof p !== 'object') return { subId: '', formIdx: 0, dose: 0 };
    return {
      subId: typeof p.sub1Id === 'string' ? p.sub1Id : '',
      formIdx: Number.isInteger(p.form1Idx) && p.form1Idx >= 0 ? p.form1Idx : 0,
      dose: Number.isFinite(Number(p.dose1)) && Number(p.dose1) >= 0 ? Number(p.dose1) : 0,
    };
  } catch {
    return { subId: '', formIdx: 0, dose: 0 };
  }
}

// ─── Параметр: число с явным «нет данных» (никаких 80/муж/30) ───
const ParamNumber: React.FC<{
  label: string;
  value?: number;
  min: number;
  max: number;
  step?: number;
  suffix: string;
  onChange: (v: number | undefined) => void;
}> = ({ label, value, min, max, step = 1, suffix, onChange }) => {
  const { t } = useCalcT();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(value === undefined ? '' : String(value));
  useEffect(() => {
    if (!open) setEdit(value === undefined ? '' : String(value));
  }, [value, open]);
  const commit = () => {
    const v = parseFloat(edit);
    if (isNaN(v)) {
      onChange(undefined);
      setOpen(false);
      return;
    }
    onChange(Math.max(min, Math.min(max, v)));
    setOpen(false);
  };
  return (
    <>
      <button
        data-param={label}
        onClick={() => {
          setEdit(value === undefined ? '' : String(value));
          setOpen(true);
        }}
        style={{
          width: '100%',
          minHeight: 44,
          padding: '8px 10px',
          borderRadius: 10,
          cursor: 'pointer',
          border: '1px solid rgba(255,255,255,0.09)',
          background: 'rgba(255,255,255,0.03)',
          color: '#fff',
          textAlign: 'center',
        }}
      >
        <span
          style={{
            display: 'block',
            fontSize: 9,
            color: 'rgba(255,255,255,0.72)',
            textTransform: 'uppercase',
            letterSpacing: 0.3,
          }}
        >
          {label}
        </span>
        <span
          style={{
            display: 'block',
            fontSize: 12,
            fontWeight: 700,
            color: value === undefined ? 'rgba(255,255,255,0.4)' : '#00e68a',
          }}
        >
          {value === undefined ? 'нет данных' : formatDose(value, 'mg').replace(' мг', '') + ' ' + suffix}
        </span>
      </button>
      {open && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 260,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(5,5,8,0.75)',
            padding: 12,
          }}
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 340,
              borderRadius: 16,
              background: '#18181b',
              border: '1px solid rgba(255,255,255,0.1)',
              padding: 14,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', marginBottom: 8 }}>{label}</div>
            <input
              type="number"
              inputMode="decimal"
              value={edit}
              min={min}
              max={max}
              step={step}
              onChange={(e) => setEdit(e.target.value)}
              placeholder={t('нет данных')}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(0,0,0,0.35)',
                color: '#fff',
                fontSize: 16,
                fontWeight: 700,
                textAlign: 'center',
                boxSizing: 'border-box',
              }}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button
                onClick={() => {
                  onChange(undefined);
                  setOpen(false);
                }}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'transparent',
                  color: 'rgba(255,255,255,0.75)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Очистить
              </button>
              <button
                onClick={commit}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: 10,
                  border: 'none',
                  background: 'linear-gradient(135deg,#00e68a,#00c853)',
                  color: '#000',
                  fontWeight: 800,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

const STATUS_COLOR: Record<string, string> = {
  in_range: '#22c55e',
  below: '#f59e0b',
  above: '#f59e0b',
  over_limit: '#ef4444',
  above_safe_level: '#60a5fa',
  above_clinical: '#60a5fa',
  no_limit: '#9ca3af',
  no_window: '#9ca3af',
};

export interface SupportEffectiveDoseProps {
  labs?: Array<{ code?: string; name?: string; value?: number; unit?: string; date?: string }>;
  course?: Array<{
    substanceId?: string;
    doseValue?: number;
    doseUnit?: string;
    frequency?: string | number;
    startWeek?: number;
    endWeek?: number;
  }>;
  phase?: string;
  courseWeek?: number;
  onOpenMainCalculator?: () => void;
}

export const SupportEffectiveDose: React.FC<SupportEffectiveDoseProps> = ({
  labs,
  course,
  phase,
  courseWeek,
  onOpenMainCalculator,
}) => {
  const { t, tf } = useCalcT();
  const [stored] = useState(readStoredDose);
  const [subId, setSubId] = useState(stored.subId);
  const [formIdx, setFormIdx] = useState(stored.formIdx);
  const [dose, setDose] = useState(stored.dose);
  const [search, setSearch] = useState('');
  const [otherSearch, setOtherSearch] = useState('');
  const [otherId, setOtherId] = useState('');
  const [showOthers, setShowOthers] = useState(false);
  const [adjusters, setAdjusters] = useState<string[]>(() => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem('he_bio_adjusters_v1') || '[]');
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [person, setPerson] = useState<ProfileRead['values']>({});
  const [personSource, setPersonSource] = useState<ParamSource>('none');
  const [personMissing, setPersonMissing] = useState<string[]>([]);
  const [profileTick, setProfileTick] = useState(0);
  const [labResult, setLabResult] = useState<LabBridgeResult | null>(null);

  const catalog = useMemo(() => buildBioavailabilityCatalog(), []);
  const spaceOfEntry = (e: EnrichedEntry): SubstanceSpace =>
    spaceOf({
      id: e.id,
      source: e.source,
      categories: e.category,
      nameRu: e.nameRu,
      nameEn: e.nameEn,
      pharmaClass: (PHARMA_DB as any)[e.id]?.class,
    });
  const supplements = useMemo(() => catalog.filter((e) => spaceOfEntry(e) === 'supplement'), [catalog]);
  const others = useMemo(() => catalog.filter((e) => spaceOfEntry(e) !== 'supplement'), [catalog]);

  const selected = subId ? supplements.find((e) => e.id === subId) : null;
  const form: FormWithBio | undefined = selected?.forms[formIdx];
  const window = useMemo(() => doseWindowFor(subId, THERAPEUTIC_WINDOWS as any, DOSE_RANGES as any), [subId]);
  const unit: DoseUnit = unitOfWindow(window);
  const status: DoseStatus = statusOf({
    dose,
    min: window.min,
    max: window.max,
    ul: window.ul,
    ulKind: window.ulKind,
    hasData: window.hasData,
    unit,
  });

  // ── профиль: только по кнопке, без дефолтов ──
  const profileRead = useMemo(() => readProfilePerson(getProfile()), [profileTick]);
  useEffect(() => {
    const off = onProfileChange(() => setProfileTick((t) => t + 1));
    return off;
  }, []);
  useEffect(() => {
    if (personSource !== 'profile') return;
    setPerson(profileRead.values);
    setPersonMissing(profileRead.missing);
  }, [profileRead, personSource]);

  const applyProfile = () => {
    setPerson(profileRead.values);
    setPersonSource(profileRead.source);
    setPersonMissing(profileRead.missing);
  };
  const setParam = (key: keyof ProfileRead['values'], v: any) => {
    setPerson((prev) => ({ ...prev, [key]: v }));
    setPersonSource('manual');
    setPersonMissing((prev) => prev.filter((x) => x !== key));
  };

  // ── анализы: только по кнопке ──
  const runLabs = () => {
    const r = buildLabBridge(labs || [], person.sex);
    setLabResult(r);
  };
  const labFactor =
    subId && labResult ? (labResult.factors.get(subId) ?? labResult.factors.get(familyOf(subId))) : undefined;
  const labBlocked =
    subId && labResult
      ? labResult.stops.find((s) => s.blockedIds.includes(subId) || s.blockedIds.includes(familyOf(subId)))
      : undefined;

  // ── ориентир главного калькулятора ──
  const factors = labFactor !== undefined ? new Map([[subId, labFactor]]) : undefined;
  const planDose = subId && selected ? resolvePlanDoseDisplay(subId, person.weightKg, factors) : 0;
  const planUnit = unit;

  const bioKey = form
    ? resolveFormBioKey(subId, form.name, form.nameRu, (form as any).notes, detectFormBioKey)
    : 'standard';
  const saltFraction = form ? elementFraction(bioKey) : null;
  const absorbedAllowed = !!selected && ABSORPTION_LIMITED.has(familyOf(subId));
  const adjMultRaw = adjusters.reduce((p, k) => p * (PERSONAL_ADJUSTERS[k]?.mult || 1), 1);
  const adjMult = Math.max(0.15, adjMultRaw);
  const absorbed = form ? Math.round(dose * form.bioavailability * adjMult) : 0;
  // «Элемент ↔ соль» — только для солей из проверенного реестра (PubChem-формулы).
  // Окно Cr/Se задано в мкг: переводим в мг соли, иначе конверсия врёт в 1000×.
  const saltMg = unit === 'mg' ? dose : unit === 'mcg' ? dose / 1000 : null;
  const elementMg = form && saltFraction !== null && saltMg !== null ? elementMgFromSalt(saltMg, bioKey) : null;
  const saltFor100 = form && saltFraction !== null ? saltMgFromElement(100, bioKey) : null;
  const elementText =
    elementMg === null ? null : elementMg >= 1 ? `${elementMg.toFixed(1)} мг` : `${(elementMg * 1000).toFixed(0)} мкг`;

  // ── сохранение выбора (старый формат, чтобы не ломать тесты/пользователей) ──
  useEffect(() => {
    try {
      localStorage.setItem(
        'he_bio_dose_v1',
        JSON.stringify({
          sub1Id: subId,
          sub2Id: '',
          dose1: dose,
          dose2: 0,
          form1Idx: formIdx,
          form2Idx: 0,
        }),
      );
    } catch {
      /* quota/private */
    }
  }, [subId, dose, formIdx]);
  useEffect(() => {
    try {
      localStorage.setItem('he_bio_adjusters_v1', JSON.stringify(adjusters));
    } catch {
      /* quota */
    }
  }, [adjusters]);

  const catalogOpts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (
      q ? supplements.filter((e) => (e.nameRu + ' ' + e.nameEn + ' ' + e.id).toLowerCase().includes(q)) : supplements
    )
      .slice(0, 80)
      .map((e) => ({
        id: e.id,
        label: e.nameRu,
        desc: `${e.forms.length} форм · био ${(e.avgBio * 100).toFixed(0)}%`,
      }));
    if (subId && !list.some((o) => o.id === subId)) {
      const cur = supplements.find((e) => e.id === subId);
      if (cur) list.unshift({ id: cur.id, label: cur.nameRu, desc: 'выбрано' });
    }
    return list;
  }, [supplements, search, subId]);

  const otherOpts = useMemo(() => {
    const q = otherSearch.trim().toLowerCase();
    return (q ? others.filter((e) => (e.nameRu + ' ' + e.nameEn + ' ' + e.id).toLowerCase().includes(q)) : others)
      .slice(0, 60)
      .map((e) => ({
        id: e.id,
        label: e.nameRu,
        desc: spaceLabelRu(spaceOfEntry(e)),
      }));
  }, [others, otherSearch]);

  const hints = useMemo(() => {
    if (!subId) return [];
    const ctx = {
      weightKg: person.weightKg,
      sex: person.sex,
      age: person.age,
    };
    if (ctx.weightKg === undefined && ctx.sex === undefined && ctx.age === undefined) return [];
    return personDoseHints(subId, ctx as any).slice(0, 4);
  }, [subId, person.weightKg, person.sex, person.age]);

  const aas = useMemo(
    () => buildAasContext({ course: course as any, phase, week: courseWeek }),
    [course, phase, courseWeek],
  );
  const under18 = person.age !== undefined && person.age < 18;

  return (
    <div className="sup-effdose" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <MedicalDisclaimer compact />

      {/* ── Контекст курса: только подпись, никакой ААС-дозы ── */}
      {(aas.phase !== 'off' || aas.compounds.length > 0) && (
        <div
          data-aas-context="1"
          style={{ ...S.card, border: '1px solid rgba(167,139,250,0.25)', background: 'rgba(167,139,250,0.05)' }}
        >
          <div style={{ fontSize: 10, fontWeight: 800, color: '#a78bfa' }}>{tf('Контекст: {x}', { x: aas.label })}</div>
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 2 }}>
            {t('Доза ААС здесь не считается — она в калькуляторе поддержки/фарма-калькуляторе.')}
          </div>
        </div>
      )}

      {/* ── Выбор вещества ── */}
      <div style={{ ...S.cardAccent }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--accent)', marginBottom: 4 }}>
          {t('🧮 Точечный расчёт дозы')}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-dim)', marginBottom: 8, lineHeight: 1.4 }}>
          {t('Одно вещество, один вопрос: доза в окне и пределах реестра. Сравнение и стек — в главном калькуляторе поддержки.')}
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Поиск БАД по названию или id')}
          style={{
            width: '100%',
            padding: '9px 11px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.1)',
            background: 'rgba(0,0,0,0.25)',
            color: '#fff',
            fontSize: 12,
            marginBottom: 6,
            boxSizing: 'border-box',
          }}
        />
        <PopupSelect
          label={t('Вещество (БАД)')}
          value={subId}
          options={catalogOpts}
          onChange={(v) => {
            setSubId(v);
            setFormIdx(0);
            const base = resolvePlanDoseDisplay(v, person.weightKg);
            setDose(base > 0 ? base : 0);
          }}
        />
        {selected && selected.forms.length > 1 && (
          <div style={{ marginTop: 6 }}>
            <PopupSelect
              label="Форма выпуска"
              value={String(formIdx)}
              options={selected.forms.map((f, i) => ({
                id: String(i),
                label: f.nameRu,
                desc: `Био: ${(f.bioavailability * 100).toFixed(0)}%${f.best ? ' ✓' : ''}`,
              }))}
              onChange={(v) => setFormIdx(Number(v))}
            />
          </div>
        )}

        {selected && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginBottom: 4 }}>
              Доза, {formatDose(1, unit).replace('1 ', '')}
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                data-dose-input="1"
                type="number"
                inputMode="decimal"
                min={0}
                step={unitStep(unit)}
                value={Number.isFinite(dose) ? dose : 0}
                onChange={(e) => setDose(Math.max(0, Number(e.target.value) || 0))}
                style={{
                  flex: 1,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(0,0,0,0.3)',
                  color: '#fff',
                  fontSize: 18,
                  fontWeight: 800,
                  textAlign: 'center',
                  boxSizing: 'border-box',
                }}
              />
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', minWidth: 60 }}>
                {formatDose(1, unit).replace('1 ', '')}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
              {planDose > 0 && window.hasData && (
                <button
                  data-plan-dose="1"
                  onClick={() => setDose(planDose)}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 10,
                    border: '1px solid rgba(0,230,138,0.3)',
                    background: 'rgba(0,230,138,0.08)',
                    color: '#00e68a',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Из плана: {formatDose(planDose, planUnit)}
                </button>
              )}
              {labFactor !== undefined && (
                <span
                  style={{
                    padding: '7px 10px',
                    borderRadius: 10,
                    background: 'rgba(96,165,250,0.1)',
                    color: '#60a5fa',
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                >
                  лаб-поправка ×{labFactor}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Результат: вердикт по введённой дозе ── */}
      {selected && (
        <div
          data-dose-result="1"
          style={{
            ...S.card,
            border: `1px solid ${STATUS_COLOR[status.kind]}44`,
            background: 'rgba(255,255,255,0.02)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 26, fontWeight: 900, color: '#fff' }}>{formatDose(dose, unit)}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)' }}>
              {spaceLabelRu('supplement')} · {selected.nameRu}
            </div>
          </div>
          <div
            data-status={status.kind}
            style={{
              marginTop: 6,
              padding: '7px 10px',
              borderRadius: 8,
              background: `${STATUS_COLOR[status.kind]}18`,
              color: STATUS_COLOR[status.kind],
              fontSize: 11,
              fontWeight: 700,
              lineHeight: 1.4,
            }}
          >
            {status.text}
          </div>
          {window.ulKind === 'NotEstablished' && status.kind !== 'over_limit' && (
            <div style={{ marginTop: 4, fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.4 }}>
              Предел для этого вещества регулятором не установлен — это не «безопасно», это «нет данных».
            </div>
          )}
          {window.limitText && status.kind !== 'no_window' && (
            <div style={{ marginTop: 4, fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>Предел: {window.limitText}</div>
          )}
          {window.limitNote && (
            <div
              style={{
                marginTop: 4,
                padding: '5px 8px',
                borderRadius: 6,
                background: 'rgba(245,158,11,0.1)',
                color: 'rgba(255,255,255,0.85)',
                fontSize: 9,
                lineHeight: 1.4,
                borderLeft: '2px solid #f59e0b',
              }}
            >
              {window.limitNote}
            </div>
          )}
          {labBlocked && (
            <div
              data-lab-block="1"
              style={{
                marginTop: 6,
                padding: '7px 10px',
                borderRadius: 8,
                background: 'rgba(239,68,68,0.12)',
                color: '#f87171',
                fontSize: 10,
                fontWeight: 700,
                lineHeight: 1.4,
              }}
            >
              По анализам: {labBlocked.message}
            </div>
          )}
          {planDose > 0 && window.hasData && (
            <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 9, color: 'var(--text-dim)' }}>
                Ориентир плана поддержки: <b style={{ color: '#00e68a' }}>{formatDose(planDose, planUnit)}</b>
              </span>
              <button
                data-main-calc-handoff="1"
                onClick={() => onOpenMainCalculator?.()}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(0,230,138,0.35)',
                  background: 'rgba(0,230,138,0.1)',
                  color: '#00e68a',
                  fontSize: 10,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Открыть калькулятор поддержки
              </button>
            </div>
          )}

          {absorbedAllowed && form && (
            <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>
                Оценка всасывания (не доза):{' '}
                <b style={{ color: bioColor(form.bioavailability) }}>{formatDose(absorbed, unit)}</b> · био{' '}
                {Math.round(form.bioavailability * 100)}%{adjMult < 1 ? ` · поправка ×${adjMult.toFixed(2)}` : ''}
              </div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginTop: 2 }}>
                {bioEvidenceLabel(bioEvidenceFor(bioKey, form.bioavailability))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Соль ↔ элемент (только для солей с проверенной формулой) ── */}
      {selected && form && saltFraction !== null && elementText !== null && saltFor100 !== null && (
        <div
          data-element-salt="1"
          style={{ ...S.card, border: '1px solid rgba(96,165,250,0.22)', background: 'rgba(96,165,250,0.05)' }}
        >
          <div style={{ fontSize: 10, fontWeight: 800, color: '#60a5fa', marginBottom: 4 }}>{t('⚖️ Соль ↔ элемент')}</div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', lineHeight: 1.5 }}>
            {formatDose(dose, unit)} соли → <b style={{ color: '#60a5fa' }}>{elementText}</b> элемента (
            {(saltFraction * 100).toFixed(1)}%)
          </div>
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 2 }}>
            100 мг элемента = {saltFor100.toFixed(0)} мг соли.
          </div>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginTop: 4, lineHeight: 1.4 }}>
            {ELEMENT_SALT_ASSUMPTION}
          </div>
        </div>
      )}

      {/* ── Цены продавцов: только реальные карточки с источником и датой ── */}
      {selected && <SupportVerifiedPrices substanceId={selected.id} nameRu={selected.nameRu} />}

      {/* ── Параметры: кнопка профиля + явный источник ── */}
      <div style={{ ...S.card, border: '1px solid rgba(96,165,250,0.2)', background: 'rgba(96,165,250,0.04)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: '#60a5fa' }}>{t('👤 Параметры')}</div>
          <span
            data-person-source={personSource}
            style={{
              fontSize: 9,
              padding: '2px 6px',
              borderRadius: 6,
              background: 'rgba(255,255,255,0.06)',
              color: 'rgba(255,255,255,0.7)',
            }}
          >
            {personSource === 'profile' ? 'из профиля' : personSource === 'manual' ? 'введено вручную' : 'нет данных'}
          </span>
          <button
            data-profile-fill="1"
            onClick={applyProfile}
            disabled={profileRead.source === 'none'}
            style={{
              marginLeft: 'auto',
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid rgba(96,165,250,0.35)',
              background: profileRead.source === 'none' ? 'transparent' : 'rgba(96,165,250,0.12)',
              color: profileRead.source === 'none' ? 'rgba(255,255,255,0.35)' : '#60a5fa',
              fontSize: 10,
              fontWeight: 800,
              cursor: profileRead.source === 'none' ? 'default' : 'pointer',
            }}
          >
            Из профиля
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          <ParamNumber
            label="Вес, кг"
            value={person.weightKg}
            min={30}
            max={250}
            suffix="кг"
            onChange={(v) => setParam('weightKg', v)}
          />
          <ParamNumber
            label="Возраст"
            value={person.age}
            min={14}
            max={90}
            suffix="лет"
            onChange={(v) => setParam('age', v)}
          />
          <PopupSelect
            label="Пол"
            value={person.sex ?? ''}
            options={[
              { id: '', label: 'Не задано' },
              { id: 'male', label: 'Муж' },
              { id: 'female', label: 'Жен' },
            ]}
            onChange={(v) => setParam('sex', v === '' ? undefined : v)}
          />
        </div>
        {profileRead.source === 'none' && personSource === 'none' && (
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 6, lineHeight: 1.4 }}>
            В профиле нет веса/пола/возраста — заполните профиль или введите вручную. Дефолты не подставляются.
          </div>
        )}
        {personSource === 'profile' && personMissing.length > 0 && (
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 6 }}>
            В профиле нет: {personMissing.join(', ')}.
          </div>
        )}
        {hints.length > 0 && (
          <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {hints.map((h, i) => (
              <div key={i} style={{ fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.4 }}>
                • {h}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Анализы: кнопка + панель ── */}
      <div style={{ ...S.card, border: '1px solid rgba(34,197,94,0.18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: '#22c55e' }}>{t('🧪 Анализы')}</div>
          <button
            data-lab-fill="1"
            onClick={runLabs}
            disabled={!labs || labs.length === 0}
            style={{
              marginLeft: 'auto',
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid rgba(34,197,94,0.35)',
              background: !labs || labs.length === 0 ? 'transparent' : 'rgba(34,197,94,0.1)',
              color: !labs || labs.length === 0 ? 'rgba(255,255,255,0.35)' : '#22c55e',
              fontSize: 10,
              fontWeight: 800,
              cursor: !labs || labs.length === 0 ? 'default' : 'pointer',
            }}
          >
            По анализам
          </button>
        </div>
        {(!labs || labs.length === 0) && (
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 6 }}>
            Нет загруженных анализов — кнопка недоступна. Это не «норма», это «нет данных».
          </div>
        )}
        {labResult && (
          <div data-lab-panel="1" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>
              Прочитано: <b>{labResult.used}</b>
              {labResult.unread.length > 0 ? ` · не прочитано: ${labResult.unread.length}` : ''}
              {labResult.oldestDate ? ` · старейший: ${labResult.oldestDate}` : ''}
            </div>
            {!person.sex && (
              <div style={{ fontSize: 9, color: '#f59e0b', lineHeight: 1.4 }}>
                Пол не задан — применены общие границы. Для женских границ нажмите «Из профиля».
              </div>
            )}
            {labResult.oldestDate && (
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4 }}>
                Порог «анализ устарел» не задан — дата показана справочно.
              </div>
            )}
            {labResult.titrations.slice(0, 6).map((t) => (
              <div key={`${t.id}-${t.marker}`} style={{ fontSize: 9, color: 'rgba(255,255,255,0.8)', lineHeight: 1.4 }}>
                • {t.id}: ×{t.factor} по {t.marker} (ступень {t.tier}) — {t.reason}
              </div>
            ))}
            {labResult.stops.slice(0, 4).map((s) => (
              <div key={`${s.marker}-${s.message}`} style={{ fontSize: 9, color: '#f87171', lineHeight: 1.4 }}>
                ⛔ {s.marker}: {s.message}
                {s.blockedIds.length ? ` (${s.blockedIds.join(', ')})` : ''}
              </div>
            ))}
            {labResult.titrations.length === 0 && labResult.stops.length === 0 && (
              <div style={{ fontSize: 9, color: 'var(--text-dim)' }}>Значимых отклонений по правилам ступеней нет.</div>
            )}
            {labResult.unread.length > 0 && (
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4 }}>
                Не прочитаны (единица не приводится):{' '}
                {labResult.unread.map((u) => `${u.code} ${u.value} ${u.unit}`).join(', ')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── ААС / рецептурные: не дозируются ── */}
      <div style={{ ...S.card, border: '1px solid rgba(239,68,68,0.18)' }}>
        <button
          data-others-toggle="1"
          onClick={() => setShowOthers((v) => !v)}
          disabled={under18}
          style={{
            width: '100%',
            padding: '8px 10px',
            borderRadius: 8,
            border: '1px solid rgba(239,68,68,0.25)',
            background: 'rgba(239,68,68,0.06)',
            color: under18 ? 'rgba(255,255,255,0.35)' : '#f87171',
            fontSize: 10,
            fontWeight: 800,
            cursor: under18 ? 'default' : 'pointer',
          }}
        >
          {showOthers ? 'Скрыть' : 'Показать'} ААС и рецептурные ({others.length})
        </button>
        {under18 && (
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 6 }}>
            Раздел ААС/рецептурных закрыт для возраста до 18 лет.
          </div>
        )}
        {showOthers && !under18 && (
          <div style={{ marginTop: 8 }}>
            <input
              value={otherSearch}
              onChange={(e) => setOtherSearch(e.target.value)}
              placeholder={t('Поиск ААС/Rx/пептида')}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(0,0,0,0.25)',
                color: '#fff',
                fontSize: 11,
                marginBottom: 6,
                boxSizing: 'border-box',
              }}
            />
            <PopupSelect label="ААС / рецептурное / пептид" value={otherId} options={otherOpts} onChange={setOtherId} />
            {otherId &&
              (() => {
                const e = others.find((x) => x.id === otherId);
                if (!e) return null;
                const sp = spaceOfEntry(e);
                return (
                  <div
                    data-other-card="1"
                    style={{
                      marginTop: 8,
                      padding: '10px',
                      borderRadius: 10,
                      background: 'rgba(239,68,68,0.06)',
                      border: '1px solid rgba(239,68,68,0.2)',
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>{e.nameRu}</div>
                    <div style={{ fontSize: 9, color: '#f87171', marginTop: 2 }}>{spaceLabelRu(sp)} — это не БАД.</div>
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', marginTop: 4, lineHeight: 1.4 }}>
                      Доза, путь введения, эстер и гарды считаются в главном калькуляторе поддержки/фарма-калькуляторе.
                      Здесь «усвоенная доза» не показывается.
                    </div>
                    <button
                      data-main-calc-handoff="1"
                      onClick={() => onOpenMainCalculator?.()}
                      style={{
                        marginTop: 8,
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: '1px solid rgba(0,230,138,0.35)',
                        background: 'rgba(0,230,138,0.1)',
                        color: '#00e68a',
                        fontSize: 10,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Открыть калькулятор поддержки
                    </button>
                  </div>
                );
              })()}
          </div>
        )}
      </div>

      {/* ── Коррекция всасывания: только для absorbed-оценки ── */}
      {selected && absorbedAllowed && (
        <div style={{ ...S.cardPink }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: '#f44336', marginBottom: 4 }}>
            🧬 Поправка всасывания (оценка, не доза)
          </div>
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginBottom: 6, lineHeight: 1.35 }}>
            Влияет только на строку «оценка всасывания», не на вердикт окна и не на ориентир плана.
          </div>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {Object.entries(PERSONAL_ADJUSTERS).map(([key, adj]) => {
              const active = adjusters.includes(key);
              return (
                <button
                  key={key}
                  data-adjuster={key}
                  onClick={() => setAdjusters((prev) => (active ? prev.filter((k) => k !== key) : [...prev, key]))}
                  style={{
                    padding: '6px 9px',
                    borderRadius: 8,
                    minHeight: 32,
                    border: active ? '1px solid rgba(244,63,94,0.5)' : '1px solid rgba(255,255,255,0.08)',
                    background: active ? 'rgba(244,63,94,0.12)' : 'rgba(255,255,255,0.03)',
                    color: active ? '#f87171' : 'rgba(255,255,255,0.7)',
                    fontSize: 9,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {adj.label} ×{adj.mult.toFixed(2)}
                </button>
              );
            })}
          </div>
          {adjusters.length > 0 && (
            <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 6 }}>
              Суммарный множитель: ×{adjMult.toFixed(2)}
            </div>
          )}
        </div>
      )}

      {/* ── Справочник (единицы из окна; не «назначение») ── */}
      <details style={{ ...S.card, border: '1px solid rgba(167,139,250,0.15)' }}>
        <summary style={{ fontSize: 10, fontWeight: 800, color: '#a78bfa', cursor: 'pointer' }}>
          📖 Справочник терапевтических диапазонов
        </summary>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, marginTop: 6 }}>
          {Object.entries(DOSE_RANGES).map(([key]) => (
            <div
              key={key}
              style={{
                padding: '3px 6px',
                borderRadius: 4,
                fontSize: 9,
                background: 'rgba(167,139,250,0.03)',
                color: 'var(--text-dim)',
              }}
            >
              <span style={{ color: 'var(--text-light)', fontWeight: 600 }}>{doseRangeText(key)}</span>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 9, color: '#c4b5fd', marginTop: 4, lineHeight: 1.4 }}>
          Верхняя граница диапазона — клинический стандарт и может быть выше предела; предел реестра показан рядом. Дозы
          выше предела — только при подтверждённом дефиците/по назначению врача.
        </div>
      </details>

      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', textAlign: 'center', lineHeight: 1.4 }}>
        Точечный помощник: одно вещество, один вопрос. Полный план, стек и расписание — в калькуляторе поддержки.
      </div>
    </div>
  );
};

export default SupportEffectiveDose;
