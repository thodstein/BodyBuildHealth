/**
 * ta-deadcode-honesty-2026-12.test.ts — P2-5/P2-12:
 * 1) мёртвый стаб builder-sets удалён и нигде не импортируется;
 * 2) честные пометки позы (POSE_STATUS_NOTE) и симулятора стронга (SM_SIMULATOR_NOTE);
 * 3) в cue-library/pose/evidence нет безапелляционных «доказано»;
 * 4) экспериментальные движки помечены в шапке.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { POSE_STATUS_NOTE, livePoseStatus, type JointAnglesPose } from '../strength-sport-pose.engine';
import { SM_SIMULATOR_NOTE } from '../strength-sport-contest-simulator.engine';

const SRC = resolve(process.cwd(), 'src');
const ENGINE_DIR = resolve(SRC, 'engines/strength-sport');
const SELF = 'ta-deadcode-honesty-2026-12.test.ts';

function walkTs(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) walkTs(p, out);
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(p);
  }
  return out;
}

describe('P2-5: мёртвый стаб strength-sport-builder-sets удалён', () => {
  it('файл стаба отсутствует', () => {
    expect(existsSync(resolve(ENGINE_DIR, 'strength-sport-builder-sets.engine.ts'))).toBe(false);
  });

  it('в src нет импортов/упоминаний buildExerciseSetsIsolated и strength-sport-builder-sets.engine', () => {
    const re = /buildExerciseSetsIsolated|strength-sport-builder-sets\.engine/;
    const hits: string[] = [];
    for (const file of walkTs(SRC)) {
      if (file.endsWith(SELF)) continue;
      const src = readFileSync(file, 'utf8');
      if (re.test(src)) hits.push(file.replace(SRC, 'src'));
    }
    expect(hits, `остались ссылки на удалённый стаб:\n${hits.join('\n')}`).toEqual([]);
  });
});

describe('P2-12: честные пометки позы и симулятора стронга', () => {
  it('POSE_STATUS_NOTE содержит «ориентир» и «не диагноз»', () => {
    expect(POSE_STATUS_NOTE).toContain('ориентир');
    expect(POSE_STATUS_NOTE).toContain('не диагноз');
    expect(POSE_STATUS_NOTE).toContain('Эксперимент');
  });

  it('статусы livePoseStatus честные: ориентир / не диагноз', () => {
    const angles: JointAnglesPose = { hip: 90, knee: 50, ankle: 20, shoulder: 100, elbow: 90, trunk: 90, t: 0 };
    const r = livePoseStatus(angles);
    expect(r.ok).toBe(false);
    expect(r.faults.length).toBeGreaterThan(0);
    for (const f of r.faults) expect(f).toMatch(/ориентир|не диагноз/);
  });

  it('SM_SIMULATOR_NOTE содержит «эвристика» и «не прогноз»', () => {
    expect(SM_SIMULATOR_NOTE).toContain('эвристика');
    expect(SM_SIMULATOR_NOTE).toContain('не прогноз');
    expect(SM_SIMULATOR_NOTE).toContain('нет данных');
  });

  it('в cue-library / pose / evidence нет безапелляционного «доказано»', () => {
    for (const f of [
      'strength-sport-cue-library.engine.ts',
      'strength-sport-pose.engine.ts',
      'strength-sport-evidence.ts',
    ]) {
      const src = readFileSync(resolve(ENGINE_DIR, f), 'utf8');
      expect(src, `${f}: «доказано» без оговорки`).not.toMatch(/доказано/i);
    }
  });

  it('экспериментальные движки помечены @experimental в шапке', () => {
    for (const f of ['strength-sport-grip.engine.ts', 'strength-sport-sm-carry-path.engine.ts']) {
      const src = readFileSync(resolve(ENGINE_DIR, f), 'utf8');
      expect(src, `${f}: нет @experimental`).toContain('@experimental');
      expect(src, `${f}: нет пометки про UI`).toContain('UI не импортирует');
    }
  });
});
