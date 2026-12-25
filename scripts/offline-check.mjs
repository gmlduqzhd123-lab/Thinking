/**
 * 게시용 묶음(/Thinking/)을 따로 만들어 오프라인 열기·새 버전 교체·다른 엽쌤 앱 자료 보호를 확인한다.
 * 같은 주소에 다른 앱(/Other/)이 있는 상황을 흉내 낸다.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile, readdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const ROOT = resolve(import.meta.dirname, '..');
const work = await mkdtemp(join(tmpdir(), 'thinking-offline-'));
const dist = join(work, 'dist');
const run = (args, env = {}) => execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'pipe', env: { ...process.env, ...env } });
const stage = name => { run(['scripts/stage-pages-lesson.mjs', join(work, name), dist]); return join(work, name); };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let site = '';
let holdPages = false;
let server;
let port = 0;
async function serve() {
  server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/Other/') { res.setHeader('content-type', 'text/html'); res.end('<title>other</title>other app'); return; }
    if (holdPages && /(\/|\.html)$/.test(path)) return; // 응답 없는 느린 인터넷
    try {
      const file = path.replace(/^\/Thinking\//, '').replace(/^$/, 'index.html');
      const body = await readFile(join(site, file));
      res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
      res.setHeader('cache-control', 'max-age=600'); // GitHub Pages와 같은 조건
      res.end(body);
    } catch { res.statusCode = 404; res.end('missing'); }
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  port = server.address().port;
}
const goOffline = () => new Promise(done => { server.close(done); server.closeAllConnections(); });
const pass = name => console.log(`✅ ${name}`);

let browser;
try {
  run(['node_modules/vite/bin/vite.js', 'build', '--outDir', dist, '--emptyOutDir'], { APP_BASE: '/Thinking/' });
  const v1 = stage('v1');
  // 새 버전: 수업 JS 내용과 이름이 바뀐 다음 게시본
  const assets = await readdir(join(dist, 'assets'));
  const oldJs = assets.find(f => /^lesson-(?!ai-panel).+\.js$/.test(f));
  await writeFile(join(dist, 'assets', 'lesson-NEXTVER1.js'), `${await readFile(join(dist, 'assets', oldJs), 'utf8')}\n;document.documentElement.dataset.next='1';`);
  await writeFile(join(dist, 'lesson.html'), (await readFile(join(dist, 'lesson.html'), 'utf8')).replaceAll(oldJs, 'lesson-NEXTVER1.js'));
  const v2 = stage('v2');

  const files = JSON.parse((await readFile(join(v1, 'sw.js'), 'utf8')).match(/new Set\((\[.*?\])\.map/)[1]);
  let bytes = 0;
  for (const f of files) bytes += (await stat(join(v1, f || 'index.html'))).size;
  assert.ok(!files.some(f => /wasm|onnx|models|^\/|\.\.|:/.test(f)) && bytes < 400 * 1024, `${bytes}`);
  pass(`저장 목록은 수업 화면 파일 ${files.length}개·${Math.round(bytes / 1024)}KB (AI 모델·WASM 없음)`);

  site = v1;
  await serve();
  const home = `http://127.0.0.1:${port}/Thinking/`;
  browser = await chromium.launch(process.env.M0_BROWSER_PATH ? { executablePath: process.env.M0_BROWSER_PATH } : {});
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  // 같은 주소를 쓰는 다른 앱의 자료
  await page.goto(`http://127.0.0.1:${port}/Other/`);
  await page.evaluate(async () => {
    localStorage.setItem('other-app', 'keep');
    await (await caches.open('other-cache')).put('/Other/data', new Response('keep'));
    await new Promise((ok, no) => { const r = indexedDB.open('other-db'); r.onsuccess = () => { r.result.close(); ok(); }; r.onerror = no; });
  });
  const storage = () => page.evaluate(async () => ({
    keys: Object.keys(localStorage).sort(), session: sessionStorage.length,
    caches: (await caches.keys()).sort(), dbs: (await indexedDB.databases()).map(d => d.name),
    other: localStorage.getItem('other-app') + await (await (await caches.open('other-cache')).match('/Other/data')).text(),
  }));
  const onlyOurs = s => {
    assert.ok(s.keys.every(k => k === 'other-app' || k.startsWith('thinking-')) && s.caches.every(k => k === 'other-cache' || k.startsWith('thinking-')), JSON.stringify(s));
    assert.equal(s.other, 'keepkeep');
    assert.deepEqual([s.session, s.dbs], [0, ['other-db']]);
  };
  const ready = () => page.waitForFunction(() => navigator.serviceWorker.controller);

  await page.goto(home);
  await ready();
  const scopes = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => new URL(r.scope).pathname));
  assert.deepEqual(scopes, ['/Thinking/']);
  await page.click('#menu-btn');
  await page.click('#theme-toggle');
  await page.keyboard.press('Escape');
  await page.click('[data-unit-id="M01"]');
  await page.click('[data-pick-poll="first"][data-pick-choice="A"]');
  const first = await storage();
  onlyOurs(first);
  assert.equal(first.caches.length, 2);
  assert.ok(!(await page.evaluate(() => localStorage.getItem('thinking-settings'))).includes('"A"'));
  pass('이름은 thinking-만, 활동 범위는 /Thinking/만, 다른 앱 자료 그대로, 학생 답은 저장 안 함');

  // 인터넷이 끊긴 상태에서 새로 열기·QR 주소로 열기·끝까지 수업
  await goOffline();
  for (const path of ['', 'lesson.html', '?topic=2', 'lesson.html?topic=3&scale=large']) {
    await page.goto(home + path);
    await page.locator(path.includes('topic') ? '[data-pick-poll="first"]' : '.story-tile').first().waitFor({ timeout: 5000 });
  }
  assert.match(await page.locator('#step h2').textContent(), /1\/6과 1\/2/);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await page.click('#menu-btn');
  await page.click('#qr-share-btn');
  assert.ok(await page.locator('.qr-code-svg').isVisible());
  await page.click('[data-pick-poll="first"][data-pick-choice="A"]');
  for (let i = 0; i < 3; i++) await page.locator('button[data-action="next"]').press('Enter');
  assert.match(await page.locator('#step h2').innerText(), /오늘의 발견/);
  const outside = await context.newPage();
  assert.equal(await outside.goto(`http://127.0.0.1:${port}/Other/`).then(() => 'opened', () => 'failed'), 'failed');
  await outside.close();
  pass('인터넷이 끊겨도 첫 화면·QR 주소·4단계까지 열림, 다른 앱 주소에는 관여하지 않음');

  // 응답이 없는 느린 인터넷
  await serve();
  holdPages = true;
  const start = Date.now();
  await page.goto(home);
  await page.locator('#step h2').waitFor();
  const waited = Date.now() - start;
  assert.ok(waited > 2500 && waited < 8000, `${waited}ms`);
  holdPages = false;
  pass(`인터넷이 멈춘 듯 느리면 저장본으로 열림 (${(waited / 1000).toFixed(1)}초)`);

  // 새 버전 게시: 바로 새 화면, 옛 저장본만 정리
  site = v2;
  await page.goto(home);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.next), '1');
  const oldCache = first.caches.find(k => k.startsWith('thinking-'));
  let next = await storage();
  for (const until = Date.now() + 15000; next.caches.includes(oldCache) && Date.now() < until;) {
    await new Promise(done => setTimeout(done, 100));
    next = await storage();
  }
  assert.ok(!next.caches.includes(oldCache), '옛 저장본이 남아 있음');
  onlyOurs(next);
  assert.equal(next.caches.length, 2);
  await goOffline();
  await page.goto(home);
  await page.locator('#step h2').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.next), '1');
  pass('새 버전이 올라오면 바로 새 화면, 옛 저장본은 하나만 정리되고 다른 앱 자료는 그대로');

  assert.deepEqual(errors, []);
  console.log('PASS: offline');
} finally {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  await rm(work, { recursive: true, force: true });
}
