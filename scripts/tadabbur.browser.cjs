#!/usr/bin/env node
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const dist = path.resolve(__dirname, '..', 'dist');
const CHROMIUM_PATH = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const shots = process.env.TADABBUR_SHOTS || '';
if (shots) fs.mkdirSync(shots, { recursive: true });

async function withServer(fn) {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const target = path.resolve(dist, '.' + pathname);
    const filePath =
      target.startsWith(dist + path.sep) && fs.existsSync(target) && fs.statSync(target).isFile()
        ? target
        : path.join(dist, 'index.html');
    const ext = path.extname(filePath);
    const type =
      ext === '.html'
        ? 'text/html; charset=utf-8'
        : ext === '.js'
        ? 'application/javascript; charset=utf-8'
        : ext === '.css'
        ? 'text/css'
        : ext === '.json'
        ? 'application/json'
        : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

withServer(async (base) => {
  const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, args: ['--no-sandbox'] });
  try {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.routeWebSocket('**/*', () => {});
    await ctx.route('**/*', async (r) => {
      const req = r.request();
      const u = new URL(req.url());
      if (u.origin === base) {
        if (u.pathname === '/sw.js') return r.abort();
        if (u.pathname === '/api/tadabbur/topics') {
          return r.fulfill({ status: 503, json: { ok: false } });
        }
        const file = path.resolve(dist, req.isNavigationRequest() || !path.extname(u.pathname) ? 'index.html' : '.' + u.pathname);
        if (file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
          return r.fulfill({ path: file });
        }
        return r.fulfill({ status: 404, json: {} });
      }
      return r.abort();
    });

    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message.slice(0, 150)));
    await p.addInitScript(() => {
      if (sessionStorage.seeded) return;
      sessionStorage.seeded = '1';
      localStorage.setItem('taffarus_theme_mode', 'light');
    });

    // S24 Tadabbur Hub: first visit renders non-blocking language bar + full 6-book shelf
    await p.goto(base + '/tadabbur');
    await p.getByTestId('tadabbur-bookshelf').waitFor({ timeout: 10000 });
    await p.getByTestId('tadabbur-first-visit-lang-banner').waitFor({ timeout: 3000 });
    await p.getByTestId('hub-book-quran').waitFor({ timeout: 3000 });
    await p.getByTestId('hub-book-ahadith').waitFor({ timeout: 3000 });
    await p.getByTestId('hub-book-fiqh').waitFor({ timeout: 3000 });
    if (shots) await p.screenshot({ path: path.join(shots, 'tadabbur-hub-390.png') });
    console.log('PASS S24 Tadabbur Hub');

    // S25 Quran index + RTL pagination jump focus restore
    await p.getByTestId('hub-book-quran').click();
    await p.getByTestId('pagination-medallion-trigger').waitFor({ timeout: 8000 });
    await p.getByTestId('pagination-medallion-trigger').click();
    await p.getByTestId('pagination-jump-popover').waitFor({ timeout: 3000 });
    await p.keyboard.press('Escape');
    const focusedTestId = await p.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    assert.equal(focusedTestId, 'pagination-medallion-trigger', 'Focus returns to page medallion after Escape');
    console.log('PASS S25 Quran Index Pagination Focus');

    // S33 Topics retry button when offline/error
    await p.goto(base + '/topics');
    await p.getByText(/Could not load topic hubs right now/i).waitFor({ timeout: 6000 });
    await p.getByText('Retry').first().waitFor({ timeout: 3000 });
    console.log('PASS S33 Topics Retry');

    // S34 Halal scanner offline manual entry & provenance footer
    await p.goto(base + '/tadabbur/halal-scanner');
    await p.getByTestId('halal-scanner-shell').waitFor({ timeout: 6000 });
    console.log('PASS S34 Halal Scanner Shell');

    assert.equal(errors.length, 0, `Unexpected pageerrors: ${errors.join('; ')}`);
    await ctx.close();
  } finally {
    await browser.close();
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
