import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ArmPlan } from '../../../engines/arm/arm-types';
import { ARM_READY_PROGRAMS } from '../../../engines/arm/arm-ready-programs';
import type { ArmReadyProgram } from '../../../engines/arm/arm-ready-program.types';
import { compileArmReadyProgram } from '../../../engines/arm/arm-ready-program.engine';
import { attachArmExplanations } from '../../../engines/arm/arm-rationale.engine';
import { refreshArmPlanSnapshot } from '../../../engines/arm/arm-plan-snapshot.engine';
import { getArmFeatureFlags } from '../../../engines/arm/arm-feature-flags';
import { recommendArmPrograms } from '../../../engines/arm/arm-compat';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { ArmBadge, ArmEmptyState, ArmNotice, armScrollTop } from './arm-ui-states';
import { armLocalize, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { ruCount } from '../../../engines/ru-plural';
import {
  armProgramRatingFor,
  armProgramRatingsConfigured,
  loadArmProgramRatingCache,
  rateArmProgram,
  syncArmProgramRatings,
  type ArmProgramRatingCache,
} from '../../../engines/arm/arm-program-ratings.engine';
import type { ArmClubServerErrorCode } from '../../../engines/arm/arm-club-server.engine';
import { ARM_GOAL_LABEL, ARM_MUSCLE_RU, ARM_TECHNIQUE_LABEL } from '../../../engines/arm/arm-types';
import {
  ARM_DISC_RU,
  ARM_EQUIP_PROFILE_RU,
  ARM_GOAL_RU,
  ARM_IMPLEMENT_RU,
  ARM_LEVEL_RU,
  ARM_PHASE_RU,
  ARM_PROVENANCE_RU,
  ARM_ROLE_RU,
  ARM_TECH_RU,
  armContraindicationsRu,
  armEquipmentProfilesRu,
  armImplementsRu,
  armReadyLoadText,
  armRu,
  armSessionLabelRu,
} from './arm-labels-ru';
import { parseArmIsoDay } from '../../../engines/arm/arm-plan-progress';
import {
  ARM_MUSCLE_EN,
  ARM_TAG_EN,
  armLocalizeReadyMessageEn,
  armReadyExerciseCues,
  armReadyExerciseName,
  armReadyExerciseNote,
  armReadyProgramDescription,
  armReadyProgramProvenanceNote,
  armReadyProgramSessionText,
  armReadyProgramSubtitle,
  armReadyProgramTitle,
  armReadyProgramTradeoffs,
  armReadyProgramWeekText,
  armReadyProgramWhyForWhom,
  getArmReadyProgramEn,
} from '../../../data/arm-programs-en';

const ARM_EX_NAME_BY_ID: Record<string, string> = Object.fromEntries(ARM_EXERCISES.map((e) => [e.id, e.name]));

const FAV_KEY = 'he_arm_ready_favorites_v1';
const RECENT_KEY = 'he_arm_ready_recent_v1';

const PROGRAM_TITLE_BY_ID = new Map(ARM_READY_PROGRAMS.map((p) => [p.id, p.title] as const));

export interface ArmLibraryProfile {
  goal?: string;
  level?: string;
  technique?: string;
  weeks?: number;
  discipline?: string;
  daysPerWeek?: number;
  equipment?: string[];
  gymProfileId?: 'full_gym' | 'home_minimal' | 'travel';
  injuries?: string[];
  weakPoints?: string[];
  sex?: 'male' | 'female';
  ageYears?: number;
  maxSessionMinutes?: number;
  workMax?: Record<string, number>;
  bench?: Record<string, number>;
}

export function compatReasonRu(reason: string, locale: ArmLang = 'ru'): string {
  const raw = String(reason || '');
  const L = (ru: string, en: string) => armLocalize(locale, ru, en);
  const mEq = /^оборудование\s+(.+)$/.exec(raw);
  if (mEq) return `${L('оборудование', 'equipment')}: ${armRu(ARM_EQUIP_PROFILE_RU, mEq[1])}`;
  const mLevel = /^уровень\s+(.+)$/.exec(raw);
  if (mLevel) return `${L('уровень', 'level')}: ${levelLabel(mLevel[1], locale)}`;
  const mGoal = /^цель\s+(.+)$/.exec(raw);
  if (mGoal) return `${L('цель', 'goal')}: ${armRu(ARM_GOAL_RU, mGoal[1])}`;
  const mTech = /^стиль\s+(.+)$/.exec(raw);
  if (mTech)
    return `${L('стиль', 'style')}: ${
      locale === 'ru'
        ? armRu({ balanced: 'Универсальный', hook: 'Крюк', toproll: 'Верх', press: 'Пресс' }, mTech[1])
        : armRu(ARM_TECH_RU, mTech[1])
    }`;
  const mDisc = /^дисциплина\s+(.+)$/.exec(raw);
  if (mDisc) return `${L('дисциплина', 'discipline')}: ${armRu(ARM_DISC_RU, mDisc[1])}`;
  if (locale !== 'ru') {
    const mWeeks = /^длина\s+(\d+)\s+нед$/.exec(raw);
    if (mWeeks) return `${L('длина', 'length')}: ${mWeeks[1]} ${L('нед', 'weeks')}`;
    const mDays = /^(\d+)\s+дн\/нед$/.exec(raw);
    if (mDays) return `${mDays[1]} ${L('дн/нед', 'days/week')}`;
    if (raw === 'возврат/травмы учтены') return L('возврат/травмы учтены', 'return-to-load/injuries considered');
    if (raw === 'женский') return L('женский', 'female');
  }
  return raw;
}

const DEFAULT_LIBRARY_PROFILE: ArmLibraryProfile = {
  goal: 'strength',
  level: 'intermediate',
  technique: 'balanced',
  weeks: 8,
  discipline: 'armwrestling',
};

function readList(key: string): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeList(key: string, ids: string[]) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(ids.slice(-20)));
  } catch {
    /* ignore */
  }
}

function levelLabel(l: string, locale: ArmLang = 'ru'): string {
  const en =
    l === 'beginner'
      ? 'beginner'
      : l === 'intermediate'
        ? 'intermediate'
        : l === 'advanced'
          ? 'advanced'
          : l === 'enhanced'
            ? 'enhanced'
            : l;
  const ru =
    l === 'beginner'
      ? 'новичок'
      : l === 'intermediate'
        ? 'средний'
        : l === 'advanced'
          ? 'продвинутый'
          : l === 'enhanced'
            ? 'на курсе'
            : l;
  return armLocalize(locale, ru, en);
}

const MUSCLE_TOKEN_RE = new RegExp(`\\b(${Object.keys(ARM_MUSCLE_RU).join('|')})\\b`, 'g');

/** Мягко переводит служебные enum-токены в сообщениях diff/warning в человекочитаемые подписи (RU/EN/ES). */
export function humanizeArmText(text: unknown, locale: ArmLang = 'ru'): string {
  const raw = String(text ?? '');
  if (locale === 'en') {
    return armLocalizeReadyMessageEn(raw).replace(MUSCLE_TOKEN_RE, (m) => ARM_MUSCLE_EN[m] || m);
  }
  if (locale === 'es') {
    const enOut = humanizeArmText(raw, 'en');
    // ES-перевод исходной строки (если есть в словаре ARM) + замены токенов на ES-подписи.
    const base = armLocalize('es', raw, enOut);
    if (base === enOut) return base; // словарного ES-перевода нет — честный EN-fallback без сырых токенов
    return base
      .replace(/wrist_ext\b/g, armLocalize('es', 'wrist_extensors', 'wrist extensors'))
      .replace(MUSCLE_TOKEN_RE, (m) => armRu(ARM_MUSCLE_RU, m))
      .replace(/\b(beginner|intermediate|advanced|enhanced)\b/g, (m) => levelLabel(m, 'es'))
      .replace(/\b(full_gym|home_minimal|travel)\b/g, (m) => armRu(ARM_EQUIP_PROFILE_RU, m))
      .replace(/\b(armwrestling|armlifting|hybrid)\b/g, (m) => armRu(ARM_DISC_RU, m))
      .replace(/\b(strength|peaking|hypertrophy|endurance|maintenance)\b/g, (m) => armRu(ARM_GOAL_RU, m))
      .replace(/\b(balanced|hook|toproll|press)\b/g, (m) => armRu(ARM_TECH_RU, m))
      .replace(
        /\b(official_rules|evidence|practice|project_method|faithful|catalog|finalizer|coach|manual|imported)\b/g,
        (m) => armRu(ARM_PROVENANCE_RU, m),
      );
  }
  return raw
    .replace(/wrist_ext\b/g, 'wrist_extensors')
    .replace(MUSCLE_TOKEN_RE, (m) => ARM_MUSCLE_RU[m] || m)
    .replace(/\b(beginner|intermediate|advanced|enhanced)\b/g, (m) => levelLabel(m, 'ru'))
    .replace(/\b(full_gym|home_minimal|travel)\b/g, (m) => armRu(ARM_EQUIP_PROFILE_RU, m))
    .replace(/\b(armwrestling|armlifting|hybrid)\b/g, (m) => armRu(ARM_DISC_RU, m))
    .replace(/\b(strength|peaking|hypertrophy|endurance|maintenance)\b/g, (m) => armRu(ARM_GOAL_RU, m))
    .replace(/\b(balanced|hook|toproll|press)\b/g, (m) => armRu(ARM_TECH_RU, m))
    .replace(
      /\b(official_rules|evidence|practice|project_method|faithful|catalog|finalizer|coach|manual|imported)\b/g,
      (m) => armRu(ARM_PROVENANCE_RU, m),
    );
}

/** RU/EN/ES текст ошибки community-оценки по коду (без выдуманных оценок при офлайне). */
function armProgramRatingErrorText(code: ArmClubServerErrorCode | undefined, locale: ArmLang): string {
  const t = (ru: string, enText: string) => armLocalize(locale, ru, enText);
  switch (code) {
    case 'no_token':
      return t(
        'Войдите в облако (привязка синхронизации), чтобы оценивать программы.',
        'Link cloud sync to rate programs.',
      );
    case 'invalid_stars':
    case 'invalid_program':
      return t('Некорректная оценка.', 'Invalid rating.');
    case 'invalid_program_id':
      return t('Некорректный ID программы.', 'Invalid program ID.');
    case 'rate_limited':
      return t(
        'Слишком много новых оценок: попробуйте позже (лимит 20 в час / 100 в сутки).',
        'Too many new ratings: try again later (limit 20/hour / 100/day).',
      );
    case 'invalid_token':
      return t('Токен синхронизации недействителен.', 'Sync token is invalid.');
    case 'network':
      return t('Нет связи с сервером — оценка не отправлена.', 'No connection to server — rating not submitted.');
    case 'bad_response':
      return t('Некорректный ответ сервера.', 'Unexpected server response.');
    case 'server':
      return t('Сервер отклонил оценку.', 'Server rejected the rating.');
    default:
      return t('Не удалось отправить оценку.', 'Could not submit the rating.');
  }
}

/**
 * Компактный блок community-оценки программы: серверная сводка (★ avg · votes) + 5 звёзд.
 * Честность: без голосов — «Пока нет оценок»; ошибка показывается рядом, оценка не подменяется.
 */
export function ArmProgramRatingBlock(props: {
  programId: string;
  avg: number;
  votes: number;
  myStars: number | null;
  busy?: boolean;
  error?: string | null;
  onRate?: (programId: string, stars: number) => void;
}) {
  const lang = useArmLang();
  const t = (ru: string, enText: string) => armPick(lang, ru, enText);
  const votes = Number.isFinite(props.votes) ? Math.max(0, Math.trunc(props.votes)) : 0;
  const avg = Number.isFinite(props.avg) ? Math.min(5, Math.max(0, props.avg)) : 0;
  const votesRu = ruCount(votes, ['оценка', 'оценки', 'оценок']);
  const votesEn = `${votes} ${votes === 1 ? 'rating' : 'ratings'}`;
  const votesEs = `${votes} ${votes === 1 ? 'valoración' : 'valoraciones'}`;
  const summary =
    votes > 0
      ? lang === 'es'
        ? `★ ${avg.toFixed(1)} · ${votesEs}`
        : t(`★ ${avg.toFixed(1)} · ${votesRu}`, `★ ${avg.toFixed(1)} · ${votesEn}`)
      : t('Пока нет оценок', 'No ratings yet');
  return (
    <div
      className="av2-row"
      style={{ marginTop: 6, gap: 6, flexWrap: 'wrap' }}
      data-arm="prog-rating"
      data-program-id={props.programId}
    >
      <span className="av2-hint" data-arm="prog-rating-summary">
        {summary}
      </span>
      <div className="av2-row" role="group" aria-label={t('Оценка программы', 'Program rating')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className="av2-chip av2-chip-sm"
            data-arm="prog-rate-star"
            data-star={n}
            aria-label={t(`Оценить на ${n}`, `Rate ${n}`)}
            aria-pressed={props.myStars === n}
            disabled={props.busy}
            onClick={() => props.onRate?.(props.programId, n)}
          >
            ★
          </button>
        ))}
      </div>
      {props.error ? (
        <span className="av2-hint" role="status" data-arm="prog-rating-error">
          {props.error}
        </span>
      ) : null}
    </div>
  );
}

export function ArmProgramLibraryV2(props: {
  onBack?: () => void;
  onPickPlan?: (plan: ArmPlan, program?: ArmReadyProgram, meta?: any) => void;
  onToast?: (msg: string) => void;
  profile?: ArmLibraryProfile;
}) {
  const armLang = useArmLang();
  const en = armLang !== 'ru';
  const locale: 'ru' | 'en' = en ? 'en' : 'ru';
  const t = (ru: string, enText: string) => armPick(armLang, ru, enText);
  /** RU-значение и его EN-вариант → выбор по языку ARM (ES через словарь ARM → EN-fallback). */
  const tri = <T,>(ru: T, enVal: T): T => {
    if (armLang === 'ru') return ru;
    if (armLang === 'en') return enVal;
    if (typeof ru === 'string') {
      const esOut = armLocalize('es', ru, typeof enVal === 'string' ? enVal : undefined);
      // Шаблонный ES-перевод движковых строк может оставить русские captures — честно падаем в EN.
      if (/[А-Яа-яЁё]/.test(esOut)) return enVal;
      return esOut as unknown as T;
    }
    if (Array.isArray(ru)) return ru.map((v, i) => tri(v, Array.isArray(enVal) ? enVal[i] : v)) as unknown as T;
    return enVal;
  };
  const programTitle = (p: ArmReadyProgram) =>
    tri(armReadyProgramTitle(p.id, 'ru', p.title), armReadyProgramTitle(p.id, 'en', p.title));
  const programSubtitle = (p: ArmReadyProgram) =>
    tri(p.subtitle || '', armReadyProgramSubtitle(p.id, 'en', p.subtitle || ''));
  const programDescription = (p: ArmReadyProgram) =>
    tri(armReadyProgramDescription(p.id, 'ru', p.description), armReadyProgramDescription(p.id, 'en', p.description));
  const programWhyForWhom = (p: ArmReadyProgram) =>
    tri(armReadyProgramWhyForWhom(p.id, 'ru', p.whyForWhom), armReadyProgramWhyForWhom(p.id, 'en', p.whyForWhom));
  const programTradeoffs = (p: ArmReadyProgram) =>
    tri(armReadyProgramTradeoffs(p.id, 'ru', p.tradeoffs), armReadyProgramTradeoffs(p.id, 'en', p.tradeoffs));
  const programProvenanceNote = (p: ArmReadyProgram) =>
    tri(
      armReadyProgramProvenanceNote(p.id, 'ru', p.provenance?.note || ''),
      armReadyProgramProvenanceNote(p.id, 'en', p.provenance?.note || ''),
    );
  const [flags] = useState(() => getArmFeatureFlags());
  const [q, setQ] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 900);
  const [sortRec, setSortRec] = useState(false);
  const [disc, setDisc] = useState<'all' | 'armwrestling' | 'armlifting' | 'hybrid'>('all');
  const [goal, setGoal] = useState<'all' | 'strength' | 'peaking' | 'hypertrophy' | 'endurance' | 'maintenance'>('all');
  const [level, setLevel] = useState<'all' | 'beginner' | 'intermediate' | 'advanced' | 'enhanced'>('all');
  const [weeksKey, setWeeksKey] = useState<'all' | '4' | '6' | '8' | '12' | '12+'>('all');
  const [equip, setEquip] = useState<'all' | 'full_gym' | 'home_minimal' | 'travel'>('all');
  const [onlyFav, setOnlyFav] = useState(false);
  const [fav, setFav] = useState<string[]>(() => readList(FAV_KEY));
  const [recent, setRecent] = useState<string[]>(() => readList(RECENT_KEY));
  const [selected, setSelected] = useState<ArmReadyProgram | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [detailWeek, setDetailWeek] = useState(1);
  const [adaptMode, setAdaptMode] = useState<'faithful' | 'adapt'>('faithful');
  const [targetWeeks, setTargetWeeks] = useState<string>('');
  const [startDate, setStartDate] = useState('');
  const [adaptEquip, setAdaptEquip] = useState<'full_gym' | 'home_minimal' | 'travel' | ''>('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [diff, setDiff] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ratingsCache, setRatingsCache] = useState<ArmProgramRatingCache>(() => loadArmProgramRatingCache());
  const [ratingBusyIds, setRatingBusyIds] = useState<string[]>([]);
  const [ratingErrors, setRatingErrors] = useState<Record<string, ArmClubServerErrorCode | 'unknown'>>({});
  const mountedRef = useRef(true);
  // Счётчик локальных изменений оценки: устаревший sync не должен перетирать только что поставленную оценку.
  const ratingMutationRef = useRef(0);

  useEffect(() => {
    setDetailWeek(1);
    setWarnings([]);
    setDiff([]);
    setError(null);
    armScrollTop();
  }, [selected?.id]);

  // Community-оценки: локальный кэш сразу, серверная сводка — только если облако/токен настроены.
  useEffect(() => {
    mountedRef.current = true;
    let alive = true;
    setRatingsCache(loadArmProgramRatingCache());
    if (armProgramRatingsConfigured()) {
      const startedAt = ratingMutationRef.current;
      syncArmProgramRatings()
        .then((res) => {
          if (!alive || !mountedRef.current) return;
          // Если пользователь успел поставить/изменить оценку во время запроса — не откатываем кэш.
          if (res.ok && ratingMutationRef.current === startedAt) setRatingsCache(res.cache);
        })
        .catch(() => {
          /* офлайн: остаёмся на локальном кэше */
        });
    }
    return () => {
      alive = false;
      mountedRef.current = false;
    };
  }, []);

  const compatById = useMemo(() => {
    const profile = props.profile || DEFAULT_LIBRARY_PROFILE;
    const targets = ARM_READY_PROGRAMS.map((p) => ({ ...p, level: p.levels as string[] }));
    const rec = recommendArmPrograms(profile, targets, ARM_READY_PROGRAMS.length);
    const out: Record<string, { score: number; reasons: string[] }> = {};
    for (const r of rec) out[r.id] = { score: r.compatScore, reasons: r.compatReasons };
    return out;
  }, [props.profile]);

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = ARM_READY_PROGRAMS.filter((p) => {
      if (onlyFav && !fav.includes(p.id)) return false;
      if (disc !== 'all' && p.discipline !== disc && !(disc === 'hybrid' && p.discipline === 'hybrid')) return false;
      if (goal !== 'all' && !p.goals.includes(goal)) return false;
      if (level !== 'all' && !p.levels.includes(level)) return false;
      if (equip !== 'all' && !p.equipmentProfiles.includes(equip)) return false;
      if (weeksKey === '4' && p.weeks !== 4) return false;
      if (weeksKey === '6' && p.weeks !== 6) return false;
      if (weeksKey === '8' && p.weeks !== 8) return false;
      if (weeksKey === '12' && p.weeks !== 12) return false;
      if (weeksKey === '12+' && p.weeks < 12) return false;
      if (query) {
        const baseHay =
          `${p.title} ${p.subtitle || ''} ${p.description} ${p.tags.join(' ')} ${p.weeks} ${p.goals.join(' ')} ${p.goals
            .map((g) => armRu(ARM_GOAL_RU, g))
            .join(' ')} ${p.levels
            .map((l) => levelLabel(l, armLang))
            .join(' ')} ${p.implements.map((i) => armRu(ARM_IMPLEMENT_RU, i)).join(' ')} ${p.equipmentProfiles
            .map((e) => armRu(ARM_EQUIP_PROFILE_RU, e))
            .join(' ')}`.toLowerCase();
        let hay = baseHay;
        if (locale === 'en') {
          const en = getArmReadyProgramEn(p.id);
          const enTags = p.tags.map((tag) => ARM_TAG_EN[tag] || tag).join(' ');
          const enSessions = en?.sessions.map((s) => `${s.title} ${s.focus}`).join(' ') || '';
          hay = `${baseHay} ${en?.title || ''} ${en?.subtitle || ''} ${en?.description || ''} ${en?.focus || ''} ${(
            en?.whyForWhom || []
          ).join(' ')} ${(en?.tradeoffs || []).join(' ')} ${enSessions} ${enTags}`.toLowerCase();
          if (armLang === 'es') {
            // ES: добавляем локализованные (ES-словарь → EN-fallback) название/подзаголовок/описание.
            const esTitle = tri(armReadyProgramTitle(p.id, 'ru', p.title), armReadyProgramTitle(p.id, 'en', p.title));
            const esSub = tri(p.subtitle || '', en?.subtitle || p.subtitle || '');
            const esDesc = tri(
              armReadyProgramDescription(p.id, 'ru', p.description),
              armReadyProgramDescription(p.id, 'en', p.description),
            );
            hay += ` ${esTitle} ${esSub} ${esDesc}`.toLowerCase();
          }
        }
        if (!hay.includes(query)) return false;
      }
      return true;
    });
    if (!sortRec) return filtered;
    const sortTitle = (p: ArmReadyProgram) =>
      armLang === 'es'
        ? tri(armReadyProgramTitle(p.id, 'ru', p.title), armReadyProgramTitle(p.id, 'en', p.title))
        : locale === 'en'
          ? armReadyProgramTitle(p.id, 'en', p.title)
          : p.title;
    return filtered.slice().sort((a, b) => {
      const ca = compatById[a.id]?.score ?? 0;
      const cb = compatById[b.id]?.score ?? 0;
      return cb - ca || sortTitle(a).localeCompare(sortTitle(b));
    });
  }, [q, disc, goal, level, weeksKey, equip, onlyFav, fav, sortRec, compatById, locale, armLang]);

  const toggleFav = (id: string) => {
    const next = fav.includes(id) ? fav.filter((x) => x !== id) : [...fav, id];
    setFav(next);
    writeList(FAV_KEY, next);
  };
  const toggleCompare = (id: string) => {
    setCompare((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 4 ? prev : [...prev, id]));
  };
  const rememberRecent = (id: string) => {
    const next = [...recent.filter((x) => x !== id), id];
    setRecent(next);
    writeList(RECENT_KEY, next);
  };
  const rateProgram = async (programId: string, stars: number) => {
    if (ratingBusyIds.includes(programId)) return;
    ratingMutationRef.current += 1;
    setRatingBusyIds((prev) => (prev.includes(programId) ? prev : [...prev, programId]));
    setRatingErrors((prev) => {
      if (!(programId in prev)) return prev;
      const next = { ...prev };
      delete next[programId];
      return next;
    });
    try {
      const res = await rateArmProgram(programId, stars, new Date().toISOString());
      if (!mountedRef.current) return;
      if (res.ok) {
        setRatingsCache(res.cache);
      } else {
        setRatingErrors((prev) => ({ ...prev, [programId]: res.code ?? 'unknown' }));
      }
    } catch {
      if (mountedRef.current) setRatingErrors((prev) => ({ ...prev, [programId]: 'unknown' }));
    } finally {
      if (mountedRef.current) setRatingBusyIds((prev) => prev.filter((id) => id !== programId));
    }
  };
  const ratingBlockFor = (programId: string) => {
    const rating = armProgramRatingFor(ratingsCache, programId);
    const err = ratingErrors[programId];
    return (
      <ArmProgramRatingBlock
        programId={programId}
        avg={rating.avg}
        votes={rating.votes}
        myStars={rating.myStars}
        busy={ratingBusyIds.includes(programId)}
        error={err ? armProgramRatingErrorText(err === 'unknown' ? undefined : err, armLang) : null}
        onRate={(id, stars) => void rateProgram(id, stars)}
      />
    );
  };
  const compile = (program: ArmReadyProgram) => {
    try {
      setError(null);
      const prof = props.profile || DEFAULT_LIBRARY_PROFILE;
      if (startDate && parseArmIsoDay(startDate) == null) {
        setError(
          t(
            'Дата старта должна быть в формате ГГГГ-ММ-ДД (например, 2027-01-04).',
            'Start date must be in YYYY-MM-DD format (for example, 2027-01-04).',
          ),
        );
        return;
      }
      if (targetWeeks !== '' && adaptMode === 'adapt') {
        const tw = Number(targetWeeks);
        if (!Number.isFinite(tw) || tw < 2 || tw > 24) {
          setError(
            t(
              'Целевая длина: от 2 до 24 недель (оставьте пустым, чтобы сохранить длину программы).',
              'Target length: 2 to 24 weeks (leave empty to keep the program length).',
            ),
          );
          return;
        }
      }
      const injuries = Array.isArray(prof.injuries)
        ? prof.injuries
            .map((x: any) =>
              typeof x === 'string'
                ? { muscle: x, volumePct: 50 }
                : x && typeof x === 'object' && x.muscle
                  ? { muscle: String(x.muscle), volumePct: Number(x.volumePct) || 50 }
                  : null,
            )
            .filter(Boolean)
        : undefined;
      const opts: any = {
        mode: adaptMode,
        ...(adaptMode === 'adapt' && prof.level ? { level: prof.level } : {}),
        ...(adaptMode === 'adapt' && prof.goal ? { goal: prof.goal } : {}),
        ...(adaptMode === 'adapt' && prof.technique ? { technique: prof.technique } : {}),
        ...(adaptMode === 'adapt' && prof.daysPerWeek ? { daysPerWeek: prof.daysPerWeek } : {}),
        ...(Array.isArray(prof.equipment) && prof.equipment.length ? { equipment: prof.equipment } : {}),
        ...(prof.maxSessionMinutes ? { maxSessionMinutes: prof.maxSessionMinutes } : {}),
        ...(prof.workMax && Object.keys(prof.workMax).length ? { workMax: prof.workMax } : {}),
        ...(injuries && injuries.length ? { injuries } : {}),
        ...(startDate ? { planStartDate: startDate } : {}),
        ...(adaptMode === 'adapt' && targetWeeks && Number(targetWeeks) > 0
          ? { targetWeeks: Number(targetWeeks) }
          : {}),
        ...(adaptMode === 'adapt' && adaptEquip
          ? { equipmentProfile: adaptEquip }
          : prof.gymProfileId
            ? { equipmentProfile: prof.gymProfileId }
            : {}),
      };
      const res: any = compileArmReadyProgram(program, opts);
      let plan: ArmPlan = res?.plan || res;
      const w: string[] = Array.isArray(res?.warnings) ? res.warnings : [];
      const d: any[] = Array.isArray(res?.diff) ? res.diff : [];
      setWarnings(w);
      setDiff(d);
      rememberRecent(program.id);
      if (plan && Array.isArray(plan.weeks)) {
        if (flags.armExplanations) {
          try {
            plan = attachArmExplanations(plan, (plan as any).inputSnapshot || undefined);
          } catch {
            /* объяснения не должны ломать компиляцию */
          }
        }
        try {
          // Снимок считаем после attach explanations — planSnapshotId совпадает с планом.
          const level = String((plan as any).level || (plan as any).inputSnapshot?.level || 'intermediate');
          plan = refreshArmPlanSnapshot(plan, level) as ArmPlan;
        } catch {
          /* снимок не должен ломать компиляцию */
        }
        setSelected(program);
        const warningsForMeta = armLang !== 'ru' ? w.map((x) => humanizeArmText(x, armLang)) : w;
        const diffForMeta =
          armLang !== 'ru'
            ? d.map((item: any) =>
                item && typeof item === 'object'
                  ? { ...item, message: humanizeArmText(item.message, armLang) }
                  : humanizeArmText(item, armLang),
              )
            : d;
        props.onPickPlan?.(plan, program, {
          warnings: warningsForMeta,
          diff: diffForMeta,
          mode: adaptMode,
          flags,
        });
        const compiledTitle = programTitle(program);
        props.onToast?.(
          armLang === 'es'
            ? `Programa «${compiledTitle}» compilada (${adaptMode === 'faithful' ? 'exacta' : 'adaptada'}).`
            : t(
                `Программа «${compiledTitle}» собрана (${adaptMode === 'faithful' ? 'точно' : 'адаптировано'}).`,
                `Program "${compiledTitle}" compiled (${adaptMode === 'faithful' ? 'as written' : 'adapted'}).`,
              ),
        );
      } else {
        setError(t('Компилятор не вернул план.', 'Compiler did not return a plan.'));
      }
    } catch (e: any) {
      setError(String(e?.message || e));
    }
  };

  const selectedWeek =
    selected?.weeksPlan?.find((w) => Number(w.week) === Number(detailWeek)) || selected?.weeksPlan?.[0];
  const selectedWeekEn =
    selected && selectedWeek && armLang !== 'ru'
      ? tri(
          armReadyProgramWeekText(selected.id, selectedWeek, 'ru'),
          armReadyProgramWeekText(selected.id, selectedWeek, 'en'),
        )
      : null;
  const compareList = ARM_READY_PROGRAMS.filter((p) => compare.includes(p.id));
  const activeFilterCount =
    (disc !== 'all' ? 1 : 0) +
    (goal !== 'all' ? 1 : 0) +
    (level !== 'all' ? 1 : 0) +
    (weeksKey !== 'all' ? 1 : 0) +
    (equip !== 'all' ? 1 : 0) +
    (onlyFav ? 1 : 0);

  if (!flags.armReadyPrograms) {
    return (
      <div data-arm="v2-library">
        <ArmNotice tone="info">
          {t('Готовые программы отключены в настройках.', 'Ready-made programs are disabled in settings.')}
        </ArmNotice>
      </div>
    );
  }

  return (
    <div data-arm="v2-library">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">
            {t('Готовые программы', 'Ready-made programs')} · {ARM_READY_PROGRAMS.length}
          </h2>
          <p className="av2-sub">
            {t(
              'Полные программы с неделями/днями/упражнениями. «Точно» — как написано, «Адаптировать» — под ваши условия и diff.',
              'Full programs with weeks/days/exercises. "Faithful" — as written; "Adapt" — tailored to your conditions and diff.',
            )}
          </p>
        </div>
        <div className="av2-actions">
          {props.onBack ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onBack}>
              {t('← На главную', '← Home')}
            </button>
          ) : null}
          {compare.length ? (
            <button type="button" className="av2-btn" onClick={() => setShowCompare((v) => !v)}>
              {t(`Сравнить (${compare.length})`, `Compare (${compare.length})`)}
            </button>
          ) : null}
        </div>
      </div>

      {selected ? (
        <div data-arm="v2-program-detail">
          <div className="av2-card av2-detail-hero">
            <div className="av2-row av2-row-between">
              <div>
                <h3 className="av2-card-title">{programTitle(selected)}</h3>
                <p className="av2-sub">{programSubtitle(selected) || programDescription(selected)}</p>
                {ratingBlockFor(selected.id)}
              </div>
              <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setSelected(null)}>
                {t('← К списку', '← Back to list')}
              </button>
            </div>
            <div className="av2-row" style={{ marginBottom: 10 }}>
              <ArmBadge tone="info">{armRu(ARM_DISC_RU, selected.discipline)}</ArmBadge>
              {selected.goals.map((g) => (
                <ArmBadge key={g}>{armRu(ARM_GOAL_RU, g, ARM_GOAL_LABEL[g] || g)}</ArmBadge>
              ))}
              {selected.levels.map((l) => (
                <ArmBadge key={l}>{levelLabel(l, armLang)}</ArmBadge>
              ))}
              <ArmBadge>
                {selected.weeks} {t('нед', 'wk')} · {selected.daysPerWeek} {t('дн/нед', 'days/week')}
              </ArmBadge>
              {selected.techniques.map((tech) => (
                <ArmBadge key={tech}>{armRu(ARM_TECH_RU, tech, ARM_TECHNIQUE_LABEL[tech] || tech)}</ArmBadge>
              ))}
              <ArmBadge tone="ok">{armRu(ARM_PROVENANCE_RU, selected.provenance.kind)}</ArmBadge>
            </div>
            <div className="av2-stat-grid av2-stat-grid-4">
              <div className="av2-stat">
                <div className="av2-stat-val">{selected.weeks}</div>
                <div className="av2-cap">{t('недель', 'weeks')}</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">{selected.daysPerWeek}</div>
                <div className="av2-cap">{t('дней в неделю', 'days per week')}</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">
                  {selected.sessionMinutes ||
                    Math.round(
                      selected.weeksPlan[0]?.sessions?.reduce((a, s) => a + (Number(s.durationMin) || 0), 0) /
                        Math.max(1, selected.weeksPlan[0]?.sessions?.length || 1),
                    ) ||
                    '—'}
                </div>
                <div className="av2-cap">{t('минут на сессию', 'minutes per session')}</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">{selected.levels.map((l) => levelLabel(l, armLang)).join(' / ')}</div>
                <div className="av2-cap">{t('уровень', 'level')}</div>
              </div>
            </div>
            <dl className="av2-kv" style={{ marginTop: 10 }}>
              <dt>{t('Мин. уровень', 'Min. level')}</dt>
              <dd>{selected.requires?.minLevel ? levelLabel(selected.requires.minLevel, armLang) : '—'}</dd>
              <dt>{t('Оборудование', 'Equipment')}</dt>
              <dd>{armEquipmentProfilesRu(selected.equipmentProfiles)}</dd>
              <dt>{t('Снаряды', 'Implements')}</dt>
              <dd>{armImplementsRu(selected.implements)}</dd>
              <dt>{t('Ограничения', 'Limitations')}</dt>
              <dd>
                {Array.isArray(selected.contraindications) && selected.contraindications.length
                  ? armContraindicationsRu(selected.contraindications)
                  : t('нет', 'none')}
              </dd>
              <dt>{t('Источник', 'Source')}</dt>
              <dd>
                {selected.provenance.author || t('методика проекта', 'project methodology')} —{' '}
                {programProvenanceNote(selected)}
                {selected.provenance.url ? ` (${selected.provenance.url})` : ''}
              </dd>
            </dl>
            {programWhyForWhom(selected).length ? (
              <>
                <h4 className="av2-sub-title">{t('Кому подходит', 'Who it is for')}</h4>
                <ul className="av2-list">
                  {programWhyForWhom(selected).map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {programTradeoffs(selected).length ? (
              <p className="av2-sub">
                {t('Компромиссы', 'Trade-offs')}: {programTradeoffs(selected).join(' · ')}
              </p>
            ) : null}
          </div>

          <div className="av2-card">
            <h3 className="av2-card-title">{t('Структура · неделя', 'Structure · week')}</h3>
            <div className="av2-weeks av2-scroll-row" style={{ marginBottom: 10 }}>
              {selected.weeksPlan.map((w) => (
                <button
                  key={w.week}
                  type="button"
                  className="av2-week-btn"
                  aria-pressed={Number(detailWeek) === Number(w.week)}
                  onClick={() => setDetailWeek(Number(w.week))}
                >
                  <span>{`${t('Н', 'W')}${w.week}`}</span>
                  <span>{armRu(ARM_PHASE_RU, w.phase)}</span>
                </button>
              ))}
            </div>
            {selectedWeek ? (
              <div>
                <p className="av2-sub">
                  {t('Неделя', 'Week')} {selectedWeek.week} · {t('фаза', 'phase')}{' '}
                  {armRu(ARM_PHASE_RU, selectedWeek.phase)} ·{' '}
                  {selectedWeekEn ? selectedWeekEn.focus : selectedWeek.focus}
                  {selectedWeekEn
                    ? selectedWeekEn.note
                      ? ` · ${selectedWeekEn.note}`
                      : ''
                    : selectedWeek.note
                      ? ` · ${selectedWeek.note}`
                      : ''}
                </p>
                {selectedWeek.sessions.map((sess, si) => (
                  <div key={si} className="av2-session">
                    <strong>
                      {tri(
                        armReadyProgramSessionText(selected.id, si, 'ru', sess).title,
                        armReadyProgramSessionText(selected.id, si, 'en', sess).title,
                      )}
                    </strong>{' '}
                    <span className="av2-sub">
                      · {t('день', 'day')} {sess.dayIndex + 1} · {armSessionLabelRu(sess.sessionTag)}{' '}
                      {sess.durationMin ? `· ~${sess.durationMin} ${t('мин', 'min')}` : ''}
                    </span>
                    {sess.exercises.map((ex, ei) => (
                      <div key={ei} className="av2-ex">
                        <div className="av2-ex-head">
                          <span className="av2-ex-name">
                            {tri(
                              armReadyExerciseName(
                                ex.exerciseId,
                                'ru',
                                ARM_EX_NAME_BY_ID[ex.exerciseId] || t('Упражнение ARM', 'ARM exercise'),
                              ),
                              armReadyExerciseName(
                                ex.exerciseId,
                                'en',
                                ARM_EX_NAME_BY_ID[ex.exerciseId] || t('Упражнение ARM', 'ARM exercise'),
                              ),
                            )}
                          </span>
                          <span className="av2-ex-meta">
                            {ex.sets}×
                            {Array.isArray(ex.repsRange)
                              ? `${ex.repsRange[0]}–${ex.repsRange[1]}`
                              : `${ex.repsRange.holdSec} ${t('с', 's')}`}{' '}
                            · RIR {Array.isArray(ex.rir) ? `${ex.rir[0]}–${ex.rir[1]}` : ex.rir} ·{' '}
                            {armReadyLoadText(ex.load)}
                          </span>
                        </div>
                        <div className="av2-row" style={{ gap: 6 }}>
                          {ex.role ? <ArmBadge>{armRu(ARM_ROLE_RU, ex.role)}</ArmBadge> : null}
                          {ex.tempo ? (
                            <ArmBadge>
                              {t('темп', 'tempo')} {ex.tempo}
                            </ArmBadge>
                          ) : null}
                          {ex.restSec ? (
                            <ArmBadge>
                              {t('отдых', 'rest')} {ex.restSec} {t('с', 's')}
                            </ArmBadge>
                          ) : null}
                        </div>
                        {ex.cues?.length ? (
                          <p className="av2-hint" style={{ margin: '4px 0 0' }}>
                            {t('Подсказки', 'Cues')}:{' '}
                            {tri(
                              armReadyExerciseCues(ex.exerciseId, 'ru', ex.cues || []),
                              armReadyExerciseCues(ex.exerciseId, 'en', ex.cues || []),
                            ).join(' · ')}
                          </p>
                        ) : null}
                        {ex.note ? (
                          <p className="av2-hint" style={{ margin: '2px 0 0' }}>
                            {tri(ex.note, armReadyExerciseNote(ex.exerciseId, 'en', ex.note))}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="av2-card">
            <h3 className="av2-card-title">{t('Применить', 'Apply')}</h3>
            <p className="av2-sub">
              {t('Профиль', 'Profile')}: {armRu(ARM_LEVEL_RU, props.profile?.level || 'intermediate')} ·{' '}
              {props.profile?.daysPerWeek || selected.daysPerWeek} {t('дн/нед', 'days/week')} ·{' '}
              {armRu(ARM_EQUIP_PROFILE_RU, props.profile?.gymProfileId || selected.equipmentProfiles[0])}
              {Array.isArray(props.profile?.injuries) && props.profile.injuries.length
                ? ` · ${t('ограничения', 'limitations')}: ${props.profile.injuries.length}`
                : ''}
            </p>
            <div className="av2-row" role="group" aria-label={t('Режим компиляции', 'Compilation mode')}>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={adaptMode === 'faithful'}
                onClick={() => setAdaptMode('faithful')}
              >
                {t('Точно (faithful)', 'Faithful (as written)')}
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={adaptMode === 'adapt'}
                onClick={() => setAdaptMode('adapt')}
              >
                {t('Адаптировать', 'Adapt')}
              </button>
            </div>
            <div className="av2-grid3" style={{ marginTop: 8 }}>
              <label className="av2-field">
                <span className="av2-label">{t('Дата старта плана', 'Plan start date')}</span>
                <input
                  className="av2-input"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value.trim())}
                  aria-label={t('Дата старта программы', 'Program start date')}
                />
                <span className="av2-hint">
                  {t(
                    'Необязательно; нужна для календаря и недель «сейчас».',
                    'Optional; used for the calendar and "current week" tracking.',
                  )}
                </span>
              </label>
              {adaptMode === 'adapt' ? (
                <>
                  <label className="av2-field">
                    <span className="av2-label">{t('Целевая длина, нед', 'Target length, weeks')}</span>
                    <input
                      className="av2-input"
                      inputMode="numeric"
                      value={targetWeeks}
                      onChange={(e) => setTargetWeeks(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder={String(selected.weeks)}
                    />
                  </label>
                  <div className="av2-field">
                    <span className="av2-label">{t('Оборудование', 'Equipment')}</span>
                    <div className="av2-row">
                      {(
                        [
                          ['', 'как в программе', 'as in program'],
                          ['full_gym', 'зал', 'gym'],
                          ['home_minimal', 'дом', 'home'],
                          ['travel', 'минимум', 'minimal'],
                        ] as const
                      ).map(([id, labelRu, labelEn]) => (
                        <button
                          key={id}
                          type="button"
                          className="av2-chip"
                          aria-pressed={adaptEquip === id}
                          onClick={() => setAdaptEquip(id as any)}
                        >
                          {t(labelRu, labelEn)}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
            <p className="av2-hint" style={{ marginTop: 6 }}>
              {t(
                'Травмы и ограничения из профиля учитываются в обоих режимах как safety-фильтр; адаптация покажет изменения до применения.',
                'Injuries and limitations from your profile are applied as a safety filter in both modes; adaptation shows changes before applying.',
              )}
            </p>
            <div className="av2-row" style={{ marginTop: 10 }}>
              <button type="button" className="av2-btn av2-btn-primary" onClick={() => compile(selected)}>
                {t('Собрать план', 'Build plan')}
              </button>
              <button type="button" className="av2-btn" onClick={() => toggleCompare(selected.id)}>
                {compare.includes(selected.id)
                  ? t('Убрать из сравнения', 'Remove from comparison')
                  : t('В сравнение', 'Add to comparison')}
              </button>
              <button type="button" className="av2-btn av2-btn-ghost" onClick={() => toggleFav(selected.id)}>
                {fav.includes(selected.id)
                  ? t('★ В избранном', '★ In favorites')
                  : t('☆ В избранное', '☆ Add to favorites')}
              </button>
            </div>
            {error ? <ArmNotice tone="danger">{error}</ArmNotice> : null}
            {warnings.length ? (
              <ArmNotice tone="warn">
                {t('Предупреждения', 'Warnings')}: {warnings.map((w) => humanizeArmText(w, armLang)).join(' · ')}
              </ArmNotice>
            ) : null}
            {diff.length ? (
              <ArmNotice tone="info">
                {t('Изменения (адаптация)', 'Changes (adapted)')}:{' '}
                {diff
                  .map((d: any) =>
                    typeof d === 'string'
                      ? d
                      : typeof d?.message === 'string' && d.message
                        ? d.message
                        : t('структурное изменение', 'structural change'),
                  )
                  .map((d) => humanizeArmText(d, armLang))
                  .join(' · ')}
              </ArmNotice>
            ) : null}
          </div>
        </div>
      ) : null}

      {!selected ? (
        <>
          <div className="av2-card av2-card-tight av2-filter-card">
            <div className="av2-filter-row">
              <input
                className="av2-input"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('Поиск: hook, axle, 8 недель…', 'Search: hook, axle, 8 weeks…')}
                aria-label={t('Поиск готовых программ', 'Search ready-made programs')}
              />
              <button
                type="button"
                className="av2-chip"
                aria-expanded={filtersOpen}
                aria-pressed={filtersOpen}
                onClick={() => setFiltersOpen((v) => !v)}
              >
                {t('Фильтры', 'Filters')}
                {activeFilterCount ? ` · ${activeFilterCount}` : ''}
              </button>
              <button type="button" className="av2-chip" aria-pressed={onlyFav} onClick={() => setOnlyFav((v) => !v)}>
                ★ {t('Избранное', 'Favorites')} ({fav.length})
              </button>
              <button
                type="button"
                className="av2-chip"
                data-arm="v2-library-sort-recommended"
                aria-pressed={sortRec}
                onClick={() => setSortRec((v) => !v)}
              >
                ★ {t('Сначала рекомендованные', 'Recommended first')}
              </button>
            </div>
            {filtersOpen ? (
              <div className="av2-filter-panel" data-arm="v2-library-filters">
                <div className="av2-filter-group">
                  <span className="av2-label">{t('Дисциплина', 'Discipline')}</span>
                  <div
                    className="av2-scroll-row av2-chip-scroll"
                    role="group"
                    aria-label={t('Дисциплина', 'Discipline')}
                  >
                    {(
                      [
                        ['all', 'Все', 'All'],
                        ['armwrestling', 'Армрестлинг', 'Armwrestling'],
                        ['armlifting', 'Армлифтинг', 'Armlifting'],
                        ['hybrid', 'Гибрид', 'Hybrid'],
                      ] as const
                    ).map(([id, labelRu, labelEn]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={disc === id}
                        onClick={() => setDisc(id)}
                      >
                        {t(labelRu, labelEn)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="av2-filter-group">
                  <span className="av2-label">{t('Цель', 'Goal')}</span>
                  <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label={t('Цель', 'Goal')}>
                    {(
                      [
                        ['all', 'Все цели', 'All goals'],
                        ['strength', 'Сила', 'Strength'],
                        ['peaking', 'Пик', 'Peaking'],
                        ['hypertrophy', 'Гипертрофия', 'Hypertrophy'],
                        ['endurance', 'Выносливость', 'Endurance'],
                        ['maintenance', 'Поддержание', 'Maintenance'],
                      ] as const
                    ).map(([id, labelRu, labelEn]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={goal === id}
                        onClick={() => setGoal(id)}
                      >
                        {t(labelRu, labelEn)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="av2-filter-group">
                  <span className="av2-label">{t('Уровень', 'Level')}</span>
                  <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label={t('Уровень', 'Level')}>
                    {(
                      [
                        ['all', 'Любой уровень', 'Any level'],
                        ['beginner', 'Новичок', 'Beginner'],
                        ['intermediate', 'Средний', 'Intermediate'],
                        ['advanced', 'Продвинутый', 'Advanced'],
                        ['enhanced', 'На курсе', 'Enhanced'],
                      ] as const
                    ).map(([id, labelRu, labelEn]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={level === id}
                        onClick={() => setLevel(id)}
                      >
                        {t(labelRu, labelEn)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="av2-filter-group">
                  <span className="av2-label">{t('Длина', 'Length')}</span>
                  <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label={t('Длина', 'Length')}>
                    {(
                      [
                        ['all', 'Любая длина', 'Any length'],
                        ['4', '4 нед', '4 wk'],
                        ['6', '6 нед', '6 wk'],
                        ['8', '8 нед', '8 wk'],
                        ['12', '12 нед', '12 wk'],
                        ['12+', '12+ нед', '12+ wk'],
                      ] as const
                    ).map(([id, labelRu, labelEn]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={weeksKey === id}
                        onClick={() => setWeeksKey(id)}
                      >
                        {t(labelRu, labelEn)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="av2-filter-group">
                  <span className="av2-label">{t('Оборудование', 'Equipment')}</span>
                  <div
                    className="av2-scroll-row av2-chip-scroll"
                    role="group"
                    aria-label={t('Оборудование', 'Equipment')}
                  >
                    {(
                      [
                        ['all', 'Любое оборудование', 'Any equipment'],
                        ['full_gym', 'Зал', 'Gym'],
                        ['home_minimal', 'Дом', 'Home'],
                        ['travel', 'Минимум/поездка', 'Minimal/travel'],
                      ] as const
                    ).map(([id, labelRu, labelEn]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={equip === id}
                        onClick={() => setEquip(id)}
                      >
                        {t(labelRu, labelEn)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
            <p className="av2-sub" style={{ marginTop: 8 }} data-arm="v2-library-count">
              {t('Найдено', 'Found')}: {list.length} {t('из', 'of')} {ARM_READY_PROGRAMS.length}
              {recent.length
                ? ` · ${t('недавние', 'recent')}: ${recent
                    .slice(-3)
                    .reverse()
                    .map((id) =>
                      tri(
                        PROGRAM_TITLE_BY_ID.get(id) || id,
                        armReadyProgramTitle(id, 'en', PROGRAM_TITLE_BY_ID.get(id) || id),
                      ),
                    )
                    .join(', ')}`
                : ''}
            </p>
          </div>

          {showCompare && compareList.length ? (
            <div className="av2-card" data-arm="v2-program-compare">
              <h3 className="av2-card-title">{t('Сравнение программ', 'Program comparison')}</h3>
              <div style={{ overflowX: 'auto' }}>
                <table className="av2-cap" style={{ borderCollapse: 'collapse', minWidth: 480 }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: 6 }}>{t('Параметр', 'Parameter')}</th>
                      {compareList.map((p) => (
                        <th key={p.id} style={{ textAlign: 'left', padding: 6 }} scope="col">
                          {programTitle(p)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        [t('Недели', 'Weeks'), (p: ArmReadyProgram) => String(p.weeks)],
                        [t('Дней/нед', 'Days/week'), (p: ArmReadyProgram) => String(p.daysPerWeek)],
                        [t('Дисциплина', 'Discipline'), (p: ArmReadyProgram) => armRu(ARM_DISC_RU, p.discipline)],
                        [
                          t('Уровни', 'Levels'),
                          (p: ArmReadyProgram) => p.levels.map((l) => levelLabel(l, armLang)).join(', '),
                        ],
                        [
                          t('Цели', 'Goals'),
                          (p: ArmReadyProgram) => p.goals.map((g) => armRu(ARM_GOAL_RU, g)).join(', '),
                        ],
                        [
                          t('Оборудование', 'Equipment'),
                          (p: ArmReadyProgram) => armEquipmentProfilesRu(p.equipmentProfiles),
                        ],
                        [t('Снаряды', 'Implements'), (p: ArmReadyProgram) => armImplementsRu(p.implements)],
                        [t('Источник', 'Source'), (p: ArmReadyProgram) => armRu(ARM_PROVENANCE_RU, p.provenance.kind)],
                      ] as Array<[string, (p: ArmReadyProgram) => string]>
                    ).map(([label, fn]) => (
                      <tr key={label}>
                        <th style={{ textAlign: 'left', padding: 6 }} scope="row">
                          {label}
                        </th>
                        {compareList.map((p) => (
                          <td key={p.id} style={{ padding: 6 }}>
                            {fn(p)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" className="av2-btn" onClick={() => setCompare([])}>
                {t('Очистить сравнение', 'Clear comparison')}
              </button>
            </div>
          ) : null}

          {list.length === 0 ? (
            <ArmEmptyState
              title={t('Ничего не найдено', 'Nothing found')}
              text={t(
                'Сбросьте фильтры или соберите программу по своим данным на главной.',
                'Reset the filters or build a program from your data on the home screen.',
              )}
              actionLabel={t('Сбросить фильтры', 'Reset filters')}
              onAction={() => {
                setQ('');
                setDisc('all');
                setGoal('all');
                setLevel('all');
                setWeeksKey('all');
                setEquip('all');
                setOnlyFav(false);
              }}
            />
          ) : (
            <div className="av2-program-list">
              {list.map((p) => {
                const compat = compatById[p.id];
                const cardTitle = programTitle(p);
                return (
                  <div key={p.id} className="av2-card av2-program-card" data-arm="v2-program-card">
                    <div className="av2-program-main">
                      <h3 className="av2-card-title" style={{ marginBottom: 4 }}>
                        {cardTitle}
                      </h3>
                      <div className="av2-row" style={{ gap: 6 }}>
                        <ArmBadge tone="info">{armRu(ARM_DISC_RU, p.discipline)}</ArmBadge>
                        <ArmBadge>
                          {p.weeks} {t('нед', 'wk')} · {p.daysPerWeek} {t('дн/нед', 'days/week')}
                        </ArmBadge>
                        <ArmBadge>{p.levels.map((l) => levelLabel(l, armLang)).join('/')}</ArmBadge>
                        <ArmBadge>{armEquipmentProfilesRu(p.equipmentProfiles)}</ArmBadge>
                        {p.goals.slice(0, 2).map((g) => (
                          <ArmBadge key={g}>{armRu(ARM_GOAL_RU, g)}</ArmBadge>
                        ))}
                        {compat ? (
                          <span data-arm="v2-compat-badge">
                            <ArmBadge tone="ok">★ {compat.score}</ArmBadge>
                          </span>
                        ) : null}
                      </div>
                      {compat && compat.reasons.length ? (
                        <p className="av2-hint" data-arm="v2-compat-reasons" style={{ margin: '6px 0 0' }}>
                          {t('Совпадение', 'Match')}:{' '}
                          {compat.reasons.map((r) => compatReasonRu(r, armLang)).join(' · ')}
                        </p>
                      ) : null}
                      <p className="av2-sub" style={{ marginBottom: 0 }}>
                        {programDescription(p)}
                      </p>
                      {ratingBlockFor(p.id)}
                    </div>
                    <div className="av2-program-actions">
                      <button
                        type="button"
                        className="av2-btn av2-btn-ghost"
                        onClick={() => toggleFav(p.id)}
                        aria-label={t(`Избранное: ${cardTitle}`, `Favorite: ${cardTitle}`)}
                      >
                        {fav.includes(p.id) ? '★' : '☆'}
                      </button>
                      <button
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={compare.includes(p.id)}
                        onClick={() => toggleCompare(p.id)}
                      >
                        {compare.includes(p.id) ? t('В сравнении', 'In comparison') : t('Сравнить', 'Compare')}
                      </button>
                      <button type="button" className="av2-btn av2-btn-primary" onClick={() => setSelected(p)}>
                        {t('Подробнее', 'Details')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
