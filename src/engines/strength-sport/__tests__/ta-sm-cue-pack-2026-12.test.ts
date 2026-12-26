/**
 * ta-sm-cue-pack-2026-12.test.ts — Cue/Drill Pack стронга (Волны 7–8):
 * все 18 тегов SM_ERROR_TAG_RU покрыты ровно 1 раз, correctiveIds реальные и
 * из фаз тега, cue из cues/loadCues, дриллы 2–4 из протоколов коррекций,
 * 16 фазовых гайдов (по одному на SM_BIOMECH, id phase_*), conditioning-блок
 * (3 цели allSMCondSessions), поиск (ё→е, AND, limit, пустой), без PMID/http/DOI,
 * детерминизм и отсутствие мутации SM_CORRECTIVES/SM_BIOMECH.
 */
import { describe, it, expect } from 'vitest';
import {
  PHASE_EVENTS,
  SM_CUE_PACK,
  SM_CUE_PACK_CAVEAT,
  SM_CUE_PACK_CONDITIONING,
  SM_CUE_PACK_DISCLAIMER,
  SM_CUE_PACK_EVENT_GUIDES,
  SM_CUE_PACK_EVIDENCE_RU,
  SM_EVENT_CUE_GUIDES,
  getSmCuePackEntry,
  searchSmCuePack,
  searchSmCuePackConditioning,
  searchSmCuePackEventGuides,
  smCuePackAsText,
  smCuePackConditioningAsText,
  smCuePackConditioningGoalAsText,
  smCuePackEventGuideAsText,
} from '../strength-sport-sm-cue-pack.engine';
import { SM_CORRECTIVES, SM_ERROR_TAG_RU, SM_TAG_PHASES } from '../strength-sport-sm-corrective.engine';
import { SM_BIOMECH, SM_WEAKPOINT_LABELS, type SMWeakPoint } from '../strength-sport-sm-biomechanics.engine';
import { SM_COND_LABELS, allSMCondSessions } from '../strength-sport-sm-conditioning.engine';

const TAGS = Object.keys(SM_ERROR_TAG_RU) as Array<keyof typeof SM_ERROR_TAG_RU>;
const CORRECTIVE_BY_ID = new Map(SM_CORRECTIVES.map((c) => [c.id, c]));

describe('SM cue pack: покрытие 18 тегов и честность полей', () => {
  it('все ключи SM_ERROR_TAG_RU покрыты ровно один раз, длина = 18', () => {
    expect(TAGS.length).toBe(18);
    expect(SM_CUE_PACK.length).toBe(TAGS.length);
    const packTags = SM_CUE_PACK.map((e) => e.tag);
    expect(new Set(packTags).size).toBe(packTags.length);
    for (const tag of TAGS) {
      expect(packTags.filter((t) => t === tag).length, tag).toBe(1);
      expect(getSmCuePackEntry(tag)?.tag, tag).toBe(tag);
    }
  });

  it('каждая запись: непустые label/cause/cue/events/phases, 2–4 дрилла, реальные correctiveIds из фаз тега', () => {
    for (const entry of SM_CUE_PACK) {
      const tag = entry.tag as keyof typeof SM_ERROR_TAG_RU;
      expect(entry.id).toBe(`sm_cue_${entry.tag}`);
      expect(entry.label).toBe(SM_ERROR_TAG_RU[tag]);
      expect(entry.events.length, entry.tag).toBeGreaterThan(0);
      for (const ev of entry.events) expect(ev.trim().length, `${entry.tag} event`).toBeGreaterThan(0);
      expect(entry.phases).toEqual(SM_TAG_PHASES[tag]);
      expect(entry.phases.length, entry.tag).toBeGreaterThan(0);

      expect(entry.cause.trim().length, `${entry.tag} cause`).toBeGreaterThan(12);
      expect(entry.cause, entry.tag).not.toMatch(/undefined|null/i);
      expect(entry.cue.trim().length, `${entry.tag} cue`).toBeGreaterThan(2);

      expect(entry.drills.length, `${entry.tag} drills`).toBeGreaterThanOrEqual(2);
      expect(entry.drills.length, `${entry.tag} drills`).toBeLessThanOrEqual(4);
      for (const drill of entry.drills) expect(drill.trim().length, `${entry.tag} drill`).toBeGreaterThan(5);

      expect(entry.correctiveIds.length, `${entry.tag} ids`).toBeGreaterThanOrEqual(1);
      expect(entry.correctiveIds.length, `${entry.tag} ids`).toBeLessThanOrEqual(4);
      expect(new Set(entry.correctiveIds).size, `${entry.tag} ids unique`).toBe(entry.correctiveIds.length);

      const selected = entry.correctiveIds.map((id) => {
        const c = CORRECTIVE_BY_ID.get(id);
        expect(c, `${entry.tag}: ${id} нет в SM_CORRECTIVES`).toBeTruthy();
        expect(entry.phases, `${entry.tag}: фаза ${id}`).toContain(c!.phase);
        return c!;
      });

      // Дриллы реально выводятся из protocol выбранных коррекций (числа/проценты не выдуманы).
      for (const c of selected) {
        const protocol = `${c.protocol.sets}×${c.protocol.reps} @${c.protocol.pct}%`;
        expect(
          entry.drills.some((d) => d.includes(protocol) && d.includes(c.target)),
          `${entry.tag}: протокол ${c.id} (${protocol})`,
        ).toBe(true);
      }

      // Cue — дословно из cues выбранной коррекции или SM_BIOMECH.loadCues фазы.
      const cueFromCorrective = selected.some((c) => c.cues.includes(entry.cue));
      const cueFromBiomech = entry.phases.some((p) => SM_BIOMECH[p as SMWeakPoint].loadCues.includes(entry.cue));
      expect(cueFromCorrective || cueFromBiomech, `${entry.tag}: cue не из источника`).toBe(true);

      expect(entry.source).toContain('sm-corrective.engine.ts');
      expect(entry.source).toContain('sm-biomechanics.engine.ts');
      for (const id of entry.correctiveIds) expect(entry.source).toContain(id);

      expect(['expert', 'heuristic']).toContain(entry.evidence);
      expect(SM_CUE_PACK_EVIDENCE_RU[entry.evidence], entry.tag).toBeTruthy();
    }
    expect(SM_CUE_PACK.some((e) => e.evidence === 'heuristic')).toBe(true);
    expect(SM_CUE_PACK.some((e) => e.evidence === 'expert')).toBe(true);
  });

  it('16 фазовых гайдов: по одному на каждую фазу SM_BIOMECH, уникальные id phase_*, поля из источников', () => {
    const phases = Object.keys(SM_BIOMECH) as SMWeakPoint[];
    const labelPhases = Object.keys(SM_WEAKPOINT_LABELS) as SMWeakPoint[];
    expect(phases.length).toBe(16);
    expect(SM_CUE_PACK_EVENT_GUIDES.length).toBe(16);
    expect(SM_EVENT_CUE_GUIDES).toBe(SM_CUE_PACK_EVENT_GUIDES);
    const ids = SM_CUE_PACK_EVENT_GUIDES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(phases.map((p) => `phase_${p}`)));
    expect(new Set(SM_CUE_PACK_EVENT_GUIDES.map((g) => g.phase))).toEqual(new Set(phases));
    expect(new Set(SM_CUE_PACK_EVENT_GUIDES.map((g) => g.phase))).toEqual(new Set(labelPhases));

    for (const guide of SM_CUE_PACK_EVENT_GUIDES) {
      const bio = SM_BIOMECH[guide.phase];
      expect(guide.id).toBe(`phase_${guide.phase}`);
      expect(phases).toContain(guide.phase);
      expect(guide.id.trim().length, 'id').toBeGreaterThan(0);
      expect(guide.event).toBe(PHASE_EVENTS[guide.phase].join(' · '));
      expect(guide.event.trim().length, guide.id).toBeGreaterThan(0);
      expect(guide.event).not.toMatch(/Хусафелл/i);
      expect(guide.title).toBe(bio.label);
      expect(guide.title.trim().length, guide.id).toBeGreaterThan(5);
      expect(guide.why).toBe(bio.biomechanicalReason);
      expect(guide.why.trim().length, guide.id).toBeGreaterThan(20);
      expect(guide.cues.length, guide.id).toBeGreaterThan(0);
      expect(guide.cues.length, guide.id).toBeLessThanOrEqual(5);
      expect(guide.cues[0], `${guide.id}: первый cue — loadCues фазы`).toBe(bio.loadCues);
      expect(guide.mistakes.length, guide.id).toBeGreaterThan(0);
      expect(guide.mistakes.length, guide.id).toBeLessThanOrEqual(5);
      expect(guide.drills.length, guide.id).toBeGreaterThan(0);
      expect(guide.drills.length, guide.id).toBeLessThanOrEqual(5);
      for (const item of [...guide.cues, ...guide.mistakes, ...guide.drills]) {
        expect(item.trim().length, `${guide.id}: пустой элемент`).toBeGreaterThan(2);
      }
      expect(guide.source).toContain('sm-biomechanics.engine.ts');
      expect(guide.source).toContain(`sm-biomechanics.engine.ts: ${guide.phase}`);
      expect(guide.source).toContain('sm-corrective.engine.ts');

      const idsInSource = Array.from(new Set(guide.source.match(/sm_[a-z0-9_]+/g) ?? []));
      expect(idsInSource.length, `${guide.id}: мало corrective id в source`).toBeGreaterThanOrEqual(3);
      expect(idsInSource.length, `${guide.id}: много corrective id в source`).toBeLessThanOrEqual(6);
      const selected = idsInSource.map((id) => {
        const c = CORRECTIVE_BY_ID.get(id);
        expect(c, `${guide.id}: неизвестный id ${id}`).toBeTruthy();
        expect(c!.phase, `${guide.id}: ${id} не из фазы ${guide.phase}`).toBe(guide.phase);
        return c!;
      });

      // Cues/mistakes/drills выводятся из SM_BIOMECH фазы и выбранных SM_CORRECTIVES.
      for (const cue of guide.cues) {
        expect(
          cue === bio.loadCues || selected.some((c) => c.cues[0] === cue),
          `${guide.id}: cue не из источника`,
        ).toBe(true);
      }
      const allowedMistakes = new Set(selected.flatMap((c) => c.errors));
      for (const mistake of guide.mistakes) {
        expect(allowedMistakes.has(mistake), `${guide.id}: ошибка не из коррекций`).toBe(true);
      }
      const allowedDrills = new Set([
        ...selected.map(
          (c) => `${c.target}: ${c.protocol.sets}×${c.protocol.reps} @${c.protocol.pct}% (${c.protocol.tempo})`,
        ),
        ...bio.corrections,
      ]);
      for (const drill of guide.drills) {
        expect(allowedDrills.has(drill), `${guide.id}: дрилл не из источников`).toBe(true);
      }
    }

    // Профильные P5-коррекции входят в гайды своих фаз.
    const byPhase = new Map(SM_CUE_PACK_EVENT_GUIDES.map((g) => [g.phase, g.source.match(/sm_[a-z0-9_]+/g) ?? []]));
    expect(byPhase.get('log_lockout')).toContain('sm_log_lockout_circus');
    expect(byPhase.get('stone_load')).toContain('sm_stone_load_sandbag');
    expect(byPhase.get('farmers_carry')).toContain('sm_farmers_carry_frame');
    expect(byPhase.get('stone_lap')).toContain('sm_stone_lap_husafell');
    expect(byPhase.get('yoke_walk')).toContain('sm_yoke_walk_zercher');
    expect(byPhase.get('grip_support')).toContain('sm_grip_support_axle');
    expect(byPhase.get('conditioning')).toEqual(
      expect.arrayContaining(['sm_conditioning_tyre_tech', 'sm_conditioning_tyre_strength']),
    );
  });

  it('в текстах нет PMID/http/doi.org (только экспертные/файловые источники)', () => {
    const all = [
      ...SM_CUE_PACK.map((e) => `${e.label}\n${e.cause}\n${e.cue}\n${e.source}\n${e.drills.join('\n')}`),
      ...SM_CUE_PACK_EVENT_GUIDES.map(
        (g) =>
          `${g.id}\n${g.phase}\n${g.event}\n${g.title}\n${g.why}\n${g.source}\n${g.cues.join('\n')}\n${g.mistakes.join('\n')}\n${g.drills.join('\n')}`,
      ),
      SM_CUE_PACK_CONDITIONING.title,
      SM_CUE_PACK_CONDITIONING.source,
      ...SM_CUE_PACK_CONDITIONING.goals.flatMap((g) => [g.label, g.modality, g.protocol, g.hrZone, g.note]),
      ...SM_CUE_PACK_CONDITIONING.cues,
      ...SM_CUE_PACK_CONDITIONING.mistakes,
      ...SM_CUE_PACK_CONDITIONING.drills,
      ...SM_CUE_PACK.map((e) => smCuePackAsText(e)),
    ].join('\n');
    expect(all).not.toMatch(/PMID/i);
    expect(all).not.toMatch(/https?:\/\//i);
    expect(all).not.toMatch(/doi\.org/i);
  });
});

describe('SM cue pack: поиск, lookup и текст', () => {
  it('getSmCuePackEntry: case-insensitive, неизвестный/пустой → null', () => {
    expect(getSmCuePackEntry('dip_forward')?.tag).toBe('dip_forward');
    expect(getSmCuePackEntry('DIP_FORWARD')?.tag).toBe('dip_forward');
    expect(getSmCuePackEntry('  sway ')).not.toBeNull();
    expect(getSmCuePackEntry('')).toBeNull();
    expect(getSmCuePackEntry(null)).toBeNull();
    expect(getSmCuePackEntry(undefined)).toBeNull();
    expect(getSmCuePackEntry('____нет____')).toBeNull();
  });

  it('searchSmCuePack: йок/stone/braces/ё→е/регистр/AND/limit/пустой', () => {
    const yoke = searchSmCuePack('йок');
    expect(yoke.length).toBeGreaterThan(0);
    expect(yoke.map((e) => e.tag)).toContain('sway');
    expect(yoke.map((e) => e.tag)).not.toContain('dip_forward');

    const stone = searchSmCuePack('stone');
    expect(stone.length).toBeGreaterThan(0);
    expect(stone.map((e) => e.tag)).toContain('lap_skip');

    const braces = searchSmCuePack('braces');
    expect(braces.length).toBeGreaterThan(0);
    expect(braces.map((e) => e.tag)).toContain('dip_forward');

    // ё→е: «съём» в label/биомеханике находится запросом без ё.
    const syom = searchSmCuePack('съем');
    expect(syom.map((e) => e.tag)).toContain('pickup_round');

    expect(searchSmCuePack('LOG')).toEqual(searchSmCuePack('log'));
    expect(searchSmCuePack('LOG').map((e) => e.tag)).toContain('dip_forward');

    // AND по словам: оба слова должны быть в одной записи.
    const andHits = searchSmCuePack('dip_forward локти');
    expect(andHits.map((e) => e.tag)).toEqual(['dip_forward']);
    expect(searchSmCuePack('dip_forward zzzz')).toEqual([]);
    expect(searchSmCuePack('йок brace')).toEqual(searchSmCuePack('brace йок'));
    expect(searchSmCuePack('йок brace').map((e) => e.tag)).toContain('sway');

    // Пустой/пробельный/мусорный запрос.
    expect(searchSmCuePack('')).toEqual([]);
    expect(searchSmCuePack('   ')).toEqual([]);
    expect(searchSmCuePack('zzzz-нет-такого')).toEqual([]);

    // limit.
    expect(searchSmCuePack('йок', { limit: 2 }).length).toBe(2);
    expect(searchSmCuePack('йок', { limit: 0 })).toEqual([]);
    expect(searchSmCuePack('йок', { limit: 1 })[0].tag).toBe(searchSmCuePack('йок')[0].tag);
  });

  it('searchSmCuePackEventGuides: находит фазовые гайды и поддерживает AND/пустой/limit', () => {
    const yoke = searchSmCuePackEventGuides('йок');
    expect(yoke.map((g) => g.id)).toEqual(
      expect.arrayContaining(['phase_yoke_pickup', 'phase_yoke_walk', 'phase_yoke_turn']),
    );
    expect(searchSmCuePackEventGuides('zzzz')).toEqual([]);
    expect(searchSmCuePackEventGuides('')).toEqual([]);
    expect(searchSmCuePackEventGuides('   ')).toEqual([]);
    expect(searchSmCuePackEventGuides('камень lap').map((g) => g.id)).toContain('phase_stone_lap');
    expect(searchSmCuePackEventGuides('камень lap').map((g) => g.id)).not.toContain('phase_farmers_pickup');
    expect(searchSmCuePackEventGuides('conditioning').map((g) => g.id)).toContain('phase_conditioning');
    expect(searchSmCuePackEventGuides('покрышка').map((g) => g.id)).toContain('phase_conditioning');
    // Кондиция-блок ищется отдельной функцией: guide-поиск не подменяет его тегом/гайдом.
    expect(searchSmCuePackEventGuides('алактат')).toEqual([]);
    expect(searchSmCuePack('алактат')).toEqual([]);
    expect(searchSmCuePackEventGuides('log', { limit: 1 }).length).toBe(1);
    expect(searchSmCuePackEventGuides('йок', { limit: 0 })).toEqual([]);
  });

  it('conditioning-блок: 3 цели allSMCondSessions, protocol/cues/drills/source, поиск', () => {
    const pack = SM_CUE_PACK_CONDITIONING;
    const condCorrections = SM_CORRECTIVES.filter((c) => c.phase === 'conditioning');
    expect(condCorrections.length).toBe(5);
    const sessions = allSMCondSessions();
    expect(pack.id).toBe('conditioning_block');
    expect(pack.title.trim().length).toBeGreaterThan(3);
    expect(pack.goals.map((g) => g.id)).toEqual(['alactic', 'lactic', 'aerobic']);
    expect(pack.goals.length).toBe(sessions.length);

    for (let i = 0; i < pack.goals.length; i++) {
      const g = pack.goals[i];
      const s = sessions[i];
      expect(g.id).toBe(s.goal);
      expect(g.label).toBe(SM_COND_LABELS[s.goal]);
      expect(g.modality).toBe(s.modality);
      expect(g.protocol).toBe(`${s.sets}×${s.work} / ${s.rest}`);
      expect(g.protocol).toContain(`${s.sets}×`);
      expect(g.protocol).toContain(String(s.work));
      expect(g.hrZone).toBe(s.hrZone);
      expect(g.note).toBe(s.note);
      for (const field of [g.label, g.modality, g.protocol, g.hrZone, g.note]) {
        expect(field.trim().length, `${g.id}: пустое поле цели`).toBeGreaterThan(0);
      }
    }

    // cues = loadCues фазы conditioning + cues[0] коррекций кондиции (uniq ≤5, не посимвольный спред).
    expect(pack.cues.length).toBeGreaterThan(0);
    expect(pack.cues.length).toBeLessThanOrEqual(5);
    expect(new Set(pack.cues).size).toBe(pack.cues.length);
    expect(pack.cues[0]).toBe(SM_BIOMECH.conditioning.loadCues);
    for (const cue of pack.cues) {
      expect(cue.length, 'cue кондиции не должен быть обрезан').toBeGreaterThan(3);
      expect(
        cue === SM_BIOMECH.conditioning.loadCues || condCorrections.some((c) => c.cues[0] === cue),
        'cue кондиции не из источника',
      ).toBe(true);
    }

    // mistakes = errors коррекций кондиции (uniq ≤5).
    expect(pack.mistakes.length).toBeGreaterThan(0);
    expect(pack.mistakes.length).toBeLessThanOrEqual(5);
    expect(new Set(pack.mistakes).size).toBe(pack.mistakes.length);
    const allCondErrors = new Set(condCorrections.flatMap((c) => c.errors));
    for (const mistake of pack.mistakes) {
      expect(allCondErrors.has(mistake), `mistake не из коррекций кондиции: ${mistake}`).toBe(true);
    }

    // drills = protocol-строки коррекций кондиции + SM_BIOMECH.conditioning.corrections (uniq ≤8).
    expect(pack.drills.length).toBeGreaterThan(0);
    expect(pack.drills.length).toBeLessThanOrEqual(8);
    expect(new Set(pack.drills).size).toBe(pack.drills.length);
    const condProtocolDrills = condCorrections.map(
      (c) => `${c.target}: ${c.protocol.sets}×${c.protocol.reps} @${c.protocol.pct}% (${c.protocol.tempo})`,
    );
    for (const drill of condProtocolDrills) expect(pack.drills).toContain(drill);
    for (const correction of SM_BIOMECH.conditioning.corrections) expect(pack.drills).toContain(correction);

    expect(pack.source).toContain('sm-biomechanics.engine.ts: conditioning');
    expect(pack.source).toContain('sm-corrective.engine.ts: sm_conditioning_*');
    expect(pack.source).toContain('sm-conditioning.engine.ts (allSMCondSessions)');
    for (const c of condCorrections) expect(c.id).toMatch(/^sm_conditioning_/);

    // Поиск conditioning-блока: свои поля, нормализация/AND/limit/пустой.
    for (const q of ['покрышка', 'сани', 'conditioning', 'алактат', 'alactic', 'zone2']) {
      const hits = searchSmCuePackConditioning(q);
      expect(hits.length, q).toBe(1);
      expect(hits[0].id, q).toBe('conditioning_block');
    }
    expect(searchSmCuePackConditioning('ПОКРЫШКА')).toEqual(searchSmCuePackConditioning('покрышка'));
    expect(searchSmCuePackConditioning('покрышка сани').length).toBe(1);
    expect(searchSmCuePackConditioning('покрышка zzzz')).toEqual([]);
    expect(searchSmCuePackConditioning('zzzz')).toEqual([]);
    expect(searchSmCuePackConditioning('')).toEqual([]);
    expect(searchSmCuePackConditioning('   ')).toEqual([]);
    expect(searchSmCuePackConditioning('сани', { limit: 0 })).toEqual([]);
    expect(searchSmCuePackConditioning('сани', { limit: 1 }).length).toBe(1);
  });

  it('smCuePackAsText: запись или tag, оговорка, неизвестный → пустая строка', () => {
    const entry = getSmCuePackEntry('dip_forward')!;
    const byEntry = smCuePackAsText(entry);
    const byTag = smCuePackAsText('dip_forward');
    expect(byEntry).toBe(byTag);
    expect(byEntry).toContain(`Ошибка: ${entry.label}`);
    expect(byEntry).toContain(`Cue: ${entry.cue}`);
    expect(byEntry).toContain(entry.drills[0]);
    expect(byEntry).toContain(entry.correctiveIds[0]);
    expect(byEntry).toContain(entry.source);
    expect(byEntry).toContain(SM_CUE_PACK_CAVEAT);
    expect(byEntry).toContain('методический ориентир');
    expect(byEntry).toContain('не медицинская рекомендация');
    expect(smCuePackAsText('unknown-tag')).toBe('');
    expect(smCuePackAsText(null)).toBe('');
    expect(smCuePackAsText(undefined)).toBe('');
  });

  it('smCuePackEventGuideAsText: поля гайда, дисклеймер, детерминизм, null/undefined → пустая строка', () => {
    const guide = SM_CUE_PACK_EVENT_GUIDES[0];
    const text = smCuePackEventGuideAsText(guide);
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).toContain(guide.title);
    expect(text).toContain(guide.id);
    expect(text).toContain(guide.event);
    expect(text).toContain(guide.phase);
    expect(text).toContain(guide.why);
    expect(text).toContain(guide.cues[0]);
    expect(text).toContain(guide.mistakes[0]);
    expect(text).toContain(guide.drills[0]);
    expect(text).toContain(guide.source);
    expect(text).toContain(SM_CUE_PACK_DISCLAIMER);
    expect(text).toContain('не медицинская рекомендация');
    expect(text).not.toMatch(/PMID|https?:\/\/|doi\.org/i);
    expect(smCuePackEventGuideAsText(guide)).toBe(text);
    expect(smCuePackEventGuideAsText(null)).toBe('');
    expect(smCuePackEventGuideAsText(undefined)).toBe('');

    for (const g of SM_CUE_PACK_EVENT_GUIDES) {
      const t = smCuePackEventGuideAsText(g);
      expect(t, g.id).toContain(g.title);
      expect(t, g.id).toContain(SM_CUE_PACK_DISCLAIMER);
      expect(t, g.id).not.toMatch(/PMID|https?:\/\/|doi\.org/i);
      expect(t, g.id).toBe(smCuePackEventGuideAsText(g));
    }
  });

  it('smCuePackConditioningAsText/Goal: цели, cue/mistakes/drills/protocol/source, null/undefined безопасно', () => {
    const pack = SM_CUE_PACK_CONDITIONING;
    const text = smCuePackConditioningAsText(pack);
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).toContain(pack.title);
    for (const g of pack.goals) {
      expect(text, g.id).toContain(g.label);
      expect(text, g.id).toContain(g.modality);
      expect(text, g.id).toContain(g.protocol);
      expect(text, g.id).toContain(g.hrZone);
      expect(text, g.id).toContain(g.note);
    }
    expect(text).toContain(pack.cues[0]);
    expect(text).toContain(pack.mistakes[0]);
    expect(text).toContain(pack.drills[0]);
    expect(text).toContain(pack.source);
    expect(text).toContain(SM_CUE_PACK_DISCLAIMER);
    expect(text).not.toMatch(/PMID|https?:\/\/|doi\.org/i);
    expect(smCuePackConditioningAsText(pack)).toBe(text);
    expect(smCuePackConditioningAsText(null)).toBe('');
    expect(smCuePackConditioningAsText(undefined)).toBe('');

    for (const g of pack.goals) {
      const t = smCuePackConditioningGoalAsText(pack, g.id);
      expect(t.trim().length, g.id).toBeGreaterThan(0);
      expect(t, g.id).toContain(g.label);
      expect(t, g.id).toContain(g.modality);
      expect(t, g.id).toContain(g.protocol);
      expect(t, g.id).toContain(g.hrZone);
      expect(t, g.id).toContain(g.note);
      expect(t, g.id).toContain(pack.source);
      expect(t, g.id).toContain(SM_CUE_PACK_DISCLAIMER);
      expect(t, g.id).not.toMatch(/PMID|https?:\/\/|doi\.org/i);
      expect(smCuePackConditioningGoalAsText(pack, g.id)).toBe(t);
      expect(smCuePackConditioningGoalAsText(pack, g.id.toUpperCase()), g.id).toBe(t);
    }
    expect(smCuePackConditioningGoalAsText(pack, 'unknown')).toBe('');
    expect(smCuePackConditioningGoalAsText(pack, '')).toBe('');
    expect(smCuePackConditioningGoalAsText(pack, null)).toBe('');
    expect(smCuePackConditioningGoalAsText(pack, undefined)).toBe('');
    expect(smCuePackConditioningGoalAsText(null, 'alactic')).toBe('');
    expect(smCuePackConditioningGoalAsText(undefined, null)).toBe('');
  });
});

describe('SM cue pack: детерминизм и отсутствие мутации источников', () => {
  it('вызовы API не меняют SM_CORRECTIVES/SM_BIOMECH/SM_CUE_PACK и повторяются детерминированно', () => {
    const correctivesBefore = JSON.stringify(
      SM_CORRECTIVES.map((c) => ({
        id: c.id,
        phase: c.phase,
        causes: [...c.causes],
        errors: [...c.errors],
        cues: [...c.cues],
        protocol: { ...c.protocol },
        source: c.source,
      })),
    );
    const biomechBefore = JSON.stringify(SM_BIOMECH);
    const packBefore = JSON.stringify(SM_CUE_PACK);
    const guidesBefore = JSON.stringify(SM_CUE_PACK_EVENT_GUIDES);
    const condBefore = JSON.stringify(SM_CUE_PACK_CONDITIONING);

    const firstSearch = searchSmCuePack('йок');
    const firstCond = searchSmCuePackConditioning('покрышка');
    searchSmCuePackEventGuides('камень');
    getSmCuePackEntry('dip_forward');
    smCuePackAsText('dip_forward');
    const secondSearch = searchSmCuePack('йок');
    const secondCond = searchSmCuePackConditioning('покрышка');

    expect(secondSearch).toEqual(firstSearch);
    expect(secondCond).toEqual(firstCond);
    expect(JSON.stringify(SM_CUE_PACK)).toBe(packBefore);
    expect(JSON.stringify(SM_CUE_PACK_EVENT_GUIDES)).toBe(guidesBefore);
    expect(JSON.stringify(SM_CUE_PACK_CONDITIONING)).toBe(condBefore);
    expect(JSON.stringify(SM_BIOMECH)).toBe(biomechBefore);
    expect(
      JSON.stringify(
        SM_CORRECTIVES.map((c) => ({
          id: c.id,
          phase: c.phase,
          causes: [...c.causes],
          errors: [...c.errors],
          cues: [...c.cues],
          protocol: { ...c.protocol },
          source: c.source,
        })),
      ),
    ).toBe(correctivesBefore);
  });
});
