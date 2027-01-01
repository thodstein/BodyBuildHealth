'use strict';

/**
 * updater-security.test.cjs — D-10/D-11/D-19/D-21:
 * политика издателя (allowlist thumbprint/subject, unsigned до X1), разбор
 * Thumbprint из Authenticode, sidecar-метаданные установщика (SHA-256 +
 * подпись) и повторная проверка установщика отката перед запуском.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

const updater = require('../updater.cjs');

const OWN_THUMB = '443FFDF739B306DF7EEFEDAC8AEF4B94E0DC188B';
const OWN_SUBJECT = 'CN=Health Engine, O=BodyBuildHealth';

let tmpDir = '';
beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'he-upd-sec-'));
});
afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

describe('updater: политика издателя (D-11)', () => {
  it('свой самоподписанный сертификат (thumbprint + CN/O) принимается', () => {
    const result = updater.evaluatePublisherPolicy({
      status: 'valid',
      subject: OWN_SUBJECT,
      thumbprint: OWN_THUMB.toLowerCase(),
    });
    expect(result).toEqual({ allowed: true, status: 'valid', publisher: 'self-signed', reason: '' });
  });

  it('чужой или подменённый сертификат отклоняется', () => {
    const wrongThumb = updater.evaluatePublisherPolicy({
      status: 'valid',
      subject: OWN_SUBJECT,
      thumbprint: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    });
    expect(wrongThumb.allowed).toBe(false);
    expect(wrongThumb.reason).toBe('untrusted-publisher');

    const wrongSubject = updater.evaluatePublisherPolicy({
      status: 'valid',
      subject: 'CN=Health Engine, O=Evil Corp',
      thumbprint: OWN_THUMB,
    });
    expect(wrongSubject.allowed).toBe(false);
    expect(wrongSubject.reason).toBe('untrusted-publisher');

    const noThumb = updater.evaluatePublisherPolicy({ status: 'valid', subject: OWN_SUBJECT });
    expect(noThumb.allowed).toBe(false);

    const invalid = updater.evaluatePublisherPolicy(
      { status: 'invalid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB },
      { allowUnsigned: true },
    );
    expect(invalid.allowed).toBe(false);
    expect(invalid.reason).toBe('invalid-signature');
  });

  it('unsigned/unknown принимаются только пока сборки не подписаны и сохраняют статус', () => {
    expect(updater.evaluatePublisherPolicy({ status: 'unsigned', subject: '' })).toEqual({
      allowed: true,
      status: 'unsigned',
      publisher: 'unsigned-build',
      reason: '',
    });
    expect(updater.evaluatePublisherPolicy({ status: 'unknown', subject: '' })).toEqual({
      allowed: true,
      status: 'unknown',
      publisher: 'unsigned-build',
      reason: '',
    });
    const enforced = updater.evaluatePublisherPolicy({ status: 'unsigned', subject: '' }, { allowUnsigned: false });
    expect(enforced.allowed).toBe(false);
    expect(enforced.reason).toBe('unsigned-rejected');
    const envEnforced = updater.evaluatePublisherPolicy(
      { status: 'unsigned', subject: '' },
      { env: { HE_DESKTOP_REQUIRE_SIGNED: '1' } },
    );
    expect(envEnforced.allowed).toBe(false);
  });

  it('будущий subject УЦ из trustedAuthoritySubjects принимается', () => {
    const policy = {
      ...updater.PUBLISHER_POLICY,
      trustedAuthoritySubjects: ['CN=BodyBuildHealth Code Signing CA'],
    };
    const result = updater.evaluatePublisherPolicy(
      {
        status: 'valid',
        subject: 'CN=BodyBuildHealth Code Signing CA, O=BodyBuildHealth LLC',
        thumbprint: '1234567890ABCDEF1234567890ABCDEF12345678',
      },
      { policy },
    );
    expect(result.allowed).toBe(true);
    expect(result.publisher).toBe('trusted-authority');
  });
});

describe('updater: Authenticode Thumbprint', () => {
  function makeFakeChild() {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => true;
    return child;
  }

  function spawnWithPayload(payload) {
    const impl = () => {
      const child = makeFakeChild();
      process.nextTick(() => {
        child.stdout.emit('data', Buffer.from(JSON.stringify(payload)));
        child.emit('close', 0);
      });
      return child;
    };
    impl.calls = [];
    return impl;
  }

  it('возвращает thumbprint, если PowerShell его передал, и не ломает старый формат', async () => {
    const spawnImpl = spawnWithPayload({ Status: 'Valid', Subject: OWN_SUBJECT, Thumbprint: OWN_THUMB });
    const result = await updater.verifyAuthenticode('C:\\setup.exe', {
      platform: 'win32',
      spawnImpl,
      timeoutMs: 500,
    });
    expect(result).toEqual({ status: 'valid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB });

    const legacy = spawnWithPayload({ Status: 'Valid', Subject: OWN_SUBJECT });
    await expect(
      updater.verifyAuthenticode('C:\\setup.exe', { platform: 'win32', spawnImpl: legacy, timeoutMs: 500 }),
    ).resolves.toEqual({ status: 'valid', subject: OWN_SUBJECT });
  });

  it('скрипт запрашивает Thumbprint сертификата', async () => {
    let capturedArgs = [];
    const spawnImpl = (command, args) => {
      capturedArgs = args;
      const child = makeFakeChild();
      process.nextTick(() => {
        child.stdout.emit('data', Buffer.from(JSON.stringify({ Status: 'NotSigned', Subject: '', Thumbprint: '' })));
        child.emit('close', 0);
      });
      return child;
    };
    await updater.verifyAuthenticode('C:\\setup.exe', { platform: 'win32', spawnImpl, timeoutMs: 500 });
    const script = capturedArgs[capturedArgs.indexOf('-Command') + 1];
    expect(script).toContain('Thumbprint');
  });
});

describe('updater: sidecar-метаданные установщика и откат (D-10/D-19)', () => {
  it('write/read/fresh sidecar по mtime/size', () => {
    const filePath = path.join(tmpDir, 'HealthEngine-Setup-3.0.55-windows-x64.exe');
    fs.writeFileSync(filePath, 'installer-binary');
    const stat = fs.statSync(filePath);
    const meta = {
      installerVersion: '3.0.55',
      sha256: sha256('installer-binary'),
      signature: { status: 'valid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB },
      publisher: 'self-signed',
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      verifiedAt: 123,
    };
    expect(updater.writeInstallerMeta(filePath, meta)).toBe(true);
    expect(fs.existsSync(updater.installerMetaPath(filePath))).toBe(true);
    const read = updater.readInstallerMeta(filePath);
    expect(read).toMatchObject({
      schema: 1,
      installerVersion: '3.0.55',
      sha256: meta.sha256,
      publisher: 'self-signed',
      size: stat.size,
    });
    expect(read.signature).toEqual({ status: 'valid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB });
    expect(updater.isInstallerMetaFresh(read, stat)).toBe(true);
    // размер изменился — кеш недействителен
    expect(updater.isInstallerMetaFresh(read, { ...stat, size: stat.size + 1 })).toBe(false);
    // mtime изменился — кеш недействителен
    expect(updater.isInstallerMetaFresh(read, { ...stat, mtimeMs: stat.mtimeMs + 5000 })).toBe(false);
    // битый/отсутствующий sidecar — null
    fs.writeFileSync(updater.installerMetaPath(filePath), '{"schema":1,"sha256":"bad"}');
    expect(updater.readInstallerMeta(filePath)).toBeNull();
    expect(updater.writeInstallerMeta(filePath, { ...meta, sha256: 'bad' })).toBe(false);
  });

  it('verifyRollbackInstaller принимает совпавший по SHA/подписи файл', async () => {
    const filePath = path.join(tmpDir, 'HealthEngine-Setup-3.0.54-windows-x64.exe');
    const content = 'rollback-installer';
    fs.writeFileSync(filePath, content);
    const stat = fs.statSync(filePath);
    const meta = {
      sha256: sha256(content),
      signature: { status: 'valid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB },
      size: stat.size,
      mtimeMs: stat.mtimeMs,
    };
    const result = await updater.verifyRollbackInstaller({
      filePath,
      meta,
      verifySignatureImpl: async () => ({ status: 'valid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB }),
    });
    expect(result.ok).toBe(true);
    expect(result.sha256).toBe(meta.sha256);
    expect(result.publisher.publisher).toBe('self-signed');
  });

  it('verifyRollbackInstaller отклоняет подменённый файл (SHA-256 не совпал)', async () => {
    const filePath = path.join(tmpDir, 'HealthEngine-Setup-3.0.54-windows-x64.exe');
    fs.writeFileSync(filePath, 'tampered-installer');
    const meta = {
      sha256: sha256('original-installer'),
      signature: { status: 'valid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB },
    };
    const result = await updater.verifyRollbackInstaller({
      filePath,
      meta,
      verifySignatureImpl: async () => {
        throw new Error('signature must not be checked when hash mismatched');
      },
    });
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('checksum');
  });

  it('verifyRollbackInstaller отклоняет чужую/невалидную подпись и отсутствие метаданных', async () => {
    const filePath = path.join(tmpDir, 'HealthEngine-Setup-3.0.54-windows-x64.exe');
    const content = 'rollback-installer';
    fs.writeFileSync(filePath, content);
    const meta = {
      sha256: sha256(content),
      signature: { status: 'valid', subject: 'CN=Evil', thumbprint: 'BBBB' },
    };
    const foreign = await updater.verifyRollbackInstaller({
      filePath,
      meta,
      verifySignatureImpl: async () => ({ status: 'valid', subject: 'CN=Evil Publisher', thumbprint: 'BBBB' }),
    });
    expect(foreign.ok).toBe(false);
    expect(foreign.errorCode).toBe('signature');

    const unsignedEnforced = await updater.verifyRollbackInstaller({
      filePath,
      meta,
      verifySignatureImpl: async () => ({ status: 'unsigned', subject: '' }),
      policyOptions: { allowUnsigned: false },
    });
    expect(unsignedEnforced.ok).toBe(false);
    expect(unsignedEnforced.errorCode).toBe('signature');

    const noMeta = await updater.verifyRollbackInstaller({ filePath });
    expect(noMeta.ok).toBe(false);
    expect(noMeta.errorCode).toBe('checksum');

    const missing = await updater.verifyRollbackInstaller({
      filePath: path.join(tmpDir, 'missing.exe'),
      meta,
    });
    expect(missing.ok).toBe(false);
    expect(missing.errorCode).toBe('io');
  });

  it('verifyRollbackInstaller читает sidecar с диска, если meta не передана', async () => {
    const filePath = path.join(tmpDir, 'HealthEngine-Setup-3.0.54-windows-x64.exe');
    const content = 'sidecar-installer';
    fs.writeFileSync(filePath, content);
    const stat = fs.statSync(filePath);
    updater.writeInstallerMeta(filePath, {
      installerVersion: '3.0.54',
      sha256: sha256(content),
      signature: { status: 'valid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB },
      publisher: 'self-signed',
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      verifiedAt: 1,
    });
    const result = await updater.verifyRollbackInstaller({
      filePath,
      verifySignatureImpl: async () => ({ status: 'valid', subject: OWN_SUBJECT, thumbprint: OWN_THUMB }),
    });
    expect(result.ok).toBe(true);
  });

  it('PUBLIC_ERROR_CODES содержит url (D-21)', () => {
    expect(updater.PUBLIC_ERROR_CODES.has('url')).toBe(true);
  });
});
