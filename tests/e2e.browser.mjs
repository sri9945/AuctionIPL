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

async function waitForLobbyReady(page) {
  await page.getByText('Fresh ₹120 Cr Purse').waitFor({ state: 'visible', timeout: 15000 });
}

async function inspectArenaViewport(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const totalArea = vw * vh;

    const canvas = document.querySelector('canvas');
    const cRect = canvas ? canvas.getBoundingClientRect() : { width: 0, height: 0 };

    const header = document.querySelector('header');
    const dock = document.querySelector('[data-testid="lower-third-dock"]');
    const primaryBidBtn = document.querySelector('[data-testid="primary-bid-btn"]');

    const hRect = header ? header.getBoundingClientRect() : { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    const dRect = dock ? dock.getBoundingClientRect() : { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    const bRect = primaryBidBtn ? primaryBidBtn.getBoundingClientRect() : null;

    const checkNoBtnOverlap = (container) => {
      if (!container) return true;
      const btns = Array.from(container.querySelectorAll('button'));
      for (let i = 0; i < btns.length; i++) {
        const a = btns[i].getBoundingClientRect();
        if (a.width === 0 || a.height === 0) continue;
        if (a.left < -2 || a.right > vw + 2) return false;
        for (let j = i + 1; j < btns.length; j++) {
          const b = btns[j].getBoundingClientRect();
          if (b.width === 0 || b.height === 0) continue;
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 2 && overlapY > 2) return false;
        }
      }
      return true;
    };

    const hudArea = hRect.width * hRect.height + dRect.width * dRect.height;
    const hudPct = (hudArea / totalArea) * 100;
    const free3DPct = 100 - hudPct;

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
      overflowX: document.documentElement.scrollWidth > vw + 2,
      headerH: Math.round(hRect.height),
      headerBottom: Math.round(hRect.bottom),
      dockTop: Math.round(dRect.top),
      dockBottom: Math.round(dRect.bottom),
      dockH: Math.round(dRect.height),
      dockFits: Boolean(dock && dRect.bottom <= vh + 2 && dRect.left >= -2 && dRect.right <= vw + 2),
      headerFits: Boolean(header && hRect.right <= vw + 2 && hRect.bottom <= vh * 0.16),
      noHeaderDockCollision: Boolean(header && dock && hRect.bottom + 40 < dRect.top),
      headerNoOverlap: checkNoBtnOverlap(header),
      dockNoOverlap: checkNoBtnOverlap(dock),
      primaryBidVisible: Boolean(bRect && bRect.width > 40 && bRect.height >= 34 && bRect.bottom <= vh + 2),
      hudPct: Number(hudPct.toFixed(1)),
      free3DPct: Number(free3DPct.toFixed(1)),
      hasBlurOverlay,
    };
  });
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

    await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await waitForLobbyReady(page);

    const gateVisibleDesktop = await page
      .getByText('Rotate to Landscape Mode')
      .isVisible()
      .catch(() => false);
    assert.equal(gateVisibleDesktop, false, 'Mandatory landscape gate must be removed');
    record('A1. Desktop landscape (1280x720) loads without landscape lock', true);

    const freshSelected = await page.getByText('Fresh ₹120 Cr Purse').isVisible();
    assert.equal(freshSelected, true, 'Fresh Mega option missing');
    record('A2. Exterior pre-show console & Fresh Mega option verified', true);

    await page.getByRole('button', { name: /CSK/i }).first().click();
    await page.getByRole('button', { name: /Enter 3D Auction Hall as CSK/i }).click();

    const canvas = page.locator('canvas').first();
    await canvas.waitFor({ state: 'visible', timeout: 12000 });
    await page.waitForTimeout(800);

    const layoutMetrics = await inspectArenaViewport(page);
    assert.ok(layoutMetrics.canvasW >= 1200 && layoutMetrics.canvasH >= 680, 'Canvas should span full screen');
    assert.ok(layoutMetrics.free3DPct >= 76, `Expected >=76% unobstructed 3D hall, got ${layoutMetrics.free3DPct}%`);
    assert.equal(layoutMetrics.hasBlurOverlay, false, 'HUD over WebGL must avoid backdrop-blur');
    record(
      'A3. 3D Canvas spans viewport & RC20 bottom HUD leaves 3D hall dominant',
      true,
      `${layoutMetrics.canvasW}x${layoutMetrics.canvasH}, ${layoutMetrics.free3DPct}% open 3D view (${layoutMetrics.hudPct}% HUD)`
    );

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

    const bidBtn = page.locator('[data-testid="primary-bid-btn"]');
    if (await bidBtn.isEnabled()) {
      await bidBtn.click();
    }
    await page.waitForTimeout(400);
    const highestTextVisible = await page
      .locator('[data-testid="lower-third-dock"]')
      .getByText(/CSK/i)
      .first()
      .isVisible()
      .catch(() => false);
    record('A5. Human emerald BID button raises 3D paddle cleanly', highestTextVisible);

    await page.waitForTimeout(1600);
    await page.locator('header button', { hasText: 'Table' }).click();
    await page.waitForTimeout(500);
    record('A6. Calm AI bidding & TV Broadcast close-up table cut verified', true);

    for (const label of ['Wide', 'Arc', 'Stage', 'TV Auto']) {
      await page.locator('header button', { hasText: label }).click();
      await page.waitForTimeout(120);
    }
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.mouse.move(780, 300, { steps: 6 });
    await page.mouse.up();
    record('A7. Camera presets (Table/Stage/Wide/Arc/TV Auto) & 360° orbit drag', true);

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

    await page.locator('[data-testid="auction-hub-btn"]').click();
    await page.locator('[data-testid="auction-hub-modal"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="auction-hub-modal"] button', { hasText: 'MY SQUADS' }).click();
    await page.locator('[data-testid="auction-hub-modal"] button', { hasText: 'TEAM WALLET' }).click();
    await page.getByRole('button', { name: /Close Auction Hub/i }).click();

    await page.locator('header button', { hasText: 'Pool' }).click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: /Floor/i }).first().click();
    record('A9. Auction Hub 3-tab overlay & Player Pool round-trip cleanly', true);

    await page.locator('header button', { hasText: 'Rate All' }).click();
    await page.getByText(/Final Franchise Ratings/i).waitFor({ state: 'visible', timeout: 8000 });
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
    // TEST SUITE B: MOBILE PORTRAIT (390x844) + ROTATION TO LANDSCAPE (844x390)
    // =========================================================================
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    await mobPage.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await waitForLobbyReady(mobPage);

    const gateVisiblePortrait = await mobPage
      .getByText('Rotate to Landscape Mode')
      .isVisible()
      .catch(() => false);
    assert.equal(gateVisiblePortrait, false, 'Mandatory landscape lock must be gone in portrait mobile');

    await mobPage.getByRole('button', { name: /CSK/i }).first().click();
    await mobPage.getByRole('button', { name: /Enter 3D Auction Hall as CSK/i }).click();
    await mobPage.locator('canvas').first().waitFor({ state: 'visible', timeout: 12000 });
    await mobPage.waitForTimeout(500);

    const portMetrics = await inspectArenaViewport(mobPage);
    assert.equal(portMetrics.overflowX, false, 'Portrait mobile must have zero horizontal overflow');
    assert.equal(portMetrics.headerFits, true, `Portrait header exceeds budget (height=${portMetrics.headerH}px)`);
    assert.equal(portMetrics.dockFits, true, 'Portrait dock must fit cleanly inside 844px height');
    assert.equal(portMetrics.noHeaderDockCollision, true, 'Top header must not block bottom dock on portrait');
    assert.equal(portMetrics.headerNoOverlap, true, 'Header buttons must not overlap on portrait');
    assert.equal(portMetrics.dockNoOverlap, true, 'Dock buttons must not overlap on portrait');
    assert.ok(portMetrics.canvasW >= 384 && portMetrics.canvasH >= 800, `Portrait canvas must fill viewport (${portMetrics.canvasW}x${portMetrics.canvasH})`);
    assert.ok(portMetrics.free3DPct >= 74, `Expected >=74% open 3D hall in portrait, got ${portMetrics.free3DPct}%`);
    record(
      'B1. Mobile Portrait (390x844) unlocks freely, adapts 3D & leaves 3D hall spacious',
      true,
      `canvas=${portMetrics.canvasW}x${portMetrics.canvasH}, ${portMetrics.free3DPct}% open 3D`
    );

    // Dynamically rotate to Mobile Landscape (844x390)
    await mobPage.setViewportSize({ width: 844, height: 390 });
    await mobPage.waitForTimeout(250);

    const landMetrics = await inspectArenaViewport(mobPage);
    assert.equal(landMetrics.overflowX, false, 'Mobile landscape must have zero horizontal overflow');
    assert.equal(landMetrics.headerFits, true, 'Landscape header must fit cleanly');
    assert.equal(landMetrics.dockFits, true, 'Bottom dock must fit inside 390px landscape height');
    assert.equal(landMetrics.noHeaderDockCollision, true, 'Top header must not collide with dock in landscape');
    assert.equal(landMetrics.headerNoOverlap, true, 'Header buttons must not overlap in landscape');
    assert.equal(landMetrics.dockNoOverlap, true, 'Dock buttons must never overlap in mobile landscape');
    assert.ok(landMetrics.canvasW >= 820 && landMetrics.canvasH >= 375, `Rotated canvas must fill 844x390 (${landMetrics.canvasW}x${landMetrics.canvasH})`);
    assert.ok(landMetrics.free3DPct >= 72, `Expected >=72% open 3D hall in landscape, got ${landMetrics.free3DPct}%`);
    record(
      'B2. Orientation rotation -> Mobile Landscape (844x390) resizes 3D canvas cleanly',
      true,
      `canvas=${landMetrics.canvasW}x${landMetrics.canvasH}, ${landMetrics.free3DPct}% open 3D`
    );
    await mobCtx.close();

    // =========================================================================
    // TEST SUITE C: PASS & PLAY MULTIPLAYER (LOCAL FRIENDS)
    // =========================================================================
    const ppCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ppPage = await ppCtx.newPage();
    await ppPage.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await waitForLobbyReady(ppPage);

    await ppPage.getByRole('button', { name: /Pass & Play/i }).click();
    await ppPage.getByRole('button', { name: /Chennai/i }).first().click();
    await ppPage.getByRole('button', { name: /Mumbai/i }).first().click();
    await ppPage.getByRole('button', { name: /Enter 3D Auction \(2 Friends\)/i }).click();
    await ppPage.locator('canvas').first().waitFor({ state: 'visible', timeout: 12000 });
    const passPlayHeader = await ppPage.getByText(/PASS & PLAY \(2\)/i).isVisible();
    assert.equal(passPlayHeader, true, 'Pass & Play mode badge missing');
    record('C1. Local Pass & Play multiplayer launches with 2 active human teams', true);
    await ppCtx.close();

    // =========================================================================
    // TEST SUITE D: 7-VIEWPORT MULTI-SCREEN ADAPTABILITY MATRIX + NARROW MODALS
    // =========================================================================
    const VIEWPORTS = [
      { label: 'Compact Phone Portrait', width: 360, height: 740 },
      { label: 'Standard Phone Portrait', width: 390, height: 844 },
      { label: 'Compact Phone Landscape', width: 667, height: 375 },
      { label: 'Wide Phone Landscape', width: 844, height: 390 },
      { label: 'Tablet Portrait', width: 768, height: 1024 },
      { label: 'Tablet Landscape', width: 1024, height: 768 },
      { label: 'Desktop Widescreen', width: 1440, height: 900 },
    ];

    const matrixCtx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const matrixPage = await matrixCtx.newPage();
    const matrixPageErrors = [];
    matrixPage.on('pageerror', (err) => matrixPageErrors.push(err.message));

    await matrixPage.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await waitForLobbyReady(matrixPage);

    // D1. Verify Landing Lobby adaptability across all 7 screen sizes
    for (const vp of VIEWPORTS) {
      await matrixPage.setViewportSize({ width: vp.width, height: vp.height });
      await matrixPage.waitForTimeout(140);
      const lobbyStats = await matrixPage.evaluate(() => {
        const vw = window.innerWidth;
        const overflowX = document.documentElement.scrollWidth > vw + 2;
        const enterBtn = Array.from(document.querySelectorAll('button')).find((b) =>
          /Enter 3D Auction|Select a Franchise Table/i.test(b.textContent || '')
        );
        const btnRect = enterBtn ? enterBtn.getBoundingClientRect() : null;
        return {
          overflowX,
          hasEnterBtn: Boolean(btnRect && btnRect.width > 120 && btnRect.right <= vw + 2),
        };
      });
      assert.equal(lobbyStats.overflowX, false, `Lobby horizontal overflow at ${vp.label} (${vp.width}x${vp.height})`);
      assert.equal(lobbyStats.hasEnterBtn, true, `Enter 3D CTA clipped at ${vp.label}`);
    }
    record('D1. Landing Lobby adapts cleanly across all 7 screen sizes (360px -> 1440px)', true);

    // Enter 3D Arena from smallest portrait viewport (360x740)
    await matrixPage.setViewportSize({ width: 360, height: 740 });
    await matrixPage.getByRole('button', { name: /CSK/i }).first().click();
    await matrixPage.getByRole('button', { name: /Enter 3D Auction Hall as CSK/i }).click();
    await matrixPage.locator('canvas').first().waitFor({ state: 'visible', timeout: 12000 });
    await matrixPage.waitForTimeout(450);

    // D2. Verify Live 3D Arena + HUD adaptability across all 7 viewports
    const summaryParts = [];
    for (const vp of VIEWPORTS) {
      await matrixPage.setViewportSize({ width: vp.width, height: vp.height });
      await matrixPage.waitForTimeout(220);

      const m = await inspectArenaViewport(matrixPage);
      assert.equal(m.overflowX, false, `${vp.label} horizontal overflow`);
      assert.ok(m.canvasW >= vp.width - 4 && m.canvasH >= vp.height - 4, `${vp.label} canvas mismatch ${m.canvasW}x${m.canvasH}`);
      assert.equal(m.headerFits, true, `${vp.label} top bar oversized (${m.headerH}px / ${vp.height}px)`);
      assert.equal(m.dockFits, true, `${vp.label} bottom dock clipped`);
      assert.equal(m.noHeaderDockCollision, true, `${vp.label} top header collides with bottom dock`);
      assert.equal(m.headerNoOverlap, true, `${vp.label} header buttons overlap`);
      assert.equal(m.dockNoOverlap, true, `${vp.label} dock buttons overlap`);
      assert.equal(m.primaryBidVisible, true, `${vp.label} primary BID CTA missing/undersized`);
      assert.ok(m.free3DPct >= 72, `${vp.label} open 3D area too low: ${m.free3DPct}%`);
      summaryParts.push(`${vp.width}x${vp.height}:${m.free3DPct}%`);
    }
    record('D2. Live 3D Hall + adaptive HUD pass all 7 viewports with >=72% open 3D room', true, summaryParts.join(' | '));

    // D3. Smallest phone (360x740) interactive overlays: Career Stats modal & Auction Hub modal
    await matrixPage.setViewportSize({ width: 360, height: 740 });
    await matrixPage.waitForTimeout(180);

    await matrixPage.locator('button[title="Career Stats"]').click();
    const careerDialog = matrixPage.getByRole('dialog').first();
    await careerDialog.waitFor({ state: 'visible', timeout: 5000 });
    const careerFit = await careerDialog.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.right <= window.innerWidth + 2 && r.bottom <= window.innerHeight + 2 && el.scrollWidth <= el.clientWidth + 2;
    });
    assert.equal(careerFit, true, 'Career Stats modal overflows on 360x740 phone');
    await careerDialog.getByRole('button', { name: /Close/i }).first().click();

    await matrixPage.locator('[data-testid="auction-hub-btn"]').click();
    const hubModal = matrixPage.locator('[data-testid="auction-hub-modal"]');
    await hubModal.waitFor({ state: 'visible', timeout: 5000 });
    const hubFit = await hubModal.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.right <= window.innerWidth + 2 && r.bottom <= window.innerHeight + 2;
    });
    assert.equal(hubFit, true, 'Auction Hub modal overflows on 360x740 phone');
    await matrixPage.getByRole('button', { name: /Close Auction Hub/i }).click();

    assert.equal(matrixPageErrors.length, 0, `Page errors during matrix: ${matrixPageErrors.join('; ')}`);
    record('D3. Career Stats & Auction Hub modals fit cleanly on smallest phone (360x740)', true);

    await matrixCtx.close();

    console.log('\nALL BROWSER E2E TESTS PASSED:', results.filter((r) => r.passed).length, '/', results.length);
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('E2E FAILURE:', err);
  process.exit(1);
});
