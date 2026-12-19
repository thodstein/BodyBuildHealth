/**
 * ss-wave20-log-io.test.ts — экспорт/импорт полной истории журнала ТА/стронга (волна 20, F-4).
 * CSV всех записей (колонки/порядок/экранирование/русская подпись тега/пустой журнал),
 * JSON-бэкап (конверт, детерминизм, roundtrip), импорт (валидация/ошибки/лимит 5000/дедуп/идемпотентность),
 * обёртки core/apk-share (имена файлов, пустой журнал без вызова, честный false).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_LOG_BACKUP_JSON_FILENAME,
  SESSION_LOG_BACKUP_KIND,
  SESSION_LOG_BACKUP_VERSION,
  SESSION_LOG_CSV_COLUMNS,
  SESSION_LOG_HISTORY_CSV_FILENAME,
  buildSessionLogBackupJson,
  buildSessionLogCsv,
  exportSessionLogCsv,
  exportSessionLogJson,
  importSessionLogJson,
  mergeSessionLogImport,
  parseSessionLogImportJson,
} from '../strength-sport-log-io.engine';
import { SESSION_LOG_KEY, type SSessionSetLog } from '../strength-sport-session-runner.engine';

const share = vi.hoisted(() => ({
  saveCsvApk: vi.fn(),
  saveTextFileApk: vi.fn(),
  printHtmlApk: vi.fn(),
}));

vi.mock('../../../core/apk-share', () => ({
  saveCsvApk: share.saveCsvApk,
  saveTextFileApk: share.saveTextFileApk,
  printHtmlApk: share.printHtmlApk,
}));

const TS0 = 1_800_000_000_000;

function logRow(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'p1|2026-12-01|w1|d1|snatch|s0',
    planId: 'p1',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: TS0,
    ...over,
  } as SSessionSetLog;
}

const HEADER =
  'id;planId;date;week;day;sessionTag;exerciseId;exerciseName;setIndex;targetWeightKg;targetReps;actualWeightKg;actualReps;missedReps;made;rpe;note;ts;skipped;occurrence;actualDistanceM;actualTimeSec';

beforeEach(() => {
  localStorage.clear();
  share.saveCsvApk.mockReset().mockResolvedValue('saved');
  share.saveTextFileApk.mockReset().mockResolvedValue('saved');
  share.printHtmlApk.mockReset().mockResolvedValue('saved');
});

describe('buildSessionLogCsv: колонки, порядок, экранирование', () => {
  it('пустой/не-массив → пустая строка (пустышку не создаём)', () => {
    expect(buildSessionLogCsv([])).toBe('');
    expect(buildSessionLogCsv(null as any)).toBe('');
    expect(buildSessionLogCsv(undefined as any)).toBe('');
  });

  it('заголовок фиксирован, made 1/0, русская подпись sessionTag с fallback, отсутствие rpe/note/skipped/occurrence — пусто', () => {
    expect(SESSION_LOG_CSV_COLUMNS.join(';')).toBe(HEADER);
    const rows = buildSessionLogCsv([logRow()]).split('\n');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toBe(HEADER);
    expect(rows[1]).toBe(
      'p1|2026-12-01|w1|d1|snatch|s0;p1;2026-12-01;1;1;Рывок;snatch;Рывок;0;80;3;80;3;0;1;;;1800000000000;;;;',
    );

    const miss = buildSessionLogCsv([
      logRow({
        id: 'm1',
        sessionTag: 'custom_day',
        made: false,
        targetWeightKg: 82.5,
        actualWeightKg: 82.5,
        targetReps: 5,
        actualReps: 4,
        missedReps: 1,
        rpe: 8.5,
        note: 'ok',
        skipped: true,
        occurrence: 1,
      }),
    ]).split('\n');
    expect(miss[1]).toBe('m1;p1;2026-12-01;1;1;custom_day;snatch;Рывок;0;82.5;5;82.5;4;1;0;8.5;ok;1800000000000;1;1;;');
    // известные теги — русская подпись
    expect(buildSessionLogCsv([logRow({ id: 't1', sessionTag: 'clean_day' })])).toContain(';Толчок;');
  });

  it('детерминированный порядок строк: date, week, day, exerciseId, setIndex, occurrence, ts, id, planId', () => {
    const a = logRow({ id: 'a', date: '2026-12-03', week: 2, day: 1, exerciseId: 'snatch', setIndex: 0 });
    const b = logRow({ id: 'b', date: '2026-12-01', week: 1, day: 2, exerciseId: 'cleanJerk', setIndex: 1 });
    const c = logRow({ id: 'c', date: '2026-12-01', week: 1, day: 2, exerciseId: 'snatch', setIndex: 0 });
    const d = logRow({
      id: 'd',
      date: '2026-12-01',
      week: 1,
      day: 2,
      exerciseId: 'snatch',
      setIndex: 0,
      occurrence: 1,
    });
    const e = logRow({ id: 'e', date: '2026-12-01', week: 1, day: 2, exerciseId: 'snatch', setIndex: 0, ts: TS0 + 5 });
    const input = [a, b, c, d, e];
    const snapshot = JSON.stringify(input);
    const ids = buildSessionLogCsv(input)
      .split('\n')
      .slice(1)
      .map((r) => r.split(';')[0]);
    // date 12-01, week 1, day 2: cleanJerk (b) раньше snatch; c/e (occ 0, ts TS0 / TS0+5), затем d (occ 1); потом a (12-03)
    expect(ids).toEqual(['b', 'c', 'e', 'd', 'a']);
    // вход не мутирован
    expect(input.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(JSON.stringify(input)).toBe(snapshot);
    // повторный вызов детерминирован
    expect(buildSessionLogCsv(input)).toBe(buildSessionLogCsv(input));
  });

  it('экранирование escCsv: формулы = + - @, ;, кавычки, \\r, \\n', () => {
    const semicolon = buildSessionLogCsv([logRow({ note: 'a;b' })]).split('\n')[1];
    expect(semicolon).toContain(';"a;b";');

    const quoted = buildSessionLogCsv([logRow({ note: 'say "hi"' })]).split('\n')[1];
    expect(quoted).toContain(';"say ""hi""";');

    const cr = buildSessionLogCsv([logRow({ note: 'line1\rline2' })]).split('\n')[1];
    expect(cr).toContain(';"line1\rline2";');

    const formula = buildSessionLogCsv([logRow({ note: '=1+1' })]).split('\n')[1];
    expect(formula).toContain(";'=1+1;");

    const formulaSemi = buildSessionLogCsv([logRow({ note: '=a;b' })]).split('\n')[1];
    expect(formulaSemi).toContain(';"\'=a;b";');

    const plus = buildSessionLogCsv([logRow({ exerciseName: '+2-2' })]).split('\n')[1];
    expect(plus).toContain(";'+2-2;");

    const at = buildSessionLogCsv([logRow({ exerciseName: '@SUM(A1)' })]).split('\n')[1];
    expect(at).toContain(";'@SUM(A1);");

    const multi = buildSessionLogCsv([logRow({ note: '=1+1; "ok"\r\nnext' })]);
    expect(multi).toContain(';"\'=1+1; ""ok""\r\nnext";');
  });
});

describe('buildSessionLogBackupJson + parseSessionLogImportJson: roundtrip и валидация', () => {
  const logs = [
    logRow({ id: 'a', rpe: 8, note: 'ok' }),
    logRow({
      id: 'b',
      planId: 'p2',
      date: '2026-12-02',
      week: 2,
      day: 2,
      sessionTag: 'clean_day',
      exerciseId: 'cleanJerk',
      exerciseName: 'Толчок',
      setIndex: 1,
      targetWeightKg: 100,
      targetReps: 3,
      actualWeightKg: 100,
      actualReps: 2,
      missedReps: 1,
      made: false,
      ts: TS0 - 1000,
      skipped: false,
      occurrence: 1,
    }),
  ];

  it('пустой журнал → пустая строка; непустой — конверт version/kind/exportedCount/logs, детерминизм', () => {
    expect(buildSessionLogBackupJson([])).toBe('');
    expect(buildSessionLogBackupJson(null as any)).toBe('');
    const json = buildSessionLogBackupJson(logs);
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(SESSION_LOG_BACKUP_VERSION);
    expect(parsed.kind).toBe(SESSION_LOG_BACKUP_KIND);
    expect(parsed.kind).toBe('he_ss_session_log_backup');
    expect(parsed.exportedCount).toBe(2);
    expect(parsed.logs).toEqual(logs);
    expect(json).toBe(JSON.stringify(parsed, null, 2));
    expect(buildSessionLogBackupJson(logs)).toBe(json);
    // вход не мутирован
    expect(logs.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('roundtrip: parse(build(logs)) → те же записи (включая rpe/note/skipped/occurrence), порядок сохранён', () => {
    const json = buildSessionLogBackupJson(logs);
    const res = parseSessionLogImportJson(json);
    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.logs).toEqual(logs);
    expect(res.skipped).toBe(0);
    expect(res.warnings).toEqual([]);
  });

  it('принимает просто массив записей (legacy/ручной экспорт) и BOM', () => {
    const res = parseSessionLogImportJson('\uFEFF' + JSON.stringify(logs.slice(0, 1)));
    expect(res.ok).toBe(true);
    expect(res.logs).toHaveLength(1);
    expect(res.logs![0].id).toBe('a');
  });

  it('свыше 5000 записей экспортируются все (exportedCount честный, без молчаливой обрезки)', () => {
    const many = Array.from({ length: 5005 }, (_, i) =>
      logRow({ id: `id${i}`, exerciseId: `ex${i}`, exerciseName: `Ex ${i}`, ts: TS0 + i }),
    );
    const parsed = JSON.parse(buildSessionLogBackupJson(many));
    expect(parsed.exportedCount).toBe(5005);
    expect(parsed.logs).toHaveLength(5005);
  });

  it('не-JSON / пустой текст / невалидная структура → ok:false с русской ошибкой', () => {
    expect(parseSessionLogImportJson('')).toMatchObject({ ok: false });
    expect(parseSessionLogImportJson('   ').error).toContain('JSON пуст');
    expect(parseSessionLogImportJson('{oops').error).toContain('Некорректный JSON');
    expect(parseSessionLogImportJson('42').error).toContain('Некорректный формат');
    expect(parseSessionLogImportJson('{"foo":1}').error).toContain('Некорректный формат');
    expect(parseSessionLogImportJson('{"kind":"other","logs":[]}').error).toContain('не является бэкапом журнала');
    expect(parseSessionLogImportJson('{"version":2,"kind":"he_ss_session_log_backup","logs":[]}').error).toContain(
      'Неподдерживаемая версия',
    );
    expect(parseSessionLogImportJson('{"version":1,"kind":"he_ss_session_log_backup","logs":"no"}').error).toContain(
      'Некорректный формат',
    );
    expect(parseSessionLogImportJson('[]').error).toContain('нет записей журнала');
  });

  it('невалидные записи пропускаются с warnings и номером; валидная остаётся', () => {
    const entries: unknown[] = [
      logRow(),
      'not-an-object',
      null,
      logRow({ id: 'bad-week', week: 0 }),
      logRow({ id: 'bad-day', day: 0 }),
      logRow({ id: 'bad-set', setIndex: -1 }),
      logRow({ id: 'bad-week-frac', week: 1.5 }),
      logRow({ id: 'bad-actual-weight', actualWeightKg: -5 }),
      logRow({ id: 'bad-target-weight-str', targetWeightKg: '80' }),
      logRow({ id: 'bad-reps', actualReps: -1 }),
      logRow({ id: 'bad-missed', missedReps: 1.5 }),
      logRow({ id: 'bad-plan', planId: 5 }),
      logRow({ id: 'bad-ex', exerciseId: '   ' }),
      logRow({ id: 'bad-date', date: 20261201 }),
      logRow({ id: 'bad-made', made: 'yes' }),
      logRow({ id: 'bad-ts', ts: 'now' }),
      logRow({ id: 'bad-id', id: 7 }),
    ];
    const res = parseSessionLogImportJson(JSON.stringify(entries));
    expect(res.ok).toBe(true);
    expect(res.logs).toHaveLength(1);
    expect(res.logs![0].id).toBe(logRow().id);
    expect(res.skipped).toBe(16);
    expect(res.warnings).toHaveLength(16);
    const all = res.warnings!.join('\n');
    expect(all).toContain('запись 2: не объект');
    expect(all).toContain('запись 3: не объект');
    expect(all).toContain('некорректная неделя 0');
    expect(all).toContain('некорректный день 0');
    expect(all).toContain('некорректный setIndex -1');
    expect(all).toContain('некорректная неделя 1.5');
    expect(all).toContain('некорректный actualWeightKg -5');
    expect(all).toContain('некорректный targetWeightKg "80"');
    expect(all).toContain('некорректный actualReps -1');
    expect(all).toContain('некорректный missedReps 1.5');
    expect(all).toContain('некорректный planId 5');
    expect(all).toContain('некорректный exerciseId "   "');
    expect(all).toContain('некорректная date 20261201');
    expect(all).toContain('некорректное made "yes"');
    expect(all).toContain('некорректный ts "now"');
    expect(all).toContain('некорректный id 7');
    expect(res.warnings!.every((w) => /^запись \d+: /.test(w))).toBe(true);
  });

  it('все записи невалидны → ok:false, причина и warnings/skipped сохранены', () => {
    const res = parseSessionLogImportJson(JSON.stringify([logRow({ week: 0 }), 123]));
    expect(res.ok).toBe(false);
    expect(res.error).toContain('нет корректных записей');
    expect(res.skipped).toBe(2);
    expect(res.warnings).toHaveLength(2);
  });

  it('опциональные поля: валидные сохраняются, невалидные снимаются с предупреждением; made/ts/id выводятся детерминированно', () => {
    const raw = {
      planId: 'p9',
      date: '2026-12-05',
      week: 2,
      day: 3,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 1,
      targetWeightKg: 100,
      targetReps: 5,
      actualWeightKg: 105,
      actualReps: 6,
      missedReps: 0,
      rpe: 12,
      note: 'x'.repeat(600),
      skipped: 'yes',
      occurrence: -2,
      ts: 123,
    };
    const res = parseSessionLogImportJson(JSON.stringify([raw]));
    expect(res.ok).toBe(true);
    const log: any = res.logs![0];
    expect(log.id).toBe('p9|2026-12-05|w2|d3|snatch|s1');
    expect(log.made).toBe(true); // производный: actualReps >= targetReps
    expect(log.note).toHaveLength(500);
    expect('rpe' in log).toBe(false);
    expect('skipped' in log).toBe(false);
    expect('occurrence' in log).toBe(false);
    expect(log.ts).toBe(123);
    expect(res.warnings).toHaveLength(4);
    const all = res.warnings!.join('\n');
    expect(all).toContain('некорректный rpe 12');
    expect(all).toContain('note обрезан до 500');
    expect(all).toContain('поле skipped "yes" снято');
    expect(all).toContain('поле occurrence -2 снято');

    // отсутствие ts/date/sessionTag/exerciseName → 0/''; skipped:true + без made → made false
    const bare = parseSessionLogImportJson(
      JSON.stringify([
        {
          planId: 'p1',
          week: 1,
          day: 2,
          setIndex: 0,
          exerciseId: 'snatch',
          targetWeightKg: 50,
          targetReps: 3,
          actualWeightKg: 50,
          actualReps: 3,
          missedReps: 0,
          skipped: true,
        },
      ]),
    );
    expect(bare.ok).toBe(true);
    const b: any = bare.logs![0];
    expect(b.ts).toBe(0);
    expect(b.date).toBe('');
    expect(b.sessionTag).toBe('');
    expect(b.exerciseName).toBe('');
    expect(b.made).toBe(false);
    expect(b.skipped).toBe(true);
    expect(b.id).toBe('p1||w1|d2|snatch|s0');

    // не-skipped: валидные опциональные rpe/note сохраняются
    const kept = parseSessionLogImportJson(JSON.stringify([logRow({ rpe: 9, note: 'ok', occurrence: 1 })]));
    expect(kept.ok).toBe(true);
    const k: any = kept.logs![0];
    expect(k.rpe).toBe(9);
    expect(k.note).toBe('ok');
    expect(k.occurrence).toBe(1);
    expect(kept.warnings).toEqual([]);

    // skipped: противоречивый факт/rpe нормализуются (политика makeSkippedSetLog),
    // note/skipped/occurrence сохраняются, предупреждение о нормализации есть
    const norm = parseSessionLogImportJson(
      JSON.stringify([logRow({ rpe: 9, note: 'ok', skipped: true, occurrence: 1 })]),
    );
    expect(norm.ok).toBe(true);
    const n: any = norm.logs![0];
    expect('rpe' in n).toBe(false);
    expect(n.note).toBe('ok');
    expect(n.skipped).toBe(true);
    expect(n.occurrence).toBe(1);
    expect(n.made).toBe(false);
    expect(n.actualWeightKg).toBe(0);
    expect(n.actualReps).toBe(0);
    expect(norm.warnings!.join('\n')).toContain('skipped-запись нормализована');
  });

  it('слишком много предупреждений — ограничиваются с честной сводкой, skipped считает все', () => {
    const bad = Array.from({ length: 60 }, (_, i) => ({ nope: i }));
    const res = parseSessionLogImportJson(JSON.stringify([logRow(), ...bad]));
    expect(res.ok).toBe(true);
    expect(res.skipped).toBe(60);
    expect(res.warnings!.length).toBeLessThanOrEqual(51);
    expect(res.warnings![res.warnings!.length - 1]).toContain('предупреждений не показано');
  });
});

describe('mergeSessionLogImport: upsert по слоту, идемпотентность, лимит 5000', () => {
  const a = logRow({ id: 'a', exerciseId: 'snatch', setIndex: 0 });
  const b = logRow({ id: 'b', exerciseId: 'cleanJerk', setIndex: 1, ts: TS0 + 10 });

  it('новые записи добавляются; повторный импорт того же бэкапа — skipped, без изменений; вход не мутирован', () => {
    const first = mergeSessionLogImport([], [a, b]);
    expect(first).toMatchObject({ added: 2, updated: 0, skipped: 0 });
    expect(first.logs).toEqual([a, b]);
    expect(first.warnings).toEqual([]);

    const current = first.logs;
    const incoming = [{ ...a }, { ...b }];
    const snapCurrent = JSON.stringify(current);
    const snapIncoming = JSON.stringify(incoming);
    const second = mergeSessionLogImport(current, incoming);
    expect(second).toMatchObject({ added: 0, updated: 0, skipped: 2 });
    expect(second.logs).toEqual([a, b]);
    expect(JSON.stringify(current)).toBe(snapCurrent);
    expect(JSON.stringify(incoming)).toBe(snapIncoming);
  });

  it('изменённая запись того же слота заменяет старую и встаёт в конец; новый слот добавляется', () => {
    const updatedA = { ...a, actualWeightKg: 85, actualReps: 2, missedReps: 1, made: false, ts: TS0 + 50 };
    const c = logRow({ id: 'c', exerciseId: 'backSquat', setIndex: 0, ts: TS0 + 60 });
    const res = mergeSessionLogImport([a, b], [c, updatedA, { ...b }]);
    expect(res).toMatchObject({ added: 1, updated: 1, skipped: 1 });
    expect(res.logs.map((x) => x.id)).toEqual(['b', 'c', 'a']);
    expect(res.logs[0]).toBe(b);
    expect(res.logs[1]).toEqual(c);
    expect(res.logs[2]).toEqual(updatedA);
    expect(res.warnings).toEqual([]);
  });

  it('дубли одного слота внутри импорта: идентичные → skipped; разные occurrence — разные слоты', () => {
    const dup = mergeSessionLogImport([], [a, { ...a }]);
    expect(dup).toMatchObject({ added: 1, skipped: 1, updated: 0 });
    expect(dup.logs).toHaveLength(1);

    const occ = logRow({ id: 'occ1', exerciseId: 'snatch', setIndex: 0, occurrence: 1 });
    const both = mergeSessionLogImport([], [a, occ]);
    expect(both).toMatchObject({ added: 2, updated: 0, skipped: 0 });
    expect(both.logs).toHaveLength(2);
  });

  it('лимит 5000: 5005 новых → сохранены последние 5000, честный warning и счётчик added', () => {
    const many = Array.from({ length: 5005 }, (_, i) =>
      logRow({ id: `id${i}`, exerciseId: `ex${i}`, exerciseName: `Ex ${i}`, ts: TS0 + i }),
    );
    const res = mergeSessionLogImport([], many);
    expect(res.logs).toHaveLength(5000);
    expect(res.added).toBe(5000);
    expect(res.updated).toBe(0);
    expect(res.skipped).toBe(0);
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('5000');
    expect(res.warnings[0]).toContain('сохранены последние 5000');
    expect(res.warnings[0]).toContain('отброшено старых — 5');
    expect(res.logs[0].id).toBe('id5');
    expect(res.logs[4999].id).toBe('id5004');
  });

  it('лимит 5000: 4999 текущих + 2 новых → отброшена самая старая запись, обе новые сохранены', () => {
    const current = Array.from({ length: 4999 }, (_, i) =>
      logRow({ id: `old${i}`, exerciseId: `oldEx${i}`, ts: TS0 + i }),
    );
    const n1 = logRow({ id: 'new1', exerciseId: 'newEx1', ts: TS0 + 9000 });
    const n2 = logRow({ id: 'new2', exerciseId: 'newEx2', ts: TS0 + 9001 });
    const res = mergeSessionLogImport(current, [n1, n2]);
    expect(res.logs).toHaveLength(5000);
    expect(res.added).toBe(2);
    expect(res.logs[0].id).toBe('old1');
    expect(res.logs[4998].id).toBe('new1');
    expect(res.logs[4999].id).toBe('new2');
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('отброшено старых — 1');
  });
});

describe('importSessionLogJson: persist, ошибки, warnings', () => {
  const a = logRow({ id: 'a' });
  const b = logRow({
    id: 'b',
    planId: 'p2',
    exerciseId: 'cleanJerk',
    exerciseName: 'Толчок',
    week: 2,
    day: 2,
    setIndex: 1,
    ts: TS0 + 10,
  });

  it('сохраняет в SESSION_LOG_KEY, повторный импорт идемпотентен (added=0, skipped=2)', () => {
    const backup = buildSessionLogBackupJson([a, b]);
    const res = importSessionLogJson(backup);
    expect(res).toMatchObject({ ok: true, added: 2, updated: 0, skipped: 0, invalid: 0, saved: true });
    expect(res.warnings).toEqual([]);
    expect(res.logs).toEqual([a, b]);
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]')).toEqual([a, b]);

    const again = importSessionLogJson(backup);
    expect(again).toMatchObject({ ok: true, added: 0, updated: 0, skipped: 2, invalid: 0, saved: true });
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]')).toEqual([a, b]);
  });

  it('save:false не пишет localStorage и использует переданный current; изменённая запись обновляет слот', () => {
    const res = importSessionLogJson(JSON.stringify([{ ...a, actualWeightKg: 82.5 }]), {
      save: false,
      current: [a, b],
    });
    expect(res).toMatchObject({ ok: true, added: 0, updated: 1, skipped: 0, invalid: 0, saved: false });
    expect(res.logs).toHaveLength(2);
    expect(res.logs![1].actualWeightKg).toBe(82.5);
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBeNull();
  });

  it('ошибка парсинга → ok:false с причиной, журнал не тронут', () => {
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([a]));
    const res = importSessionLogJson('{oops');
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Некорректный JSON');
    expect(res.saved).toBe(false);
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]')).toEqual([a]);
  });

  it('невалидные записи в смешанном импорте: valid добавлен, invalid посчитан, warnings прокинуты', () => {
    const res = importSessionLogJson(JSON.stringify([a, { bad: 1 }]), { save: false, current: [] });
    expect(res).toMatchObject({ ok: true, added: 1, updated: 0, skipped: 0, invalid: 1, saved: false });
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings![0]).toContain('запись 2');
  });

  it('сбой записи в localStorage (квота) → ok:false «Не удалось сохранить журнал…», saved:false', () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota');
    });
    try {
      const res = importSessionLogJson(JSON.stringify([a]));
      expect(res.ok).toBe(false);
      expect(res.saved).toBe(false);
      expect(res.error).toContain('Не удалось сохранить журнал');
      expect(localStorage.getItem(SESSION_LOG_KEY)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('обёртки выдачи: saveCsvApk / saveTextFileApk, честный boolean', () => {
  const log = logRow();

  it('CSV: пустой журнал → false без вызова apk-share; непустой → имя файла и CSV; failed/reject → false', async () => {
    expect(await exportSessionLogCsv([])).toBe(false);
    expect(await exportSessionLogCsv([null as any])).toBe(false);
    expect(share.saveCsvApk).not.toHaveBeenCalled();

    expect(await exportSessionLogCsv([log])).toBe(true);
    expect(share.saveCsvApk).toHaveBeenCalledTimes(1);
    expect(share.saveCsvApk).toHaveBeenCalledWith(SESSION_LOG_HISTORY_CSV_FILENAME, buildSessionLogCsv([log]));
    expect(SESSION_LOG_HISTORY_CSV_FILENAME).toBe('strength_session_log_history.csv');

    share.saveCsvApk.mockResolvedValueOnce('failed');
    expect(await exportSessionLogCsv([log])).toBe(false);
    share.saveCsvApk.mockRejectedValueOnce(new Error('boom'));
    expect(await exportSessionLogCsv([log])).toBe(false);
  });

  it('JSON: пустой журнал → false без вызова apk-share; непустой → .json + application/json (без BOM); failed/reject → false', async () => {
    expect(await exportSessionLogJson([])).toBe(false);
    expect(await exportSessionLogJson([null as any])).toBe(false);
    expect(share.saveTextFileApk).not.toHaveBeenCalled();

    expect(await exportSessionLogJson([log])).toBe(true);
    expect(share.saveTextFileApk).toHaveBeenCalledTimes(1);
    expect(share.saveTextFileApk).toHaveBeenCalledWith(
      SESSION_LOG_BACKUP_JSON_FILENAME,
      buildSessionLogBackupJson([log]),
      'application/json;charset=utf-8',
    );
    expect(SESSION_LOG_BACKUP_JSON_FILENAME).toBe('strength_session_log_backup.json');

    share.saveTextFileApk.mockResolvedValueOnce('failed');
    expect(await exportSessionLogJson([log])).toBe(false);
    share.saveTextFileApk.mockRejectedValueOnce(new Error('boom'));
    expect(await exportSessionLogJson([log])).toBe(false);
  });
});
