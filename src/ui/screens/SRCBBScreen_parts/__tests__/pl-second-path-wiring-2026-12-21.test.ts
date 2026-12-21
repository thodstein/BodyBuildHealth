/**
 * pl-second-path-wiring-2026-12-21.test.ts — статическая проводка P0/P1:
 *  - карточка синтеза в Плане, режимы Обычный/Быстрый, персист plBuildMode;
 *  - жёсткое ограничение дней в buildSrc/buildSrcMacrocycle;
 *  - согласие на фоновые коррекции профиля (weakPoints/readiness/recovery);
 *  - DUP-тумблер убран из UI (faithful-сборка не врёт);
 *  - автор «не указан» вместо приписывания LMS;
 *  - провенанс в PLPlanView/экспорте.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(process.cwd(), 'src/ui/screens');
const screen = readFileSync(resolve(dir, 'SRCBBScreen.tsx'), 'utf8');
const view = readFileSync(resolve(dir, 'SRCBBScreen_parts/PLPlanView.tsx'), 'utf8');
const card = readFileSync(resolve(dir, 'SRCBBScreen_parts/PLSynthesisCard.tsx'), 'utf8');
const season = readFileSync(resolve(dir, 'SRCBBScreen_parts/PLSeasonBuilder.tsx'), 'utf8');

describe('P0/P1: проводка второго пути и честности', () => {
  it('PLSynthesisCard встроен в План; режим Обычный/Быстрый персистится в he_pl_session', () => {
    expect(screen).toContain("import { PLSynthesisCard } from './SRCBBScreen_parts/PLSynthesisCard'");
    expect(screen).toContain('<PLSynthesisCard');
    expect(screen).toMatch(/plBuildMode(?:\s*:\s*plBuildMode)?,/);
    expect(screen).toMatch(/plProfileContextConsent:\s*profileContextConsent/);
    expect(screen).toContain("plBuildMode !== 'fast'");
    expect(card).toContain('data-pl="synth-mode-standard"');
    expect(card).toContain('data-pl="synth-mode-fast"');
    expect(card).toContain('synthesizePLSeasonCalendar');
  });

  it('дни в неделю — жёсткое ограничение в buildSrc и buildSrcMacrocycle', () => {
    expect(screen).toContain('tplForBuild.meta.sessionsPerWeek > days');
    expect(screen).toContain('cycle.meta.sessionsPerWeek > days');
    expect(screen).toContain('Увеличьте дни или выберите цикл');
    expect(screen).toContain('checkPLTemplateConstraints');
    expect(screen).toContain('Путь A не меняет упражнения без согласия');
    expect(screen).toContain('daysPerWeek: Number.isFinite(days) && days > 0 ? days : undefined');
    expect(screen).toMatch(/const buildSrc =[\s\S]*?: boolean => \{/);
    expect(screen).toContain('if (!rebuilt) return;');
    expect(screen).toContain('setPmAutoRegApplied(false);');
  });

  it('фоновые коррекции профиля гейтятся profileContextConsent', () => {
    expect(screen).toContain('profileContextConsent ? getRecoveryMetrics(linked) : {}');
    expect(screen).toContain('currentReadiness: profileContextConsent ? linked.readiness?.recovery : undefined');
    expect(screen).toContain('weakPoints: profileContextConsent ? weakPoints : []');
    expect(screen).toContain('data-pl="profile-context-consent"');
    expect(screen).toContain('const [weakPoints, setWeakPoints] = useState<string[]>(_profPL.weakPoints || [])');
  });

  it('DUP: мёртвый тумблер убран, показано честное объяснение faithful-режима', () => {
    expect(view).not.toContain("pzBtn('dup', 'DUP')");
    expect(view).not.toContain('onClick={() => setPeriodizationMode(m)}');
    expect(view).toContain('DUP (ежедневное варьирование зон) не применяется к дословным авторским СРЦ-циклам');
    expect(view).toContain('data-pl="periodization-note"');
  });

  it('автор без тегов не приписывается LMS', () => {
    expect(screen).toContain("?? 'unattributed'");
    expect(screen).toContain("unattributed: 'Автор не указан'");
    expect(screen).not.toContain("?? 'lms'");
  });

  it('провенанс синтеза показывается в плане и попадает в экспорт «всё»', () => {
    expect(view).toContain('displaySrc.synthProvenance');
    expect(view).toContain('Из чего собран синтезированный план');
    expect(view).toContain("label: 'Блоки синтеза'");
    expect(view).toContain("label: 'Провенанс недель'");
  });

  it('сезонный планировщик сохранён и не сломан импортами карточки', () => {
    expect(season).toContain('export const PLSeasonBuilder');
    expect(card).toContain('Сезон по всем стартам');
  });
});
