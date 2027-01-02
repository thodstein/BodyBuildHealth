/**
 * waves-28-34-visual.mjs — визуальный QA новых UI-блоков волн 28–34 на живом dev-сервере.
 *
 * Прогон: node e2e/waves-28-34-visual.mjs --viewport 390x844 --theme dark
 * (повторяется для 390x844/1440x900 и dark/light; отчёт и скриншоты в .tmp/qa/waves-qa).
 *
 * Критерии: каждый целевой блок найден в DOM (селектор), скриншот снят, 0 pageerror и
 * 0 console-ошибок приложения (внешние telegram/supabase/fonts маршрутизируются в 204).
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i];
  if (!a.startsWith('--')) continue;
  const [k, ...rest] = a.replace(/^--/, '').split('=');
  if (rest.length) args[k] = rest.join('=');
  else if (argv[i + 1] && !argv[i + 1].startsWith('--')) args[k] = argv[++i];
  else args[k] = '1';
}
const BASE = args.base || 'http://127.0.0.1:4300';
const [vw, vh] = (args.viewport || '390x844').split('x').map(Number);
const theme = args.theme === 'light' ? 'light' : 'dark';
const outDir = path.resolve(args.out || `.tmp/qa/waves-qa/${theme}-${vw}x${vh}`);
fs.mkdirSync(outDir, { recursive: true });

const results = [];
const pageErrors = [];
const consoleErrors = [];

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: vw, height: vh },
  locale: 'ru-RU',
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
});
await context.addInitScript((t) => {
  try {
    localStorage.setItem('he_app_theme', t);
  } catch {}
}, theme);
await context.route(/telegram\.org|supabase\.co|fonts\.(googleapis|gstatic)\.com/i, (route) =>
  route.fulfill({ status: 204, body: '' }).catch(() => {}),
);
const page = await context.newPage();
page.on('pageerror', (e) => pageErrors.push(String(e?.stack || e).slice(0, 500)));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
});

const waitServer = async (timeoutMs = 120000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`dev server ${BASE} недоступен`);
};

const dismissIntro = async () => {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(200);
    }
  }
};

const shot = async (name, target) => {
  if (target) await target.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
};

const step = async (id, fn) => {
  const started = Date.now();
  const errsBefore = pageErrors.length + consoleErrors.length;
  try {
    const info = await fn();
    results.push({
      id,
      ok: true,
      ms: Date.now() - started,
      newErrors: pageErrors.length + consoleErrors.length - errsBefore,
      ...(info || {}),
    });
    console.log(`PASS ${id} (${Date.now() - started}ms) ${info?.note || ''}`);
  } catch (e) {
    results.push({ id, ok: false, ms: Date.now() - started, error: String(e?.message || e).slice(0, 400) });
    console.log(`FAIL ${id}: ${String(e?.message || e).slice(0, 300)}`);
    await page.screenshot({ path: path.join(outDir, `${id}.FAIL.png`) }).catch(() => {});
  }
};

const gotoHome = async () => {
  await page.goto(BASE + '/', { waitUntil: 'commit', timeout: 120000 });
  await page.locator('nav[data-lx-nav]:visible').first().waitFor({ state: 'visible', timeout: 120000 });
  await dismissIntro();
  await page.waitForTimeout(900);
};

const goNav = async (tab) => {
  await page.locator(`nav[data-lx-nav] [data-tab="${tab}"]:visible`).first().click({ timeout: 15000 });
  await page.waitForTimeout(700);
};

const gotoTraining = async () => {
  await goNav('training');
  await page.locator('.training-screen').first().waitFor({ state: 'visible', timeout: 90000 });
  await page.waitForTimeout(500);
};

const openTrainingTab = async (tab) => {
  await page.evaluate((t) => {
    window.dispatchEvent(new CustomEvent('training-open-tab', { detail: { tab: t } }));
  }, tab);
  await page.waitForTimeout(900);
};

const clickVisible = async (locator, timeout = 15000) => {
  const el = locator.filter({ visible: true }).first();
  await el.waitFor({ state: 'visible', timeout });
  await el.click({ timeout });
  return el;
};

await waitServer();
try {
  await step('00_theme_home', async () => {
    await gotoHome();
    if (theme === 'light') {
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await page.waitForTimeout(400);
    }
    const htmlTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await shot('00_home');
    return { note: `data-theme=${htmlTheme}` };
  });

  // Волна 34: Booca (техника) + SportsReflector (каталог)
  await step('01_training_exercise_booca', async () => {
    await gotoTraining();
    await openTrainingTab('exercise_lab');
    await page.locator('[data-studio="exercise"]').first().waitFor({ state: 'visible', timeout: 30000 });
    await clickVisible(page.locator('[data-studio="exercise"] button').filter({ hasText: /2 Техника/ }));
    await page.locator('[data-booca-reference]').first().waitFor({ state: 'visible', timeout: 30000 });
    const motions = await page.locator('[data-booca-motion]').count();
    if (motions === 0) throw new Error('нет карточек [data-booca-motion]');
    const phases = await page.locator('[data-booca-motion-phases]').count();
    await shot('01_booca', page.locator('[data-booca-reference]').first());
    return { note: `motions=${motions} phasesBlocks=${phases}` };
  });

  await step('02_training_exercise_sr', async () => {
    const catalogBtn = page
      .locator('[data-studio="exercise"] button')
      .filter({ hasText: /📚 Каталог/ })
      .filter({ visible: true })
      .first();
    await catalogBtn.waitFor({ state: 'visible', timeout: 10000 });
    await catalogBtn.click();
    await page.locator('[data-sr-reference="true"]').first().waitFor({ state: 'attached', timeout: 30000 });
    const items = await page.locator('[data-sr-slug]').count();
    if (items === 0) throw new Error('нет списка [data-sr-slug]');
    await page
      .locator('[data-sr-slug]')
      .first()
      .click({ timeout: 10000 })
      .catch(() => {});
    await page.waitForTimeout(900);
    const detail = await page.locator('[data-sr-detail="true"]').count();
    const faults = await page.locator('[data-sr-fault]').count();
    await shot('02_sportsreflector', page.locator('[data-sr-reference="true"]').first());
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(500);
    return { note: `items=${items} detail=${detail} faults=${faults}` };
  });

  // Волны 24–27: Joints studio (триггерные точки, дашборд, движение)
  await step('03_joints_trigger_points', async () => {
    await gotoTraining();
    await openTrainingTab('joints_studio');
    await page.locator('[data-studio="joints"]').first().waitFor({ state: 'visible', timeout: 30000 });
    await clickVisible(page.locator('.training-screen [data-tab-id="trigger_points"]'));
    await page.locator('[data-tp-studio="1"]').first().waitFor({ state: 'visible', timeout: 30000 });
    await shot('03_trigger_points', page.locator('[data-tp-studio="1"]').first());
    return { note: `counters=${await page.locator('[data-tp-counter]').count()}` };
  });

  await step('04_joints_dashboard', async () => {
    await clickVisible(page.locator('[data-tp-open-dashboard="1"]'));
    await page.locator('[data-jts-dashboard="1"]').first().waitFor({ state: 'visible', timeout: 20000 });
    await shot('04_joints_dashboard', page.locator('[data-jts-dashboard="1"]').first());
    return { note: `hits=${await page.locator('[data-jts-hit]').count()}` };
  });

  await step('05_joints_movement', async () => {
    await clickVisible(page.locator('.training-screen [data-tab-id="movement"]'));
    await page.locator('[data-mv-studio="1"]').first().waitFor({ state: 'visible', timeout: 25000 });
    await shot('05_movement', page.locator('[data-mv-studio="1"]').first());
    return { note: `live=${await page.locator('[data-mv-live-reps="1"]').count()}` };
  });

  // Волны 28–30: recovery (BodyTrack, weekly extras), health body (daily scores), timers
  await step('06_recovery_bodytrack', async () => {
    await openTrainingTab('recovery_studio');
    await page.locator('[data-studio="recovery"]').first().waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('[data-bodytrack]').first().waitFor({ state: 'attached', timeout: 20000 });
    await shot('06_recovery', page.locator('[data-bodytrack]').first());
    return { note: `profileBlocks=${await page.locator('[data-profile-id]').count()}` };
  });

  await step('07_health_body_daily_scores', async () => {
    await openTrainingTab('health_studio');
    await page.locator('[data-studio="health"]').first().waitFor({ state: 'visible', timeout: 30000 });
    await clickVisible(page.locator('[data-tab-id="body"]'));
    await page.waitForTimeout(1000);
    await page.locator('[data-ring]').first().waitFor({ state: 'attached', timeout: 20000 });
    await shot('07_health_body', page.locator('[data-ring]').first());
    return { note: `rings=${await page.locator('[data-ring]').count()}` };
  });

  await step('08_load_weekly_review', async () => {
    await openTrainingTab('load_studio');
    await page.locator('[data-studio="load"]').first().waitFor({ state: 'visible', timeout: 30000 });
    const intel = page.locator('[data-tab-id="intelligence"]').filter({ visible: true }).first();
    if (await intel.isVisible().catch(() => false)) {
      await intel.click();
      await page.waitForTimeout(1200);
    }
    await page.locator('[data-review-action]').first().waitFor({ state: 'attached', timeout: 25000 });
    await shot('08_load', page.locator('[data-review-action]').first());
    return { note: `reviewActions=${await page.locator('[data-review-action]').count()}` };
  });

  await step('09_timers', async () => {
    await openTrainingTab('runtime');
    await page.locator('.training-screen').first().waitFor({ state: 'visible', timeout: 25000 });
    await clickVisible(page.locator('.training-screen button').filter({ hasText: /Таймеры отдыха/ }));
    await page.getByText('ИНТЕРВАЛЬНЫЙ ТАЙМЕР').first().waitFor({ state: 'visible', timeout: 25000 });
    await shot('09_timers', page.getByText('ИНТЕРВАЛЬНЫЙ ТАЙМЕР').first());
    return { note: 'timers tab rendered' };
  });

  // Волны 30–31: анализы (архив бланков)
  await step('10_labs_archive', async () => {
    await goNav('health');
    await page.locator('[data-screen="health"]').first().waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('[data-screen="health"] [data-tab="labs"]:visible').first().click();
    await page.locator('.labs').first().waitFor({ state: 'visible', timeout: 60000 });
    await page.waitForTimeout(900);
    await clickVisible(
      page.locator('.labs button, .labs [role="button"], .labs a[href]').filter({ hasText: /^Анализы/ }),
    );
    await page.waitForTimeout(1200);
    await clickVisible(
      page
        .locator('.labs button, .labs [role="tab"], .labs [role="button"], .labs a[href]')
        .filter({ hasText: /Дневник/ }),
    );
    await page.locator('[data-lab-arch="true"]').first().waitFor({ state: 'attached', timeout: 25000 });
    await shot('10_labs_archive', page.locator('[data-lab-arch="true"]').first());
    return { note: `entries=${await page.locator('[data-lab-arch-entry]').count()}` };
  });

  // Волны 28–31: Support — дневник приёма (medTimer) + таймлайн плазмы
  await step('11_support_diary', async () => {
    await page.evaluate(() => {
      try {
        localStorage.setItem('he_nav_support_diary', '1');
      } catch {}
    });
    await goNav('health');
    await page.locator('[data-screen="health"]').first().waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('[data-screen="health"] [data-tab="support"]:visible').first().click();
    await page.locator('.support-screen').first().waitFor({ state: 'visible', timeout: 60000 });
    await page.locator('[data-sup="diary"]').first().waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(800);
    await shot('11_support_diary', page.locator('[data-sup="diary"]').first());
    return { note: `medtimerBadges=${await page.locator('[data-sup="medtimer-badges"]').count()}` };
  });

  await step('12_support_plasma_timeline', async () => {
    await clickVisible(page.locator('.support-screen button').filter({ hasText: /Расчёты/ }));
    await page.locator('[data-hub="point"]').first().waitFor({ state: 'visible', timeout: 25000 });
    await clickVisible(page.locator('[data-hub="point"] button').filter({ hasText: /Тайминг/ }));
    await page.locator('[data-plasma-timeline]').first().waitFor({ state: 'attached', timeout: 25000 });
    await shot('12_plasma', page.locator('[data-plasma-timeline]').first());
    return { note: `svg=${await page.locator('[data-plasma-svg]').count()}` };
  });

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const summary = {
    base: BASE,
    viewport: `${vw}x${vh}`,
    theme,
    results,
    pageErrors,
    consoleErrors,
    overflow,
    at: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(summary, null, 2));
  const failed = results.filter((r) => !r.ok);
  console.log(
    `\nSUMMARY ${theme} ${vw}x${vh}: ${results.length - failed.length}/${results.length} steps ok; pageErrors=${pageErrors.length}; consoleErrors=${consoleErrors.length}; overflow=${overflow.scrollWidth}/${overflow.innerWidth}`,
  );
  if (failed.length) console.log('FAILED: ' + failed.map((f) => f.id).join(', '));
  if (pageErrors.length) console.log('PAGE_ERRORS:\n' + pageErrors.slice(0, 5).join('\n'));
  if (consoleErrors.length) console.log('CONSOLE_ERRORS:\n' + consoleErrors.slice(0, 8).join('\n'));
  process.exitCode = failed.length || pageErrors.length || consoleErrors.length ? 1 : 0;
} finally {
  await browser.close();
}
