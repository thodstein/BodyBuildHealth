/**
 * ta-sm-event-playbook-2026-12.test.ts — Strongman Event Playbook (Волна 7):
 * покрытие всех 38 ивентов EVENT_META (+ все STRONG_IDS), поля/длины/честность,
 * источники без PMID/URL, поиск (case-insensitive, ё→е, AND, limit), формат и
 * неизменность возвращённых копий.
 */
import { describe, expect, it } from 'vitest';
import { EVENT_META } from '../strength-sport-event-types';
import { STRONG_IDS } from '../strength-sport-pool.engine';
import {
  SM_EVENT_PLAYBOOK,
  formatSmEventPlaybook,
  getSmEventPlaybook,
  listSmEventPlaybookIds,
  searchSmEventPlaybook,
  smEventPlaybookEvidenceTag,
  type SmEventPlaybookEntry,
} from '../strength-sport-sm-event-playbook.engine';
import { evidenceTagText } from '../strength-sport-evidence';

const META_IDS = Object.keys(EVENT_META);
const VALID_EVIDENCE = ['expert', 'heuristic'];

describe('Strongman Event Playbook: покрытие и поля', () => {
  it('EVENT_META = 38 ивентов; playbook покрывает все id в порядке EVENT_META и все STRONG_IDS', () => {
    expect(META_IDS.length).toBe(38);
    const ids = listSmEventPlaybookIds();
    expect(ids).toEqual(META_IDS);
    expect(SM_EVENT_PLAYBOOK.map((e) => e.id)).toEqual(META_IDS);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(38);

    for (const strongId of STRONG_IDS) {
      expect(ids, `STRONG_IDS ${strongId}`).toContain(strongId);
      expect(getSmEventPlaybook(strongId), `entry ${strongId}`).not.toBeNull();
    }
  });

  it('у каждой записи непустые поля, длины массивов в границах, класс/лейбл из EVENT_META', () => {
    for (const entry of SM_EVENT_PLAYBOOK) {
      const meta = EVENT_META[entry.id];
      expect(meta, entry.id).toBeTruthy();
      expect(entry.label, entry.id).toBe(meta.label);
      expect(entry.eventClass, entry.id).toBe(meta.class);
      expect(entry.format.trim().length, `${entry.id}.format`).toBeGreaterThan(0);
      expect(entry.format.toLowerCase(), `${entry.id}.format contest`).toContain('контест');
      expect(Array.isArray(entry.implements), `${entry.id}.implements`).toBe(true);
      for (const imp of entry.implements) expect(imp.trim().length, `${entry.id}.implements item`).toBeGreaterThan(0);

      expect(Array.isArray(entry.setup), `${entry.id}.setup array`).toBe(true);
      expect(entry.setup.length, `${entry.id}.setup len`).toBeGreaterThanOrEqual(2);
      expect(entry.setup.length, `${entry.id}.setup max`).toBeLessThanOrEqual(4);

      expect(entry.steps.length, `${entry.id}.steps len`).toBeGreaterThanOrEqual(3);
      expect(entry.steps.length, `${entry.id}.steps max`).toBeLessThanOrEqual(5);

      expect(entry.cues.length, `${entry.id}.cues len`).toBeGreaterThanOrEqual(2);
      expect(entry.cues.length, `${entry.id}.cues max`).toBeLessThanOrEqual(4);

      expect(entry.mistakes.length, `${entry.id}.mistakes len`).toBeGreaterThanOrEqual(2);
      expect(entry.mistakes.length, `${entry.id}.mistakes max`).toBeLessThanOrEqual(4);

      expect(entry.progression.trim().length, `${entry.id}.progression`).toBeGreaterThan(15);
      expect(entry.safety.length, `${entry.id}.safety len`).toBeGreaterThanOrEqual(1);
      expect(entry.safety.length, `${entry.id}.safety max`).toBeLessThanOrEqual(3);

      expect(entry.rulesLine.trim().length, `${entry.id}.rulesLine`).toBeGreaterThan(20);
      expect(entry.rulesLine.toLowerCase(), `${entry.id}.rulesLine contest`).toContain('контест');
      expect(entry.source.trim().length, `${entry.id}.source`).toBeGreaterThan(5);
      expect(VALID_EVIDENCE, `${entry.id}.evidence`).toContain(entry.evidence);

      for (const field of ['setup', 'steps', 'cues', 'mistakes', 'safety'] as const) {
        for (const item of entry[field]) {
          expect(typeof item, `${entry.id}.${field} type`).toBe('string');
          expect(item.trim().length, `${entry.id}.${field} empty`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('rulesLine честный: дефолты EVENT_META (если есть) + «единого официального свода нет — нет данных»', () => {
    for (const entry of SM_EVENT_PLAYBOOK) {
      const meta = EVENT_META[entry.id];
      expect(entry.rulesLine, entry.id).toContain('единого официального свода нет — нет данных');
      if (typeof meta.defaultDistanceM === 'number' && meta.defaultDistanceM > 0) {
        expect(entry.rulesLine, `${entry.id} dist`).toContain(`дистанция ${meta.defaultDistanceM} м`);
      }
      if (typeof meta.defaultTimeCapS === 'number' && meta.defaultTimeCapS > 0) {
        expect(entry.rulesLine, `${entry.id} cap`).toContain(`лимит ${meta.defaultTimeCapS} с`);
      }
    }
    expect(getSmEventPlaybook('yoke_walk')!.rulesLine).toContain('дистанция 20 м');
    expect(getSmEventPlaybook('yoke_walk')!.rulesLine).toContain('лимит 60 с');
    expect(getSmEventPlaybook('farmers_walk_heavy')!.rulesLine).toContain('дистанция 40 м');
    expect(getSmEventPlaybook('atlas_stone_load')!.rulesLine).not.toContain('дистанция 0 м');
    expect(getSmEventPlaybook('log_press')!.rulesLine).not.toContain('Дефолт приложения');
    expect(getSmEventPlaybook('log_press')!.rulesLine).not.toContain('лимит 60');
  });

  it('нет PMID/doi.org/http в текстах; expert/heuristic расставлены честно', () => {
    const allText = JSON.stringify(SM_EVENT_PLAYBOOK);
    expect(allText).not.toMatch(/PMID/i);
    expect(allText).not.toMatch(/doi\.org/i);
    expect(allText).not.toMatch(/https?:\/\//i);

    for (const id of [
      'log_press',
      'axle_press',
      'yoke_walk',
      'farmers_walk_heavy',
      'atlas_stone_load',
      'tire_flip',
      'truck_pull',
    ]) {
      expect(getSmEventPlaybook(id)!.evidence, id).toBe('expert');
    }
    for (const id of ['circus_db_clean', 'sandbag_to_shoulder_ladder']) {
      const entry = getSmEventPlaybook(id)!;
      expect(entry.evidence, id).toBe('heuristic');
      expect(entry.source.toLowerCase(), `${id} source`).toContain('не отдельный источник');
      expect(entry.source.toLowerCase(), `${id} source class`).toContain('общий ориентир');
    }
  });

  it('smEventPlaybookEvidenceTag совместим с evidenceTagText', () => {
    const entry = getSmEventPlaybook('yoke_walk')!;
    const tag = smEventPlaybookEvidenceTag(entry);
    expect(tag.level).toBe('expert');
    const text = evidenceTagText(tag);
    expect(text).toContain(entry.source);
    expect(text).toContain('уровень:');
    const heuristic = getSmEventPlaybook('circus_db_clean')!;
    expect(smEventPlaybookEvidenceTag(heuristic).level).toBe('heuristic');
  });
});

describe('searchSmEventPlaybook', () => {
  it('«йок» → yoke, «фермер» → farmers, «камень» → stone-ивенты; регистр/ё→е', () => {
    expect(searchSmEventPlaybook('йок').map((e) => e.id)).toEqual(['yoke_walk']);
    expect(searchSmEventPlaybook('ЙОК').map((e) => e.id)).toEqual(['yoke_walk']);
    expect(searchSmEventPlaybook('  йок  ').map((e) => e.id)).toEqual(['yoke_walk']);

    expect(searchSmEventPlaybook('фермер').map((e) => e.id)).toEqual(['farmers_walk_heavy']);

    const stones = searchSmEventPlaybook('камень').map((e) => e.id);
    expect(stones).toEqual(
      expect.arrayContaining(['atlas_stone_load', 'atlas_stone_over_bar', 'stone_lift', 'natural_stone_shoulder']),
    );
    for (const id of stones) {
      const entry = getSmEventPlaybook(id)!;
      expect(JSON.stringify(entry) + entry.label, id).toMatch(/камен|камень/i);
    }

    const yo = searchSmEventPlaybook('тяжёлый').map((e) => e.id);
    const e = searchSmEventPlaybook('тяжелый').map((x) => x.id);
    expect(yo.length).toBeGreaterThan(0);
    expect(e).toEqual(yo);
    expect(searchSmEventPlaybook('ТЯЖЁЛЫЙ').map((x) => x.id)).toEqual(yo);
  });

  it('AND по словам: «камень планка» сужает до atlas_stone_over_bar', () => {
    const all = searchSmEventPlaybook('камень').map((e) => e.id);
    const narrow = searchSmEventPlaybook('камень планка').map((e) => e.id);
    expect(narrow).toEqual(['atlas_stone_over_bar']);
    expect(narrow.length).toBeLessThan(all.length);
    expect(searchSmEventPlaybook('  камень   планка ').map((e) => e.id)).toEqual(['atlas_stone_over_bar']);
    expect(searchSmEventPlaybook('камень nonexistentword').length).toBe(0);
  });

  it('пустой/пробельный/мусор → [], limit соблюдается', () => {
    expect(searchSmEventPlaybook('')).toEqual([]);
    expect(searchSmEventPlaybook('   ')).toEqual([]);
    expect(searchSmEventPlaybook(null as any)).toEqual([]);
    expect(searchSmEventPlaybook(undefined as any)).toEqual([]);
    expect(searchSmEventPlaybook('zzzz_unknown_query')).toEqual([]);
    expect(searchSmEventPlaybook('йок', { limit: 0 })).toEqual([]);
    expect(searchSmEventPlaybook('йок', { limit: -5 })).toEqual([]);
    expect(searchSmEventPlaybook('йок', { limit: 2.9 }).map((x) => x.id)).toEqual(['yoke_walk']);

    const broad = searchSmEventPlaybook('р');
    expect(broad.length).toBeGreaterThan(3);
    expect(broad.length).toBeLessThanOrEqual(SM_EVENT_PLAYBOOK.length);
    const two = searchSmEventPlaybook('р', { limit: 2 });
    expect(two.length).toBe(2);
    expect(two.map((x) => x.id)).toEqual(broad.slice(0, 2).map((x) => x.id));
    const huge = searchSmEventPlaybook('р', { limit: 1000 });
    expect(huge.map((x) => x.id)).toEqual(broad.map((x) => x.id));
  });
});

describe('formatSmEventPlaybook и неизменность копий', () => {
  it('печатает имя, секции, источник и оговорку «не регламент федерации; регламент задаёт контест»', () => {
    const entry = getSmEventPlaybook('yoke_walk')!;
    const text = formatSmEventPlaybook('yoke_walk');
    expect(text).toContain('Йок');
    expect(text).toContain('yoke_walk');
    expect(text).toContain('Сетап:');
    expect(text).toContain('Шаги:');
    expect(text).toContain('Cue:');
    expect(text).toContain('Типичные ошибки:');
    expect(text).toContain('Прогрессия:');
    expect(text).toContain('Безопасность:');
    expect(text).toContain('Регламент:');
    expect(text).toContain(entry.rulesLine);
    expect(text).toContain('Источник:');
    expect(text.toLowerCase()).toContain('методический ориентир, не регламент федерации; регламент задаёт контест');
    expect(text).not.toMatch(/PMID|doi\.org|https?:\/\//i);

    expect(formatSmEventPlaybook(entry)).toBe(text);
    expect(formatSmEventPlaybook('log_press')).toContain('Лог-пресс');
    expect(formatSmEventPlaybook('unknown_id')).toBe('');
    expect(formatSmEventPlaybook(null)).toBe('');
    expect(formatSmEventPlaybook(undefined)).toBe('');
  });

  it('getSmEventPlaybook: null/копия, мутация выдачи не меняет источник; поиск тоже отдаёт копии', () => {
    expect(getSmEventPlaybook('unknown_id')).toBeNull();
    expect(getSmEventPlaybook('')).toBeNull();
    expect(getSmEventPlaybook(' YOKE_WALK ')).not.toBeNull();

    const first = getSmEventPlaybook('yoke_walk')!;
    const second = getSmEventPlaybook('yoke_walk')!;
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second.setup).not.toBe(first.setup);

    first.setup.push('mutated setup');
    first.cues[0] = 'mutated cue';
    first.implements.push('mutated');
    first.label = 'mutated label';
    const third = getSmEventPlaybook('yoke_walk')!;
    expect(third.setup).not.toContain('mutated setup');
    expect(third.cues[0]).not.toBe('mutated cue');
    expect(third.implements).not.toContain('mutated');
    expect(third.label).toBe('Йок');

    const sourceEntry = SM_EVENT_PLAYBOOK.find((e) => e.id === 'yoke_walk') as SmEventPlaybookEntry;
    expect(sourceEntry.setup).not.toContain('mutated setup');
    expect(sourceEntry.cues[0]).not.toBe('mutated cue');

    const found = searchSmEventPlaybook('йок');
    expect(found.length).toBe(1);
    found[0].steps.push('mutated search');
    const again = searchSmEventPlaybook('йок');
    expect(again[0].steps).not.toContain('mutated search');

    const ids = listSmEventPlaybookIds();
    ids.push('mutated');
    expect(listSmEventPlaybookIds()).not.toContain('mutated');
    expect(listSmEventPlaybookIds()).toEqual(listSmEventPlaybookIds());
    expect(formatSmEventPlaybook('yoke_walk')).toBe(formatSmEventPlaybook('yoke_walk'));
  });
});
