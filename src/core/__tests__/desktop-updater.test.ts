// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import type { AddressInfo } from 'node:net';

const require = createRequire(import.meta.url);
const updater = require('../../../desktop/updater.cjs');

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);
const INSTALLER_55 = 'HealthEngine-Setup-3.0.55-windows-x64.exe';
const CHECKSUM_NAME = 'SHA256SUMS-windows.txt';

function repoBase(tag = 'v3.0.55') {
  return `https://github.com/thodstein/BodyBuildHealth/releases/download/${tag}/`;
}

function installerName(version: string) {
  return `HealthEngine-Setup-${version}-windows-x64.exe`;
}

function makeGhRelease(version: string, overrides: any = {}) {
  const tag = overrides.tag || `v${version}`;
  const base = repoBase(tag);
  const exe = installerName(version);
  const assets = overrides.assets ?? [
    {
      name: exe,
      browser_download_url: `${base}${exe}`,
      size: 123456,
      ...(overrides.digest ? { digest: overrides.digest } : {}),
    },
    ...(overrides.checksum === false
      ? []
      : [{ name: CHECKSUM_NAME, browser_download_url: `${base}${CHECKSUM_NAME}`, size: 128 }]),
  ];
  return {
    tag_name: tag,
    body: overrides.body ?? `Release ${version}`,
    published_at: overrides.publishedAt ?? '2026-12-29T10:00:00Z',
    prerelease: overrides.prerelease ?? false,
    draft: overrides.draft ?? false,
    assets,
  };
}

function sha256Hex(data: Buffer | string) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

const tempDirs: string[] = [];
async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'he-updater-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

async function withServer(handler: http.RequestListener, fn: (ctx: { base: string; port: number }) => Promise<void>) {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn({ base: `http://127.0.0.1:${port}`, port });
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function serveInstaller(content: Buffer) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    if (req.url === `/${INSTALLER_55}`) {
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(content.length),
      });
      res.end(content);
      return;
    }
    res.writeHead(404);
    res.end();
  };
}

describe('desktop/updater: версии', () => {
  it('parseVersion разбирает v-префикс и пробелы, отклоняет мусор', () => {
    expect(updater.parseVersion('v3.0.55 ')).toEqual([3, 0, 55]);
    expect(updater.parseVersion('3.10.2')).toEqual([3, 10, 2]);
    expect(updater.parseVersion('  V1.2  ')).toEqual([1, 2]);
    expect(updater.parseVersion('3')).toEqual([3]);
    expect(updater.parseVersion('3.0.55.1')).toEqual([3, 0, 55, 1]);
    for (const bad of ['', '   ', 'v', 'abc', '3.x.1', '3..1', '3.0.55-beta.1', null, undefined, 123]) {
      expect(updater.parseVersion(bad)).toBeNull();
    }
  });

  it('compareVersions сравнивает численно и добивает нулями', () => {
    expect(updater.compareVersions('3.0.55', '3.0.9')).toBe(1);
    expect(updater.compareVersions('3.0', '3.0.0')).toBe(0);
    expect(updater.compareVersions('2.9.9', '3.0.0')).toBe(-1);
    expect(updater.compareVersions([3, 0], [3, 0, 0])).toBe(0);
    expect(updater.compareVersions('v3.1', '3.0.99')).toBe(1);
  });

  it('isNewerVersion отклоняет невалидные и равные версии', () => {
    expect(updater.isNewerVersion('v3.0.55', '3.0.54')).toBe(true);
    expect(updater.isNewerVersion('3.0.55', '3.0.55')).toBe(false);
    expect(updater.isNewerVersion('3.0.54', '3.0.55')).toBe(false);
    expect(updater.isNewerVersion('3.0.55', '')).toBe(false);
    expect(updater.isNewerVersion('garbage', '3.0.54')).toBe(false);
    expect(updater.isNewerVersion('3.0.55', 'garbage')).toBe(false);
  });
});

describe('desktop/updater: контрольные суммы', () => {
  it('parseChecksums нормализует имена и хэши, игнорирует мусор', () => {
    const text = [
      '# comment',
      '',
      `${SHA_A}  ${INSTALLER_55}`,
      `${SHA_B.toUpperCase()} *HealthEngine-Setup-3.0.56-windows-x64.exe`,
      'not a checksum line',
      `${'c'.repeat(63)}  short.exe`,
      `${'g'.repeat(64)}  badhex.exe`,
    ].join('\r\n');
    expect(updater.parseChecksums(text)).toEqual({
      'healthengine-setup-3.0.55-windows-x64.exe': SHA_A,
      'healthengine-setup-3.0.56-windows-x64.exe': SHA_B,
    });
    expect(updater.parseChecksums('')).toEqual({});
    expect(updater.parseChecksums(null)).toEqual({});
  });

  it('verifyChecksum регистронезависим и требует 64 hex', () => {
    expect(updater.verifyChecksum(SHA_A, SHA_A)).toBe(true);
    expect(updater.verifyChecksum(SHA_A.toUpperCase(), SHA_A)).toBe(true);
    expect(updater.verifyChecksum(SHA_A, SHA_B)).toBe(false);
    expect(updater.verifyChecksum('abc', SHA_A)).toBe(false);
    expect(updater.verifyChecksum(SHA_A, 'z'.repeat(64))).toBe(false);
    expect(updater.verifyChecksum(null, SHA_A)).toBe(false);
  });

  it('sha256File считает потоковый хэш и отклоняет отсутствующий файл', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'blob.bin');
    const content = Buffer.from('installer-bytes-for-hash');
    await fs.writeFile(file, content);
    await expect(updater.sha256File(file)).resolves.toBe(sha256Hex(content));
    await expect(updater.sha256File(path.join(dir, 'missing.bin'))).rejects.toThrow();
  });
});

describe('desktop/updater: allowlist URL', () => {
  const installerUrl = repoBase() + INSTALLER_55;
  const checksumUrl = repoBase() + CHECKSUM_NAME;

  it('константы соответствуют контракту', () => {
    expect(updater.DEFAULT_FEED_URL).toBe(
      'https://api.github.com/repos/thodstein/BodyBuildHealth/releases?per_page=20',
    );
    expect(updater.UPDATE_CHECK_INTERVAL_MS).toBe(6 * 60 * 60 * 1000);
    // Реальный установщик 3.0.54 — ~528 МБ; лимит 1,5 ГиБ с запасом.
    expect(updater.MAX_INSTALLER_BYTES).toBe(1536 * 1024 * 1024);
    expect(updater.INSTALLER_NAME_RE.test(INSTALLER_55)).toBe(true);
    expect(updater.INSTALLER_NAME_RE.test('HealthEngine-Setup-3.0.55.exe')).toBe(false);
    expect(updater.CHECKSUM_ASSET_RE.test(CHECKSUM_NAME)).toBe(true);
  });

  it('validateReleaseFeedUrl разрешает только GitHub-релизы и loopback по флагу', () => {
    expect(updater.validateReleaseFeedUrl(updater.DEFAULT_FEED_URL)).toBe(true);
    expect(updater.validateReleaseFeedUrl('https://api.github.com/repos/thodstein/BodyBuildHealth/releases')).toBe(
      true,
    );
    expect(updater.validateReleaseFeedUrl('https://api.github.com/repos/other/BodyBuildHealth/releases')).toBe(false);
    expect(updater.validateReleaseFeedUrl('https://api.github.com/repos/thodstein/BodyBuildHealth/releases-evil')).toBe(
      false,
    );
    expect(updater.validateReleaseFeedUrl('http://api.github.com/repos/thodstein/BodyBuildHealth/releases')).toBe(
      false,
    );
    expect(
      updater.validateReleaseFeedUrl('https://user:pass@api.github.com/repos/thodstein/BodyBuildHealth/releases'),
    ).toBe(false);
    expect(updater.validateReleaseFeedUrl('http://127.0.0.1:4567/releases')).toBe(false);
    expect(updater.validateReleaseFeedUrl('http://127.0.0.1:4567/releases', { allowLoopback: true })).toBe(true);
    expect(updater.validateReleaseFeedUrl('http://localhost:4567/feed', { allowLoopback: true })).toBe(true);
    expect(updater.validateReleaseFeedUrl('http://localhost.evil.com:4567/feed', { allowLoopback: true })).toBe(false);
    expect(updater.validateReleaseFeedUrl('http://example.com/feed', { allowLoopback: true })).toBe(false);
  });

  it('isAllowedInstallerUrl принимает только установщик из release download', () => {
    expect(updater.isAllowedInstallerUrl(installerUrl)).toBe(true);
    expect(
      updater.isAllowedInstallerUrl(
        `https://github.com/other/BodyBuildHealth/releases/download/v3.0.55/${INSTALLER_55}`,
      ),
    ).toBe(false);
    expect(
      updater.isAllowedInstallerUrl(`https://github.com/thodstein/Other/releases/download/v3.0.55/${INSTALLER_55}`),
    ).toBe(false);
    expect(
      updater.isAllowedInstallerUrl(`https://example.com/thodstein/BodyBuildHealth${installerUrl.slice(18)}`),
    ).toBe(false);
    expect(
      updater.isAllowedInstallerUrl(
        `http://github.com/thodstein/BodyBuildHealth/releases/download/v3.0.55/${INSTALLER_55}`,
      ),
    ).toBe(false);
    expect(updater.isAllowedInstallerUrl(repoBase() + 'HealthEngine-Setup-3.0.55.exe')).toBe(false);
    expect(updater.isAllowedInstallerUrl(repoBase() + 'HealthEngine-Setup-3.0.55-windows-x64.msi')).toBe(false);
    expect(updater.isAllowedInstallerUrl(repoBase() + 'evil.exe')).toBe(false);
    expect(
      updater.isAllowedInstallerUrl(
        `https://github.com/thodstein/BodyBuildHealth/releases/download/../evil/${INSTALLER_55}`,
      ),
    ).toBe(false);
    expect(
      updater.isAllowedInstallerUrl(
        `https://github.com/thodstein/BodyBuildHealth/releases/download/%2e%2e/${INSTALLER_55}`,
      ),
    ).toBe(false);
    expect(
      updater.isAllowedInstallerUrl(
        `https://github.com/thodstein/BodyBuildHealth/releases/download/v3.0.55/..%2f${INSTALLER_55}`,
      ),
    ).toBe(false);
    expect(
      updater.isAllowedInstallerUrl(
        `https://user:pass@github.com/thodstein/BodyBuildHealth/releases/download/v3.0.55/${INSTALLER_55}`,
      ),
    ).toBe(false);
    expect(updater.isAllowedInstallerUrl(`http://127.0.0.1:9999/${INSTALLER_55}`)).toBe(false);
    expect(updater.isAllowedInstallerUrl(`http://127.0.0.1:9999/${INSTALLER_55}`, { allowLoopback: true })).toBe(true);
    expect(updater.isAllowedInstallerUrl(`http://localhost:9999/${INSTALLER_55}`, { allowLoopback: true })).toBe(true);
    expect(updater.isAllowedInstallerUrl(`https://evil.com/${INSTALLER_55}`, { allowLoopback: true })).toBe(false);
  });

  it('isAllowedChecksumUrl проверяет SHA256SUMS-windows.txt', () => {
    expect(updater.isAllowedChecksumUrl(checksumUrl)).toBe(true);
    expect(updater.isAllowedChecksumUrl(repoBase() + 'SHA256SUMS.txt')).toBe(false);
    expect(updater.isAllowedChecksumUrl(repoBase() + INSTALLER_55)).toBe(false);
    expect(updater.isAllowedChecksumUrl('https://example.com/' + CHECKSUM_NAME)).toBe(false);
    expect(updater.isAllowedChecksumUrl(`http://127.0.0.1:9999/${CHECKSUM_NAME}`)).toBe(false);
    expect(updater.isAllowedChecksumUrl(`http://127.0.0.1:9999/${CHECKSUM_NAME}`, { allowLoopback: true })).toBe(true);
    expect(updater.isAllowedChecksumUrl(`http://localhost:9999/${CHECKSUM_NAME}`, { allowLoopback: true })).toBe(true);
  });

  it('isAllowedBlockmapUrl принимает только blockmap того же установщика и loopback по флагу', () => {
    const blockmapUrl = `${repoBase()}${INSTALLER_55}.blockmap`;
    expect(updater.BLOCKMAP_NAME_RE.test(`${INSTALLER_55}.blockmap`)).toBe(true);
    expect(updater.isAllowedBlockmapUrl(blockmapUrl)).toBe(true);
    expect(updater.isAllowedBlockmapUrl(`${repoBase()}HealthEngine-Setup-3.0.54-windows-x64.exe.blockmap`)).toBe(true);
    expect(updater.isAllowedBlockmapUrl(repoBase() + INSTALLER_55)).toBe(false);
    expect(updater.isAllowedBlockmapUrl(repoBase() + 'SHA256SUMS-windows.txt')).toBe(false);
    expect(updater.isAllowedBlockmapUrl(repoBase() + 'evil.blockmap')).toBe(false);
    expect(updater.isAllowedBlockmapUrl(repoBase() + `${INSTALLER_55}.blockmap.exe`)).toBe(false);
    expect(updater.isAllowedBlockmapUrl(`${repoBase()}HealthEngine-Setup-3.0.55.exe.blockmap`)).toBe(false);
    expect(updater.isAllowedBlockmapUrl(`${repoBase()}${INSTALLER_55}.blockmap/extra`)).toBe(false);
    expect(
      updater.isAllowedBlockmapUrl(
        `https://github.com/other/BodyBuildHealth/releases/download/v3.0.55/${INSTALLER_55}.blockmap`,
      ),
    ).toBe(false);
    expect(updater.isAllowedBlockmapUrl(`https://example.com/${INSTALLER_55}.blockmap`, { allowLoopback: true })).toBe(
      false,
    );
    expect(
      updater.isAllowedBlockmapUrl(
        `http://github.com/thodstein/BodyBuildHealth/releases/download/v3.0.55/${INSTALLER_55}.blockmap`,
      ),
    ).toBe(false);
    expect(
      updater.isAllowedBlockmapUrl(
        `https://user:pass@github.com/thodstein/BodyBuildHealth/releases/download/v3.0.55/${INSTALLER_55}.blockmap`,
      ),
    ).toBe(false);
    expect(updater.isAllowedBlockmapUrl(`http://127.0.0.1:9999/${INSTALLER_55}.blockmap`)).toBe(false);
    expect(
      updater.isAllowedBlockmapUrl(`http://127.0.0.1:9999/${INSTALLER_55}.blockmap`, { allowLoopback: true }),
    ).toBe(true);
    expect(
      updater.isAllowedBlockmapUrl(`http://localhost:9999/${INSTALLER_55}.blockmap`, { allowLoopback: true }),
    ).toBe(true);
  });

  it('isAllowedDownloadFinalUrl разрешает GitHub/CDN хосты и loopback по флагу', () => {
    expect(updater.isAllowedDownloadFinalUrl(installerUrl)).toBe(true);
    expect(
      updater.isAllowedDownloadFinalUrl(
        'https://objects.githubusercontent.com/github-production-release-asset-2e65be/123/456?X-Amz-Signature=x',
      ),
    ).toBe(true);
    expect(updater.isAllowedDownloadFinalUrl('https://release-assets.githubusercontent.com/any/path')).toBe(true);
    expect(
      updater.isAllowedDownloadFinalUrl('https://github.com/other/BodyBuildHealth/releases/download/v1/x.exe'),
    ).toBe(false);
    expect(updater.isAllowedDownloadFinalUrl(`https://evil.com/${INSTALLER_55}`)).toBe(false);
    expect(updater.isAllowedDownloadFinalUrl('https://github.com.evil.com/' + INSTALLER_55)).toBe(false);
    expect(
      updater.isAllowedDownloadFinalUrl('https://notgithubusercontent.com/github-production-release-asset-x'),
    ).toBe(false);
    expect(updater.isAllowedDownloadFinalUrl(`http://github.com/${INSTALLER_55}`)).toBe(false);
    expect(
      updater.isAllowedDownloadFinalUrl(
        `https://user:pass@github.com/thodstein/BodyBuildHealth/releases/download/v3.0.55/${INSTALLER_55}`,
      ),
    ).toBe(false);
    expect(updater.isAllowedDownloadFinalUrl('http://127.0.0.1:9999/file')).toBe(false);
    expect(updater.isAllowedDownloadFinalUrl('http://127.0.0.1:9999/file', { allowLoopback: true })).toBe(true);
    expect(updater.isAllowedDownloadFinalUrl('http://localhost:9999/file', { allowLoopback: true })).toBe(true);
  });
});

describe('desktop/updater: разбор и выбор релиза', () => {
  it('parseReleasePayload разбирает GitHub Release с checksums и digest', () => {
    const rel = updater.parseReleasePayload(makeGhRelease('3.0.55', { digest: `sha256:${SHA_A}` }));
    expect(rel).toEqual({
      version: '3.0.55',
      tag: 'v3.0.55',
      notes: 'Release 3.0.55',
      publishedAt: '2026-12-29T10:00:00Z',
      installer: {
        name: INSTALLER_55,
        url: repoBase() + INSTALLER_55,
        size: 123456,
        digest: `sha256:${SHA_A}`,
      },
      checksums: { name: CHECKSUM_NAME, url: repoBase() + CHECKSUM_NAME },
      blockmap: null,
      sha256: SHA_A,
    });
  });

  it('обрезка notes до 4000 символов и digest в верхнем регистре', () => {
    const rel = updater.parseReleasePayload(
      makeGhRelease('3.0.56', { body: 'x'.repeat(5000), digest: `sha256:${SHA_A.toUpperCase()}` }),
    );
    expect(rel.notes).toHaveLength(4000);
    expect(rel.sha256).toBe(SHA_A);
  });

  it('parseReleasePayload разбирает ungh-like payload', () => {
    const base = repoBase('v3.0.57');
    const exe = installerName('3.0.57');
    const rel = updater.parseReleasePayload({
      release: {
        tag: 'v3.0.57',
        markdown: 'ungh notes',
        publishedAt: '2026-12-30T00:00:00Z',
        assets: [
          { name: exe, downloadUrl: `${base}${exe}` },
          { name: CHECKSUM_NAME, downloadUrl: `${base}${CHECKSUM_NAME}` },
        ],
      },
    });
    expect(rel).toMatchObject({
      version: '3.0.57',
      tag: 'v3.0.57',
      notes: 'ungh notes',
      publishedAt: '2026-12-30T00:00:00Z',
      installer: { name: exe, url: `${base}${exe}`, size: null, digest: null },
      checksums: { name: CHECKSUM_NAME, url: `${base}${CHECKSUM_NAME}` },
      sha256: null,
    });
  });

  it('parseReleasePayload разбирает плоские фикстуры (assets и installerUrl)', () => {
    const withAssets = updater.parseReleasePayload({
      version: '3.0.58',
      notes: 'flat assets',
      publishedAt: '2026-12-31T00:00:00Z',
      assets: [
        {
          name: installerName('3.0.58'),
          browser_download_url: repoBase('v3.0.58') + installerName('3.0.58'),
        },
      ],
    });
    expect(withAssets).toMatchObject({
      version: '3.0.58',
      tag: '3.0.58',
      notes: 'flat assets',
      publishedAt: '2026-12-31T00:00:00Z',
      checksums: null,
      sha256: null,
    });

    const flat = updater.parseReleasePayload({
      version: 'v3.0.59',
      notes: 'flat url',
      publishedAt: '2027-01-01T00:00:00Z',
      installerUrl: repoBase('v3.0.59') + installerName('3.0.59'),
      sha256: SHA_B,
    });
    expect(flat).toMatchObject({
      version: '3.0.59',
      tag: 'v3.0.59',
      notes: 'flat url',
      publishedAt: '2027-01-01T00:00:00Z',
      installer: { name: installerName('3.0.59'), url: repoBase('v3.0.59') + installerName('3.0.59') },
      checksums: null,
      sha256: SHA_B,
    });
  });

  it('parseReleasePayload возвращает null на недопустимый установщик/URL/вход', () => {
    expect(updater.parseReleasePayload(null)).toBeNull();
    expect(updater.parseReleasePayload([])).toBeNull();
    expect(
      updater.parseReleasePayload({
        version: '3.0.60',
        installerUrl: `${repoBase('v3.0.60')}evil.exe`,
      }),
    ).toBeNull();
    expect(
      updater.parseReleasePayload({
        version: '3.0.60',
        installerUrl: `${repoBase('v3.0.60')}${installerName('3.0.60')}`,
        installerName: 'bad.exe',
      }),
    ).toBeNull();
    expect(
      updater.parseReleasePayload({
        version: '3.0.60',
        installerUrl: `https://evil.com/${installerName('3.0.60')}`,
      }),
    ).toBeNull();
    expect(
      updater.parseReleasePayload(
        makeGhRelease('3.0.60', {
          assets: [
            {
              name: installerName('3.0.60'),
              browser_download_url: `https://evil.com/${installerName('3.0.60')}`,
            },
          ],
        }),
      ),
    ).toBeNull();
    expect(
      updater.parseReleasePayload({
        version: 'garbage',
        installerUrl: `${repoBase('v3.0.60')}${installerName('3.0.60')}`,
      }),
    ).toBeNull();
  });

  it('loopback-ассеты принимаются только с allowLoopback (локальный e2e-фид)', () => {
    const base = 'http://127.0.0.1:4567';
    const payload = [
      {
        tag_name: 'v9.9.9',
        body: 'Smoke update fixture',
        published_at: '2026-12-29T00:00:00Z',
        prerelease: false,
        draft: false,
        assets: [
          {
            name: 'HealthEngine-Setup-9.9.9-windows-x64.exe',
            size: 36,
            digest: `sha256:${SHA_A}`,
            browser_download_url: `${base}/HealthEngine-Setup-9.9.9-windows-x64.exe`,
          },
          {
            name: CHECKSUM_NAME,
            size: 120,
            browser_download_url: `${base}/${CHECKSUM_NAME}`,
          },
        ],
      },
    ];
    expect(updater.selectUpdateRelease(payload, '3.0.55')).toBeNull();
    const release = updater.selectUpdateRelease(payload, '3.0.55', { allowLoopback: true });
    expect(release).toMatchObject({
      version: '9.9.9',
      installer: {
        name: 'HealthEngine-Setup-9.9.9-windows-x64.exe',
        url: `${base}/HealthEngine-Setup-9.9.9-windows-x64.exe`,
      },
      checksums: { name: CHECKSUM_NAME, url: `${base}/${CHECKSUM_NAME}` },
      sha256: SHA_A,
    });
    expect(updater.pickInstallerAsset(payload[0].assets)).toBeNull();
    expect(updater.pickInstallerAsset(payload[0].assets, { allowLoopback: true })).toMatchObject({
      name: 'HealthEngine-Setup-9.9.9-windows-x64.exe',
    });
    expect(updater.pickChecksumAsset(payload[0].assets)).toBeNull();
    expect(updater.pickChecksumAsset(payload[0].assets, { allowLoopback: true })).toEqual({
      name: CHECKSUM_NAME,
      url: `${base}/${CHECKSUM_NAME}`,
    });
  });

  it('blockmap asset выбирается для того же установщика и проверяется allowlist', () => {
    const exe = installerName('3.0.55');
    const blockmapName = `${exe}.blockmap`;
    const base = repoBase('v3.0.55');
    const withBlockmap = makeGhRelease('3.0.55', {
      assets: [
        { name: exe, browser_download_url: `${base}${exe}`, size: 100 },
        { name: blockmapName, browser_download_url: `${base}${blockmapName}`, size: 555 },
        { name: CHECKSUM_NAME, browser_download_url: `${base}${CHECKSUM_NAME}`, size: 128 },
      ],
    });
    const rel = updater.parseReleasePayload(withBlockmap);
    expect(rel.blockmap).toEqual({ name: blockmapName, url: `${base}${blockmapName}`, size: 555 });
    expect(updater.selectUpdateRelease(withBlockmap, '3.0.54')).toMatchObject({
      version: '3.0.55',
      blockmap: { name: blockmapName, url: `${base}${blockmapName}`, size: 555 },
    });

    const withoutSize = updater.parseReleasePayload(
      makeGhRelease('3.0.55', {
        assets: [
          { name: exe, browser_download_url: `${base}${exe}` },
          { name: blockmapName, browser_download_url: `${base}${blockmapName}` },
        ],
      }),
    );
    expect(withoutSize.blockmap).toEqual({ name: blockmapName, url: `${base}${blockmapName}`, size: null });

    const noBlockmap = updater.parseReleasePayload(makeGhRelease('3.0.55'));
    expect(noBlockmap.blockmap).toBeNull();

    const wrongName = updater.parseReleasePayload(
      makeGhRelease('3.0.55', {
        assets: [
          { name: exe, browser_download_url: `${base}${exe}` },
          {
            name: 'HealthEngine-Setup-3.0.54-windows-x64.exe.blockmap',
            browser_download_url: `${base}HealthEngine-Setup-3.0.54-windows-x64.exe.blockmap`,
          },
        ],
      }),
    );
    expect(wrongName.blockmap).toBeNull();

    const foreignUrl = updater.parseReleasePayload(
      makeGhRelease('3.0.55', {
        assets: [
          { name: exe, browser_download_url: `${base}${exe}` },
          { name: blockmapName, browser_download_url: `https://evil.example/${blockmapName}` },
        ],
      }),
    );
    expect(foreignUrl.blockmap).toBeNull();

    expect(
      updater.pickBlockmapAsset(
        [{ name: blockmapName, browser_download_url: `http://127.0.0.1:4567/${blockmapName}`, size: 7 }],
        exe,
      ),
    ).toBeNull();
    expect(
      updater.pickBlockmapAsset(
        [{ name: blockmapName, browser_download_url: `http://127.0.0.1:4567/${blockmapName}`, size: 7 }],
        exe,
        { allowLoopback: true },
      ),
    ).toEqual({ name: blockmapName, url: `http://127.0.0.1:4567/${blockmapName}`, size: 7 });

    const loopbackBlockmap = makeGhRelease('3.0.55', {
      assets: [
        { name: exe, browser_download_url: `${base}${exe}` },
        { name: blockmapName, browser_download_url: `http://127.0.0.1:4567/${blockmapName}` },
      ],
    });
    expect(updater.parseReleasePayload(loopbackBlockmap).blockmap).toBeNull();
    expect(updater.parseReleasePayload(loopbackBlockmap, { allowLoopback: true }).blockmap).toEqual({
      name: blockmapName,
      url: `http://127.0.0.1:4567/${blockmapName}`,
      size: null,
    });
  });

  it('checksum asset необязателен; sha256 берётся из digest или null', () => {
    const noChecksum = updater.parseReleasePayload(
      makeGhRelease('3.0.61', { checksum: false, digest: `sha256:${SHA_A}` }),
    );
    expect(noChecksum.checksums).toBeNull();
    expect(noChecksum.sha256).toBe(SHA_A);

    const noHash = updater.parseReleasePayload(makeGhRelease('3.0.62', { checksum: false }));
    expect(noHash.checksums).toBeNull();
    expect(noHash.sha256).toBeNull();

    const badSha = updater.parseReleasePayload({
      version: '3.0.63',
      installerUrl: repoBase('v3.0.63') + installerName('3.0.63'),
      sha256: 'not-hex',
    });
    expect(badSha.sha256).toBeNull();
  });

  it('pickInstallerAsset/pickChecksumAsset фильтруют имена и https', () => {
    expect(updater.pickInstallerAsset(null)).toBeNull();
    expect(updater.pickInstallerAsset([])).toBeNull();
    expect(
      updater.pickInstallerAsset([
        { name: 'evil.exe', browser_download_url: `${repoBase()}evil.exe` },
        { name: INSTALLER_55, browser_download_url: `http://github.com/x/${INSTALLER_55}` },
      ]),
    ).toBeNull();
    const picked = updater.pickInstallerAsset([
      { name: 'evil.exe', browser_download_url: `${repoBase()}evil.exe` },
      { name: INSTALLER_55, browser_download_url: repoBase() + INSTALLER_55, size: 10, digest: `sha256:${SHA_A}` },
    ]);
    expect(picked).toEqual({
      name: INSTALLER_55,
      url: repoBase() + INSTALLER_55,
      size: 10,
      digest: `sha256:${SHA_A}`,
    });
    expect(
      updater.pickChecksumAsset([
        { name: 'other.txt', browser_download_url: repoBase() + 'other.txt' },
        { name: CHECKSUM_NAME, browser_download_url: repoBase() + CHECKSUM_NAME },
      ]),
    ).toEqual({ name: CHECKSUM_NAME, url: repoBase() + CHECKSUM_NAME });
    expect(updater.pickChecksumAsset([{ name: CHECKSUM_NAME, browser_download_url: 'http://x/y' }])).toBeNull();
  });

  it('selectUpdateRelease выбирает новейший стабильный релиз с установщиком', () => {
    const list = [
      makeGhRelease('3.0.50'),
      makeGhRelease('3.0.55'),
      makeGhRelease('3.0.54'),
      makeGhRelease('9.9.9', { prerelease: true }),
      makeGhRelease('9.9.8', { draft: true }),
      makeGhRelease('9.9.7', {
        assets: [{ name: CHECKSUM_NAME, browser_download_url: repoBase('v9.9.7') + CHECKSUM_NAME }],
      }),
      makeGhRelease('3.0.30'),
    ];
    const picked = updater.selectUpdateRelease(list, '3.0.54');
    expect(picked).toMatchObject({ version: '3.0.55', tag: 'v3.0.55' });
    expect(updater.selectUpdateRelease(list, '3.0.55')).toBeNull();
    expect(updater.selectUpdateRelease(list, '3.1.0')).toBeNull();
    expect(updater.selectUpdateRelease([], '3.0.54')).toBeNull();
    expect(updater.selectUpdateRelease(null, '3.0.54')).toBeNull();
  });

  it('selectUpdateRelease принимает одиночный payload и отбрасывает prerelease/draft', () => {
    expect(updater.selectUpdateRelease(makeGhRelease('3.0.55'), '3.0.54')).toMatchObject({ version: '3.0.55' });
    expect(updater.selectUpdateRelease(makeGhRelease('3.0.55'), '3.0.55')).toBeNull();
    expect(updater.selectUpdateRelease(makeGhRelease('3.0.55', { prerelease: true }), '3.0.54')).toBeNull();
    expect(updater.selectUpdateRelease(makeGhRelease('3.0.55', { draft: true }), '3.0.54')).toBeNull();
    expect(
      updater.selectUpdateRelease({ release: { tag: 'v3.0.56', markdown: 'note', assets: [] } }, '3.0.55'),
    ).toBeNull();
    expect(
      updater.selectUpdateRelease(
        {
          version: '3.0.65',
          installerUrl: repoBase('v3.0.65') + installerName('3.0.65'),
          sha256: SHA_A,
        },
        '3.0.55',
      ),
    ).toMatchObject({ version: '3.0.65', sha256: SHA_A });
  });

  it('selectUpdateRelease при равной версии предпочитает релиз с checksums/sha256', () => {
    const exe = installerName('3.0.66');
    const noExtras = makeGhRelease('3.0.66', {
      checksum: false,
      assets: [{ name: exe, browser_download_url: repoBase('v3.0.66') + exe }],
    });
    const withSha = {
      version: '3.0.66',
      installerUrl: repoBase('v3.0.66') + exe,
      sha256: SHA_A,
    };
    expect(updater.selectUpdateRelease([noExtras, withSha], '3.0.65').sha256).toBe(SHA_A);
    expect(updater.selectUpdateRelease([withSha, makeGhRelease('3.0.66')], '3.0.65').checksums).toEqual({
      name: CHECKSUM_NAME,
      url: repoBase('v3.0.66') + CHECKSUM_NAME,
    });
  });

  it('бета-канал: stable пропускает prerelease, beta выбирает prerelease с установщиком', () => {
    const list = [
      makeGhRelease('3.0.54'),
      makeGhRelease('3.0.55'),
      makeGhRelease('3.0.56', { prerelease: true }),
      makeGhRelease('3.0.57', { draft: true }),
    ];
    // Без параметра и с includePrerelease:false — поведение stable как раньше.
    expect(updater.selectUpdateRelease(list, '3.0.54')).toMatchObject({ version: '3.0.55' });
    expect(updater.selectUpdateRelease(list, '3.0.54', { includePrerelease: false })).toMatchObject({
      version: '3.0.55',
    });
    // beta (includePrerelease:true): prerelease 3.0.56 новее stable и не draft.
    const beta = updater.selectUpdateRelease(list, '3.0.54', { includePrerelease: true });
    expect(beta).toMatchObject({
      version: '3.0.56',
      tag: 'v3.0.56',
      installer: { name: installerName('3.0.56'), url: repoBase('v3.0.56') + installerName('3.0.56') },
      checksums: { name: CHECKSUM_NAME, url: repoBase('v3.0.56') + CHECKSUM_NAME },
    });
    // draft 3.0.57 отбрасывается и в beta; уже установленный prerelease не предлагается.
    expect(updater.selectUpdateRelease(list, '3.0.56', { includePrerelease: true })).toBeNull();
    expect(updater.selectUpdateRelease(list, '3.0.57', { includePrerelease: true })).toBeNull();
    // SHA-256/digest не ослабляются: выбранный prerelease сохраняет их как есть.
    const withDigest = makeGhRelease('3.0.58', { prerelease: true, digest: `sha256:${SHA_A}` });
    expect(
      updater.selectUpdateRelease([makeGhRelease('3.0.55'), withDigest], '3.0.54', { includePrerelease: true }),
    ).toMatchObject({
      version: '3.0.58',
      sha256: SHA_A,
    });
  });

  it('бета-канал: beta без prerelease → stable, prerelease без ассетов пропускается', () => {
    const stableOnly = [makeGhRelease('3.0.54'), makeGhRelease('3.0.55'), makeGhRelease('3.0.60', { draft: true })];
    expect(updater.selectUpdateRelease(stableOnly, '3.0.54', { includePrerelease: true })).toMatchObject({
      version: '3.0.55',
    });

    const exe58 = installerName('3.0.58');
    const noAssetsPrerelease = makeGhRelease('3.0.59', { prerelease: true, assets: [] });
    const checksumOnlyPrerelease = makeGhRelease('3.0.58', {
      prerelease: true,
      assets: [{ name: CHECKSUM_NAME, browser_download_url: repoBase('v3.0.58') + CHECKSUM_NAME }],
    });
    const badUrlPrerelease = makeGhRelease('3.0.58', {
      prerelease: true,
      assets: [{ name: exe58, browser_download_url: `https://evil.example/${exe58}` }],
    });
    const validPrerelease = makeGhRelease('3.0.56', { prerelease: true });
    const stable = makeGhRelease('3.0.55');

    // Нет валидного prerelease с установщиком → берётся stable (не 3.0.58/3.0.59).
    expect(
      updater.selectUpdateRelease([stable, noAssetsPrerelease, checksumOnlyPrerelease, badUrlPrerelease], '3.0.54', {
        includePrerelease: true,
      }),
    ).toMatchObject({ version: '3.0.55' });
    // Валидный prerelease 3.0.56 побеждает stable 3.0.55.
    expect(
      updater.selectUpdateRelease([stable, noAssetsPrerelease, validPrerelease], '3.0.54', {
        includePrerelease: true,
      }),
    ).toMatchObject({ version: '3.0.56' });
    // draft с флагом prerelease игнорируется всегда.
    const draftPrerelease = makeGhRelease('3.0.61', { prerelease: true, draft: true });
    expect(updater.selectUpdateRelease([stable, draftPrerelease], '3.0.54', { includePrerelease: true })).toMatchObject(
      { version: '3.0.55' },
    );
    // Вложенный payload: prerelease допускается только в beta, draft — никогда.
    const nestedPrerelease = {
      release: {
        tag: 'v3.0.57',
        draft: false,
        prerelease: true,
        assets: [
          { name: installerName('3.0.57'), browser_download_url: repoBase('v3.0.57') + installerName('3.0.57') },
        ],
      },
    };
    const nestedDraft = {
      release: {
        tag: 'v3.0.62',
        draft: true,
        prerelease: false,
        assets: [
          { name: installerName('3.0.62'), browser_download_url: repoBase('v3.0.62') + installerName('3.0.62') },
        ],
      },
    };
    expect(updater.selectUpdateRelease([stable, nestedPrerelease], '3.0.54')).toMatchObject({ version: '3.0.55' });
    expect(
      updater.selectUpdateRelease([stable, nestedPrerelease, nestedDraft], '3.0.54', { includePrerelease: true }),
    ).toMatchObject({ version: '3.0.57' });
  });
});

describe('desktop/updater: загрузка установщика (локальный HTTP)', () => {
  const content = Buffer.from('fake-installer-binary-'.repeat(64));
  const contentHash = sha256Hex(content);

  it('скачивает, отдаёт прогресс до 1 и не оставляет .part', async () => {
    await withServer(serveInstaller(content), async ({ base }) => {
      const dir = await makeTempDir();
      const dest = path.join(dir, INSTALLER_55);
      const progress: any[] = [];
      const result = await updater.downloadInstaller({
        url: `${base}/${INSTALLER_55}`,
        destPath: dest,
        expectedSha256: contentHash,
        expectedSize: content.length,
        allowLoopback: true,
        onProgress: (p: any) => progress.push(p),
      });
      expect(result).toEqual({
        ok: true,
        filePath: dest,
        bytes: content.length,
        sha256: contentHash,
        differential: false,
      });
      expect(await fs.readFile(dest)).toEqual(content);
      await expect(fs.access(`${dest}.part`)).rejects.toThrow();
      expect(progress.length).toBeGreaterThan(0);
      expect(progress[progress.length - 1]).toEqual({
        received: content.length,
        total: content.length,
        percent: 1,
      });
      for (const p of progress) {
        expect(p.percent).toBeGreaterThanOrEqual(0);
        expect(p.percent).toBeLessThanOrEqual(1);
      }
    });
  });

  it('несоответствие SHA-256 удаляет .part и dest, возвращает checksum', async () => {
    await withServer(serveInstaller(content), async ({ base }) => {
      const dir = await makeTempDir();
      const dest = path.join(dir, INSTALLER_55);
      await fs.writeFile(dest, 'stale-installer');
      const result = await updater.downloadInstaller({
        url: `${base}/${INSTALLER_55}`,
        destPath: dest,
        expectedSha256: '0'.repeat(64),
        allowLoopback: true,
      });
      expect(result.ok).toBe(false);
      expect(result.errorCode).toBe('checksum');
      expect(result.error).toContain('Контрольная сумма');
      await expect(fs.access(dest)).rejects.toThrow();
      await expect(fs.access(`${dest}.part`)).rejects.toThrow();
      expect(await fs.readdir(dir)).toEqual([]);
    });
  });

  it('отклоняет URL и плохой хэш до сетевого вызова', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('fetch must not be called');
    });
    const dir = await makeTempDir();
    const dest = path.join(dir, INSTALLER_55);

    const badUrl = await updater.downloadInstaller({
      url: `https://evil.example/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: SHA_A,
      fetchImpl,
    });
    expect(badUrl).toMatchObject({ ok: false, errorCode: 'url' });

    const nonLoopback = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: SHA_A,
      fetchImpl,
    });
    expect(nonLoopback).toMatchObject({ ok: false, errorCode: 'url' });

    const badHash = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: 'bad',
      allowLoopback: true,
      fetchImpl,
    });
    expect(badHash).toMatchObject({ ok: false, errorCode: 'checksum' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('следует редиректу на разрешённый loopback URL', async () => {
    await withServer(
      (req, res) => {
        if (req.url === `/${INSTALLER_55}`) {
          res.writeHead(302, { Location: '/cdn/blob.bin' });
          res.end();
          return;
        }
        if (req.url === '/cdn/blob.bin') {
          res.writeHead(200, { 'Content-Length': String(content.length) });
          res.end(content);
          return;
        }
        res.writeHead(404);
        res.end();
      },
      async ({ base }) => {
        const dir = await makeTempDir();
        const dest = path.join(dir, INSTALLER_55);
        const result = await updater.downloadInstaller({
          url: `${base}/${INSTALLER_55}`,
          destPath: dest,
          expectedSha256: contentHash,
          allowLoopback: true,
        });
        expect(result.ok).toBe(true);
        expect(await fs.readFile(dest)).toEqual(content);
      },
    );
  });

  it('отклоняет редирект на недопустимый конечный URL', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(content);
        controller.close();
      },
    });
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      url: 'https://evil.example/blob.bin',
      headers: new Headers({ 'content-length': String(content.length) }),
      body,
    }));
    const dir = await makeTempDir();
    const dest = path.join(dir, INSTALLER_55);
    const result = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: contentHash,
      allowLoopback: true,
      fetchImpl,
    });
    expect(result).toMatchObject({ ok: false, errorCode: 'redirect' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('HTTP 500 -> errorCode http и никаких файлов', async () => {
    await withServer(
      (_req, res) => {
        res.writeHead(500);
        res.end('server error');
      },
      async ({ base }) => {
        const dir = await makeTempDir();
        const dest = path.join(dir, INSTALLER_55);
        const result = await updater.downloadInstaller({
          url: `${base}/${INSTALLER_55}`,
          destPath: dest,
          expectedSha256: SHA_A,
          allowLoopback: true,
        });
        expect(result).toMatchObject({ ok: false, errorCode: 'http' });
        expect(await fs.readdir(dir)).toEqual([]);
      },
    );
  });

  it('too-large по content-length до записи файла', async () => {
    await withServer(serveInstaller(content), async ({ base }) => {
      const dir = await makeTempDir();
      const dest = path.join(dir, INSTALLER_55);
      const result = await updater.downloadInstaller({
        url: `${base}/${INSTALLER_55}`,
        destPath: dest,
        expectedSha256: contentHash,
        allowLoopback: true,
        maxBytes: 16,
      });
      expect(result).toMatchObject({ ok: false, errorCode: 'too-large' });
      expect(await fs.readdir(dir)).toEqual([]);
    });
  });

  it('too-large при потоковой передаче без content-length чистит .part', async () => {
    await withServer(
      (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.write(content.subarray(0, 512));
        res.end(content.subarray(512));
      },
      async ({ base }) => {
        const dir = await makeTempDir();
        const dest = path.join(dir, INSTALLER_55);
        const result = await updater.downloadInstaller({
          url: `${base}/${INSTALLER_55}`,
          destPath: dest,
          expectedSha256: contentHash,
          allowLoopback: true,
          maxBytes: 64,
        });
        expect(result).toMatchObject({ ok: false, errorCode: 'too-large' });
        expect(await fs.readdir(dir)).toEqual([]);
      },
    );
  });

  it('таймаут загрузки — idle-таймаут: медленный поток дольше timeoutMs успешно скачивается', async () => {
    const dir = await makeTempDir();
    const dest = path.join(dir, INSTALLER_55);
    // Запас по времени на загруженной машине: поток идёт дольше timeoutMs
    // (12×50 мс = 600 мс > 400 мс), но пауза между чанками в 8 раз меньше
    // таймаута — idle-таймер обязан сбрасываться на каждом чанке.
    const chunks = Array.from({ length: 12 }, (_, i) => Buffer.from(`slow-${i}-`));
    const content = Buffer.concat(chunks);
    const hash = crypto.createHash('sha256').update(content).digest('hex');
    let index = 0;
    const slowFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      headers: new Headers({ 'content-length': String(content.length) }),
      body: {
        [Symbol.asyncIterator]() {
          return {
            next: async () => {
              if (index >= chunks.length) return { done: true, value: undefined };
              await new Promise((resolve) => setTimeout(resolve, 50));
              return { done: false, value: chunks[index++] };
            },
          };
        },
      },
    }));
    const result = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: hash,
      allowLoopback: true,
      fetchImpl: slowFetch,
      timeoutMs: 400,
    });
    expect(result).toMatchObject({ ok: true, bytes: content.length, sha256: hash });
    expect(await fs.readFile(dest)).toEqual(content);
  });

  it('таймаут и отменённый AbortSignal -> timeout без файлов', async () => {
    const dir = await makeTempDir();
    const dest = path.join(dir, INSTALLER_55);
    const hangingFetch = vi.fn((_url: string, opts: any) => {
      return new Promise((_resolve, reject) => {
        opts.signal.addEventListener('abort', () => {
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      });
    });
    const timedOut = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: SHA_A,
      allowLoopback: true,
      fetchImpl: hangingFetch,
      timeoutMs: 25,
    });
    expect(timedOut).toMatchObject({ ok: false, errorCode: 'timeout' });
    expect(await fs.readdir(dir)).toEqual([]);

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    const unusedFetch = vi.fn();
    const aborted = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: SHA_A,
      allowLoopback: true,
      fetchImpl: unusedFetch,
      signal: alreadyAborted.signal,
    });
    expect(aborted).toMatchObject({ ok: false, errorCode: 'timeout' });
    expect(unusedFetch).not.toHaveBeenCalled();
  });

  it('fetchChecksum парсит SHA256SUMS-windows.txt и обрабатывает ошибки', async () => {
    await withServer(
      (req, res) => {
        if (req.url === `/${CHECKSUM_NAME}`) {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end(`${contentHash}  ${INSTALLER_55}\r\n${SHA_B}  other.exe\n`);
          return;
        }
        res.writeHead(500);
        res.end('error');
      },
      async ({ base }) => {
        const ok = await updater.fetchChecksum({
          url: `${base}/${CHECKSUM_NAME}`,
          fileName: INSTALLER_55,
          allowLoopback: true,
        });
        expect(ok).toEqual({ ok: true, hash: contentHash });

        const absent = await updater.fetchChecksum({
          url: `${base}/${CHECKSUM_NAME}`,
          fileName: 'HealthEngine-Setup-9.9.9-windows-x64.exe',
          allowLoopback: true,
        });
        expect(absent).toEqual({ ok: true, hash: null });

        const httpError = await updater.fetchChecksum({
          url: `${base}/error`,
          fileName: INSTALLER_55,
          allowLoopback: true,
        });
        expect(httpError.ok).toBe(false);
        expect(httpError.error).toBeTruthy();

        const badUrl = await updater.fetchChecksum({
          url: `${base}/${CHECKSUM_NAME}`,
          fileName: INSTALLER_55,
        });
        expect(badUrl.ok).toBe(false);

        const badName = await updater.fetchChecksum({
          url: `${base}/${CHECKSUM_NAME}`,
          fileName: '',
          allowLoopback: true,
        });
        expect(badName.ok).toBe(false);
      },
    );
  });

  it('fetchReleaseFeed читает список, обёртку и одиночный payload', async () => {
    await withServer(
      (req, res) => {
        const host = req.headers.host || '127.0.0.1';
        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/releases') {
          res.writeHead(200);
          res.end(
            JSON.stringify([
              makeGhRelease('3.0.54'),
              {
                version: '3.0.56',
                notes: 'flat feed release',
                installerUrl: `http://${host}/${installerName('3.0.56')}`,
                sha256: SHA_A,
              },
              makeGhRelease('3.0.55'),
            ]),
          );
          return;
        }
        if (req.url === '/wrapped') {
          res.writeHead(200);
          res.end(JSON.stringify({ releases: [makeGhRelease('3.0.57')] }));
          return;
        }
        if (req.url === '/single') {
          res.writeHead(200);
          res.end(
            JSON.stringify({
              version: '3.0.60',
              notes: 'single payload',
              installerUrl: `http://${host}/${installerName('3.0.60')}`,
              checksumUrl: `http://${host}/${CHECKSUM_NAME}`,
            }),
          );
          return;
        }
        if (req.url === '/bad-json') {
          res.writeHead(200);
          res.end('{not json');
          return;
        }
        res.writeHead(500);
        res.end('error');
      },
      async ({ base }) => {
        const list = await updater.fetchReleaseFeed({
          feedUrl: `${base}/releases`,
          currentVersion: '3.0.55',
          allowLoopback: true,
        });
        expect(list.ok).toBe(true);
        expect(list.releasesSeen).toBe(3);
        expect(list.release).toMatchObject({ version: '3.0.56', sha256: SHA_A, checksums: null });

        const wrapped = await updater.fetchReleaseFeed({
          feedUrl: `${base}/wrapped`,
          currentVersion: '3.0.56',
          allowLoopback: true,
        });
        expect(wrapped).toMatchObject({ ok: true, releasesSeen: 1 });
        expect(wrapped.release).toMatchObject({ version: '3.0.57' });

        const single = await updater.fetchReleaseFeed({
          feedUrl: `${base}/single`,
          currentVersion: '3.0.59',
          allowLoopback: true,
        });
        expect(single).toMatchObject({ ok: true, releasesSeen: 1 });
        expect(single.release).toMatchObject({
          version: '3.0.60',
          checksums: { name: CHECKSUM_NAME, url: `${base}/${CHECKSUM_NAME}` },
        });

        const badJson = await updater.fetchReleaseFeed({
          feedUrl: `${base}/bad-json`,
          currentVersion: '3.0.55',
          allowLoopback: true,
        });
        expect(badJson).toMatchObject({ ok: false, errorCode: 'feed' });

        const httpError = await updater.fetchReleaseFeed({
          feedUrl: `${base}/error`,
          currentVersion: '3.0.55',
          allowLoopback: true,
        });
        expect(httpError).toMatchObject({ ok: false, errorCode: 'network' });
      },
    );
  });

  it('fetchReleaseFeed пробрасывает includePrerelease (бета-канал)', async () => {
    await withServer(
      (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/releases') {
          res.writeHead(200);
          res.end(
            JSON.stringify([
              makeGhRelease('3.0.54'),
              makeGhRelease('3.0.55'),
              makeGhRelease('3.0.56', { prerelease: true }),
              makeGhRelease('3.0.57', { draft: true }),
            ]),
          );
          return;
        }
        res.writeHead(404);
        res.end();
      },
      async ({ base }) => {
        const stable = await updater.fetchReleaseFeed({
          feedUrl: `${base}/releases`,
          currentVersion: '3.0.54',
          allowLoopback: true,
        });
        expect(stable).toMatchObject({ ok: true, releasesSeen: 4 });
        expect(stable.release).toMatchObject({ version: '3.0.55' });

        const stableExplicit = await updater.fetchReleaseFeed({
          feedUrl: `${base}/releases`,
          currentVersion: '3.0.54',
          allowLoopback: true,
          includePrerelease: false,
        });
        expect(stableExplicit.release).toMatchObject({ version: '3.0.55' });

        const beta = await updater.fetchReleaseFeed({
          feedUrl: `${base}/releases`,
          currentVersion: '3.0.54',
          allowLoopback: true,
          includePrerelease: true,
        });
        expect(beta).toMatchObject({ ok: true, releasesSeen: 4 });
        expect(beta.release).toMatchObject({
          version: '3.0.56',
          checksums: { name: CHECKSUM_NAME, url: repoBase('v3.0.56') + CHECKSUM_NAME },
        });
      },
    );
  });

  it('fetchReleaseFeed отклоняет недопустимый URL до fetch и обрабатывает сеть/таймаут', async () => {
    const notCalled = vi.fn();
    const badUrl = await updater.fetchReleaseFeed({
      feedUrl: 'https://evil.example/releases',
      currentVersion: '1.0.0',
      fetchImpl: notCalled,
    });
    expect(badUrl).toMatchObject({ ok: false, errorCode: 'feed' });
    expect(notCalled).not.toHaveBeenCalled();

    const offline = await updater.fetchReleaseFeed({
      feedUrl: 'http://127.0.0.1:9/releases',
      currentVersion: '1.0.0',
      allowLoopback: true,
      fetchImpl: vi.fn(async () => {
        throw new Error('offline');
      }),
    });
    expect(offline).toMatchObject({ ok: false, errorCode: 'network' });

    const hanging = vi.fn((_url: string, opts: any) => {
      return new Promise((_resolve, reject) => {
        opts.signal.addEventListener('abort', () => {
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      });
    });
    const timedOut = await updater.fetchReleaseFeed({
      feedUrl: 'http://127.0.0.1:9/releases',
      currentVersion: '1.0.0',
      allowLoopback: true,
      fetchImpl: hanging,
      timeoutMs: 20,
    });
    expect(timedOut).toMatchObject({ ok: false, errorCode: 'network' });
  });
});

describe('desktop/updater: Authenticode', () => {
  function makeFakeChild() {
    const child: any = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = vi.fn(() => true);
    return child;
  }

  function spawnWithPayload(payload: any, code = 0) {
    return vi.fn(() => {
      const child = makeFakeChild();
      process.nextTick(() => {
        if (payload !== undefined) {
          const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
          child.stdout.emit('data', Buffer.from(text));
        }
        child.emit('close', code);
      });
      return child;
    });
  }

  it('mapAuthenticodeStatus преобразует статусы PowerShell', () => {
    expect(updater.mapAuthenticodeStatus('Valid')).toBe('valid');
    expect(updater.mapAuthenticodeStatus('NotSigned')).toBe('unsigned');
    expect(updater.mapAuthenticodeStatus('HashMismatch')).toBe('invalid');
    expect(updater.mapAuthenticodeStatus('NotTrusted')).toBe('invalid');
    expect(updater.mapAuthenticodeStatus('UnknownError')).toBe('unknown');
    expect(updater.mapAuthenticodeStatus('')).toBe('unknown');
    expect(updater.mapAuthenticodeStatus(null)).toBe('unknown');
  });

  it('на не-Windows возвращает unknown и не запускает процесс', async () => {
    const spawnImpl = vi.fn();
    await expect(
      updater.verifyAuthenticode('C:\\HealthEngine-Setup.exe', { platform: 'linux', spawnImpl }),
    ).resolves.toEqual({ status: 'unknown', subject: '' });
    expect(spawnImpl).not.toHaveBeenCalled();
    await expect(
      updater.verifyAuthenticode('C:\\HealthEngine-Setup.exe', { platform: 'darwin', spawnImpl }),
    ).resolves.toEqual({ status: 'unknown', subject: '' });
  });

  it('Valid: передаёт путь отдельным аргументом и парсит JSON', async () => {
    const spawnImpl = spawnWithPayload({ Status: 'Valid', Subject: 'CN=Health Engine, O=BodyBuildHealth' });
    const filePath = 'C:\\Temp Folder\\HealthEngine-Setup-3.0.55-windows-x64.exe';
    const result = await updater.verifyAuthenticode(filePath, {
      platform: 'win32',
      spawnImpl,
      timeoutMs: 500,
    });
    expect(result).toEqual({ status: 'valid', subject: 'CN=Health Engine, O=BodyBuildHealth' });
    expect(spawnImpl).toHaveBeenCalledTimes(1);
    const [command, args, options] = spawnImpl.mock.calls[0];
    expect(command).toBe('powershell.exe');
    expect(options).toEqual({ windowsHide: true });
    expect(args).toContain('-NoProfile');
    expect(args).toContain('-NonInteractive');
    expect(args).toContain('-ExecutionPolicy');
    expect(args).toContain('Bypass');
    const scriptIndex = args.indexOf('-Command');
    expect(scriptIndex).toBeGreaterThanOrEqual(0);
    const script = args[scriptIndex + 1];
    expect(script).toContain('Get-AuthenticodeSignature');
    expect(script).toContain('$args[0]');
    expect(script).not.toContain(filePath);
    expect(args[args.length - 1]).toBe(filePath);
  });

  it('NotSigned и HashMismatch маппятся, ненулевой код -> unknown', async () => {
    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', {
        platform: 'win32',
        spawnImpl: spawnWithPayload({ Status: 'NotSigned', Subject: '' }),
        timeoutMs: 500,
      }),
    ).resolves.toEqual({ status: 'unsigned', subject: '' });

    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', {
        platform: 'win32',
        spawnImpl: spawnWithPayload({ Status: 'HashMismatch', Subject: 'CN=Evil' }),
        timeoutMs: 500,
      }),
    ).resolves.toEqual({ status: 'invalid', subject: 'CN=Evil' });

    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', {
        platform: 'win32',
        spawnImpl: spawnWithPayload({ Status: 'Valid', Subject: 'CN=Test' }, 1),
        timeoutMs: 500,
      }),
    ).resolves.toEqual({ status: 'unknown', subject: '' });
  });

  it('таймаут убивает процесс и возвращает unknown (retries: 0)', async () => {
    const child = makeFakeChild();
    const spawnImpl = vi.fn(() => child);
    const result = await updater.verifyAuthenticode('C:\\setup.exe', {
      platform: 'win32',
      spawnImpl,
      timeoutMs: 25,
      retries: 0,
    });
    expect(result).toEqual({ status: 'unknown', subject: '' });
    expect(spawnImpl).toHaveBeenCalledTimes(1);
    expect(child.kill).toHaveBeenCalledTimes(1);
  });

  it('ошибки запуска/JSON/потока не выбрасываются наружу', async () => {
    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', {
        platform: 'win32',
        spawnImpl: vi.fn(() => {
          throw new Error('spawn failed');
        }),
      }),
    ).resolves.toEqual({ status: 'unknown', subject: '' });

    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', {
        platform: 'win32',
        spawnImpl: spawnWithPayload('not a json'),
        timeoutMs: 500,
      }),
    ).resolves.toEqual({ status: 'unknown', subject: '' });

    const errorChild = makeFakeChild();
    const errorSpawn = vi.fn(() => {
      process.nextTick(() => errorChild.emit('error', new Error('ENOENT')));
      return errorChild;
    });
    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', {
        platform: 'win32',
        spawnImpl: errorSpawn,
        timeoutMs: 500,
      }),
    ).resolves.toEqual({ status: 'unknown', subject: '' });

    await expect(
      updater.verifyAuthenticode('', { platform: 'win32', spawnImpl: spawnWithPayload({ Status: 'Valid' }) }),
    ).resolves.toEqual({ status: 'unknown', subject: '' });
  });

  it('по умолчанию таймаут 60000 мс', async () => {
    vi.useFakeTimers();
    try {
      const child = makeFakeChild();
      const spawnImpl = vi.fn(() => child);
      let settled = false;
      const promise = updater
        .verifyAuthenticode('C:\\setup.exe', { platform: 'win32', spawnImpl, retries: 0 })
        .then((value: any) => {
          settled = true;
          return value;
        });
      expect(spawnImpl).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(59999);
      expect(child.kill).not.toHaveBeenCalled();
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toEqual({ status: 'unknown', subject: '' });
      expect(child.kill).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('повторяет попытку при unknown (таймаут) и возвращает результат второй попытки', async () => {
    const firstChild = makeFakeChild();
    const spawnImpl = vi
      .fn()
      .mockImplementationOnce(() => firstChild)
      .mockImplementationOnce(() => {
        const child = makeFakeChild();
        process.nextTick(() => {
          child.stdout.emit('data', Buffer.from(JSON.stringify({ Status: 'Valid', Subject: 'CN=Retry' })));
          child.emit('close', 0);
        });
        return child;
      });
    const result = await updater.verifyAuthenticode('C:\\setup.exe', {
      platform: 'win32',
      spawnImpl,
      timeoutMs: 25,
    });
    expect(result).toEqual({ status: 'valid', subject: 'CN=Retry' });
    expect(spawnImpl).toHaveBeenCalledTimes(2);
    expect(firstChild.kill).toHaveBeenCalledTimes(1);
  });

  it('повторяет попытку после сбоя запуска, но не после явного статуса', async () => {
    let calls = 0;
    const flakySpawn = vi.fn(() => {
      calls += 1;
      if (calls === 1) throw new Error('spawn failed');
      const child = makeFakeChild();
      process.nextTick(() => {
        child.stdout.emit('data', Buffer.from(JSON.stringify({ Status: 'NotSigned', Subject: '' })));
        child.emit('close', 0);
      });
      return child;
    });
    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', { platform: 'win32', spawnImpl: flakySpawn, timeoutMs: 500 }),
    ).resolves.toEqual({ status: 'unsigned', subject: '' });
    expect(flakySpawn).toHaveBeenCalledTimes(2);

    const explicitSpawn = spawnWithPayload({ Status: 'NotSigned', Subject: '' });
    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', { platform: 'win32', spawnImpl: explicitSpawn, timeoutMs: 500 }),
    ).resolves.toEqual({ status: 'unsigned', subject: '' });
    expect(explicitSpawn).toHaveBeenCalledTimes(1);

    const invalidSpawn = spawnWithPayload({ Status: 'HashMismatch', Subject: 'CN=Bad' });
    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', { platform: 'win32', spawnImpl: invalidSpawn, timeoutMs: 500 }),
    ).resolves.toEqual({ status: 'invalid', subject: 'CN=Bad' });
    expect(invalidSpawn).toHaveBeenCalledTimes(1);

    const noRetrySpawn = vi.fn(() => {
      throw new Error('spawn failed');
    });
    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', {
        platform: 'win32',
        spawnImpl: noRetrySpawn,
        timeoutMs: 500,
        retries: 0,
      }),
    ).resolves.toEqual({ status: 'unknown', subject: '' });
    expect(noRetrySpawn).toHaveBeenCalledTimes(1);
  });
});

describe('desktop/updater: установка, состояние и публичный статус', () => {
  it('installerArgs соответствует флагам NSIS', () => {
    expect(updater.installerArgs(true)).toEqual(['--updated', '/S', '--force-run']);
    expect(updater.installerArgs(false)).toEqual(['--updated', '/S', '--no-force-run']);
    expect(updater.installerArgs(undefined)).toEqual(['--updated', '/S', '--no-force-run']);
  });

  it('cleanupOldInstallers удаляет старые установщики и orphan .part, сохраняя keepFileName', async () => {
    const dir = await makeTempDir();
    const keep = 'HealthEngine-Setup-2.0.0-windows-x64.exe';
    const files = [
      'HealthEngine-Setup-1.0.0-windows-x64.exe',
      keep,
      'HealthEngine-Setup-1.0.0-windows-x64.exe.part',
      `${keep}.part`,
      'HealthEngine-Setup-old.exe',
      'other.txt',
      CHECKSUM_NAME,
    ];
    for (const file of files) await fs.writeFile(path.join(dir, file), 'x');
    const deleted = await updater.cleanupOldInstallers(dir, `C:\\Downloads\\${keep}`);
    expect(deleted).toBe(4);
    expect((await fs.readdir(dir)).sort()).toEqual([keep, 'other.txt', CHECKSUM_NAME].sort());
    await expect(updater.cleanupOldInstallers(path.join(dir, 'missing'), keep)).resolves.toBe(0);
    await expect(updater.cleanupOldInstallers('', keep)).resolves.toBe(0);
  });

  it('readState/writeState: атомарный roundtrip и null на повреждённые данные', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'nested', 'update-state.json');
    const state = {
      version: 1,
      phase: 'ready',
      latestVersion: '3.0.56',
      installerPath: 'C:\\Temp\\HealthEngine-Setup-3.0.56-windows-x64.exe',
      checkedAt: 123,
    };
    expect(updater.writeState(file, state)).toBe(true);
    expect(updater.readState(file)).toEqual(state);

    const plainState = path.join(dir, 'plain-state.json');
    expect(updater.writeState(plainState, { checkedAt: 456, status: { phase: 'available' } })).toBe(true);
    expect(updater.readState(plainState)).toEqual({ checkedAt: 456, status: { phase: 'available' } });

    expect(updater.readState(path.join(dir, 'missing.json'))).toBeNull();
    await fs.writeFile(file, '{bad json');
    expect(updater.readState(file)).toBeNull();
    await fs.writeFile(file, JSON.stringify([1, 2, 3]));
    expect(updater.readState(file)).toBeNull();
    await fs.writeFile(file, JSON.stringify({ version: 2, checkedAt: 1 }));
    expect(updater.readState(file)).toBeNull();
    expect(updater.writeState('', state)).toBe(false);
    expect(updater.writeState(file, null)).toBe(false);
    expect(updater.writeState(file, [])).toBe(false);
  });

  it('publicStatus отдаёт только безопасные поля контракта', () => {
    const empty = updater.publicStatus(null);
    expect(empty).toEqual({
      phase: 'idle',
      currentVersion: '',
      latestVersion: '',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      error: '',
      errorCode: '',
      releaseNotes: '',
      publishedAt: '',
      checkedAt: 0,
      readyAt: 0,
      installerName: '',
      checksumVerified: false,
      signatureStatus: '',
      canRestart: false,
      mandatory: true,
    });

    const status = updater.publicStatus({
      phase: 'ready',
      currentVersion: '3.0.55',
      latestVersion: '3.0.56',
      percent: 0.5,
      receivedBytes: 50,
      totalBytes: 100,
      error: '',
      errorCode: '',
      releaseNotes: 'notes',
      publishedAt: '2026-12-29T10:00:00Z',
      checkedAt: 1000,
      readyAt: 2000,
      installerName: 'C:\\Users\\secret\\HealthEngine-Setup-3.0.56-windows-x64.exe',
      checksumVerified: true,
      signatureStatus: 'valid',
      installerPath: 'C:\\secret\\path.exe',
      token: 'secret-token',
      mandatory: false,
    });
    expect(status).toMatchObject({
      phase: 'ready',
      currentVersion: '3.0.55',
      latestVersion: '3.0.56',
      percent: 0.5,
      receivedBytes: 50,
      totalBytes: 100,
      releaseNotes: 'notes',
      publishedAt: '2026-12-29T10:00:00Z',
      checkedAt: 1000,
      readyAt: 2000,
      installerName: 'HealthEngine-Setup-3.0.56-windows-x64.exe',
      checksumVerified: true,
      signatureStatus: 'valid',
      canRestart: true,
      mandatory: true,
    });
    expect(status).not.toHaveProperty('installerPath');
    expect(status).not.toHaveProperty('token');
    expect(Object.keys(status)).toEqual([
      'phase',
      'currentVersion',
      'latestVersion',
      'percent',
      'receivedBytes',
      'totalBytes',
      'error',
      'errorCode',
      'releaseNotes',
      'publishedAt',
      'checkedAt',
      'readyAt',
      'installerName',
      'checksumVerified',
      'signatureStatus',
      'canRestart',
      'mandatory',
    ]);

    const sanitized = updater.publicStatus({
      phase: 'weird',
      percent: 5,
      errorCode: 'weird',
      signatureStatus: 'bad',
      installerName: 'x'.repeat(300),
    });
    expect(sanitized.phase).toBe('idle');
    expect(sanitized.percent).toBe(1);
    expect(sanitized.errorCode).toBe('unknown');
    expect(sanitized.signatureStatus).toBe('');
    expect(sanitized.installerName).toHaveLength(260);

    const errorStatus = updater.publicStatus({
      phase: 'error',
      errorCode: 'checksum',
      error: 'x'.repeat(2000),
      readyAt: -5,
      checkedAt: Number.NaN,
      percent: -1,
    });
    expect(errorStatus.errorCode).toBe('checksum');
    expect(errorStatus.error).toHaveLength(1000);
    expect(errorStatus.readyAt).toBe(0);
    expect(errorStatus.checkedAt).toBe(0);
    expect(errorStatus.percent).toBe(0);
    expect(errorStatus.canRestart).toBe(false);
  });

  it('cleanupOldInstallers: массив keepFileName и всегда удаляет *.exe.part', async () => {
    const dir = await makeTempDir();
    const keepA = 'HealthEngine-Setup-3.0.55-windows-x64.exe';
    const keepB = 'HealthEngine-Setup-3.0.56-windows-x64.exe';
    const files = [
      keepA,
      keepB,
      'HealthEngine-Setup-3.0.50-windows-x64.exe',
      'HealthEngine-Setup-3.0.50-windows-x64.exe.part',
      `${keepA}.part`,
      `${keepB}.part`,
      'OtherTool.exe.part',
      'SecondTool.EXE.PART',
      'other.txt',
    ];
    for (const file of files) await fs.writeFile(path.join(dir, file), 'x');
    const deleted = await updater.cleanupOldInstallers(dir, [`C:\\Downloads\\${keepA}`, keepB, '', null]);
    expect(deleted).toBe(6);
    expect((await fs.readdir(dir)).sort()).toEqual([keepA, keepB, 'other.txt'].sort());
  });
});

describe('desktop/updater: свободное место на диске', () => {
  const MB = 1024 * 1024;

  it('estimateRequiredDiskBytes: 5% + 64 МиБ, иначе 0', () => {
    expect(updater.estimateRequiredDiskBytes(100)).toBe(Math.ceil(100 * 1.05) + 64 * MB);
    expect(updater.estimateRequiredDiskBytes(528 * MB)).toBe(Math.ceil(528 * MB * 1.05) + 64 * MB);
    expect(updater.estimateRequiredDiskBytes(1)).toBe(2 + 64 * MB);
    for (const bad of [0, -1, -100, NaN, Infinity, -Infinity, '100', null, undefined, {}]) {
      expect(updater.estimateRequiredDiskBytes(bad)).toBe(0);
    }
  });

  it('checkDiskSpace: достаточно / недостаточно / fallback bfree / bigint', async () => {
    const ok = await updater.checkDiskSpace('C:\\updates', 1000, {
      statfsImpl: async () => ({ bavail: 10, bsize: 4096, bfree: 1 }),
    });
    expect(ok).toEqual({ ok: true, available: 40960, required: 1000 });

    const low = await updater.checkDiskSpace('C:\\updates', 100000, {
      statfsImpl: async () => ({ bavail: 10, bsize: 4096, bfree: 100 }),
    });
    expect(low).toEqual({ ok: false, available: 40960, required: 100000 });

    const fallback = await updater.checkDiskSpace('C:\\updates', 1000, {
      statfsImpl: async () => ({ bfree: 20, bsize: 1024 }),
    });
    expect(fallback).toEqual({ ok: true, available: 20480, required: 1000 });

    const bigint = await updater.checkDiskSpace('C:\\updates', 1000, {
      statfsImpl: async () => ({ bavail: 2n, bsize: 1024n }),
    });
    expect(bigint).toEqual({ ok: true, available: 2048, required: 1000 });
  });

  it('checkDiskSpace: отсутствующая папка (ENOENT) проверяется по ближайшему существующему предку', async () => {
    const missing = path.join(
      os.tmpdir(),
      `he-upd-missing-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      'updates',
    );
    const calls: string[] = [];
    const statfsImpl = async (dir: string) => {
      calls.push(dir);
      if (dir === path.resolve(missing)) throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
      return { bavail: 100, bsize: 4096 };
    };
    const ok = await updater.checkDiskSpace(missing, 1000, { statfsImpl });
    expect(ok).toEqual({ ok: true, available: 409600, required: 1000 });
    expect(calls[0]).toBe(missing);
    expect(calls[1]).toBe(path.resolve(os.tmpdir()));

    const lowCalls: string[] = [];
    const low = await updater.checkDiskSpace(missing, 1_000_000, {
      statfsImpl: async (dir: string) => {
        lowCalls.push(dir);
        if (dir === path.resolve(missing)) throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
        return { bavail: 1, bsize: 4096 };
      },
    });
    expect(low).toEqual({ ok: false, available: 4096, required: 1_000_000 });
    expect(lowCalls).toHaveLength(2);
  });

  it('checkDiskSpace: ошибка/неподдержка statfs не блокирует, required <= 0 -> ok', async () => {
    const unsupported = await updater.checkDiskSpace('C:\\updates', 5000, {
      statfsImpl: async () => {
        throw Object.assign(new Error('not supported'), { code: 'ENOSYS' });
      },
    });
    expect(unsupported).toEqual({ ok: true, available: null, required: 5000 });

    const syncThrow = await updater.checkDiskSpace('C:\\updates', 5000, {
      statfsImpl: () => {
        throw new Error('boom');
      },
    });
    expect(syncThrow).toEqual({ ok: true, available: null, required: 5000 });

    const broken = await updater.checkDiskSpace('C:\\updates', 5000, {
      statfsImpl: async () => ({}),
    });
    expect(broken).toEqual({ ok: true, available: null, required: 5000 });

    const statfsImpl = vi.fn(async () => ({ bavail: 10, bsize: 4096 }));
    expect(await updater.checkDiskSpace('C:\\updates', 0, { statfsImpl })).toEqual({
      ok: true,
      available: null,
      required: 0,
    });
    expect(await updater.checkDiskSpace('C:\\updates', -5, { statfsImpl })).toEqual({
      ok: true,
      available: null,
      required: 0,
    });
    expect(await updater.checkDiskSpace('C:\\updates', Number.NaN, { statfsImpl })).toEqual({
      ok: true,
      available: null,
      required: 0,
    });
    expect(statfsImpl).not.toHaveBeenCalled();
  });

  it('PUBLIC_ERROR_CODES содержит disk-space, url, publicStatus их сохраняет', () => {
    expect(updater.PUBLIC_ERROR_CODES.has('disk-space')).toBe(true);
    expect(updater.PUBLIC_ERROR_CODES.has('network')).toBe(true);
    expect(updater.PUBLIC_ERROR_CODES.has('download')).toBe(true);
    expect(updater.PUBLIC_ERROR_CODES.has('url')).toBe(true);
    expect(updater.publicStatus({ phase: 'error', errorCode: 'disk-space' }).errorCode).toBe('disk-space');
    expect(updater.publicStatus({ phase: 'error', errorCode: 'url' }).errorCode).toBe('url');
  });
});

describe('desktop/updater: предполётная проверка диска при загрузке', () => {
  const content = Buffer.from('installer-for-disk-preflight-'.repeat(32));
  const contentHash = sha256Hex(content);
  const MB = 1024 * 1024;

  it('disk-space при нехватке места: без fetch и без .part', async () => {
    const dir = await makeTempDir();
    const dest = path.join(dir, INSTALLER_55);
    const fetchImpl = vi.fn(async () => {
      throw new Error('fetch must not be called');
    });
    const statfsImpl = vi.fn(async () => ({ bavail: 1, bsize: 4096 }));
    const result = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: SHA_A,
      expectedSize: 100 * MB,
      allowLoopback: true,
      fetchImpl,
      statfsImpl,
    });
    expect(result).toEqual({
      ok: false,
      errorCode: 'disk-space',
      error: 'Недостаточно места на диске для загрузки обновления',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(statfsImpl).toHaveBeenCalledTimes(1);
    expect(statfsImpl.mock.calls[0][0]).toBe(dir);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('хватает места -> загрузка идёт; unknown statfs не блокирует', async () => {
    await withServer(serveInstaller(content), async ({ base }) => {
      const dir = await makeTempDir();
      const dest = path.join(dir, INSTALLER_55);
      const statfsImpl = vi.fn(async () => ({ bavail: 1000000, bsize: 4096 }));
      const ok = await updater.downloadInstaller({
        url: `${base}/${INSTALLER_55}`,
        destPath: dest,
        expectedSha256: contentHash,
        expectedSize: content.length,
        allowLoopback: true,
        statfsImpl,
      });
      expect(ok).toMatchObject({ ok: true, bytes: content.length, sha256: contentHash });
      expect(statfsImpl).toHaveBeenCalledTimes(1);

      const dest2 = path.join(dir, 'sub', INSTALLER_55);
      const unknownStatfs = vi.fn(async () => {
        throw Object.assign(new Error('ENOSYS'), { code: 'ENOSYS' });
      });
      const ok2 = await updater.downloadInstaller({
        url: `${base}/${INSTALLER_55}`,
        destPath: dest2,
        expectedSha256: contentHash,
        expectedSize: content.length,
        allowLoopback: true,
        statfsImpl: unknownStatfs,
      });
      expect(ok2).toMatchObject({ ok: true, bytes: content.length });
      expect(unknownStatfs).toHaveBeenCalledTimes(1);
    });
  });

  it('без expectedSize предполётная проверка не вызывается', async () => {
    await withServer(serveInstaller(content), async ({ base }) => {
      const dir = await makeTempDir();
      const dest = path.join(dir, INSTALLER_55);
      const statfsImpl = vi.fn(async () => ({ bavail: 0, bsize: 4096 }));
      const result = await updater.downloadInstaller({
        url: `${base}/${INSTALLER_55}`,
        destPath: dest,
        expectedSha256: contentHash,
        allowLoopback: true,
        statfsImpl,
      });
      expect(result).toMatchObject({ ok: true, bytes: content.length });
      expect(statfsImpl).not.toHaveBeenCalled();
    });
  });

  it('checkDiskSpace можно подменить через options.checkDiskSpace', async () => {
    const dir = await makeTempDir();
    const dest = path.join(dir, INSTALLER_55);
    const fetchImpl = vi.fn();
    const check = vi.fn(async () => ({ ok: false, available: 0, required: 1 }));
    const result = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: SHA_A,
      expectedSize: 1024,
      allowLoopback: true,
      fetchImpl,
      checkDiskSpace: check,
    });
    expect(result).toMatchObject({ ok: false, errorCode: 'disk-space' });
    expect(check).toHaveBeenCalledTimes(1);
    expect(check.mock.calls[0][0]).toBe(dir);
    expect(check.mock.calls[0][1]).toBe(updater.estimateRequiredDiskBytes(1024));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await fs.readdir(dir)).toEqual([]);

    const minFreeBytes = 5 * 1024 * 1024 * 1024;
    const checkWithMin = vi.fn(async () => ({ ok: false, available: 0, required: minFreeBytes }));
    const resultMin = await updater.downloadInstaller({
      url: `http://127.0.0.1:9999/${INSTALLER_55}`,
      destPath: dest,
      expectedSha256: SHA_A,
      expectedSize: 1024,
      allowLoopback: true,
      fetchImpl,
      checkDiskSpace: checkWithMin,
      minFreeBytes,
    });
    expect(resultMin).toMatchObject({ ok: false, errorCode: 'disk-space' });
    expect(checkWithMin.mock.calls[0][1]).toBe(minFreeBytes);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await fs.readdir(dir)).toEqual([]);
  });
});

describe('desktop/updater: дифференциальная загрузка по blockmap', () => {
  const BLOCK_SIZE = 4096;
  const BLOCK_COUNT = 50;
  const OLD_INSTALLER = installerName('3.0.54');
  const NEW_INSTALLER = INSTALLER_55;

  function makeBlock(index: number, variant = 0) {
    const block = Buffer.alloc(BLOCK_SIZE);
    for (let offset = 0; offset < BLOCK_SIZE; offset += 1) {
      block[offset] = (index * 29 + offset * 13 + variant * 71) & 0xff;
    }
    return block;
  }

  function makeInstallerBlocks(variants: Record<number, number> = {}) {
    const blocks: Buffer[] = [];
    for (let i = 0; i < BLOCK_COUNT; i += 1) {
      blocks.push(makeBlock(i, variants[i] ?? 0));
    }
    return blocks;
  }

  function makeBlockmap(blocks: Buffer[]) {
    const json = JSON.stringify({
      version: '2',
      files: [
        {
          name: NEW_INSTALLER,
          offset: 0,
          sizes: blocks.map((block) => block.length),
          checksums: blocks.map((block) => crypto.createHash('sha256').update(block).digest('hex')),
        },
      ],
    });
    return { json, gzip: zlib.gzipSync(Buffer.from(json, 'utf8')) };
  }

  function createFixture(changedBlocks: number[] = [13]) {
    const oldBlocks = makeInstallerBlocks();
    const variants: Record<number, number> = {};
    for (const index of changedBlocks) variants[index] = 1;
    const newBlocks = makeInstallerBlocks(variants);
    const oldContent = Buffer.concat(oldBlocks);
    const newContent = Buffer.concat(newBlocks);
    return {
      oldContent,
      newContent,
      oldHash: sha256Hex(oldContent),
      newHash: sha256Hex(newContent),
      oldBlockmap: makeBlockmap(oldBlocks),
      newBlockmap: makeBlockmap(newBlocks),
    };
  }

  function makeServerHandler(
    fixture: ReturnType<typeof createFixture>,
    opts: {
      supportRange?: boolean;
      oldBlockmapStatus?: number;
      corruptRange?: boolean;
    } = {},
  ) {
    const stats = {
      fullInstallerRequests: 0,
      rangeRequests: [] as string[],
      oldBlockmapRequests: 0,
      newBlockmapRequests: 0,
    };
    const handler: http.RequestListener = (req, res) => {
      const url = req.url || '';
      if (url === `/${OLD_INSTALLER}.blockmap`) {
        stats.oldBlockmapRequests += 1;
        if (opts.oldBlockmapStatus && opts.oldBlockmapStatus !== 200) {
          res.writeHead(opts.oldBlockmapStatus);
          res.end('error');
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(fixture.oldBlockmap.gzip.length),
        });
        res.end(fixture.oldBlockmap.gzip);
        return;
      }
      if (url === `/${NEW_INSTALLER}.blockmap`) {
        stats.newBlockmapRequests += 1;
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(fixture.newBlockmap.gzip.length),
        });
        res.end(fixture.newBlockmap.gzip);
        return;
      }
      if (url === `/${NEW_INSTALLER}`) {
        const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : null;
        const rangeMatch = rangeHeader ? /^bytes=(\d+)-(\d+)$/.exec(rangeHeader) : null;
        if (rangeHeader) stats.rangeRequests.push(rangeHeader);
        if (rangeMatch && opts.supportRange !== false) {
          const start = Number(rangeMatch[1]);
          const end = Number(rangeMatch[2]);
          let body = fixture.newContent.subarray(start, end + 1);
          if (opts.corruptRange) {
            body = Buffer.from(body);
            body[0] ^= 0xff;
          }
          res.writeHead(206, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(body.length),
            'Content-Range': `bytes ${start}-${end}/${fixture.newContent.length}`,
          });
          res.end(body);
          return;
        }
        if (!rangeHeader) stats.fullInstallerRequests += 1;
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(fixture.newContent.length),
        });
        res.end(fixture.newContent);
        return;
      }
      res.writeHead(404);
      res.end();
    };
    return { handler, stats };
  }

  async function prepareOldInstaller(dir: string, fixture: ReturnType<typeof createFixture>) {
    const oldPath = path.join(dir, OLD_INSTALLER);
    await fs.writeFile(oldPath, fixture.oldContent);
    return oldPath;
  }

  it('собирает новый установщик из старого и изменённого диапазона (Range 206)', async () => {
    const fixture = createFixture([13]);
    const { handler, stats } = makeServerHandler(fixture);
    await withServer(handler, async ({ base }) => {
      const dir = await makeTempDir();
      const oldPath = await prepareOldInstaller(dir, fixture);
      const dest = path.join(dir, NEW_INSTALLER);
      const progress: any[] = [];
      const result = await updater.downloadInstaller({
        url: `${base}/${NEW_INSTALLER}`,
        destPath: dest,
        expectedSha256: fixture.newHash,
        expectedSize: fixture.newContent.length,
        allowLoopback: true,
        existingInstallerPath: oldPath,
        oldBlockmapUrl: `${base}/${OLD_INSTALLER}.blockmap`,
        newBlockmapUrl: `${base}/${NEW_INSTALLER}.blockmap`,
        onProgress: (p: any) => progress.push(p),
      });
      expect(result).toEqual({
        ok: true,
        filePath: dest,
        bytes: fixture.newContent.length,
        sha256: fixture.newHash,
        differential: true,
        downloadedBytes: BLOCK_SIZE,
        copiedBytes: fixture.newContent.length - BLOCK_SIZE,
      });
      expect((await fs.readFile(dest)).equals(fixture.newContent)).toBe(true);
      await expect(fs.access(`${dest}.part`)).rejects.toThrow();
      expect(stats.oldBlockmapRequests).toBe(1);
      expect(stats.newBlockmapRequests).toBe(1);
      expect(stats.fullInstallerRequests).toBe(0);
      expect(stats.rangeRequests).toEqual([`bytes=${13 * BLOCK_SIZE}-${14 * BLOCK_SIZE - 1}`]);
      expect(progress.length).toBeGreaterThan(0);
      expect(progress[progress.length - 1]).toEqual({
        received: fixture.newContent.length,
        total: fixture.newContent.length,
        percent: 1,
      });
      for (const p of progress) {
        expect(p.percent).toBeGreaterThanOrEqual(0);
        expect(p.percent).toBeLessThanOrEqual(1);
      }
      expect((await fs.readFile(oldPath)).equals(fixture.oldContent)).toBe(true);
    });
  });

  it('сервер игнорирует Range (200) -> откат к полной загрузке', async () => {
    const fixture = createFixture([13]);
    const { handler, stats } = makeServerHandler(fixture, { supportRange: false });
    await withServer(handler, async ({ base }) => {
      const dir = await makeTempDir();
      const oldPath = await prepareOldInstaller(dir, fixture);
      const dest = path.join(dir, NEW_INSTALLER);
      const result = await updater.downloadInstaller({
        url: `${base}/${NEW_INSTALLER}`,
        destPath: dest,
        expectedSha256: fixture.newHash,
        expectedSize: fixture.newContent.length,
        allowLoopback: true,
        existingInstallerPath: oldPath,
        oldBlockmapUrl: `${base}/${OLD_INSTALLER}.blockmap`,
        newBlockmapUrl: `${base}/${NEW_INSTALLER}.blockmap`,
      });
      expect(result).toMatchObject({
        ok: true,
        filePath: dest,
        bytes: fixture.newContent.length,
        sha256: fixture.newHash,
        differential: false,
      });
      expect((await fs.readFile(dest)).equals(fixture.newContent)).toBe(true);
      await expect(fs.access(`${dest}.part`)).rejects.toThrow();
      expect(stats.rangeRequests).toEqual([`bytes=${13 * BLOCK_SIZE}-${14 * BLOCK_SIZE - 1}`]);
      expect(stats.fullInstallerRequests).toBe(1);
    });
  });

  it('старый blockmap 404 -> откат к полной загрузке', async () => {
    const fixture = createFixture([13]);
    const { handler, stats } = makeServerHandler(fixture, { oldBlockmapStatus: 404 });
    await withServer(handler, async ({ base }) => {
      const dir = await makeTempDir();
      const oldPath = await prepareOldInstaller(dir, fixture);
      const dest = path.join(dir, NEW_INSTALLER);
      const result = await updater.downloadInstaller({
        url: `${base}/${NEW_INSTALLER}`,
        destPath: dest,
        expectedSha256: fixture.newHash,
        expectedSize: fixture.newContent.length,
        allowLoopback: true,
        existingInstallerPath: oldPath,
        oldBlockmapUrl: `${base}/${OLD_INSTALLER}.blockmap`,
        newBlockmapUrl: `${base}/${NEW_INSTALLER}.blockmap`,
      });
      expect(result).toMatchObject({
        ok: true,
        filePath: dest,
        bytes: fixture.newContent.length,
        sha256: fixture.newHash,
        differential: false,
      });
      expect((await fs.readFile(dest)).equals(fixture.newContent)).toBe(true);
      await expect(fs.access(`${dest}.part`)).rejects.toThrow();
      expect(stats.oldBlockmapRequests).toBe(1);
      expect(stats.rangeRequests).toEqual([]);
      expect(stats.fullInstallerRequests).toBe(1);
    });
  });

  it('несовпадение SHA-256 при дифференциальной сборке -> откат к полной загрузке', async () => {
    const fixture = createFixture([13]);
    const { handler, stats } = makeServerHandler(fixture, { corruptRange: true });
    await withServer(handler, async ({ base }) => {
      const dir = await makeTempDir();
      const oldPath = await prepareOldInstaller(dir, fixture);
      const dest = path.join(dir, NEW_INSTALLER);
      const result = await updater.downloadInstaller({
        url: `${base}/${NEW_INSTALLER}`,
        destPath: dest,
        expectedSha256: fixture.newHash,
        expectedSize: fixture.newContent.length,
        allowLoopback: true,
        existingInstallerPath: oldPath,
        oldBlockmapUrl: `${base}/${OLD_INSTALLER}.blockmap`,
        newBlockmapUrl: `${base}/${NEW_INSTALLER}.blockmap`,
      });
      expect(result).toMatchObject({
        ok: true,
        filePath: dest,
        bytes: fixture.newContent.length,
        sha256: fixture.newHash,
        differential: false,
      });
      expect((await fs.readFile(dest)).equals(fixture.newContent)).toBe(true);
      await expect(fs.access(`${dest}.part`)).rejects.toThrow();
      expect(stats.rangeRequests).toHaveLength(1);
      expect(stats.fullInstallerRequests).toBe(1);
    });
  });

  it('невыгодный план (> 90% загрузки) -> полная загрузка без Range', async () => {
    const changed = Array.from({ length: BLOCK_COUNT - 1 }, (_, index) => index);
    const fixture = createFixture(changed);
    const { handler, stats } = makeServerHandler(fixture);
    await withServer(handler, async ({ base }) => {
      const dir = await makeTempDir();
      const oldPath = await prepareOldInstaller(dir, fixture);
      const dest = path.join(dir, NEW_INSTALLER);
      const result = await updater.downloadInstaller({
        url: `${base}/${NEW_INSTALLER}`,
        destPath: dest,
        expectedSha256: fixture.newHash,
        expectedSize: fixture.newContent.length,
        allowLoopback: true,
        existingInstallerPath: oldPath,
        oldBlockmapUrl: `${base}/${OLD_INSTALLER}.blockmap`,
        newBlockmapUrl: `${base}/${NEW_INSTALLER}.blockmap`,
      });
      expect(result).toMatchObject({ ok: true, differential: false, bytes: fixture.newContent.length });
      expect((await fs.readFile(dest)).equals(fixture.newContent)).toBe(true);
      expect(stats.oldBlockmapRequests).toBe(1);
      expect(stats.newBlockmapRequests).toBe(1);
      expect(stats.rangeRequests).toEqual([]);
      expect(stats.fullInstallerRequests).toBe(1);
    });
  });

  it('чужой URL blockmap отклоняется allowlist и не запрашивается', async () => {
    const fixture = createFixture([13]);
    const { handler, stats } = makeServerHandler(fixture);
    await withServer(handler, async ({ base }) => {
      const dir = await makeTempDir();
      const oldPath = await prepareOldInstaller(dir, fixture);
      const dest = path.join(dir, NEW_INSTALLER);
      const result = await updater.downloadInstaller({
        url: `${base}/${NEW_INSTALLER}`,
        destPath: dest,
        expectedSha256: fixture.newHash,
        expectedSize: fixture.newContent.length,
        allowLoopback: true,
        existingInstallerPath: oldPath,
        oldBlockmapUrl: `https://evil.example/${OLD_INSTALLER}.blockmap`,
        newBlockmapUrl: `${base}/${NEW_INSTALLER}.blockmap`,
      });
      expect(result).toMatchObject({ ok: true, differential: false, bytes: fixture.newContent.length });
      expect((await fs.readFile(dest)).equals(fixture.newContent)).toBe(true);
      expect(stats.oldBlockmapRequests).toBe(0);
      expect(stats.newBlockmapRequests).toBe(0);
      expect(stats.rangeRequests).toEqual([]);
      expect(stats.fullInstallerRequests).toBe(1);
    });
  });
});
