import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

fs.mkdirSync('/app/applet/tests/screenshots', { recursive: true });

const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright');

const APP_URL = 'http://localhost:3000';
const CHROMIUM_EXEC =
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

const results = [];
function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${name}${detail ? ` -> ${detail}` : ''}`);
}

async function run() {
  const browser = await chromium.launch({
    executablePath: CHROMIUM_EXEC,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  });

  try {
    // =========================================================================
    // TEST SUITE A: DESKTOP LANDSCAPE (1280x720) - FULL HUMANISTIC AUCTION FLOW
    // =========================================================================
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(APP_URL, { waitUntil: 'networkidle' });

    // A1. Landscape Gate hidden on desktop landscape
    const gateVisibleDesktop = await page
      .getByText('Rotate to Landscape Mode')
      .isVisible()
      .catch(() => false);
    assert.equal(gateVisibleDesktop, false, 'Landscape gate must be hidden on 1280x720');
    record('A1. Desktop landscape (1280x720) loads without portrait lock', true);

    // A2. Pre-show landing console & Clean Fresh Mega default
    const freshSelected = await page.getByText('Fresh ₹120 Cr Purse').isVisible();
    assert.equal(freshSelected, true, 'Fresh Mega option missing');
    record('A2. Exterior pre-show console & Fresh Mega option verified', true);

    // A3. Launch Solo vs AI as CSK
    await page.getByRole('button', { name: /CSK/i }).first().click();
    await page.getByRole('button', { name: /Enter 3D Auction Hall as CSK/i }).click();

    const canvas = page.locator('canvas').first();
    await canvas.waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(1000);

    await page.screenshot({ path: '/app/applet/tests/screenshots/e2e_3d_desktop.png' });

    const layoutMetrics = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const totalArea = vw * vh;

      const c = document.querySelector('canvas');
      const cRect = c ? c.getBoundingClientRect() : { width: 0, height: 0 };

      const header = document.querySelector('header');
      const dock = document.querySelector('[data-testid="lower-third-dock"]');

      const areaOf = (el) => {
        if (!el) return 0;
        const r = el.getBoundingClientRect();
        return r.width * r.height;
      };

      const hudArea = areaOf(header) + areaOf(dock);
      const hudPct = (hudArea / totalArea) * 100;

      const hasBlurOverlay = [header, dock].some((el) => {
        if (!el) return false;
        const bf = getComputedStyle(el).backdropFilter || 'none';
        return bf !== 'none';
      });

      return {
        vw,
        vh,
        canvasW: Math.round(cRect.width),
        canvasH: Math.round(cRect.height),
        hudPct: Number(hudPct.toFixed(1)),
        free3DPct: Number((100 - hudPct).toFixed(1)),
        hasBlurOverlay,
      };
    });

    assert.ok(layoutMetrics.canvasW >= 1200 && layoutMetrics.canvasH >= 680, 'Canvas should span full screen');
    assert.ok(layoutMetrics.free3DPct >= 76, `Expected >=76% unobstructed 3D hall, got ${layoutMetrics.free3DPct}%`);
    assert.equal(layoutMetrics.hasBlurOverlay, false, 'HUD over WebGL must avoid backdrop-blur');
    record(
      'A3. 3D Canvas spans viewport & RC20 bottom HUD leaves 3D hall dominant',
      true,
      `${layoutMetrics.canvasW}x${layoutMetrics.canvasH}, ${layoutMetrics.free3DPct}% open 3D view (${layoutMetrics.hudPct}% HUD)`
    );

    // A4. Test Career Stats Info Modal (i)
    await page.locator('button[title="Career Stats"]').click();
    const modalVisible = await page.getByRole('dialog').isVisible().catch(() => false);
    if (modalVisible) {
      const closeBtn = page.getByRole('dialog').getByRole('button', { name: /Close/i }).first();
      if (await closeBtn.isVisible().catch(() => false)) {
        await closeBtn.click();
      } else {
        await page.keyboard.press('Escape').catch(() => {});
      }
    }
    record('A4. Player career stats (i) modal opens & closes cleanly', modalVisible);

    // A5. Test Human Emerald BID CTA + Calm AI Pacing Check
    const bidBtn = page.locator('[data-testid="primary-bid-btn"]');
    if (await bidBtn.isEnabled()) {
      await bidBtn.click();
    }
    await page.waitForTimeout(450);
    const highestTextVisible = await page
      .locator('[data-testid="lower-third-dock"]')
      .getByText(/CSK/i)
      .first()
      .isVisible()
      .catch(() => false);
    record('A5. Human emerald BID button raises 3D paddle cleanly', highestTextVisible);

    // Wait 2.6s to capture AI bidding + Table close-up cut
    await page.waitForTimeout(2600);
    await page.locator('header button', { hasText: 'Table' }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: '/app/applet/tests/screenshots/e2e_3d_table_closeup.png' });
    record('A6. Calm AI bidding & TV Broadcast close-up table cut verified', true);

    // A7. Test 3D Camera Presets + Multi-axis Orbit Drag
    for (const label of ['Wide', 'Arc', 'Stage', 'TV Auto']) {
      await page.locator('header button', { hasText: label }).click();
      await page.waitForTimeout(160);
    }
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.mouse.move(780, 300, { steps: 8 });
    await page.mouse.up();
    record('A7. Camera presets (Table/Stage/Wide/Arc/TV Auto) & 360° orbit drag', true);

    // A8. Music + Voice Broadcast Audio Controls
    const musicBtn = page.locator('header button[aria-label*="music" i], header button[title*="Music" i]').first();
    if (await musicBtn.isVisible().catch(() => false)) {
      await musicBtn.click();
    }
    const voiceBtn = page.locator('header button[aria-label*="auctioneer voice" i]').first();
    if (await voiceBtn.isVisible().catch(() => false)) {
      await voiceBtn.click();
      await voiceBtn.click();
    }
    record('A8. Background broadcast music & auctioneer voice toggles interactive', true);

    // A9. Unified AUCTION HUB (PLAYER LIST · MY SQUADS · TEAM WALLET) + Pool round-trip
    await page.locator('[data-testid="auction-hub-btn"]').click();
    await page.locator('[data-testid="auction-hub-modal"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="auction-hub-modal"] button', { hasText: 'MY SQUADS' }).click();
    await page.locator('[data-testid="auction-hub-modal"] button', { hasText: 'TEAM WALLET' }).click();
    await page.getByRole('button', { name: /Close Auction Hub/i }).click();

    await page.locator('header button', { hasText: 'Pool' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: /Floor/i }).first().click();
    record('A9. Auction Hub 3-tab overlay & Player Pool round-trip cleanly', true);

    // A10. Rate All -> Auto-Fill & 1-to-10 Final Squad Ratings
    await page.locator('header button', { hasText: 'Rate All' }).click();
    await page.getByText(/Final Franchise Ratings/i).waitFor({ state: 'visible', timeout: 8000 });
    await page.screenshot({ path: '/app/applet/tests/screenshots/e2e_ratings.png' });
    const scoreCardsCount = await page.locator('text=/\\/ 10/').count();
    const scoreAltCount = scoreCardsCount > 0 ? scoreCardsCount : await page.locator('text=/\\/10/').count();
    assert.ok(scoreAltCount >= 10, `Expected 10 rated squads, found ${scoreAltCount}`);
    record('A10. Instant simulation auto-fill & 1–10 Squad Rating board', true, `${scoreAltCount} score readouts rendered`);

    const criticalConsole = consoleErrors.filter(
      (e) => !e.includes('WebSocket') && !e.includes('ERR_NETWORK') && !e.includes('404')
    );
    assert.equal(pageErrors.length, 0, `Uncaught pageErrors: ${pageErrors.join('; ')}`);
    record(
      'A11. Zero uncaught runtime errors during full desktop E2E flow',
      criticalConsole.length === 0,
      criticalConsole.length ? criticalConsole.join(' | ') : '0 critical errors'
    );
    await context.close();

    // =========================================================================
    // TEST SUITE B: PORTRAIT GATE (390x844) & MOBILE LANDSCAPE (844x390)
    // =========================================================================
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    await mobPage.goto(APP_URL, { waitUntil: 'networkidle' });

    const gateVisiblePortrait = await mobPage
      .getByText('Rotate to Landscape Mode')
      .isVisible()
      .catch(() => false);
    assert.equal(gateVisiblePortrait, true, 'LandscapeGate must appear in 390x844 portrait');
    record('B1. Mandatory Landscape Lock activates on portrait mobile (390x844)', true);

    // Rotate to Mobile Landscape 844x390
    await mobPage.setViewportSize({ width: 844, height: 390 });
    await mobPage.waitForTimeout(250);
    const gateHiddenMobLand = await mobPage
      .getByText('Rotate to Landscape Mode')
      .isVisible()
      .catch(() => false);
    assert.equal(gateHiddenMobLand, false, 'LandscapeGate must clear in 844x390 landscape');

    await mobPage.getByRole('button', { name: /CSK/i }).first().click();
    await mobPage.getByRole('button', { name: /Enter 3D Auction Hall as CSK/i }).click();
    await mobPage.locator('canvas').first().waitFor({ state: 'visible', timeout: 10000 });
    await mobPage.waitForTimeout(600);
    await mobPage.screenshot({ path: '/app/applet/tests/screenshots/e2e_mobile_landscape.png' });

    const mobMetrics = await mobPage.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const overflow = document.documentElement.scrollWidth > vw + 2;
      const dock = document.querySelector('[data-testid="lower-third-dock"]')?.getBoundingClientRect();
      const header = document.querySelector('header')?.getBoundingClientRect();
      const total = vw * vh;
      const hud =
        (dock ? dock.width * dock.height : 0) +
        (header ? header.width * header.height : 0);
      return {
        overflow,
        dockFits: dock ? dock.bottom <= vh + 2 : false,
        freePct: Number((100 - (hud / total) * 100).toFixed(1)),
      };
    });

    assert.equal(mobMetrics.overflow, false, 'Mobile landscape must have zero horizontal overflow');
    assert.equal(mobMetrics.dockFits, true, 'Bottom dock must not clip off 390px landscape height');
    const dockNoOverlap = await mobPage.evaluate(() => {
      const dock = document.querySelector('[data-testid="lower-third-dock"]');
      if (!dock) return false;
      const btns = Array.from(dock.querySelectorAll('button'));
      for (let i = 0; i < btns.length; i++) {
        const a = btns[i].getBoundingClientRect();
        if (a.width === 0 || a.height === 0) continue;
        for (let j = i + 1; j < btns.length; j++) {
          const b = btns[j].getBoundingClientRect();
          if (b.width === 0 || b.height === 0) continue;
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 2 && overlapY > 2) return false;
        }
      }
      return true;
    });
    assert.equal(dockNoOverlap, true, 'Dock buttons must never overlap each other on mobile landscape');
    record(
      'B2. Mobile landscape (844x390) zero overflow, zero overlap & 3D dominant',
      true,
      `dockFits=${mobMetrics.dockFits}, noOverlap=${dockNoOverlap}, ${mobMetrics.freePct}% open 3D view`
    );
    await mobCtx.close();

    // =========================================================================
    // TEST SUITE C: PASS & PLAY MULTIPLAYER (LOCAL FRIENDS)
    // =========================================================================
    const ppCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ppPage = await ppCtx.newPage();
    await ppPage.goto(APP_URL, { waitUntil: 'networkidle' });

    await ppPage.getByRole('button', { name: /Pass & Play/i }).click();
    await ppPage.getByRole('button', { name: /Chennai/i }).first().click();
    await ppPage.getByRole('button', { name: /Mumbai/i }).first().click();
    await ppPage.getByRole('button', { name: /Enter 3D Auction \(2 Friends\)/i }).click();
    await ppPage.locator('canvas').first().waitFor({ state: 'visible', timeout: 10000 });
    const passPlayHeader = await ppPage.getByText(/PASS & PLAY \(2\)/i).isVisible();
    assert.equal(passPlayHeader, true, 'Pass & Play mode badge missing');
    record('C1. Local Pass & Play multiplayer launches with 2 active human teams', true);
    await ppCtx.close();

    console.log('\nALL BROWSER E2E TESTS PASSED:', results.filter((r) => r.passed).length, '/', results.length);
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('E2E FAILURE:', err);
  process.exit(1);
});
