#!/usr/bin/env node
/**
 * motion-gauntlet.mjs — VX-05 (волна 34): офлайн-процесс «gauntlet» для проверки motion-контента
 * по мотивам донора Booca All Sports (числа → проверки → независимый экзаменатор → починка;
 * docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md, docs/MOTION-GAUNTLET-PROCESS-2027-01-02.md).
 *
 * Что делает (без сети):
 *  1. Находит ВСЕ `src/data/biomechanics/motion-sim/*.spec.json` (сейчас 24) и каждую запускает
 *     через официальный валидатор `.opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs`
 *     (дочерний процесс; exit-код и вывод разбираются в findings).
 *  2. Независимые числовые проверки по сырому JSON (своим кодом, не доверяя только валидатору):
 *     • фазы покрывают 0..100 без разрывов (первая 0, последняя 100, строго возрастают, 0..100);
 *     • ключевые точки кривых суставов в пределах minDeg..maxDeg (keys[] или start/bottom/end);
 *     • lineOfAction === 'PULL' у всех мышц;
 *     • modelScope === 'FULL_BODY' → bodyCoverage 8/8 регионов из каталога full-body-joints.json.
 *  3. Данные Booca (`src/data/booca/fitness-motions.json`, VX-01): паки — frames/fps/duration,
 *     фазы паков валидны (start < end, ≥ 0, в пределах duration = frames/fps, покрытие с 0 без
 *     разрывов/перехлёстов), движения/группы/тиры и наличие скачанных постеров.
 *  4. Формирует отчёт экзаменатора: findings `{ severity: 'error'|'warn'|'info', area, message, target }`.
 *     error → exit 1; иначе exit 0.
 *
 * Команды:
 *   node scripts/motion-gauntlet.mjs                 человекочитаемая сводка
 *   node scripts/motion-gauntlet.mjs --json          машинный JSON в stdout (детерминированный)
 *   node scripts/motion-gauntlet.mjs --report <path> записать markdown-отчёт (по умолчанию в репо НЕ пишет)
 *   node scripts/motion-gauntlet.mjs --help
 *
 * Честные границы: визуальная проверка рендера/«картинок» и независимый человек-экзаменатор
 * (вердикт good/repaired/fix/wrong) офлайн-скриптом НЕ заменяются — см. docs/MOTION-GAUNTLET-PROCESS-2027-01-02.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const SPECS_DIR = path.join(ROOT, 'src', 'data', 'biomechanics', 'motion-sim');
export const SPECS_REL_DIR = 'src/data/biomechanics/motion-sim';
export const VALIDATOR = path.join(
  ROOT,
  '.opencode',
  'skills',
  'biomechanics-motion-sim',
  'scripts',
  'validate-motion-spec.mjs',
);
export const FULL_BODY_JOINTS = path.join(ROOT, 'src', 'data', 'biomechanics', 'full-body-joints.json');
export const BOOCA_DATA = path.join(ROOT, 'src', 'data', 'booca', 'fitness-motions.json');
export const BOOCA_DATA_REL = 'src/data/booca/fitness-motions.json';
export const BOOCA_POSTER_ROOT = path.join(ROOT, 'public', 'exercise-media', 'booca');
export const PROCESS_DOC = 'docs/MOTION-GAUNTLET-PROCESS-2027-01-02.md';

const BOOCA_TIERS = new Set(['verified', 'partly', 'calculated']);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNum(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function makeFinding(severity, area, message, target) {
  return { severity, area, message: String(message), target: String(target) };
}

function collapseWhitespace(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function readJsonFile(file) {
  try {
    return { ok: true, value: JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')), error: null };
  } catch (e) {
    return { ok: false, value: null, error: e instanceof Error ? e.message : String(e) };
  }
}

function loadRegions() {
  const res = readJsonFile(FULL_BODY_JOINTS);
  if (!res.ok || !isRecord(res.value) || !Array.isArray(res.value.regions)) return [];
  return res.value.regions.filter((r) => typeof r === 'string' && r.trim());
}

/**
 * Независимые числовые проверки спецификации движения (чистая функция, без процессов/сети).
 * Возвращает { findings, ok, summary } — summary для info-строки отчёта экзаменатора.
 */
export function evaluateSpecNumbers(spec, target, regions) {
  const findings = [];
  const fail = (area, message) => findings.push(makeFinding('error', area, message, target));
  if (!isRecord(spec)) {
    fail('spec', 'корень спецификации должен быть объектом');
    return { findings, ok: false, summary: 'спека не объект' };
  }
  const parts = [];
  let ok = true;
  const markFail = (area, message) => {
    ok = false;
    fail(area, message);
  };

  // 1) Фазы: 0..100 без разрывов (первая 0, последняя 100, строго возрастают).
  const phases = spec.phases;
  if (!Array.isArray(phases) || phases.length < 2) {
    markFail('phases', 'phases: нужно минимум 2 фазы');
    parts.push('фазы: ошибки');
  } else {
    const pcts = phases.map((p) => (isRecord(p) ? p.phasePct : NaN));
    let phasesOk = true;
    const badPhase = (message) => {
      phasesOk = false;
      markFail('phases', message);
    };
    if (!isFiniteNum(pcts[0]) || pcts[0] !== 0) badPhase(`первая фаза должна быть 0% (сейчас ${String(pcts[0])})`);
    if (!isFiniteNum(pcts[pcts.length - 1]) || pcts[pcts.length - 1] !== 100) {
      badPhase(`последняя фаза должна быть 100% (сейчас ${String(pcts[pcts.length - 1])})`);
    }
    for (let i = 0; i < phases.length; i++) {
      const phase = phases[i];
      const pct = pcts[i];
      if (!isRecord(phase)) {
        badPhase(`phases[${i}]: объект`);
        continue;
      }
      if (typeof phase.labelRu !== 'string' || !phase.labelRu.trim()) {
        badPhase(`phases[${i}].labelRu: непустая строка`);
      }
      if (!isFiniteNum(pct) || pct < 0 || pct > 100) {
        badPhase(`phases[${i}].phasePct вне 0..100: ${String(pct)}`);
        continue;
      }
      if (i > 0 && isFiniteNum(pcts[i - 1]) && pct <= pcts[i - 1]) {
        badPhase(`phases[${i}].phasePct=${pct} не больше предыдущей ${pcts[i - 1]} (разрыв/дубль)`);
      }
    }
    parts.push(phasesOk ? `фазы 0..100 OK (${phases.length})` : 'фазы: ошибки');
  }

  // 2) Ключевые точки кривых суставов в пределах minDeg..maxDeg.
  const joints = spec.joints;
  if (!Array.isArray(joints) || joints.length === 0) {
    markFail('curves', 'joints: нет суставов для проверки кривых');
    parts.push('кривые: ошибки');
  } else {
    let curvesOk = true;
    let checkedPoints = 0;
    const badCurve = (message) => {
      curvesOk = false;
      markFail('curves', message);
    };
    joints.forEach((joint, i) => {
      if (!isRecord(joint)) {
        badCurve(`joints[${i}]: объект`);
        return;
      }
      const label = `${typeof joint.joint === 'string' ? joint.joint : `joints[${i}]`}${
        typeof joint.dof === 'string' ? `.${joint.dof}` : ''
      }`;
      const minDeg = isFiniteNum(joint.minDeg) ? joint.minDeg : null;
      const maxDeg = isFiniteNum(joint.maxDeg) ? joint.maxDeg : null;
      if (joint.minDeg !== undefined && minDeg === null) badCurve(`${label}: minDeg не число`);
      if (joint.maxDeg !== undefined && maxDeg === null) badCurve(`${label}: maxDeg не число`);
      if (minDeg !== null && maxDeg !== null && minDeg >= maxDeg) {
        badCurve(`${label}: minDeg=${minDeg} >= maxDeg=${maxDeg}`);
      }
      const checkDeg = (where, value) => {
        if (!isFiniteNum(value)) {
          badCurve(`${label}: ${where} не число (${String(value)})`);
          return;
        }
        checkedPoints += 1;
        if (minDeg !== null && value < minDeg - 1e-6) {
          badCurve(`${label}: ${where}=${value} ниже minDeg=${minDeg}`);
        }
        if (maxDeg !== null && value > maxDeg + 1e-6) {
          badCurve(`${label}: ${where}=${value} выше maxDeg=${maxDeg}`);
        }
      };
      const curve = joint.curve;
      if (!isRecord(curve)) {
        badCurve(`${label}: нет curve`);
        return;
      }
      if (Array.isArray(curve.keys)) {
        if (curve.keys.length < 2) badCurve(`${label}: curve.keys — минимум 2 точки`);
        let prevPct = -Infinity;
        curve.keys.forEach((key, ki) => {
          if (!isRecord(key)) {
            badCurve(`${label}: keys[${ki}] — объект`);
            return;
          }
          if (!isFiniteNum(key.phasePct) || key.phasePct < 0 || key.phasePct > 100) {
            badCurve(`${label}: keys[${ki}].phasePct вне 0..100`);
          } else if (key.phasePct <= prevPct) {
            badCurve(`${label}: keys[${ki}].phasePct не возрастает`);
          } else {
            prevPct = key.phasePct;
          }
          checkDeg(`keys[${ki}].deg`, key.deg);
        });
      } else {
        checkDeg('curve.startDeg', curve.startDeg);
        checkDeg('curve.bottomDeg', curve.bottomDeg);
        checkDeg('curve.endDeg', curve.endDeg);
      }
    });
    parts.push(curvesOk ? `кривые в min..max OK (${checkedPoints} точек)` : 'кривые: ошибки');
  }

  // 3) Мышцы только тянут: lineOfAction === 'PULL'.
  const muscles = spec.muscles;
  if (!Array.isArray(muscles) || muscles.length === 0) {
    markFail('pull-only', 'muscles: нет мышц');
    parts.push('PULL: ошибки');
  } else {
    let pullOk = true;
    muscles.forEach((muscle, i) => {
      if (!isRecord(muscle)) {
        pullOk = false;
        markFail('pull-only', `muscles[${i}]: объект`);
        return;
      }
      if (muscle.lineOfAction !== 'PULL') {
        pullOk = false;
        markFail(
          'pull-only',
          `muscles[${i}] ${typeof muscle.bundleId === 'string' ? muscle.bundleId : ''}: lineOfAction=${String(muscle.lineOfAction)} (нужно PULL)`,
        );
      }
    });
    parts.push(pullOk ? `PULL OK (${muscles.length} мышц)` : 'PULL: ошибки');
  }

  // 4) FULL_BODY → bodyCoverage 8/8 регионов без дублей/неизвестных.
  const expectedRegions = Array.isArray(regions) ? regions.filter((r) => typeof r === 'string') : [];
  if (spec.modelScope === 'FULL_BODY') {
    const coverage = spec.bodyCoverage;
    let coverageOk = true;
    const badCoverage = (message) => {
      coverageOk = false;
      markFail('body-coverage', message);
    };
    if (!Array.isArray(coverage) || coverage.length === 0) {
      badCoverage('modelScope=FULL_BODY: bodyCoverage не задан');
    } else {
      const unique = new Set(coverage);
      if (unique.size !== coverage.length) badCoverage('bodyCoverage: дубликаты регионов');
      if (expectedRegions.length > 0) {
        for (const region of coverage) {
          if (!expectedRegions.includes(region)) badCoverage(`bodyCoverage: неизвестный регион ${String(region)}`);
        }
        const missing = expectedRegions.filter((region) => !coverage.includes(region));
        if (missing.length > 0) {
          badCoverage(
            `modelScope=FULL_BODY: в bodyCoverage не хватает регионов ${missing.join(', ')} (${coverage.length}/${expectedRegions.length})`,
          );
        } else if (coverage.length === expectedRegions.length) {
          parts.push(`покрытие тела ${coverage.length}/${expectedRegions.length} OK`);
        } else {
          badCoverage(`bodyCoverage: ${coverage.length} регионов при ожидаемых ${expectedRegions.length}`);
        }
      } else if (coverage.length > 0) {
        parts.push(`покрытие тела ${coverage.length} регионов (каталог регионов недоступен)`);
      }
    }
    if (!coverageOk && parts.every((p) => !p.startsWith('покрытие тела: ошибки'))) parts.push('покрытие тела: ошибки');
  } else {
    parts.push(`scope=${String(spec.modelScope ?? 'REGIONAL')} (8/8 не требуется)`);
  }

  return { findings, ok, summary: parts.join('; ') };
}

/** Запуск официального валидатора спецификации как дочернего процесса. */
function runValidator(specPath, relTarget) {
  const findings = [];
  if (!fs.existsSync(VALIDATOR)) {
    findings.push(
      makeFinding('error', 'validator', `валидатор не найден: ${path.relative(ROOT, VALIDATOR)}`, relTarget),
    );
    return { findings, ok: false, summary: 'валидатор не найден' };
  }
  const res = spawnSync(process.execPath, [VALIDATOR, specPath], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  if (res.error) {
    findings.push(makeFinding('error', 'validator', `ошибка запуска валидатора: ${res.error.message}`, relTarget));
    return { findings, ok: false, summary: 'ошибка запуска валидатора' };
  }
  const stdout = res.stdout || '';
  const stderr = res.stderr || '';
  if (res.status !== 0) {
    const message = collapseWhitespace(`${stderr} ${stdout}`).slice(0, 700) || `exit ${String(res.status)}`;
    findings.push(
      makeFinding('error', 'validator', `валидатор вернул exit ${String(res.status)}: ${message}`, relTarget),
    );
    return { findings, ok: false, summary: `FAIL (exit ${String(res.status)})` };
  }
  const okLine = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith('[validate-motion-spec] OK:'));
  const summary = okLine ? okLine.replace('[validate-motion-spec] OK:', '').trim() : 'OK';
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('NOTE:')) continue;
    // Ожидаемая граница: engineExtensions (сверх 7 legacy JointKey/34 пучков) — это норма, не предупреждение.
    if (/расширение движка/.test(trimmed)) continue;
    findings.push(makeFinding('warn', 'validator', trimmed.slice(0, 400), relTarget));
  }
  return { findings, ok: true, summary };
}

/** Полная проверка одной спеки: валидатор + независимые числовые проверки + info-строка. */
export function evaluateSpecFile(specPath, relTarget, regions) {
  const parsed = readJsonFile(specPath);
  if (!parsed.ok) {
    return {
      passed: false,
      summary: 'JSON не разобран',
      findings: [makeFinding('error', 'spec', `JSON не разобран: ${parsed.error}`, relTarget)],
    };
  }
  const validator = runValidator(specPath, relTarget);
  const numeric = evaluateSpecNumbers(parsed.value, relTarget, regions);
  const passed = validator.ok && numeric.ok && numeric.findings.every((f) => f.severity !== 'error');
  const findings = [];
  if (validator.ok && passed) {
    findings.push(makeFinding('info', 'spec', `OK: ${validator.summary} — ${numeric.summary}`, relTarget));
  } else if (validator.ok) {
    findings.push(makeFinding('info', 'validator', `валидатор OK: ${validator.summary}`, relTarget));
  }
  findings.push(...validator.findings, ...numeric.findings);
  return { passed, summary: validator.ok ? numeric.summary : validator.summary, findings };
}

/**
 * Проверка данных Booca (VX-01): группы/тиры/уникальность slug, паки и фазы:
 * start < end, start ≥ 0, в пределах duration = frames/fps, покрытие с 0 без разрывов/перехлёстов,
 * ссылки motion.pack → пак, а motion.image → существующий файл постера.
 */
export function evaluateBoocaData(raw, opts = {}) {
  const target = opts.target ?? BOOCA_DATA_REL;
  const posterRoot = opts.posterRoot ?? BOOCA_POSTER_ROOT;
  const checkImages = opts.checkImages !== false;
  const findings = [];
  const fail = (area, message) => findings.push(makeFinding('error', area, message, target));
  if (!isRecord(raw)) {
    fail('booca', 'корень данных Booca должен быть объектом');
    return { findings, stats: { motions: 0, groups: 0, packs: 0, packsOk: 0 } };
  }
  const stats = { motions: 0, groups: 0, packs: 0, packsOk: 0 };
  const slugs = new Set();
  const packIds = new Set();
  const packs = Array.isArray(raw.packs) ? raw.packs : [];
  if (packs.length === 0) fail('booca', 'packs: нет паков');

  packs.forEach((pack, pi) => {
    if (!isRecord(pack)) {
      fail('booca-packs', `packs[${pi}]: объект`);
      return;
    }
    let packOk = true;
    const badPack = (message) => {
      packOk = false;
      fail('booca-packs', message);
    };
    const id = typeof pack.id === 'string' && pack.id.trim() ? pack.id.trim() : `packs[${pi}]`;
    const frames = pack.frames;
    const fps = pack.fps;
    if (typeof pack.id !== 'string' || !pack.id.trim()) {
      badPack(`${id}: пустой id`);
    } else if (packIds.has(pack.id)) {
      badPack(`${id}: дубликат пака`);
    } else {
      packIds.add(pack.id);
    }
    if (!isFiniteNum(frames) || frames <= 0) {
      badPack(`${id}: frames должно быть > 0 (${String(frames)})`);
      return;
    }
    if (!isFiniteNum(fps) || fps <= 0) {
      badPack(`${id}: fps должно быть > 0 (${String(fps)})`);
      return;
    }
    const duration = frames / fps;
    if (isFiniteNum(pack.durationSec) && Math.abs(pack.durationSec - duration) > 0.001) {
      badPack(`${id}: durationSec=${pack.durationSec} ≠ frames/fps=${duration.toFixed(3)}`);
    }
    if (!Array.isArray(pack.phases) || pack.phases.length === 0) {
      badPack(`${id}: phases — непустой массив`);
      return;
    }
    let prevEnd = null;
    pack.phases.forEach((phase, phi) => {
      if (!isRecord(phase)) {
        badPack(`${id}: phases[${phi}] — объект`);
        return;
      }
      const label = typeof phase.label === 'string' && phase.label.trim() ? phase.label.trim() : `phases[${phi}]`;
      const start = phase.startSec;
      const end = phase.endSec;
      if (typeof phase.label !== 'string' || !phase.label.trim()) {
        badPack(`${id}: phases[${phi}].label — непустая строка`);
      }
      if (!isFiniteNum(start) || !isFiniteNum(end)) {
        badPack(`${id}.${label}: startSec/endSec должны быть числами`);
        prevEnd = null;
        return;
      }
      if (start < 0) badPack(`${id}.${label}: startSec=${start} < 0 (отрицательное время)`);
      if (end <= start) badPack(`${id}.${label}: endSec=${end} ≤ startSec=${start} (нужно start < end)`);
      if (end > duration + 1e-6) {
        badPack(`${id}.${label}: endSec=${end} > duration=${duration.toFixed(3)} (frames/fps)`);
      }
      if (phi === 0 && start > 1e-6) badPack(`${id}.${label}: первая фаза начинается с ${start}, а не с 0`);
      if (phi > 0 && prevEnd !== null && Math.abs(start - prevEnd) > 1e-6) {
        badPack(`${id}.${label}: startSec=${start} ≠ конец предыдущей фазы ${prevEnd} (разрыв/перехлёст)`);
      }
      prevEnd = end;
    });
    if (packOk) stats.packsOk += 1;
  });
  stats.packs = packs.length;

  const groups = Array.isArray(raw.groups) ? raw.groups : [];
  if (groups.length === 0) fail('booca', 'groups: нет групп');
  stats.groups = groups.length;
  groups.forEach((group, gi) => {
    if (!isRecord(group)) {
      fail('booca', `groups[${gi}]: объект`);
      return;
    }
    const gid = typeof group.id === 'string' && group.id.trim() ? group.id.trim() : `groups[${gi}]`;
    if (!Array.isArray(group.motions) || group.motions.length === 0) {
      fail('booca', `${gid}: motions — непустой массив`);
      return;
    }
    group.motions.forEach((motion, mi) => {
      if (!isRecord(motion)) {
        fail('booca', `${gid}.motions[${mi}]: объект`);
        return;
      }
      stats.motions += 1;
      const where = `${gid}.${typeof motion.slug === 'string' ? motion.slug : `motions[${mi}]`}`;
      if (typeof motion.name !== 'string' || !motion.name.trim()) fail('booca', `${where}: пустое name`);
      if (typeof motion.slug !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(motion.slug)) {
        fail('booca', `${where}: некорректный slug`);
      } else if (slugs.has(motion.slug)) {
        fail('booca', `${where}: дубликат slug`);
      } else {
        slugs.add(motion.slug);
      }
      if (!BOOCA_TIERS.has(motion.tier)) fail('booca', `${where}: неизвестный tier ${String(motion.tier)}`);
      if (motion.pack !== undefined && !packIds.has(motion.pack)) {
        fail('booca', `${where}: ссылка на несуществующий пак ${String(motion.pack)}`);
      }
      if (motion.image !== undefined) {
        if (typeof motion.image !== 'string' || !/^img\/[a-z0-9][a-z0-9_-]*\.webp$/.test(motion.image)) {
          fail('booca-media', `${where}: небезопасный путь постера ${String(motion.image)}`);
        } else if (checkImages) {
          const posterPath = path.join(posterRoot, ...motion.image.split('/'));
          if (!fs.existsSync(posterPath)) {
            fail(
              'booca-media',
              `${where}: постер ${motion.image} указан, но файла нет (${path.relative(ROOT, posterPath)})`,
            );
          }
        }
      }
    });
  });
  return { findings, stats };
}

/** Полный прогон gauntlet: все motion-спеки + данные Booca + пометки о неавтоматизируемом. */
export function runGauntlet() {
  const findings = [];
  const specs = [];
  const regions = loadRegions();
  if (regions.length === 0) {
    findings.push(
      makeFinding(
        'warn',
        'discovery',
        'каталог регионов full-body-joints.json не прочитан — проверка 8/8 регионов без эталона',
        FULL_BODY_JOINTS.replace(ROOT + path.sep, '')
          .split(path.sep)
          .join('/'),
      ),
    );
  }
  const files = fs.existsSync(SPECS_DIR)
    ? fs
        .readdirSync(SPECS_DIR)
        .filter((name) => name.endsWith('.spec.json'))
        .sort()
    : [];
  if (files.length === 0) {
    findings.push(makeFinding('error', 'discovery', `спекции движения не найдены в ${SPECS_REL_DIR}`, SPECS_REL_DIR));
  }
  for (const file of files) {
    const rel = `${SPECS_REL_DIR}/${file}`;
    const res = evaluateSpecFile(path.join(SPECS_DIR, file), rel, regions);
    specs.push({ file: rel, status: res.passed ? 'ok' : 'error', summary: res.summary });
    findings.push(...res.findings);
  }

  let boocaStats = { motions: 0, groups: 0, packs: 0, packsOk: 0 };
  if (!fs.existsSync(BOOCA_DATA)) {
    findings.push(
      makeFinding(
        'warn',
        'booca',
        'данные Booca не найдены — VX-01 ещё не импортирован (scripts/import-booca-fitness.mjs --fetch)',
        BOOCA_DATA_REL,
      ),
    );
  } else {
    const parsed = readJsonFile(BOOCA_DATA);
    if (!parsed.ok) {
      findings.push(makeFinding('error', 'booca', `JSON не разобран: ${parsed.error}`, BOOCA_DATA_REL));
    } else {
      const evaluated = evaluateBoocaData(parsed.value, { target: BOOCA_DATA_REL, posterRoot: BOOCA_POSTER_ROOT });
      boocaStats = evaluated.stats;
      findings.push(...evaluated.findings);
      const boocaErrors = evaluated.findings.filter((f) => f.severity === 'error').length;
      if (boocaErrors === 0) {
        findings.push(
          makeFinding(
            'info',
            'booca',
            `OK: ${boocaStats.motions} движений, ${boocaStats.groups} групп, ${boocaStats.packs} паков; фазы паков в пределах duration=frames/fps, start<end, покрытие с 0 без разрывов, постеры на месте`,
            BOOCA_DATA_REL,
          ),
        );
      }
    }
  }

  findings.push(
    makeFinding(
      'info',
      'visual',
      'визуальная проверка рендера (картинки/кадры/чтение движения глазами) — ручной шаг процесса; офлайн-скрипт её не заменяет',
      PROCESS_DOC,
    ),
  );
  findings.push(
    makeFinding(
      'info',
      'examiner',
      'независимый экзаменатор — роль reviewer/verifier (вердикт good/repaired/fix/wrong); скрипт даёт только числовой вход для вердикта',
      'reviewer/verifier',
    ),
  );

  const counts = { error: 0, warn: 0, info: 0 };
  for (const finding of findings) {
    if (counts[finding.severity] === undefined) counts[finding.severity] = 0;
    counts[finding.severity] += 1;
  }
  const summary = {
    specsTotal: specs.length,
    specsPassed: specs.filter((s) => s.status === 'ok').length,
    specsFailed: specs.filter((s) => s.status === 'error').length,
    boocaMotions: boocaStats.motions,
    boocaGroups: boocaStats.groups,
    boocaPacks: boocaStats.packs,
    errors: counts.error,
    warnings: counts.warn,
    infos: counts.info,
  };
  return { ok: counts.error === 0, summary, specs, booca: boocaStats, findings };
}

/** Markdown-отчёт экзаменатора (пишется только по явному --report <path>). */
export function buildMarkdownReport(result) {
  const lines = [];
  lines.push('# Motion Gauntlet — отчёт экзаменатора (VX-05)');
  lines.push('');
  lines.push('Процесс проверки motion-контента по донору Booca All Sports: **числа → проверки → независимый');
  lines.push('экзаменатор → починка** (адаптация, см. `docs/MOTION-GAUNTLET-PROCESS-2027-01-02.md`).');
  lines.push('');
  lines.push('## Сводка');
  lines.push('');
  lines.push(`- Статус: **${result.ok ? 'OK (ошибок нет)' : 'FAIL (есть ошибки — нужна починка)'}**`);
  lines.push(
    `- Спецификаций движения: ${result.summary.specsTotal} (прошли ${result.summary.specsPassed}, с ошибками ${result.summary.specsFailed})`,
  );
  lines.push(
    `- Booca: ${result.summary.boocaMotions} движений, ${result.summary.boocaGroups} групп, ${result.summary.boocaPacks} паков (валидных ${result.booca.packsOk}/${result.booca.packs})`,
  );
  lines.push(
    `- Findings: error ${result.summary.errors}, warn ${result.summary.warnings}, info ${result.summary.infos}`,
  );
  lines.push('');
  lines.push('## Спецификации движения (валидатор + независимые числовые проверки)');
  lines.push('');
  lines.push('| Спека | Статус | Числовые проверки (фазы / кривые / PULL / покрытие) |');
  lines.push('| --- | --- | --- |');
  for (const spec of result.specs) {
    lines.push(
      `| \`${spec.file.replace(`${SPECS_REL_DIR}/`, '')}\` | ${spec.status === 'ok' ? 'OK' : 'ERROR'} | ${spec.summary.replace(/\|/g, '\\|')} |`,
    );
  }
  lines.push('');
  lines.push('## Findings экзаменатора');
  lines.push('');
  for (const severity of ['error', 'warn', 'info']) {
    const list = result.findings.filter((f) => f.severity === severity);
    lines.push(`### ${severity} (${list.length})`);
    lines.push('');
    if (list.length === 0) {
      lines.push('- нет');
    } else {
      for (const f of list) {
        lines.push(`- [${f.area}] \`${f.target}\` — ${f.message}`);
      }
    }
    lines.push('');
  }
  lines.push('## Что НЕ автоматизировано');
  lines.push('');
  lines.push(
    '- Визуальная проверка «картинок»: чтение рендера/кадров движения глазами (в доноре — 6 моментов, 2 стороны, мужчина/женщина).',
  );
  lines.push(
    '- Независимый человек-экзаменатор: вердикт `good / repaired / fix / wrong` даёт reviewer/verifier, а не скрипт;',
  );
  lines.push('  скрипт формирует лишь числовой вход и список findings.');
  lines.push(
    '- Починка (`refine-motion`/`edits.json`): ручной/агентный шаг по списку findings; каждая правка → повторный прогон.',
  );
  lines.push('');
  return `${lines.join('\n')}\n`;
}

function printHuman(result) {
  console.log('[motion-gauntlet] Motion Gauntlet (VX-05) — числа → проверки → независимый экзаменатор → починка');
  console.log(
    `  спецификаций: ${result.summary.specsTotal} (OK ${result.summary.specsPassed}, ошибок ${result.summary.specsFailed})`,
  );
  for (const spec of result.specs) {
    console.log(
      `  [${spec.status === 'ok' ? 'OK' : 'FAIL'}] ${spec.file.replace(`${SPECS_REL_DIR}/`, '')} — ${spec.summary}`,
    );
  }
  console.log(
    `  Booca: ${result.summary.boocaMotions} движений, ${result.summary.boocaGroups} групп, ${result.summary.boocaPacks} паков (валидных ${result.booca.packsOk}/${result.booca.packs})`,
  );
  for (const finding of result.findings) {
    if (finding.severity === 'info' && finding.area === 'spec') continue;
    const tag = finding.severity === 'error' ? 'ERROR' : finding.severity === 'warn' ? 'WARN' : 'INFO';
    console.log(`  [${tag}] (${finding.area}) ${finding.target} — ${finding.message}`);
  }
  console.log(
    `[motion-gauntlet] findings: error ${result.summary.errors}, warn ${result.summary.warnings}, info ${result.summary.infos}; ${result.ok ? 'PASS (exit 0)' : 'FAIL (exit 1)'}`,
  );
}

function printHelp() {
  console.log(`Motion Gauntlet (VX-05) — офлайн-проверка motion-контента (числа → проверки → экзаменатор → починка).

Использование:
  node scripts/motion-gauntlet.mjs [--json] [--report <path>]
  node scripts/motion-gauntlet.mjs --help

Проверяет:
  • все ${SPECS_REL_DIR}/*.spec.json через validate-motion-spec.mjs + независимые числовые проверки
    (фазы 0..100 без разрывов, кривые в minDeg..maxDeg, lineOfAction=PULL, FULL_BODY bodyCoverage 8/8);
  • данные Booca ${BOOCA_DATA_REL}: паки/фазы (start<end, в пределах frames/fps, покрытие с 0 без разрывов),
    группы/тиры/slug, наличие скачанных постеров.

Флаги:
  --json           машинный вывод в stdout: { ok, summary, specs, booca, findings }
  --report <path>  записать markdown-отчёт экзаменатора по указанному пути (в репо по умолчанию не пишет)
  --help           справка

Код выхода: 0 — ошибок нет (warn/info допустимы); 1 — есть findings severity=error.`);
}

function parseArgs(argv) {
  const opts = { json: false, report: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      opts.json = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--report' || arg.startsWith('--report=')) {
      let value;
      if (arg.includes('=')) {
        value = arg.slice(arg.indexOf('=') + 1);
      } else {
        value = argv[i + 1];
        if (value === undefined || value.startsWith('--') || !value.trim()) {
          throw new Error('не указан путь для --report');
        }
        i += 1;
      }
      if (!value.trim()) throw new Error('пустой путь для --report');
      if (opts.report !== null) throw new Error('--report указан дважды');
      opts.report = value.trim();
      continue;
    }
    if (arg.startsWith('-')) throw new Error(`неизвестный флаг: ${arg}`);
    throw new Error(`лишний аргумент: ${arg}`);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  const result = runGauntlet();
  if (opts.report) {
    const reportPath = path.resolve(process.cwd(), opts.report);
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, buildMarkdownReport(result));
    const note = `[motion-gauntlet] markdown-отчёт записан: ${reportPath}`;
    if (opts.json) console.error(note);
    else console.log(note);
  }
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    printHuman(result);
  }
  if (!result.ok) process.exitCode = 1;
}

const isCli = (() => {
  try {
    const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
    const self = fileURLToPath(import.meta.url);
    return process.platform === 'win32' ? entry.toLowerCase() === self.toLowerCase() : entry === self;
  } catch {
    return false;
  }
})();

if (isCli) {
  try {
    main();
  } catch (e) {
    console.error(`[motion-gauntlet] FAILED: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
