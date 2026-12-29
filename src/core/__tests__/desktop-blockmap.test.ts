// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const blockmap = require('../../../desktop/blockmap.cjs');

const tempDirs: string[] = [];
async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'he-blockmap-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

function validData() {
  return {
    version: '2',
    files: [
      {
        name: 'HealthEngine-Setup-3.0.55-windows-x64.exe',
        offset: 0,
        sizes: [4, 8],
        checksums: ['cs-1', 'cs-2'],
      },
    ],
  };
}

const expectedBlocks = [
  { index: 0, offset: 0, size: 4, checksum: 'cs-1' },
  { index: 1, offset: 4, size: 8, checksum: 'cs-2' },
];

function mapOf(
  blocks: Array<{ offset: number; size: number; checksum: string }>,
  totalSize = blocks.reduce((max, block) => Math.max(max, block.offset + block.size), 0),
) {
  return {
    version: '2',
    blocks: blocks.map((block, index) => ({ index, ...block })),
    totalSize,
  };
}

describe('desktop/blockmap: parseBlockmap', () => {
  it('разбирает plain JSON (строка и Buffer) и gzip, сортирует блоки и считает totalSize', () => {
    const json = JSON.stringify(validData());
    const fromString = blockmap.parseBlockmap(json);
    expect(fromString).toEqual({ version: '2', blocks: expectedBlocks, totalSize: 12 });
    expect(blockmap.parseBlockmap(Buffer.from(json, 'utf8'))).toEqual(fromString);
    expect(blockmap.parseBlockmap(zlib.gzipSync(Buffer.from(json, 'utf8')))).toEqual(fromString);
    expect(blockmap.parseBlockmap(`\uFEFF${json}`)).toEqual(fromString);
  });

  it('поддерживает offset, несколько files, сортировку по offset и версию 1', () => {
    const data = {
      version: '2',
      files: [
        { name: 'b', offset: 8, sizes: [4], checksums: ['b1'] },
        { name: 'a', offset: 0, sizes: [8], checksums: ['a1'] },
      ],
    };
    const parsed = blockmap.parseBlockmap(JSON.stringify(data));
    expect(parsed.blocks).toEqual([
      { index: 0, offset: 0, size: 8, checksum: 'a1' },
      { index: 1, offset: 8, size: 4, checksum: 'b1' },
    ]);
    expect(parsed.totalSize).toBe(12);

    const offsetMap = blockmap.parseBlockmap(
      JSON.stringify({ version: '2', files: [{ offset: 10, sizes: [5, 7], checksums: ['x', 'y'] }] }),
    );
    expect(offsetMap.blocks).toEqual([
      { index: 0, offset: 10, size: 5, checksum: 'x' },
      { index: 1, offset: 15, size: 7, checksum: 'y' },
    ]);
    expect(offsetMap.totalSize).toBe(22);

    const v1 = blockmap.parseBlockmap(JSON.stringify({ ...validData(), version: '1' }));
    expect(v1.version).toBe('1');
    expect(v1.blocks).toEqual(expectedBlocks);
  });

  it('допускает ровно 4 ГиБ и 128-символьную контрольную сумму', () => {
    const max = blockmap.parseBlockmap(
      JSON.stringify({
        version: '2',
        files: [{ offset: 0, sizes: [blockmap.MAX_TOTAL_BYTES], checksums: ['a'.repeat(128)] }],
      }),
    );
    expect(max.totalSize).toBe(blockmap.MAX_TOTAL_BYTES);
    expect(max.blocks[0].checksum).toHaveLength(128);
  });

  it('отклоняет некорректный ввод, версию, files, размеры и контрольные суммы', () => {
    const badInputs: any[] = [
      null,
      undefined,
      123,
      Buffer.alloc(0),
      '',
      'not json',
      '[]',
      'null',
      Buffer.from([0x1f, 0x8b, 0x00]),
      JSON.stringify({ version: '3', files: validData().files }),
      JSON.stringify({ version: 2, files: validData().files }),
      JSON.stringify({ version: '2' }),
      JSON.stringify({ version: '2', files: [] }),
      JSON.stringify({ version: '2', files: [null] }),
    ];
    for (const input of badInputs) {
      expect(() => blockmap.parseBlockmap(input)).toThrow();
    }

    const badFiles = [
      { version: '2', files: [{ offset: -1, sizes: [4], checksums: ['a'] }] },
      { version: '2', files: [{ offset: 1.5, sizes: [4], checksums: ['a'] }] },
      { version: '2', files: [{ offset: '0', sizes: [4], checksums: ['a'] }] },
      { version: '2', files: [{ offset: 0, sizes: [], checksums: [] }] },
      { version: '2', files: [{ offset: 0, sizes: [4], checksums: [] }] },
      { version: '2', files: [{ offset: 0, sizes: [4], checksums: ['a', 'b'] }] },
      { version: '2', files: [{ offset: 0, sizes: [0], checksums: ['a'] }] },
      { version: '2', files: [{ offset: 0, sizes: [-4], checksums: ['a'] }] },
      { version: '2', files: [{ offset: 0, sizes: [4.5], checksums: ['a'] }] },
      { version: '2', files: [{ offset: 0, sizes: ['4'], checksums: ['a'] }] },
      { version: '2', files: [{ offset: 0, sizes: [4], checksums: [''] }] },
      { version: '2', files: [{ offset: 0, sizes: [4], checksums: ['   '] }] },
      { version: '2', files: [{ offset: 0, sizes: [4], checksums: ['a'.repeat(129)] }] },
      { version: '2', files: [{ offset: 0, sizes: [4], checksums: [123] }] },
      {
        version: '2',
        files: [
          { offset: 0, sizes: [8], checksums: ['a'] },
          { offset: 4, sizes: [4], checksums: ['b'] },
        ],
      },
      {
        version: '2',
        files: [
          { offset: 0, sizes: [8], checksums: ['a'] },
          { offset: 0, sizes: [4], checksums: ['b'] },
        ],
      },
      {
        version: '2',
        files: [{ offset: 0, sizes: [blockmap.MAX_TOTAL_BYTES + 1], checksums: ['a'] }],
      },
      {
        version: '2',
        files: [{ offset: blockmap.MAX_TOTAL_BYTES, sizes: [1], checksums: ['a'] }],
      },
    ];
    for (const data of badFiles) {
      expect(() => blockmap.parseBlockmap(JSON.stringify(data))).toThrow(/blockmap/i);
    }
  });

  it('отклоняет более 500000 блоков', () => {
    const count = blockmap.MAX_BLOCKS + 1;
    const data = {
      version: '2',
      files: [{ offset: 0, sizes: new Array(count).fill(1), checksums: new Array(count).fill('a') }],
    };
    expect(() => blockmap.parseBlockmap(JSON.stringify(data))).toThrow(/блок/i);
  });
});

describe('desktop/blockmap: planDifferential', () => {
  it('копирует совпавшие блоки, скачивает новые и сливает смежные диапазоны', () => {
    const oldMap = mapOf(
      [
        { offset: 0, size: 100, checksum: 'A' },
        { offset: 100, size: 100, checksum: 'B' },
        { offset: 200, size: 100, checksum: 'C' },
      ],
      300,
    );
    const newMap = mapOf(
      [
        { offset: 0, size: 100, checksum: 'A' },
        { offset: 100, size: 100, checksum: 'X' },
        { offset: 200, size: 100, checksum: 'Y' },
        { offset: 300, size: 100, checksum: 'B' },
        { offset: 400, size: 100, checksum: 'Z' },
        { offset: 500, size: 100, checksum: 'C' },
      ],
      600,
    );
    expect(blockmap.planDifferential(oldMap, newMap)).toEqual({
      actions: [
        { type: 'copy', from: 0, size: 100 },
        { type: 'download', to: 100, size: 100 },
        { type: 'download', to: 200, size: 100 },
        { type: 'copy', from: 100, size: 100 },
        { type: 'download', to: 400, size: 100 },
        { type: 'copy', from: 200, size: 100 },
      ],
      ranges: [
        { start: 100, end: 299 },
        { start: 400, end: 499 },
      ],
      copyBytes: 300,
      downloadBytes: 300,
      totalBytes: 600,
    });
  });

  it('берёт первое вхождение checksum и не переиспользует блок другого размера', () => {
    const oldMap = mapOf(
      [
        { offset: 0, size: 50, checksum: 'D' },
        { offset: 50, size: 50, checksum: 'D' },
        { offset: 100, size: 100, checksum: 'S' },
      ],
      200,
    );
    const newMap = mapOf(
      [
        { offset: 0, size: 50, checksum: 'D' },
        { offset: 50, size: 50, checksum: 'S' },
      ],
      100,
    );
    const plan = blockmap.planDifferential(oldMap, newMap);
    expect(plan.actions).toEqual([
      { type: 'copy', from: 0, size: 50 },
      { type: 'download', to: 50, size: 50 },
    ]);
    expect(plan.ranges).toEqual([{ start: 50, end: 99 }]);
    expect(plan.copyBytes).toBe(50);
    expect(plan.downloadBytes).toBe(50);
    expect(plan.totalBytes).toBe(100);
  });

  it('не сливает несмежные диапазоны (copy между ними и разрыв адресов)', () => {
    const copyBetween = blockmap.planDifferential(
      mapOf([{ offset: 0, size: 10, checksum: 'C' }], 10),
      mapOf(
        [
          { offset: 0, size: 10, checksum: 'N1' },
          { offset: 10, size: 10, checksum: 'C' },
          { offset: 20, size: 10, checksum: 'N2' },
          { offset: 30, size: 10, checksum: 'N3' },
        ],
        40,
      ),
    );
    expect(copyBetween.ranges).toEqual([
      { start: 0, end: 9 },
      { start: 20, end: 39 },
    ]);

    const gap = blockmap.planDifferential(
      mapOf([], 0),
      mapOf(
        [
          { offset: 0, size: 10, checksum: 'N1' },
          { offset: 20, size: 10, checksum: 'N2' },
        ],
        30,
      ),
    );
    expect(gap.ranges).toEqual([
      { start: 0, end: 9 },
      { start: 20, end: 29 },
    ]);
  });

  it('использует totalSize карты или вычисляет по блокам; отклоняет некорректные карты', () => {
    const newMap = { blocks: [{ index: 0, offset: 0, size: 10, checksum: 'A' }] };
    expect(blockmap.planDifferential(mapOf([], 0), newMap).totalBytes).toBe(10);
    expect(() => blockmap.planDifferential(null, newMap)).toThrow();
    expect(() => blockmap.planDifferential(mapOf([], 0), null)).toThrow();
    expect(() => blockmap.planDifferential(mapOf([{ offset: -1, size: 10, checksum: 'A' }]), newMap)).toThrow();
  });
});

describe('desktop/blockmap: applyPlan', () => {
  it('собирает файл из copy и download диапазонов, соблюдая смещения', async () => {
    const dir = await makeTempDir();
    const oldPath = path.join(dir, 'old.bin');
    const destPath = path.join(dir, 'new.bin');
    const oldContent = Buffer.from(Array.from({ length: 200 }, (_, index) => (index * 7 + 3) & 0xff));
    await fs.writeFile(oldPath, oldContent);
    const plan = {
      actions: [
        { type: 'copy', from: 0, size: 20 },
        { type: 'download', to: 20, size: 30 },
        { type: 'copy', from: 50, size: 50 },
        { type: 'download', to: 100, size: 50 },
        { type: 'copy', from: 150, size: 50 },
      ],
      ranges: [
        { start: 20, end: 49 },
        { start: 100, end: 149 },
      ],
      copyBytes: 120,
      downloadBytes: 80,
      totalBytes: 200,
    };
    const calls: Array<[number, number]> = [];
    const fetchRange = vi.fn(async (start: number, end: number) => {
      calls.push([start, end]);
      if (start === 20 && end === 49) return Buffer.alloc(30, 0xaa);
      if (start === 100 && end === 149) return Buffer.alloc(50, 0xbb);
      throw new Error(`unexpected range ${start}-${end}`);
    });

    await blockmap.applyPlan({ oldPath, destPath, plan, fetchRange });

    expect(calls).toEqual([
      [20, 49],
      [100, 149],
    ]);
    const expected = Buffer.concat([
      oldContent.subarray(0, 20),
      Buffer.alloc(30, 0xaa),
      oldContent.subarray(50, 100),
      Buffer.alloc(50, 0xbb),
      oldContent.subarray(150, 200),
    ]);
    expect(await fs.readFile(destPath)).toEqual(expected);
    expect((await fs.stat(destPath)).size).toBe(200);
  });

  it('копирует большие блоки частями (chunked copy) без потерь', async () => {
    const dir = await makeTempDir();
    const oldPath = path.join(dir, 'old-big.bin');
    const destPath = path.join(dir, 'new-big.bin');
    const total = blockmap.COPY_CHUNK_BYTES + 12345;
    const oldContent = Buffer.alloc(total + 100);
    for (let i = 0; i < oldContent.length; i += 1) oldContent[i] = (i * 31 + 7) & 0xff;
    await fs.writeFile(oldPath, oldContent);
    const plan = {
      actions: [{ type: 'copy', from: 100, size: total }],
      ranges: [],
      copyBytes: total,
      downloadBytes: 0,
      totalBytes: total,
    };
    await blockmap.applyPlan({ oldPath, destPath, plan, fetchRange: vi.fn() });
    const destContent = await fs.readFile(destPath);
    expect(destContent.length).toBe(total);
    expect(destContent.equals(oldContent.subarray(100, 100 + total))).toBe(true);
  });

  it('удаляет dest и бросает при неверной длине загруженного диапазона', async () => {
    const dir = await makeTempDir();
    const oldPath = path.join(dir, 'old.bin');
    const destPath = path.join(dir, 'new.bin');
    const oldContent = Buffer.alloc(100, 1);
    await fs.writeFile(oldPath, oldContent);
    const plan = {
      actions: [{ type: 'download', to: 0, size: 10 }],
      ranges: [{ start: 0, end: 9 }],
      copyBytes: 0,
      downloadBytes: 10,
      totalBytes: 10,
    };
    const fetchRange = vi.fn(async () => Buffer.alloc(9, 0xaa));
    await expect(blockmap.applyPlan({ oldPath, destPath, plan, fetchRange })).rejects.toThrow(/Размер/);
    await expect(fs.access(destPath)).rejects.toThrow();
    expect(await fs.readFile(oldPath)).toEqual(oldContent);
  });

  it('удаляет dest и бросает, если fetchRange упал или итоговый размер не совпал', async () => {
    const dir = await makeTempDir();
    const oldPath = path.join(dir, 'old.bin');
    const destPath = path.join(dir, 'new.bin');
    await fs.writeFile(oldPath, Buffer.alloc(100, 2));
    const plan = {
      actions: [{ type: 'download', to: 0, size: 10 }],
      ranges: [{ start: 0, end: 9 }],
      copyBytes: 0,
      downloadBytes: 10,
      totalBytes: 10,
    };

    const failingFetch = vi.fn(async () => {
      throw new Error('range failed');
    });
    await expect(blockmap.applyPlan({ oldPath, destPath, plan, fetchRange: failingFetch })).rejects.toThrow(
      /range failed/,
    );
    await expect(fs.access(destPath)).rejects.toThrow();

    const wrongTotal = { ...plan, totalBytes: 20 };
    const smallFetch = vi.fn(async () => Buffer.alloc(10, 0xcc));
    await expect(blockmap.applyPlan({ oldPath, destPath, plan: wrongTotal, fetchRange: smallFetch })).rejects.toThrow(
      /Размер/,
    );
    await expect(fs.access(destPath)).rejects.toThrow();
  });

  it('удаляет dest и бросает при copy за пределами старого файла', async () => {
    const dir = await makeTempDir();
    const oldPath = path.join(dir, 'old.bin');
    const destPath = path.join(dir, 'new.bin');
    await fs.writeFile(oldPath, Buffer.alloc(10, 3));
    const plan = {
      actions: [{ type: 'copy', from: 5, size: 10 }],
      ranges: [],
      copyBytes: 10,
      downloadBytes: 0,
      totalBytes: 10,
    };
    await expect(blockmap.applyPlan({ oldPath, destPath, plan, fetchRange: vi.fn() })).rejects.toThrow(/старый/i);
    await expect(fs.access(destPath)).rejects.toThrow();
  });

  it('planDifferential: длинные серии изменённых блоков режутся на диапазоны ≤ 8 МиБ', () => {
    const blockSize = 3 * 1024 * 1024;
    const blocks = Array.from({ length: 4 }, (_, i) => ({
      index: i,
      offset: i * blockSize,
      size: blockSize,
      checksum: `h${i}`,
    }));
    const plan = blockmap.planDifferential({ blocks: [], totalSize: 0 }, { blocks, totalSize: 4 * blockSize });
    expect(plan.downloadBytes).toBe(4 * blockSize);
    const sizes = plan.ranges.map((r) => r.end - r.start + 1);
    expect(sizes.length).toBeGreaterThanOrEqual(2);
    for (const size of sizes) expect(size).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(4 * blockSize);
  });
});
