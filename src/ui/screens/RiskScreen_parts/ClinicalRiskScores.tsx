/**
 * ClinicalRiskScores.tsx — «Клиническая оценка (доказательные шкалы)» для экрана
 * «Риски»: 5 блоков доказательного слоя (ССЗ-контекст, печень/FIB-4, почки
 * KDIGO 2024, гематокрит, HPG-ось) из `evaluateClinicalRiskScores`.
 *
 * Результаты — только отображение; интерактивны 4 селекта входов SCORE2 /
 * SCORE2-OP / PREVENT (регион ESC 2021, курение сейчас, терапия АГ, статины)
 * и при диабете в профиле — числовое поле «Возраст диагностики диабета»
 * (SCORE2-Diabetes). САД — среднее за 7 дней из дневника АД, ОХС/ЛПВП/HbA1c/UACR
 * — из анализов, ИМТ — из профиля рост/вес. Предпочтения пользователя — в
 * localStorage `he_score2_prefs_v1`. Данные — из `useDataLink()` (`labs`,
 * `profile.settings.personal.age/sex/height/weight`, `profile.settings.lifestyle.smoke`,
 * `profile.settings.health`, `course`). Токены — CSS-переменные с фолбэками; на
 * 390×844 карточки переносятся в столбец (flex-wrap + minWidth: 0 + word-break).
 */
import React, { useMemo, useState } from 'react';
import { useDataLink } from '../../../core/data-link';
import { getAvgBp } from '../../../core/bp-hr-data';
import {
  evaluateClinicalRiskScores,
  type ClinicalRiskBlock,
  type ClinicalRiskStatus,
} from '../../../engines/clinical-risk-scores';

const STATUS_LABEL: Record<ClinicalRiskStatus, string> = {
  ok: 'в норме',
  attention: 'внимание',
  high: 'отклонение',
  unknown: 'нет данных',
};

/** Текст статуса блока для бейджа и тестов. */
export function clinicalStatusLabel(status: ClinicalRiskStatus): string {
  return STATUS_LABEL[status] ?? STATUS_LABEL.unknown;
}

const STATUS_PALETTE: Record<ClinicalRiskStatus, { color: string; bg: string; border: string }> = {
  ok: {
    color: 'var(--accent, #22c55e)',
    bg: 'rgba(34, 197, 94, 0.10)',
    border: 'rgba(34, 197, 94, 0.30)',
  },
  attention: {
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.10)',
    border: 'rgba(245, 158, 11, 0.30)',
  },
  high: {
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.10)',
    border: 'rgba(239, 68, 68, 0.30)',
  },
  unknown: {
    color: 'var(--text-dim, rgba(248,250,252,0.68))',
    bg: 'var(--surface-subtle, rgba(255,255,255,0.045))',
    border: 'var(--border-subtle, rgba(255,255,255,0.08))',
  },
};

const CARD_STYLE: React.CSSProperties = {
  flex: '1 1 280px',
  minWidth: 0,
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: '12px 14px',
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  color: 'var(--text, #f8fafc)',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const DIM_TEXT = 'var(--text-dim, rgba(248,250,252,0.68))';

/* ── Входы SCORE2 (регион ESC 2021, курение сейчас) ── */

type Score2Region = 'low' | 'moderate' | 'high' | 'very_high';

interface Score2Prefs {
  region?: Score2Region;
  /** `null` — пользователь явно вернул «не указано», чтобы профиль не подставлялся обратно. */
  smoker?: boolean | null;
  /** Терапия АГ (для PREVENT); `null` — явно «не указано». */
  bpTx?: boolean | null;
  /** Приём статинов (для PREVENT); `null` — явно «не указано». */
  statin?: boolean | null;
  /** Возраст диагностики диабета (для SCORE2-Diabetes); `null` — не указан. */
  dmAge?: number | null;
}

const SCORE2_PREFS_KEY = 'he_score2_prefs_v1';
const SCORE2_REGION_VALUES: readonly Score2Region[] = ['low', 'moderate', 'high', 'very_high'];

function isScore2Region(value: unknown): value is Score2Region {
  return typeof value === 'string' && (SCORE2_REGION_VALUES as readonly string[]).includes(value);
}

/** Разбор локальных предпочтений SCORE2: битый JSON/чужие типы → пустые предпочтения. */
function parseScore2Prefs(raw: string | null): Score2Prefs {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Битый JSON в localStorage — игнорируем сохранённые предпочтения, не роняем экран.
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const record = parsed as Record<string, unknown>;
  const prefs: Score2Prefs = {};
  if (isScore2Region(record.region)) prefs.region = record.region;
  if (typeof record.smoker === 'boolean' || record.smoker === null) prefs.smoker = record.smoker;
  if (typeof record.bpTx === 'boolean' || record.bpTx === null) prefs.bpTx = record.bpTx;
  if (typeof record.statin === 'boolean' || record.statin === null) prefs.statin = record.statin;
  if (record.dmAge === null) prefs.dmAge = null;
  else if (typeof record.dmAge === 'number' && Number.isFinite(record.dmAge) && record.dmAge > 0)
    prefs.dmAge = record.dmAge;
  return prefs;
}

/** Чтение предпочтений SCORE2 (localStorage недоступен → пусто, без догадок). */
function readScore2Prefs(): Score2Prefs {
  try {
    return parseScore2Prefs(localStorage.getItem(SCORE2_PREFS_KEY));
  } catch {
    // localStorage недоступен (приватный режим/WebView) — работаем без сохранённых предпочтений.
    return {};
  }
}

/** Сохранение предпочтений SCORE2; сбой записи не ломает экран (выбор живёт в состоянии до перезагрузки). */
function writeScore2Prefs(prefs: Score2Prefs): void {
  try {
    localStorage.setItem(SCORE2_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Квота/запрет записи в localStorage — предпочтение действует только до перезагрузки экрана.
  }
}

const SCORE2_FIELD_STYLE: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  flex: '1 1 170px',
  minWidth: 0,
  fontSize: 12,
  lineHeight: 1.4,
  color: DIM_TEXT,
};

const SCORE2_SELECT_STYLE: React.CSSProperties = {
  boxSizing: 'border-box',
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  fontSize: 13,
  lineHeight: 1.3,
};

const SCORE2_HINT_STYLE: React.CSSProperties = {
  flexBasis: '100%',
  minWidth: 0,
  display: 'grid',
  gap: 2,
  fontSize: 11,
  lineHeight: 1.45,
  color: DIM_TEXT,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const ClinicalRiskCard: React.FC<{ block: ClinicalRiskBlock }> = ({ block }) => {
  const palette = STATUS_PALETTE[block.status] ?? STATUS_PALETTE.unknown;
  return (
    <article
      data-clinical-score={block.id}
      data-clinical-status={block.status}
      style={{ ...CARD_STYLE, border: `1px solid ${palette.border}` }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 8px', minWidth: 0 }}>
        <h4
          style={{
            margin: 0,
            flex: '1 1 170px',
            minWidth: 0,
            fontSize: 13.5,
            fontWeight: 800,
            lineHeight: 1.35,
            color: 'var(--text, #f8fafc)',
          }}
        >
          {block.title}
        </h4>
        <span
          style={{
            flexShrink: 0,
            padding: '3px 9px',
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 800,
            lineHeight: 1.3,
            color: palette.color,
            background: palette.bg,
            border: `1px solid ${palette.border}`,
          }}
        >
          {clinicalStatusLabel(block.status)}
        </span>
      </div>

      {block.value ? (
        <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.35, color: 'var(--text, #f8fafc)' }}>
          {block.value}
        </div>
      ) : null}

      <div style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--text, #f8fafc)' }}>{block.summary}</div>

      {block.details.length > 0 ? (
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 3 }}>
          {block.details.map((line, i) => (
            <li key={i} style={{ fontSize: 12, lineHeight: 1.45, color: DIM_TEXT }}>
              {line}
            </li>
          ))}
        </ul>
      ) : null}

      {block.evidence.length > 0 ? (
        <div
          style={{
            marginTop: 2,
            paddingTop: 6,
            borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            display: 'grid',
            gap: 3,
          }}
        >
          {block.evidence.map((line, i) => (
            <div key={i} style={{ fontSize: 10.5, lineHeight: 1.45, color: DIM_TEXT }}>
              {line}
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
};

export const ClinicalRiskScores: React.FC = () => {
  const linked = useDataLink();
  const labs = linked?.labs ?? [];
  const course = linked?.course ?? [];
  const personal = linked?.profile?.settings?.personal;
  const age = typeof personal?.age === 'number' ? personal.age : undefined;
  const sex = personal?.sex === 'female' ? 'female' : personal?.sex === 'male' ? 'male' : undefined;
  /** Профиль: только строгое `true` — дефолтный `false` не считается явным «не курю». */
  const profileSmoke = linked?.profile?.settings?.lifestyle?.smoke === true;
  /** Флаги профиля: диабет и установленные ССЗ — критерии исключения SCORE2 (ESC 2021); для SCORE2-OP/PREVENT диабет — предиктор. */
  const health = linked?.profile?.settings?.health;
  const diabetes = health?.contraindications?.diabetes === true;
  const establishedCvd = health?.contraindications?.cvd === true || health?.previousCVD === true;
  /** ИМТ из профиля (рост/вес) — вход PREVENT; нет валидных значений → нет данных. */
  const heightCm =
    typeof personal?.height === 'number' && Number.isFinite(personal.height) && personal.height > 0
      ? personal.height
      : undefined;
  const weightKg =
    typeof personal?.weight === 'number' && Number.isFinite(personal.weight) && personal.weight > 0
      ? personal.weight
      : undefined;
  const bmi = useMemo(() => {
    if (heightCm === undefined || weightKg === undefined) return undefined;
    const value = weightKg / (heightCm / 100) ** 2;
    return Number.isFinite(value) && value > 0 ? Math.round(value * 10) / 10 : undefined;
  }, [heightCm, weightKg]);

  const [prefs, setPrefs] = useState<Score2Prefs>(readScore2Prefs);

  const score2Region = prefs.region;
  // `prefs.smoker === null` — пользователь явно снял выбор, профиль не подставляем обратно.
  const smoker =
    prefs.smoker === null ? undefined : prefs.smoker !== undefined ? prefs.smoker : profileSmoke ? true : undefined;
  const smokerValue = smoker === true ? 'yes' : smoker === false ? 'no' : '';
  // Терапия АГ и статины: профиль их не хранит — только явный выбор пользователя (null — «не указано»).
  const bpTreat = prefs.bpTx === true ? true : prefs.bpTx === false ? false : undefined;
  const statin = prefs.statin === true ? true : prefs.statin === false ? false : undefined;
  const bpTreatValue = bpTreat === true ? 'yes' : bpTreat === false ? 'no' : '';
  const statinValue = statin === true ? 'yes' : statin === false ? 'no' : '';

  const updatePrefs = (patch: Partial<Score2Prefs>): void => {
    const next: Score2Prefs = { ...prefs, ...patch };
    setPrefs(next);
    writeScore2Prefs(next);
  };

  const onRegionChange = (raw: string): void => {
    updatePrefs({ region: isScore2Region(raw) ? raw : undefined });
  };

  const onSmokerChange = (raw: string): void => {
    updatePrefs({ smoker: raw === 'yes' ? true : raw === 'no' ? false : null });
  };

  const onBpTxChange = (raw: string): void => {
    updatePrefs({ bpTx: raw === 'yes' ? true : raw === 'no' ? false : null });
  };

  const onStatinChange = (raw: string): void => {
    updatePrefs({ statin: raw === 'yes' ? true : raw === 'no' ? false : null });
  };

  /** Возраст диагностики диабета (SCORE2-Diabetes): пусто/некорректно → null («не указан»). */
  const dmAge = prefs.dmAge === null || prefs.dmAge === undefined ? undefined : prefs.dmAge;
  const onDmAgeChange = (raw: string): void => {
    const trimmed = raw.trim();
    const n = Number(trimmed);
    updatePrefs({ dmAge: trimmed === '' || !Number.isFinite(n) || n <= 0 ? null : n });
  };

  /** САД для SCORE2 — среднее систолическое за 7 дней из дневника АД (localStorage). */
  const sbp = useMemo(() => {
    try {
      const avg = getAvgBp(7);
      const systolic = avg?.systolic;
      return typeof systolic === 'number' && Number.isFinite(systolic) && systolic > 0 ? systolic : undefined;
    } catch {
      // Дневник АД недоступен/повреждён — считаем, что САД нет (не подставляем суррогат).
      return undefined;
    }
  }, []);

  /** Вход движка курса — только `substanceId` (остальные поля строки не читаются). */
  const courseInput = useMemo(
    () => (Array.isArray(course) ? course.map((c) => ({ substanceId: c?.substanceId })) : []),
    [course],
  );

  const result = useMemo(
    () =>
      evaluateClinicalRiskScores({
        labs,
        age,
        sex,
        course: courseInput,
        smoker,
        sbp,
        score2Region,
        diabetes,
        establishedCvd,
        bmi,
        bpTreat,
        statin,
        diabetesAge: dmAge,
      }),
    [labs, age, sex, courseInput, smoker, sbp, score2Region, diabetes, establishedCvd, bmi, bpTreat, statin, dmAge],
  );

  return (
    <section
      className="clinical-risk-scores"
      aria-label="Клиническая оценка (доказательные шкалы)"
      style={{
        display: 'grid',
        gap: 10,
        width: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        color: 'var(--text, #f8fafc)',
      }}
    >
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 10px', minWidth: 0 }}>
        <h3
          style={{
            margin: 0,
            fontSize: 15,
            fontWeight: 800,
            lineHeight: 1.3,
            color: 'var(--text, #f8fafc)',
          }}
        >
          🩺 Клиническая оценка (доказательные шкалы)
        </h3>
        <span style={{ fontSize: 12, lineHeight: 1.4, color: DIM_TEXT }}>
          Не диагноз и не назначение; интерпретация — с врачом.
        </span>
      </header>

      <p
        role="note"
        data-clinical-disclaimer=""
        style={{
          margin: 0,
          padding: '10px 12px',
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          color: DIM_TEXT,
          fontSize: 12,
          lineHeight: 1.5,
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
        }}
      >
        {result.disclaimer}
      </p>

      <div
        data-score2-inputs=""
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          gap: '8px 10px',
          minWidth: 0,
          boxSizing: 'border-box',
          padding: '10px 12px',
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-2, #181d26)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        <label style={SCORE2_FIELD_STYLE}>
          Регион риска SCORE2 (ESC 2021)
          <select
            aria-label="Регион риска SCORE2"
            value={score2Region ?? ''}
            onChange={(e) => onRegionChange(e.target.value)}
            style={SCORE2_SELECT_STYLE}
          >
            <option value="">не указан</option>
            <option value="low">низкий</option>
            <option value="moderate">умеренный</option>
            <option value="high">высокий</option>
            <option value="very_high">очень высокий</option>
          </select>
        </label>

        <label style={SCORE2_FIELD_STYLE}>
          Курение сейчас
          <select
            aria-label="Курение сейчас"
            value={smokerValue}
            onChange={(e) => onSmokerChange(e.target.value)}
            style={SCORE2_SELECT_STYLE}
          >
            <option value="">не указано</option>
            <option value="no">нет</option>
            <option value="yes">да</option>
          </select>
        </label>

        <label style={SCORE2_FIELD_STYLE}>
          Терапия АГ
          <select
            aria-label="Терапия АГ"
            value={bpTreatValue}
            onChange={(e) => onBpTxChange(e.target.value)}
            style={SCORE2_SELECT_STYLE}
          >
            <option value="">не указано</option>
            <option value="no">нет</option>
            <option value="yes">да</option>
          </select>
        </label>

        <label style={SCORE2_FIELD_STYLE}>
          Статины
          <select
            aria-label="Статины"
            value={statinValue}
            onChange={(e) => onStatinChange(e.target.value)}
            style={SCORE2_SELECT_STYLE}
          >
            <option value="">не указано</option>
            <option value="no">нет</option>
            <option value="yes">да</option>
          </select>
        </label>

        <div style={SCORE2_HINT_STYLE}>
          <span>
            САД — среднее АД за 7 дней (дневник АД); ОХС и ЛПВП — из анализов; ИМТ — из профиля (рост/вес), eGFR — из
            анализов или CKD-EPI 2021. SCORE2: 40–69 лет без ССЗ и диабета, не валидирована у пользователей ААС;
            SCORE2-OP — с 70 лет; PREVENT — 30–79 лет. При СД 2 типа 40–69 лет — SCORE2-Diabetes: укажите возраст
            диагностики диабета (HbA1c и eGFR — из анализов).
          </span>
          <span data-score2-sbp="">{sbp !== undefined ? `САД: ${sbp} мм рт. ст.` : 'САД: нет данных'}</span>
          <span data-prevent-bmi="">
            {bmi !== undefined ? `ИМТ: ${bmi} кг/м²` : 'ИМТ: нет данных (укажите рост и вес в профиле)'}
          </span>
        </div>
      </div>

      {diabetes ? (
        <div
          data-score2dm-inputs=""
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            gap: '8px 10px',
            minWidth: 0,
            boxSizing: 'border-box',
            padding: '10px 12px',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <label style={SCORE2_FIELD_STYLE}>
            Возраст диагностики диабета
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={age}
              step={1}
              aria-label="Возраст диагностики диабета"
              value={dmAge ?? ''}
              onChange={(e) => onDmAgeChange(e.target.value)}
              style={SCORE2_SELECT_STYLE}
            />
          </label>
          <div style={SCORE2_HINT_STYLE}>
            <span>
              SCORE2-Diabetes (ESC 2023): 40–69 лет с СД 2 типа без установленных ССЗ; нужны возраст диагностики
              диабета, HbA1c и eGFR. Не валидирована у пользователей ААС.
            </span>
          </div>
        </div>
      ) : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', gap: 10, minWidth: 0 }}>
        {result.blocks.map((block) => (
          <ClinicalRiskCard key={block.id} block={block} />
        ))}
      </div>

      {result.sources.length > 0 ? (
        <div
          data-clinical-sources=""
          style={{
            display: 'grid',
            gap: 2,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: DIM_TEXT }}>Источники (PMID/DOI)</div>
          {result.sources.map((src, i) => (
            <div
              key={i}
              style={{
                fontSize: 10.5,
                lineHeight: 1.45,
                color: DIM_TEXT,
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
              }}
            >
              {src}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
};
