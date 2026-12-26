import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const browserPath = process.env.M0_BROWSER_PATH || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft Edge/Application/msedge.exe',
].find(existsSync);
const browser = await chromium.launch(browserPath ? { executablePath: browserPath, headless: true } : { channel: 'msedge', headless: true });
const base = process.env.TEST_URL || 'http://127.0.0.1:4173/';
const page = await browser.newPage();
const requests = [];
const errors = [];
page.on('request', request => requests.push({ method: request.method(), url: request.url(), body: request.postData() || '' }));
page.on('pageerror', error => errors.push(error.message));

try {
  await page.goto(new URL('lesson.html', base).href);

  // 첫 화면: 이야기 고르기 하나만 묻는다
  assert.doesNotMatch(await page.locator('body').innerText(), /M01|M02|M03/);
  assert.equal(await page.locator('#step h2').innerText(), '어떤 이야기로 생각해 볼까요?');
  assert.equal(await page.locator('[data-pick-poll], .step-pill').count(), 0);
  await page.click('[data-unit-id="M01"]');

  // 1단계: 이야기 카드 1클릭 시작 + 처음 생각 고르기 + 이유 말풍선
  assert.equal(await page.locator('.step-pill').count(), 4);
  assert.match(await page.locator('#step h2').innerText(), /어느 쪽이 더 클까요\?/);

  await page.click('button[data-pick-poll="first"][data-pick-choice="B"]');
  assert.match(await page.locator('.fork-btn[aria-pressed="true"]').textContent(), /1\/5/);
  await page.click('button[data-reason="0"]');

  // 선택형 학급 인원 집계 접기 메뉴 검증
  await page.click('#menu-btn');
  await page.click('[data-action="open-tools"]');
  await page.click('.class-poll-details summary');
  await page.click('button[data-action="fill-sample"][data-target-poll="first"]');
  assert.match(await page.locator('.class-poll-status').innerText(), /집계 완료/);

  // 2단계: 직접 실험하기. 화면마다 할 일이 하나: 똑같이 자르기 → 포개기 → 사람 늘리기
  const go = page.locator('#go');
  await page.click('button[data-action="next"]');
  assert.match(await page.locator('#step h2').innerText(), /포개어 볼까요\?/);
  assert.match(await page.locator('.lead').textContent(), /1\/5이 더 크다/);
  await go.press('Enter');
  await go.press('Enter');
  assert.equal(await page.locator('.overlay').isVisible(), true);
  assert.match(await page.locator('.found').textContent(), /덜 나눈 1\/3 조각이 더 길어요/);
  await go.press('Enter');

  // 처음에는 위쪽 막대와 같은 3명에서 시작한다
  assert.match(await page.locator('#step h2').innerText(), /한 조각은 어떻게 될까요\?/);
  for (let i = 3; i < 12; i++) await page.getByRole('button', { name: '한 명 늘리기' }).click();
  assert.equal(await page.getByRole('button', { name: '한 명 늘리기' }).isDisabled(), true);
  assert.equal(await page.locator('.stepper output').innerText(), '12명');
  assert.match(await page.locator('.lanes .cells').last().getAttribute('aria-label'), /12분의 1/);

  // 3단계: 다시 점검하기 (한 화면에 문제 하나, 고르면 바로 확인, 응용 문제는 B가 정답)
  await go.press('Enter');
  assert.match(await page.locator('#step h2').textContent(), /1\/3과 1\/5/);
  await page.click('button[data-pick-poll="again"][data-pick-choice="A"]');
  assert.match(await page.locator('.verdict').innerText(), /맞아요!/);
  await go.press('Enter');
  assert.match(await page.locator('#step h2').textContent(), /이번에는/);
  await page.locator('button[data-pick-poll="transfer"][data-pick-choice="B"]').press('Enter');
  assert.match(await page.locator('.verdict').innerText(), /맞아요!/);

  // 4단계: 오늘의 발견 (규칙 한 문장 완성 → 생각이 자란 길)
  await go.press('Enter');
  assert.match(await page.locator('.step-pill.current').innerText(), /오늘의 발견/);
  assert.equal(await page.locator('.boxes').isVisible(), false);
  await page.locator('[data-rule-choice="smaller"]').press('Enter');
  assert.equal(await page.locator('.blank').innerText(), '작아집니다');
  assert.equal(await page.locator('.box.right').count(), 2);

  // 새로고침 및 bfcache(pageshow) 시 메모리 초기화 검증
  await page.reload();
  assert.match(await page.locator('#step h2').innerText(), /어떤 이야기로/);
  await page.click('[data-unit-id="M01"]');
  await page.click('button[data-pick-poll="first"][data-pick-choice="A"]');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  assert.match(await page.locator('#step h2').innerText(), /어떤 이야기로/);
  await page.click('[data-unit-id="M01"]');
  assert.equal(await page.locator('[aria-pressed="true"][data-pick-poll]').count(), 0);

  assert.deepEqual(errors, []);
  assert.ok(requests.every(request => request.method === 'GET' && new URL(request.url).origin === new URL(base).origin && !request.body));
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  // 게시 주소(/Thinking/)에는 오프라인용 캐시가 있으므로 thinking- 이름만, 그 밖에서는 비어 있어야 한다 (CLAUDE.md 4번).
  const cacheNames = await page.evaluate(() => caches.keys());
  const published = new URL(base).pathname.startsWith('/Thinking/');
  assert.deepEqual(published ? cacheNames.filter(name => !name.startsWith('thinking-')) : cacheNames, []);
  assert.equal(await page.evaluate(async () => (await indexedDB.databases()).length), 0);
  console.log(JSON.stringify({ lesson: '4-step streamlined flow', privacy: 'memory-only', browserErrors: errors.length }));
} finally {
  await browser.close();
}
