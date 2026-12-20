/**
 * UserHealthSection — секция "Здоровье" вкладки Пользователь.
 * Хронические заболевания, генетика, травмы + 8 системных подкарточек.
 * Использует PopupValueEditor для ввода значений через попап.
 */
import React, { useState } from 'react';
import { useSectionState } from '../hooks/useSectionState';
import {
  AccordionSection,
  FieldRow,
  PopupValueEditor,
  BoolChip,
  SliderInput,
  GroupHeader,
  colors,
  inputStyle,
  withAlpha,
} from '../ui';
import { NativeIcon } from '../../../native/NativeIcons';
import { pick, tr, useLocale } from '../profile-i18n';
import { localIsoDate } from '../../../../core/local-date';
import { ruCount, RU_ENTRIES } from '../../../../engines/ru-plural';
import {
  CHRONIC_CONDITIONS_LIST,
  ALLERGEN_LIST,
  ORGAN_WEAKNESSES,
  GENETIC_POLYMORPHISMS,
} from '../../../../core/contraindications';

const BP_STAGES = [
  { id: 'normal', label: 'Нормальное' },
  { id: 'prehypertension', label: 'Прегипертония' },
  { id: 'hypertension1', label: 'Гипертония I' },
  { id: 'hypertension2', label: 'Гипертония II' },
];
const HCT_LEVELS = [
  { id: 'none', label: 'Норма' },
  { id: 'mild', label: 'Лёгкое' },
  { id: 'moderate', label: 'Умеренное' },
  { id: 'severe', label: 'Выраженное' },
];
const TRIGL = [
  { id: 'normal', label: 'Норма' },
  { id: 'high', label: 'Высокие' },
];

export const INJURY_TYPES = [
  { id: 'muscle', label: 'Мышца' },
  { id: 'tendon', label: 'Сухожилие' },
  { id: 'ligament', label: 'Связка' },
  { id: 'joint', label: 'Сустав' },
  { id: 'bone', label: 'Кость' },
  { id: 'nerve', label: 'Нерв' },
];
export const INJURY_SIDES = [
  { id: 'left', label: 'Левая' },
  { id: 'right', label: 'Правая' },
  { id: 'both', label: 'Обе' },
];
export const INJURY_LIMITS = [
  { id: 'none', label: 'Нет' },
  { id: 'mild', label: 'Лёгкое' },
  { id: 'moderate', label: 'Умеренное' },
  { id: 'severe', label: 'Сильное' },
  { id: 'full_restriction', label: 'Полное' },
];
const injuryLabel = (opts: { id: string; label: string }[], id: unknown) =>
  opts.find((o) => o.id === id)?.label || String(id ?? '');

const SNP_LIST = [
  { id: 'COMT', label: 'COMT Val158Met' },
  { id: 'MTHFR', label: 'MTHFR C677T' },
  { id: 'ESR1', label: 'ESR1 PvuII' },
  { id: 'AGTR1', label: 'AGTR1 A1166C' },
  { id: 'NOS3', label: 'NOS3 G894T' },
  { id: 'SRD5A2', label: 'SRD5A2' },
  { id: 'CYP3A4', label: 'CYP3A4' },
];
/** Генотипы строго в нотации risk-engine-v7-matrix (GENETIC_TABLE). */
export const SNP_GENOTYPE_OPTIONS: Record<string, { id: string; label: string }[]> = {
  COMT: [
    { id: 'Met/Met', label: 'Met/Met (гомозигота Met)' },
    { id: 'Val/Met', label: 'Val/Met (гетерозигота)' },
    { id: 'Val/Val', label: 'Val/Val (гомозигота Val)' },
  ],
  MTHFR: [
    { id: 'TT', label: 'TT (гомозигота T)' },
    { id: 'CT', label: 'CT (гетерозигота)' },
    { id: 'CC', label: 'CC (гомозигота C)' },
  ],
  ESR1: [
    { id: 'PvuII+', label: 'PvuII+' },
    { id: 'PvuII-', label: 'PvuII−' },
  ],
  AGTR1: [
    { id: 'CC', label: 'CC (гомозигота C)' },
    { id: 'AC', label: 'AC (гетерозигота)' },
    { id: 'AA', label: 'AA (гомозигота A)' },
  ],
  NOS3: [
    { id: 'TT', label: 'TT (гомозигота T)' },
    { id: 'GT', label: 'GT (гетерозигота)' },
    { id: 'GG', label: 'GG (гомозигота G)' },
  ],
  SRD5A2: [
    { id: 'LL', label: 'LL (гомозигота L)' },
    { id: 'LV', label: 'LV (гетерозигота)' },
    { id: 'VV', label: 'VV (гомозигота V)' },
  ],
  CYP3A4: [
    { id: '*22', label: '*22' },
    { id: '*1/*22', label: '*1/*22' },
    { id: '*1/*1', label: '*1/*1' },
  ],
};

const LDL_OPTIONS = [
  { id: 'low', label: 'Низкий' },
  { id: 'normal', label: 'Норма' },
  { id: 'high', label: 'Высокий' },
  { id: 'very_high', label: 'Очень высокий' },
];
const HDL_OPTIONS = [
  { id: 'normal', label: 'Норма' },
  { id: 'low', label: 'Низкий' },
];

const COMMON_INJURIES = [
  'Поясница',
  'Колено',
  'Плечо',
  'Локоть',
  'Запястье',
  'Шея',
  'Бедро',
  'Голеностоп',
  'Бицепс',
  'Трицепс',
];

/**
 * Разбор сохранённых аллергий/исключений: принимает строку с запятыми (легаси)
 * и массив; тримит, убирает пустые элементы и дубликаты без учёта регистра.
 */
export function parseChipTokens(raw: unknown): string[] {
  const source = Array.isArray(raw)
    ? raw.map((x) => String(x ?? ''))
    : typeof raw === 'string'
      ? raw.split(/[,;\n]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of source) {
    const token = part.trim();
    if (!token) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
  }
  return out;
}

const sameChipToken = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

type HealthChipEditorProps = {
  field: 'drugAllergies' | 'excludedSupplements' | 'excludedMeds';
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  knownOptions?: { id: string; label: string }[];
  placeholder: string;
  inputAriaLabel: string;
  addAriaLabel: string;
  color: string;
};

const HealthChipEditor: React.FC<HealthChipEditorProps> = ({
  field,
  label,
  values,
  onChange,
  knownOptions,
  placeholder,
  inputAriaLabel,
  addAriaLabel,
  color,
}) => {
  const locale = useLocale();
  const [draft, setDraft] = useState('');

  const knownTokens = new Set<string>();
  for (const opt of knownOptions || []) {
    knownTokens.add(opt.label.trim().toLowerCase());
    knownTokens.add(opt.id.trim().toLowerCase());
  }

  const canonicalToken = (token: string) => {
    const known = (knownOptions || []).find((o) => sameChipToken(token, o.label) || sameChipToken(token, o.id));
    return known ? known.label : token;
  };

  const mergeValues = (incoming: string[]) => {
    const next = [...values];
    for (const rawToken of incoming) {
      const token = canonicalToken(rawToken);
      if (!token) continue;
      if (next.some((v) => sameChipToken(v, token))) continue;
      next.push(token);
    }
    if (next.length !== values.length) onChange(next);
  };

  const addDraftTokens = (raw: string) => {
    const incoming = parseChipTokens(raw);
    if (!incoming.length) return;
    mergeValues(incoming);
  };

  const toggleKnown = (opt: { id: string; label: string }) => {
    const selected = values.some((v) => sameChipToken(v, opt.label) || sameChipToken(v, opt.id));
    if (selected) {
      onChange(values.filter((v) => !(sameChipToken(v, opt.label) || sameChipToken(v, opt.id))));
    } else {
      onChange([...values, opt.label]);
    }
  };

  const removeValue = (token: string) => {
    onChange(values.filter((v) => !sameChipToken(v, token)));
  };

  const commitDraft = () => {
    if (!draft.trim()) {
      setDraft('');
      return;
    }
    addDraftTokens(draft);
    setDraft('');
  };

  const customValues = values.filter((v) => !knownTokens.has(v.trim().toLowerCase()));

  return (
    <div className="health-chip-field" data-health-field={field} style={{ marginBottom: 14 }}>
      <div
        style={{
          fontSize: 11,
          fontWeight: 800,
          color: 'rgba(255,255,255,0.75)',
          marginBottom: 8,
        }}
      >
        {tr(locale, label)}
      </div>
      {knownOptions && knownOptions.length > 0 && (
        <div
          className="health-chip-group"
          role="group"
          aria-label={pick(locale, `${label}: известные`, `${tr(locale, label)}: known`)}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}
        >
          {knownOptions.map((opt) => {
            const checked = values.some((v) => sameChipToken(v, opt.label) || sameChipToken(v, opt.id));
            return (
              <BoolChip
                key={opt.id}
                label={opt.label}
                checked={checked}
                onChange={() => toggleKnown(opt)}
                color={color}
              />
            );
          })}
        </div>
      )}
      {customValues.length > 0 && (
        <div
          className="health-chip-group"
          role="group"
          aria-label={pick(locale, `${label}: выбранные`, `${tr(locale, label)}: selected`)}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}
        >
          {customValues.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => removeValue(v)}
              aria-pressed={true}
              aria-label={pick(locale, `Убрать ${v}`, `Remove ${v}`)}
              data-custom-chip={v}
              style={{
                minHeight: 44,
                padding: '10px 15px',
                borderRadius: 999,
                fontSize: 12.5,
                fontWeight: 800,
                cursor: 'pointer',
                border: `1px solid ${withAlpha(color, 'bb')}`,
                background: `linear-gradient(135deg, ${withAlpha(color, '30')}, ${withAlpha(color, '12')})`,
                color: '#fff',
                boxShadow: `0 4px 14px ${withAlpha(color, '28')}, inset 0 1px 0 rgba(255,255,255,0.12)`,
                transition: 'all 0.2s',
              }}
            >
              ✓ {v}
            </button>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          type="text"
          value={draft}
          onChange={(e) => {
            const raw = e.target.value;
            if (/[,;\n]/.test(raw)) {
              addDraftTokens(raw);
              setDraft('');
            } else {
              setDraft(raw);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
            }
            if (e.key === 'Escape') setDraft('');
          }}
          onBlur={commitDraft}
          placeholder={tr(locale, placeholder)}
          aria-label={tr(locale, inputAriaLabel)}
          className="profile-textinput health-chip-input"
          style={{ ...inputStyle, flex: 1, width: 'auto', minWidth: 0, minHeight: 44, fontSize: 16 }}
        />
        <button
          type="button"
          onClick={commitDraft}
          aria-label={tr(locale, addAriaLabel)}
          className="health-chip-add"
          style={{
            minHeight: 44,
            minWidth: 44,
            padding: '10px 14px',
            borderRadius: 13,
            border: `1px solid ${withAlpha(color, '66')}`,
            background: `linear-gradient(135deg, ${withAlpha(color, '30')}, ${withAlpha(color, '12')})`,
            color: '#fff',
            fontSize: 12.5,
            fontWeight: 700,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {tr(locale, 'Добавить')}
        </button>
      </div>
    </div>
  );
};

export const UserHealthSection: React.FC = React.memo(function UserHealthSection() {
  const locale = useLocale();
  const [health, updateHealth] = useSectionState('health');
  const [editInjury, setEditInjury] = useState<number | null>(null);
  const injuries: any[] = Array.isArray(health.injuries) ? (health.injuries as any[]) : [];
  const patchInjury = (idx: number, patch: Record<string, unknown>) => {
    updateHealth({ injuries: injuries.map((it, j) => (j === idx ? { ...it, ...patch } : it)) as any });
  };
  const removeInjury = (idx: number) => {
    updateHealth({ injuries: injuries.filter((_, j) => j !== idx) as any });
    setEditInjury((cur) => (cur === idx ? null : cur != null && cur > idx ? cur - 1 : cur));
  };

  return (
    <AccordionSection
      id="profile-section-1-2"
      title="1.2 Здоровье"
      subtitle="Хроника, аллергии, генетика, риски, системные показатели"
      icon={<NativeIcon name="heart" size={20} />}
      color={colors.danger}
      badge={pick(
        locale,
        ruCount((health.chronicConditions?.length || 0) + (health.injuries?.length || 0), RU_ENTRIES),
        `${(health.chronicConditions?.length || 0) + (health.injuries?.length || 0)} total`,
      )}
    >
      {/* Хронические заболевания */}
      <div style={{ marginBottom: 16 }}>
        <GroupHeader
          icon={<NativeIcon name="alertTriangle" size={14} />}
          title="Хронические заболевания"
          color={colors.danger}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {CHRONIC_CONDITIONS_LIST.map((c) => (
            <BoolChip
              key={c.id}
              label={c.label}
              checked={(Array.isArray(health.chronicConditions) ? health.chronicConditions : []).includes(c.id)}
              onChange={() => {
                const arr = Array.isArray(health.chronicConditions) ? health.chronicConditions : [];
                updateHealth({
                  chronicConditions: arr.includes(c.id) ? arr.filter((x) => x !== c.id) : [...arr, c.id],
                });
              }}
              color={colors.danger}
            />
          ))}
        </div>
      </div>

      {/* Генетика */}
      <div style={{ marginBottom: 16 }}>
        <GroupHeader icon={<NativeIcon name="layers" size={14} />} title="Генетика (SNP)" color={colors.purple} />
        <FieldRow cols={2}>
          {SNP_LIST.map((snp) => (
            <PopupValueEditor
              key={snp.id}
              label={snp.label}
              value={health.genetics?.[snp.id]}
              type="select"
              options={SNP_GENOTYPE_OPTIONS[snp.id] || []}
              onChange={(v) => updateHealth({ genetics: { ...(health.genetics || {}), [snp.id]: v } })}
              placeholder="—"
            />
          ))}
        </FieldRow>
      </div>

      {/* Кардио */}
      <div
        style={{
          marginBottom: 14,
          padding: 13,
          borderRadius: 16,
          background: 'linear-gradient(180deg, rgba(239,68,68,0.10), rgba(239,68,68,0.03))',
          border: '1px solid rgba(239,68,68,0.22)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
        }}
      >
        <GroupHeader
          icon={<NativeIcon name="heart" size={14} />}
          title="Кардио"
          color={colors.danger}
          style={{ marginBottom: 11 }}
        />
        <FieldRow cols={3}>
          <PopupValueEditor
            label="Стадия АД"
            value={health.bpStage}
            type="select"
            options={BP_STAGES}
            onChange={(v) => updateHealth({ bpStage: v as any })}
            placeholder="—"
          />
          <PopupValueEditor
            label="Гематокрит"
            value={health.hctElevation}
            type="select"
            options={HCT_LEVELS}
            onChange={(v) => updateHealth({ hctElevation: v as any })}
            placeholder="—"
          />
          <PopupValueEditor
            label="ЧСС покоя"
            value={health.heartRate}
            unit="уд/мин"
            type="number"
            min={30}
            max={150}
            onChange={(v) => updateHealth({ heartRate: v ?? undefined })}
            placeholder="—"
          />
          <PopupValueEditor
            label="LDL"
            value={health.ldlElevation}
            type="select"
            options={LDL_OPTIONS}
            onChange={(v) => updateHealth({ ldlElevation: v })}
            placeholder="—"
          />
          <PopupValueEditor
            label="HDL"
            value={health.hdlLow === undefined ? undefined : health.hdlLow ? 'low' : 'normal'}
            type="select"
            options={HDL_OPTIONS}
            onChange={(v) => updateHealth({ hdlLow: v === 'low' })}
            placeholder="—"
          />
          <PopupValueEditor
            label="Триглицериды"
            value={health.triglycerides}
            type="select"
            options={TRIGL}
            onChange={(v) => updateHealth({ triglycerides: v as any })}
            placeholder="—"
          />
        </FieldRow>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <BoolChip
            label="Сердечно-сосудистые в анамнезе"
            checked={health.previousCVD}
            onChange={(v) => updateHealth({ previousCVD: v })}
            color={colors.danger}
          />
          <BoolChip
            label="ССЗ в семье"
            checked={health.familyCVD}
            onChange={(v) => updateHealth({ familyCVD: v })}
            color={colors.danger}
          />
        </div>
      </div>

      {/* Неврология */}
      <div
        style={{
          marginBottom: 14,
          padding: 13,
          borderRadius: 16,
          background: 'linear-gradient(180deg, rgba(139,92,246,0.10), rgba(139,92,246,0.03))',
          border: '1px solid rgba(139,92,246,0.22)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
        }}
      >
        <GroupHeader
          icon={<NativeIcon name="zap" size={14} />}
          title="Неврология"
          color={colors.purple}
          style={{ marginBottom: 11 }}
        />
        <FieldRow cols={3}>
          <SliderInput
            label="Дофамин (1-5)"
            value={health.dopamineScore}
            onChange={(v) => updateHealth({ dopamineScore: v })}
            min={1}
            max={5}
            color={colors.purple}
            direction="good"
            minLabel="апатия, ничего не радует"
            maxLabel="отличное настроение, интерес к жизни"
          />
          <SliderInput
            label="Серотонин (1-5)"
            value={health.serotoninScore}
            onChange={(v) => updateHealth({ serotoninScore: v })}
            min={1}
            max={5}
            color={colors.purple}
            direction="good"
            minLabel="подавленность, тревожность"
            maxLabel="спокойствие, стабильное настроение"
          />
          <SliderInput
            label="Агрессия (1-5)"
            value={health.aggressionScore}
            onChange={(v) => updateHealth({ aggressionScore: v })}
            min={1}
            max={5}
            color={colors.purple}
            direction="bad"
            minLabel="спокойный, сдержанный"
            maxLabel="вспыльчивый, легко завестись"
          />
        </FieldRow>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          {[
            { k: 'memoryIssues', l: 'Память' },
            { k: 'focusIssues', l: 'Концентрация' },
            { k: 'slowThinking', l: 'Замедленное мышление' },
            { k: 'headaches', l: 'Головные боли' },
            { k: 'weatherDependent', l: 'Метеозависимость' },
          ].map((o) => (
            <BoolChip
              key={o.k}
              label={o.l}
              checked={!!(health as any)[o.k]}
              onChange={(v) => updateHealth({ [o.k]: v } as any)}
              color={colors.purple}
            />
          ))}
        </div>
      </div>

      {/* ЖКТ */}
      <div
        style={{
          marginBottom: 14,
          padding: 13,
          borderRadius: 16,
          background: `linear-gradient(180deg, ${withAlpha(colors.green, '1a')}, ${withAlpha(colors.green, '08')})`,
          border: `1px solid ${withAlpha(colors.green, '38')}`,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
        }}
      >
        <GroupHeader
          icon={<NativeIcon name="bowl" size={14} />}
          title="ЖКТ"
          color={colors.green}
          style={{ marginBottom: 11 }}
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { k: 'bloating', l: 'Вздутие' },
            { k: 'heartburn', l: 'Изжога' },
            { k: 'constipation', l: 'Запоры' },
            { k: 'diarrhea', l: 'Диарея' },
            { k: 'diagnosedIBS', l: 'СРК' },
            { k: 'enzymeSupport', l: 'Ферменты' },
            { k: 'probioticUse', l: 'Пробиотики' },
          ].map((o) => (
            <BoolChip
              key={o.k}
              label={o.l}
              checked={!!(health as any)[o.k]}
              onChange={(v) => updateHealth({ [o.k]: v } as any)}
              color={colors.green}
            />
          ))}
        </div>
      </div>

      {/* Психология */}
      <div
        style={{
          marginBottom: 14,
          padding: 13,
          borderRadius: 16,
          background: 'linear-gradient(180deg, rgba(236,72,153,0.10), rgba(236,72,153,0.03))',
          border: '1px solid rgba(236,72,153,0.22)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
        }}
      >
        <GroupHeader
          icon={<NativeIcon name="message" size={14} />}
          title="Психология"
          color={colors.pink}
          style={{ marginBottom: 11 }}
        />
        <FieldRow cols={3}>
          <SliderInput
            label="Страх потери (1-5)"
            value={health.fearOfLoss}
            onChange={(v) => updateHealth({ fearOfLoss: v })}
            min={1}
            max={5}
            color={colors.pink}
            direction="bad"
            minLabel="нет страха потерять форму"
            maxLabel="постоянно боюсь потерять результаты"
          />
          <SliderInput
            label="Одержимость зеркалом (1-5)"
            value={health.mirrorObsession}
            onChange={(v) => updateHealth({ mirrorObsession: v })}
            min={1}
            max={5}
            color={colors.pink}
            direction="bad"
            minLabel="не зациклен на внешности"
            maxLabel="постоянно смотрюсь в зеркало, недоволен"
          />
          <SliderInput
            label="Апатия off-cycle (1-5)"
            value={health.apathyOffCycle}
            onChange={(v) => updateHealth({ apathyOffCycle: v })}
            min={1}
            max={5}
            color={colors.pink}
            direction="bad"
            minLabel="нормальное состояние без курса"
            maxLabel="сильная апатия, ничего не хочется"
          />
        </FieldRow>
      </div>

      {/* ОДА */}
      <div style={{ marginBottom: 16 }}>
        <GroupHeader
          icon={<NativeIcon name="move" size={14} />}
          title="Опорно-двигательный аппарат"
          color={colors.orange}
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {[
            { k: 'jointPain', l: 'Суставы' },
            { k: 'ligamentIssues', l: 'Связки' },
            { k: 'backPain', l: 'Поясница' },
            { k: 'cramps', l: 'Мышечные судороги' },
          ].map((o) => (
            <BoolChip
              key={o.k}
              label={o.l}
              checked={!!(health as any)[o.k]}
              onChange={(v) => updateHealth({ [o.k]: v } as any)}
            />
          ))}
        </div>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: '0.8px',
            color: 'rgba(255,255,255,0.55)',
            marginBottom: 8,
          }}
        >
          {pick(locale, 'ТРАВМЫ', 'INJURIES')}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          {injuries.filter(Boolean).map((inj, i) => (
            <span
              key={inj?.id || i}
              data-injury-chip={inj?.location || ''}
              style={{
                padding: '4px 4px 4px 8px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                background: 'linear-gradient(135deg, rgba(245,158,11,0.22), rgba(245,158,11,0.08))',
                color: '#fff',
                border: `1px solid ${editInjury === i ? 'rgba(245,158,11,0.85)' : 'rgba(245,158,11,0.4)'}`,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                boxShadow: '0 4px 14px rgba(245,158,11,0.2)',
                minHeight: 44,
              }}
            >
              <button
                type="button"
                onClick={() => setEditInjury(editInjury === i ? null : i)}
                aria-expanded={editInjury === i}
                aria-label={pick(
                  locale,
                  `Изменить травму ${inj?.location || ''}`,
                  `Edit injury ${inj?.location || ''}`,
                )}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  minHeight: 44,
                  padding: '0 6px',
                  textAlign: 'left',
                }}
              >
                {pick(
                  locale,
                  `${inj?.location || '—'} · боль ${inj?.painLevel ?? 0}/10 · ${injuryLabel(INJURY_SIDES, inj?.side)}`,
                  `${inj?.location || '—'} · pain ${inj?.painLevel ?? 0}/10 · ${tr(locale, injuryLabel(INJURY_SIDES, inj?.side))}`,
                )}
              </button>
              <button
                type="button"
                onClick={() => removeInjury(i)}
                aria-label={pick(
                  locale,
                  `Убрать травму ${inj?.location || ''}`,
                  `Remove injury ${inj?.location || ''}`,
                )}
                style={{
                  cursor: 'pointer',
                  width: 44,
                  height: 44,
                  border: 'none',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(0,0,0,0.3)',
                  color: '#fff',
                  fontSize: 12,
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
        {editInjury !== null && injuries[editInjury] && (
          <div
            data-injury-editor={injuries[editInjury]?.location || 'injury'}
            style={{
              marginBottom: 10,
              padding: 12,
              borderRadius: 14,
              background: 'rgba(245,158,11,0.08)',
              border: '1px solid rgba(245,158,11,0.3)',
            }}
          >
            <FieldRow cols={2}>
              <PopupValueEditor
                label="Сила боли"
                value={injuries[editInjury]?.painLevel ?? 0}
                unit="/10"
                type="number"
                min={0}
                max={10}
                onChange={(v) => patchInjury(editInjury, { painLevel: v ?? 0 })}
              />
              <PopupValueEditor
                label="Тип травмы"
                value={injuries[editInjury]?.type}
                type="select"
                options={INJURY_TYPES}
                onChange={(v) => patchInjury(editInjury, { type: v })}
                placeholder="—"
              />
              <PopupValueEditor
                label="Сторона"
                value={injuries[editInjury]?.side}
                type="select"
                options={INJURY_SIDES}
                onChange={(v) => patchInjury(editInjury, { side: v })}
                placeholder="—"
              />
              <PopupValueEditor
                label="Ограничение движений"
                value={injuries[editInjury]?.movementLimit}
                type="select"
                options={INJURY_LIMITS}
                onChange={(v) => patchInjury(editInjury, { movementLimit: v })}
                placeholder="—"
              />
              <PopupValueEditor
                label="Заметка"
                value={injuries[editInjury]?.notes}
                type="text"
                onChange={(v) => patchInjury(editInjury, { notes: v })}
                placeholder="Например: после жима 03.12"
              />
            </FieldRow>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
              <BoolChip
                label="Хроническая"
                checked={!!injuries[editInjury]?.chronic}
                onChange={(v) => patchInjury(editInjury, { chronic: v })}
                color={colors.warning}
              />
              <button
                type="button"
                onClick={() => setEditInjury(null)}
                style={{
                  minHeight: 44,
                  padding: '8px 14px',
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.16)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {pick(locale, 'Готово', 'Done')}
              </button>
            </div>
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {COMMON_INJURIES.filter(
            (loc) => !(Array.isArray(health.injuries) ? health.injuries : []).some((i) => i?.location === loc),
          ).map((loc) => (
            <button
              key={loc}
              onClick={() =>
                updateHealth({
                  injuries: [
                    ...(Array.isArray(health.injuries) ? health.injuries : []),
                    {
                      id: 'inj_' + Date.now(),
                      location: loc,
                      // Нейтральные значения: детали (боль/тип/сторона/ограничение)
                      // задаёт пользователь в редакторе травмы, а не выдуманный стаб.
                      type: 'muscle',
                      painLevel: 0,
                      movementLimit: 'none',
                      side: 'both',
                      chronic: false,
                      date: localIsoDate(),
                    },
                  ],
                })
              }
              className="pf-inj-add"
              style={{
                padding: '10px 14px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                background: 'rgba(255,255,255,0.04)',
                color: 'rgba(255,255,255,0.65)',
                border: '1px dashed rgba(255,255,255,0.18)',
                cursor: 'pointer',
                minHeight: 44,
              }}
            >
              + {tr(locale, loc)}
            </button>
          ))}
        </div>
      </div>

      {/* Эпикриз */}
      <div style={{ marginBottom: 16 }}>
        <GroupHeader icon={<NativeIcon name="notebook" size={14} />} title="Эпикриз" color={colors.teal} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { k: 'pastGyno', l: 'Гинекомастия' },
            { k: 'pastLibidoDrop', l: 'Падение либидо' },
            { k: 'pastHctSpike', l: 'Скачок гематокрита' },
            { k: 'pastLiverIssues', l: 'Проблемы с печенью' },
            { k: 'pastKidneyIssues', l: 'Проблемы с почками' },
          ].map((o) => (
            <BoolChip
              key={o.k}
              label={o.l}
              checked={!!(health as any)[o.k]}
              onChange={(v) => updateHealth({ [o.k]: v } as any)}
            />
          ))}
        </div>
      </div>

      {/* Стоматология */}
      <div style={{ marginBottom: 16 }}>
        <GroupHeader icon={<NativeIcon name="smile" size={14} />} title="Стоматология" color={colors.blue} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { k: 'bleedingGums', l: 'Кровоточат дёсны' },
            { k: 'looseTeeth', l: 'Шатаются зубы' },
          ].map((o) => (
            <BoolChip
              key={o.k}
              label={o.l}
              checked={!!(health as any)[o.k]}
              onChange={(v) => updateHealth({ [o.k]: v } as any)}
            />
          ))}
        </div>
      </div>

      {/* Токсическая нагрузка */}
      <div style={{ marginBottom: 16 }}>
        <GroupHeader
          icon={<NativeIcon name="alertTriangle" size={14} />}
          title="Токсическая нагрузка"
          color={colors.warning}
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <BoolChip
            label="Вредная работа"
            checked={health.hazardousWork}
            onChange={(v) => updateHealth({ hazardousWork: v })}
          />
          <BoolChip
            label="Регулярный приём НПВС"
            checked={health.regularNSAIDs}
            onChange={(v) => updateHealth({ regularNSAIDs: v })}
          />
        </div>
      </div>

      {/* Аллергии и исключения */}
      <div>
        <GroupHeader
          icon={<NativeIcon name="pill" size={14} />}
          title="Аллергии на лекарства и исключения"
          color={colors.pink}
        />
        <div style={{ fontSize: 11, color: colors.textMuted, marginBottom: 10, lineHeight: 1.45 }}>
          {tr(
            locale,
            'Отметьте известные аллергены или добавьте свои значения через запятую. Нажмите на чип, чтобы убрать его.',
          )}
        </div>
        <HealthChipEditor
          field="drugAllergies"
          label="Аллергия на лекарства"
          values={parseChipTokens(health.drugAllergies)}
          knownOptions={ALLERGEN_LIST}
          onChange={(tokens) => updateHealth({ drugAllergies: tokens.join(', ') })}
          placeholder="Своя аллергия (несколько через запятую)..."
          inputAriaLabel="Добавить свою аллергию"
          addAriaLabel="Добавить аллергию"
          color={colors.pink}
        />
        <HealthChipEditor
          field="excludedSupplements"
          label="Исключить БАДы (код)"
          values={parseChipTokens(health.excludedSupplements)}
          onChange={(tokens) => updateHealth({ excludedSupplements: tokens })}
          placeholder="Код БАДа (несколько через запятую)..."
          inputAriaLabel="Добавить код БАДа"
          addAriaLabel="Добавить БАД"
          color={colors.warning}
        />
        <HealthChipEditor
          field="excludedMeds"
          label="Исключить лекарства (код)"
          values={parseChipTokens(health.excludedMeds)}
          onChange={(tokens) => updateHealth({ excludedMeds: tokens })}
          placeholder="Код лекарства (несколько через запятую)..."
          inputAriaLabel="Добавить код лекарства"
          addAriaLabel="Добавить лекарство"
          color={colors.danger}
        />
      </div>
    </AccordionSection>
  );
});
