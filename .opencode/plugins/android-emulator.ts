/**
 * Android emulator tools for BodyBuildHealth (OpenCode V2 plugin).
 *
 * Namespace:
 *   android — drive the local Android SDK/emulator from the session:
 *     status      SDK components, AVDs, devices, accel, system image, debug APK
 *     bootstrap   install cmdline-tools + system image and create an AVD (idempotent)
 *     start       boot an AVD (windowed or headless) and wait for sys.boot_completed
 *     stop        kill a running emulator
 *     install     adb install the APK (debug build by default) and optionally launch it
 *     launch      start the app's launcher activity
 *     screenshot  PNG screenshot returned as an image attachment
 *     ui          uiautomator hierarchy as compact text (labels/bounds to tap)
 *     input       tap / swipe / long-press / text / keyevent
 *     logcat      filtered log tail, optionally scoped to the app pid
 *
 * The SDK at %LOCALAPPDATA%\Android\Sdk has platform-tools, emulator and platforms; bootstrap adds
 * classic cmdline-tools and the AOSP API 36 image, then creates `bbh_api36` under D:\Android\avd.
 *   android_bootstrap  → cmdline-tools/16.0 + system-images;android-36;default;x86_64 + AVD
 *   android_start      → boots headless and waits for sys.boot_completed (~80s)
 *
 * Requirements discovered at runtime: JDK (Android Studio's JBR is found automatically), ~2 GB
 * free space for the image, and hardware acceleration (AEHD/WHPX/HAXM) for x86_64. Pass
 * image=system-images;android-36;google_apis;x86_64 to bootstrap when Play services are needed.
 *
 * Loaded automatically from `.opencode/plugins/`.
 */
import { Plugin } from '@opencode/plugin';
import { spawn, type ChildProcess } from 'node:child_process';
import {
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { homedir, tmpdir, totalmem } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_IMAGE = 'system-images;android-36;default;x86_64';
const DEFAULT_AVD = 'bbh_api36';
const DEFAULT_DEVICE = 'pixel_6';
// cmdline-tools 23+ is a wrapper around the new `android` CLI, whose `sdk install` blocks when it has
// no terminal. 16.0 is the newest classic SDK Manager here and installs packages non-interactively.
const CLASSIC_CMDLINE_TOOLS = '16.0';
const DEBUG_APK = 'android/app/build/outputs/apk/debug/app-debug.apk';
const RELEASE_APK = 'android/app/build/outputs/apk/release/app-release.apk';
const ARTIFACTS = join(tmpdir(), 'opencode', 'android');
const OUTPUT_CAP = 8 * 1024 * 1024;
const BOOT_TIMEOUT_SEC = 300;

interface Settings {
  sdkRoot?: string;
  avdHome?: string;
}

interface Roots {
  sdkRoot?: string;
  avdHome?: string;
}

interface Toolchain {
  root?: string;
  adb?: string;
  emulator?: string;
  sdkmanager?: string;
  avdmanager?: string;
  javaHome?: string;
  avdHome: string;
}

interface ExecOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  input?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  binary?: boolean;
}

interface ExecResult {
  code: number | null;
  stdout: string;
  stderr: string;
  buffer?: Buffer;
  timedOut: boolean;
  aborted: boolean;
}

interface Device {
  serial: string;
  state: string;
  details: string;
}

interface UiNode {
  tag: string;
  attrs: Record<string, string>;
}

/* ------------------------------------------------------------------ paths */

function cleanPath(value?: string): string | undefined {
  if (!value) return undefined;
  let out = String(value)
    .trim()
    .replace(/^"(.*)"$/, '$1');
  if (!out) return undefined;
  if (out === '~' || out.startsWith('~/') || out.startsWith('~\\')) out = join(homedir(), out.slice(1));
  return resolve(out);
}

function platformSdkCandidates(): string[] {
  if (process.platform === 'win32') {
    return [
      join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'Android', 'Sdk'),
      'C:\\Android\\Sdk',
      'C:\\Program Files (x86)\\Android\\android-sdk',
    ];
  }
  if (process.platform === 'darwin') return [join(homedir(), 'Library', 'Android', 'sdk')];
  return [join(homedir(), 'Android', 'Sdk'), '/opt/android-sdk', '/usr/lib/android-sdk'];
}

function autoSdkRoot(): string | undefined {
  return platformSdkCandidates().find((path) => existsSync(path));
}

function defaultSdkRoot(): string {
  return platformSdkCandidates()[0];
}

function exeName(name: string): string {
  return process.platform === 'win32' ? `${name}.exe` : name;
}

function fileIfExists(path: string | undefined): string | undefined {
  return path && existsSync(path) ? path : undefined;
}

function pathValue(env: NodeJS.ProcessEnv = process.env): string {
  const key = Object.keys(env).find((name) => name.toLowerCase() === 'path');
  return key ? (env[key] ?? '') : '';
}

function which(name: string): string | undefined {
  const extKey = Object.keys(process.env).find((key) => key.toLowerCase() === 'pathext');
  const extensions =
    process.platform === 'win32'
      ? ((extKey ? process.env[extKey] : undefined) ?? '.EXE;.CMD;.BAT').split(';').filter(Boolean)
      : [''];
  for (const dir of pathValue().split(delimiter)) {
    if (!dir) continue;
    for (const extension of extensions) {
      const candidate = join(dir, `${name}${extension.toLowerCase()}`);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

function sdkManagerInBin(bin: string): string | undefined {
  const names =
    process.platform === 'win32'
      ? ['sdkmanager.bat', 'sdkmanager.cmd', 'sdkmanager.exe', 'sdkmanager']
      : ['sdkmanager', 'sdkmanager.sh'];
  return names.map((name) => join(bin, name)).find(existsSync);
}

function isClassicSdkManager(path: string | undefined): boolean {
  if (!path) return false;
  try {
    // The 23+ wrapper only prints a deprecation banner and forwards to the interactive Android CLI.
    return !/Android CLI will be used instead/i.test(readFileSync(path, 'utf8'));
  } catch {
    return false;
  }
}

function findSdkTool(root: string, name: string): string | undefined {
  const names =
    process.platform === 'win32' ? [`${name}.bat`, `${name}.cmd`, `${name}.exe`, name] : [name, `${name}.sh`];
  const bins: string[] = [];
  const cmdlineTools = join(root, 'cmdline-tools');
  if (existsSync(cmdlineTools)) {
    for (const entry of readdirSync(cmdlineTools, { withFileTypes: true })) {
      if (entry.isDirectory()) bins.push(join(cmdlineTools, entry.name, 'bin'));
    }
  }
  bins.push(join(root, 'tools', 'bin'));
  bins.sort((a, b) => {
    const score = (bin: string) => {
      const classic = isClassicSdkManager(sdkManagerInBin(bin)) ? 1_000_000 : 0;
      return classic + Number(/(\d+)/.exec(bin)?.[1] ?? 0);
    };
    return score(b) - score(a);
  });
  for (const bin of bins) {
    for (const candidate of names) {
      const path = join(bin, candidate);
      if (existsSync(path)) return path;
    }
  }
  return which(name);
}

function findJavaHome(): string | undefined {
  const candidates = [
    process.env.JAVA_HOME,
    process.platform === 'win32' ? 'C:\\Program Files\\Android\\Android Studio\\jbr' : undefined,
    process.platform === 'win32'
      ? join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Android Studio', 'jbr')
      : undefined,
    process.platform === 'darwin' ? '/Applications/Android Studio.app/Contents/jbr/Contents/Home' : undefined,
    process.platform === 'linux' ? '/opt/android-studio/jbr' : undefined,
    process.platform === 'linux' ? join(homedir(), 'android-studio', 'jbr') : undefined,
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (existsSync(join(candidate, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'))) {
      return candidate;
    }
  }
  const java = which('java');
  return java ? dirname(dirname(java)) : undefined;
}

function defaultAvdHome(): string {
  const userHome = process.env.ANDROID_USER_HOME ?? join(homedir(), '.android');
  return join(userHome, 'avd');
}

function locate(roots: Roots = {}): Toolchain {
  const root =
    cleanPath(roots.sdkRoot) ??
    cleanPath(process.env.ANDROID_HOME) ??
    cleanPath(process.env.ANDROID_SDK_ROOT) ??
    autoSdkRoot();
  const avdHome = cleanPath(roots.avdHome) ?? cleanPath(process.env.ANDROID_AVD_HOME) ?? defaultAvdHome();
  return {
    root,
    adb: fileIfExists(root ? join(root, 'platform-tools', exeName('adb')) : undefined) ?? which('adb'),
    emulator: fileIfExists(root ? join(root, 'emulator', exeName('emulator')) : undefined) ?? which('emulator'),
    sdkmanager: root ? findSdkTool(root, 'sdkmanager') : which('sdkmanager'),
    avdmanager: root ? findSdkTool(root, 'avdmanager') : which('avdmanager'),
    javaHome: findJavaHome(),
    avdHome,
  };
}

function envFor(toolchain: Toolchain, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra, ANDROID_AVD_HOME: toolchain.avdHome };
  if (toolchain.root) {
    env.ANDROID_HOME = toolchain.root;
    env.ANDROID_SDK_ROOT = toolchain.root;
  }
  if (toolchain.javaHome) {
    env.JAVA_HOME = toolchain.javaHome;
    const pathKey = Object.keys(env).find((name) => name.toLowerCase() === 'path') ?? 'PATH';
    env[pathKey] = `${join(toolchain.javaHome, 'bin')}${delimiter}${env[pathKey] ?? ''}`;
  }
  // The SDK Manager downloader stalls on IPv6 on some networks (curl -4 works); keep Java on IPv4 too.
  env.JAVA_TOOL_OPTIONS = `${env.JAVA_TOOL_OPTIONS ?? ''} -Djava.net.preferIPv4Stack=true`.trim();
  return env;
}

/* ------------------------------------------------------------------ process */

function quoteWindowsArg(value: string): string {
  return `"${value}"`;
}

function spawnCommand(
  command: string,
  args: string[],
  options: Parameters<typeof spawn>[2] = {},
  stdinFile?: string,
): ChildProcess {
  if (process.platform === 'win32' && /\.(bat|cmd)$/i.test(command)) {
    const redirect = stdinFile ? ` < ${quoteWindowsArg(stdinFile)}` : '';
    const line = quoteWindowsArg([command, ...args].map(quoteWindowsArg).join(' ') + redirect);
    return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', line], {
      ...options,
      windowsVerbatimArguments: true,
      windowsHide: true,
    });
  }
  return spawn(command, args, { ...options, windowsHide: true });
}

function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on(
      'error',
      () => {},
    );
    return;
  }
  try {
    child.kill('SIGKILL');
  } catch {
    /* already gone */
  }
}

function execFile(command: string, args: string[], options: ExecOptions = {}): Promise<ExecResult> {
  return new Promise((resolvePromise) => {
    const chunks: Buffer[] = [];
    const errorChunks: Buffer[] = [];
    let collected = 0;
    let timedOut = false;
    let aborted = false;
    let settled = false;

    // A piped stdin keeps java.exe (sdkmanager/avdmanager) waiting on Windows; a redirected file
    // closes with EOF and lets the batch file exit instead of hanging after its output.
    const useStdinFile = options.input !== undefined && process.platform === 'win32' && /\.(bat|cmd)$/i.test(command);
    let stdinDir: string | undefined;
    let stdinFile: string | undefined;
    if (useStdinFile) {
      stdinDir = mkdtempSync(join(tmpdir(), 'opencode-stdin-'));
      stdinFile = join(stdinDir, 'input.txt');
      writeFileSync(stdinFile, options.input ?? '');
    }

    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      if (stdinDir) rmSync(stdinDir, { recursive: true, force: true });
      const stdout = Buffer.concat(chunks);
      resolvePromise({
        code,
        stdout: options.binary ? '' : stdout.toString('utf8'),
        stderr: Buffer.concat(errorChunks).toString('utf8'),
        buffer: options.binary ? stdout : undefined,
        timedOut,
        aborted,
      });
    };

    let child: ChildProcess;
    try {
      child = spawnCommand(
        command,
        args,
        {
          cwd: options.cwd,
          env: options.env,
          stdio: [useStdinFile ? 'ignore' : 'pipe', 'pipe', 'pipe'],
        },
        stdinFile,
      );
    } catch (error) {
      if (stdinDir) rmSync(stdinDir, { recursive: true, force: true });
      resolvePromise({
        code: -1,
        stdout: '',
        stderr: error instanceof Error ? error.message : String(error),
        timedOut: false,
        aborted: false,
      });
      return;
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      if (collected < OUTPUT_CAP) {
        chunks.push(chunk);
        collected += chunk.length;
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (collected < OUTPUT_CAP) {
        errorChunks.push(chunk);
        collected += chunk.length;
      }
    });
    child.on('error', (error) => {
      errorChunks.push(Buffer.from(error instanceof Error ? error.message : String(error)));
    });
    child.on('close', (code) => finish(code));

    const timer = options.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          killTree(child);
        }, options.timeoutMs)
      : undefined;

    const onAbort = () => {
      aborted = true;
      killTree(child);
    };
    if (options.signal) {
      if (options.signal.aborted) onAbort();
      else options.signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      if (!useStdinFile && options.input !== undefined) child.stdin?.write(options.input);
      child.stdin?.end();
    } catch {
      /* stdin already closed */
    }
  });
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolvePromise) => {
    if (signal?.aborted) return resolvePromise();
    const timer = setTimeout(resolvePromise, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolvePromise();
      },
      { once: true },
    );
  });
}

/* ------------------------------------------------------------------ adb helpers */

function adb(toolchain: Toolchain, args: string[], options: ExecOptions = {}): Promise<ExecResult> {
  if (!toolchain.adb) throw new Error('adb not found — run android_bootstrap or set ANDROID_HOME');
  return execFile(toolchain.adb, args, { env: envFor(toolchain), ...options });
}

function adbShell(
  toolchain: Toolchain,
  serial: string,
  command: string,
  options: ExecOptions = {},
): Promise<ExecResult> {
  return adb(toolchain, ['-s', serial, 'shell', command], options);
}

async function listDevices(toolchain: Toolchain): Promise<Device[]> {
  if (!toolchain.adb) return [];
  const result = await adb(toolchain, ['devices', '-l'], { timeoutMs: 20_000 });
  if (result.code !== 0) return [];
  const devices: Device[] = [];
  for (const line of result.stdout.split(/\r?\n/)) {
    const match = /^(\S+)\s+(\S+)(?:\s+(.*))?$/.exec(line.trim());
    if (!match || match[1] === 'List') continue;
    devices.push({ serial: match[1], state: match[2], details: (match[3] ?? '').trim() });
  }
  return devices;
}

async function listAvds(toolchain: Toolchain): Promise<string[]> {
  if (!toolchain.emulator) return [];
  const result = await execFile(toolchain.emulator, ['-list-avds'], {
    env: envFor(toolchain),
    timeoutMs: 20_000,
  });
  if (result.code !== 0) return [];
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^(INFO|WARNING|ERROR)/i.test(line));
}

async function avdNameForSerial(toolchain: Toolchain, serial: string): Promise<string | undefined> {
  const result = await adb(toolchain, ['-s', serial, 'emu', 'avd', 'name'], { timeoutMs: 10_000 }).catch(
    () => undefined,
  );
  if (!result || result.code !== 0) return undefined;
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && line !== 'OK');
}

async function pickSerial(toolchain: Toolchain, preferred?: string): Promise<string | undefined> {
  const devices = await listDevices(toolchain);
  if (preferred) return devices.some((device) => device.serial === preferred) ? preferred : undefined;
  const online = devices.filter((device) => device.state === 'device');
  return online.find((device) => device.serial.startsWith('emulator-'))?.serial ?? online[0]?.serial;
}

async function isBooted(toolchain: Toolchain, serial: string): Promise<boolean> {
  const result = await adbShell(toolchain, serial, 'getprop sys.boot_completed', { timeoutMs: 10_000 }).catch(
    () => undefined,
  );
  return result?.stdout.trim() === '1';
}

async function waitForBoot(
  toolchain: Toolchain,
  serial: string,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  notify: (status: string) => Promise<void>,
): Promise<boolean> {
  const started = Date.now();
  let lastNotice = 0;
  while (Date.now() - started < timeoutMs && !signal?.aborted) {
    if (await isBooted(toolchain, serial)) return true;
    const elapsed = Date.now() - started;
    if (elapsed - lastNotice >= 15_000) {
      lastNotice = elapsed;
      await notify(`android: waiting for ${serial} to finish booting (${Math.round(elapsed / 1000)}s)`);
    }
    await sleep(2_000, signal);
  }
  return isBooted(toolchain, serial);
}

async function waitForNewDevice(
  toolchain: Toolchain,
  before: Set<string>,
  timeoutMs: number,
  signal: AbortSignal | undefined,
): Promise<string | undefined> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs && !signal?.aborted) {
    const devices = await listDevices(toolchain);
    const fresh = devices.find(
      (device) => device.serial.startsWith('emulator-') && !before.has(device.serial) && device.state === 'device',
    );
    if (fresh) return fresh.serial;
    await sleep(1_500, signal);
  }
  return undefined;
}

/* ------------------------------------------------------------------ repo helpers */

function appPackage(cwd: string): string | undefined {
  const files = [join(cwd, 'android', 'app', 'build.gradle'), join(cwd, 'capacitor.config.ts')];
  for (const file of files) {
    try {
      const text = readFileSync(file, 'utf8');
      const match = /applicationId\s+["']([^"']+)["']/.exec(text) ?? /appId:\s*['"]([^'"]+)['"]/.exec(text);
      if (match) return match[1];
    } catch {
      /* try next file */
    }
  }
  return undefined;
}

function resolveApk(cwd: string, requested?: string): { path: string; exists: boolean; size: number } {
  const explicit = requested ? resolve(cwd, requested) : undefined;
  const candidates = explicit ? [explicit] : [join(cwd, DEBUG_APK), join(cwd, RELEASE_APK)];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return { path: candidate, exists: true, size: statSync(candidate).size };
  }
  return { path: candidates[0], exists: false, size: 0 };
}

function imageInstalled(root: string | undefined, image: string): boolean {
  if (!root) return false;
  const dir = join(root, ...image.split(';'));
  // A partial sdkmanager run can leave an empty directory with only `.installer`; require real payload.
  return existsSync(join(dir, 'package.xml')) || existsSync(join(dir, 'system.img'));
}

function installedImages(root: string | undefined): string[] {
  if (!root) return [];
  const base = join(root, 'system-images');
  if (!existsSync(base)) return [];
  const images: string[] = [];
  for (const api of readdirSync(base, { withFileTypes: true })) {
    if (!api.isDirectory()) continue;
    for (const vendor of readdirSync(join(base, api.name), { withFileTypes: true })) {
      if (!vendor.isDirectory()) continue;
      for (const abi of readdirSync(join(base, api.name, vendor.name), { withFileTypes: true })) {
        if (!abi.isDirectory()) continue;
        const image = `system-images;${api.name};${vendor.name};${abi.name}`;
        if (imageInstalled(root, image)) images.push(image);
      }
    }
  }
  return images;
}

function avdConfigPath(name: string, avdHome: string): string | undefined {
  const direct = join(avdHome, `${name}.avd`, 'config.ini');
  if (existsSync(direct)) return direct;
  const pointer = join(avdHome, `${name}.ini`);
  if (existsSync(pointer)) {
    const match = /^path=(.+)$/m.exec(readFileSync(pointer, 'utf8'));
    if (match) {
      const path = match[1].trim().replace(/\\\\/g, '\\');
      if (existsSync(join(path, 'config.ini'))) return join(path, 'config.ini');
    }
  }
  const fallback = join(defaultAvdHome(), `${name}.avd`, 'config.ini');
  return existsSync(fallback) ? fallback : undefined;
}

function tuneAvdConfig(path: string, ramMb: number): void {
  let text = readFileSync(path, 'utf8');
  const set = (key: string, value: string) => {
    const line = new RegExp(`^${key.replace(/\./g, '\\.')}=.*$`, 'm');
    text = line.test(text) ? text.replace(line, `${key}=${value}`) : `${text.trimEnd()}\n${key}=${value}\n`;
  };
  set('hw.ramSize', String(ramMb));
  set('vm.heapSize', '512');
  set('hw.keyboard', 'yes');
  set('disk.dataPartition.size', '4G');
  set('hw.gpu.enabled', 'yes');
  set('hw.gpu.mode', 'auto');
  writeFileSync(path, text);
}

/* ------------------------------------------------------------------ formatting */

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function tail(text: string, limit = 20_000): string {
  if (!text) return '';
  return text.length > limit ? `…\n${text.slice(-limit)}` : text;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function pngSize(buffer: Buffer): { width: number; height: number } | undefined {
  if (buffer.length < 24 || buffer.toString('ascii', 12, 16) !== 'IHDR') return undefined;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function parseNodes(xml: string): UiNode[] {
  const nodes: UiNode[] = [];
  for (const match of xml.matchAll(/<node\b([^>]*)>/g)) {
    const attrs: Record<string, string> = {};
    for (const attr of match[1].matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[attr[1]] = attr[2];
    nodes.push({ tag: 'node', attrs });
  }
  return nodes;
}

function nodeLabel(node: UiNode): string {
  return node.attrs.text || node.attrs['content-desc'] || '';
}

function centerOf(bounds: string | undefined): string | undefined {
  const match = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(bounds ?? '');
  if (!match) return undefined;
  const x = Math.round((Number(match[1]) + Number(match[3])) / 2);
  const y = Math.round((Number(match[2]) + Number(match[4])) / 2);
  return `${x},${y}`;
}

/* ------------------------------------------------------------------ bootstrap helpers */

async function commandLineToolsUrl(version: string): Promise<string> {
  const response = await fetch('https://dl.google.com/android/repository/repository2-3.xml');
  if (!response.ok) throw new Error(`SDK repository HTTP ${response.status}`);
  const xml = await response.text();
  const platform = process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux';
  const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64';

  if (version !== 'latest') {
    const start = xml.indexOf(`path="cmdline-tools;${version}"`);
    if (start < 0) throw new Error(`cmdline-tools;${version} not found in repository2-3.xml`);
    const block = xml.slice(start, start + 4000);
    const match = new RegExp(`commandlinetools-${platform}[^"<]*\\.zip`).exec(block);
    if (!match) throw new Error(`no ${platform} archive for cmdline-tools;${version}`);
    return `https://dl.google.com/android/repository/${match[0]}`;
  }

  const preferred = new RegExp(`commandlinetools-${platform}(?:_${arch})?-(\\d+)_latest\\.zip`, 'g');
  const anyArch = new RegExp(`commandlinetools-${platform}[^"]*-(\\d+)_latest\\.zip`, 'g');
  const matches = [...xml.matchAll(preferred)].length ? [...xml.matchAll(preferred)] : [...xml.matchAll(anyArch)];
  if (matches.length === 0) throw new Error('command-line tools archive not found in repository2-3.xml');
  const newest = matches.sort((a, b) => Number(b[1]) - Number(a[1]))[0][0];
  return `https://dl.google.com/android/repository/${newest}`;
}

async function downloadFile(
  url: string,
  destination: string,
  signal: AbortSignal | undefined,
  notify: (status: string) => Promise<void>,
): Promise<number> {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error(`download HTTP ${response.status} for ${url}`);
  const total = Number(response.headers.get('content-length') ?? 0);
  mkdirSync(dirname(destination), { recursive: true });
  const handle = openSync(destination, 'w');
  const reader = response.body.getReader();
  let received = 0;
  let lastNotice = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      writeSync(handle, Buffer.from(value));
      received += value.byteLength;
      if (received - lastNotice >= 10 * 1024 * 1024) {
        lastNotice = received;
        await notify(
          `android: downloading ${basename(destination)} — ${formatBytes(received)}${total ? ` / ${formatBytes(total)}` : ''}`,
        );
      }
    }
  } finally {
    closeSync(handle);
  }
  return received;
}

async function ensureCmdlineTools(
  root: string,
  signal: AbortSignal | undefined,
  notify: (status: string) => Promise<void>,
): Promise<{ installed: boolean; path?: string; message: string }> {
  const existing = findSdkTool(root, 'sdkmanager');
  if (existing && isClassicSdkManager(existing)) {
    return { installed: false, path: existing, message: `classic sdkmanager already present: ${existing}` };
  }

  let version = CLASSIC_CMDLINE_TOOLS;
  let url: string;
  try {
    url = await commandLineToolsUrl(version);
  } catch {
    version = 'latest';
    url = await commandLineToolsUrl('latest');
  }
  const work = join(tmpdir(), 'opencode', `cmdline-tools-${Date.now()}`);
  const archive = join(work, basename(new URL(url).pathname));
  mkdirSync(work, { recursive: true });
  await notify(`android: downloading command-line tools from ${url}`);
  try {
    const bytes = await downloadFile(url, archive, signal, notify);
    const extracted = join(work, 'unpacked');
    mkdirSync(extracted, { recursive: true });
    const untar = await execFile('tar', ['-xf', archive, '-C', extracted], {
      timeoutMs: 10 * 60_000,
      signal,
    });
    if (untar.code !== 0) {
      throw new Error(`tar failed: ${tail(untar.stderr, 800)}`);
    }
    const source = join(extracted, 'cmdline-tools');
    if (!existsSync(source)) throw new Error('unexpected archive layout: cmdline-tools/ missing');
    const destination = join(root, 'cmdline-tools', version);
    rmSync(destination, { recursive: true, force: true });
    mkdirSync(dirname(destination), { recursive: true });
    try {
      renameSync(source, destination);
    } catch {
      cpSync(source, destination, { recursive: true });
    }
    const sdkmanager = findSdkTool(root, 'sdkmanager');
    if (!sdkmanager) throw new Error('sdkmanager still missing after extraction');
    return { installed: true, path: sdkmanager, message: `installed ${formatBytes(bytes)} → ${destination}` };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ plugin */

function progressFor(context: unknown): (status: string) => Promise<void> {
  return async (status: string) => {
    const progress = (context as { progress?: (input: { status: string }) => Promise<void> } | undefined)?.progress;
    if (typeof progress !== 'function') return;
    try {
      await progress.call(context, { status });
    } catch {
      /* progress is best-effort */
    }
  };
}

export default Plugin.define({
  id: 'android-emulator',
  setup(ctx) {
    const cwd = ctx.location.directory;
    let settings: Settings = {};
    const ready = (async () => {
      try {
        const stored = await ctx.storage.get('settings');
        if (stored && typeof stored === 'object') settings = { ...(stored as Settings) };
      } catch {
        /* storage is optional */
      }
    })();

    const persist = async () => {
      try {
        await ctx.storage.set('settings', settings);
      } catch {
        /* storage is optional */
      }
    };

    const roots = (overrides: Roots = {}): Roots => ({
      sdkRoot: overrides.sdkRoot ?? settings.sdkRoot,
      avdHome: overrides.avdHome ?? settings.avdHome,
    });

    const toolOptions = { namespace: 'android', codemode: true };
    const serialSchema = {
      type: 'string',
      description: 'adb serial (default: the only online emulator).',
    };

    return ctx.tool.transform((editor) => {
      editor.namespace({
        name: 'android',
        description:
          'Android emulator: SDK/AVD status, boot/stop, APK install & launch, screenshots, UI, input, logcat',
      });

      editor.add({
        name: 'status',
        description:
          'Report the Android toolchain: SDK root, adb/emulator/sdkmanager/avdmanager/java, hardware acceleration, ' +
          'installed AVDs, running devices with boot state, the API 36 system image, and the debug APK. ' +
          'Run this first; it says exactly which bootstrap step is missing.',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            sdkRoot: { type: 'string', description: 'Probe a specific SDK root instead of the detected one.' },
          },
          additionalProperties: false,
        },
        execute: async (input) => {
          await ready;
          const args = (input ?? {}) as { sdkRoot?: string };
          try {
            const configured = roots({ sdkRoot: args.sdkRoot });
            const toolchain = locate(configured);
            const lines = ['android: status', ''];
            lines.push(`SDK root:      ${toolchain.root ?? 'NOT FOUND'}`);
            lines.push(`AVD home:      ${toolchain.avdHome}`);
            lines.push(`adb:           ${toolchain.adb ?? 'missing'}`);
            lines.push(`emulator:      ${toolchain.emulator ?? 'missing'}`);
            lines.push(`sdkmanager:    ${toolchain.sdkmanager ?? 'missing'}`);
            lines.push(`avdmanager:    ${toolchain.avdmanager ?? 'missing'}`);
            lines.push(`java:          ${toolchain.javaHome ?? 'missing'}`);

            if (toolchain.emulator) {
              const accel = await execFile(toolchain.emulator, ['-accel-check'], {
                env: envFor(toolchain),
                timeoutMs: 20_000,
              });
              const accelLines = (accel.stdout || accel.stderr)
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean);
              const summary =
                accelLines.find(
                  (line) =>
                    /(AEHD|WHPX|HAXM|KVM|usable|not supported|installed)/i.test(line) && !/^accel:?$/i.test(line),
                ) ??
                accelLines[0] ??
                'unknown';
              lines.push(`acceleration:  ${summary || 'unknown'}`);
            }

            const avds = await listAvds(toolchain);
            lines.push('', `AVDs (${avds.length}): ${avds.length ? avds.join(', ') : 'none'}`);

            const devices = await listDevices(toolchain);
            if (devices.length === 0) {
              lines.push('devices:      none running');
            } else {
              lines.push(`devices (${devices.length}):`);
              for (const device of devices) {
                const name = device.serial.startsWith('emulator-')
                  ? await avdNameForSerial(toolchain, device.serial)
                  : undefined;
                const booted = device.state === 'device' ? await isBooted(toolchain, device.serial) : false;
                lines.push(
                  `  ${device.serial}  ${device.state}${name ? `  avd=${name}` : ''}${
                    device.state === 'device' ? (booted ? '  booted' : '  booting') : ''
                  }`,
                );
              }
            }

            const images = installedImages(toolchain.root);
            lines.push('', `system images: ${images.length ? images.join(', ') : 'none'}`);
            if (images.length === 0) lines.push(`android_bootstrap will install ${DEFAULT_IMAGE}`);

            const apk = resolveApk(cwd);
            lines.push(
              `debug APK:     ${apk.exists ? `${apk.path} (${formatBytes(apk.size)})` : `missing (${join(cwd, DEBUG_APK)})`}`,
            );
            const pkg = appPackage(cwd);
            lines.push(`app package:   ${pkg ?? 'unknown'}`);

            if (!toolchain.sdkmanager || images.length === 0 || avds.length === 0) {
              lines.push(
                '',
                'next: android_bootstrap — installs cmdline-tools, system image and creates an AVD (idempotent).',
              );
            } else if (devices.every((device) => !device.serial.startsWith('emulator-'))) {
              lines.push('', `next: android_start avd=${avds[0]} — boot the emulator.`);
            }

            return { content: lines.join('\n') };
          } catch (error) {
            return { content: `android_status: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'bootstrap',
        description:
          'One-time (re-runnable) Android emulator setup: installs classic SDK command-line tools when missing, ' +
          'accepts SDK licenses, installs a system image (default AOSP API 36 x86_64) plus platform-tools/emulator ' +
          'when missing, and creates an AVD. The AOSP image is ~0.8 GB; pass google_apis for Play services. ' +
          'Persists sdkRoot/avdHome for later tools.',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            sdkRoot: {
              type: 'string',
              description: 'SDK root to install into (default: detected or platform default).',
            },
            avdHome: {
              type: 'string',
              description: 'AVD home directory (default: existing ANDROID_AVD_HOME or ~/.android/avd).',
            },
            image: {
              type: 'string',
              description:
                `System image package. Default ${DEFAULT_IMAGE} (AOSP, ~0.8 GB); pass ` +
                'system-images;android-36;google_apis;x86_64 (~1.9 GB) when Play services are needed.',
            },
            avd: { type: 'string', description: `AVD name. Default ${DEFAULT_AVD}.` },
            device: { type: 'string', description: `avdmanager device profile. Default ${DEFAULT_DEVICE}.` },
            ramMb: { type: 'number', description: 'Emulator RAM in MB written to config.ini (default by host RAM).' },
            steps: {
              type: 'array',
              items: { type: 'string', enum: ['cli', 'licenses', 'image', 'avd'] },
              description: 'Subset of phases to run. Default: all of them.',
            },
          },
          additionalProperties: false,
        },
        execute: async (input, context) => {
          await ready;
          const args = (input ?? {}) as {
            sdkRoot?: string;
            avdHome?: string;
            image?: string;
            avd?: string;
            device?: string;
            ramMb?: number;
            steps?: string[];
          };
          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
          const notify = progressFor(context);
          const phases = new Set(
            Array.isArray(args.steps) && args.steps.length > 0 ? args.steps : ['cli', 'licenses', 'image', 'avd'],
          );
          const toolchainBefore = locate(roots());
          const sdkRoot =
            cleanPath(args.sdkRoot) ?? cleanPath(settings.sdkRoot) ?? toolchainBefore.root ?? defaultSdkRoot();
          const avdHome =
            cleanPath(args.avdHome) ?? cleanPath(settings.avdHome) ?? toolchainBefore.avdHome ?? defaultAvdHome();
          const image = args.image ?? DEFAULT_IMAGE;
          const avd = args.avd ?? DEFAULT_AVD;
          const device = args.device ?? DEFAULT_DEVICE;
          const ramMb =
            args.ramMb ?? (totalmem() >= 16 * 1024 ** 3 ? 4096 : totalmem() >= 12 * 1024 ** 3 ? 3072 : 2048);
          const report: string[] = [`android: bootstrap`, `SDK root: ${sdkRoot}`, `AVD home: ${avdHome}`, ''];

          try {
            mkdirSync(sdkRoot, { recursive: true });
            mkdirSync(avdHome, { recursive: true });
            settings = { ...settings, sdkRoot, avdHome };
            await persist();

            if (phases.has('cli')) {
              await notify('android: checking SDK command-line tools');
              const cli = await ensureCmdlineTools(sdkRoot, signal, notify);
              report.push(`[cli] ${cli.installed ? 'installed' : 'skipped'} — ${cli.message}`);
            }

            const toolchain = locate({ sdkRoot, avdHome });
            if (phases.has('licenses')) {
              if (!toolchain.sdkmanager) {
                report.push('[licenses] FAILED — sdkmanager missing; run steps=["cli"] first');
              } else {
                await notify('android: accepting SDK licenses');
                const licenses = await execFile(toolchain.sdkmanager, ['--sdk_root=' + sdkRoot, '--licenses'], {
                  env: envFor(toolchain),
                  input: 'y\n'.repeat(200),
                  timeoutMs: 5 * 60_000,
                  signal,
                });
                const accepted = /All SDK package licenses accepted/i.test(licenses.stdout + licenses.stderr);
                report.push(
                  `[licenses] ${licenses.code === 0 || accepted ? 'ok' : 'FAILED'}${
                    accepted ? ' — all licenses accepted' : ` — exit ${licenses.code}`
                  }`,
                );
                if (licenses.code !== 0 && !accepted) report.push(tail(licenses.stderr || licenses.stdout, 1200));
              }
            }

            if (phases.has('image')) {
              if (!toolchain.sdkmanager) {
                report.push('[image] FAILED — sdkmanager missing; run steps=["cli"] first');
              } else if (imageInstalled(sdkRoot, image)) {
                report.push(`[image] skipped — ${image} already installed`);
              } else {
                const packages = [image];
                if (!toolchain.adb) packages.push('platform-tools');
                if (!toolchain.emulator) packages.push('emulator');
                report.push(`[image] installing ${packages.join(', ')} (~1.6 GB, first run can take 10-20 min)…`);
                await notify(`android: sdkmanager --install ${image} (large download)`);
                const install = await execFile(
                  toolchain.sdkmanager,
                  ['--sdk_root=' + sdkRoot, '--install', ...packages],
                  {
                    env: envFor(toolchain),
                    input: 'y\n'.repeat(400),
                    timeoutMs: 90 * 60_000,
                    signal,
                  },
                );
                if (install.code === 0 || imageInstalled(sdkRoot, image)) {
                  report.push('[image] installed');
                } else {
                  report.push(`[image] FAILED — exit ${install.code}`);
                  report.push(tail(install.stderr || install.stdout, 2500));
                }
              }
            }

            const after = locate({ sdkRoot, avdHome });
            if (phases.has('avd')) {
              if (!imageInstalled(sdkRoot, image)) {
                report.push('[avd] FAILED — system image not installed; run steps=["image"] first');
              } else if (!after.avdmanager) {
                report.push('[avd] FAILED — avdmanager missing');
              } else if ((await listAvds(after)).includes(avd)) {
                report.push(`[avd] skipped — ${avd} already exists`);
              } else {
                const baseArgs = [
                  'create',
                  'avd',
                  '--name',
                  avd,
                  '--package',
                  image,
                  '--path',
                  join(avdHome, `${avd}.avd`),
                  '--force',
                ];
                let created = await execFile(after.avdmanager, [...baseArgs, '--device', device], {
                  env: envFor(after),
                  input: 'no\n',
                  timeoutMs: 3 * 60_000,
                  signal,
                });
                if (created.code !== 0 && (await listAvds(after)).every((entry) => entry !== avd)) {
                  created = await execFile(after.avdmanager, baseArgs, {
                    env: envFor(after),
                    input: 'no\n',
                    timeoutMs: 3 * 60_000,
                    signal,
                  });
                }
                if ((await listAvds(after)).includes(avd)) {
                  const configPath = avdConfigPath(avd, avdHome);
                  if (configPath) {
                    tuneAvdConfig(configPath, Math.round(ramMb));
                    report.push(
                      `[avd] created ${avd} (RAM ${Math.round(ramMb)} MB${configPath ? `, ${configPath}` : ''})`,
                    );
                  } else {
                    report.push(`[avd] created ${avd} (config.ini not found for RAM tuning)`);
                  }
                } else {
                  report.push(`[avd] FAILED — exit ${created.code}`);
                  report.push(tail(created.stderr || created.stdout, 2000));
                }
              }
            }

            const final = locate({ sdkRoot, avdHome });
            const avds = await listAvds(final);
            report.push(
              '',
              `sdkmanager: ${final.sdkmanager ?? 'missing'}`,
              `emulator:   ${final.emulator ?? 'missing'}`,
              `adb:        ${final.adb ?? 'missing'}`,
              `AVDs:       ${avds.length ? avds.join(', ') : 'none'}`,
              '',
              avds.length
                ? `next: android_start avd=${avds.includes(avd) ? avd : avds[0]}`
                : 'next: fix the failures above, then run android_status',
            );
            return { content: report.join('\n') };
          } catch (error) {
            return { content: `${report.join('\n')}\n\nandroid_bootstrap: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'start',
        description:
          'Boot an AVD and wait until sys.boot_completed=1. Detached: the emulator keeps running after the tool call. ' +
          'Windowed by default; set headless=true for CI-like runs. Returns the adb serial, timings and emulator log path.',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            avd: { type: 'string', description: 'AVD name (default: the only installed AVD).' },
            headless: { type: 'boolean', description: 'Use -no-window with swiftshader GPU (default false).' },
            cold: { type: 'boolean', description: 'Ignore the saved snapshot (-no-snapshot-load).' },
            wipe: { type: 'boolean', description: 'Wipe user data (-wipe-data). Use for a clean install test.' },
            gpu: { type: 'string', description: 'Override -gpu mode (auto, host, swiftshader_indirect, …).' },
            timeoutSec: { type: 'number', description: `Boot timeout in seconds (default ${BOOT_TIMEOUT_SEC}).` },
          },
          additionalProperties: false,
        },
        execute: async (input, context) => {
          await ready;
          const args = (input ?? {}) as {
            avd?: string;
            headless?: boolean;
            cold?: boolean;
            wipe?: boolean;
            gpu?: string;
            timeoutSec?: number;
          };
          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
          const notify = progressFor(context);
          try {
            const toolchain = locate(roots());
            if (!toolchain.emulator) {
              return { content: 'android_start: emulator not found — run android_bootstrap or android_status.' };
            }
            const avds = await listAvds(toolchain);
            if (avds.length === 0) {
              return { content: 'android_start: no AVDs — run android_bootstrap first.' };
            }
            const avd = args.avd ?? (avds.length === 1 ? avds[0] : undefined);
            if (!avd) {
              return { content: `android_start: pass avd= one of: ${avds.join(', ')}` };
            }
            if (!avds.includes(avd)) {
              return { content: `android_start: AVD "${avd}" not found. Available: ${avds.join(', ')}` };
            }

            const devices = await listDevices(toolchain);
            const running = devices.filter((device) => device.serial.startsWith('emulator-'));
            for (const device of running) {
              if (
                (await avdNameForSerial(toolchain, device.serial)) === avd &&
                (await isBooted(toolchain, device.serial))
              ) {
                return {
                  content: `android_start: "${avd}" is already running as ${device.serial} (booted).`,
                };
              }
            }

            mkdirSync(ARTIFACTS, { recursive: true });
            const logPath = join(ARTIFACTS, `emulator-${avd.replace(/[^\w.-]+/g, '_')}.log`);
            const emulatorArgs = [
              '-avd',
              avd,
              '-no-boot-anim',
              '-no-audio',
              '-netdelay',
              'none',
              '-netspeed',
              'full',
              '-gpu',
              args.gpu ?? (args.headless ? 'swiftshader_indirect' : 'auto'),
            ];
            if (args.headless) emulatorArgs.push('-no-window');
            if (args.cold) emulatorArgs.push('-no-snapshot-load');
            if (args.wipe) emulatorArgs.push('-wipe-data');

            const before = new Set((await listDevices(toolchain)).map((device) => device.serial));
            const logFd = openSync(logPath, 'a');
            writeSync(logFd, `\n=== ${new Date().toISOString()} ${toolchain.emulator} ${emulatorArgs.join(' ')} ===\n`);
            const child = spawnCommand(toolchain.emulator, emulatorArgs, {
              detached: true,
              stdio: ['ignore', logFd, logFd],
              env: envFor(toolchain),
            });
            child.unref();
            closeSync(logFd);

            const timeoutMs = Math.max(30, args.timeoutSec ?? BOOT_TIMEOUT_SEC) * 1000;
            const started = Date.now();
            await notify(`android: waiting for ${avd} to appear in adb`);
            const serial = await waitForNewDevice(toolchain, before, timeoutMs, signal);
            if (!serial) {
              const log = existsSync(logPath) ? tail(readFileSync(logPath, 'utf8'), 2000) : '';
              return {
                content:
                  `android_start: ${avd} did not appear in adb within ${Math.round(timeoutMs / 1000)}s.\n` +
                  `log: ${logPath}\n${log ? `\n${log}` : ''}`,
              };
            }
            const booted = await waitForBoot(toolchain, serial, timeoutMs, signal, notify);
            const seconds = Math.round((Date.now() - started) / 1000);
            if (!booted) {
              const log = existsSync(logPath) ? tail(readFileSync(logPath, 'utf8'), 2000) : '';
              return {
                content:
                  `android_start: ${serial} appeared but did not finish booting within ${Math.round(timeoutMs / 1000)}s.\n` +
                  `log: ${logPath}\n${log ? `\n${log}` : ''}`,
              };
            }
            return {
              content:
                `android: ${avd} booted as ${serial} in ${seconds}s${args.headless ? ' (headless)' : ''}.\n` +
                `log: ${logPath}\nnext: android_install (debug APK) or android_launch.`,
            };
          } catch (error) {
            return { content: `android_start: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'stop',
        description: 'Kill a running emulator with `adb emu kill` and wait until it disappears from adb.',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            serial: serialSchema,
            all: { type: 'boolean', description: 'Stop every running emulator.' },
          },
          additionalProperties: false,
        },
        execute: async (input) => {
          await ready;
          const args = (input ?? {}) as { serial?: string; all?: boolean };
          try {
            const toolchain = locate(roots());
            if (!toolchain.adb) return { content: 'android_stop: adb not found.' };
            const devices = (await listDevices(toolchain)).filter((device) => device.serial.startsWith('emulator-'));
            if (devices.length === 0) return { content: 'android_stop: no emulator is running.' };
            const targets = args.all
              ? devices.map((device) => device.serial)
              : [args.serial ?? (await pickSerial(toolchain))].filter(Boolean);
            if (targets.length === 0) return { content: 'android_stop: emulator not found.' };
            const stopped: string[] = [];
            for (const serial of targets) {
              const result = await adb(toolchain, ['-s', serial as string, 'emu', 'kill'], { timeoutMs: 15_000 });
              const started = Date.now();
              let gone = false;
              while (Date.now() - started < 20_000) {
                const alive = (await listDevices(toolchain)).some((device) => device.serial === serial);
                if (!alive) {
                  gone = true;
                  break;
                }
                await sleep(500);
              }
              stopped.push(
                `${serial}: ${gone ? 'stopped' : `still running (${tail(result.stderr, 200) || 'timeout'})`}`,
              );
            }
            return { content: `android_stop:\n${stopped.join('\n')}` };
          } catch (error) {
            return { content: `android_stop: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'install',
        description:
          'Install an APK on the running emulator with `adb install -r -t` (debug APK by default) and launch the app ' +
          'unless launch=false. Reports the package and the adb result.',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            apk: { type: 'string', description: `APK path relative to the repo. Default ${DEBUG_APK}.` },
            serial: serialSchema,
            launch: { type: 'boolean', description: 'Launch the app after a successful install (default true).' },
            grant: { type: 'boolean', description: 'Grant all runtime permissions (-g).' },
          },
          additionalProperties: false,
        },
        execute: async (input, context) => {
          await ready;
          const args = (input ?? {}) as { apk?: string; serial?: string; launch?: boolean; grant?: boolean };
          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
          const notify = progressFor(context);
          try {
            const toolchain = locate(roots());
            if (!toolchain.adb) return { content: 'android_install: adb not found.' };
            const serial = await pickSerial(toolchain, args.serial);
            if (!serial) return { content: 'android_install: no running device — run android_start first.' };
            const apk = resolveApk(cwd, args.apk);
            if (!apk.exists) {
              return {
                content:
                  `android_install: APK not found: ${apk.path}\n` +
                  'Local builds are unavailable (no gradle); build through the android-apk workflow or provide an apk path.',
              };
            }
            const installArgs = ['-s', serial, 'install', '-r', '-t'];
            if (args.grant) installArgs.push('-g');
            installArgs.push(apk.path);
            await notify(`android: installing ${basename(apk.path)} (${formatBytes(apk.size)}) on ${serial}`);
            const result = await adb(toolchain, installArgs, { timeoutMs: 10 * 60_000, signal });
            const output = tail((result.stdout + result.stderr).trim(), 4000);
            const ok = result.code === 0 && /Success/i.test(output);
            const pkg = appPackage(cwd);
            const lines = [
              `android_install: ${ok ? 'ok' : 'FAILED'} — ${basename(apk.path)} (${formatBytes(apk.size)}) on ${serial}`,
              pkg ? `package: ${pkg}` : '',
              output,
            ].filter(Boolean);

            if (ok && args.launch !== false && pkg) {
              const launched = await launchApp(toolchain, serial, pkg, signal);
              lines.push('', launched);
            } else if (ok) {
              lines.push('', 'next: android_launch');
            }
            if (!ok && /INSTALL_FAILED_UPDATE_INCOMPATIBLE/i.test(output)) {
              lines.push('', 'hint: uninstall the existing build first: adb uninstall <package>.');
            }
            if (!ok && /INSTALL_FAILED_INSUFFICIENT_STORAGE/i.test(output)) {
              lines.push(
                '',
                'hint: the AVD data partition is full — android_start wipe=true or tune disk.dataPartition.size.',
              );
            }
            return { content: lines.join('\n') };
          } catch (error) {
            return { content: `android_install: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'launch',
        description:
          "Start the app's launcher activity with `am start -W` (resolved via `cmd package resolve-activity`, " +
          'monkey fallback) and return the activity output.',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            package: { type: 'string', description: 'Package name (default: capacitor appId / applicationId).' },
            serial: serialSchema,
          },
          additionalProperties: false,
        },
        execute: async (input, context) => {
          await ready;
          const args = (input ?? {}) as { package?: string; serial?: string };
          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
          try {
            const toolchain = locate(roots());
            if (!toolchain.adb) return { content: 'android_launch: adb not found.' };
            const serial = await pickSerial(toolchain, args.serial);
            if (!serial) return { content: 'android_launch: no running device — run android_start first.' };
            const pkg = args.package ?? appPackage(cwd);
            if (!pkg) return { content: 'android_launch: package unknown — pass package= explicitly.' };
            return { content: await launchApp(toolchain, serial, pkg, signal) };
          } catch (error) {
            return { content: `android_launch: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'screenshot',
        description:
          'Capture the emulator screen with `adb exec-out screencap -p` and return the PNG as an image attachment ' +
          '(plus its path and pixel size).',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            serial: serialSchema,
            name: { type: 'string', description: 'File name stem for the PNG in the temp artifacts directory.' },
          },
          additionalProperties: false,
        },
        execute: async (input, context) => {
          await ready;
          const args = (input ?? {}) as { serial?: string; name?: string };
          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
          try {
            const toolchain = locate(roots());
            if (!toolchain.adb) return { content: 'android_screenshot: adb not found.' };
            const serial = await pickSerial(toolchain, args.serial);
            if (!serial) return { content: 'android_screenshot: no running device — run android_start first.' };
            const result = await adb(toolchain, ['-s', serial, 'exec-out', 'screencap', '-p'], {
              binary: true,
              timeoutMs: 60_000,
              signal,
            });
            let png = result.buffer ?? Buffer.alloc(0);
            const signature = png.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
            if (signature > 0) png = png.subarray(signature);
            if (result.code !== 0 || png.length === 0) {
              return { content: `android_screenshot: failed (exit ${result.code}) ${tail(result.stderr, 800)}` };
            }
            mkdirSync(ARTIFACTS, { recursive: true });
            const stem = (args.name ?? `screenshot-${new Date().toISOString().replace(/[:.]/g, '-')}`).replace(
              /[^\w.-]+/g,
              '_',
            );
            const path = join(ARTIFACTS, stem.endsWith('.png') ? stem : `${stem}.png`);
            writeFileSync(path, png);
            const size = pngSize(png);
            return {
              content: [
                {
                  type: 'text',
                  text: `android_screenshot: ${serial} ${size ? `${size.width}x${size.height} ` : ''}${formatBytes(
                    png.length,
                  )} → ${path}`,
                },
                { type: 'file', uri: pathToFileURL(path).href, mime: 'image/png', name: basename(path) },
              ],
            };
          } catch (error) {
            return { content: `android_screenshot: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'ui',
        description:
          'Dump the current UI hierarchy with `uiautomator dump` and return compact nodes: bounds, class, text/' +
          'content-desc, resource-id and clickability, plus ready-to-use tap coordinates for clickable elements. ' +
          'Use this instead of guessing coordinates from a screenshot.',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            serial: serialSchema,
            raw: { type: 'boolean', description: 'Return the raw uiautomator XML instead of the compact list.' },
            limit: { type: 'number', description: 'Maximum nodes to list (default 200).' },
          },
          additionalProperties: false,
        },
        execute: async (input, context) => {
          await ready;
          const args = (input ?? {}) as { serial?: string; raw?: boolean; limit?: number };
          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
          try {
            const toolchain = locate(roots());
            if (!toolchain.adb) return { content: 'android_ui: adb not found.' };
            const serial = await pickSerial(toolchain, args.serial);
            if (!serial) return { content: 'android_ui: no running device — run android_start first.' };
            let dump = await adbShell(toolchain, serial, 'uiautomator dump --compressed /sdcard/window_dump.xml', {
              timeoutMs: 60_000,
              signal,
            });
            if (dump.code !== 0) {
              dump = await adbShell(toolchain, serial, 'uiautomator dump /sdcard/window_dump.xml', {
                timeoutMs: 60_000,
                signal,
              });
            }
            if (dump.code !== 0) {
              return { content: `android_ui: uiautomator dump failed — ${tail(dump.stderr || dump.stdout, 1000)}` };
            }
            const xmlResult = await adb(toolchain, ['-s', serial, 'exec-out', 'cat', '/sdcard/window_dump.xml'], {
              binary: true,
              timeoutMs: 30_000,
              signal,
            });
            const xml = (xmlResult.buffer ?? Buffer.alloc(0)).toString('utf8');
            if (!xml.includes('<hierarchy')) {
              return { content: `android_ui: empty hierarchy — ${tail(xmlResult.stderr, 800)}` };
            }
            if (args.raw) return { content: tail(xml, 60_000) };

            const nodes = parseNodes(xml);
            const limit = Math.min(Math.max(Math.round(args.limit ?? 200), 1), 800);
            const webviewOnly = nodes.length <= 5 && nodes.some((node) => (node.attrs.class ?? '').includes('WebView'));
            const lines = [`android_ui: ${nodes.length} nodes (${serial})`];
            let shown = 0;
            for (const node of nodes) {
              const label = nodeLabel(node);
              const id = node.attrs['resource-id'] ?? '';
              const clickable = node.attrs.clickable === 'true';
              const className = (node.attrs.class ?? '').split('.').pop() ?? '';
              if (!label && !id && !clickable && node.attrs['class'] !== 'android.webkit.WebView') continue;
              if (shown >= limit) break;
              shown += 1;
              const parts = [node.attrs.bounds ?? '', className];
              if (label) parts.push(`"${label.replace(/\s+/g, ' ').slice(0, 120)}"`);
              if (id) parts.push(`id=${id.split('/').pop()}`);
              if (clickable) {
                const center = centerOf(node.attrs.bounds);
                parts.push(`clickable${center ? ` tap@${center}` : ''}`);
              }
              if (node.attrs['content-desc'] && node.attrs['content-desc'] !== label) {
                parts.push(`desc="${node.attrs['content-desc'].slice(0, 100)}"`);
              }
              lines.push(parts.filter(Boolean).join('  '));
            }
            if (nodes.length > shown) lines.push(`… ${nodes.length - shown} more nodes (raise limit or use raw=true)`);
            if (webviewOnly) {
              lines.push(
                '',
                'WebView content is not exposed to uiautomator. Use android_screenshot and tap coordinates from the image.',
              );
            }
            return { content: lines.join('\n') };
          } catch (error) {
            return { content: `android_ui: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'input',
        description:
          'Send input to the emulator: tap, swipe, longpress, text (ASCII via `input text`, spaces become %s) or ' +
          'key (alias like back/home/enter or a full KEYCODE_*).',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            kind: {
              type: 'string',
              enum: ['tap', 'swipe', 'longpress', 'text', 'key'],
              description: 'Input kind.',
            },
            serial: serialSchema,
            x: { type: 'number', description: 'tap/swipe/longpress start X.' },
            y: { type: 'number', description: 'tap/swipe/longpress start Y.' },
            x2: { type: 'number', description: 'swipe end X.' },
            y2: { type: 'number', description: 'swipe end Y.' },
            durationMs: { type: 'number', description: 'swipe duration in ms (default 300).' },
            text: { type: 'string', description: 'text to type (ASCII).' },
            key: { type: 'string', description: 'key alias (back/home/enter/tab/delete/power/wakeup) or KEYCODE_*.' },
          },
          required: ['kind'],
          additionalProperties: false,
        },
        execute: async (input, context) => {
          await ready;
          const args = (input ?? {}) as {
            kind: 'tap' | 'swipe' | 'longpress' | 'text' | 'key';
            serial?: string;
            x?: number;
            y?: number;
            x2?: number;
            y2?: number;
            durationMs?: number;
            text?: string;
            key?: string;
          };
          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
          try {
            const toolchain = locate(roots());
            if (!toolchain.adb) return { content: 'android_input: adb not found.' };
            const serial = await pickSerial(toolchain, args.serial);
            if (!serial) return { content: 'android_input: no running device — run android_start first.' };

            const keys: Record<string, string> = {
              back: 'KEYCODE_BACK',
              home: 'KEYCODE_HOME',
              enter: 'KEYCODE_ENTER',
              tab: 'KEYCODE_TAB',
              delete: 'KEYCODE_DEL',
              power: 'KEYCODE_POWER',
              wakeup: 'KEYCODE_WAKEUP',
              menu: 'KEYCODE_MENU',
              recent: 'KEYCODE_APP_SWITCH',
              apps: 'KEYCODE_APP_SWITCH',
            };
            let command: string;
            if (args.kind === 'tap') {
              if (args.x === undefined || args.y === undefined) {
                return { content: 'android_input: tap needs x and y.' };
              }
              command = `input tap ${Math.round(args.x)} ${Math.round(args.y)}`;
            } else if (args.kind === 'swipe') {
              if (args.x2 === undefined || args.y2 === undefined) {
                return { content: 'android_input: swipe needs x2 and y2.' };
              }
              command = `input swipe ${Math.round(args.x ?? 0)} ${Math.round(args.y ?? 0)} ${Math.round(
                args.x2,
              )} ${Math.round(args.y2)} ${Math.round(args.durationMs ?? 300)}`;
            } else if (args.kind === 'longpress') {
              command = `input swipe ${Math.round(args.x ?? 0)} ${Math.round(args.y ?? 0)} ${Math.round(
                args.x ?? 0,
              )} ${Math.round(args.y ?? 0)} ${Math.round(args.durationMs ?? 800)}`;
            } else if (args.kind === 'text') {
              if (!args.text) return { content: 'android_input: text is empty.' };
              const escaped = args.text.replace(/ /g, '%s').replace(/'/g, `'\\''`);
              command = `input text '${escaped}'`;
            } else {
              if (!args.key) return { content: 'android_input: key is empty.' };
              const key = keys[args.key.toLowerCase()] ?? args.key.toUpperCase();
              command = `input keyevent ${key}`;
            }
            const result = await adbShell(toolchain, serial, command, { timeoutMs: 30_000, signal });
            const output = tail((result.stdout + result.stderr).trim(), 1000);
            return {
              content: `android_input: ${result.code === 0 ? 'ok' : `exit ${result.code}`} — ${command}${
                output ? `\n${output}` : ''
              }`,
            };
          } catch (error) {
            return { content: `android_input: ${errorText(error)}` };
          }
        },
      });

      editor.add({
        name: 'logcat',
        description:
          'Return the last N logcat lines (`logcat -d -v time -t N`), optionally filtered by tag, app pid, or a ' +
          'case-insensitive regex. Clears the buffer first with clear=true.',
        options: toolOptions,
        input: {
          type: 'object',
          properties: {
            serial: serialSchema,
            lines: { type: 'number', description: 'Number of lines (default 300, max 2000).' },
            filter: { type: 'string', description: 'Case-insensitive regex applied to each line.' },
            tag: { type: 'string', description: 'logcat tag filter (-s TAG), e.g. Capacitor/Console.' },
            app: { type: 'boolean', description: 'Scope to the app pid (from `pidof <package>`).' },
            clear: { type: 'boolean', description: 'Clear the log buffer before reading.' },
          },
          additionalProperties: false,
        },
        execute: async (input, context) => {
          await ready;
          const args = (input ?? {}) as {
            serial?: string;
            lines?: number;
            filter?: string;
            tag?: string;
            app?: boolean;
            clear?: boolean;
          };
          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
          try {
            const toolchain = locate(roots());
            if (!toolchain.adb) return { content: 'android_logcat: adb not found.' };
            const serial = await pickSerial(toolchain, args.serial);
            if (!serial) return { content: 'android_logcat: no running device — run android_start first.' };
            if (args.clear) await adb(toolchain, ['-s', serial, 'logcat', '-c'], { timeoutMs: 15_000 });

            let pid: string | undefined;
            if (args.app) {
              const pkg = appPackage(cwd);
              if (!pkg) return { content: 'android_logcat: app=true but package unknown.' };
              const result = await adbShell(toolchain, serial, `pidof ${pkg}`, { timeoutMs: 15_000 });
              pid = result.stdout.trim().split(/\s+/)[0];
              if (!pid) return { content: `android_logcat: ${pkg} is not running (pidof returned nothing).` };
            }

            const lines = Math.min(Math.max(Math.round(args.lines ?? 300), 1), 2000);
            const logArgs = ['-s', serial, 'logcat', '-d', '-v', 'time', '-t', String(lines)];
            if (args.tag) logArgs.push('-s', args.tag);
            if (pid) logArgs.push(`--pid=${pid}`);
            const result = await adb(toolchain, logArgs, { timeoutMs: 60_000, signal });
            let text = result.stdout;
            if (args.filter) {
              const matcher = new RegExp(args.filter, 'i');
              text = text
                .split(/\r?\n/)
                .filter((line) => matcher.test(line))
                .join('\n');
            }
            const header = `android_logcat: ${serial}${args.app ? ` app pid ${pid}` : ''}${args.tag ? ` tag ${args.tag}` : ''}`;
            return { content: `${header}\n${tail(text.trim(), 30_000) || '(empty)'}` };
          } catch (error) {
            return { content: `android_logcat: ${errorText(error)}` };
          }
        },
      });
    });
  },
});

/* ------------------------------------------------------------------ launch helper */

async function launchApp(toolchain: Toolchain, serial: string, pkg: string, signal?: AbortSignal): Promise<string> {
  const resolved = await adbShell(
    toolchain,
    serial,
    `cmd package resolve-activity --brief --user 0 -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p ${pkg}`,
    { timeoutMs: 30_000, signal },
  );
  const component = resolved.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[\w.]+\/[\w.$]+$/.test(line))
    .pop();

  if (component) {
    const started = await adbShell(toolchain, serial, `am start -W -n ${component}`, {
      timeoutMs: 60_000,
      signal,
    });
    const output = tail((started.stdout + started.stderr).trim(), 3000);
    return `android_launch: ${started.code === 0 ? 'ok' : `exit ${started.code}`} — ${component}\n${output}`;
  }

  const monkey = await adbShell(toolchain, serial, `monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`, {
    timeoutMs: 60_000,
    signal,
  });
  const output = tail((monkey.stdout + monkey.stderr).trim(), 3000);
  return `android_launch: ${monkey.code === 0 ? 'ok (monkey)' : `exit ${monkey.code}`} — ${pkg}\n${output}`;
}
