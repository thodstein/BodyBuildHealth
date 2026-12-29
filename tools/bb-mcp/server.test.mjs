import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, handleRpc, TOOLS } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = path.join(HERE, 'server.mjs');
const REPO_ROOT = path.resolve(HERE, '..', '..');
const CATALOG_PATH = path.join(REPO_ROOT, 'src', 'data', 'exercise-catalog-v2.json');

const TOOL_NAMES = [
  'bbh_diary_summary',
  'bbh_list_workouts',
  'bbh_weight_trend',
  'bbh_list_measurements',
  'bbh_search_exercises',
];

function makeBackup() {
  return {
    schema: 'he.diary.backup',
    version: 2,
    appVersion: '3.0.54',
    exportedAt: '2026-12-01T09:30:00.000Z',
    counts: {
      workouts: 2,
      sets: 5,
      measurements: 1,
      weightLog: 2,
      reports: 0,
      rirCalibration: 0,
      mmc: 0,
      warmupDiary: 0,
      cooldownDiary: 0,
      stretchSessions: 0,
      mindsetChecks: 0,
      mobilityChecks: 0,
      sleepDiary: 0,
      notes: 1,
      checkins: 0,
      routineTemplates: 0,
    },
    checksum: 'sha256:test-fixture',
    data: {
      workouts: [
        {
          id: 'w1',
          date: '2026-11-20',
          duration: 55,
          split: 'Push',
          overallRPE: 8,
          recoveryBefore: 4,
          exercises: [
            {
              id: 'e1',
              date: '2026-11-20',
              exerciseId: 'barbell-bench-press',
              exerciseName: 'Жим лёжа',
              sets: [
                { weight: 80, reps: 8, rir: 2 },
                { weight: 85, reps: 6, rir: 1 },
              ],
            },
            {
              id: 'e2',
              date: '2026-11-20',
              exerciseId: 'dumbbell-bench-press',
              exerciseName: 'Жим гантелей лёжа',
              sets: [{ weight: 30, reps: 10, rir: 3 }],
            },
          ],
        },
        {
          id: 'w2',
          date: '2026-11-28',
          duration: 50,
          split: 'Pull',
          overallRPE: 7,
          recoveryBefore: 4,
          exercises: [
            {
              id: 'e3',
              date: '2026-11-28',
              exerciseId: 'barbell-row',
              exerciseName: 'Тяга штанги',
              sets: [
                { weight: 70, reps: 8, rir: 2 },
                { weight: 70, reps: 9, rir: 0, rirMissing: true },
              ],
            },
          ],
        },
      ],
      measurements: [{ date: '2026-11-29', weightKg: 81.5, bodyFatPercent: 14.2, waistCm: 82, notes: 'утро' }],
      weightLog: [
        { date: '2026-11-01', weight: 83.2, bodyFat: 15.1, waistCm: 84 },
        { date: '2026-11-29', weight: 81.5, bodyFat: 14.2, waistCm: 82 },
      ],
      reports: [],
      rirCalibration: null,
      mmc: [],
      warmupDiary: [],
      cooldownDiary: [],
      stretchSessions: [],
      mindsetChecks: [],
      mobilityChecks: [],
      sleepDiary: [],
      notes: [
        {
          id: 'n1',
          title: 'Заметка',
          body: 'Самочувствие ок',
          priority: 'normal',
          createdAt: '2026-11-29T09:00:00.000Z',
          updatedAt: '2026-11-29T09:00:00.000Z',
        },
      ],
      checkins: { readinessHistory: [], plCheckin: null, latest: null },
      settings: { preferredUnits: 'metric' },
      routineTemplates: [],
    },
  };
}

let tmpDir;
let fixturePath;
let emptyPath;
let ctx;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bbh-mcp-test-'));
  fixturePath = path.join(tmpDir, 'backup.json');
  fs.writeFileSync(fixturePath, JSON.stringify(makeBackup(), null, 2), 'utf8');
  const empty = makeBackup();
  empty.data.workouts = [];
  empty.data.weightLog = [];
  empty.data.measurements = [];
  delete empty.counts;
  emptyPath = path.join(tmpDir, 'backup-empty.json');
  fs.writeFileSync(emptyPath, JSON.stringify(empty), 'utf8');
  ctx = createContext({ backupPath: fixturePath, catalogPath: CATALOG_PATH });
});

afterAll(() => {
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function callTool(context, name, args) {
  const params = { name };
  if (args !== undefined) params.arguments = args;
  return handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }, context);
}

function toolPayload(res) {
  expect(res.error).toBeUndefined();
  expect(res.result?.isError).not.toBe(true);
  expect(res.result.content[0].type).toBe('text');
  return JSON.parse(res.result.content[0].text);
}

function writeTempBackup(name, value) {
  const file = path.join(tmpDir, name);
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
  return createContext({ backupPath: file, catalogPath: CATALOG_PATH });
}

function runServer(args, inputLines, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_PATH, ...args], {
      cwd: REPO_ROOT,
      env: { ...process.env, BBH_BACKUP: '', BBH_CATALOG: '', ...(opts.env || {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timeout ожидания сервера; stderr=${stderr}`));
    }, 10000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      stdout += d;
    });
    child.stderr.on('data', (d) => {
      stderr += d;
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    if (opts.chunks) {
      for (const chunk of opts.chunks) child.stdin.write(chunk);
      child.stdin.end();
    } else {
      child.stdin.end(inputLines.join('\n') + '\n');
    }
  });
}

function parseLines(stdout) {
  return stdout
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

describe('bb-mcp: протокол JSON-RPC / MCP', () => {
  it('initialize: поддерживаемые protocolVersion эхом, неизвестная → default, capabilities, serverInfo, instructions', async () => {
    const res = await handleRpc(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
      },
      ctx,
    );
    expect(res.jsonrpc).toBe('2.0');
    expect(res.id).toBe(1);
    expect(res.result.protocolVersion).toBe('2025-03-26');
    expect(res.result.capabilities).toEqual({ tools: {} });
    expect(res.result.serverInfo).toEqual({ name: 'bbh-mcp', version: '1.0.0' });
    expect(res.result.instructions).toMatch(/read-only/i);
    expect(res.result.instructions).toMatch(/офлайн/i);

    const oldSupported = await handleRpc(
      { jsonrpc: '2.0', id: 3, method: 'initialize', params: { protocolVersion: '2024-11-05' } },
      ctx,
    );
    expect(oldSupported.result.protocolVersion).toBe('2024-11-05');

    const latest = await handleRpc(
      { jsonrpc: '2.0', id: 4, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      ctx,
    );
    expect(latest.result.protocolVersion).toBe('2025-06-18');

    // Неизвестную версию не эхо-возвращаем: отвечаем последней поддерживаемой.
    const unknown = await handleRpc(
      { jsonrpc: '2.0', id: 5, method: 'initialize', params: { protocolVersion: '2099-01-01' } },
      ctx,
    );
    expect(unknown.result.protocolVersion).toBe('2025-06-18');

    const noVersion = await handleRpc({ jsonrpc: '2.0', id: 'abc', method: 'initialize' }, ctx);
    expect(noVersion.id).toBe('abc');
    expect(noVersion.result.protocolVersion).toBe('2025-06-18');

    const nonString = await handleRpc(
      { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: 123 } },
      ctx,
    );
    expect(nonString.result.protocolVersion).toBe('2025-06-18');
  });

  it('jsonrpc !== "2.0" или отсутствует → -32600 с id (до раннего выхода для уведомлений)', async () => {
    const noJsonrpc = await handleRpc({ id: 6, method: 'ping' }, ctx);
    expect(noJsonrpc.jsonrpc).toBe('2.0');
    expect(noJsonrpc.id).toBe(6);
    expect(noJsonrpc.error.code).toBe(-32600);
    expect(noJsonrpc.error.message).toMatch(/Invalid Request/i);

    const wrongJsonrpc = await handleRpc({ jsonrpc: '1.0', id: 7, method: 'ping' }, ctx);
    expect(wrongJsonrpc.id).toBe(7);
    expect(wrongJsonrpc.error.code).toBe(-32600);

    // Даже уведомление без jsonrpc получает -32600 (id null), а не молчаливый null.
    const notifyNoJsonrpc = await handleRpc({ method: 'notifications/initialized' }, ctx);
    expect(notifyNoJsonrpc.jsonrpc).toBe('2.0');
    expect(notifyNoJsonrpc.id).toBeNull();
    expect(notifyNoJsonrpc.error.code).toBe(-32600);

    const notifyWrongJsonrpc = await handleRpc({ jsonrpc: '2.0 ', method: 'notifications/initialized' }, ctx);
    expect(notifyWrongJsonrpc.id).toBeNull();
    expect(notifyWrongJsonrpc.error.code).toBe(-32600);
  });

  it('notifications/* и сообщения без id — без ответа', async () => {
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx)).toBeNull();
    expect(await handleRpc({ jsonrpc: '2.0', id: 77, method: 'notifications/initialized' }, ctx)).toBeNull();
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/cancelled', params: {} }, ctx)).toBeNull();
    expect(await handleRpc({ jsonrpc: '2.0', method: 'unknown/method' }, ctx)).toBeNull();
  });

  it('ping → {}', async () => {
    const res = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'ping' }, ctx);
    expect(res).toEqual({ jsonrpc: '2.0', id: 2, result: {} });
  });

  it('tools/list → 5 инструментов, у каждого inputSchema', async () => {
    const res = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, ctx);
    expect(res.jsonrpc).toBe('2.0');
    expect(res.id).toBe(3);
    const tools = res.result.tools;
    expect(tools).toHaveLength(5);
    expect(tools.map((t) => t.name)).toEqual(TOOL_NAMES);
    expect(TOOLS.map((t) => t.name)).toEqual(TOOL_NAMES);
    for (const tool of tools) {
      expect(typeof tool.description).toBe('string');
      expect(tool.description.length).toBeGreaterThan(10);
      expect(tool.inputSchema.type).toBe('object');
      expect(typeof tool.inputSchema.properties).toBe('object');
      expect(tool.inputSchema.additionalProperties).toBe(false);
    }
  });

  it('неизвестный метод → error -32601', async () => {
    const res = await handleRpc({ jsonrpc: '2.0', id: 4, method: 'foo/bar' }, ctx);
    expect(res.error.code).toBe(-32601);
    expect(res.error.message).toContain('foo/bar');
    expect(res.id).toBe(4);
  });

  it('неизвестный tool → error -32602', async () => {
    const res = await callTool(ctx, 'bbh_nope', {});
    expect(res.error).toBeDefined();
    expect(res.error.code).toBe(-32602);
    expect(res.error.message).toContain('неизвестный инструмент');
  });

  it('неверные params → error -32602', async () => {
    const cases = [
      { jsonrpc: '2.0', id: 1, method: 'tools/call' },
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: {} },
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'bbh_list_workouts', arguments: [] } },
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'bbh_list_workouts', arguments: { limit: 0 } } },
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'bbh_list_workouts', arguments: { limit: 51 } } },
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'bbh_list_workouts', arguments: { limit: '5' } },
      },
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'bbh_list_workouts', arguments: { limit: 1.5 } },
      },
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'bbh_list_workouts', arguments: { from: '2026/11/20' } },
      },
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'bbh_list_workouts', arguments: { foo: 1 } },
      },
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'bbh_weight_trend', arguments: { limit: 201 } },
      },
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'bbh_search_exercises', arguments: { muscle: 42 } },
      },
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: [] },
      { jsonrpc: '2.0', id: 1, method: 'ping', params: 'pong' },
    ];
    for (const message of cases) {
      const res = await handleRpc(message, ctx);
      expect(res.error, JSON.stringify(message)).toBeDefined();
      expect(res.error.code, JSON.stringify(message)).toBe(-32602);
    }
  });

  it('не-объект сообщения → error -32600', async () => {
    const res = await handleRpc('not-an-object', ctx);
    expect(res.error.code).toBe(-32600);
    const res2 = await handleRpc({ jsonrpc: '2.0', id: 5 }, ctx);
    expect(res2.error.code).toBe(-32600);
    expect(res2.id).toBe(5);
  });
});

describe('bb-mcp: инструменты дневника', () => {
  it('bbh_diary_summary: сводка фикстуры и read-only', async () => {
    const payload = toolPayload(await callTool(ctx, 'bbh_diary_summary', {}));
    expect(payload.readOnly).toBe(true);
    expect(payload.appVersion).toBe('3.0.54');
    expect(payload.exportedAt).toBe('2026-12-01T09:30:00.000Z');
    expect(payload.workoutsCount).toBe(2);
    expect(payload.workoutsFirstDate).toBe('2026-11-20');
    expect(payload.workoutsLastDate).toBe('2026-11-28');
    expect(payload.exercisesInHistory).toBe(3);
    expect(payload.lastWeight).toEqual({ date: '2026-11-29', weightKg: 81.5 });
    expect(payload.counts.workouts).toBe(2);
    expect(payload.counts.sets).toBe(5);
    expect(payload.counts.notes).toBe(1);

    // без arguments — тоже работает
    const noArgs = toolPayload(await callTool(ctx, 'bbh_diary_summary'));
    expect(noArgs.workoutsCount).toBe(2);
  });

  it('bbh_diary_summary: counts считаются, если их нет в файле', async () => {
    const backup = makeBackup();
    delete backup.counts;
    const noCountsCtx = writeTempBackup('no-counts.json', backup);
    const payload = toolPayload(await callTool(noCountsCtx, 'bbh_diary_summary', {}));
    expect(payload.counts).toMatchObject({
      workouts: 2,
      sets: 5,
      measurements: 1,
      weightLog: 2,
      notes: 1,
      checkins: 0,
    });
  });

  it('bbh_list_workouts: сортировка по дате убыв., topSet, rirMissing не выдумывает rir', async () => {
    const payload = toolPayload(await callTool(ctx, 'bbh_list_workouts', {}));
    expect(payload.readOnly).toBe(true);
    expect(payload.total).toBe(2);
    expect(payload.returned).toBe(2);
    expect(payload.workouts.map((w) => w.date)).toEqual(['2026-11-28', '2026-11-20']);

    const pull = payload.workouts[0];
    expect(pull.split).toBe('Pull');
    expect(pull.duration).toBe(50);
    expect(pull.overallRPE).toBe(7);
    expect(pull.exercises).toHaveLength(1);
    expect(pull.exercises[0].name).toBe('Тяга штанги');
    expect(pull.exercises[0].setsCount).toBe(2);
    expect(pull.exercises[0].topSet).toEqual({ weightKg: 70, reps: 9 });
    expect(pull.exercises[0].sets).toEqual([
      { weightKg: 70, reps: 8, rir: 2 },
      { weightKg: 70, reps: 9 },
    ]);

    const push = payload.workouts[1];
    expect(push.split).toBe('Push');
    expect(push.exercises.map((e) => e.name)).toEqual(['Жим лёжа', 'Жим гантелей лёжа']);
    expect(push.exercises[0].topSet).toEqual({ weightKg: 85, reps: 6, rir: 1 });
    expect(push.exercises[0].sets).toEqual([
      { weightKg: 80, reps: 8, rir: 2 },
      { weightKg: 85, reps: 6, rir: 1 },
    ]);
  });

  it('bbh_list_workouts: фильтр exercise (регистр и ё/е не важны), from/to, limit', async () => {
    const lezha = toolPayload(await callTool(ctx, 'bbh_list_workouts', { exercise: 'лежа' }));
    expect(lezha.total).toBe(1);
    expect(lezha.workouts).toHaveLength(1);
    expect(lezha.workouts[0].date).toBe('2026-11-20');
    expect(lezha.workouts[0].exercises.map((e) => e.name)).toEqual(['Жим лёжа', 'Жим гантелей лёжа']);

    const zhim = toolPayload(await callTool(ctx, 'bbh_list_workouts', { exercise: 'ЖИМ' }));
    expect(zhim.total).toBe(1);
    expect(zhim.workouts[0].exercises).toHaveLength(2);

    const none = toolPayload(await callTool(ctx, 'bbh_list_workouts', { exercise: 'присед' }));
    expect(none.total).toBe(0);
    expect(none.workouts).toEqual([]);
    expect(none.summary).toContain('не найдено');
    expect(none.summary).toContain('присед');

    const limited = toolPayload(await callTool(ctx, 'bbh_list_workouts', { limit: 1 }));
    expect(limited.total).toBe(2);
    expect(limited.returned).toBe(1);
    expect(limited.workouts).toHaveLength(1);
    expect(limited.workouts[0].date).toBe('2026-11-28');

    const from = toolPayload(await callTool(ctx, 'bbh_list_workouts', { from: '2026-11-25' }));
    expect(from.workouts.map((w) => w.date)).toEqual(['2026-11-28']);
    const to = toolPayload(await callTool(ctx, 'bbh_list_workouts', { to: '2026-11-25' }));
    expect(to.workouts.map((w) => w.date)).toEqual(['2026-11-20']);
  });

  it('пустые/пробельные строковые аргументы (from/to/exercise) = «не задано», не ошибка -32602', async () => {
    const gym = toolPayload(await callTool(ctx, 'bbh_list_workouts', { from: '', to: '   ', exercise: '' }));
    expect(gym.total).toBe(2);
    expect(gym.workouts.map((w) => w.date)).toEqual(['2026-11-28', '2026-11-20']);
    expect(gym.summary).not.toContain('фильтр');
    expect(gym.summary).not.toContain('диапазон');

    const weight = toolPayload(await callTool(ctx, 'bbh_weight_trend', { from: '', to: '  ' }));
    expect(weight.total).toBe(2);
    expect(weight.entries).toHaveLength(2);
  });

  it('bbh_weight_trend: записи, latest/min/max/change, limit и диапазон', async () => {
    const payload = toolPayload(await callTool(ctx, 'bbh_weight_trend', {}));
    expect(payload.readOnly).toBe(true);
    expect(payload.total).toBe(2);
    expect(payload.returned).toBe(2);
    expect(payload.entries.map((e) => e.date)).toEqual(['2026-11-29', '2026-11-01']);
    expect(payload.entries[0]).toEqual({ date: '2026-11-29', weightKg: 81.5, bodyFat: 14.2, waistCm: 82 });
    expect(payload.latest).toEqual({ date: '2026-11-29', weightKg: 81.5 });
    expect(payload.min).toEqual({ date: '2026-11-29', weightKg: 81.5 });
    expect(payload.max).toEqual({ date: '2026-11-01', weightKg: 83.2 });
    expect(payload.change).toEqual({ fromDate: '2026-11-01', toDate: '2026-11-29', deltaKg: -1.7 });
    expect(payload.summary).toContain('-1.7 кг');

    const limited = toolPayload(await callTool(ctx, 'bbh_weight_trend', { limit: 1 }));
    expect(limited.total).toBe(2);
    expect(limited.returned).toBe(1);
    expect(limited.entries).toHaveLength(1);
    expect(limited.entries[0].date).toBe('2026-11-29');
    expect(limited.latest.weightKg).toBe(81.5);
    expect(limited.change.deltaKg).toBe(-1.7);

    const single = toolPayload(await callTool(ctx, 'bbh_weight_trend', { from: '2026-11-15' }));
    expect(single.total).toBe(1);
    expect(single.entries).toHaveLength(1);
    expect(single.change).toBeNull();
    expect(single.latest).toEqual({ date: '2026-11-29', weightKg: 81.5 });
  });

  it('bbh_list_measurements: последние замеры с непустыми ключевыми полями', async () => {
    const payload = toolPayload(await callTool(ctx, 'bbh_list_measurements', {}));
    expect(payload.readOnly).toBe(true);
    expect(payload.total).toBe(1);
    expect(payload.returned).toBe(1);
    expect(payload.measurements).toEqual([
      { date: '2026-11-29', weightKg: 81.5, bodyFatPercent: 14.2, waistCm: 82, notes: 'утро' },
    ]);
  });

  it('bbh_list_measurements: нули-заглушки приложения не считаются данными', async () => {
    const backup = makeBackup();
    backup.data.measurements = [
      // Реальная форма записи loadMeasurements(): все незаполненные поля — 0.
      {
        date: '2026-12-01',
        weightKg: 81.5,
        bodyFatPercent: 0,
        neckCm: 0,
        chestCm: 0,
        shoulderCm: 0,
        armLeftCm: 0,
        armRightCm: 0,
        forearmLeftCm: 0,
        forearmRightCm: 0,
        waistCm: 0,
        hipCm: 0,
        thighLeftCm: 0,
        thighRightCm: 0,
        calfLeftCm: 0,
        calfRightCm: 0,
        notes: '',
      },
      // Все метрики — нули-заглушки: записи нет в выдаче, даже с непустыми notes.
      {
        date: '2026-12-02',
        weightKg: 0,
        bodyFatPercent: 0,
        neckCm: 0,
        chestCm: 0,
        shoulderCm: 0,
        armLeftCm: 0,
        armRightCm: 0,
        forearmLeftCm: 0,
        forearmRightCm: 0,
        waistCm: 0,
        hipCm: 0,
        thighLeftCm: 0,
        thighRightCm: 0,
        calfLeftCm: 0,
        calfRightCm: 0,
        notes: 'только заметка',
      },
      // Частично заполненный замер: только положительные метрики.
      {
        date: '2026-12-03',
        weightKg: 0,
        bodyFatPercent: 14.2,
        neckCm: 0,
        chestCm: 0,
        shoulderCm: 0,
        armLeftCm: 0,
        armRightCm: 0,
        forearmLeftCm: 0,
        forearmRightCm: 0,
        waistCm: 82,
        hipCm: 0,
        thighLeftCm: 0,
        thighRightCm: 0,
        calfLeftCm: 0,
        calfRightCm: 0,
        notes: 'замер',
      },
    ];
    const measCtx = writeTempBackup('measurement-zeros.json', backup);
    const payload = toolPayload(await callTool(measCtx, 'bbh_list_measurements', {}));
    expect(payload.total).toBe(2);
    expect(payload.returned).toBe(2);
    expect(payload.measurements).toEqual([
      { date: '2026-12-03', bodyFatPercent: 14.2, waistCm: 82, notes: 'замер' },
      { date: '2026-12-01', weightKg: 81.5 },
    ]);
    for (const m of payload.measurements) {
      for (const v of Object.values(m)) {
        if (typeof v === 'number') expect(v).toBeGreaterThan(0);
      }
    }
  });

  it('пустой бэкап → пустые списки и честные summary', async () => {
    const emptyCtx = createContext({ backupPath: emptyPath, catalogPath: CATALOG_PATH });
    const workouts = toolPayload(await callTool(emptyCtx, 'bbh_list_workouts', {}));
    expect(workouts.workouts).toEqual([]);
    expect(workouts.total).toBe(0);
    expect(workouts.summary).toContain('нет тренировок');

    const weight = toolPayload(await callTool(emptyCtx, 'bbh_weight_trend', {}));
    expect(weight.entries).toEqual([]);
    expect(weight.latest).toBeNull();
    expect(weight.min).toBeNull();
    expect(weight.max).toBeNull();
    expect(weight.change).toBeNull();
    expect(weight.summary).toContain('нет записей веса');

    const meas = toolPayload(await callTool(emptyCtx, 'bbh_list_measurements', {}));
    expect(meas.measurements).toEqual([]);
    expect(meas.summary).toContain('нет замеров тела');

    const summary = toolPayload(await callTool(emptyCtx, 'bbh_diary_summary', {}));
    expect(summary.workoutsCount).toBe(0);
    expect(summary.workoutsFirstDate).toBeNull();
    expect(summary.workoutsLastDate).toBeNull();
    expect(summary.lastWeight).toBeNull();
    expect(summary.exercisesInHistory).toBe(0);
    expect(summary.counts.workouts).toBe(0);
  });
});

describe('bb-mcp: bbh_search_exercises (каталог v2)', () => {
  it('query по названию, элементы без instructions', async () => {
    const payload = toolPayload(await callTool(ctx, 'bbh_search_exercises', { query: 'bench press', limit: 5 }));
    expect(payload.total).toBeGreaterThan(0);
    expect(payload.items.length).toBeGreaterThan(0);
    expect(payload.items.length).toBeLessThanOrEqual(5);
    expect(payload.returned).toBe(payload.items.length);
    for (const item of payload.items) {
      expect(typeof item.id).toBe('string');
      expect(typeof item.name).toBe('string');
      expect(Array.isArray(item.primary)).toBe(true);
      expect(Array.isArray(item.primaryRu)).toBe(true);
      expect(Array.isArray(item.secondary)).toBe(true);
      expect(Array.isArray(item.secondaryRu)).toBe(true);
      expect(item).not.toHaveProperty('instructions');
    }
  });

  it('muscle "грудь" понимается как chest (RU-подпись)', async () => {
    const payload = toolPayload(await callTool(ctx, 'bbh_search_exercises', { muscle: 'грудь', limit: 3 }));
    expect(payload.total).toBeGreaterThan(3);
    expect(payload.items).toHaveLength(3);
    for (const item of payload.items) {
      expect(item.primary.includes('chest') || item.secondary.includes('chest')).toBe(true);
      if (item.primary.includes('chest')) expect(item.primaryRu).toContain('Грудь');
    }
  });

  it('equipment "гантели", level + mechanic фильтры', async () => {
    const db = toolPayload(await callTool(ctx, 'bbh_search_exercises', { equipment: 'гантели', limit: 5 }));
    expect(db.total).toBeGreaterThan(0);
    for (const item of db.items) {
      expect(item.equipment).toBe('dumbbell');
      expect(item.equipmentRu).toBe('Гантели');
    }

    const stack = toolPayload(
      await callTool(ctx, 'bbh_search_exercises', { level: 'beginner', mechanic: 'compound', limit: 50 }),
    );
    expect(stack.total).toBeGreaterThan(0);
    expect(stack.items.length).toBeLessThanOrEqual(50);
    for (const item of stack.items) {
      expect(item.level).toBe('beginner');
      expect(item.mechanic).toBe('compound');
    }
  });

  it('без фильтров — весь каталог, limit по умолчанию 10; комбинированный фильтр', async () => {
    const all = toolPayload(await callTool(ctx, 'bbh_search_exercises', {}));
    expect(all.total).toBeGreaterThan(500);
    expect(all.items).toHaveLength(10);

    const combo = toolPayload(await callTool(ctx, 'bbh_search_exercises', { query: 'press', muscle: 'chest' }));
    expect(combo.total).toBeGreaterThan(0);
    for (const item of combo.items) {
      expect(item.primary.includes('chest') || item.secondary.includes('chest')).toBe(true);
    }
  });

  it('пустые строковые фильтры (query/muscle/equipment/level/mechanic) не сужают выдачу', async () => {
    const all = toolPayload(await callTool(ctx, 'bbh_search_exercises', {}));
    const empty = toolPayload(
      await callTool(ctx, 'bbh_search_exercises', {
        query: '',
        muscle: '   ',
        equipment: '',
        level: ' ',
        mechanic: '',
      }),
    );
    expect(empty.total).toBe(all.total);
    expect(empty.returned).toBe(10);
  });

  it('явный catalogPath (маленький временный каталог) используется вместо дефолтного', async () => {
    const smallCatalog = path.join(tmpDir, 'small-catalog.json');
    fs.writeFileSync(
      smallCatalog,
      JSON.stringify([
        {
          id: 'small-1',
          name: 'Small Squat',
          equipment: 'barbell',
          level: 'beginner',
          mechanic: 'compound',
          force: 'push',
          category: 'quadriceps',
          primary: ['quadriceps'],
          secondary: ['glutes'],
          instructions: ['sit down', 'stand up'],
        },
        {
          id: 'small-2',
          name: 'Small Row',
          equipment: 'dumbbell',
          level: 'beginner',
          mechanic: 'compound',
          force: 'pull',
          category: 'back',
          primary: ['lats'],
          secondary: ['biceps'],
          instructions: ['pull'],
        },
      ]),
      'utf8',
    );
    const smallCtx = createContext({ backupPath: fixturePath, catalogPath: smallCatalog });
    const all = toolPayload(await callTool(smallCtx, 'bbh_search_exercises', {}));
    expect(all.total).toBe(2);
    expect(all.items.map((i) => i.id)).toEqual(['small-2', 'small-1']); // сортировка по name: Row < Squat
    const byQuery = toolPayload(await callTool(smallCtx, 'bbh_search_exercises', { query: 'squat' }));
    expect(byQuery.total).toBe(1);
    expect(byQuery.items[0].name).toBe('Small Squat');
  });
});

describe('bb-mcp: кэш бэкапа и каталога (инвалидация по mtime/size)', () => {
  it('бэкап: перезапись файла → следующий вызов видит новые данные', async () => {
    const file = path.join(tmpDir, 'cache-backup.json');
    fs.writeFileSync(file, JSON.stringify(makeBackup(), null, 2), 'utf8');
    const cacheCtx = createContext({ backupPath: file, catalogPath: CATALOG_PATH });
    const first = toolPayload(await callTool(cacheCtx, 'bbh_diary_summary', {}));
    expect(first.workoutsCount).toBe(2);
    expect(first.appVersion).toBe('3.0.54');

    const updated = makeBackup();
    updated.appVersion = '3.0.99-longer';
    updated.exportedAt = '2026-12-02T10:00:00.000Z';
    updated.data.workouts = [updated.data.workouts[0]];
    // Другой размер + явно более новая mtime (не полагаемся на разрешение ФС).
    fs.writeFileSync(file, JSON.stringify(updated), 'utf8');
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(file, future, future);

    const second = toolPayload(await callTool(cacheCtx, 'bbh_diary_summary', {}));
    expect(second.appVersion).toBe('3.0.99-longer');
    expect(second.workoutsCount).toBe(1);
  });

  it('бэкап: ошибка чтения/парсинга не залипает — файл появился/исправлен → ок', async () => {
    const file = path.join(tmpDir, 'appears-later.json');
    const cacheCtx = createContext({ backupPath: file, catalogPath: CATALOG_PATH });
    const missing = await callTool(cacheCtx, 'bbh_diary_summary', {});
    expect(missing.result.isError).toBe(true);
    expect(missing.result.content[0].text).toContain('не удалось прочитать бэкап');

    fs.writeFileSync(file, JSON.stringify(makeBackup()), 'utf8');
    const ok = toolPayload(await callTool(cacheCtx, 'bbh_diary_summary', {}));
    expect(ok.workoutsCount).toBe(2);

    fs.writeFileSync(file, '{"schema": "he.diary.backup", ', 'utf8');
    const broken = await callTool(cacheCtx, 'bbh_diary_summary', {});
    expect(broken.result.isError).toBe(true);
    expect(broken.result.content[0].text).toContain('не является корректным JSON');

    const fixed = makeBackup();
    fixed.appVersion = '3.0.55';
    fs.writeFileSync(file, JSON.stringify(fixed), 'utf8');
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(file, future, future);
    const recovered = toolPayload(await callTool(cacheCtx, 'bbh_diary_summary', {}));
    expect(recovered.appVersion).toBe('3.0.55');
  });

  it('каталог: ошибка отсутствия не залипает, перезапись → новые данные', async () => {
    const catalogFile = path.join(tmpDir, 'cache-catalog.json');
    const entry = (id, name) => ({
      id,
      name,
      equipment: 'dumbbell',
      level: 'beginner',
      mechanic: 'compound',
      primary: ['chest'],
      secondary: [],
    });
    const cacheCtx = createContext({ backupPath: fixturePath, catalogPath: catalogFile });
    const missing = await callTool(cacheCtx, 'bbh_search_exercises', {});
    expect(missing.result.isError).toBe(true);
    expect(missing.result.content[0].text).toContain('не удалось прочитать каталог упражнений');

    fs.writeFileSync(catalogFile, JSON.stringify([entry('a', 'Alpha Press')]), 'utf8');
    const first = toolPayload(await callTool(cacheCtx, 'bbh_search_exercises', {}));
    expect(first.total).toBe(1);

    fs.writeFileSync(catalogFile, JSON.stringify([entry('a', 'Alpha Press'), entry('b', 'Beta Row')]), 'utf8');
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(catalogFile, future, future);
    const second = toolPayload(await callTool(cacheCtx, 'bbh_search_exercises', {}));
    expect(second.total).toBe(2);
    expect(second.items.map((i) => i.name)).toEqual(['Alpha Press', 'Beta Row']);
  });
});

describe('bb-mcp: ошибки данных (без падений)', () => {
  it('без бэкапа data-инструменты → isError с понятным текстом, поиск по каталогу работает', async () => {
    const noBackupCtx = createContext({ backupPath: null, catalogPath: CATALOG_PATH });
    for (const tool of ['bbh_diary_summary', 'bbh_list_workouts', 'bbh_weight_trend', 'bbh_list_measurements']) {
      const res = await callTool(noBackupCtx, tool, {});
      expect(res.error, tool).toBeUndefined();
      expect(res.result.isError, tool).toBe(true);
      expect(res.result.content[0].text, tool).toBe('бэкап не передан (--backup <файл>)');
    }
    const search = toolPayload(await callTool(noBackupCtx, 'bbh_search_exercises', { query: 'squat', limit: 1 }));
    expect(search.total).toBeGreaterThan(0);
  });

  it('файл не найден / битый JSON / не тот schema-version-data → isError', async () => {
    const missing = createContext({ backupPath: path.join(tmpDir, 'nope.json'), catalogPath: CATALOG_PATH });
    const missingRes = await callTool(missing, 'bbh_diary_summary', {});
    expect(missingRes.result.isError).toBe(true);
    expect(missingRes.result.content[0].text).toContain('не удалось прочитать бэкап');

    const broken = writeTempBackup('broken.json', '{"schema": "he.diary.backup", ');
    const brokenRes = await callTool(broken, 'bbh_diary_summary', {});
    expect(brokenRes.result.isError).toBe(true);
    expect(brokenRes.result.content[0].text).toContain('не является корректным JSON');

    const wrongSchema = makeBackup();
    wrongSchema.schema = 'he.other';
    const schemaRes = await callTool(writeTempBackup('wrong-schema.json', wrongSchema), 'bbh_list_workouts', {});
    expect(schemaRes.result.isError).toBe(true);
    expect(schemaRes.result.content[0].text).toContain('schema');

    const wrongVersion = makeBackup();
    wrongVersion.version = 1;
    const versionRes = await callTool(writeTempBackup('wrong-version.json', wrongVersion), 'bbh_weight_trend', {});
    expect(versionRes.result.isError).toBe(true);
    expect(versionRes.result.content[0].text).toContain('version');

    const noData = makeBackup();
    delete noData.data;
    const dataRes = await callTool(writeTempBackup('no-data.json', noData), 'bbh_list_measurements', {});
    expect(dataRes.result.isError).toBe(true);
    expect(dataRes.result.content[0].text).toContain('data');
  });

  it('невалидный каталог → isError у bbh_search_exercises', async () => {
    const badCatalogPath = path.join(tmpDir, 'bad-catalog.json');
    fs.writeFileSync(badCatalogPath, '{"not":"array"}', 'utf8');
    const badCtx = createContext({ backupPath: fixturePath, catalogPath: badCatalogPath });
    const res = await callTool(badCtx, 'bbh_search_exercises', { query: 'bench' });
    expect(res.result.isError).toBe(true);
    expect(res.result.content[0].text).toContain('каталог упражнений');
  });
});

describe('bb-mcp: stdio E2E (spawn)', () => {
  it('initialize → notifications/initialized → tools/list → tools/call', async () => {
    const lines = [
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'vitest', version: '1.0.0' },
        },
      }),
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'bbh_diary_summary', arguments: {} },
      }),
    ];
    const { code, stdout } = await runServer(['--backup', fixturePath], lines);
    expect(code).toBe(0);
    const responses = parseLines(stdout);
    expect(responses).toHaveLength(3);
    expect(responses.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(responses[0].jsonrpc).toBe('2.0');
    expect(responses[0].result.protocolVersion).toBe('2025-06-18');
    expect(responses[0].result.serverInfo).toEqual({ name: 'bbh-mcp', version: '1.0.0' });
    expect(responses[1].result.tools).toHaveLength(5);
    const payload = JSON.parse(responses[2].result.content[0].text);
    expect(payload.workoutsCount).toBe(2);
    expect(payload.lastWeight).toEqual({ date: '2026-11-29', weightKg: 81.5 });
  });

  it('битый JSON в stdin → error -32700, сервер продолжает отвечать', async () => {
    const lines = ['{"jsonrpc":"2.0", "id": 1, "method": ', JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' })];
    const { code, stdout } = await runServer([], lines);
    expect(code).toBe(0);
    const responses = parseLines(stdout);
    expect(responses).toHaveLength(2);
    expect(responses[0].jsonrpc).toBe('2.0');
    expect(responses[0].id).toBeNull();
    expect(responses[0].error.code).toBe(-32700);
    expect(responses[1]).toEqual({ jsonrpc: '2.0', id: 9, result: {} });
  });

  it('строки из чанков stdin; без --backup data-tool → isError', async () => {
    const init = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'vitest', version: '1' } },
    });
    const summary = JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'bbh_diary_summary', arguments: {} },
    });
    const chunks = [init.slice(0, 17), init.slice(17) + '\n' + summary.slice(0, 25), summary.slice(25) + '\n'];
    const { code, stdout } = await runServer([], [], { chunks });
    expect(code).toBe(0);
    const responses = parseLines(stdout);
    expect(responses).toHaveLength(2);
    expect(responses[0].result.protocolVersion).toBe('2025-06-18');
    expect(responses[1].result.isError).toBe(true);
    expect(responses[1].result.content[0].text).toBe('бэкап не передан (--backup <файл>)');
  });

  it('--catalog <path> подменяет дефолтный каталог v2', async () => {
    const smallCatalog = path.join(tmpDir, 'small-catalog-cli.json');
    fs.writeFileSync(
      smallCatalog,
      JSON.stringify([
        {
          id: 'cli-1',
          name: 'Cli Only Squat',
          equipment: 'barbell',
          level: 'beginner',
          mechanic: 'compound',
          primary: ['quadriceps'],
          secondary: ['glutes'],
        },
      ]),
      'utf8',
    );
    const lines = [
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'vitest', version: '1' } },
      }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'bbh_search_exercises', arguments: {} },
      }),
    ];
    const { code, stdout } = await runServer(['--catalog', smallCatalog], lines);
    expect(code).toBe(0);
    const responses = parseLines(stdout);
    expect(responses).toHaveLength(2);
    expect(responses[0].result.protocolVersion).toBe('2025-06-18');
    const payload = JSON.parse(responses[1].result.content[0].text);
    expect(payload.total).toBe(1);
    expect(payload.items.map((i) => i.name)).toEqual(['Cli Only Squat']);
  });
});
