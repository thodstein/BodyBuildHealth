/**
 * combat-g12-session-print.test.ts — G12: карточка ОДНОЙ сессии для печати.
 *
 * Печатается ровно выбранный день: заголовок, разминка G5, та же таблица
 * колонок, что у плана, каждый рабочий сет — своей строкой (`combatSetLines`).
 * Нет такой сессии — null, а не пустая карточка; АПК-слой получает .html и
 * plain-text fallback.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCombatPlan, cbSessionTagName, combatCue, combatStatus } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildCombatSessionPrintHtml, combatSetLines, printCombatSessionPlan } from '../combat-print.engine';
import { formatCombatWarmup } from '../combat-warmup.engine';

const shareMocks = vi.hoisted(() => ({
  printHtmlApk: vi.fn(),
}));

vi.mock('../../../core/apk-share', () => ({
  saveCsvApk: vi.fn(),
  saveTextFileApk: vi.fn(),
  saveBlobApk: vi.fn(),
  printHtmlApk: shareMocks.printHtmlApk,
}));

const mk = (over: Record<string, any> = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      bodyweight: 80,
      startDate: '2026-01-05',
      ...over,
    } as any),
  );

const esc = (s: string): string =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');

describe('G12: HTML карточки одной сессии', () => {
  const plan = mk();
  const wk = plan.weeksData[0];
  const sess = wk.sessions[0];

  it('заголовок дня: день · сессия · характер · длительность; колонки как у плана', () => {
    const html = buildCombatSessionPrintHtml(plan, wk.week, sess.day)!;
    expect(html).toContain('<html');
    expect(html).toContain(`День ${sess.day}`);
    expect(html).toContain(cbSessionTagName(sess.sessionTag));
    expect(html).toContain(sess.character);
    expect(html).toContain(`${sess.durationMin} мин`);
    for (const col of ['Упражнение', 'Сеты×Повт', 'Вес', 'RIR', 'Темп', 'Отдых', 'Техника', 'Комментарий']) {
      expect(html, col).toContain(col);
    }
  });

  it('разминка G5 и каждая строка combatSetLines — в карточке', () => {
    const html = buildCombatSessionPrintHtml(plan, wk.week, sess.day)!;
    const warm = formatCombatWarmup(sess.warmup)!;
    expect(warm).toBeTruthy();
    expect(html).toContain(esc(warm.text));
    const item = sess.warmup!.mobility[0];
    expect(html).toContain(`${item.label} ${item.sets}×${item.reps}`);
    for (const ex of sess.exercises) {
      for (const line of combatSetLines(ex)) expect(html, `${ex.id}: ${line}`).toContain(esc(line));
    }
  });

  it('техника и статус — отдельные ячейки, без двойной подсказки', () => {
    const copy: any = JSON.parse(JSON.stringify(plan));
    const cwk = copy.weeksData[0];
    const cs = cwk.sessions[0];
    const ex = cs.exercises[0];
    ex.technique = 'Тест-техника <A>';
    ex.comment = 'Тест-статус & B';
    const html = buildCombatSessionPrintHtml(copy, cwk.week, cs.day)!;
    expect(html).toContain(esc(combatCue(ex)!));
    expect(html).toContain(esc(combatStatus(ex)!));
    expect(html).toContain('Тест-техника &lt;A&gt;');
    expect(html).toContain('Тест-статус &amp; B');
  });

  it('бейджи недели: делод / тапер / пост-бой — только при наличии полей', () => {
    const copy: any = JSON.parse(JSON.stringify(plan));
    const w = copy.weeksData[0];
    const htmlBefore = buildCombatSessionPrintHtml(copy, w.week, w.sessions[0].day)!;
    expect(htmlBefore).not.toContain('пост-бой');
    expect(htmlBefore).not.toContain('делод');

    w.deload = true;
    w.taper = true;
    w.postFight = true;
    const html = buildCombatSessionPrintHtml(copy, w.week, w.sessions[0].day)!;
    expect(html).toContain('делод');
    expect(html).toContain('тапер');
    expect(html).toContain('пост-бой');
  });

  it('никаких undefined/NaN/[object Object] и null для несуществующей сессии', () => {
    const html = buildCombatSessionPrintHtml(plan, wk.week, sess.day)!;
    for (const garbage of ['undefined', 'NaN', '[object Object]']) expect(html).not.toContain(garbage);
    expect(buildCombatSessionPrintHtml(plan, 999, sess.day)).toBeNull();
    expect(buildCombatSessionPrintHtml(plan, wk.week, 99)).toBeNull();
  });
});

describe('G12: printCombatSessionPlan через единый АПК-слой', () => {
  const plan = mk();
  const wk = plan.weeksData[0];
  const sess = wk.sessions[1];

  beforeEach(() => {
    vi.clearAllMocks();
    shareMocks.printHtmlApk.mockResolvedValue('saved');
  });

  it('saved → true, .html-имя с неделей/днём и plain-text fallback', async () => {
    await expect(printCombatSessionPlan(plan, wk.week, sess.day)).resolves.toBe(true);

    expect(shareMocks.printHtmlApk).toHaveBeenCalledTimes(1);
    const [html, name, fallback] = shareMocks.printHtmlApk.mock.calls[0];
    expect(String(html)).toContain('<html');
    expect(String(name)).toBe(`combat-session-mma-w${wk.week}d${sess.day}.html`);
    expect(String(fallback)).toContain('Единоборства');
    expect(String(fallback)).toContain('Разминка');
    expect(String(fallback)).toContain(sess.exercises[0].name);
    expect(String(fallback)).toContain(`день ${sess.day}`);
  });

  it('failed → false', async () => {
    shareMocks.printHtmlApk.mockResolvedValue('failed');
    await expect(printCombatSessionPlan(plan, wk.week, sess.day)).resolves.toBe(false);
  });

  it('нет такой сессии → false без вызова АПК-слоя', async () => {
    await expect(printCombatSessionPlan(plan, 999, sess.day)).resolves.toBe(false);
    await expect(printCombatSessionPlan(plan, wk.week, 99)).resolves.toBe(false);
    expect(shareMocks.printHtmlApk).not.toHaveBeenCalled();
  });
});
