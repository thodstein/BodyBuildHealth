/**
 * e2e/support-a11y-audit.mjs — H7-остаток: автоматизированный axe-подобный
 * аудит доступности/контраста/тач-целей/шрифтов на 390×844 для хаба «Точечные
 * расчёты» и карточек главного калькулятора поддержки (сценарии, режимы,
 * календарь, опции, мониторинг K0–K10 в «Про»-режиме).
 *
 * Внешний axe-core не требуется: проверяются структурные правила (имена
 * доступности, alt, дубли id, клавиатурные role=button), WCAG-контраст текста
 * (компоновка полупрозрачных цветов по предкам), тач-цели ≥44px, шрифт ≥9px,
 * горизонтальный overflow и ошибки консоли. Выход 1 при любом нарушении.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4184);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`[a11y-audit] Server did not respond at ${url} within ${timeoutMs}ms`);
}

async function dismissIntroIfPresent(page) {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(400);
    }
  }
}

/** Выполняется в браузере: аудит переданных селекторов-корней. */
function auditInPage(scopeSelectors) {
  const findings = [];
  const add = (rule, el, detail, severity = 'error') => {
    const tag = el && el.tagName ? el.tagName.toLowerCase() : '?';
    const id = el?.id ? `#${el.id}` : '';
    const cls =
      el?.className && typeof el.className === 'string' ? `.${el.className.split(/\s+/).slice(0, 2).join('.')}` : '';
    const text = (el?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70);
    findings.push({ rule, severity, target: `${tag}${id}${cls}`, detail, text });
  };
  const roots = [];
  for (const sel of scopeSelectors) {
    document.querySelectorAll(sel).forEach((el) => roots.push(el));
  }
  const inRoots = (el) => roots.some((r) => r.contains(el));
  const isVisible = (el) => {
    if (!el || !el.getBoundingClientRect) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const accessibleName = (el) => {
    const aria = el.getAttribute('aria-label');
    if (aria && aria.trim()) return aria.trim();
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || '')
        .join(' ')
        .trim();
      if (t) return t;
    }
    const title = el.getAttribute('title');
    if (title && title.trim()) return title.trim();
    if (el.tagName === 'INPUT') {
      const id = el.id;
      if (id) {
        const lab = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        if (lab && lab.textContent.trim()) return lab.textContent.trim();
      }
      const parentLabel = el.closest('label');
      if (parentLabel && parentLabel.textContent.trim()) return parentLabel.textContent.trim();
      if (el.getAttribute('placeholder')) return el.getAttribute('placeholder');
    }
    const txt = (el.innerText || el.textContent || '').trim();
    if (txt) return txt;
    const img = el.querySelector('img[alt]');
    if (img && img.getAttribute('alt').trim()) return img.getAttribute('alt').trim();
    return '';
  };

  // 1. Структурные проверки
  const ids = new Map();
  roots.forEach((root) => {
    root.querySelectorAll('[id]').forEach((el) => {
      const n = (ids.get(el.id) || 0) + 1;
      ids.set(el.id, n);
    });
  });
  ids.forEach((n, id) => {
    if (n > 1)
      findings.push({
        rule: 'duplicate-id',
        severity: 'error',
        target: `#${id}`,
        detail: `id повторяется ${n} раз`,
        text: '',
      });
  });
  roots.forEach((root) => {
    root.querySelectorAll('img').forEach((img) => {
      if (!isVisible(img)) return;
      if (!img.hasAttribute('alt')) add('img-alt', img, 'у <img> нет alt');
    });
    root.querySelectorAll('button, a[href], [role="button"], input, select, textarea').forEach((el) => {
      if (!isVisible(el)) return;
      if (el.type === 'hidden') return;
      if (!accessibleName(el)) add('accessible-name', el, 'интерактивный элемент без доступного имени');
      if (el.getAttribute('role') === 'button' && !el.hasAttribute('tabindex')) {
        add('keyboard-focus', el, 'role=button без tabIndex (недоступно с клавиатуры)');
      }
    });
    root.querySelectorAll('button, a[href], [role="button"], input, select, textarea').forEach((el) => {
      if (!isVisible(el)) return;
      if (el.type === 'hidden') return;
      // чекбокс/радио внутри label: целью нажатия считается label (minHeight ≥44)
      if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
        const lab = el.closest('label');
        if (lab) {
          const lr = lab.getBoundingClientRect();
          if (lr.height >= 43.5) return;
        }
      }
      const r = el.getBoundingClientRect();
      if (r.height < 43.5 || r.width < 43.5) {
        add('touch-target', el, `тач-цель ${Math.round(r.width)}×${Math.round(r.height)} < 44px`);
      }
    });
  });

  // 2. Контраст текста (WCAG AA) и минимальный шрифт
  const parseColor = (s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s || '');
    if (!m) return null;
    const p = m[1]
      .split(/[,\s/]+/)
      .filter(Boolean)
      .map(Number);
    if (p.length < 3 || p.some((v) => Number.isNaN(v))) return null;
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (fg, bg) => {
    const a = fg.a + bg.a * (1 - fg.a);
    if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    return {
      r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
      g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
      b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
      a,
    };
  };
  const gradientBg = (bgImage) => {
    if (!bgImage || bgImage === 'none' || !/gradient\(/.test(bgImage)) return null;
    const matches = [...bgImage.matchAll(/rgba?\([^)]+\)/g)].map((m) => parseColor(m[0])).filter(Boolean);
    if (matches.length === 0) return null;
    let acc = { r: 0, g: 0, b: 0, a: 0 };
    for (const c of matches) {
      acc = { r: acc.r + c.r * c.a, g: acc.g + c.g * c.a, b: acc.b + c.b * c.a, a: acc.a + c.a };
    }
    if (acc.a <= 0) return null;
    return { r: acc.r / acc.a, g: acc.g / acc.a, b: acc.b / acc.a, a: Math.min(1, acc.a / matches.length) };
  };
  const effectiveBg = (el) => {
    const layers = [];
    let node = el;
    while (node && node.nodeType === 1) {
      const cs = getComputedStyle(node);
      const bg = parseColor(cs.backgroundColor);
      if (bg && bg.a > 0) layers.push(bg);
      const grad = gradientBg(cs.backgroundImage);
      if (grad && grad.a > 0) layers.push(grad);
      if (bg && bg.a >= 0.999) break;
      node = node.parentElement;
    }
    let base = { r: 10, g: 10, b: 12, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const luminance = (c) => {
    const f = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const contrast = (a, b) => {
    const l1 = luminance(a);
    const l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const checkedText = new Set();
  roots.forEach((root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = (node.nodeValue || '').trim();
      if (!text) continue;
      const el = node.parentElement;
      if (!el || checkedText.has(el) || !isVisible(el)) continue;
      checkedText.add(el);
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize) || 0;
      if (fs < 9) add('microfont', el, `шрифт ${fs}px < 9px`);
      const fg = parseColor(cs.color);
      if (!fg) continue;
      const bg = effectiveBg(el);
      const composed = over(fg, bg);
      const ratio = contrast(composed, bg);
      const weight = Number(cs.fontWeight) || 400;
      const large = fs >= 24 || (fs >= 18.66 && weight >= 700);
      const minRatio = large ? 3 : 4.5;
      if (ratio + 0.05 < minRatio) {
        const cell = (c) => `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;
        add(
          'contrast',
          el,
          `контраст ${ratio.toFixed(2)}:1 < ${minRatio}:1 (font ${fs}px; ${cell(composed)} на ${cell(bg)})`,
        );
      }
    }
  });

  // 3. Overflow
  const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
  if (docOverflow > 1) {
    findings.push({
      rule: 'overflow',
      severity: 'error',
      target: 'document',
      detail: `горизонтальный overflow ${docOverflow}px`,
      text: '',
    });
  }
  roots.forEach((root) => {
    if (root.scrollWidth > root.clientWidth + 1 && getComputedStyle(root).overflowX === 'visible') {
      add('overflow', root, `scrollWidth ${root.scrollWidth} > clientWidth ${root.clientWidth}`);
    }
  });

  // дедуп одинаковых findings
  const seen = new Set();
  return findings.filter((f) => {
    const k = `${f.rule}|${f.target}|${f.detail}|${f.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function run() {
  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    console.error('[a11y-audit] Пакет `playwright` не установлен.');
    process.exit(1);
  }
  const ownServer = !process.env.BASE_URL;
  const hasDist = !process.env.E2E_NO_DIST && fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'));
  const viteBin = path.join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
  const viteArgs = hasDist
    ? [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];
  const server = ownServer
    ? spawn(process.execPath, viteArgs, {
        stdio: 'ignore',
        detached: false,
        env: { ...process.env, BROWSER: 'none' },
      })
    : null;
  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await playwrightMod.chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'ru-RU',
      serviceWorkers: 'block',
    });
    await context.route(
      /^https?:\/\/([^/]*telegram\.org|[^/]*supabase\.co|fonts\.(googleapis|gstatic)\.com)\b/i,
      (route) => route.abort().catch(() => {}),
    );
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err?.stack || err)));

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.locator('#app').waitFor({ state: 'attached', timeout: 20000 });
    await page
      .getByText(/Здоровье|БАДы|Понятно|Принять|Продолжить|Гость/i)
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    await dismissIntroIfPresent(page);
    await page.locator('nav[data-lx-nav] [data-tab="health"]:visible').first().click({ timeout: 15000 });
    await page.locator('[data-screen="health"] [data-tab="support"]:visible').first().click({ timeout: 15000 });
    const infoCard = page.locator('.support-hero-card[data-key="info"]').first();
    await infoCard.waitFor({ state: 'visible', timeout: 15000 });
    await infoCard.click();
    await page.locator('.support-pills .support-pill', { hasText: 'Расчёты' }).first().click();
    await page.locator('[data-hub="point"]').first().waitFor({ state: 'visible', timeout: 15000 });

    const all = [];
    // 1) Хаб целиком — все 6 режимов (шапка + каждый инструмент)
    const pillCount = await page.locator('[data-hub="point"] .support-pill').count();
    for (let i = 0; i < pillCount; i++) {
      const pills = page.locator('[data-hub="point"] .support-pill');
      await pills.nth(i).click();
      await page.waitForTimeout(450);
      const modeName = (await pills.nth(i).innerText()).trim().replace(/\s+/g, ' ').slice(0, 28);
      const findings = await page.evaluate(auditInPage, ['[data-hub="point"]']);
      all.push(...findings.map((f) => ({ ...f, scope: `hub:${modeName}` })));
    }

    // 2) Главный калькулятор (normal) целиком: раскрываем все сворачиваемые секции
    await page.locator('[data-main-calc-handoff="1"]').first().click();
    await page.locator('.sup-autocalc').first().waitFor({ state: 'visible', timeout: 20000 });
    await page.locator('[data-calc="scenarios"]').first().waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('[data-scenario-action="save"]').first().click();
    await page.waitForFunction(
      () => /1 \/ 5/.test(document.querySelector('[data-scenario-count]')?.textContent || ''),
      null,
      { timeout: 15000 },
    );
    await page.locator('[data-scenario-id] [data-scenario-action="compare"]').first().click();
    await page.locator('[data-scenario-diff]').first().waitFor({ state: 'visible', timeout: 20000 });
    for (let k = 0; k < 20; k++) {
      const collapsed = page.locator('.sup-autocalc [data-toggle-a11y][aria-expanded="false"]').first();
      if ((await collapsed.count()) === 0) break;
      await collapsed.click().catch(() => {});
      await page.waitForTimeout(60);
    }
    const calcFindings = await page.evaluate(auditInPage, ['.sup-autocalc']);
    all.push(...calcFindings.map((f) => ({ ...f, scope: 'calculator' })));

    // 3) Pro-режим: раскрытый мониторинг и K-карточки
    await page.locator('[data-view-mode="pro"]').first().click();
    await page.locator('[data-lab-ics="1"]').first().waitFor({ state: 'visible', timeout: 15000 });
    const proFindings = await page.evaluate(auditInPage, ['[data-phase-lab-card]', '[data-lab-ics="1"]']);
    all.push(...proFindings.map((f) => ({ ...f, scope: 'lab-cards' })));

    if (pageErrors.length > 0) {
      all.push({
        rule: 'pageerror',
        severity: 'error',
        target: 'page',
        detail: pageErrors.join(' | '),
        text: '',
        scope: 'app',
      });
    }
    const errors = all.filter((f) => f.severity === 'error');
    const summary = {
      ok: errors.length === 0,
      viewport: '390x844',
      total: all.length,
      byRule: all.reduce((acc, f) => {
        acc[f.rule] = (acc[f.rule] || 0) + 1;
        return acc;
      }, {}),
      findings: all.slice(0, 80),
    };
    console.log(JSON.stringify(summary, null, 2));
    if (errors.length > 0) {
      console.error(`[a11y-audit] FAIL: ${errors.length} нарушений(й)`);
      process.exitCode = 1;
    } else {
      console.log('[a11y-audit] OK (390×844): hub + calculator + scenarios + calendar + lab cards');
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) {
      try {
        server.kill();
      } catch {
        /* already exited */
      }
    }
  }
}

run().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
