/**
 * arm-recovery-evidence.test.ts — P2-4: доказательный слой ARM о сне, REDs,
 * составе тела, белке и рисках плеча. Проверяет: покрытие тем/источников,
 * RU/EN без кириллицы в EN, обязательные PMID+DOI, дисклеймеры «не назначение»,
 * отсутствие сырых id в заголовках, детерминированный поиск.
 */
import { describe, expect, it } from 'vitest';
import {
  ARM_RECOVERY_DISCLAIMER,
  ARM_RECOVERY_DISCLAIMER_EN,
  ARM_RECOVERY_LEVEL_EN,
  ARM_RECOVERY_LEVEL_RU,
  ARM_RECOVERY_SOURCES,
  ARM_RECOVERY_TOPICS,
  armRecoverySourcesFor,
  armRecoveryTopic,
  countArmRecoverySourcesWithDoi,
  searchArmRecovery,
  type ArmRecoveryTopicId,
} from '../arm-recovery-evidence.engine';

const CYRILLIC = /[А-Яа-яЁё]/;
const TOPIC_IDS: ArmRecoveryTopicId[] = ['sleep', 'energy', 'body_comp', 'protein', 'humerus_risk'];
const EXPECTED_PMIDS = [
  '33144349',
  '25028798',
  '32005349',
  '37752011',
  '37752004',
  '37752002',
  '40841871',
  '28642676',
  '26891166',
  '42867412',
  '42204597',
];

describe('ARM P2-4 recovery evidence: структура тем и источников', () => {
  it('5 тем с уникальными id и минимальным объёмом RU/EN', () => {
    expect(ARM_RECOVERY_TOPICS.map((t) => t.id)).toEqual(TOPIC_IDS);
    for (const t of ARM_RECOVERY_TOPICS) {
      expect(t.title.length).toBeGreaterThan(5);
      expect(t.titleEn.length).toBeGreaterThan(5);
      expect(t.summary.length).toBeGreaterThan(60);
      expect(t.summaryEn.length).toBeGreaterThan(60);
      expect(t.actions.length).toBeGreaterThanOrEqual(3);
      expect(t.actionsEn.length).toBe(t.actions.length);
      for (const a of t.actions) expect(a.length).toBeGreaterThan(30);
      for (const a of t.actionsEn) expect(a.length).toBeGreaterThan(30);
      expect(t.sourceIds.length).toBeGreaterThanOrEqual(1);
      expect(ARM_RECOVERY_LEVEL_RU[t.level].length).toBeGreaterThan(3);
      expect(ARM_RECOVERY_LEVEL_EN[t.level].length).toBeGreaterThan(3);
      expect(t.title).not.toMatch(/_/);
      expect(t.titleEn).not.toMatch(/_/);
    }
  });

  it('каждый sourceId темы разрешается в источник и покрывает все источники', () => {
    const referenced = new Set<string>();
    for (const t of ARM_RECOVERY_TOPICS) {
      const srcs = armRecoverySourcesFor(t.id);
      expect(srcs.length).toBe(t.sourceIds.length);
      for (const s of srcs) referenced.add(s.id);
    }
    expect(referenced.size).toBe(ARM_RECOVERY_SOURCES.length);
  });

  it('11 источников с уникальными id, PMID и DOI; citationEn === citation', () => {
    expect(ARM_RECOVERY_SOURCES.length).toBe(EXPECTED_PMIDS.length);
    const ids = ARM_RECOVERY_SOURCES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const citations: string[] = [];
    for (const s of ARM_RECOVERY_SOURCES) {
      expect(s.citation).toMatch(/PMID \d{6,9}/);
      expect(s.citation).toMatch(/doi:10\.\d{4,9}\//);
      expect(s.citation).toBe(s.citationEn);
      citations.push(s.citation);
    }
    const joined = citations.join('\n');
    for (const pmid of EXPECTED_PMIDS) expect(joined).toContain(`PMID ${pmid}`);
    expect(countArmRecoverySourcesWithDoi()).toBe(EXPECTED_PMIDS.length);
  });

  it('EN-поля источников и тем без кириллицы; RU-поля — с кириллицей', () => {
    for (const s of ARM_RECOVERY_SOURCES) {
      // label — имя автора/журнала (может быть латиницей), но не пустой и не «undefined».
      expect(s.label.length).toBeGreaterThan(6);
      expect(s.label).not.toMatch(/undefined|null/);
      expect(s.labelEn).not.toMatch(CYRILLIC);
      expect(s.value).toMatch(CYRILLIC);
      expect(s.valueEn).not.toMatch(CYRILLIC);
      expect(s.note).toMatch(CYRILLIC);
      expect(s.noteEn).not.toMatch(CYRILLIC);
      expect(s.labelEn.length).toBeGreaterThan(8);
      expect(s.valueEn.length).toBeGreaterThan(40);
      expect(s.noteEn.length).toBeGreaterThan(30);
    }
    for (const t of ARM_RECOVERY_TOPICS) {
      expect(t.title).toMatch(CYRILLIC);
      expect(t.titleEn).not.toMatch(CYRILLIC);
      expect(t.summary).toMatch(CYRILLIC);
      expect(t.summaryEn).not.toMatch(CYRILLIC);
      for (const a of t.actions) expect(a).toMatch(CYRILLIC);
      for (const a of t.actionsEn) {
        expect(a).not.toMatch(CYRILLIC);
        expect(a).not.toMatch(/\bundefined\b|\bnull\b|\[object/);
      }
    }
  });

  it('дисклеймеры честно заявляют «не медицинская рекомендация» и «не дозирование» на RU и EN', () => {
    expect(ARM_RECOVERY_DISCLAIMER).toMatch(/не медицинская рекомендация/i);
    expect(ARM_RECOVERY_DISCLAIMER).toMatch(/не назначает/i);
    expect(ARM_RECOVERY_DISCLAIMER).toMatch(/РКИ/i);
    expect(ARM_RECOVERY_DISCLAIMER_EN).toMatch(/not medical advice/i);
    expect(ARM_RECOVERY_DISCLAIMER_EN).toMatch(/does not .*prescribe/i);
    expect(ARM_RECOVERY_DISCLAIMER_EN).toMatch(/no ARM-specific RCTs/i);
    expect(ARM_RECOVERY_DISCLAIMER_EN).not.toMatch(CYRILLIC);
    expect(ARM_RECOVERY_DISCLAIMER).toMatch(CYRILLIC);
  });

  it('у каждого источника есть ограничение, а числовые ориентиры помечены «не назначение/не норма»', () => {
    for (const s of ARM_RECOVERY_SOURCES) {
      expect(`${s.note} ${s.noteEn}`).toMatch(/не |not |Level|обзор|review|консенсус|consensus/i);
    }
    const numericNotes: Record<string, RegExp> = {
      'walsh-2021': /не норма сна|not a sleep standard/i,
      'milewski-2014': /связь, а не причинность|association, not causation/i,
      'delany-2025': /не являются назначением|not a prescription/i,
      'jager-2017': /не персональная дозировка|not a personal dosage/i,
      'stellingwerff-2023-reds-cat2': /не используется для диагноза|not for self-diagnosis/i,
    };
    for (const [id, re] of Object.entries(numericNotes)) {
      const s = ARM_RECOVERY_SOURCES.find((x) => x.id === id);
      expect(s, id).toBeTruthy();
      expect(`${s!.note} ${s!.noteEn}`).toMatch(re);
    }
  });

  it('источники и темы заморожены (константы не мутируются)', () => {
    expect(Object.isFrozen(ARM_RECOVERY_SOURCES)).toBe(true);
    expect(Object.isFrozen(ARM_RECOVERY_TOPICS)).toBe(true);
    expect(Object.isFrozen(ARM_RECOVERY_SOURCES[0])).toBe(true);
    expect(Object.isFrozen(ARM_RECOVERY_TOPICS[0])).toBe(true);
    expect(Object.isFrozen(ARM_RECOVERY_TOPICS[0].actions)).toBe(true);
    expect(Object.isFrozen(ARM_RECOVERY_TOPICS[0].sourceIds)).toBe(true);
  });
});

describe('ARM P2-4 recovery evidence: хелперы и поиск', () => {
  it('armRecoveryTopic возвращает тему или undefined', () => {
    expect(armRecoveryTopic('sleep')?.id).toBe('sleep');
    expect(armRecoveryTopic('nope')).toBeUndefined();
    expect(armRecoveryTopic('__proto__')).toBeUndefined();
  });

  it('armRecoverySourcesFor: порядок sourceIds и пустой список для неизвестной темы', () => {
    const sleep = armRecoverySourcesFor('sleep');
    expect(sleep.map((s) => s.id)).toEqual(['walsh-2021', 'milewski-2014', 'charest-2020']);
    expect(armRecoverySourcesFor('nope' as ArmRecoveryTopicId)).toEqual([]);
  });

  it('humerus_risk опирается на видеоанализ 2026 (PMID 42204597) и не выдаёт себя за безопасную технику', () => {
    const hum = armRecoveryTopic('humerus_risk');
    expect(hum?.level).toBe('observational');
    expect(hum?.sourceIds).toEqual(['ogumsogutlu-2026']);
    const src = armRecoverySourcesFor('humerus_risk')[0];
    expect(src.value).toContain('74');
    expect(src.note).toMatch(/не медицинская рекомендация/i);
    expect(src.valueEn).toContain('81.1%');
    expect(hum?.summaryEn).toMatch(/not a "safe technique"/i);
  });

  it('searchArmRecovery: пустой запрос — все темы и источники без дублей, детерминированно', () => {
    const all = searchArmRecovery('');
    expect(all.filter((h) => h.kind === 'topic')).toHaveLength(ARM_RECOVERY_TOPICS.length);
    expect(all.filter((h) => h.kind === 'source')).toHaveLength(ARM_RECOVERY_SOURCES.length);
    expect(new Set(all.map((h) => `${h.kind}:${h.id}`)).size).toBe(all.length);
    expect(searchArmRecovery('')).toEqual(all);
  });

  it('searchArmRecovery: RU/EN запросы, PMID и id источника', () => {
    const ru = searchArmRecovery('сон');
    expect(ru.some((h) => h.kind === 'topic' && h.id === 'sleep')).toBe(true);
    const en = searchArmRecovery('sleep');
    expect(en.some((h) => h.kind === 'topic' && h.id === 'sleep')).toBe(true);
    const pmid = searchArmRecovery('42204597');
    expect(pmid.some((h) => h.kind === 'source' && h.id === 'ogumsogutlu-2026')).toBe(true);
    const enTopic = searchArmRecovery('body composition');
    expect(enTopic.some((h) => h.kind === 'topic' && h.id === 'body_comp')).toBe(true);
    const miss = searchArmRecovery('zzzz-нет-такого-слова-12345');
    expect(miss).toEqual([]);
  });

  it('поиск по фразе из ограничения источника находит и тему, и источник (note/noteEn)', () => {
    const ru = searchArmRecovery('по женщинам');
    expect(ru.some((h) => h.kind === 'topic' && h.id === 'sleep')).toBe(true);
    expect(ru.some((h) => h.kind === 'source' && h.id === 'walsh-2021')).toBe(true);
    const en = searchArmRecovery('female data');
    expect(en.some((h) => h.kind === 'topic' && h.id === 'sleep')).toBe(true);
  });

  it('поиск нечувствителен к регистру и пробелам', () => {
    const a = searchArmRecovery('  PMID 37752011  ');
    const b = searchArmRecovery('pmid 37752011');
    expect(a).toEqual(b);
    expect(a.some((h) => h.kind === 'source' && h.id === 'mountjoy-2023-reds')).toBe(true);
  });
});
