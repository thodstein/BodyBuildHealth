/**
 * pl-consent-guards.test.ts — аудит «изменения плана только по согласованию» (PL-авто).
 *
 * Source-guard: ни один канал не меняет собранный план/авторский цикл молча.
 *  1. Длина авторского цикла — только при `sourceChangeConsent` (buildSrc).
 *  2. Авторегуляция ПМ — только после «Применить к плану» (`pmAutoRegApplied`).
 *  3. Дневниковая авторегуляция весов — только после «Применить к плану» (`diaryAutoRegApplied`).
 *  4. ACWR-коррекция объёма — только по согласию (`acwrConsent`).
 *  5. planner-bridge: применение из калькуляторов только кнопкой в баннере (без авто-применения).
 *  6. Соревновательная тройка ПМ не перетирается кешем `exercisePMs` (никаких `|| pmSquat`).
 *  7. «Начать заново» сбрасывает все оверлеи и контекст правки годового плана.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');
const screen = read('src/ui/screens/SRCBBScreen.tsx');
const view = read('src/ui/screens/SRCBBScreen_parts/PLPlanView.tsx');

describe('PL-авто: согласие на изменение плана', () => {
  it('длина авторского цикла меняется только при sourceChangeConsent', () => {
    expect(screen).toContain('const safeWeeks =');
    expect(screen).toMatch(/sourceChangeConsent && Number\.isFinite\(cycleWeeks\)/);
    expect(screen).toContain('const resizedByConsent = safeWeeks !== origWeeks;');
    expect(screen).toContain('sourceChangeConsent: resizedByConsent ? sourceChangeConsent : false,');
    // Доступный переключатель согласия доступен пользователю в настройках (APK-безопасный button с aria-pressed).
    expect(screen).toMatch(/checked=\{sourceChangeConsent\}|aria-pressed=\{sourceChangeConsent\}/);
  });

  it('ACWR-коррекция объёма идёт только по согласию', () => {
    expect(screen).toMatch(/acwr: acwrConsent && acwrData\.zone !== 'optimal' \? acwrData : undefined,/);
    expect(screen).toMatch(/checked=\{acwrConsent\}|aria-pressed=\{acwrConsent\}/);
  });

  it('авторегуляция ПМ применяется только после подтверждения', () => {
    expect(screen).toContain('const [pmAutoRegApplied, setPmAutoRegApplied]');
    expect(screen).toContain('const changePmAutoRegMode = (mode: PMAutoRegMode) => {');
    expect(screen).toContain('const applyPmAutoRegToPlan = () => {');
    expect(screen).toMatch(/buildSrc\(selectedCycleId, undefined, undefined, true\)/);
    // В билдер ПМ-авторегуляция уходит только при согласии.
    expect(screen).toMatch(/pmAutoRegMode === 'off' \|\| !\(pmAutoRegConsentOverride \?\? pmAutoRegApplied\)/);
    expect(view).toContain('data-pl="pm-autoreg-apply"');
  });

  it('дневниковая авторегуляция весов применяется только после подтверждения', () => {
    expect(screen).toContain('const [diaryAutoRegApplied, setDiaryAutoRegApplied]');
    expect(screen).toContain('const applyDiaryAutoReg = () => {');
    expect(screen).toMatch(
      /diary: autoRegMode === 'diary' && diaryAutoRegApplied \? \(diaryAutoreg\?\.perExercise \?\? null\) : null,/,
    );
    expect(view).toContain('data-pl="diary-autoreg-apply"');
    expect(view).toContain('data-pl="diary-autoreg-reset"');
  });

  it('planner-bridge: предложение показывается, применение — только кнопкой в баннере', () => {
    expect(screen).toContain('data-pl="planner-bridge-consent"');
    expect(screen).toContain('planner-bridge-apply');
    expect(screen).toContain('planner-bridge-dismiss');
    // В эффекте монтирования нет авто-применения: applyExternal вызывается только из обработчика кнопки.
    const mountEffect = screen.slice(
      screen.indexOf('const mountedRef = useRef(false);'),
      screen.indexOf('const tempoStr'),
    );
    expect(mountEffect).not.toContain('applyExternal(');
    expect(screen).not.toContain('✓ Применено: {applyPayload.label}');
  });

  it('соревновательная тройка ПМ не перетирается кешем exercisePMs', () => {
    // Никаких «exercisePMs['Присед'] || pmSquat» — значение из UI всегда главнее кеша.
    expect(screen).not.toMatch(/Присед: exercisePMs\['Присед'\] \|\| pmSquat/);
    expect(screen).not.toMatch(/'Жим лежа': exercisePMs\['Жим лежа'\] \|\| pmBench/);
    expect(screen).not.toMatch(/'Становая тяга': exercisePMs\['Становая тяга'\] \|\| pmDead/);
    expect(screen).toMatch(/Присед: pmSquat,/);
  });

  it('«Начать заново» сбрасывает оверлеи, авторегуляцию, мосты и контекст правки', () => {
    const body = screen.slice(
      screen.indexOf('const resetBuild = () => {'),
      screen.indexOf('const seasonBuildOpts = useMemo('),
    );
    for (const call of [
      'setPlDeloadCfg(null)',
      'setAutoRegCfg(null)',
      'setDiaryAutoRegApplied(false)',
      'setSourceChangeConsent(false)',
      'setAcwrConsent(false)',
      'setPriAdjust(null)',
      'setTempoAdjust(null)',
      'setRirShiftAdjust(0)',
      'setDeloadAdjust(null)',
      'setPeakAdjust(null)',
      'setSeasonNotes([])',
      'setSeasonSegments([])',
      "localStorage.removeItem('he_macro_edit_ctx')",
      'clearPlannerApply()',
    ]) {
      expect(body, call).toContain(call);
    }
    // Тапер: флаг «битого черновика» снимается ДО setTaperPlan(null) — иначе очистка не запишется.
    expect(body.indexOf('taperDraftUnreadableRef.current = false')).toBeLessThan(body.indexOf('setTaperPlan(null)'));
  });

  it('баннер правки годового плана сохраняет ПЛ-блок (не только ББ)', () => {
    const banner = screen.slice(
      screen.indexOf('const renderMacroEditBanner = () => {'),
      screen.indexOf('const buildCoachCtx = ()'),
    );
    // Кнопка сохранения доступна и для ПЛ: гейт `{ctx.isBB && (` снят.
    expect(banner).not.toContain('{ctx.isBB && (');
    expect(banner).toContain('💾 Сохранить в годовой план');
    expect(banner).toContain('aria-label="Уменьшить недели блока"');
    expect(banner).toContain('aria-label="Увеличить недели блока"');
  });
});
