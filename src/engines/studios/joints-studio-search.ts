/**
 * joints-studio-search.ts — JT W11 (SX-02): единый поиск студии «Суставы» (⌘K).
 *
 * Ищет по всем сущностям офлайн: 16 областей, 119 мышц, 250 ТТ, гайды, исследования,
 * упражнения, режимы движения. Возвращает хиты с указанием раздела-назначения.
 * Токен-матч (все токены), без сети; пустой запрос → [] (UI показывает недавние/подсказки).
 */
import type {
  GuideIndexEntry,
  LocatorData,
  StudyDef,
  TpExerciseDef,
  TriggerMuscleDef,
} from '../../data/myofascial/types';
import { BODY_PAIN_REGIONS, painRegionKeywords } from '../../data/myofascial/mapping';
import { MOVEMENT_MODES } from '../../data/studios/movement-profiles';
import { muscleSearchBlob } from './trigger-point-locator.engine';

export type JointsSearchSection = 'map' | 'muscles' | 'exercises' | 'guides' | 'studies' | 'movement';

export interface JointsSearchHit {
  kind: 'area' | 'muscle' | 'trigger_point' | 'guide' | 'study' | 'exercise' | 'movement_mode';
  id: string;
  title: string;
  subtitle: string;
  section: JointsSearchSection;
  /** Цель внутри раздела (id мышцы, slug исследования/гайда и т.п.). */
  target?: string;
  score: number;
}

export interface JointsSearchData {
  muscles: TriggerMuscleDef[];
  locator: LocatorData;
  studies: StudyDef[];
  exercises: TpExerciseDef[];
  guides: GuideIndexEntry[];
}

const norm = (s: string): string =>
  String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function tokenizeJointsSearch(query: string): string[] {
  const n = norm(query);
  return n ? n.split(/\s+/).filter((t) => t.length >= 2) : [];
}

/** Детерминированный поиск по студии (все токены должны найтись). */
export function searchJointsStudio(
  query: string,
  data: JointsSearchData,
  opts: { limit?: number; kinds?: JointsSearchHit['kind'][] } = {},
): JointsSearchHit[] {
  const tokens = tokenizeJointsSearch(query);
  if (tokens.length === 0) return [];
  const limit = opts.limit ?? 40;
  const allowed = opts.kinds ? new Set(opts.kinds) : null;
  const q = tokens.join(' ');
  const hits: JointsSearchHit[] = [];
  const match = (blob: string) => tokens.every((t) => blob.includes(t));

  // Области
  for (const a of BODY_PAIN_REGIONS) {
    if (allowed && !allowed.has('area')) break;
    const labelRu = a.labelRu;
    const blob = norm([labelRu, a.labelEn, ...a.keywords, ...painRegionKeywords(a.id)].join(' '));
    if (!match(blob)) continue;
    const exact = norm(labelRu) === q || norm(a.labelEn) === q;
    hits.push({
      kind: 'area',
      id: a.id,
      title: labelRu,
      subtitle: `Область боли · ${a.labelEn}`,
      section: 'map',
      target: a.id,
      score: exact ? 100 : 50,
    });
  }

  // Мышцы и ТТ
  for (const m of data.muscles) {
    const blob = muscleSearchBlob(m);
    if (match(blob) && (!allowed || allowed.has('muscle'))) {
      const name = m.nameRu || m.name;
      const exact = norm(m.name) === q || norm(m.nameRu || '') === q || norm(m.id.replace(/-/g, ' ')) === q;
      hits.push({
        kind: 'muscle',
        id: m.id,
        title: name,
        subtitle: `Мышца · ${m.trpCount} ТТ`,
        section: 'muscles',
        target: m.id,
        score: exact ? 110 : 70,
      });
    }
    if (!allowed || allowed.has('trigger_point')) {
      for (const tp of m.triggerPoints) {
        const tpBlob = norm(
          [
            tp.id,
            tp.label,
            tp.labelRu || '',
            tp.location,
            tp.referralText,
            ...(tp.pattern || []),
            m.name,
            m.nameRu || '',
          ].join(' '),
        );
        if (!match(tpBlob)) continue;
        const exact = norm(tp.label) === q || norm(tp.id) === q;
        hits.push({
          kind: 'trigger_point',
          id: tp.id,
          title: `${tp.shortLabel} · ${m.nameRu || m.name}`,
          subtitle: `Триггерная точка · ${tp.referralText}`.slice(0, 120),
          section: 'muscles',
          target: m.id,
          score: exact ? 120 : 60,
        });
      }
    }
  }

  // Гайды
  if (!allowed || allowed.has('guide')) {
    for (const g of data.guides) {
      const blob = norm(`${g.title} ${g.summary || ''} ${g.category || ''}`);
      if (!match(blob)) continue;
      const exact = norm(g.title).includes(q);
      hits.push({
        kind: 'guide',
        id: g.slug,
        title: g.title,
        subtitle: (g.summary || 'Гайд').slice(0, 110),
        section: 'guides',
        target: g.slug,
        score: exact ? 80 : 45,
      });
    }
  }

  // Исследования
  if (!allowed || allowed.has('study')) {
    for (const s of data.studies) {
      const blob = norm(
        [
          s.title,
          ...(s.authors || []),
          s.journal || '',
          s.doi || '',
          s.studyType || '',
          ...(s.topics || []),
          ...(s.muscleIds || []),
          String(s.year || ''),
        ].join(' '),
      );
      if (!match(blob)) continue;
      const titleHit = norm(s.title).includes(q);
      hits.push({
        kind: 'study',
        id: s.slug,
        title: s.title,
        subtitle: [s.authors?.[0], s.journal, s.year].filter(Boolean).join(' · ').slice(0, 110),
        section: 'studies',
        target: s.slug,
        score: titleHit ? 75 : 40,
      });
    }
  }

  // Упражнения
  if (!allowed || allowed.has('exercise')) {
    for (const e of data.exercises) {
      const blob = norm(`${e.name} ${e.description || ''} ${(e.steps || []).join(' ')} ${e.dose || ''}`);
      if (!match(blob)) continue;
      const exact = norm(e.name).includes(q);
      hits.push({
        kind: 'exercise',
        id: e.slug,
        title: e.name,
        subtitle: (e.description || 'Упражнение').slice(0, 110),
        section: 'exercises',
        target: e.slug,
        score: exact ? 65 : 35,
      });
    }
  }

  // Режимы движения
  if (!allowed || allowed.has('movement_mode')) {
    for (const m of MOVEMENT_MODES) {
      const blob = norm(`${m.label} ${m.labelEn} ${m.desc} ${m.descEn} ${m.id} движение движение тела`);
      if (!match(blob)) continue;
      hits.push({
        kind: 'movement_mode',
        id: m.id,
        title: `Движение · ${m.label}`,
        subtitle: m.desc.slice(0, 110),
        section: 'movement',
        target: m.id,
        score: 55,
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}

/** Подсказки для пустого запроса (приоритет: ТТ/мышцы/области). */
export const JOINTS_SEARCH_SUGGESTIONS: string[] = [
  'трапециевидная',
  'между лопатками',
  'грушевидная',
  'dry needling',
  'приседание',
  'red flags',
  'поясница',
  'шея',
];
