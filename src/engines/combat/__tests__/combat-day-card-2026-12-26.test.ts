/**
 * combat-day-card-2026-12-26.test.ts — P2-5: PNG-карточка дня, QR-текст/QR-данные
 * и печать «карточки на день» с QR (без сети, без выдуманных ссылок).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCombatPlan, cbDisciplineName, cbSessionTagName } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildCombatSessionPrintHtml, combatSetLines, printCombatSessionPlan } from '../combat-print.engine';
import { formatCombatWarmup } from '../combat-warmup.engine';
import {
  COMBAT_DAY_CARD_MAX_ROWS,
  COMBAT_DAY_CARD_QR_MAX,
  buildCombatDayCardFilename,
  buildCombatDayCardModel,
  buildCombatDayCardQrDataUrl,
  buildCombatDayCardQrPayload,
  drawCombatDayCard,
  renderCombatDayCardToDataUrl,
} from '../combat-day-card.engine';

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

function fakeCtx() {
  const texts: string[] = [];
  const calls: string[] = [];
  const ctx: any = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: '',
    textAlign: '',
    measureText: (t: string) => ({ width: String(t).length * 8 }),
    fillRect: (...a: any[]) => calls.push(`fillRect:${a.join(',')}`),
    beginPath: () => calls.push('beginPath'),
    closePath: () => calls.push('closePath'),
    moveTo: () => calls.push('moveTo'),
    lineTo: () => calls.push('lineTo'),
    arcTo: () => calls.push('arcTo'),
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillText: (t: string) => {
      texts.push(String(t));
      calls.push('fillText');
    },
  };
  return { ctx, texts, calls };
}

describe('P2-5: модель PNG-карточки дня', () => {
  const plan = mk();
  const wk = plan.weeksData[0];
  const sess = wk.sessions[0];

  it('строит модель по реальным полям сессии; нет недели/дня — null', () => {
    const model = buildCombatDayCardModel(plan, wk.week, sess.day)!;
    expect(model).toBeTruthy();
    expect(model.width).toBe(1080);
    expect(model.height).toBeGreaterThanOrEqual(720);
    expect(model.title).toContain(`День ${sess.day}`);
    expect(model.title).toContain(cbSessionTagName(sess.sessionTag));
    expect(model.title).toContain(sess.character);
    expect(model.title).toContain(`${sess.durationMin} мин`);
    expect(model.subtitle).toBe(`Неделя ${wk.week}`);
    expect(model.rows.length).toBe(sess.exercises.length);
    for (let i = 0; i < sess.exercises.length; i++) {
      expect(model.rows[i].name).toBe(sess.exercises[i].name);
      expect(model.rows[i].sets).toEqual(combatSetLines(sess.exercises[i]));
    }
    const warm = formatCombatWarmup(sess.warmup);
    if (warm) expect(model.warmup).toBe(warm.text);
    expect(model.moreRows).toBe('');
    expect(model.footer).toBe(`#combat-session · ${cbDisciplineName(plan.discipline)} · нед ${wk.week} дн ${sess.day}`);
    expect(model.qrPayload.length).toBeGreaterThan(0);
    expect(buildCombatDayCardModel(plan, 999, sess.day)).toBeNull();
    expect(buildCombatDayCardModel(plan, wk.week, 99)).toBeNull();
  });

  it('никаких undefined/NaN/[object Object] в текстах модели', () => {
    const model = buildCombatDayCardModel(plan, wk.week, sess.day)!;
    const all = [
      model.title,
      model.subtitle,
      model.warmup,
      model.footer,
      model.moreRows,
      model.qrPayload,
      ...model.rows.flatMap((r) => [r.name, r.meta, ...r.sets]),
    ];
    for (const s of all) {
      for (const bad of ['undefined', 'NaN', '[object Object]']) expect(s, `${bad} in ${s}`).not.toContain(bad);
    }
  });

  it('бейджи недели (делод/тапер/пост-бой/в сезоне) — только при наличии полей', () => {
    const copy: any = JSON.parse(JSON.stringify(plan));
    const w = copy.weeksData[0];
    expect(buildCombatDayCardModel(copy, w.week, w.sessions[0].day)!.subtitle).toBe(`Неделя ${w.week}`);
    w.deload = true;
    w.taper = true;
    w.postFight = true;
    w.inSeason = true;
    const sub = buildCombatDayCardModel(copy, w.week, w.sessions[0].day)!.subtitle;
    for (const b of ['делод', 'тапер', 'пост-бой', 'в сезоне']) expect(sub).toContain(b);
  });

  it('лимит строк: >12 упражнений → 12 строк и честная строка «+ ещё N»', () => {
    const copy: any = JSON.parse(JSON.stringify(plan));
    const w = copy.weeksData[0];
    const s = w.sessions[0];
    const base = s.exercises[0];
    const extra = Array.from({ length: COMBAT_DAY_CARD_MAX_ROWS + 5 }, (_, i) => ({
      ...JSON.parse(JSON.stringify(base)),
      id: `${base.id}-dup${i}`,
      name: `${base.name} ${i + 1}`,
    }));
    s.exercises = extra;
    const model = buildCombatDayCardModel(copy, w.week, s.day)!;
    expect(model.rows.length).toBe(COMBAT_DAY_CARD_MAX_ROWS);
    expect(model.moreRows).toBe(`+ ещё ${extra.length - COMBAT_DAY_CARD_MAX_ROWS} упр. — смотрите план`);
  });
});

describe('P2-5: QR-текст и имя файла', () => {
  const plan = mk();
  const wk = plan.weeksData[0];
  const sess = wk.sessions[0];

  it('QR-payload: детерминированный читаемый текст без выдуманных ссылок', () => {
    const a = buildCombatDayCardQrPayload(plan, wk.week, sess.day)!;
    const b = buildCombatDayCardQrPayload(plan, wk.week, sess.day)!;
    expect(a).toBe(b);
    expect(a).toContain('BodyBuildHealth');
    expect(a).toContain('Единоборства');
    expect(a).toContain(cbDisciplineName(plan.discipline));
    expect(a).toContain(`нед ${wk.week} дн ${sess.day}`);
    expect(a).toContain(cbSessionTagName(sess.sessionTag));
    expect(a).toContain(sess.exercises[0].name);
    expect(a.length).toBeLessThanOrEqual(COMBAT_DAY_CARD_QR_MAX);
    expect(a).not.toMatch(/https?:\/\//);
    expect(buildCombatDayCardQrPayload(plan, 999, sess.day)).toBeNull();
    expect(buildCombatDayCardQrPayload(plan, wk.week, 99)).toBeNull();
  });

  it('длинный список упражнений обрезается по потолку QR-текста', () => {
    const copy: any = JSON.parse(JSON.stringify(plan));
    const w = copy.weeksData[0];
    const s = w.sessions[0];
    s.exercises = s.exercises.map((e: any, i: number) => ({
      ...e,
      name: `Очень длинное название упражнения номер ${i + 1} для проверки потолка QR-текста`,
    }));
    const payload = buildCombatDayCardQrPayload(copy, w.week, s.day)!;
    expect(payload.length).toBeLessThanOrEqual(COMBAT_DAY_CARD_QR_MAX);
    expect(payload.endsWith('…')).toBe(true);
  });

  it('имя файла: безопасные символы, неделя/день в имени', () => {
    expect(buildCombatDayCardFilename(plan, wk.week, sess.day)).toBe(`combat-card-mma-w${wk.week}d${sess.day}.png`);
    expect(buildCombatDayCardFilename({ ...plan, discipline: '../evil name' } as any, 2, 3)).toBe(
      'combat-card-evilname-w2d3.png',
    );
  });

  it('QR data URL: пустой payload — пусто; валидный текст — локальный PNG data URL', async () => {
    await expect(buildCombatDayCardQrDataUrl('')).resolves.toBe('');
    await expect(buildCombatDayCardQrDataUrl('   ')).resolves.toBe('');
    const url = await buildCombatDayCardQrDataUrl(buildCombatDayCardQrPayload(plan, wk.week, sess.day)!);
    // qrcode в Node/тестах рендерит PNG локально (pngjs), без сети и внешних QR-API.
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
    expect(url.length).toBeGreaterThan(200);
  });
});

describe('P2-5: отрисовка PNG-карточки', () => {
  const plan = mk();
  const wk = plan.weeksData[0];
  const sess = wk.sessions[0];

  it('drawCombatDayCard рисует заголовок, строки, футер; null-ctx не бросает', () => {
    const model = buildCombatDayCardModel(plan, wk.week, sess.day)!;
    const { ctx, texts, calls } = fakeCtx();
    drawCombatDayCard(ctx, model);
    expect(texts).toContain(model.brand);
    expect(texts.some((t) => t.includes(`День ${sess.day}`))).toBe(true);
    expect(texts).toContain(model.rows[0].name);
    expect(texts.some((t) => t.includes('#combat-session'))).toBe(true);
    expect(calls.filter((c) => c === 'fillText').length).toBeGreaterThan(3);
    expect(() => drawCombatDayCard(null, model)).not.toThrow();
  });

  it('renderCombatDayCardToDataUrl: PNG data URL при 2D-контексте; null без контекста/сессии', () => {
    const getCtx = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext' as any)
      .mockImplementation((() => fakeCtx().ctx) as any);
    const toUrl = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL' as any)
      .mockReturnValue('data:image/png;base64,AAA');
    try {
      expect(renderCombatDayCardToDataUrl(plan, wk.week, sess.day)).toBe('data:image/png;base64,AAA');
      expect(renderCombatDayCardToDataUrl(plan, 999, sess.day)).toBeNull();
      getCtx.mockReturnValue(null as any);
      expect(renderCombatDayCardToDataUrl(plan, wk.week, sess.day)).toBeNull();
    } finally {
      getCtx.mockRestore();
      toUrl.mockRestore();
    }
  });
});

describe('P2-5: печать карточки дня с QR', () => {
  const plan = mk();
  const wk = plan.weeksData[1];
  const sess = wk.sessions[1];
  const payload = buildCombatDayCardQrPayload(plan, wk.week, sess.day)!;

  beforeEach(() => {
    vi.clearAllMocks();
    shareMocks.printHtmlApk.mockResolvedValue('saved');
  });

  it('без QR (3 аргумента) HTML не меняется: нет img/QR-блока', () => {
    const html = buildCombatSessionPrintHtml(plan, wk.week, sess.day)!;
    expect(html).not.toContain('<img');
    expect(html).not.toContain('data-cb-qr');
  });

  it('с QR: PNG data URL и текстовая ссылка попадают в HTML карточки', () => {
    const html = buildCombatSessionPrintHtml(plan, wk.week, sess.day, {
      dataUrl: 'data:image/png;base64,AAA',
      payload,
    })!;
    expect(html).toContain('<img');
    expect(html).toContain('src="data:image/png;base64,AAA"');
    expect(html).toContain(payload.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
    expect(html).toContain('data-cb-qr');
  });

  it('небезопасный dataUrl (не image/png) не вставляется в HTML', () => {
    const evil = buildCombatSessionPrintHtml(plan, wk.week, sess.day, {
      dataUrl: 'javascript:alert(1)',
      payload: '<script>alert(1)</script>',
    })!;
    expect(evil).not.toContain('javascript:');
    expect(evil).not.toContain('<script>');
    expect(evil).not.toContain('<img');
  });

  it('printCombatSessionPlan с QR передаёт HTML с img в АПК-слой; без QR — как раньше', async () => {
    await expect(
      printCombatSessionPlan(plan, wk.week, sess.day, { dataUrl: 'data:image/png;base64,AAA', payload }),
    ).resolves.toBe(true);
    expect(String(shareMocks.printHtmlApk.mock.calls[0][0])).toContain('<img');
    expect(String(shareMocks.printHtmlApk.mock.calls[0][1])).toBe(`combat-session-mma-w${wk.week}d${sess.day}.html`);

    await expect(printCombatSessionPlan(plan, wk.week, sess.day)).resolves.toBe(true);
    expect(String(shareMocks.printHtmlApk.mock.calls[1][0])).not.toContain('<img');
  });
});
