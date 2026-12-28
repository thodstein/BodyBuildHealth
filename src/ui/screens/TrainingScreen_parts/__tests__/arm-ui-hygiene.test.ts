/**
 * arm-ui-hygiene.test.ts — статический гейт ARM-исходников (UI + движок):
 *  - нет пустых `catch {}` без объяснения (каждый перехват обязан содержать комментарий);
 *  - нет `console.log(` / `debugger` (отладка не уезжает в прод);
 *  - 3D-классификатор демо `isArm3dDemoKind` один на UI и движок (brick = 3D как talktofit).
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const UI_DIR = path.join(ROOT, 'src/ui/screens/TrainingScreen_parts');
const ENGINE_DIR = path.join(ROOT, 'src/engines/arm');
const DATA_DIR = path.join(ROOT, 'src/data/biomechanics');

function walkTs(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const rel = (file: string): string => path.relative(ROOT, file).replace(/\\/g, '/');

const uiArmFiles = walkTs(UI_DIR).filter((f) => /^(arm|Arm|BiomechanicsArm)[^/\\]*\.(ts|tsx)$/.test(path.basename(f)));
const engineArmFiles = walkTs(ENGINE_DIR);
const dataArmFiles = walkTs(DATA_DIR).filter((f) => /^arm-.*\.ts$/.test(path.basename(f)));
const ARM_FILES = [...uiArmFiles, ...engineArmFiles, ...dataArmFiles];

const EMPTY_CATCH_RE = /catch\s*(\([^)]*\))?\s*\{\s*\}/g;

/** Снимает комментарии, чтобы не ловить `console.log`/`debugger` в тексте комментариев. */
const stripComments = (text: string): string =>
  text
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\/\/.*$/, ''))
    .join('\n');

const lineOf = (src: string, index: number): number => src.slice(0, index).split('\n').length;

describe('ARM UI гигиена исходников', () => {
  it('скан покрывает ARM-файлы UI, движка и данных', () => {
    expect(ARM_FILES.length).toBeGreaterThan(50);
    expect(uiArmFiles.some((f) => /ArmAutoConstructor\.tsx$/.test(f))).toBe(true);
    expect(uiArmFiles.some((f) => /ArmDiagnosticsHub\.tsx$/.test(f))).toBe(true);
    expect(engineArmFiles.some((f) => /arm-exercise-guide\.ts$/.test(f))).toBe(true);
    expect(ARM_FILES.every((f) => !/__tests__/.test(rel(f)))).toBe(true);
  });

  it('нет пустых catch {} — у каждого перехвата есть объяснение', () => {
    const offenders: string[] = [];
    for (const file of ARM_FILES) {
      const src = readFileSync(file, 'utf8');
      const lines = src.split('\n');
      EMPTY_CATCH_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = EMPTY_CATCH_RE.exec(src))) {
        const ln = lineOf(src, m.index);
        offenders.push(`${rel(file)}:${ln}: ${(lines[ln - 1] || '').trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('нет console.log и debugger в ARM-исходниках', () => {
    const offenders: string[] = [];
    for (const file of ARM_FILES) {
      const code = stripComments(readFileSync(file, 'utf8'));
      code.split('\n').forEach((line, i) => {
        if (/console\.log\s*\(/.test(line) || /\bdebugger\b/.test(line)) {
          offenders.push(`${rel(file)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it('console.warn допускается только в arm-split-patterns.ts (диагностика инварианта сплитов)', () => {
    const offenders: string[] = [];
    for (const file of ARM_FILES) {
      if (/arm-split-patterns\.ts$/.test(rel(file))) continue;
      const code = stripComments(readFileSync(file, 'utf8'));
      code.split('\n').forEach((line, i) => {
        if (/console\.(warn|error|info|debug)\s*\(/.test(line)) {
          offenders.push(`${rel(file)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it('3D-классификатор демо один: isArm3dDemoKind в data, UI и движке (brick = talktofit = 3D)', () => {
    const dataSrc = readFileSync(path.join(ROOT, 'src/data/exercise-arm-media.ts'), 'utf8');
    expect(dataSrc).toMatch(
      /export function isArm3dDemoKind\(kind: string\): boolean\s*\{\s*return kind === 'talktofit' \|\| kind === 'brick';/,
    );
    const consumers = [
      'src/ui/screens/TrainingScreen_parts/arm-exercise-media.tsx',
      'src/ui/screens/TrainingScreen_parts/arm-exercise-library-v2.tsx',
      'src/engines/arm/arm-exercise-guide.ts',
    ];
    for (const relPath of consumers) {
      const src = readFileSync(path.join(ROOT, relPath), 'utf8');
      expect(src, relPath).toMatch(/isArm3dDemoKind\(/);
      // Локальные копии правила (`kind === 'talktofit'` / `|| 'brick'`) не возвращаем.
      expect(src, relPath).not.toMatch(/===\s*['"](?:talktofit|brick)['"]/);
      expect(src, relPath).not.toMatch(/['"](?:talktofit|brick)['"]\s*\|\||\|\|\s*['"](?:talktofit|brick)['"]/);
    }
  });
});
