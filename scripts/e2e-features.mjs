/**
 * E2E 기능 테스트 · 4단계 단순화 및 핵심 탐구 경험 종합 검증.
 */

import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const results = [];

function log(name, pass, detail = '') {
  const icon = pass ? '✅' : '❌';
  results.push({ name, pass, detail });
  console.log(`${icon} ${name}${detail ? ` — ${detail}` : ''}`);
}

/** 1단계(생각 고르기)를 바로 여는 주소. 이야기를 적지 않은 주소에서는 첫 화면(이야기 고르기)이 열린다. */
const think = (query = '') => `${BASE}lesson.html${/topic|unit|pair/.test(query) ? query : `?topic=1${query.replace('?', '&')}`}`;
/** 위쪽 '메뉴'를 열고 그 안의 단추를 누른다. */
const menuClick = async (page, selector) => {
  if (!await page.locator('.menu[open]').count()) await page.click('#menu-btn');
  await page.click(selector);
};
/** 첫 화면으로 돌아가 이야기를 고른다. */
const pickStory = async (page, selector) => { await page.click('[data-action="home"]'); await page.click(selector); };
/** 선생님 도구와 그 안의 거수 투표까지 펼친다. 메뉴에서 켜야 나온다. */
const openTools = async page => {
  if (!await page.locator('.teacher-tools').count()) await menuClick(page, '[data-action="open-tools"]');
  await page.evaluate(() => { for (const d of document.querySelectorAll('.teacher-tools, .class-poll-details')) d.open = true; });
};

/** 바로 누르기. '톡톡 두 번' 막기에 걸리지 않게 키보드로 누른 것처럼 누른다. */
const press = (page, selector) => page.locator(selector).first().evaluate(e => e.click());
/** 2~4단계 화면 열기: 위쪽 단계 단추(0~3)와 제목 위의 두 번째 점(실험 2, 문제 2) */
const show = async (page, step, second = false) => {
  await press(page, `button[data-step-index="${step}"]`);
  if (second) await press(page, '.kicker button:last-child');
};
/** 3단계 문제를 열고 답을 고른다. */
const answer = async (page, poll, choice) => {
  await show(page, 2, poll === 'transfer');
  await press(page, `[data-pick-poll="${poll}"][data-pick-choice="${choice}"]`);
};
/** 4단계에서 규칙을 완성한다. */
const solve = async page => {
  await show(page, 3);
  if (await page.locator('.words').count()) await press(page, '[data-rule-choice="smaller"]');
};
/** '다른 실험 5가지'(2단계)나 '더 해 보기'(4단계)의 no번째를 연다. */
const openSide = async (page, no) => {
  if (!await page.locator('.more[open]').count()) await press(page, '#more-btn');
  await press(page, `[data-side="${no}"]`);
};
const squeeze = text => text.replace(/\s/g, '');
/** 2~4단계의 모든 화면을 차례로 열고, 모습이 바뀔 때마다 visit(이름)을 부른다. */
async function walkLesson(page, visit) {
  const tap = selector => press(page, selector);
  const after = async (name, ...taps) => { for (const t of taps) await tap(t); await visit(name); };
  await show(page, 1);
  await visit('실험 1');
  await after('실험 1 나눈 뒤', '#go');
  await after('실험 1 포갠 뒤', '#go');
  await after('실험 2', '#go');
  await after('실험 2 늘린 뒤', '[data-action="more"]');
  await after('다른 실험 고르기', '#more-btn');
  const flags = [2, 3, 4, 6, 12].map(d => `[data-flag-denom="${d}"]`);
  for (const [no, name, ...taps] of [[1, '조각 모으기', '[data-action="fill-piece"]'], [2, '똑같이 나누기', '[data-action="fair-cut"]'], [3, '수직선', ...flags], [4, '전체가 다르면', '[data-action="trap-cut"]'], [5, '시계와 초콜릿', '[data-real-denom="3"]']]) {
    await openSide(page, no);
    await visit(name);
    await after(`${name} 뒤`, ...taps);
  }
  await tap('[data-action="next"]');
  for (const poll of ['again', 'transfer']) {
    const [a, b] = await page.locator('.sign').evaluateAll(all => all.map(e => Number(e.textContent.match(/1\/(\d+)/)[1])));
    const [right, wrong] = a < b ? 'AB' : 'BA';
    const pick = ch => `[data-pick-poll="${poll}"][data-pick-choice="${ch}"]`;
    await visit(`문제 ${poll}`);
    await after(`문제 ${poll} 틀림`, pick(wrong));
    await after(`문제 ${poll} 또 틀림`, pick('C'));
    await after(`문제 ${poll} 맞음`, pick(right));
    await tap('#go');
  }
  await visit('오늘의 발견');
  await after('오늘의 발견 틀림', '[data-rule-choice="bigger"]');
  await after('오늘의 발견 완성', '[data-rule-choice="smaller"]');
  await after('더 해 보기 고르기', '#more-btn');
  for (const [no, name, wrong, ...taps] of [
    [1, '편지', '[data-letter-choice="wrong"]', '[data-letter-choice="correct"]'],
    [2, '더 큰 분수 고르기', '[data-duel-round="0"][data-duel-pick="left"]', '[data-duel-round="0"][data-duel-pick="right"]', '#duel-battle-toggle'],
    [3, '분수 기차', '[data-train-denom="9"]', '[data-action="train-reset"]', '[data-train-denom="2"]', '[data-train-denom="6"]', '[data-train-denom="9"]'],
    [4, '숨은 분모', '[data-mystery-denom="8"]', '[data-mystery-denom="5"]'],
    [5, '다음 시간', '[data-bridge-pick="left"]', '[data-bridge-pick="right"]'],
  ]) {
    await openSide(page, no);
    await visit(name);
    await after(`${name} 틀림`, wrong);
    await after(`${name} 뒤`, ...taps);
  }
}

async function testM0Features(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404 (Not Found)')) errors.push(m.text()); });

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });

  // 1. 다크 모드 토글
  const toggle = page.locator('#theme-toggle');
  const toggleVisible = await toggle.isVisible();
  log('M0 다크 모드 토글 표시', toggleVisible);

  if (toggleVisible) {
    await toggle.click();
    const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    log('M0 다크 모드 전환', theme === 'dark', `data-theme="${theme}"`);
    await toggle.click();
    const themeLight = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    log('M0 라이트 모드 복원', themeLight === 'light', `data-theme="${themeLight}"`);
  }

  // 2. 큰 글씨 모드 토글
  const scaleToggle = page.locator('#scale-toggle');
  await scaleToggle.click();
  const scaleAttr = await page.evaluate(() => document.documentElement.getAttribute('data-scale'));
  log('M0 큰 글씨 모드 전환', scaleAttr === 'large', `data-scale="${scaleAttr}"`);
  await scaleToggle.click();

  // 3. 진행률 바 DOM 존재
  const progressBar = page.locator('#progress');
  const progressExists = await progressBar.count() > 0;
  log('M0 진행률 바 DOM 존재', progressExists);

  if (progressExists) {
    const hidden = await progressBar.isHidden();
    log('M0 진행률 바 초기 hidden', hidden);
  }

  // 4. 유사도 시각화 CSS 존재
  const hasSimilarityStyles = await page.evaluate(() => {
    const sheets = [...document.styleSheets];
    for (const sheet of sheets) {
      try {
        for (const rule of sheet.cssRules) {
          if (rule.selectorText?.includes('.similarity-track')) return true;
        }
      } catch { /* cross-origin */ }
    }
    return false;
  });
  log('M0 유사도 CSS 클래스 존재', hasSimilarityStyles);

  // 5. 임계값 시뮬레이터 및 일괄 검증 UI 확인
  const simSlider = page.locator('#threshold-sim');
  const batchBtn = page.locator('#batch-eval');
  log('M0 임계값 슬라이더 및 일괄 검증 버튼 존재', (await simSlider.count()) === 1 && (await batchBtn.count()) === 1);
  await simSlider.fill('0.55');
  await simSlider.dispatchEvent('input');
  const simValText = await page.locator('#threshold-sim-val').textContent();
  log('M0 임계값 슬라이더 실시간 반영', simValText === '0.55', `val="${simValText}"`);
  await page.click('#threshold-reset');
  const resetValText = await page.locator('#threshold-sim-val').textContent();
  log('M0 임계값 초기화 작동', resetValText === '0.48', `val="${resetValText}"`);

  // 6. 버튼 최소 터치 크기
  const buttons = await page.locator('button').all();
  let allButtonsMinHeight = true;
  for (const btn of buttons) {
    const box = await btn.boundingBox();
    if (box && box.height < 38) {
      allButtonsMinHeight = false;
      break;
    }
  }
  log('M0 버튼 최소 높이 ≥38px', allButtonsMinHeight, `${buttons.length}개 확인`);

  // 7. CSS 변수 정의됨
  const cssVars = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return {
      bg: style.getPropertyValue('--color-bg').trim(),
      text: style.getPropertyValue('--color-text').trim(),
    };
  });
  log('M0 CSS 변수 정의됨', cssVars.bg !== '' && cssVars.text !== '', `bg="${cssVars.bg}"`);
  log('M0 JS 에러 없음', errors.length === 0, errors.length > 0 ? errors.join('; ') : '');

  await page.close();
}

async function testLessonFeatures(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404 (Not Found)')) errors.push(m.text()); });

  await page.goto(`${BASE}lesson.html`, { waitUntil: 'domcontentloaded' });

  // #3. 첫 화면 이야기 카드 1클릭으로 즉시 1번 문제 시작 확인
  const unitCards = page.locator('.story-tile');
  log('개선 #3: 첫 화면 이야기 카드 3개 1클릭 시작 제공', (await unitCards.count()) === 3);
  await page.click('button[data-unit-id="M02"]');
  const h2M02 = await page.locator('#step h2').textContent();
  log('개선 #3: 단원 카드 클릭 즉시 해당 분수 문제(1/4 vs 1/7) 시작', h2M02?.includes('1/7과 1/4') ?? false, `"${h2M02}"`);
  await pickStory(page, 'button[data-unit-id="M01"]');

  // #1. 4단계 핵심 흐름 압축 확인
  const pillCount = await page.locator('.step-pill').count();
  log('개선 #1: 10단계를 4단계 핵심 흐름으로 압축', pillCount === 4, `${pillCount}단계`);

  // #5 & #9. 불필요한 상단 노란 경고 박스 및 타이머 박스 제거 확인
  const timerCount = await page.locator('.timer').count();
  const noticeCount = await page.locator('aside.notice').count();
  log('개선 #5·#9: 상단 경고 박스 및 타이머 제거로 깔끔한 첫 화면', timerCount === 0 && noticeCount === 0);

  // #2. 1단계에는 모양 바꾸는 버튼이 없다 (눈금 힌트를 켰을 때만 그림 곁에 나온다)
  const step1ToolbarBtns = await page.locator('.visual-toolbar button').count();
  log('개선 #2: 1단계 처음 화면에는 그림 모양 버튼 없음', step1ToolbarBtns === 0, `${step1ToolbarBtns}개`);

  // #1. 캐릭터 스토리 딜레마, TTS 읽어주기(#5), 효과음 토글(#5) 및 선생님 발문 톡 확인
  const storyCard = await page.locator('.story-dilemma-card').textContent();
  log('재미 개선 #1: 캐릭터 고민(스토리 딜레마) 도입', storyCard?.includes('민수') ?? false);
  await page.click('button[data-action="speak-story"]');
  const ttsStatus = await page.locator('#tts-status').textContent();
  log('추가 개발 #5: 이야기 음성 읽어주기(TTS) 및 효과음 토글 작동', /소리를 켜세요|읽을 수 없어요/.test(ttsStatus ?? '') && (await page.locator('#sound-toggle').count()) === 1);
  await openTools(page);
  const talkBanner = await page.locator('.teacher-talk-banner').textContent();
  log('재미 개선 #7: 교실 수업용 선생님 질문 톡 제공', talkBanner?.includes('선생님 질문 톡') ?? false);

  // #2. 1단계 정답 스포일러 방지(조각 그림 없음) 및 힌트 토글
  log('재미 개선 #2: 1단계는 정답이 보이는 조각 그림 없이 질문만', (await page.locator('#step figure').count()) === 0);
  await menuClick(page, 'button[data-action="toggle-spoiler"]');
  const revealedSvgLabel = await page.locator('figure.fraction svg').first().getAttribute('aria-label');
  log('재미 개선 #2: 자른 눈금 힌트 미리 보기 토글 작동', revealedSvgLabel?.includes('3분의 1') ?? false);
  await page.click('button[data-action="toggle-pattern"]');
  const hasPatternClass = await page.locator('figure.fraction.pattern-active').count();
  log('고도화 #8: 색각 안전 빗금 패턴(UDL) 토글 작동', hasPatternClass === 2);
  await page.click('button[data-action="toggle-pattern"]');

  // 고도화 #7: 30초 짝 토론 벨 & 발표 모둠 뽑기 작동
  await page.click('button[data-action="talk-bell"]');
  const bellText = await page.locator('#talk-bell-btn').textContent();
  await page.click('button[data-action="pick-group"]');
  const groupText = await page.locator('#picked-group-badge').textContent();
  log('고도화 #7: 30초 짝 토론 벨 및 발표 모둠 뽑기 작동', (bellText?.includes('30초') ?? false) && (groupText?.includes('1모둠') ?? false));
  await page.click('button[data-action="talk-bell"]');

  await page.click('button[data-action="toggle-model"]');
  log('둥근 피자(원형) 모형 전환 작동', (await page.locator('.fraction-circle').count()) === 2);
  await page.click('button[data-action="toggle-model"]');
  await menuClick(page, 'button[data-action="toggle-spoiler"]');

  // #4. 기본 방식을 1클릭 보기 선택으로 통일 + 숫자키(2) 단축키 + 확신 온도계(#5) + #7 스마트보드 +1 거수 투표
  await page.keyboard.press('2');
  const chosen = (await page.locator('.fork-btn[aria-pressed="true"]').allTextContents()).map(t => t.replace(/\s/g, ''));
  log('개선 #4 & 고도화 #8: 1클릭/숫자키(1~4) 보기 선택 및 고른 답 표시', chosen.length === 1 && chosen[0].startsWith('B1/5'), chosen.join());
  await page.click('button[data-conf-poll="first"][data-conf-level="low"]');
  const confPressed = await page.locator('button[data-conf-poll="first"][data-conf-level="low"]').getAttribute('aria-pressed');
  log('고도화 #5: 1단계 내 생각 확신 온도계 선택 작동', confPressed === 'true');

  await page.click('button[data-vote-poll="first"][data-vote-choice="A"][data-vote-delta="1"]');
  const voteInputA = await page.locator('input[data-count="A"][data-count-poll="first"]').inputValue();
  log('재미 개선 #7: 스마트보드 +1 원터치 거수 투표 카운터 작동', voteInputA === '1', `A="${voteInputA}"`);
  const pollBarsCount = await page.locator('.live-poll-chart[data-chart-poll="first"] .poll-bar-row').count();
  const firstBarWidth = await page.locator('.live-poll-chart[data-chart-poll="first"] .poll-bar-fill').first().getAttribute('width');
  log('추가 개발 #8: 교사용 거수 투표 실시간 가로 막대그래프 시각화', pollBarsCount === 4 && Number(firstBarWidth) > 0, `${pollBarsCount}개 막대 (A 폭=${firstBarWidth}%)`);
  await page.click('button[data-action="toggle-poll-blind"]');
  const blindStatus = await page.locator('.class-poll-status').textContent();
  log('재미 개선 #7: 투표 결과 잠시 가리기 작동', blindStatus?.includes('가려 두었습니다') ?? false);
  await page.click('button[data-action="toggle-poll-blind"]');

  await page.click('button[data-reason="0"]');

  // 2단계 실험 1: 처음 생각을 되짚고, 파란 단추 하나로 나누기 → 포개기 → 다음 실험
  await page.click('button[data-action="next"]');
  const textOf = async selector => (await page.locator(selector).first().textContent()) ?? '';
  const lead = await textOf('#step .lead');
  log('개선 #6: 1단계에서 고른 생각을 2단계에서 되짚음', lead.includes('1/5이 더 크다') && lead.includes('정말 그럴까요'), `"${lead}"`);
  const buttons = [];
  for (let i = 0; i < 3; i++) {
    buttons.push(`${await textOf('#go')}:${await page.locator('.lanes .whole').count()}:${await page.locator('.overlay').count()}`);
    if (i < 2) await press(page, '#go');
  }
  const overlap = await textOf('.found');
  log('재미 개선 #5: 실험 1은 단추 하나로 나누고 포개어 길이 차이를 보여 줌', buttons.join() === '똑같이 나누기:2:0,조각 포개기:0:0,다음 실험 →:0:1' && overlap === '덜 나눈 1/3 조각이 더 길어요!', `${buttons} "${overlap}"`);

  await press(page, '#go');
  const moreBtn = page.locator('button[data-action="more"]');
  await moreBtn.focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press('Enter');
  const atEnd = await page.evaluate(() => ({
    out: document.querySelector('.stepper output').textContent,
    focus: document.activeElement?.dataset.action,
    bars: [...document.querySelectorAll('.lanes .cells')].map(e => e.getAttribute('aria-label')),
    text: document.querySelector('.found').textContent,
  }));
  log('개선 #7·#8: 실험 2 한 명씩 늘리기로 12명까지, 위쪽 막대 1/3 고정, 키보드 위치 유지', atEnd.out === '12명' && atEnd.focus === 'less' && atEnd.bars[0].includes('3분의 1') && atEnd.bars[1].includes('12분의 1') && atEnd.text.includes('작아졌어요') && await moreBtn.isDisabled(), JSON.stringify(atEnd));

  await press(page, '#more-btn');
  const names = (await page.locator('.tiles button').allTextContents()).map(t => t.trim());
  log('디자인 통합 개편: 나머지 실험은 "다른 실험 5가지"에서 하나씩 고름', names.join() === '조각 모으기,똑같이 나누기,수직선에 놓기,전체가 다르면,시계와 초콜릿', names.join());

  await openSide(page, 1);
  for (let i = 1; i < 5; i++) await press(page, '[data-action="fill-piece"]');
  const fillWholeText = await textOf('.found');
  log('추가 개발 #1: 단위분수 조각을 모아 전체 1 채우기 완성 작동', fillWholeText === '5개를 모으면 전체 1이에요!' && await page.locator('.cells .on').count() === 5, fillWholeText);

  await openSide(page, 2);
  const unfairText = await textOf('.found');
  await press(page, '[data-action="fair-cut"]');
  const fairCutText = await textOf('.found');
  log('고도화 #4: 똑같이 나누지 않은 조각과 똑같이 나눈 조각 비교 작동', !/1\/3|아니에요/.test(unfairText) && fairCutText === '똑같이 나누었으니 1/3이에요! 아까 조각은 1/3이 아니었어요.', `${unfairText} → ${fairCutText}`);

  await openSide(page, 3);
  for (const d of [12, 2, 6, 3, 4]) await press(page, `[data-flag-denom="${d}"]`);
  const flagLineText = squeeze(await textOf('.found'));
  await press(page, '[data-flag-denom="3"]');
  log('고도화 #6: 0~1 수직선 위에 여러 단위분수 깃발 꽂기 및 빼기 작동', flagLineText.startsWith('1/2>1/3>1/4>1/6>1/12') && await page.locator('g[data-svg-flag]').count() === 4, flagLineText);

  await openSide(page, 4);
  await press(page, '[data-action="trap-cut"]');
  const trapText = await textOf('.found');
  log('재미 개선 #6: 전체 크기가 다를 때는 어느 쪽 조각인지 밝혀 말함', trapText.startsWith('큰 초코바의 1/4 조각이 더 커요') && trapText.includes('전체가 같아야') && !trapText.includes('1/4이'), trapText);

  await openSide(page, 5);
  const real = [];
  for (const d of [2, 3, 4]) { await press(page, `[data-real-denom="${d}"]`); real.push(squeeze(await textOf('.found'))); }
  log('추가 개발 #6: 생활 속 시계(30·20·15분)와 12칸 초콜릿(6·4·3칸) 단위분수 실험 작동', real.join() === '1시간의1/2은30분,12칸의1/2은6칸,1시간의1/3은20분,12칸의1/3은4칸,1시간의1/4은15분,12칸의1/4은3칸', real.join());

  // 3단계: 한 화면에 문제 하나. 답을 고르기 전에는 그림이 없고, 고르면 그 자리에서 막대로 확인한다
  await page.click('button[data-action="next"]');
  const duplicateIds = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map(el => el.id).filter(Boolean);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  log('3단계 DOM 중복 ID 없음', duplicateIds.length === 0, duplicateIds.length > 0 ? duplicateIds.join(', ') : '');
  const askedPolls = () => page.evaluate(() => [...new Set([...document.querySelectorAll('[data-pick-poll]')].map(e => e.dataset.pickPoll))].join());
  const pictures = () => page.locator('#step .cells, #step svg:not(.sharing svg, .poll-bar-svg)').count();
  const checks = [await askedPolls(), await pictures()];
  await page.click('button[data-pick-poll="again"][data-pick-choice="A"]');
  await page.click('button[data-conf-poll="again"][data-conf-level="high"]');
  checks.push(await textOf('.verdict .found'));
  await page.click('button[data-action="next"]');
  checks.push(await askedPolls(), await pictures());
  await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
  checks.push(await textOf('.verdict .found'), await page.locator('.verdict .cells').count());
  log('개선 #8: 3단계는 한 화면에 문제 하나, 고르기 전에는 그림을 숨기고 고르면 바로 확인', checks.join('|') === 'again|0|맞아요! 덜 나눈 1/3 조각이 더 커요.|transfer|0|맞아요! 덜 나눈 1/4 조각이 더 커요.|2', checks.join('|'));

  // 4단계: 규칙 한 문장 → 내 생각이 자란 길·스탬프·다음 할 일
  await page.click('button[data-action="next"]');
  const beforeRule = [await textOf('.blank'), await page.locator('.word').count(), await page.locator('.boxes').isVisible(), await page.locator('.foot').count()];
  await press(page, '[data-rule-choice="smaller"]');
  const boxes = (await page.locator('.box').allInnerTexts()).map(squeeze);
  log('재미 개선 #8: 알맞은 말을 골라 규칙 한 문장을 완성하면 다음 할 일이 나옴', beforeRule.join() === '?,3,false,0' && await textOf('.blank') === '작아집니다' && await page.locator('.word').count() === 0 && await page.locator('#go').isVisible(), beforeRule.join());
  log('개선 #10 & 고도화 #5: 4단계에 내 생각이 자란 길과 확신 표시', boxes.join('|') === '처음생각1/5이더크다헷갈려요|실험후1/3이더크다✓확신해요!|응용문제1/4이더크다✓', boxes.join('|'));
  const stamp = await page.locator('.stamps .done').allTextContents();
  log('재미 개선 #9: 3대 주제 스탬프 투어 보드 획득 확인', stamp.join() === '초코바 나누기 ✓' && await page.locator('.stamps > div').count() === 3, stamp.join());
  log('제로클러터 전략 #5: 4단계 클리어 순간 무중력 색종이(#confetti-burst) 연출 작동', await page.locator('#confetti-burst').count() === 1);

  // 거수 기록을 두 번 했으면 4단계에서 앞뒤를 견준다
  const earlyChart = await page.locator('#poll-before-after-chart').count();
  await show(page, 2);
  await openTools(page);
  await press(page, 'button[data-action="fill-sample"][data-target-poll="again"]');
  const step3Chart = await page.locator('#poll-before-after-chart').count();
  await show(page, 3);
  log('고도화 #9: 실험 전(1단계)과 후(3단계) 학급 생각 변화 비교 차트는 4단계에서만 표시', earlyChart === 0 && step3Chart === 0 && await page.locator('#poll-before-after-chart').isVisible(), `${earlyChart}/${step3Chart}`);

  // 더 해 보기 1: 편지와 인쇄
  await openSide(page, 1);
  await press(page, 'button[data-letter-choice="correct"]');
  const letterReply = await textOf('.found');
  log('추가 개발 #7: 고민하던 친구(민수)에게 보내는 설명 편지 및 답장 작동', letterReply.startsWith('민수의 답장'), letterReply);
  await press(page, '[data-action="side-back"]');
  const cert = page.locator('.certificate');
  const certOnScreen = await cert.isVisible();
  await page.emulateMedia({ media: 'print' });
  const certOnPaper = await cert.isVisible();
  const certLines = await handwritingLines(cert, '.cert-title');
  // 알맞은 설명을 고르면 빈 줄 대신 그 문장이, 낱말 중간에서 끊기지 않게 나온다.
  const letterPaper = await page.locator('.letter').evaluate(el => ({ text: el.querySelector('p').innerText.trim(), blanks: el.querySelectorAll('.write-line').length, wordBreak: getComputedStyle(el.querySelector('p')).wordBreak }));
  await page.emulateMedia({ media: null });
  log('추가 개발 #9: 단위분수 탐구 박사 인증서 서명란은 인쇄할 때만 표시', !certOnScreen && certOnPaper);
  log('인증서: 이름 한 줄과 소감 두 줄을 손으로 쓸 만큼 넓게 인쇄', certLines.ok && certLines.labels === '학번·이름:|오늘 나의 소감:|', JSON.stringify(certLines));
  log('편지: 알맞은 설명을 고르면 그 문장을 낱말째 줄 바꿔 인쇄', letterPaper.text === '"같은 전체를 더 많이 나눌수록 한 조각의 크기는 작아지기 때문이야!"' && letterPaper.blanks === 0 && letterPaper.wordBreak === 'keep-all', JSON.stringify(letterPaper));

  // 더 해 보기 2~5: 더 큰 분수 고르기 · 분수 기차 · 숨은 분모 · 다음 시간
  await openSide(page, 2);
  await press(page, 'button[data-duel-round="0"][data-duel-pick="right"]');
  await press(page, 'button[data-duel-round="0"][data-duel-pick="right"]'); // 중복 클릭 시 콤보 중복 증가 방지 검증
  await press(page, 'button[data-duel-round="1"][data-duel-pick="left"]');
  await press(page, 'button[data-duel-round="2"][data-duel-pick="right"]');
  const duelBanner = await textOf('.found');
  log('재미 개선 #4 & 추가 개발 #4: 더 큰 분수 고르기 세 문제와 연속 정답 작동', duelBanner === '점수 3 / 3 · 연속 정답 3개', `"${duelBanner}"`);
  await press(page, 'button[data-action="duel-shuffle"]');
  const firstShuffleRound = await textOf('.duel-row');
  await press(page, 'button[data-action="duel-shuffle"]');
  log('추가 개발 #4: 새로운 대결 3문제 뽑기 작동', (await textOf('.found')).includes('0 / 3') && firstShuffleRound !== await textOf('.duel-row'));
  await press(page, '#duel-battle-toggle');
  const battleRoundCount = await page.locator('.duel-row').count();
  for (let i = 0; i < 4; i++) await press(page, `button[data-duel-round="${i}"][data-duel-pick="left"]`);
  const battleBoardText = await textOf('.found');
  log('제로클러터 전략 #4 & 추가보완 #2: 둘이서 대결 4문제 균형 배정 및 승리/무승부 표시', battleRoundCount === 4 && /청팀 \d점 : 홍팀 \d점 · (무승부|청팀 승리|홍팀 승리)!/.test(battleBoardText), `"${battleBoardText}"`);

  await openSide(page, 3);
  for (const d of [2, 6, 9]) await press(page, `button[data-train-denom="${d}"]`);
  const trainStatus = await textOf('.found');
  log('추가 개발 #3: 분수 기차 줄 세우기 퍼즐(1/2 > 1/6 > 1/9) 완성 작동', trainStatus.startsWith('출발!'), trainStatus);

  await openSide(page, 4);
  const mystery = [];
  for (const d of [8, 5]) { await press(page, `button[data-mystery-denom="${d}"]`); mystery.push(`${squeeze(await textOf('.equation'))} ${await textOf('.found')}`); }
  log('고도화 #3: 숨은 분모 찾기(1/3 > 1/5 > 1/7) 작동', mystery[0].startsWith('1/3>1/□>1/7 다시 볼까요?') && mystery[1].startsWith('1/3>1/5>1/7 맞아요!'), mystery.join(' → '));
  await press(page, '[data-action="puzzle-shuffle"]');
  const shuffledMysteryEq = squeeze(await textOf('.equation'));
  log('추가보완 #4: 분수 기차 & 숨은 분모 새 퍼즐 뽑기 작동', shuffledMysteryEq === '1/2>1/□>1/6', shuffledMysteryEq);

  await openSide(page, 5);
  const bridge = [await page.locator('.bridge .on').count()];
  await press(page, 'button[data-bridge-pick="right"]');
  bridge.push(await page.locator('.bridge .on').count(), await textOf('.found'));
  log('고도화 #2: 다음 시간 맛보기(2/5와 3/5)는 고른 뒤에 칠한 막대를 보여 줌', bridge[0] === 0 && bridge[1] === 5 && bridge[2].startsWith('맞아요!'), bridge.join());

  await press(page, '[data-action="side-back"]');
  await press(page, 'button[data-action="next-unit"]');
  await page.click('#ys-ask-dialog button:has-text("지우고")'); // 앞에서 거수 기록을 적었으므로 먼저 묻는다
  await page.locator('#ys-ask-dialog').waitFor({ state: 'detached' });
  const nextUnitH2 = await textOf('#step h2');
  log('재미 개선 #9: 다음 이야기 도전하기 버튼으로 즉시 다음 주제(1/4 vs 1/7) 시작', nextUnitH2.includes('1/7과 1/4'));

  // 제로클러터 10대 전략 추가 검증 (수업 QR 모달, 깜짝 분수 뽑기, 프리젠터 리모컨 키)
  const cuts = () => page.locator('.think-page .bar-gap').count();
  const cutsHidden = await cuts();
  await menuClick(page, 'button[data-action="toggle-spoiler"]');
  const cutsHint = await cuts();
  await menuClick(page, 'button[data-action="toggle-spoiler"]');
  log('1단계: 눈금 힌트를 켤 때만 나눈 칸 표시(정답 노출 방지)', cutsHidden === 0 && cutsHint > 0 && await cuts() === 0, `${cutsHidden}개 → ${cutsHint}개`);

  await menuClick(page, '#qr-share-btn');
  const qrVisible = await page.locator('#qr-modal-box').isVisible();
  const qrUrlText = await page.locator('#qr-share-url').textContent();
  log('제로클러터 전략 #3: 교사 독 1초 수업 QR 모달 및 단원 바로가기 링크 표시', qrVisible && (qrUrlText?.includes('topic=2') ?? false), `"${qrUrlText}"`);
  await menuClick(page, '#qr-share-btn');

  await pickStory(page, '#random-unit-btn');
  const customLeadText = await page.locator('.question-lead').textContent();
  await page.click('[data-action="home"]');
  const randomBtnText = await page.locator('.start-page [data-action="next"]').textContent(); // 뽑은 분수로 돌아가는 단추
  await page.click('.start-page [data-action="next"]');
  await menuClick(page, '#qr-share-btn');
  const customQrUrl = await page.locator('#qr-share-url').textContent();
  await menuClick(page, '#qr-share-btn');
  log('제로클러터 전략 #2 & 추가보완 #1: 깜짝 분수 이어서 하기 단추·질문 대사·QR 링크(?pair=) 동기화', (randomBtnText?.includes('1/2과 1/5 이어서') ?? false) && (customLeadText?.includes('1/2') ?? false) && (customQrUrl?.includes('pair=2-5') ?? false), `"${randomBtnText?.trim()} / ${customQrUrl}"`);

  await openTools(page);
  await page.click('#talk-duration-btn');
  const talkDurText = await page.locator('#talk-duration-btn').textContent();
  log('추가보완 #7: 교사 독 짝 토론 타이머 시간(30초/15초/60초) 순환 선택 작동', talkDurText?.includes('15초') ?? false, `"${talkDurText?.trim()}"`);

  const byKey = [];
  for (const key of ['PageDown', 'PageDown', 'PageDown', 'PageDown', 'PageDown', 'PageUp']) {
    await page.keyboard.press(key);
    byKey.push(await page.evaluate(() => document.querySelector('#step .kicker')?.textContent ?? document.querySelector('.step-pill.current').textContent));
  }
  log('제로클러터 전략 #9: 무선 프리젠터 PageDown·PageUp 키로 화면을 차례로 이동', byKey.join() === '실험 1,실험 2,문제 1,문제 2,4 오늘의 발견,문제 2', byKey.join());

  await show(page, 1);
  const spaces = [];
  for (let i = 0; i < 3; i++) { await page.keyboard.press(' '); spaces.push(await textOf('#go')); }
  await show(page, 1, true);
  await openSide(page, 3);
  await page.locator('circle[data-svg-flag="3"]').focus();
  await page.keyboard.press('Enter');
  log('제로클러터 전략 #7 & 추가보완 #3: 실험 1 Space와 수직선 그림 키보드(Enter) 조작', spaces.join() === '조각 포개기,다음 실험 →,똑같이 나누기' && await page.locator('g[data-svg-flag="3"]').count() === 1, spaces.join());

  log('수업 JS 에러 없음', errors.length === 0, errors.length > 0 ? errors.join('; ') : '');

  await page.close();
}

/** 인쇄 화면에서 손으로 쓰는 줄. 줄 사이는 12mm(공책 줄 간격), 길이는 칸을 거의 채우고, 흰 종이에서 보이는 짙은 색이어야 한다. */
async function handwritingLines(card, title) {
  const lines = await card.evaluate((box, titleSelector) => [...box.querySelectorAll('.write-line')].map((line, i, all) => {
    const { width, bottom } = line.getBoundingClientRect();
    const above = (i ? all[i - 1] : box.querySelector(titleSelector)).getBoundingClientRect().bottom;
    const style = getComputedStyle(line);
    const boxStyle = getComputedStyle(box);
    const room = box.clientWidth - parseFloat(boxStyle.paddingLeft) - parseFloat(boxStyle.paddingRight);
    const [r, g, b, a = 1] = style.borderBottomColor.match(/[\d.]+/g).map(Number);
    return { text: line.textContent.trim(), gapMm: Math.round((bottom - above) / 96 * 25.4 * 10) / 10, wide: Math.round(width / room * 100), ruled: line.checkVisibility({ visibilityProperty: true }) && style.borderBottomStyle === 'solid' && parseFloat(style.borderBottomWidth) >= 1 && a === 1 && Math.max(r, g, b) <= 110 };
  }), title);
  return { labels: lines.map(l => l.text).join('|'), ok: lines.length > 0 && lines.every((l, i) => l.gapMm >= 11.5 && (i === 0 || l.gapMm <= 12.5) && l.wide >= 98 && l.ruled), lines };
}

/** PDF 페이지 수 (Chromium 출력의 페이지 객체 수). */
async function printedPages(page) {
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  return (pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
}

async function testAnswerFairnessAndAccess(browser) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const activeInfo = () => page.evaluate(() => {
    const el = document.activeElement;
    return { tag: el.tagName, choice: el.dataset.pickChoice ?? '', poll: el.dataset.pickPoll ?? '', text: el.textContent.trim().slice(0, 30) };
  });
  const stamps = () => page.locator('.stamps').getAttribute('aria-label');
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });

  // 답 없이 넘기기만 하면 스탬프·색종이 없음, 다음 이야기는 다른 이야기로
  await show(page, 3);
  const ruleLabels = await page.locator('.words button').allTextContents();
  log('4단계 규칙 보기: 정답에만 붙은 느낌표 힌트 없음', ruleLabels.join() === '커집니다,작아집니다,같습니다', ruleLabels.join(' / '));
  const pagesEmpty = await printedPages(page);
  await page.emulateMedia({ media: 'print' });
  const letterLine = await page.locator('.letter .write-line').first().isVisible() && await page.locator('.paper .pair').isVisible();
  const letterLines = await handwritingLines(page.locator('.letter'), 'h3');
  await page.emulateMedia({ media: null });
  log('인쇄: 답하지 않은 상태 A4 1쪽·편지 쓰는 줄과 다음 시간 그림도 표시', pagesEmpty === 1 && letterLine, `${pagesEmpty}쪽`);
  log('편지: 친구에게 쓰는 세 줄을 손으로 쓸 만큼 넓게 인쇄', letterLines.ok && letterLines.labels === '민수에게:||', JSON.stringify(letterLines));
  await solve(page);
  const emptyTitle = await stamps();
  log('스탬프: 답하지 않으면 획득 안 됨·색종이 없음', emptyTitle === '이야기 스탬프 3개 중 0개' && (await page.locator('#confetti-burst').count()) === 0, emptyTitle);
  const visited = [];
  for (let u = 0; u < 3; u++) {
    await page.locator('button[data-action="next-unit"]').press('Enter');
    visited.push((await page.locator('.story-badge').textContent()).slice(0, 2));
    await solve(page);
  }
  log('스탬프 없이 다음 이야기를 눌러도 세 이야기를 차례로 순환', visited.join() === '서연,준호,민수', visited.join(' → '));

  // 한 문제만 답하면 미획득, 두 문제 모두 답하면 획득
  await answer(page, 'again', 'A');
  await show(page, 3);
  const halfTitle = await stamps();
  await answer(page, 'transfer', 'D');
  await show(page, 3);
  const fullTitle = await stamps();
  await press(page, 'button[data-review-poll="transfer"]');
  await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
  await press(page, 'button[data-action="next"]');
  log('스탬프: 재선택과 응용 문제에 모두 답해야 획득', halfTitle.endsWith('중 0개') && fullTitle.endsWith('중 1개'), `"${halfTitle}" → "${fullTitle}"`);
  const motion = await page.evaluate(() => getComputedStyle(document.querySelector('#confetti-burst')).animationName);
  log('동작 줄이기 설정 시 색종이 움직임 없음', motion === 'none', motion);

  // 내용이 가장 많은 상태(학급 집계·모든 답변·다시 볼 문제 두 칸)와 화면 설정별 인쇄
  await answer(page, 'again', 'C');
  await answer(page, 'transfer', 'D');
  await show(page, 0);
  await openTools(page);
  for (const [poll, ...where] of [['first', 0], ['again', 2], ['transfer', 2, true]]) {
    await show(page, ...where);
    await page.locator(`[data-poll-details="${poll}"]`).evaluate(el => { el.open = true; });
    await page.click(`button[data-action="fill-sample"][data-target-poll="${poll}"]`);
  }
  await show(page, 3);
  // 틀린 설명을 고르면 쓰는 줄이 남아 종이가 가장 길다. 맞는 문장을 대신 인쇄하지 않는다.
  await openSide(page, 1);
  await press(page, 'button[data-letter-choice="wrong"]');
  await press(page, '[data-action="side-back"]');
  const pages = { wrongLetter: await printedPages(page) };
  const linesOnScreen = await page.locator('.letter').isVisible();
  await page.emulateMedia({ media: 'print' });
  const wrongLetterLines = await handwritingLines(page.locator('.letter'), 'h3');
  await page.emulateMedia({ media: null });
  log('편지: 틀린 설명을 골라도 쓰는 줄이 인쇄되고 화면에는 나오지 않음', !linesOnScreen && wrongLetterLines.ok && wrongLetterLines.lines.length === 3, JSON.stringify(wrongLetterLines));
  await openSide(page, 1);
  await press(page, 'button[data-letter-choice="correct"]');
  await press(page, '[data-action="side-back"]');
  pages.full = await printedPages(page);
  await menuClick(page, '#scale-toggle');
  pages.large = await printedPages(page);
  await menuClick(page, '#theme-toggle');
  pages.largeDark = await printedPages(page);
  log('인쇄: 내용이 가장 많은 상태·큰글씨·다크 모드 모두 A4 1쪽', Object.values(pages).every(n => n === 1), JSON.stringify(pages));

  // 학급 거수 기록만으로도 답한 것으로 인정
  await page.reload();
  await show(page, 2);
  await openTools(page);
  for (const poll of ['again', 'transfer']) {
    await show(page, 2, poll === 'transfer');
    await page.locator(`[data-poll-details="${poll}"]`).evaluate(el => { el.open = true; });
    await press(page, `button[data-action="fill-sample"][data-target-poll="${poll}"]`);
  }
  await solve(page);
  log('스탬프: 학급 거수 기록으로도 획득', (await stamps()).endsWith('중 1개'));
  const handsOnly = await page.evaluate(() => [[...document.querySelectorAll('.box strong')].map(e => e.textContent).join(), document.querySelectorAll('#confetti-burst').length, document.querySelectorAll('[data-review-poll], .miss').length]);
  log('거수로만 답한 수업: 다시 풀 문제 표시 없이 손을 들어 답했다고 알려 줌', handsOnly.join('|') === '아직 안 풀었어요,손을 들어 답했어요,손을 들어 답했어요|1|0', JSON.stringify(handsOnly));

  // 키보드 위치 유지 (마우스 조작은 기존처럼 Space 단축키 사용 가능)
  await page.reload();
  await page.keyboard.press('Tab');
  await page.locator('button[data-pick-poll="first"][data-pick-choice="B"]').focus();
  await page.keyboard.press('Enter');
  const kept = await activeInfo();
  await page.keyboard.press('Tab');
  const moved = await activeInfo();
  log('키보드: 답을 고른 뒤 그 버튼에 머물고 Tab으로 다음 보기 이동', kept.choice === 'B' && moved.choice === 'C', JSON.stringify([kept, moved]));
  await solve(page);
  await openSide(page, 3);
  await page.locator('button[data-train-denom="2"]').focus();
  await page.keyboard.press('Enter');
  const afterDisabled = await activeInfo();
  log('키보드: 누른 버튼이 비활성으로 바뀌면 옆 버튼으로 이동', afterDisabled.tag === 'BUTTON' && afterDisabled.text === '1/6', JSON.stringify(afterDisabled));
  // 브라우저의 toggle 알림은 늦게 온다. 알림 전에 화면을 다시 그려도 접는 칸은 방금 누른 상태여야 한다.
  await show(page, 2);
  await menuClick(page, '[data-action="open-tools"]');
  const folds = await page.evaluate(() => {
    const out = [];
    for (const selector of ['[data-fold="tools"]', '[data-poll-details="again"]']) {
      for (let i = 0; i < 2; i++) {
        const before = document.querySelector(selector);
        const want = !before.open;
        before.querySelector('summary').click();
        document.querySelector(`[data-pick-choice="${'AB'[i]}"]`).click();
        const after = document.querySelector(selector);
        out.push({ selector, want, open: after.open, redrawn: after !== before });
      }
    }
    return out;
  });
  log('접는 칸: 열고 닫은 직후 바로 다른 버튼을 눌러도 상태 유지', folds.length === 4 && folds.every(f => f.redrawn && f.open === f.want), JSON.stringify(folds.filter(f => !f.redrawn || f.open !== f.want)));
  await show(page, 0);
  await page.mouse.click(5, 5);
  await page.click('button[data-pick-poll="first"][data-pick-choice="A"]');
  await page.keyboard.press(' ');
  const spaceHint = await page.locator('button[data-action="toggle-spoiler"]').getAttribute('aria-pressed');
  log('마우스로 답을 고른 뒤 Space 눈금 힌트 단축키 유지', spaceHint === 'true');
  log('공정성·접근성 점검 JS 에러 없음', errors.length === 0, errors.join('; '));

  await page.close();
}

async function testClassroomLayout(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const layout = () => page.evaluate(() => ({
    fits: document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth,
    used: document.querySelector('#step').getBoundingClientRect().width / innerWidth,
    font: parseFloat(getComputedStyle(document.documentElement).fontSize),
  }));
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  await page.click('button[data-pick-poll="first"][data-pick-choice="C"]');

  // 수업 화면: 모든 화면이 스크롤 없이 한 화면, 답은 유지, Esc(전체 화면 종료)로 함께 해제
  await menuClick(page, '#board-toggle');
  await page.waitForFunction(() => document.fullscreenElement !== null);
  const kept = await page.locator('button[data-pick-poll="first"][data-pick-choice="C"]').getAttribute('aria-pressed');
  const first = await layout();
  const wide = x => x.fits && x.used > 0.95 && x.font >= 22;
  const over = wide(first) ? [] : [`1단계 ${JSON.stringify(first)}`];
  let screens = 1;
  await walkLesson(page, async name => {
    const now = await layout();
    screens++;
    if (!wide(now)) over.push(`${name} ${JSON.stringify(now)}`);
  });
  log('수업 화면(1920×1080): 모든 화면이 스크롤 없음·폭 95% 이상·글씨 22px 이상', screens > 40 && over.length === 0, over.join(' / ') || `${screens}개`);
  log('수업 화면 전환 시 고른 답 유지', kept === 'true');
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-board'));
  log('전체 화면을 나가면 수업 화면도 해제', await page.locator('#board-toggle').getAttribute('aria-pressed') === 'false');
  await page.evaluate(() => { Element.prototype.requestFullscreen = () => Promise.reject(new Error('blocked')); });
  await menuClick(page, '#board-toggle');
  log('전체 화면이 막힌 기기에서도 넓은 배치 적용', await page.evaluate(() => document.documentElement.hasAttribute('data-board')));
  await menuClick(page, '#board-toggle');

  // 선생님 도구는 메뉴에서 켠 뒤에만 나오고, 단계를 옮겨도 그대로이고, 다시 누르면 사라진다
  await show(page, 2);
  const toolsBefore = await page.locator('.teacher-dock-zone').count();
  await openTools(page);
  await page.click('button[data-action="pick-group"]');
  const shown = [];
  for (const where of [[1], [1, true], [2, true], [3], [0]]) {
    await show(page, ...where);
    shown.push(await page.locator('button[data-action="talk-bell"]').isVisible());
  }
  log('선생님 도구: 메뉴에서 켜야 나오고 모든 단계에서 유지', toolsBefore === 0 && shown.every(Boolean), `${toolsBefore} ${shown}`);
  await page.click('button[data-action="talk-bell"]');
  await page.click('[data-fold-title="tools"]');
  const closedTimer = await page.locator('#talk-summary').textContent();
  log('선생님 도구를 접어도 남은 토론 시간 표시', /\d+초/.test(closedTimer ?? '') && await page.locator('#talk-summary').isVisible(), `"${closedTimer}"`);
  await menuClick(page, '[data-action="open-tools"]');
  log('선생님 도구: 메뉴에서 다시 누르면 사라짐', await page.locator('.teacher-dock-zone').count() === 0 && await page.locator('[data-action="open-tools"]').getAttribute('aria-pressed') === 'false');

  // QR 버튼은 하나, 휴대폰에는 수업 화면 버튼 없음
  await show(page, 0);
  const qrButtons = await page.locator('button', { hasText: 'QR' }).count();
  await menuClick(page, '#qr-share-btn');
  const qrSize = await page.locator('.qr-code-svg').evaluate(el => el.getBoundingClientRect().width);
  await page.click('button[data-action="close-qr"]');
  log('QR 버튼 하나로 통합·크게 표시·닫기', qrButtons === 1 && qrSize >= 300 && (await page.locator('#qr-modal-box').count()) === 0, `${qrButtons}개, ${Math.round(qrSize)}px`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#menu-btn');
  log('휴대폰에서는 수업 화면 버튼 숨김', !(await page.locator('#board-toggle').isVisible()) && await page.locator('#scale-toggle').isVisible());
  log('수업 화면 점검 JS 에러·기기 저장 없음', errors.length === 0 && await page.evaluate(async () => localStorage.length + sessionStorage.length + (await caches.keys()).length === 0), errors.join('; '));

  await page.close();
}

/** 2~4단계는 화면마다 할 일이 하나다: 제목 하나, 파란 단추는 많아야 하나, 누를 것은 몇 개뿐이고, 스크롤 없이 다 보인다. */
async function testOneThing(browser) {
  const bad = [];
  const most = [];
  let [seen, blues] = [0, 0];
  await Promise.all([[1280, 720, ''], [1024, 768, ''], [768, 1024, ''], [390, 844, ''], [360, 640, '&scale=large'], [375, 553, ''], [320, 568, '&scale=large'], [640, 360, '']].map(async ([width, height, query]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => bad.push(e.message));
    await page.goto(`${BASE}lesson.html?topic=1${query}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    const phone = width < 700;
    await walkLesson(page, async name => {
      seen++;
      const now = await page.evaluate(() => {
        const shown = s => [...document.querySelectorAll(`#step ${s}`)].filter(e => e.checkVisibility());
        const small = shown('button, #step summary').filter(e => !e.closest('.kicker')).map(e => [e.textContent.trim(), e.getBoundingClientRect()]).filter(([, r]) => r.width < 44 || r.height < 44);
        return {
          h2: shown('h2').length,
          blue: shown('.foot button, #step .foot summary').filter(e => getComputedStyle(e).backgroundColor === getComputedStyle(document.querySelector('.step-pill.current span')).backgroundColor).length,
          controls: shown('button, #step summary').filter(e => !e.closest('.tiles, .kicker')).length,
          small: small.map(([t, r]) => `${t} ${Math.round(r.width)}×${Math.round(r.height)}`),
          over: Math.ceil(document.querySelector('.screen').getBoundingClientRect().bottom - innerHeight), // 맨 아래 저작권 줄은 화면 밖이어도 된다
          wide: document.documentElement.scrollWidth - innerWidth,
          tiles: [...document.querySelectorAll('.more[open] .tiles')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }),
          // 화면 안에 있는 보기와 결과 글이 아래 단추 줄에 가리지 않는다
          hidden: shown('.fork-btn, #step .found').filter(e => e.textContent && !document.querySelector('.more[open]')).filter(e => { const r = e.getBoundingClientRect(); const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]; return y > 0 && y < innerHeight && !e.contains(document.elementFromPoint(x, y)); }).map(e => e.textContent.trim().slice(0, 12)),
        };
      });
      most.push(now.controls);
      blues += now.blue;
      if (now.h2 !== 1 || now.blue > 1 || now.controls > 12 || now.small.length || now.wide > 0 || !now.tiles || now.hidden.length || (!phone && now.over > 0)) bad.push(`${width}px ${name} ${JSON.stringify(now)}`);
    });
    await page.close();
  }));
  log('2~4단계: 화면마다 할 일 하나(제목 하나, 파란 단추 하나, 누를 것 12개 이하), 태블릿부터는 스크롤 없음', seen > 330 && blues === 8 * 9 && bad.length === 0, bad.slice(0, 4).join(' / ') || `${seen}개 화면, 파란 단추 ${blues}개, 누를 것이 가장 많을 때 ${Math.max(...most)}개`);
}

/** 단계마다 보이는 버튼에 마우스를 올려, 글씨 명암비가 4.5보다 낮은 버튼을 모은다. */
async function testHoverContrast(browser) {
  const low = [];
  let checked = 0;
  await Promise.all(['light', 'dark'].map(async colorScheme => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme, bypassCSP: true }); // 전환 효과를 끄는 스타일을 넣기 위해
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' });
    const hoverAll = async (step, selector = 'button:enabled:visible') => {
      if (await page.locator('.more[open]').count()) selector = '.tiles button'; // 펼친 칸이 그 아래 단추를 덮는다
      for (const button of await page.locator(selector).all()) {
        await button.hover();
        checked++;
        const found = await button.evaluate(el => {
          const rgb = c => c.match(/[\d.]+/g).map(Number);
          const light = c => rgb(c).slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
          const style = getComputedStyle(el);
          if ((rgb(style.backgroundColor)[3] ?? 1) < 1 || !el.textContent.trim()) return null; // 머리글의 반투명 버튼은 바탕색을 따로 계산해야 해서 뺀다.
          const [a, b] = [light(style.color), light(style.backgroundColor)].sort((x, y) => y - x);
          const ratio = (a + 0.05) / (b + 0.05);
          return ratio < 4.5 ? `${el.textContent.trim().slice(0, 16)}(${ratio.toFixed(1)})` : null;
        });
        if (found) low.push(`${colorScheme} ${step} ${found}`);
      }
    };
    // 첫 화면과 1단계(선생님 도구까지), 2~4단계의 모든 화면, 메뉴 안쪽
    await press(page, '[data-action="home"]');
    await hoverAll('첫 화면');
    await press(page, '[data-unit-id="M01"]');
    await page.click('[data-pick-choice="B"]');
    await openTools(page);
    await hoverAll('1단계');
    await press(page, '[data-action="open-tools"]');
    await walkLesson(page, name => hoverAll(name, '#step button:enabled:visible, #step summary:visible'));
    await page.click('#menu-btn');
    await hoverAll('메뉴', '.menu button:visible');
    await page.close();
  }));
  log('명암비: 마우스를 올린 버튼의 글씨가 모두 읽힘(4.5 이상)', checked > 400 && low.length === 0, `${checked}개 확인${low.length ? `, 낮음 ${low.length}개: ${low.slice(0, 8).join(', ')}` : ''}`);
}

// 막대 그림은 화면 너비에 맞춰 줄어들어도, 막대 이름과 설명은 본문 크기로 두어야 휴대폰에서도 읽힌다
async function testBarTextSize(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  const problems = [];
  let count = 0;
  const measure = async label => {
    const r = await page.evaluate(() => {
      const seen = [...document.querySelectorAll('.fraction figcaption, .fraction svg text, .stage svg text, .chip, .found, .share, .verdict strong, .bridge .word')].filter(e => e.checkVisibility() && e.textContent.trim());
      return seen.map(e => {
        const scale = e.closest('svg')?.getScreenCTM().a ?? 1;
        return [e.textContent.trim().slice(0, 12), parseFloat(getComputedStyle(e).fontSize) * scale];
      });
    });
    count += r.length;
    problems.push(...r.filter(([, size]) => size < 15.9).map(([text, size]) => `${label} ${text} ${size.toFixed(1)}px`));
  };
  await menuClick(page, '[data-action="toggle-spoiler"]');
  await measure('1단계 눈금 힌트');
  await walkLesson(page, measure);
  log('그림 글씨: 휴대폰에서도 막대 이름과 설명이 16px 이상', count > 100 && problems.length === 0, `${count}개 확인${problems.length ? `, 작음: ${problems.slice(0, 8).join(', ')}` : ''}`);
  await context.close();
}

// 그림 안의 글씨(수직선 깃발, 포갠 조각)는 화면이 좁아져도 줄거나 겹치지 않고, 바탕색 위에서 읽혀야 한다
async function testNumberLineText(browser) {
  const cases = [[320, 'light'], [390, 'dark'], [820, 'light'], [1280, 'dark']];
  const results = await Promise.all(cases.map(async ([width, colorScheme]) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme });
    const page = await context.newPage();
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    const measure = selector => page.evaluate(sel => {
      const rgb = c => c.match(/[\d.]+/g).map(Number);
      const lum = c => rgb(c).slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 4 && b.top < a.bottom - 4;
      const bad = [];
      let count = 0;
      for (const svg of document.querySelectorAll(sel)) {
        const frame = svg.getBoundingClientRect();
        let ground = svg;
        while (ground.parentElement && rgb(getComputedStyle(ground).backgroundColor)[3] === 0) ground = ground.parentElement;
        const texts = [...svg.querySelectorAll('text')].map(t => ({ t, name: t.textContent, box: t.getBoundingClientRect() }));
        const poles = [...svg.querySelectorAll('g line')].map(l => ({ l, box: l.getBoundingClientRect() }));
        for (const [i, { t, name, box }] of texts.entries()) {
          count += 1;
          const size = parseFloat(getComputedStyle(t).fontSize) * svg.getScreenCTM().a;
          // 글씨 바로 아래에 칠해진 색: 깃발이나 조각, 없으면 화면 바탕
          const under = [...svg.querySelectorAll('rect:not(.mid), rect.flag')].filter(r => { const b = r.getBoundingClientRect(); const x = (box.left + box.right) / 2; const y = (box.top + box.bottom) / 2; return b.left <= x && b.right >= x && b.top <= y && b.bottom >= y && r.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING; }).at(-1);
          const bg = lum(under ? getComputedStyle(under).fill : getComputedStyle(ground).backgroundColor);
          const fg = lum(getComputedStyle(t).fill);
          const contrast = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
          if (size < 15.9) bad.push(`${name} ${size.toFixed(1)}px`);
          if (contrast < 4.5) bad.push(`${name} 명암비 ${contrast.toFixed(1)}`);
          if (box.left < frame.left - 1 || box.right > frame.right + 1) bad.push(`${name} 잘림`);
          for (const other of texts.slice(i + 1)) if (hit(box, other.box)) bad.push(`${name}·${other.name} 겹침`);
          for (const { l, box: p } of poles) if (l.parentElement !== t.parentElement && p.left > box.left && p.right < box.right && p.top < box.bottom - 4 && p.bottom > box.top + 4) bad.push(`${name} 깃대 겹침`);
        }
      }
      return { count, bad };
    }, selector);
    await show(page, 1);
    await press(page, '#go');
    await press(page, '#go');
    const overlay = await measure('.overlay');
    await show(page, 1, true);
    await openSide(page, 3);
    for (const d of [2, 3, 4, 6, 12]) await press(page, `button[data-flag-denom="${d}"]`);
    const flags = await measure('.flag-line');
    const cloths = await page.locator('.flag-line .flag').count();
    await page.waitForTimeout(650);
    await page.click('.flag-line g[data-svg-flag="3"] text');
    const tapped = await page.locator('.flag-line g[data-svg-flag]').count();
    await context.close();
    return { count: flags.count + overlay.count, cloths, tapped, bad: [...flags.bad, ...overlay.bad].map(b => `${width}px ${b}`) };
  }));
  const bad = results.flatMap(r => r.bad);
  log('그림 안의 글씨(수직선·포갠 조각): 모든 화면에서 16px 이상·겹침과 잘림 없음·명암비 4.5 이상', results.every(r => r.count === 17 && r.cloths === 5) && bad.length === 0, `${results.map(r => r.count).join('/')}개 확인${bad.length ? `, 문제 ${bad.length}개: ${bad.join(', ')}` : ''}`);
  log('수직선 깃발 그림을 직접 눌러 빼기 작동', results.every(r => r.tapped === 4), results.map(r => r.tapped).join('/'));
}

/** 1단계는 질문 → 친구의 고민 → 보기 → 단위분수의 뜻 순서이고, 이유·확신·다음은 답을 고른 뒤에만 나온다. 고른 뒤에도 '다음'이 스크롤 없이 보인다. */
async function testThinkOrder(browser) {
  const results = await Promise.all([[390, 664], [390, 844], [820, 1180], [1180, 820], [1280, 720]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(think(), { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    const view = () => page.evaluate(() => {
      const box = s => document.querySelector(s)?.getBoundingClientRect();
      const order = ['#step h2', '.story-dilemma-card', '.fork', '.followup-zone', '.after .confidence-picker', '.after .next-step-bar'].map(box).filter(Boolean);
      const [word, c, d, reason, next] = ['.unit-word', '[data-pick-choice="C"]', '[data-pick-choice="D"]', '[data-reason]', '.after .next-step-bar'].map(box);
      return {
        ordered: order.slice(0, 4).every((b, i) => i === 0 || b.top >= order[i - 1].bottom - 8),
        // 단위분수의 뜻은 C와 D 사이나 바로 아래에 있고, 이유 하나는 다음 단추에 가리지 않는다
        word: word.height > 10 && (word.top >= c.bottom || word.left >= c.right && word.right <= d.left && Math.abs(word.top + word.bottom - c.top - c.bottom) < 12),
        reason: !reason || reason.top >= 0 && reason.bottom <= (innerWidth < 700 ? next.top : next.bottom) + 1,
        asks: document.querySelectorAll('.after .confidence-btns button, .after [data-reason]').length,
        extra: document.querySelectorAll('#step figure, #step details, #step .visual-toolbar').length,
        fork: Math.round(box('.fork').bottom),
        next: Math.round(box('#step [data-action="next"]')?.bottom ?? 0),
        moved: Math.round(box('.fork').top + scrollY),
      };
    });
    const before = await view();
    await page.click('button[data-pick-poll="first"][data-pick-choice="B"]');
    const after = await view();
    await page.close();
    return { width, height, before, after, ok: before.ordered && after.ordered && before.word && after.word && after.reason && before.asks === 0 && before.next === 0 && before.extra === 0 && after.extra === 0 && after.asks === 6
      && before.fork <= height && after.next > 0 && after.next <= height && before.moved === after.moved };
  }));
  log("1단계 순서: 질문→고민→보기→단위분수, 이유·확신·다음은 고른 뒤에만, '다음'까지 한 화면", results.every(r => r.ok), JSON.stringify(results.filter(r => !r.ok)));

  // 좁은 휴대폰에서 큰글씨와 두 자리 분수까지 켜도 글씨가 단추 밖으로 나가거나 서로 겹치지 않아야 한다
  const spills = (await Promise.all([[320, ''], [360, ''], [390, ''], [600, ''], [820, ''], [1024, ''], [1280, ''], [320, 'home'], [360, 'home'], [390, 'home'], [720, 'home'], [1180, 'home']].map(async ([width, home]) => {
    const page = await browser.newPage({ viewport: { width, height: 664 } });
    const bad = [];
    for (const query of ['?topic=1&scale=large', '?topic=2&pair=11-12&scale=large', '?topic=3&pair=11-12']) {
      await page.goto(`${BASE}lesson.html${query}`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      if (home) await page.click('[data-action="home"]');
      bad.push(...await page.evaluate(() => {
        const out = [];
        const over = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        for (const button of document.querySelectorAll('header button, header summary, .story-tile, .fork-btn, .start-foot button')) {
          if (!button.checkVisibility()) continue;
          const box = button.getBoundingClientRect();
          const name = button.textContent.replace(/\s+/g, ' ').trim().slice(0, 14);
          const range = document.createRange();
          range.selectNodeContents(button);
          const text = range.getBoundingClientRect();
          if (text.left < box.left - 1 || text.right > box.right + 1 || text.top < box.top - 1 || text.bottom > box.bottom + 1) out.push(`${name} 글씨가 밖으로`);
          if (box.width < (button.closest('nav') ? 28 : 44) || box.height < 36 || box.left < 0 || box.right > innerWidth) out.push(`${name} ${Math.round(box.width)}×${Math.round(box.height)}`);
          // 글자마다 실제로 보이는 자리(줄 간격은 뺀다)와 그림·동그라미끼리 겹치는지 본다
          const parts = [...button.querySelectorAll('svg, .ring')].map(e => e.getBoundingClientRect());
          const letters = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
          while (letters.nextNode()) {
            range.selectNodeContents(letters.currentNode);
            const trim = parseFloat(getComputedStyle(letters.currentNode.parentElement).fontSize) * 0.72 / 2;
            for (const r of range.getClientRects()) if (r.width > 1) parts.push({ left: r.left, right: r.right, top: (r.top + r.bottom) / 2 - trim, bottom: (r.top + r.bottom) / 2 + trim });
          }
          parts.forEach((a, i) => parts.slice(i + 1).forEach(b => { if (over(a, b)) out.push(`${name} 안쪽이 겹침 ${[a, b].map(r => [r.left, r.right, r.top, r.bottom].map(Math.round)).join(' ')}`); }));
        }
        const heads = [...document.querySelectorAll('header button, header summary, header h1')].filter(e => e.checkVisibility() && getComputedStyle(e).position !== 'absolute').map(e => e.getBoundingClientRect());
        heads.forEach((a, i) => heads.slice(i + 1).forEach(b => { if (over(a, b)) out.push('머리글이 겹침'); }));
        if (document.documentElement.scrollWidth > innerWidth) out.push('가로 넘침');
        return out;
      }));
    }
    await page.close();
    return [...new Set(bad)].map(t => `${width}px${home && ' 첫 화면'} ${t}`);
  }))).flat();
  log('첫 화면과 1단계: 큰글씨·두 자리 분수에서도 글씨가 단추 안에 들어가고 서로 겹치지 않음', spills.length === 0, spills.join(', '));
}

/** 첫 화면은 이야기 고르기 하나만 묻고, 나머지 기능은 메뉴에 모은다. 주소에 이야기가 있으면(QR) 바로 질문으로 간다. */
async function testStartScreen(browser) {
  const bad = [];
  const say = (ok, text) => { if (!ok) bad.push(text); };
  await Promise.all([[390, 664], [390, 844], [820, 1180], [1280, 720], [1920, 1080, true]].map(async ([width, height, board]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => bad.push(e.message));
    page.setDefaultTimeout(5000);
    const at = `${width}×${height}`;
    try {
      await page.goto(`${BASE}lesson.html`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      if (board) await menuClick(page, '#board-toggle');
      const first = await page.evaluate(() => {
        const seen = [...document.querySelectorAll('#lesson-app button, #lesson-app summary, #lesson-app input')].filter(e => e.checkVisibility());
        return {
          title: document.querySelector('#step h2').textContent,
          controls: seen.map(e => e.textContent.replace(/\s+/g, '')),
          bottom: Math.max(...seen.map(e => e.getBoundingClientRect().bottom)),
          pictures: document.querySelectorAll('.story-tile svg').length,
          answer: /더 (크|작|길)|[<>=]/.test(document.querySelector('#step').innerText),
        };
      });
      say(first.title === '어떤 이야기로 생각해 볼까요?' && first.controls.length === 5 && first.controls[0] === '메뉴' && first.pictures === 3 && !first.answer, `${at} 첫 화면 ${JSON.stringify(first)}`);
      say(width === 390 && height === 664 || first.bottom <= height, `${at} 단추 끝 ${Math.round(first.bottom)}px`);

      // 카드를 누르면 그 이야기의 질문이 맨 위부터 열리고, 읽는 자리도 질문으로 간다
      await page.click('[data-unit-id="M02"]');
      const asked = await page.evaluate(() => ({ h2: document.querySelector('#step h2').textContent, who: document.querySelector('.story-badge').textContent, focus: document.activeElement.tagName, top: scrollY }));
      say(asked.h2.startsWith('1/7과 1/4,') && asked.who.startsWith('서연') && asked.focus === 'H2' && asked.top === 0, `${at} 카드 ${JSON.stringify(asked)}`);

      // 다른 이야기를 보러 갔다가 같은 카드를 누르면 고른 답이 그대로다
      await page.click('[data-pick-choice="B"]');
      await page.click('[data-reason="1"]');
      await page.click('[data-action="home"]');
      await page.click('[data-unit-id="M02"]');
      const kept = await page.evaluate(() => [...document.querySelectorAll('#step [aria-pressed="true"]')].map(e => e.dataset.pickChoice ?? e.dataset.reason).join());
      say(kept === 'B,1', `${at} 돌아온 뒤 고른 답 ${kept}`);

      // 메뉴: 열고, Esc·바깥 누름·메뉴 단추로 닫고, 누른 것은 바로 적용된다
      const isOpen = () => page.evaluate(() => document.querySelector('.menu').open);
      const opened = [];
      await page.click('#menu-btn');
      opened.push(await isOpen());
      const items = await page.evaluate(() => {
        const list = [...document.querySelectorAll('.menu-panel button')].filter(e => e.checkVisibility());
        return { names: list.map(e => e.textContent.trim()).join(), small: list.filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 200 || r.left < 0 || r.right > innerWidth; }).length, unsaid: list.filter(e => e.querySelector('i') && !e.hasAttribute('aria-pressed')).length };
      });
      const want = `${board ? '' : '글씨 크게,'}어두운 화면,${width > 1000 ? '수업 화면,' : ''}선생님 도구,눈금 힌트,QR 보여 주기,효과음${board ? '' : ',앱 설치'}`;
      say(items.names === want && items.small === 0 && items.unsaid === 0, `${at} 메뉴 ${JSON.stringify(items)}`);
      await page.keyboard.press('Escape');
      opened.push(await isOpen());
      await page.click('#menu-btn');
      await page.mouse.click(3, height - 3);
      opened.push(await isOpen());
      await page.locator('#menu-btn').focus();
      await page.keyboard.press('Enter');
      opened.push(await isOpen());
      await page.keyboard.press('Tab');
      await page.keyboard.press('Escape');
      opened.push(await isOpen(), await page.evaluate(() => document.activeElement.id));
      say(opened.join() === 'true,false,false,true,false,menu-btn', `${at} 메뉴 여닫기 ${opened}`);

      // 눈금 힌트: 메뉴에서 켜면 그림이 화면 안에 보이고, 답은 그대로다
      say(await page.locator('#step figure').count() === 0, `${at} 힌트를 켜기 전에 그림이 있음`);
      await menuClick(page, '[data-action="toggle-spoiler"]');
      const hint = await page.evaluate(() => ({ boxes: [...document.querySelectorAll('.hint-pictures svg')].map(e => e.getBoundingClientRect()).map(r => [r.top, r.bottom].map(Math.round)), picked: document.querySelectorAll('.fork-btn[aria-pressed="true"]').length, open: document.querySelector('.menu').open }));
      say(hint.boxes.length === 2 && hint.boxes.every(([top, bottom]) => top >= 0 && bottom <= height) && hint.picked === 1 && !hint.open, `${at} 눈금 힌트 ${JSON.stringify(hint)}`);

      // 깜짝 분수를 뽑아 풀다가 첫 화면에 와도 이어서 할 수 있다
      await pickStory(page, '#random-unit-btn');
      const drawn = await page.locator('#step h2').textContent();
      await page.click('[data-pick-choice="A"]');
      await page.click('[data-action="home"]');
      await page.click('.start-foot [data-action="next"]');
      say(await page.locator('#step h2').textContent() === drawn && await page.locator('.fork-btn[aria-pressed="true"]').count() === 1, `${at} 깜짝 분수 이어서 하기 ${drawn}`);
      say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at} 가로 넘침`);
    } catch (e) { bad.push(`${at} ${e.message.split('\n')[0]}`); }
    await page.close();
  }));
  // 이야기가 적힌 주소는 첫 화면을 건너뛴다. 큰글씨만 적힌 주소는 첫 화면이다
  const page = await browser.newPage();
  for (const [query, start] of [['', true], ['?scale=large', true], ['?utm_source=x', true], ['?topic=2', false], ['?unit=M03', false], ['?pair=3-8', false], ['?topic=9', false]]) {
    await page.goto(`${BASE}lesson.html${query}`, { waitUntil: 'domcontentloaded' });
    say((await page.locator('.start-page').count() === 1) === start, `주소 "${query}"`);
  }
  await page.close();
  log('첫 화면: 이야기 고르기 하나만 묻고, 메뉴·눈금 힌트·돌아오기가 맞게 움직임(화면 5가지)', bad.length === 0, bad.join(' / '));
}

/** 1단계는 제목이 곧 질문이고 보기 바로 아래에 단위분수의 뜻이 있으며, 읽어주기는 친구 생각에 이어 그 질문까지 읽는다. */
async function testThinkQuestion(browser) {
  // [주소, 질문, 친구 생각에 들어갈 말, 화면]. 분수 순서는 보기 A·B와 같고, 숫자 뒤의 이·가는 소리 내어 읽을 때에 맞아야 한다.
  const cases = [
    ['', '1/3과 1/5', '민수의 고민', '3보다 5가 더 크니까 1/5 조각이 1/3보다 더 크지 않을까?', 390, 844],
    ['?topic=2', '1/7과 1/4', '서연이의 고민', '4보다 7이 더 크니까 1/7 조각이 1/4보다 더 크지 않을까?', 820, 1180],
    ['?topic=3', '1/6과 1/2', '준호의 고민', '2보다 6이 더 크니까 1/6 색테이프가 1/2보다 더 길지 않을까?', 390, 844],
    ['?pair=3-8&scale=large', '1/8과 1/3', '민수의 고민', '3보다 8이 더 크니까 1/8 조각이 1/3보다 더 크지 않을까?', 390, 844],
    ['?topic=3&pair=5-9', null, '준호의 고민', '5보다 9가 더 크니까 1/9 조각이 1/5보다 더 크지 않을까?', 1280, 720],
    ['?pair=11-12&scale=large', null, '민수의 고민', '11보다 12가 더 크니까 1/12 조각이 1/11보다 더 크지 않을까?', 820, 1180],
    ['?pair=3-10&scale=large', null, '민수의 고민', '3보다 10이 더 크니까 1/10 조각이 1/3보다 더 크지 않을까?', 390, 844],
    ['?topic=1&scale=large', null, '민수의 고민', '3보다 5가 더 크니까 1/5 조각이 1/3보다 더 크지 않을까?', 600, 960],
  ];
  const wrong = (await Promise.all(cases.map(async ([query, pair, who, lead, width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addInitScript(() => { window.speechSynthesis.speak = u => { window.spoken = `${u.lang} ${u.text}`; }; });
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    const now = await page.evaluate(() => {
      const plain = s => document.querySelector(s).textContent.replace(/\s+/g, ' ').trim();
      const letters = [...document.querySelectorAll('[data-pick-poll="first"]')];
      const [title, word] = ['#step h2', '.unit-word'].map(s => document.querySelector(s).getBoundingClientRect());
      const shown = word.height > 10 && word.top > title.bottom && document.querySelector('.unit-word').checkVisibility({ visibilityProperty: true });
      const [c, d] = letters.slice(-2).map(e => e.getBoundingClientRect());
      const place = !shown ? '안 보임' : word.top >= d.bottom && word.top - d.bottom < 30 || word.left >= c.right && word.right <= d.left && word.bottom < d.bottom ? '보기 곁' : '어긋남';
      return { title: plain('#step h2'), word: plain('.unit-word'), place, who: plain('.story-badge'), lead: plain('.question-lead'), order: letters.slice(0, 2).map(b => b.textContent.replace(/\s/g, '').match(/1\/\d+/)[0]).join('과 '), bottom: Math.round(letters.at(-1).getBoundingClientRect().bottom) };
    });
    await page.click('[data-action="speak-story"]');
    const spoken = await page.evaluate(() => window.spoken);
    await page.close();
    const say = text => text.replace(/1\/(\d+)/g, '$1분의 1');
    const bad = [];
    if (now.title !== `${pair ?? now.order}, 어느 쪽이 더 클까요?` || !now.title.startsWith(now.order)) bad.push(`질문 "${now.title}" (보기 ${now.order})`);
    if (now.word !== '분자가 1인 분수를 단위분수라고 해요.' || now.place !== '보기 곁') bad.push(`단위분수 뜻 "${now.word}" ${now.place}`);
    if (now.who !== who || now.lead !== `${who} "${lead}"`) bad.push(`친구 생각 ${now.who} ${now.lead}`);
    if (spoken !== `ko-KR ${who}. ${say(lead)} ${say(now.title)}`) bad.push(`읽은 말 "${spoken}"`);
    if (width === 390 && now.bottom > height) bad.push(`보기 끝 ${now.bottom}px`);
    return bad.length ? `${query || '첫 이야기'}: ${bad.join(', ')}` : '';
  }))).filter(Boolean);
  log('1단계 제목이 질문이고, 보기 곁에 단위분수의 뜻이 있고, 읽어주기가 친구 생각과 질문을 차례로 읽음', wrong.length === 0, wrong.join(' / '));

  // 소리로 읽을 수 없으면 읽었다고 하지 않는다. 다시 눌러 멈춘 것은 실패가 아니다. 안내 글이 나와도 보기는 움직이지 않는다.
  const [ok, cannot] = ['안 들리면 소리를 켜세요.', '이 브라우저에서는 소리로 읽을 수 없어요.'];
  const voices = [['잘 읽음', '', ok], ['다시 눌러 멈춤', 'interrupted', ok], ['목소리 없음', 'synthesis-failed', cannot], ['읽기 기능 없음', null, cannot]];
  const screens = [[390, 844, '?topic=1'], [320, 568, '?topic=2&scale=large'], [820, 1180, '?topic=3&scale=large'], [1536, 864, '?topic=1', true], [1920, 1080, '?topic=3', true]];
  const off = (await Promise.all(voices.map(async ([name, error, note], i) => {
    const bad = [];
    for (const [width, height, query, board] of i % 2 ? screens : screens.toReversed()) {
      const page = await browser.newPage({ viewport: { width, height } });
      page.on('pageerror', e => bad.push(e.message));
      await page.addInitScript(reason => {
        if (reason === null) delete window.speechSynthesis;
        else window.speechSynthesis.speak = u => { if (reason) setTimeout(() => u.onerror({ error: reason }), 20); };
      }, error);
      await page.goto(think(query), { waitUntil: 'domcontentloaded' });
      if (board) await menuClick(page, '#board-toggle');
      await page.evaluate(() => document.fonts.ready);
      const look = () => page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        const top = box('.tts-btn').top;
        const title = document.createRange();
        title.selectNodeContents(document.querySelector('#step h2'));
        const near = document.querySelector('#tts-status')?.getBoundingClientRect();
        const covers = near && [...title.getClientRects(), box('.unit-word'), box('.tts-btn'), box('.question-lead')].some(r => near.left < r.right - 1 && near.right > r.left + 1 && near.top < r.bottom - 1 && near.bottom > r.top + 1);
        return { place: ['.fork', '.fork-btn'].map(s => Math.round(box(s).top - top)).join(), note: document.querySelector('#tts-status')?.textContent, covers: Boolean(covers), left: near?.left ?? 0 };
      });
      const before = await look();
      await page.click('[data-action="speak-story"]');
      await page.waitForTimeout(60);
      await page.click('[data-pick-poll="first"][data-pick-choice="D"]'); // 다시 그려도 안내 글이 남는다
      const after = await look();
      await page.close();
      if (after.note !== note || after.place !== before.place || after.covers || after.left < 0) bad.push(`${width}px ${JSON.stringify([before, after])}`);
    }
    return bad.length ? `${name}: ${bad.join(', ')}` : '';
  }))).filter(Boolean);
  log('읽어주기 안내 글: 읽을 수 없으면 그렇다고 알리고, 보기를 밀지 않음', off.length === 0, off.join(' / '));
}

// 막대는 왼쪽 끝과 전체 길이가 같게 위아래로 놓여야 한 조각의 길이를 바로 견줄 수 있다
async function testBarsStacked(browser) {
  const cases = [[390, 844, false], [600, 960, false], [820, 1180, false], [1280, 720, false], [1920, 1080, true]];
  let seen = 0;
  const problems = (await Promise.all(cases.map(async ([width, height, board]) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    if (board) await menuClick(page, '#board-toggle');
    const bad = [];
    const check = async label => {
      const r = await page.evaluate(() => {
        const [a, b] = [...document.querySelectorAll('.bar-pair svg, .lanes .cells, .pair .cells')].filter(e => e.checkVisibility()).map(s => s.getBoundingClientRect());
        if (!b) return null;
        // '전체가 다르면'에서는 왼쪽 끝만 같고 작은 전체는 정말 짧아야 한다
        const width = document.querySelector('.trap') ? a.width < b.width * 0.5 : Math.abs(a.width - b.width) < 1;
        return { stacked: Math.abs(a.left - b.left) < 1 && width && b.top >= a.bottom - 12, scroll: document.documentElement.scrollHeight - innerHeight };
      });
      if (!r) return;
      seen++;
      if (!r.stacked) bad.push(`${label} 나란히`);
      if (board && r.scroll > 0) bad.push(`${label} 스크롤 ${r.scroll}px`);
    };
    await menuClick(page, '[data-action="toggle-spoiler"]');
    await check('1단계 눈금 힌트');
    await walkLesson(page, check);
    await context.close();
    return bad.map(b => `${width}px ${b}`);
  }))).flat();
  log('막대: 모든 화면에서 왼쪽 끝과 전체 길이를 맞춰 위아래로 놓고, 전체가 다른 실험만 길이가 다름', seen >= 60 && problems.length === 0, problems.join(', ') || `${seen}번`);
}

// 실험 2는 －·＋만 막대와 결과 사이에 두고, 사람 수를 바꿔도 단추가 제자리에 있고, 휴대폰에서도 결과까지 한 화면에 보여야 한다
async function testExploreControls(browser) {
  const cases = [[320, 720, 'large'], [390, 664, ''], [375, 553, ''], [412, 732, 'large'], [820, 1180, ''], [1280, 720, ''], [1920, 1080, 'board']];
  const problems = (await Promise.all(cases.map(async ([width, height, mode]) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto(`${BASE}lesson.html?topic=3${mode === 'large' ? '&scale=large' : ''}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    if (mode === 'board') await menuClick(page, '#board-toggle');
    await show(page, 1, true);
    const spots = () => page.evaluate(() => [...document.querySelectorAll('.stepper button')].map(b => { const r = b.getBoundingClientRect(); return [r.left, r.top + scrollY]; }).flat());
    const before = await spots();
    await press(page, '[data-action="more"]');
    const moved = [before, await spots()];
    for (let i = 0; i < 9; i++) await press(page, '[data-action="more"]');
    moved.push(await spots());
    const bad = await page.evaluate(() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      const buttons = [...document.querySelectorAll('.stepper button')];
      const out = [];
      if (document.querySelector('#step input')) out.push('슬라이더 남음');
      if (buttons.map(b => b.getAttribute('aria-label')).join() !== '한 명 줄이기,한 명 늘리기') out.push('단추 이름');
      if (rect('.stepper').top < rect('.lanes').bottom - 1 || rect('.found').top < rect('.stepper').bottom - 1) out.push('막대 → 단추 → 결과 차례가 아님');
      for (const b of buttons) {
        const r = b.getBoundingClientRect();
        if (r.width < 44 || r.height < 44) out.push(`${b.textContent} 버튼 ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      const span = Math.round(rect('.found').bottom - rect('.lanes').top);
      if (span > innerHeight || rect('.found').bottom > innerHeight) out.push(`비교 결과까지 ${span}px`);
      const long = document.documentElement.scrollHeight - innerHeight;
      if (document.documentElement.hasAttribute('data-board') && long > 0) out.push(`결과가 나온 칠판 스크롤 ${long}px`);
      if (document.documentElement.scrollWidth > innerWidth) out.push('가로 넘침');
      const found = rect('.found');
      if (!document.querySelector('.found').contains(document.elementFromPoint(found.x + found.width / 2, found.y + found.height / 2))) out.push('결과가 아래 단추에 가림');
      if (document.documentElement.dataset.scale !== 'large' && rect('#go').bottom > innerHeight) out.push('파란 단추가 화면 밖');
      return out;
    });
    if (moved.some(now => now.some((v, i) => Math.abs(v - moved[0][i]) > 2))) bad.push(`단추가 움직임 ${moved.join(' → ')}`);
    await context.close();
    return bad.map(b => `${width}px ${b}`);
  }))).flat();
  log('2단계 실험 2: 막대 → －·＋ → 결과 차례로 한 화면에 보이고, 눌러도 단추가 제자리', problems.length === 0, problems.join(', '));
}

/** 그림을 나누는 선이 교실 뒤에서도 보이도록, 화면에 찍힌 색으로 선의 굵기와 양옆 칸과의 밝기 차이를 잰다. */
async function testCellLines(browser) {
  const bad = [];
  let seen = 0;
  await Promise.all([[390, 844, 'light', ''], [320, 640, 'light', '&scale=large'], [1180, 820, 'dark', ''], [1920, 1080, 'light', '', true], [1920, 1080, 'dark', '', true]].map(async ([width, height, colorScheme, query, board]) => {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme, deviceScaleFactor: 2 });
    page.on('pageerror', e => bad.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(`${BASE}lesson.html?pair=3-12${query}`, { waitUntil: 'domcontentloaded' });
    const contrast = (...names) => page.evaluate(found => {
      const [a, b] = found.map(name => {
        const { stroke, fill, backgroundColor } = getComputedStyle(document.querySelector(name));
        const color = name.includes('.cells') ? backgroundColor : stroke === 'none' ? fill : stroke;
        return color.match(/\d+/g).slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0.05);
      });
      return Math.max(a, b) / Math.min(a, b);
    }, names);
    const look = async (where, box, count) => {
      const pictures = await page.locator(`${box} .cells, ${box} svg:has(.bar-gap)`).all();
      const lines = [];
      for (const picture of pictures) {
        await picture.evaluate(el => el.scrollIntoView({ block: 'center' }));
        const image = (await page.screenshot()).toString('base64');
        lines.push(...await picture.evaluate(async (el, data) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
          canvas.drawImage(bitmap, 0, 0);
          const light = (x, y) => {
            const rgb = [...canvas.getImageData(Math.floor(x * 2), Math.floor(y * 2), 1, 1).data].slice(0, 3);
            const [r, g, b] = rgb.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
          };
          // 나누는 선의 두 끝: 막대는 칸의 왼쪽 끝, 원과 시계는 가운데에서 둘레까지
          const onScreen = (line, ...points) => points.map(([x, y]) => new DOMPoint(x, y).matrixTransform(line.getScreenCTM()));
          const ends = el.matches('.cells')
            ? [...el.children].slice(1).map(cell => { const r = cell.getBoundingClientRect(); return [{ x: r.left + 1, y: r.top }, { x: r.left + 1, y: r.bottom }]; })
            : [...el.querySelectorAll('.bar-gap')].flatMap(line => line.localName === 'line'
              ? [onScreen(line, ...[1, 2].map(n => [line[`x${n}`].baseVal.value, line[`y${n}`].baseVal.value]))]
              : [...line.getAttribute('d').matchAll(/M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)/g)].map(([, ...v]) => onScreen(line, [+v[0], +v[1]], [+v[2], +v[3]])));
          return ends.map(([a, b]) => {
            const long = Math.hypot(b.x - a.x, b.y - a.y);
            const across = d => light(a.x + (b.x - a.x) * 0.8 - (b.y - a.y) / long * d, a.y + (b.y - a.y) * 0.8 + (b.x - a.x) / long * d);
            const sides = [across(-4), across(4)];
            const ratio = v => sides.map(s => Math.max(s, v) / Math.min(s, v)).sort((x, y) => x - y);
            const steps = Array.from({ length: 33 }, (_, i) => ratio(across(i / 4 - 4)));
            const clear = steps.filter(([low, high]) => low >= 2.3 && high >= 3);
            return { wide: clear.length / 4, ratio: Math.max(...steps.map(([low]) => low)).toFixed(1) };
          });
        }, image));
      }
      seen += lines.length;
      // 비스듬한 선은 가장자리가 번져 실제 굵기(2.5px쯤)보다 가늘게 재진다
      const weak = lines.filter(l => l.wide < 1.5);
      if (lines.length !== count || weak.length) bad.push(`${width}px ${colorScheme} ${where} 선 ${lines.length}/${count} 흐림 ${weak.length} ${JSON.stringify(weak[0] ?? '')}`);
    };
    try {
      if (board) await menuClick(page, '#board-toggle');
      await menuClick(page, '[data-action="toggle-spoiler"]');
      await look('1단계 막대', '.bar-pair', 13);
      await press(page, '[data-action="toggle-model"]');
      await look('1단계 원', '.bar-pair', 15);
      await show(page, 1);
      await press(page, '#go');
      await look('실험 1', '.lanes', 13);
      await press(page, '#go');
      const dash = await contrast('.overlay .gap', '.overlay .bar-track');
      if (dash < 3) bad.push(`${width}px ${colorScheme} 실험 1 점선 흐림 ${dash.toFixed(1)}`);
      await press(page, '#go');
      await look('실험 2', '.lanes', 4);
      await openSide(page, 1);
      await look('조각 모으기', '.stage', 11);
      await openSide(page, 2);
      await look('똑같이 나누기', '.stage', 2);
      await openSide(page, 4);
      await press(page, '[data-action="trap-cut"]');
      await look('전체가 다르면', '.stage', 4);
      await openSide(page, 5);
      await press(page, '[data-real-denom="4"]');
      await look('시계', '.real', 4);
      for (const poll of ['again', 'transfer']) {
        await answer(page, poll, 'A');
        await look(`문제 ${poll}`, '.verdict', poll === 'again' ? 13 : 14);
      }
      await solve(page);
      await openSide(page, 5);
      await look('다음 시간', '.bridge', 8);
      await press(page, '[data-bridge-pick="right"]');
      const fills = [];
      for (const tone of ['a', 'b']) fills.push(await contrast(`.cells.${tone} .on`, `.cells.${tone} i:not(.on)`));
      if (colorScheme === 'dark' && fills.some(v => v < 3)) bad.push(`${width}px 어두운 화면에서 칠한 칸과 빈칸이 비슷함 ${fills.map(v => v.toFixed(1))}`);
    } catch (e) { bad.push(`${width}px ${colorScheme} ${e.message.split('\n')[0]}`); }
    await page.close();
  }));
  log('그림을 나누는 선이 휴대폰·태블릿·큰 화면, 밝은·어두운 화면에서 모두 또렷하다 (막대·원·시계·실험)', bad.length === 0 && seen > 450, bad.slice(0, 4).join(' | ') || `선 ${seen}개`);
}

/** 시계와 초콜릿: 판초콜릿 그림에서 12칸을 직접 셀 수 있고, 칠한 칸이 글에 적힌 수와 같다. 화면에 찍힌 색으로 센다. */
async function testChocolateCells(browser) {
  const bad = [];
  await Promise.all([[390, 844, 'light'], [390, 844, 'dark'], [320, 568, 'light', '?scale=large'], [1180, 820, 'light'], [1920, 1080, 'light', '', true]].map(async ([width, height, colorScheme, query = '', board]) => {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme, deviceScaleFactor: 2 });
    page.on('pageerror', e => bad.push(e.message));
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    if (board) await menuClick(page, '#board-toggle');
    await show(page, 1, true);
    await openSide(page, 5);
    const picture = page.locator('.real svg').last();
    for (const parts of [0, 2, 3, 4]) {
      if (parts) await press(page, `[data-real-denom="${parts}"]`);
      const image = (await picture.screenshot()).toString('base64');
      const seen = await page.evaluate(async ([data, view]) => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
        canvas.drawImage(bitmap, 0, 0);
        const { width: w, height: h, data: px } = canvas.getImageData(0, 0, bitmap.width, bitmap.height);
        const rgb = name => { const e = document.querySelector(`.real svg:last-child .${name}`); return e ? getComputedStyle(e).fill.match(/\d+/g).map(Number) : [-99, -99, -99]; };
        const colors = [rgb('bar-track'), rgb('bar-fill')];
        const kind = i => colors.findIndex(c => c.every((v, n) => Math.abs(v - px[i * 4 + n]) < 9));
        const done = new Uint8Array(w * h);
        const cells = [];
        for (let start = 0; start < w * h; start++) {
          const k = kind(start);
          if (done[start] || k < 0) continue;
          const [stack, box] = [[start], { x: w, right: 0, y: h, bottom: 0 }];
          done[start] = 1;
          let size = 0;
          while (stack.length) {
            const i = stack.pop();
            const [x, y] = [i % w, Math.floor(i / w)];
            size++;
            Object.assign(box, { x: Math.min(box.x, x), right: Math.max(box.right, x), y: Math.min(box.y, y), bottom: Math.max(box.bottom, y) });
            for (const n of [x > 0 && i - 1, x < w - 1 && i + 1, y > 0 && i - w, y < h - 1 && i + w]) if (n !== false && !done[n] && kind(n) === k) { done[n] = 1; stack.push(n); }
          }
          if (size > 40) cells.push({ k, small: Math.min(box.right - box.x, box.bottom - box.y) / view });
        }
        return { cells: `${cells.length},${cells.filter(c => c.k === 1).length}`, smallest: Math.min(...cells.map(c => c.small)) };
      }, [image, 2]);
      const text = squeeze(await page.locator('.found').textContent());
      if (seen.cells !== `12,${parts ? 12 / parts : 0}` || seen.smallest < 12 || (parts ? !text.includes(`12칸의1/${parts}은${12 / parts}칸`) : /\d칸/.test(text))) bad.push(`${width}px ${colorScheme} ${parts}: ${seen.cells}, 가장 좁은 칸 ${seen.smallest.toFixed(1)}px ${text}`);
    }
    await page.close();
  }));
  log('시계와 초콜릿: 판초콜릿 그림에서 12칸이 보이고 칠한 칸이 글에 적힌 6·4·3칸', bad.length === 0, bad.join(' / '));
}

// 칠판의 그림: 교실 뒤에서도 보이게 크고, 큰 칠판에서는 스크롤 없이 들어오며, 버튼을 덮지 않고, 사람 수가 바뀌어도 제자리에 있다
async function testBoardPictures(browser) {
  const bad = [];
  const seen = [];
  await Promise.all([[1024, 768], [1024, 1366], [1366, 768], [1920, 1080], [3840, 2160]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => bad.push(e.message));
    page.setDefaultTimeout(5000);
    const name = `${width}×${height}`;
    const look = async (where, selector, count, least) => {
      const r = await page.evaluate(sel => {
        const shapes = [...document.querySelectorAll(sel)].map(e => e.getBoundingClientRect());
        const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const others = [...document.querySelectorAll('#step button, #step summary, #step h2, #step .found, figcaption')].filter(b => b.checkVisibility()).map(b => b.getBoundingClientRect());
        return {
          size: shapes.map(s => Math.round(s.height)),
          spot: shapes.map(s => `${Math.round(s.left)},${Math.round(s.top + scrollY)}`).join(' '),
          touching: shapes.filter(s => others.some(o => overlap(s, o))).length,
          over: Math.max(document.documentElement.scrollHeight - innerHeight, 0),
          wide: Math.max(document.documentElement.scrollWidth - innerWidth, 0),
        };
      }, selector);
      if (width === 1920) seen.push(`${where} ${r.size[0]}px`);
      if (r.size.length !== count || r.size.some(h => h < Math.min(height, width) * least) || r.touching || r.wide || (width >= 1920 && r.over)) bad.push(`${name} ${where} ${JSON.stringify(r)}`);
      return r.spot;
    };
    try {
      await page.goto(`${BASE}lesson.html?topic=2`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await menuClick(page, '[data-action="toggle-spoiler"]');
      await page.click('#step [data-action="toggle-model"]');
      const circle = () => page.locator('.fraction-circle svg').first().evaluate(e => e.getBoundingClientRect().height);
      const normal = await circle();
      await menuClick(page, '#board-toggle');
      await look('1단계 눈금 힌트', '.fraction-circle .bar-track', 2, 0.18);
      await page.click('[data-pick-poll="first"][data-pick-choice="A"]');
      await show(page, 1);
      await press(page, '#go');
      await look('실험 1', '.lanes .cells', 2, 0.1);
      await press(page, '#go');
      await look('포갠 그림', '.overlay', 1, 0.25);
      await press(page, '#go');
      const spots = [];
      for (let i = 0; i < 3; i++) { await press(page, '[data-action="more"]'); spots.push(await look(`실험 2 ${5 + i}명`, '.lanes .cells', 2, 0.09)); }
      if (new Set(spots).size > 1) bad.push(`${name} 사람 수를 바꾸면 막대가 움직임 ${spots}`);
      await openSide(page, 1);
      await look('조각 모으기', '.stage > .cells', 1, 0.15);
      await openSide(page, 3);
      for (const d of [2, 3, 4, 6, 12]) await press(page, `[data-flag-denom="${d}"]`);
      await look('수직선', '.flag-line', 1, 0.25);
      await openSide(page, 5);
      await press(page, '[data-real-denom="3"]');
      await look('시계와 초콜릿', '.real svg', 2, 0.25);
      await show(page, 0);
      await menuClick(page, '#board-toggle');
      if (await circle() !== normal) bad.push(`${name} 기본 화면 그림이 달라짐 ${normal} → ${await circle()}px`);
    } catch (e) {
      bad.push(`${name} ${e.message.split('\n')[0]}`);
    }
    await page.close();
  }));
  log('칠판 그림: 크게 보이고, 큰 칠판은 스크롤 없이 들어오며, 버튼과 글을 덮지 않음(화면 5가지)', bad.length === 0, bad.slice(0, 5).join(' / ') || seen.join(', '));
}

// 수직선은 깃발 없이 시작하고, 학생이 두 개를 꽂은 뒤에야 크기 비교가 나온다. 첫 깃발을 꽂아도 아래가 밀리지 않는다
async function testFlagsStartEmpty(browser) {
  const bad = [];
  await Promise.all([[360, 740], [390, 844], [480, 800], [1180, 820]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => bad.push(e.message));
    const look = () => page.evaluate(() => ({
      flags: document.querySelectorAll('g[data-svg-flag]').length,
      pressed: document.querySelectorAll('[data-flag-denom][aria-pressed="true"]').length,
      text: document.querySelector('.found').textContent,
      name: document.querySelector('.flag-line').getAttribute('aria-label'),
      below: document.querySelector('.acts').getBoundingClientRect().top + scrollY,
    }));
    const expect = (where, ok, seen) => { if (!ok) bad.push(`${width}px ${where} ${JSON.stringify(seen)}`); };
    const isEmpty = x => x.flags === 0 && x.pressed === 0 && !x.text.includes('>') && !/\d\/\d/.test(x.text) && x.text.includes('먼저 어디일지 생각') && x.name.includes('꽂지 않은');
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    await show(page, 1, true);
    await openSide(page, 3);
    const start = await look();
    expect('처음', isEmpty(start), start);
    await press(page, '[data-flag-denom="4"]');
    const one = await look();
    expect('깃발 1개', one.flags === 1 && !one.text.includes('>') && Math.abs(one.below - start.below) <= 3, one);
    await press(page, '[data-flag-denom="2"]');
    const two = await look();
    expect('깃발 2개', two.flags === 2 && squeeze(two.text).startsWith('1/2>1/4') && Math.abs(two.below - start.below) <= 3, two);
    for (const d of [4, 2]) await press(page, `[data-flag-denom="${d}"]`);
    const cleared = await look();
    expect('모두 빼기', isEmpty(cleared), cleared);
    await press(page, '[data-flag-denom="6"]');
    await press(page, '[data-action="home"]');
    await press(page, '[data-unit-id="M02"]');
    await show(page, 1, true);
    await openSide(page, 3);
    const next = await look();
    expect('다른 이야기', isEmpty(next), next);
    await page.close();
  }));
  log('수직선: 깃발 없이 시작하고, 두 개를 꽂아야 크기 비교가 나옴', bad.length === 0, bad.join(' / '));
}

/** 짝 토론이 끝나면 떠드는 교실에서도 들리게 크고 긴 종이 울린다. 앱이 만든 소리를 그대로 그려서 크기와 길이를 잰다. */
async function testTalkBell(browser) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install();
  await page.addInitScript(() => {
    window.sounds = [];
    // 닫힌 것처럼 보이면 앱이 소리마다 새로 만들므로, 소리를 하나씩 따로 잴 수 있다
    window.AudioContext = function () {
      const recorder = new OfflineAudioContext(1, 48000 * 6, 48000);
      Object.defineProperty(recorder, 'state', { value: 'closed' });
      recorder.resume = recorder.close = () => Promise.resolve();
      window.sounds.push(recorder);
      return recorder;
    };
  });
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  const heard = () => page.evaluate(() => Promise.all(window.sounds.splice(0).map(async recorder => {
    const wave = (await recorder.startRendering()).getChannelData(0);
    let peak = 0;
    for (const v of wave) peak = Math.max(peak, Math.abs(v));
    // 0.05초씩 나누어, 가장 큰 순간의 10분의 1보다 크게 들리는 시간을 더한다
    let seconds = 0;
    for (let i = 0; i < wave.length; i += 2400) if (wave.subarray(i, i + 2400).some(v => Math.abs(v) > peak / 10)) seconds += 0.05;
    return { peak, seconds };
  })));
  const say = list => list.map(s => `크기 ${s.peak.toFixed(2)} ${s.seconds.toFixed(2)}초`).join(', ') || '소리 없음';
  await openTools(page);
  await heard();
  await page.click('#talk-duration-btn'); // 15초
  await page.clock.runFor(1000);
  await page.click('#talk-bell-btn');
  await page.clock.runFor(14500);
  const start = await heard();
  await page.clock.runFor(1000);
  const end = await heard();
  const label = await page.locator('#talk-bell-btn').textContent();
  await page.clock.runFor(20000);
  const after = await heard();
  const [click, bell] = [start.at(-1), end[0]];
  log('짝 토론 끝 종: 버튼 소리보다 10배 넘게 크고 1.5초 넘게 한 번만 울림', end.length === 1 && after.length === 0 && bell.peak >= click.peak * 10 && bell.peak <= 0.95 && bell.seconds >= 1.5 && click.seconds < 0.2 && label === '토론 종료!', `버튼 ${say(start)} / 끝 ${say(end)} / 그 뒤 ${say(after)} / ${label}`);

  // 도중에 끄거나 음소거하면 울리지 않는다
  await page.click('#talk-bell-btn');
  await page.clock.runFor(5000);
  await page.click('#talk-bell-btn');
  await page.clock.runFor(20000);
  const stopped = await heard();
  await page.click('#talk-bell-btn');
  await page.clock.runFor(1000);
  await menuClick(page, '#sound-toggle');
  await heard();
  await page.clock.runFor(20000);
  const muted = await heard();
  log('짝 토론 끝 종: 도중에 멈추거나 효과음을 끄면 울리지 않음', stopped.every(s => s.seconds < 0.2) && muted.length === 0 && errors.length === 0, `멈춤 ${say(stopped)} / 음소거 ${say(muted)} ${errors.join('; ')}`);
  await page.close();

  // 진짜 소리 장치로: 종이 울리는 중에 효과음을 끄거나 앱을 나가면 바로 멈추고, 다시 켜면 또 난다
  const real = await browser.newPage();
  await real.clock.install();
  await real.addInitScript(() => {
    window.made = [];
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor() { super(); window.made.push(this); } };
  });
  await real.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  await openTools(real);
  await real.click('#talk-bell-btn');
  await real.clock.runFor(31000);
  const states = () => real.evaluate(() => window.made.map(c => c.state).join());
  const ringing = await states();
  await menuClick(real, '#sound-toggle');
  await real.waitForFunction(() => window.made[0].state === 'closed', null, { timeout: 3000 }).catch(() => {});
  const silent = await states();
  await real.clock.runFor(1000);
  await menuClick(real, '#sound-toggle');
  const again = await states();
  // 앱을 나갔다가 '뒤로'로 돌아왔을 때 남은 종이 이어서 울리면 안 된다
  await real.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await real.waitForFunction(() => window.made.every(c => c.state === 'closed'), null, { timeout: 3000 }).catch(() => {});
  const left = await states();
  log('짝 토론 끝 종: 울리는 중에 효과음을 끄거나 앱을 나가면 바로 멈추고, 다시 켜면 소리가 남', /^(running|suspended)$/.test(ringing) && silent === 'closed' && /^closed,(running|suspended)$/.test(again) && left === 'closed,closed', `${ringing} → ${silent} → ${again} → ${left}`);
  await real.close();
}

/** 2단계를 열었을 때 실험하기 전에는 답도 규칙도 보이지 않고, 나누고 포개거나 사람 수를 바꾸면 그때 비교 결과가 나와야 한다. */
async function testExploreHidesAnswer(browser) {
  const cases = [['', 'A'], ['?topic=2', 'B'], ['?topic=3&scale=large', ''], ['?pair=5-12', 'C'], ['?pair=2-5', 'D'], ['?pair=11-12', 'A']];
  const wrong = (await Promise.all(cases.map(async ([query, choice], i) => {
    const page = await browser.newPage({ viewport: i % 2 ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
    const bad = [];
    const say = (ok, text) => { if (!ok) bad.push(text); };
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    const order = (await page.locator('.sign').allTextContents()).map(t => Number(squeeze(t).match(/1\/(\d+)/)[1]));
    const [small, big] = [...order].sort((x, y) => x - y);
    // 눈에 보이는 글과 화면 읽기 이름을 함께 본다
    const look = () => page.evaluate(() => {
      const cells = [...document.querySelectorAll('.lanes .cells')];
      return {
        said: [document.querySelector('#step').innerText, ...[...document.querySelectorAll('#step [aria-label]')].map(e => e.getAttribute('aria-label'))].join(' ').replace(/\s/g, ''),
        bars: cells.map(e => e.children.length).join(),
        whole: cells.map(e => e.classList.contains('whole')).join(),
        widths: cells.map(e => Math.round(e.querySelector('.on').getBoundingClientRect().width)),
        lines: cells.map(e => getComputedStyle(e.lastElementChild).boxShadow === 'none' && getComputedStyle(e.firstElementChild).backgroundColor === getComputedStyle(e.lastElementChild).backgroundColor).join(),
        found: document.querySelector('.found')?.textContent.replace(/\s/g, '') ?? '',
        next: document.querySelectorAll('#go').length,
        people: document.querySelector('.stepper output')?.textContent,
      };
    });
    const spoiler = /[<>=]|더커요|더작|작아|커졌|커집|더길|더긴|더깁/;
    const quiet = (now, when) => say(!spoiler.test(now.said.replace('어느조각이더긴지그림으로확인해봐요', '')), `${when} 답이 보임 "${now.said.match(new RegExp(`.{0,14}(${spoiler.source}).{0,14}`))?.[0]}"`);
    const beforeCut = now => {
      quiet(now, '자르기 전');
      say(now.whole === 'true,true' && now.lines === 'true,true' && now.bars === String(order), `자르기 전 막대 ${now.bars} ${now.whole} ${now.lines}`);
    };
    const beforePeople = now => {
      quiet(now, '늘리기 전');
      say(now.bars === `${small},${small}` && now.widths[0] === now.widths[1] && now.people === `${small}명` && now.found === '+를눌러사람을늘려보세요' && now.next === 0, `늘리기 전 ${JSON.stringify({ ...now, said: '' })}`);
    };
    if (choice) await page.click(`[data-pick-poll="first"][data-pick-choice="${choice}"]`);
    await show(page, 1);
    beforeCut(await look());
    await press(page, '#go');
    const divided = await look();
    quiet(divided, '나눈 뒤');
    say(divided.whole === 'false,false' && (divided.widths[0] > divided.widths[1]) === (order[0] < order[1]), `나눈 뒤 막대 ${divided.widths}`);
    await press(page, '#go');
    say((await look()).found === `덜나눈1/${small}조각이더길어요!`, '포갠 뒤 결과');
    await press(page, '#go');
    beforePeople(await look());
    if (bad.length) {
      await page.close();
      return bad.map(b => `${query || '첫 이야기'} ${b}`);
    }
    for (let d = small + 1; d <= big; d++) {
      await press(page, '[data-action="more"]');
      const now = await look();
      say(now.found === `${small}명이나눌때보다한조각이작아졌어요` && now.bars === `${small},${d}` && now.widths[0] > now.widths[1] && now.next === 1 && now.people === `${d}명`, `${d}명 ${now.found} ${now.bars}`);
    }
    // 다른 단계에 다녀와도 바꾼 사람 수가 그대로이고, 되돌리면 같다고 나온다
    await show(page, 2);
    await show(page, 1, true);
    say((await look()).bars === `${small},${big}`, '다녀온 뒤 막대');
    for (let d = big; d > small; d--) await press(page, '[data-action="less"]');
    say((await look()).found === '두조각의크기가같아요', '되돌린 뒤 비교');
    if (small > 2) {
      await press(page, '[data-action="less"]');
      say((await look()).found === `${small}명이나눌때보다한조각이커졌어요`, '줄인 뒤 비교');
    }
    // 조각 모으기는 작은 분수 조각 하나로 시작한다
    await openSide(page, 1);
    say(squeeze(await page.locator('.found').textContent()) === `1/${big}조각이1개있어요.`, '조각 모으기의 조각');
    await solve(page);
    await press(page, '[data-action="restart"]');
    await show(page, 1);
    beforeCut(await look());
    await show(page, 1, true);
    beforePeople(await look());
    await page.close();
    return bad.map(b => `${query || '첫 이야기'} ${b}`);
  }))).flat();
  log('2단계: 실험하기 전에는 답과 규칙이 보이지 않고, 포개거나 사람 수를 바꾸면 비교 결과가 나옴', wrong.length === 0, wrong.slice(0, 5).join(' / '));
}

/** 3단계에서 처음 틀리면 정답을 말하지 않고 그림을 다시 보게 하고, 또 틀리면 까닭과 함께 알려 준다. 다시 맞히면 그렇게 적는다. */
async function testHintFirst(browser) {
  const bad = [];
  await Promise.all([['', 1280, 800], ['?topic=2', 360, 640], ['?topic=3', 1280, 800], ['?pair=11-12', 390, 844], ['?pair=2-8', 1024, 768]].map(async ([query, width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const say = (ok, text) => { if (!ok) bad.push(`${query || '첫 이야기'} ${text}`); };
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    for (const poll of ['again', 'transfer']) {
      await show(page, 2, poll === 'transfer');
      const [a, b] = (await page.locator('.sign').allTextContents()).map(t => Number(squeeze(t).match(/1\/(\d+)/)[1]));
      const [right, wrong] = a < b ? 'AB' : 'BA';
      const pick = async ch => {
        await press(page, `[data-pick-choice="${ch}"]`);
        say(await page.evaluate(() => document.querySelector('.verdict').getBoundingClientRect().bottom <= document.querySelector('.foot').getBoundingClientRect().top + 1), `${poll} ${ch} 풀이가 아래 단추에 가림`);
        return squeeze([await page.locator('.verdict .found').textContent(), await page.locator('#step-announce').textContent()].join('|'));
      };
      const hinted = (told, hello) => told === `${hello}그림에서어느조각이더긴가요?|${hello}그림에서어느조각이더긴가요?`;
      for (const first of [wrong, 'C', 'D']) {
        let hint = await pick(first);
        if (first === 'D') { // '잘 모르겠다'는 틀린 것으로 세지 않아, 그다음 처음 틀렸을 때도 정답을 말하지 않는다
          say(hinted(hint, '괜찮아요!'), `${poll} 잘 모르겠다: ${hint}`);
          hint = await pick(wrong);
        }
        say(hinted(hint, '다시볼까요?'), `${poll} 처음 ${first}: ${hint}`);
        await press(page, '.fork-btn.miss'); // 같은 답을 또 눌러도 두 번 틀린 것으로 세지 않는다
        say(!(await page.locator('.verdict .found').textContent()).includes('1/'), `${poll} 같은 답을 두 번 누르니 정답이 나옴`);
        const told = await pick(first === 'C' ? wrong : 'C');
        say(told.startsWith(`더많이나누면한조각은작아져요.그래서1/${Math.min(a, b)}조각이더커요.|`), `${poll} 또 틀림: ${told}`);
        const good = await pick(right);
        say(good.startsWith(`맞아요!덜나눈1/${Math.min(a, b)}조각이더커요.|`), `${poll} 맞음: ${good}`);
        if (first === 'D') break;
        // 처음부터 다시 해서 다음 오답을 첫 번째로 골라 본다
        await solve(page);
        await press(page, '[data-action="restart"]');
        await show(page, 2, poll === 'transfer');
      }
      await solve(page);
      const box = squeeze(await page.locator('.box').nth(poll === 'again' ? 1 : 2).textContent());
      say(box.endsWith('✓다시생각해서맞혔어요'), `${poll} 4단계: ${box}`);
    }
    await page.close();
  }));
  log('3단계: 처음 틀리면 정답을 말하지 않고, 또 틀리면 까닭을 알려 주고, 4단계에 "다시 생각해서 맞혔어요"로 적음', bad.length === 0, bad.slice(0, 5).join(' / '));
}

/** 처음 문제의 두 분수는 1단계 표지판, 실험, 문제 1에서 같은 색이다. */
async function testSameColours(browser) {
  const bad = [];
  let seen = 0;
  await Promise.all([['', 'light'], ['?topic=2', 'dark'], ['?topic=3', 'light'], ['?pair=2-8', 'dark'], ['?pair=11-12', 'light']].map(async ([query, colorScheme]) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme });
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    // 색을 이름 대신 색조(0~360)로 견준다: 표지판은 옅고 막대는 진하지만 색조는 같다
    const hues = () => page.evaluate(() => {
      const hue = color => {
        const [r, g, b] = color.match(/[\d.]+/g).map(Number);
        const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
        const h = max === r ? (g - b) / (max - min) : max === g ? 2 + (b - r) / (max - min) : 4 + (r - g) / (max - min);
        return (h * 60 + 360) % 360 < 100 ? '주황' : '파랑';
      };
      const out = [];
      const add = (el, text, style = 'backgroundColor') => { if (el) out.push([text.replace(/\s/g, '').match(/1\/(\d+)/)?.[1], hue(getComputedStyle(el)[style])]); };
      document.querySelectorAll('.sign').forEach(e => add(e, e.textContent));
      document.querySelectorAll('.lane').forEach(e => { add(e.querySelector('.chip'), e.textContent); if (!e.querySelector('.whole')) add(e.querySelector('.on'), e.textContent); });
      document.querySelectorAll('.stage > .cells').forEach(e => add(e.querySelector('.on'), document.querySelector('.found').textContent));
      document.querySelectorAll('.verdict strong + .cells').forEach(e => add(e.querySelector('.on'), e.previousElementSibling.textContent));
      const [long, short] = document.querySelectorAll('.overlay rect.a, .overlay rect.b');
      if (long) { const [, big, small] = document.querySelector('.found').textContent && document.querySelector('.overlay').getAttribute('aria-label').match(/(\d+)분의 1 조각과 (\d+)분의 1/); add(long, `1/${big}`, 'fill'); add(short, `1/${small}`, 'fill'); }
      return out;
    });
    const want = Object.fromEntries(await hues());
    const check = async where => { for (const [d, color] of await hues()) { seen++; if (want[d] && want[d] !== color) bad.push(`${query || '첫 이야기'} ${where} 1/${d} ${color}`); } };
    if (Object.values(want).join() !== '파랑,주황' && Object.values(want).join() !== '주황,파랑') bad.push(`${query} 1단계 ${JSON.stringify(want)}`);
    await show(page, 1);
    await check('자르기 전');
    for (const where of ['나눈 뒤', '포갠 뒤', '실험 2']) { await press(page, '#go'); await check(where); }
    const [small, big] = Object.keys(want).map(Number).sort((x, y) => x - y);
    for (let d = small; d < big; d++) await press(page, '[data-action="more"]');
    await check('실험 2 늘린 뒤');
    await openSide(page, 1);
    await check('조각 모으기');
    await answer(page, 'again', 'A');
    await check('문제 1');
    await page.close();
  }));
  log('처음 문제의 두 분수는 1단계 표지판·실험·문제 1에서 같은 색(파랑·주황)', seen >= 5 * 17 && bad.length === 0, bad.slice(0, 5).join(' / ') || `${seen}번 견줌`);
}

// 4단계는 규칙 한 문장부터 보이고, 완성하면 자란 길·스탬프·다음 할 일이 나온다. 편지와 놀이는 '더 해 보기'에서 하나씩 연다
async function testResultFold(browser) {
  const cases = [[320, 720, 'large'], [390, 844, ''], [820, 1180, ''], [1920, 1080, 'board']];
  const problems = (await Promise.all(cases.map(async ([width, height, mode]) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto(think(mode === 'large' ? '?scale=large' : ''), { waitUntil: 'domcontentloaded' });
    if (mode === 'board') await menuClick(page, '#board-toggle');
    await answer(page, 'again', 'A');
    await answer(page, 'transfer', 'B');
    await show(page, 3);
    const bad = [];
    const shown = s => page.locator(s).first().isVisible();
    if (await shown('.boxes') || await shown('.stamps') || await shown('.foot') || await shown('.letter')) bad.push('문장보다 먼저 보이는 것이 있음');
    for (const when of ['처음', '틀린 말', '완성']) {
      if (when !== '처음') await press(page, `button[data-rule-choice="${when === '완성' ? 'smaller' : 'same'}"]`);
      if (when === '틀린 말' && !(await page.locator('.found').textContent()).startsWith('다시 골라 볼까요?')) bad.push('틀렸을 때 안내');
      const size = await page.evaluate(() => ({ long: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth }));
      if (width >= 820 && size.long > 0) bad.push(`${when} 스크롤 ${size.long}px`);
      if (size.wide > 0) bad.push(`${when} 가로 넘침 ${size.wide}px`);
    }
    if (!await shown('.boxes') || !await shown('.stamps') || !await shown('#go')) bad.push('완성한 뒤 자란 길이나 스탬프가 안 보임');
    // 키보드로 펼쳐서 하나를 열고, 돌아와도 완성한 문장이 그대로여야 한다
    await page.locator('#more-btn').focus();
    await page.keyboard.press('Enter');
    if (await page.locator('.tiles button:visible').count() !== 5) bad.push('더 해 보기가 펼쳐지지 않음');
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) bad.push('펼친 뒤 가로 넘침');
    await page.keyboard.press('Escape');
    if (await shown('.tiles button')) bad.push('Esc로 접히지 않음');
    await page.keyboard.press('Enter');
    await page.locator('[data-side="1"]').focus();
    await page.keyboard.press('Enter');
    if (!(await page.locator('#step h2').first().textContent()).includes('민수에게') || await shown('.boxes')) bad.push('편지 화면이 열리지 않음');
    await press(page, '[data-action="side-back"]');
    if (await page.locator('.blank').textContent() !== '작아집니다') bad.push('돌아오니 문장이 비어 있음');
    await context.close();
    return bad.map(b => `${width}px ${b}`);
  }))).flat();
  log('4단계: 규칙 문장부터 보이고 편지와 놀이는 더 해 보기에서 열며, 태블릿과 수업 화면은 한 화면에 들어옴', problems.length === 0, problems.join(', '));
}

/** 4단계는 더 해 보기를 열어 둔 채 브라우저에서 인쇄해도 결과 종이가 한 장으로 나온다. 종이에는 무엇을 견주었는지도 적힌다. */
async function testPrintAnywhere(browser) {
  const page = await browser.newPage();
  const bad = [];
  await page.goto(think('?topic=2'), { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => document.fonts.ready);
  await answer(page, 'again', 'B');
  await answer(page, 'transfer', 'C');
  await solve(page);
  const sheet = () => page.evaluate(() => {
    const shown = s => [...document.querySelectorAll(`#step ${s}`)].filter(e => e.checkVisibility());
    return { boxes: shown('.box').map(e => e.innerText.replace(/\s/g, '')).join('|'), rest: ['h2', '.stamps', '.letter', '.certificate'].map(s => shown(s).length).join() + getComputedStyle(shown('h2')[0]).textAlign, screen: shown('.side, button:not(.box)').length };
  });
  for (const no of [0, 1, 2, 3, 4, 5]) {
    if (no) await openSide(page, no);
    const onScreen = (await sheet()).boxes;
    await page.emulateMedia({ media: 'print' });
    const paper = await sheet();
    const pages = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page[^s]/g).length;
    await page.emulateMedia({ media: null });
    if (paper.boxes !== '처음생각1/7과1/4아직안풀었어요|실험후1/7과1/41/4이더크다✓|응용문제1/5과1/8두조각의크기가같다' || paper.rest !== '1,1,1,1center' || paper.screen || pages !== 1) bad.push(`${no} ${pages}장 ${JSON.stringify(paper)}`);
    if (no ? onScreen : onScreen.includes('과')) bad.push(`${no} 화면 ${onScreen}`);
  }
  await page.close();
  log('4단계: 더 해 보기 화면에서 인쇄해도 결과 종이 한 장이 나오고, 견준 분수가 적힘', bad.length === 0, bad.slice(0, 3).join(' / '));
}

// 분수는 교과서처럼 위아래로 쌓고, 화면 읽기 프로그램에는 "3분의 1"로 알린다. 인원(3/25명)은 분수가 아니다.
async function testStackedFractions(browser) {
  const inspect = label => ({ label, ...(() => {
    const bad = [];
    const slash = /\d+\/(\d+|□)/;
    const walker = document.createTreeWalker(document.querySelector('#lesson-app'), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (slash.test(walker.currentNode.data) && !/\d+\/\d+[명자]/.test(walker.currentNode.data)) bad.push(`가로 분수 "${walker.currentNode.data.trim().slice(0, 20)}"`);
    for (const el of document.querySelectorAll('[aria-label*="/"]')) if (slash.test(el.getAttribute('aria-label'))) bad.push(`읽기 "${el.getAttribute('aria-label').slice(0, 20)}"`);
    const fracs = [...document.querySelectorAll('.frac')].filter(f => f.checkVisibility()).map(f => {
      const [top, bottom] = [f.firstElementChild, f.lastElementChild].map(e => e.getBoundingClientRect());
      const [n, d] = f.textContent.split('/');
      if (top.bottom > bottom.top + 1 || Math.abs(top.left + top.right - bottom.left - bottom.right) > 2) bad.push(`${n}/${d} 쌓임`);
      if (f.getAttribute('aria-label') !== `${d === '□' ? '네모' : d}분의 ${n}`) bad.push(`${n}/${d} 읽기`);
      return { name: `${n}/${d}`, box: f.getBoundingClientRect() };
    });
    for (const [i, a] of fracs.entries()) for (const b of fracs.slice(i + 1)) if (a.box.left < b.box.right - 1 && b.box.left < a.box.right - 1 && a.box.top < b.box.bottom - 2 && b.box.top < a.box.bottom - 2) bad.push(`${a.name}·${b.name} 겹침`);
    return { count: fracs.length, bad, scroll: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth };
  })() });
  const cases = [[320, 720, '?scale=large'], [390, 844, ''], [820, 1180, ''], [1920, 1080, '']];
  const results = await Promise.all(cases.map(async ([width, height, query]) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.addInitScript(() => { window.speechSynthesis.speak = u => { window.spoken = u.text; }; });
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    const out = [];
    const board = width === 1920;
    const check = async (label, oneScreen = false) => {
      const r = await page.evaluate(inspect, label);
      if (r.wide > 0) r.bad.push('가로 넘침');
      if (board && oneScreen && r.scroll > 0) r.bad.push(`칠판 ${r.scroll}px 넘침`);
      out.push({ count: r.count, bad: r.bad.map(b => `${width}px ${label} ${b}`) });
    };
    const click = selector => page.locator(selector).first().click();
    if (board) await menuClick(page, '#board-toggle');
    await click('[data-action="home"]');
    await check('첫 화면', true);
    await click('[data-unit-id="M01"]');
    await menuClick(page, '[data-action="toggle-spoiler"]');
    await check('1단계 눈금 힌트', true);
    await menuClick(page, '[data-action="toggle-spoiler"]');
    await click('[data-pick-poll="first"][data-pick-choice="B"]');
    await click('[data-action="speak-story"]');
    await check('1단계', true);
    await walkLesson(page, name => check(name, true));
    const spoken = await page.evaluate(() => window.spoken);
    await context.close();
    return { count: out.reduce((t, r) => t + r.count, 0), spoken, bad: out.flatMap(r => r.bad) };
  }));
  const poll = await browser.newPage();
  await poll.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  await openTools(poll);
  await poll.locator('input[data-participants-input="first"]').fill('25');
  for (const [choice, n] of [['A', 18], ['B', 5], ['C', 1], ['D', 1]]) await poll.locator(`input[data-count-poll="first"][data-count="${choice}"]`).fill(String(n));
  const status = await poll.locator('.class-poll-status').first().evaluate(el => ({ text: el.textContent, fracs: [...el.querySelectorAll('.frac')].map(f => f.textContent) }));
  await poll.close();
  log('세로 분수: 인원 표기는 분수로 바꾸지 않음', status.text.includes('25/25명') && status.fracs.length === 0, JSON.stringify(status));
  const bad = results.flatMap(r => r.bad);
  log('세로 분수: 모든 단계에서 위아래로 쌓고 서로 닿지 않음, 칠판 한 화면 유지', bad.length === 0 && results.every(r => r.count > 150), `${results.map(r => r.count).join('/')}개 확인${bad.length ? `, 문제 ${bad.length}개: ${bad.slice(0, 12).join(', ')}` : ''}`);
  log('세로 분수: 읽어주기와 화면 읽기에서 "5분의 1"로 읽음', results.every(r => r.spoken.includes('5분의 1') && !r.spoken.includes('/')), `"${results[0].spoken}"`);
}

// 새 디자인: 글꼴이 실제로 실리고, 그림 문자가 없고, 모든 글씨가 밝은·어두운 화면에서 읽혀야 한다
async function testDesign(browser) {
  const results = await Promise.all([['light', 390], ['dark', 390], ['light', 820], ['dark', 1280]].map(async ([colorScheme, width]) => {
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme, bypassCSP: true });
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'load' });
    await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' });
    const font = await page.evaluate(async () => {
      await document.fonts.ready;
      const wide = f => { const c = document.createElement('canvas').getContext('2d'); c.font = `700 40px ${f}`; return c.measureText('생각의 갈림길 1/3').width; };
      return [...document.fonts].some(f => f.family.includes('Thinking Sans') && f.status === 'loaded') && wide("'Thinking Sans', monospace") !== wide('monospace');
    });
    const header = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('header button, header summary')].filter(e => e.checkVisibility());
      const boxes = buttons.map(e => e.getBoundingClientRect());
      // 단추 그림이 작아도 그 둘레까지 눌려야 한다. 가로 34, 세로 42만큼 벌린 네 끝을 눌러 본다
      const hits = (e, b) => [[-17, 0], [17, 0], [0, -21], [0, 21]].every(([x, y]) => e.contains(document.elementFromPoint((b.left + b.right) / 2 + x, (b.top + b.bottom) / 2 + y)));
      return { rows: new Set(boxes.map(b => Math.round((b.top + b.bottom) / 2 / 8))).size, small: buttons.filter((e, i) => !hits(e, boxes[i])).length, unnamed: [...document.querySelectorAll('header button')].filter(b => !(b.getAttribute('aria-label') || b.textContent.trim())).length };
    });
    const bad = new Set();
    let checked = 0;
    const scan = async step => {
      const r = await page.evaluate(() => {
        const rgb = c => c.match(/[\d.]+/g).map(Number);
        const lum = c => rgb(c).slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
        const app = document.querySelector('#lesson-app');
        const low = [];
        let count = 0;
        const walker = document.createTreeWalker(app, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const el = walker.currentNode.parentElement;
          if (!walker.currentNode.data.trim() || el.closest('svg, .sr-only') || !el.checkVisibility()) continue;
          let box = el;
          while (box.parentElement && (rgb(getComputedStyle(box).backgroundColor)[3] ?? 1) === 0) box = box.parentElement;
          const [a, b] = [lum(getComputedStyle(el).color), lum(getComputedStyle(box).backgroundColor)].sort((x, y) => y - x);
          count++;
          if ((a + 0.05) / (b + 0.05) < 4.5) low.push(`${walker.currentNode.data.trim().slice(0, 14)} ${((a + 0.05) / (b + 0.05)).toFixed(1)}`);
        }
        const emoji = [...new Set((app.innerHTML.match(/\p{Extended_Pictographic}/gu) ?? []).filter(c => c !== '©'))];
        return { count, bad: [...low, ...emoji.map(e => `그림 문자 ${e}`)] };
      });
      checked += r.count;
      r.bad.forEach(b => bad.add(`${colorScheme} ${width} ${step}: ${b}`));
    };
    const click = s => page.locator(s).first().click();
    await click('#menu-btn');
    await scan('메뉴');
    await click('[data-action="home"]');
    await click('#menu-btn');
    await scan('첫 화면과 메뉴');
    await page.keyboard.press('Escape');
    await click('[data-unit-id="M01"]');
    await click('[data-pick-choice="B"]');
    await click('[data-conf-level="mid"]');
    await click('[data-reason="1"]');
    await menuClick(page, '#qr-share-btn');
    await openTools(page);
    await click('[data-action="pick-group"]');
    await scan('1단계');
    await menuClick(page, '#qr-share-btn');
    await walkLesson(page, scan);
    await press(page, '[data-action="open-tools"]');
    await answer(page, 'transfer', 'A');
    await show(page, 3);
    await scan('다시 풀 문제가 있는 4단계');
    await page.close();
    return { width, font, header, checked, bad: [...bad] };
  }));
  const bad = results.flatMap(r => r.bad);
  log('디자인: 앱 글꼴이 실제로 실림', results.every(r => r.font));
  log('디자인: 머리글이 한 줄이고 단추마다 이름과 누를 자리가 있음', results.every(r => r.header.rows === 1 && r.header.small === 0 && r.header.unnamed === 0), JSON.stringify(results.map(r => r.header)));
  log('디자인: 모든 단계에 그림 문자가 없고 글씨 명암비 4.5 이상(밝은·어두운 화면)', results.every(r => r.checked > 300) && bad.length === 0, `${results.map(r => r.checked).join('/')}개 확인${bad.length ? `, 문제 ${bad.length}개: ${bad.slice(0, 14).join(', ')}` : ''}`);
}

// 학생 화면에는 3학년이 읽기 어려운 말을 쓰지 않는다 (선생님 도구 안쪽은 제외)
async function testPlainWords(browser) {
  const hard = ['브릿지', '마스터', '차시', '퍼펙트', '콤보', '랜덤', '라운드', '등분', '불공평', '진분수', ' vs ', '비슷해요', '🥖'];
  const page = await browser.newPage();
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  const found = new Set();
  let chars = 0;
  const scan = async label => {
    const text = await page.evaluate(() => {
      const labels = [...document.querySelectorAll('[aria-label]')].filter(e => e.checkVisibility()).map(e => e.getAttribute('aria-label'));
      return [document.body.innerText, ...labels].join('\n');
    });
    chars += text.length;
    hard.filter(w => text.includes(w)).forEach(w => found.add(`${label} "${w.trim()}"`));
  };
  const click = selector => page.locator(selector).first().click();
  await click('[data-action="home"]');
  await click('#menu-btn');
  await scan('첫 화면');
  await click('#menu-btn');
  await click('[data-action="random-unit"]');
  await scan('깜짝 분수');
  await pickStory(page, '[data-unit-id="M01"]');
  await click('[data-pick-poll="first"][data-pick-choice="B"]');
  await click('[data-conf-poll="first"][data-conf-level="mid"]');
  await scan('1단계');
  await walkLesson(page, scan);
  await answer(page, 'again', 'A');
  await press(page, '[data-conf-poll="again"][data-conf-level="high"]');
  await show(page, 3);
  const report = (await page.locator('.box small').allTextContents()).join();
  log('학생 화면: 어려운 말이 없고, 확신은 고른 말 그대로 4단계에 나옴', found.size === 0 && chars > 3000 && report.startsWith('조금 자신 있어요'), [...found].join(', ') || report);
  await page.close();
}

// 거수 투표는 1·3단계에서 정답을 알려 주지 않고, 정답 인원은 4단계에서만 보여 준다
async function testPollHidesAnswer(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  const fill = async (poll, counts, n = 25) => {
    await page.locator(`[data-poll-details="${poll}"]`).evaluate(el => { el.open = true; });
    await page.locator(`input[data-participants-input="${poll}"]`).fill(String(n));
    for (const [ch, count] of Object.entries(counts)) await page.locator(`input[data-count-poll="${poll}"][data-count="${ch}"]`).fill(String(count));
  };
  // 사람 눈에 보이는 글뿐 아니라 화면 읽기 프로그램이 읽는 이름까지 본다
  const look = () => page.evaluate(() => {
    const tools = document.querySelector('.teacher-tools');
    const heard = [...tools.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join(' ');
    return {
      answer: `${tools.innerText} ${heard}`.includes('정답'),
      colors: [...tools.querySelectorAll('.poll-bar-fill')].map(e => getComputedStyle(e).fill),
      status: [...tools.querySelectorAll('.class-poll-status')].map(e => e.textContent),
    };
  });
  await openTools(page);
  await fill('first', { A: 9, B: 13, C: 1, D: 2 });
  const step1 = await look();
  const page1 = await page.locator('#step').innerText();
  log('거수 투표 1단계: 정답을 알려 주지 않고 인원만 표시', !step1.answer && !page1.includes('정답') && new Set(step1.colors).size === 1 && step1.colors.length === 4
    && step1.status[0] === '집계 완료: 합계 25/25명 · 미응답 0명', JSON.stringify(step1));
  await show(page, 2);
  await fill('again', { A: 20, B: 3, C: 1, D: 0 });
  const step3 = await look();
  await show(page, 2, true);
  await fill('transfer', { A: 2, B: 22, C: 0, D: 1 });
  const second = await look();
  log('거수 투표 3단계: 정답을 알려 주지 않고 인원만 표시', [step3, second].every(s => !s.answer && new Set(s.colors).size === 1 && s.colors.length === 4)
    && step3.status[0] === '집계 완료: 합계 24/25명 · 미응답 1명' && second.status[0] === '집계 완료: 합계 25/25명 · 미응답 0명' && await page.locator('#poll-before-after-chart').count() === 0, JSON.stringify([step3, second]));
  await solve(page);
  const report = (await page.locator('.solved').innerText()).replace(/\s+/g, ' ');
  log('거수 투표 4단계: 정답 인원과 실험 전후 변화 표시', report.includes('9/25명 → 20/25명') && report.includes('22/25명') && await page.locator('#poll-before-after-chart .poll-bar-correct').count() === 1, report.slice(0, 400));
  // 한 번만 조사, 빈 칸, 중간에 바뀐 인원, 잘못 눌렀다 되돌린 0: 요약 글과 그래프가 같은 기준으로 센다
  const cases = [
    ['1단계만', { first: { n: 25, A: 9, B: 13, C: 1, D: 2 } }, /처음 정답\( ?1 ?\/ ?3 ?\) 인원: 9\/25명$/, null],
    ['3단계만', { again: { n: 25, A: 20, B: 3 } }, /재선택 정답\( ?1 ?\/ ?3 ?\) 인원: 20\/25명$/, null],
    ['빈 칸', { first: { n: 24, A: 7, B: 12 }, again: { n: 24, A: 19, B: 5 } }, /7\/24명 → 19\/24명 \(\+50\.0%p\)$/, /7명 \(29%\).*19명 \(79%\)/],
    ['인원 줄임', { first: { n: 24, A: 8, B: 16 }, again: { n: 22, A: 19, B: 3 } }, /8\/24명 → 19\/22명/, /8명 \(33%\).*19명 \(86%\)/],
    ['되돌린 0', { first: { tap: true }, again: { tap: true } }, null, null],
  ];
  const wrong = [];
  for (const [name, polls, line, chart] of cases) {
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    for (const [poll, { n, tap, ...counts }] of Object.entries(polls)) {
      await show(page, poll === 'first' ? 0 : 2);
      await openTools(page);
      if (n) await fill(poll, counts, n);
      if (tap) for (const delta of [1, -1]) await page.click(`[data-vote-poll="${poll}"][data-vote-choice="B"][data-vote-delta="${delta}"]`);
    }
    await solve(page);
    const text = async selector => (await page.locator(selector).allTextContents()).join('').replace(/\s+/g, ' ').trim();
    const seen = [await text('.comparison'), await text('#poll-before-after-chart'), await page.locator('.stamps').getAttribute('aria-label')];
    if ([line, chart].some((want, i) => want ? !want.test(seen[i]) : seen[i] !== '')) wrong.push(`${name}: ${seen.join(' | ')}`);
    if (name !== '되돌린 0') continue;
    await press(page, 'button[data-action="restart"]');
    if (await page.locator('#ys-ask-dialog').count() || !seen[2].endsWith('중 0개')) wrong.push(`${name}: 기록이 없는데 묻거나 스탬프를 줌`);
  }
  log('거수 투표 4단계: 한 번만 한 투표·빈 칸·바뀐 인원·되돌린 0도 요약과 그래프가 맞음', wrong.length === 0, wrong.join(' / '));
  await page.close();
}

// 잘못 누름 한 번에 거수 기록·스탬프·깜짝 분수가 사라지지 않는다
async function testKeepsRecords(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const native = [];
  page.on('dialog', d => { native.push(d.type()); void d.accept(); });
  await page.goto(`${BASE}lesson.html?topic=2&pair=3-8`, { waitUntil: 'domcontentloaded' });
  const ask = page.locator('#ys-ask-dialog[open]');
  const title = async () => (await page.locator('#step h2').textContent()).replace(/\s+/g, ' ');
  const goto = async i => {
    if (await page.locator('.start-page').count()) {
      await page.waitForTimeout(650); // 묻는 창을 닫은 바로 뒤의 누름은 톡톡 두 번으로 보고 받지 않는다
      await page.click('[data-unit-id="M02"]');
    }
    await page.click(`button[data-step-index="${i}"]`);
  };
  const counts = () => page.locator('input[data-count-poll="first"]').evaluateAll(els => els.map(e => e.value).join());

  // 학생 기기: 거수 기록이 없으면 묻지 않고, 다시 하기는 지금 이야기(QR로 받은 분수)만 처음부터
  await page.click('button[data-pick-poll="first"][data-pick-choice="A"]');
  await answer(page, 'again', 'A');
  await answer(page, 'transfer', 'B');
  await solve(page);
  await press(page, 'button[data-action="restart"]');
  const again = { asked: await ask.count(), title: await title(), picked: await page.locator('[data-pick-poll="first"][aria-pressed="true"]').count() };
  await solve(page);
  again.stamp = await page.locator('.stamps').getAttribute('aria-label');
  log('다시 하기: 묻지 않고 답만 비우며, 받은 분수와 스탬프는 그대로', again.asked === 0 && again.title.includes('1/8과 1/3') && again.picked === 0 && again.stamp.endsWith('중 1개'), JSON.stringify(again));
  await pickStory(page, 'button[data-unit-id="M02"]');
  log('깜짝 분수에서 이야기 카드를 누르면 원래 이야기로', (await title()).includes('1/7과 1/4'), await title());

  // 이미 고른 카드는 다시 눌러도 그대로
  await page.click('button[data-pick-poll="first"][data-pick-choice="B"]');
  await openTools(page);
  await page.locator('input[data-participants-input="first"]').fill('25');
  await page.locator('input[data-count-poll="first"][data-count="A"]').fill('9');
  await page.locator('input[data-count-poll="first"][data-count="B"]').fill('13');
  await pickStory(page, 'button[data-unit-id="M02"]');
  const same = { asked: await ask.count(), counts: await counts(), picked: await page.locator('[data-pick-poll="first"][aria-pressed="true"]').count() };
  log('고른 이야기 카드를 다시 눌러도 답과 거수 기록이 그대로', same.asked === 0 && same.counts === '9,13,,' && same.picked === 1, JSON.stringify(same));

  // 거수 기록이 있으면 네 버튼 모두 먼저 묻고, '그대로 두기'·Esc·바깥 누름은 아무것도 지우지 않는다
  const stops = [];
  for (const [step, selector, how] of [[-1, '[data-unit-id="M01"]', 'no'], [-1, '[data-action="random-unit"]', 'esc'], [3, '[data-action="next-unit"]', 'outside'], [3, '[data-action="restart"]', 'no']]) {
    if (step < 0) await page.click('[data-action="home"]');
    else {
      await goto(step);
      if (await page.locator('.word').count()) await press(page, '[data-rule-choice="smaller"]');
      await page.waitForTimeout(650);
    }
    const before = await title();
    if (how === 'no') await page.dblclick(selector); // 톡톡 두 번 눌러도 창이 바로 닫히지 않는다
    else await page.click(selector);
    const shown = await ask.count();
    const focus = await page.evaluate(() => document.activeElement?.textContent);
    await page.keyboard.press('PageDown'); // 창 뒤의 화면이 넘어가면 안 된다
    if (how === 'esc') await page.keyboard.press('Escape');
    else if (how === 'outside') await page.mouse.click(5, 5);
    else await page.click('#ys-ask-dialog button:has-text("그대로 두기")');
    await page.waitForFunction(() => !document.querySelector('#ys-ask-dialog'));
    const stayed = await title() === before;
    await goto(0);
    stops.push(shown === 1 && focus === '그대로 두기' && stayed && await counts() === '9,13,,');
  }
  log('거수 기록이 있으면 지우기 전에 묻고, 그대로 두기를 고르면 남음', stops.length === 4 && stops.every(Boolean), JSON.stringify(stops));
  await pickStory(page, 'button[data-unit-id="M03"]');
  await page.click('#ys-ask-dialog button:has-text("지우고")');
  await page.waitForFunction(() => document.querySelector('.story-badge')?.textContent.startsWith('준호'));
  await openTools(page);
  const moved = { counts: await counts(), n: await page.locator('input[data-participants-input="first"]').inputValue(), native: native.length };
  log('지우고 계속하기: 기록만 비우고 참여 인원은 그대로, 전체 화면을 푸는 기본 창은 쓰지 않음', moved.counts === ',,,' && moved.n === '25' && moved.native === 0, JSON.stringify(moved));
  await page.close();
}

// '다음'을 톡톡 두 번 눌러도 한 단계만 가고, 새 화면의 같은 자리에 있는 것이 눌리지 않는다
// 1단계의 작은 것들: 메뉴를 두 번 눌러도 답이 골라지지 않고, 연 것이 화면 안에 보이고, 글씨를 키우면 분수가 작아지지 않는다
async function testThinkDetails(browser) {
  const bad = [];
  const say = (ok, text) => { if (!ok) bad.push(text); };
  const picked = page => page.evaluate(() => [...document.querySelectorAll('[data-pick-poll][aria-pressed="true"]')].map(e => e.dataset.pickPoll + e.dataset.pickChoice).join());
  await Promise.all([[375, 553, true], [390, 664, true], [820, 1180, true], [1280, 720, false], [1920, 1080, false]].map(async ([width, height, hasTouch]) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => bad.push(e.message));
    const at = `${width}×${height}`;
    try {
      // 메뉴의 단추를 톡톡 두 번 누르면, 메뉴가 접힌 뒤 그 자리에 있던 표지판이 눌리면 안 된다
      for (const item of ['[data-action="toggle-spoiler"]', '[data-action="open-tools"]']) {
        await page.goto(think('?topic=2'), { waitUntil: 'domcontentloaded' });
        await page.click('[data-pick-choice="A"]');
        await page.waitForTimeout(650);
        await page.click('#menu-btn');
        const box = await page.locator(item).boundingBox();
        for (const gap of [0, 200]) {
          await page.waitForTimeout(gap);
          if (hasTouch) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
          else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        }
        const now = await picked(page);
        say(now === 'firstA', `${at} ${item} 두 번 누름 → ${now}`);
      }
      // 선생님 도구를 열면 제목만이 아니라 안의 단추까지 보인다
      await page.goto(think(), { waitUntil: 'domcontentloaded' });
      await openTools(page);
      const tools = await page.evaluate(() => ['[data-fold-title="tools"]', '#talk-bell-btn', '.class-poll-details summary'].map(s => document.querySelector(s).getBoundingClientRect()).map(r => [r.top, r.bottom].map(Math.round)));
      say(tools.every(([top, bottom]) => top >= 0 && bottom <= height), `${at} 선생님 도구 ${JSON.stringify(tools)}`);
      // 메뉴를 연 채 ＋1을 빠르게 눌러도 모두 센다. 사파리처럼 눌러도 초점이 옮겨 가지 않는 브라우저를 흉내 낸다
      await page.evaluate(() => addEventListener('mousedown', e => e.preventDefault()));
      await page.click('#menu-btn');
      const plus = page.locator('[data-vote-choice="A"][data-vote-delta="1"]');
      await plus.scrollIntoViewIfNeeded();
      const spot = await plus.boundingBox();
      const [x, y] = [spot.x + spot.width / 2, spot.y + spot.height / 2];
      say(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).dataset.voteChoice === 'A' && document.querySelector('.menu').open, [x, y]), `${at} ＋1이 메뉴에 가림`);
      for (let i = 0; i < 3; i++) await page.mouse.click(x, y);
      const votes = await page.locator('input[data-count-poll="first"][data-count="A"]').inputValue();
      say(votes === '3', `${at} 메뉴를 연 채 ＋1 세 번 → ${votes}`);
      // 답을 고르면 화면을 못 보는 학생에게도 알리되 맞고 틀림은 말하지 않는다
      await page.click('[data-pick-choice="B"]');
      const said = await page.locator('#step-announce').textContent();
      say(said === 'B를 골랐어요. 왜 그렇게 생각했나요?', `${at} 알림 "${said}"`);
      // 두 길은 동그라미 가운데에서 만난다
      const dot = await page.evaluate(() => {
        const road = document.querySelector('.road');
        const s = getComputedStyle(road, '::after');
        return parseFloat(s.left) + new DOMMatrix(s.transform).m41 + (s.boxSizing === 'border-box' ? parseFloat(s.width) : parseFloat(s.width) + 2 * parseFloat(s.borderLeftWidth)) / 2 - road.clientWidth / 2;
      });
      say(Math.abs(dot) < 1, `${at} 동그라미가 ${dot}px 치우침`);
      await page.emulateMedia({ media: 'print' });
      say(!await page.locator('.road').isVisible(), `${at} 인쇄에 길이 남음`);
      await page.emulateMedia({ media: null });
      // QR 주소는 첫 화면과 이야기 화면이 다르므로, 오가면 상자와 복사했다는 글을 닫는다
      await menuClick(page, '#qr-share-btn');
      await page.click('[data-action="home"]');
      say(await page.locator('.qr-modal-box').count() === 0, `${at} 첫 화면으로 가도 QR이 남음`);
      // 글씨 크게와 수업 화면에서 표지판의 분수가 작아지면 안 되고, 다음 단추까지 한 화면에 보여야 한다
      const sizes = [];
      for (const mode of ['', '&scale=large', ...width > 1000 ? ['board'] : []]) {
        await page.goto(think(`?topic=1${mode.replace('board', '')}`), { waitUntil: 'domcontentloaded' });
        if (mode === 'board') await menuClick(page, '#board-toggle');
        await page.evaluate(() => document.fonts.ready);
        await page.click('[data-pick-choice="A"]');
        sizes.push(await page.evaluate(() => [parseFloat(getComputedStyle(document.querySelector('.sign .frac')).fontSize), document.querySelector('.after .next-step-bar').getBoundingClientRect().bottom, scrollY].map(Math.round)));
      }
      say(sizes.every(([size, next, top]) => size >= sizes[0][0] && next <= height && (width < 700 || top === 0)), `${at} 보통·크게·수업 화면 [분수, 다음 단추 끝, 스크롤] ${JSON.stringify(sizes)}`);
      // 칠판에서는 눈금 힌트의 막대와 원까지 한 화면에 들어온다
      if (width > 1000) {
        const over = [];
        await page.goto(think(), { waitUntil: 'domcontentloaded' });
        await menuClick(page, '#board-toggle');
        await menuClick(page, '[data-action="toggle-spoiler"]');
        for (const shape of ['막대', '원']) {
          if (shape === '원') await page.click('.hint-pictures [data-action="toggle-model"]');
          over.push(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight));
        }
        say(over.every(px => px <= 0), `${at} 칠판 힌트가 넘침 ${over}`);
      }
      // 브라우저에서 글씨를 아주 크게 해 둔 기기에서도 단위분수의 뜻이 C·D·동그라미와 겹치지 않는다
      await page.goto(think(), { waitUntil: 'domcontentloaded' });
      const clash = await page.evaluate(() => {
        document.documentElement.style.fontSize = '24px';
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('.unit-word'));
        const word = range.getBoundingClientRect();
        const road = document.querySelector('.road').getBoundingClientRect();
        const dot = getComputedStyle(document.querySelector('.road'), '::after');
        const boxes = [...document.querySelectorAll('.fork-btn')].map(e => e.getBoundingClientRect());
        boxes.push({ left: road.left + road.width / 2 - 20, right: road.left + road.width / 2 + 20, top: road.top, bottom: road.bottom - parseFloat(dot.bottom) - parseFloat(dot.borderTopWidth) });
        return boxes.filter(b => word.left < b.right && b.left < word.right && word.top < b.bottom && b.top < word.bottom).length;
      });
      say(clash === 0, `${at} 큰 글꼴에서 단위분수의 뜻이 겹침`);
    } catch (e) { bad.push(`${at} ${e.message.split('\n')[0]}`); }
    await context.close();
  }));
  // 가로로 든 휴대폰에서도 메뉴가 한눈에 들어온다
  const page = await browser.newPage({ viewport: { width: 740, height: 360 } });
  await page.goto(think(), { waitUntil: 'domcontentloaded' });
  await page.click('#menu-btn');
  const hidden = await page.evaluate(() => {
    const panel = document.querySelector('.menu-panel').getBoundingClientRect();
    return [...document.querySelectorAll('.menu-panel button')].filter(e => e.checkVisibility()).filter(e => { const r = e.getBoundingClientRect(); return r.bottom > Math.min(panel.bottom, innerHeight) || r.right > panel.right || r.height < 44; }).map(e => e.textContent);
  });
  say(hidden.length === 0, `가로 휴대폰 메뉴에서 안 보임: ${hidden}`);
  // 완료 표시는 어두운 화면에서도 밝은 이야기 카드 위에서 읽혀야 한다
  await page.emulateMedia({ colorScheme: 'dark' });
  await answer(page, 'again', 'A');
  await answer(page, 'transfer', 'B');
  await show(page, 3);
  await page.click('[data-action="home"]');
  const stamp = await page.locator('.story-tile .unit-stamp-tag').first().evaluate(e => getComputedStyle(e).color);
  say(stamp === 'rgb(21, 24, 30)', `어두운 화면의 완료 표시 ${stamp}`);
  await page.close();
  log('1단계와 메뉴: 두 번 눌러도 답이 안 바뀌고, 연 것이 보이고, 글씨를 키워도 분수가 작아지거나 겹치지 않음(화면 5가지)', bad.length === 0, bad.join(' / '));
}
async function testDoubleTap(browser) {
  const bad = [];
  let tried = 0;
  // [이름, 여기까지 여는 길, 누를 단추]. 파란 단추가 있는 화면마다 톡톡 두세 번 눌러 본다
  const spots = [
    ['첫 화면', null, '[data-unit-id="M02"]'],
    ['1단계', page => page.click('[data-pick-choice="A"]'), '#go'],
    ['실험 1', page => show(page, 1), '#go'],
    ['실험 1 나눈 뒤', async page => { await show(page, 1); await press(page, '#go'); }, '#go'],
    ['실험 1 포갠 뒤', async page => { await show(page, 1); await press(page, '#go'); await press(page, '#go'); }, '#go'],
    ['실험 2', async page => { await show(page, 1, true); await press(page, '[data-action="more"]'); }, '#go'],
    ['조각 모으기', async page => { await show(page, 1, true); await openSide(page, 1); for (let i = 0; i < 3; i++) await press(page, '[data-action="fill-piece"]'); }, '[data-action="fill-piece"]'],
    ['똑같이 나누기', async page => { await show(page, 1, true); await openSide(page, 2); }, '[data-action="fair-cut"]'],
    ['전체가 다르면', async page => { await show(page, 1, true); await openSide(page, 4); }, '[data-action="trap-cut"]'],
    ['둘이서 대결', async page => { await show(page, 3); await solve(page); await openSide(page, 2); }, '[data-action="toggle-duel-battle"]'],
    ['다른 실험 고르기', async page => { await show(page, 1, true); await press(page, '#more-btn'); }, '[data-side="2"]'],
    ['문제 1', page => answer(page, 'again', 'A'), '#go'],
    ['문제 2', page => answer(page, 'transfer', 'B'), '#go'],
    ['오늘의 발견', page => show(page, 3), '[data-rule-choice="smaller"]'],
    ['오늘의 발견 완성', solve, '#go'],
  ];
  await Promise.all([[1180, 820, true], [1280, 720, false], [390, 664, true]].map(async ([width, height, hasTouch], device) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch, reducedMotion: 'reduce' });
    const errors = [];
    context.on('weberror', e => errors.push(e.error().message));
    // 누른 자국이 하나라도 남으면 다른 화면이 된다
    const state = page => page.evaluate(() => [document.querySelector('.step-pill.current')?.dataset.stepIndex ?? '첫 화면', document.querySelector('.story-badge')?.textContent, document.querySelector('.kicker')?.textContent,
      document.querySelector('.stage')?.innerHTML.length, document.querySelector('.stepper output')?.textContent, document.querySelector('.blank')?.textContent, document.querySelectorAll('.more[open]').length,
      ...[...document.querySelectorAll('#step [aria-pressed="true"]')].map(e => e.textContent.trim()), document.querySelectorAll('dialog[open]').length, document.activeElement?.localName].join('|'));
    // 사람이 누르듯 조금씩 밀리며 이어서 누른다. 횟수(detail)는 늘 1로 둔다: 아이패드와 터치를 마우스로 보내는 칠판이 그렇다
    const tap = async (page, x, y, times, gap = 0) => {
      let [last, slowest] = [Infinity, 0];
      for (let i = 0; i < times; i++) {
        if (i) await page.waitForTimeout(gap);
        const start = performance.now();
        if (hasTouch) await page.touchscreen.tap(x + i * 6, y);
        else await page.mouse.click(x + i * 6, y);
        slowest = Math.max(slowest, performance.now() - last);
        last = start;
      }
      return slowest;
    };
    const center = async (page, selector) => {
      const el = page.locator(selector);
      await el.scrollIntoViewIfNeeded();
      const box = await el.boundingBox();
      if (!hasTouch) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    for (let i = 0; i < spots.length; i += 3) {
      await Promise.all(spots.slice(i, i + 3).map(async ([name, open, button], j) => {
        const page = await context.newPage();
        const seen = [];
        let late = 0;
        const runs = [[1, 0], [[2, 0], [2, 250], [3, 330]][(i + j + device) % 3]]; // 기기 세 가지가 누르는 빠르기를 하나씩 나누어 맡는다
        while (runs.length) {
          const [times, gap] = runs[0];
          await page.goto(open ? think() : `${BASE}lesson.html`, { waitUntil: 'domcontentloaded' });
          await open?.(page);
          await page.mouse.move(0, 0);
          await page.waitForTimeout(620);
          const before = await state(page);
          // 컴퓨터가 바빠 누르는 사이가 0.6초에 가까워졌으면 '톡톡'이 아니므로 다시 누른다
          if (await tap(page, ...await center(page, button), times, gap) > 560 && late++ < 8) continue;
          runs.shift();
          await page.waitForTimeout(60);
          const now = await state(page);
          seen.push(now === before ? '그대로' : now);
        }
        tried++;
        if (seen[0] === '그대로' || seen.some(s => s !== seen[0])) bad.push(`${width} ${name}: ${JSON.stringify(seen)}`);
        await page.close();
      }));
    }
    // 잠깐 쉬었다가 누르면 바로 다음으로 가고, 같은 화면 안의 빠른 누름(투표 ＋1, 실험 2의 ＋)은 모두 센다
    const page = await context.newPage();
    await page.goto(think(), { waitUntil: 'domcontentloaded' });
    await openTools(page);
    await tap(page, ...await center(page, 'button[data-vote-choice="A"][data-vote-delta="1"]'), 3, 60);
    const votes = await page.locator('input[data-count-poll="first"][data-count="A"]').inputValue();
    await press(page, '[data-action="open-tools"]');
    await show(page, 1);
    const walked = [];
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(650);
      await tap(page, ...await center(page, '#go'), 1);
      walked.push(await page.locator('.kicker').textContent());
    }
    await page.waitForTimeout(650);
    await tap(page, ...await center(page, 'button[data-action="more"]'), 4, 60);
    const people = await page.locator('.stepper output').textContent();
    if (votes !== '3' || walked.join() !== '실험 1,실험 1,실험 2' || people !== '7명' || errors.length) bad.push(`${width} ＋1 ${votes}, 천천히 세 번 ${walked}, ＋ 네 번 ${people}, ${errors.join()}`);
    await context.close();
  }));
  log('파란 단추를 톡톡 두세 번 눌러도 한 번만 넘어가고, 빠른 ＋와 천천히 누르기는 그대로', tried === 45 && bad.length === 0, bad.slice(0, 4).join(' / '));
}

// 맞은 답과 다시 볼 답은 색과 모양이 모두 달라야 한다 (색만 다르면 구별하기 어려운 학생이 있다)
async function testAnswerLook(browser) {
  const bad = [];
  let boxes = 0;
  for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, colorScheme });
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    const look = selector => page.locator(selector).first().evaluate(el => {
      const r = getComputedStyle(el);
      const shown = [el, ...el.querySelectorAll('.ring')].flatMap(e => ['::before', '::after'].map(p => getComputedStyle(e, p))).filter(s => s.visibility === 'visible').map(s => s.content).join('') + el.textContent;
      const rgb = c => (c.match(/[\d.]+/g) ?? []).map(Number);
      const lum = c => rgb(c).slice(0, 3).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      let bg = el;
      while (rgb(getComputedStyle(bg).backgroundColor)[3] === 0) bg = bg.parentElement;
      const ratio = c => { const [a, b] = [lum(c), lum(getComputedStyle(bg).backgroundColor)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
      return { line: r.borderTopStyle, mark: shown.includes('✓'), ratio: ratio(r.color), edge: ratio(r.borderTopColor) };
    });
    // 다시 볼 답은 점선이고 ✓가 없다. 맞은 답은 점선이 아니고 ✓가 있다
    const pair = (name, r, w) => {
      boxes++;
      if (!(r.mark && !w.mark && r.line === 'solid' && w.line === 'dashed' && r.ratio >= 4.5 && w.ratio >= 4.5 && w.edge >= 3)) bad.push(`${colorScheme} ${name}: ${JSON.stringify([r, w])}`);
    };
    // 1단계에서는 정답을 골라도 틀린 답을 골라도 똑같이 보인다
    const first = [];
    for (const ch of ['A', 'B']) { await press(page, `[data-pick-choice="${ch}"]`); { const { line, mark } = await look('.fork-btn[aria-pressed="true"]'); first.push(`${line} ${mark}`); } }
    if (first[0] !== first[1] || first[0].includes('dashed')) bad.push(`${colorScheme} 1단계에서 정답 표시: ${first}`);
    for (const [poll, right, wrongs] of [['again', 'A', 'BCD'], ['transfer', 'B', 'ACD']]) {
      await answer(page, poll, right);
      const good = await look('.fork-btn[aria-pressed="true"]');
      for (const wrong of wrongs) {
        await press(page, `[data-pick-choice="${wrong}"]`);
        pair(`3단계 ${poll} ${wrong}`, good, await look('.fork-btn[aria-pressed="true"]'));
      }
      if (poll === 'again') await press(page, `[data-pick-choice="${right}"]`);
    }
    await solve(page);
    pair('4단계 자란 길', await look('.box.right'), await look('[data-review-poll="transfer"]'));
    for (const [no, name, right, wrong] of [[1, '편지', '[data-letter-choice="correct"]', '[data-letter-choice="wrong"]'], [2, '더 큰 분수 고르기', '[data-duel-round="0"][data-duel-pick="right"]', '[data-duel-round="1"][data-duel-pick="right"]'], [4, '숨은 분모', '[data-mystery-denom="5"]', '[data-mystery-denom="8"]'], [5, '다음 시간', '[data-bridge-pick="right"]', '[data-bridge-pick="left"]']]) {
      await openSide(page, no);
      await press(page, right);
      const good = await look(right);
      await press(page, wrong);
      pair(name, good, await look(wrong));
    }
    await page.close();
  }
  log('맞은 답은 ✓, 다시 볼 답은 ✓ 없이 점선 (밝은·어두운 화면, 1단계는 구별 없음)', boxes === 22 && bad.length === 0, bad.slice(0, 5).join(' / '));

  // 좁은 화면의 큰글씨에서도 ✓가 붙으면서 작은 버튼이 커지거나 다음 줄로 밀리지 않아야 한다
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await page.goto(`${BASE}lesson.html?topic=1&scale=large`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => document.fonts.ready);
  await solve(page);
  const jumps = [];
  for (const [no, selector] of [[1, '[data-letter-choice="correct"]'], [2, '[data-duel-round="0"][data-duel-pick="right"]'], [4, '[data-mystery-denom="4"]'], [5, '[data-bridge-pick="right"]']]) {
    await openSide(page, no);
    const row = () => page.locator(selector).evaluate(el => [...el.parentElement.children].map(e => { const [r, p] = [e.getBoundingClientRect(), el.parentElement.getBoundingClientRect()]; return [r.x - p.x, r.y - p.y, r.width, r.height].map(Math.round).join(); }).join(' '));
    const before = await row();
    await press(page, selector);
    if (await row() !== before) jumps.push(`${selector}: ${before} → ${await row()}`);
  }
  await page.close();
  log('맞은 답에 ✓가 붙어도 작은 버튼이 줄을 바꾸거나 커지지 않음', jumps.length === 0, jumps.join(' / '));
}

/** QR로 들어왔다가 다른 페이지에 갔다 '뒤로' 돌아와도 같은 문제여야 한다. 브라우저의 진짜 '뒤로' 저장 화면(bfcache)을 켜고 본다. */
async function testBackKeepsQrLesson(options) {
  const browser = await chromium.launch({ ...options, ignoreDefaultArgs: ['--disable-back-forward-cache'] });
  const home = '[data-action="home"]';
  // [주소, 돌아왔을 때 이야기 주인공, 보기 A·B의 분모, 떠나기 전에 더 누를 것]. 고른 답은 비고, 열어 둔 창도 남지 않아야 한다.
  const cases = [
    ['?topic=2&pair=3-8', '서연', '8,3'],
    ['?topic=2', '서연', '7,4'],
    ['?unit=M03&scale=large', '준호', '6,2'],
    ['?topic=2&pair=3-8', '서연', '8,3', home, '[data-unit-id="M01"]'],
    ['?topic=2&pair=3-8', '서연', '8,3', '[data-vote-poll="first"][data-vote-choice="A"][data-vote-delta="1"]', home, '[data-unit-id="M01"]'],
    ['?topic=2&pair=3-8', '서연', '8,3', home, '[data-unit-id="M03"]', '#menu-btn', '[data-action="ys-install"]'],
    ['?topic=9&pair=8-3', '민수', '3,5'],
    ['', '첫 화면', '', '#random-unit-btn'],
    ['', '첫 화면', '', '[data-unit-id="M02"]', '[data-pick-choice="A"]'],
  ];
  try {
    const wrong = (await Promise.all(cases.map(async ([query, story, denominators, ...taps]) => {
      const page = await browser.newPage();
      page.on('dialog', d => void d.accept());
      const seen = () => page.evaluate(() => {
        const choices = [...document.querySelectorAll('[data-pick-poll="first"]')];
        const who = document.querySelector('.start-page') ? '첫 화면' : document.querySelector('.story-badge')?.textContent ?? '';
        return { who, denominators: choices.slice(0, 2).map(c => c.textContent.replace(/\s/g, '').match(/1\/(\d+)/)?.[1]).join(), answers: choices.filter(c => c.getAttribute('aria-pressed') === 'true').length, asking: document.querySelectorAll('dialog[open]').length };
      });
      const right = now => now.who.startsWith(story) && now.denominators === denominators && now.answers === 0 && now.asking === 0;
      await page.goto(`${BASE}lesson.html${query}`, { waitUntil: 'load' });
      const opened = await seen();
      await page.evaluate(() => addEventListener('pageshow', e => { window.cameBack = e.persisted; }));
      if (query) {
        await page.click('[data-pick-poll="first"][data-pick-choice="A"]');
        await openTools(page);
      }
      for (const tap of taps) await page.click(tap);
      const left = await seen();
      if (taps.length < 2) { // 3단계를 내려 보다 떠나도 처음 화면의 맨 위로 돌아온다
        await page.click('[data-step-index="2"]');
        await page.evaluate(() => scrollTo(0, 9999));
      }
      await page.goto(`${BASE}manifest.webmanifest`);
      await page.evaluate(() => { setTimeout(() => history.back(), 0); });
      // 브라우저 기록도 처음 화면에 맞아야, 다음 '뒤로'가 없는 단계를 거치지 않는다
      const cameBack = await page.waitForFunction(want => window.cameBack === true && (history.state?.['thinking-step'] ?? 0) === want, query ? 1 : 0, { timeout: 5000 }).then(() => true, () => false);
      const back = await seen();
      if (await page.evaluate(() => scrollY) > 0) back.answers = '맨 위가 아님';
      await page.close();
      const changed = taps.length > 2 ? left.asking === 1 : taps.length ? left.who !== opened.who : left.answers === 1;
      return right(opened) && changed && cameBack && right(back) ? '' : `${[query, ...taps].join(' ')}: 뒤로=${cameBack} ${JSON.stringify([opened, left, back])}`;
    }))).filter(Boolean);
    log('QR로 들어와 다른 페이지에 갔다 뒤로 돌아와도 같은 문제이고 답은 비어 있음', wrong.length === 0, wrong.join(' / '));
  } finally {
    await browser.close();
  }
}

/** 기기의 '뒤로'(안드로이드 단추, 화면 밀기, 브라우저 화살표)는 바로 앞 화면으로 가고, 첫 화면(이야기 고르기)에서만 앱을 나간다. */
async function testDeviceBack(browser) {
  const tab = i => `button[data-step-index="${i}"]`;
  const [home, pick, dot2, more, word] = ['[data-action="home"]', '[data-pick-choice="A"]', '.kicker button:last-child', '#more-btn', '[data-rule-choice="smaller"]'];
  // [이름, 순서대로 할 일, 그때마다 있어야 할 화면]. ㅇ은 첫 화면, 1은 1단계, 가나는 실험 1·2, 다라는 문제 1·2, 4는 오늘의 발견, 곁은 다른 실험·더 해 보기, x는 앱 밖이다.
  // QR로 1단계부터 열어도 '뒤로'는 첫 화면을 거친다.
  const cases = [
    ['차례로 간 뒤', [pick, 'PageDown', 'PageDown', 'PageDown', 'PageDown', 'PageDown', '뒤로', '뒤로', '뒤로', '뒤로', '뒤로', '뒤로', '뒤로'], '1가나다라4라다나가1ㅇx'],
    ['한 번에 4단계로 간 뒤', [tab(3), '뒤로', '뒤로', '뒤로', '뒤로', '뒤로', '뒤로', '뒤로'], '4라다나가1ㅇx'],
    ['단계 단추로 되돌아온 뒤', [tab(2), tab(1), dot2, tab(1), '뒤로', '뒤로', '뒤로'], '다가나가1ㅇx'],
    ['앞으로 가기', [tab(1), dot2, '뒤로', '앞으로', '뒤로', '뒤로', '앞으로', '뒤로', '뒤로', '뒤로'], '가나가나가1가1ㅇx'],
    ['키보드', ['PageDown', 'Alt+ArrowRight', 'PageUp', 'Alt+ArrowLeft', 'PageDown', '뒤로', '뒤로', '뒤로'], '가나가1가1ㅇx'],
    ['다른 실험에서', [tab(1), dot2, more, '[data-side="3"]', more, '[data-side="5"]', '뒤로', '뒤로', '뒤로', '뒤로', '뒤로'], '가나나곁곁곁나가1ㅇx'],
    ['다른 실험에서 이전 화면 키', [tab(1), dot2, more, '[data-side="1"]', 'PageUp', 'PageUp', '뒤로', '뒤로', '뒤로'], '가나나곁나가1ㅇx'],
    ['더 해 보기에서', [tab(3), word, more, '[data-side="2"]', '뒤로', more, '[data-side="1"]', '[data-action="side-back"]', '뒤로'], '444곁44곁4라'],
    ['더 해 보기에서 앞으로 가기', [tab(3), word, more, '[data-side="2"]', '뒤로', '앞으로', '뒤로', '뒤로'], '444곁44라다'],
    ['더 해 보기에서 다른 단계로', [tab(3), word, more, '[data-side="2"]', tab(1), '뒤로', '뒤로', '뒤로'], '444곁가1ㅇx'],
    ['다시 하기', [tab(3), word, 'button[data-action="restart"]', tab(1), '뒤로', '뒤로', '뒤로'], '441가1ㅇx'],
    ['다음 이야기', [tab(3), word, 'button[data-action="next-unit"]', '뒤로', '뒤로'], '441ㅇx'],
    ['다시 풀기', [tab(3), word, '[data-review-poll="transfer"]', '뒤로', '뒤로'], '44라다나'],
    ['첫 화면으로 가서 다른 이야기', [tab(2), home, '[data-unit-id="M03"]', '뒤로', '뒤로'], '다ㅇ1ㅇx'],
    ['새로고침', [tab(2), '새로고침', tab(1), '뒤로', '뒤로', '뒤로'], '다1가1ㅇx'],
    ['새로고침하고 바로', [tab(2), '새로고침', '뒤로', '뒤로'], '다1ㅇx'],
    ['기록을 옮기는 사이에 또 누르기', [[tab(3), tab(0), tab(2)], '뒤로', '뒤로', '뒤로', '뒤로', '뒤로'], '다나가1ㅇx'],
    ['첫 화면부터 연 뒤', ['[data-unit-id="M02"]', tab(1), '뒤로', '뒤로', '앞으로', '뒤로', '뒤로'], '1가1ㅇ1ㅇx', ''],
  ];
  const wrong = [];
  for (let from = 0; from < cases.length; from += 6) {
    wrong.push(...(await Promise.all(cases.slice(from, from + 6).map(async ([name, acts, want, query = '?topic=2'], i) => {
      const page = await browser.newPage({ viewport: i % 2 ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('dialog', d => void d.accept());
      // 손으로 누르지 않은 때('뒤로'를 받는 중) 쌓은 기록은 크롬이 건너뛴다. 그러면 다음 '뒤로'에 앱을 나가므로 쌓는지 본다
      await page.addInitScript(() => {
        let going = false;
        const push = history.pushState;
        window.addEventListener('popstate', () => { going = true; setTimeout(() => { going = false; }); });
        history.pushState = function (...now) { if (going) window.skipped = true; return push.apply(this, now); };
      });
      await page.goto(`${BASE}manifest.webmanifest`);
      await page.goto(`${BASE}lesson.html${query}`, { waitUntil: 'load' });
      const where = () => page.evaluate(() => {
        const on = document.querySelector('[data-step-index][aria-current="step"]');
        if (!on) return document.querySelector('.start-page') ? 'ㅇ' : 'x';
        if (document.querySelector('.side')) return '곁';
        const second = document.querySelector('.kicker')?.textContent.endsWith('2');
        return ['1', second ? '나' : '가', second ? '라' : '다', '4'][on.dataset.stepIndex];
      }).catch(() => '?');
      let got = '';
      for (const [n, act] of acts.entries()) {
        if (act === '뒤로') await page.goBack();
        else if (act === '앞으로') await page.goForward();
        else if (act === '새로고침') await page.reload({ waitUntil: 'load' });
        else if (Array.isArray(act)) await page.evaluate(all => { for (const s of all) document.querySelector(s).click(); }, act);
        else if (/^(Page|Alt)/.test(act)) await page.keyboard.press(act);
        else await press(page, act);
        for (let t = 0; t < 40 && await where() !== want[n]; t++) await page.waitForTimeout(25);
        await page.waitForTimeout(60); // 기록을 옮기는 일은 화면이 바뀐 바로 뒤에 끝난다
        got += await where();
        if (await page.evaluate(byHand => { const was = window.skipped; window.skipped = false; return was && !byHand; }, !/^(뒤|앞으)로$/.test(act)).catch(() => false)) { errors.push(`${n + 1}번째에 건너뛰는 기록을 쌓음`); break; }
      }
      await page.close();
      return got === want && errors.length === 0 ? '' : `${name}: ${got} (바른 순서 ${want}) ${errors.join()}`;
    }))).filter(Boolean));
  }
  log("기기의 '뒤로'는 앞 화면으로 가고, 다른 실험에서는 실험 2로 돌아오고, 첫 화면에서만 앱을 나감", wrong.length === 0, wrong.join(' / '));

  // 뒤로 가도 고른 답과 거수 기록은 그대로이고, 열어 둔 창은 닫힌다. 기록에는 화면 번호만, 주소는 그대로.
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${BASE}lesson.html?topic=2`, { waitUntil: 'load' });
  await page.click('[data-pick-poll="first"][data-pick-choice="A"]');
  await openTools(page);
  await page.click('[data-vote-poll="first"][data-vote-choice="B"][data-vote-delta="1"]');
  await answer(page, 'transfer', 'C');
  await solve(page);
  await press(page, 'button[data-action="restart"]');
  const asked = await page.locator('#ys-ask-dialog[open]').count();
  const kept = [asked === 1 || '묻는 창이 뜨지 않음'];
  const look = () => page.evaluate(() => !document.querySelector('#step') ? { 앱: '밖' } : ({
    on: [...document.querySelectorAll('[data-pick-poll][aria-pressed="true"]')].map(e => e.dataset.pickPoll + e.dataset.pickChoice).join(),
    asking: document.querySelectorAll('dialog[open]').length,
    focus: document.activeElement.tagName,
    note: JSON.stringify(history.state),
    query: location.search + location.hash,
    count: document.querySelector('input[data-count-poll="first"][data-count="B"]')?.value ?? '',
    saved: [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(k => !k.startsWith('thinking-')).join(),
  }));
  await page.goBack();
  const third = await look();
  kept.push((third.on === 'transferC' && third.asking === 0 && third.focus === 'H2' && third.note === '{"thinking-step":5}' && third.query === '?topic=2') || `문제 2 ${JSON.stringify(third)}`);
  for (let i = 0; i < 4; i++) await page.goBack();
  const first = await look();
  kept.push((first.on === 'firstA' && first.count === '1' && first.note === '{"thinking-step":1}' && first.query === '?topic=2' && first.saved === '') || `1단계 ${JSON.stringify(first)}`);
  await page.goBack();
  await page.click('[data-unit-id="M02"]');
  const again = await look();
  kept.push((again.on === 'firstA' && again.count === '1') || `첫 화면에 다녀온 뒤 ${JSON.stringify(again)}`);
  await page.close();
  const lost = kept.filter(k => k !== true);
  log("기기의 '뒤로'로 가도 고른 답과 거수 기록이 그대로이고 묻는 창은 닫힘", lost.length === 0, lost.join(' / '));

  // 인터넷이 느려 글꼴이 아직 안 왔을 때: 화면은 이미 쓸 수 있으므로 '뒤로'도 앞 화면으로 가야 한다
  const slow = await browser.newPage();
  let release = () => {};
  const held = new Promise(resolve => { release = resolve; });
  await slow.route('**/*.woff2', async route => { await held; await route.continue().catch(() => {}); });
  await slow.goto(think(), { waitUntil: 'commit' });
  await slow.click(tab(2));
  const now = () => slow.evaluate(() => [document.readyState, document.querySelector('[data-step-index][aria-current="step"]')?.dataset.stepIndex, history.state?.['thinking-step']].join());
  const early = [await now()];
  await slow.evaluate(() => { if (history.state) history.back(); });
  await slow.waitForTimeout(150);
  early.push(await now());
  release();
  await slow.waitForLoadState('load');
  await slow.waitForTimeout(100);
  early.push(await now());
  await slow.close();
  log("화면이 다 열리기 전에도 기기의 '뒤로'가 앞 화면으로 감", early.join(' ') === 'interactive,2,4 interactive,1,3 complete,1,3', early.join(' '));
}

/** 카카오톡 안에서 '브라우저로 열기'를 눌러도 지금 보는 문제가 열려야 한다. 주소에는 이야기·분수·큰글씨만 담는다. */
async function testKakaoKeepsLesson(browser) {
  const android = 'Mozilla/5.0 (Linux; Android 14; SM-S918N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK 10.4.0';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.0';
  // [기기, 연 주소, 넘길 주소의 뒷부분, 먼저 누를 것]
  const cases = [
    [android, '?topic=2&pair=3-8', '?topic=2&pair=3-8'],
    [iphone, '?topic=3&scale=large', '?topic=3&scale=large'],
    [android, '?utm_source=kakao&topic=2&name=%ED%95%99%EC%83%9D#memo', '?topic=2'],
    [iphone, '?topic=2&pair=3-8', '?topic=3', '[data-unit-id="M03"]'],
    [android, '?topic=1', '?topic=1'],
    [android, '', ''], // 첫 화면에서는 첫 화면이 열린다
  ];
  const lesson = page => page.evaluate(() => [
    document.querySelector('#step h2').textContent + document.querySelector('.story-badge')?.textContent,
    ...[...document.querySelectorAll('[data-pick-poll="first"]')].map(c => c.textContent.replace(/\s/g, '')),
    document.documentElement.dataset.scale ?? '',
  ].join('|'));
  const wrong = (await Promise.all(cases.map(async ([userAgent, query, passed, tap]) => {
    const context = await browser.newContext({ userAgent, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(`${BASE}lesson.html${query}`, { waitUntil: 'domcontentloaded' });
    if (tap) await pickStory(page, tap);
    const shown = await lesson(page);
    if (query) await page.click('[data-pick-poll="first"][data-pick-choice="A"]');
    await menuClick(page, '[data-action="ys-install"]');
    const link = page.locator('#ys-install-dialog a');
    const [label, href] = [await link.textContent(), await link.getAttribute('href')];
    // 카카오톡처럼 url 값만 꺼낸다. 주소가 제대로 싸여 있지 않으면 분수가 떨어져 나간다.
    const [scheme, target] = [href.split('?url=')[0], new URL(href).searchParams.get('url') ?? ''];
    await context.close();
    const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const reopened = await other.newPage();
    await reopened.goto(target, { waitUntil: 'domcontentloaded' });
    const opened = await lesson(reopened);
    const answers = await reopened.locator('[data-pick-poll="first"][aria-pressed="true"]').count();
    await other.close();
    const right = scheme === 'kakaotalk://web/openExternal' && label === (userAgent === iphone ? 'Safari로 열기' : '브라우저로 열기')
      && target === `${BASE}lesson.html${passed}` && opened === shown && answers === 0;
    return right ? '' : `${query} ${tap ?? ''}: ${label} ${href} — ${shown} → ${opened}`;
  }))).filter(Boolean);
  log('카카오톡에서 브라우저로 열어도 지금 보는 문제가 열리고, 답과 다른 주소 정보는 넘기지 않음', wrong.length === 0, wrong.join(' / '));
}

/**
 * 정답 자리가 문제마다 달라도 제목·막대·보기·거수 칸의 순서가 같고, 맞고 틀림을 끝까지 바르게 가른다.
 * 거수 투표를 위해 칠판과 학생 기기의 A·B는 같아야 한다.
 */
async function testAnswerPlaces(browser) {
  // 이야기 3개, 깜짝 분수 6개(앱이 내는 차례대로), 주소로만 열 수 있는 끝쪽 분수
  const queries = ['', '?topic=2', '?topic=3', ...['2-5', '3-7', '4-9', '2-8', '3-10', '5-12', '2-3', '10-12', '11-12'].map(p => `?pair=${p}`)];
  const lesson = async (query, options, wrongWay, boardMode) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const [bad, asked, picked] = [[], [], []];
    const say = (ok, text) => { if (!ok) bad.push(text); };
    // 이 문제의 제목·막대·보기·거수 칸이 적은 분모 순서
    const orders = poll => page.evaluate(poll => {
      const nums = text => [...text.replace(/\s/g, '').matchAll(/1\/(\d+)/g)].map(m => m[1]);
      const texts = selector => [...document.querySelectorAll(selector)].map(e => e.textContent).join(' ');
      return {
        제목: nums(document.querySelector('#step h2').textContent).join(),
        막대: [...document.querySelectorAll('.bar-pair figcaption, .verdict .pair > strong')].map(e => nums(e.textContent)[0]).join(),
        보기: nums(texts(`[data-pick-poll="${poll}"]`)).join(),
        거수: nums([...document.querySelectorAll(`[data-poll-details="${poll}"] .poll-counter-card label`)].map(e => e.textContent).join(' ')).join(),
        그래프: nums(texts(`[data-chart-poll="${poll}"] .poll-bar-label`)).join(),
      };
    }, poll);
    const solveIt = async poll => {
      const before = await orders(poll);
      const order = before.보기.split(',').map(Number);
      const rightLetter = order[0] < order[1] ? 'A' : 'B';
      asked.push(`${rightLetter}:${order}`);
      picked.push(`1/${order[rightLetter === 'A' === wrongWay ? 1 : 0]}이더크다`);
      await press(page, `[data-pick-poll="${poll}"][data-pick-choice="${wrongWay ? (rightLetter === 'A' ? 'B' : 'A') : rightLetter}"]`);
      const after = await orders(poll);
      for (const [when, list] of [['전', before], ['후', after]]) for (const [name, seen] of Object.entries(list)) {
        const hidden = name === '막대' && (poll === 'first' ? !boardMode : when === '전');
        say(seen === (hidden ? '' : String(order)), `${poll} ${when} ${name} ${seen}≠${order}`);
      }
      // 예시 인원은 3단계에서 정답 쪽이 80%이다
      await openTools(page);
      await press(page, `[data-action="fill-sample"][data-target-poll="${poll}"]`);
      return { rightLetter, right: Math.min(...order), order };
    };
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    if (boardMode) await menuClick(page, '#board-toggle');
    await openTools(page);
    if (boardMode) await menuClick(page, '[data-action="toggle-spoiler"]'); // 눈금 힌트 막대의 순서도 본다
    const { order: firstOrder } = await solveIt('first');
    // '처음에는 …'으로 다시 보여 주는 글은 누른 버튼의 글과 같아야 한다
    const recall = async () => {
      const text = squeeze(await page.locator('#step .lead').textContent());
      say(text.includes(`처음에는${picked[0]}`), `처음 고른 답 "${picked[0]}"이 "${text}"로 나옴`);
    };
    await show(page, 1);
    await recall();
    say(String(await page.locator('.lane .chip').allTextContents()) === firstOrder.map(d => `1/${d}`).join(), '실험 1의 순서');
    const results = [];
    for (const poll of ['again', 'transfer']) {
      await show(page, 2, poll === 'transfer');
      if (poll === 'again') await recall();
      const { rightLetter, right } = await solveIt(poll);
      const text = squeeze(await page.locator('.verdict .found').textContent());
      say(wrongWay ? text.startsWith('다시볼까요?') : text.startsWith(`맞아요!덜나눈1/${right}조각이`), `${poll} 풀이 "${text}"`);
      say(await page.locator('.fork-btn.miss').count() === (wrongWay ? 1 : 0), `${poll} 맞음 표시`);
      results.push([rightLetter, right]);
    }
    await solve(page);
    say(await page.locator('.box.right').count() === (wrongWay ? 0 : 2) && await page.locator('.box.miss').count() === (wrongWay ? 2 : 0), '4단계 표시');
    const shown = (await page.locator('.box > strong').allTextContents()).map(t => t.replace(/[\s✓]/g, ''));
    say(String(shown) === String(picked), `4단계 고른 답 ${shown}≠${picked}`);
    const summary = squeeze(await page.locator('.comparison').first().textContent());
    say(summary.includes(`재선택정답(1/${results[0][1]})인원:8/20명→16/20명`) && summary.includes(`응용문제정답(1/${results[1][1]},${results[1][0]}번)인원:16/20명`), `학급 요약 "${summary}"`);
    await context.close();
    say(asked[0] === asked[1], `처음 문제와 다시 고르기가 다름 ${asked}`);
    return { bad: bad.map(b => `${query || '첫 이야기'}${wrongWay ? '(틀림)' : ''} ${b}`), asked };
  };
  const board = { viewport: { width: 1280, height: 800 } };
  const tablet = { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark' };
  const [bad, places] = [[], []];
  for (let i = 0; i < queries.length; i += 3) {
    await Promise.all(queries.slice(i, i + 3).map(async (query, j) => {
      const [onBoard, onTablet] = await Promise.all([lesson(query, board, false, true), lesson(query, tablet, true, false)]);
      bad.push(...onBoard.bad, ...onTablet.bad);
      if (String(onBoard.asked) !== String(onTablet.asked)) bad.push(`${query} 칠판 ${onBoard.asked} / 학생 ${onTablet.asked}`);
      places[i + j] = onBoard.asked[0][0] + onBoard.asked[2][0];
    }));
  }
  log('정답 자리가 달라도 제목·막대·보기·거수·풀이·4단계가 맞고, 칠판과 학생 화면의 A·B가 같음', bad.length === 0, bad.slice(0, 6).join(' / '));
  const mixed = list => [0, 1].every(k => new Set(list.map(p => p[k])).size === 2) && list.some(p => p[0] === p[1]) && list.some(p => p[0] !== p[1]);
  log('정답 자리: 이야기 3개끼리도, 깜짝 분수 6개끼리도 1번·2번의 정답이 한쪽에 몰리지 않음', mixed(places.slice(0, 3)) && mixed(places.slice(3, 9)), places.join(' '));
}

/** 3단계 문제는 답을 고르면 비교 막대를 보여 준다. 보기 버튼은 제자리에 있고, 막대는 그 문제의 분수와 같고, 다음 단추까지 보인다. */
async function testAgainPicture(browser) {
  const cases = [
    ['', 'B', 390, 844, false], ['?topic=2&pair=11-12&scale=large', 'C', 390, 844, false], ['?topic=3', 'D', 820, 1180, false],
    ['?topic=2&pair=10-12&scale=large', 'B', 1024, 768, false], ['', 'A', 1180, 820, false], ['?topic=2', 'A', 1280, 720, true], ['', 'B', 1920, 1080, true],
    ['', 'D', 1024, 768, true], ['?scale=large', 'B', 1112, 834, false],
  ];
  const wrong = (await Promise.all(cases.map(async ([query, choice, width, height, board]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const bad = [];
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    if (board) await menuClick(page, '#board-toggle');
    const look = () => page.evaluate(() => {
      const rect = e => e.getBoundingClientRect();
      const box = document.querySelector('.verdict');
      return {
        asked: document.querySelector('#step h2').textContent.match(/\d+/g).slice(-4).join(),
        buttons: [...document.querySelectorAll('.fork-btn')].map(e => rect(e).top + scrollY),
        bars: [...box?.querySelectorAll('.cells') ?? []].map(bar => {
          const [whole, fill, text] = [bar, bar.querySelector('.on'), bar.previousElementSibling].map(rect);
          return { name: bar.previousElementSibling.textContent, pieces: bar.children.length, left: Math.round(whole.left), whole: Math.round(whole.width), part: fill.width / whole.width, ok: text.right <= whole.left && whole.right <= rect(box).right };
        }),
        rows: box ? rect(document.querySelector('.fork')).bottom <= rect(box).top + 1 && rect(box).bottom <= rect(document.querySelector('.foot')).top + 1 : true,
        next: document.querySelector('#go') ? rect(document.querySelector('#go')).bottom : 0,
        seen: box ? rect(box).top >= 0 && rect(box).bottom <= innerHeight : true,
        wide: document.documentElement.scrollWidth - innerWidth,
      };
    });
    for (const second of [false, true]) {
      const at = second ? '문제 2' : '문제 1';
      await show(page, 2, second);
      const before = await look();
      if (before.bars.length || before.next) bad.push(`${at} 고르기 전에 그림이나 다음 단추가 보임`);
      await press(page, `[data-pick-choice="${choice}"]`);
      const after = await look();
      const [a, b] = after.bars;
      if (after.bars.length !== 2) bad.push(`${at} 막대 ${after.bars.length}개`);
      else {
        if (`1,${a.pieces},1,${b.pieces}` !== after.asked || a.name !== `1/${a.pieces}` || b.name !== `1/${b.pieces}`) bad.push(`${at} 문제와 다른 분수`);
        if (a.left !== b.left || a.whole !== b.whole) bad.push(`${at} 막대의 왼쪽 끝이나 전체 길이가 다름`);
        if (Math.abs(a.part * a.pieces - 1) > 0.02 || Math.abs(b.part * b.pieces - 1) > 0.02) bad.push(`${at} 조각 길이`);
        if (!a.ok || !b.ok) bad.push(`${at} 이름이 막대와 겹치거나 칸 밖으로 나감`);
      }
      if (after.buttons.some((top, i) => Math.abs(top - before.buttons[i]) > 2)) bad.push(`${at} 보기 버튼이 움직임`);
      if (!after.rows) bad.push(`${at} 보기 → 막대 → 아래 단추 차례`);
      if (!after.seen) bad.push(`${at} 고른 뒤 막대가 화면 밖`);
      if (after.wide > 0) bad.push(`${at} 가로 넘침 ${after.wide}px`);
      if (width >= 700 && after.next > height) bad.push(`${at} 다음 단추가 화면 밖`);
    }
    await page.close();
    return bad.length ? `${width}px ${query || '초코바'} ${choice}: ${bad.join(', ')}` : '';
  }))).filter(Boolean);
  log('3단계: 답을 고르면 두 분수의 비교 막대가 보이는 곳에 나오고 보기 버튼은 제자리', wrong.length === 0, wrong.join(' / '));
}

/** 한 줄로 놓이는 좁은 창에서 숫자 키로 답을 바꿔도 고르던 버튼이 화면에서 밀려나지 않아야 한다. */
async function testKeyboardStaysPut(browser) {
  const moved = await Promise.all([[640, 720], [390, 844]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    await show(page, 2, true);
    await page.locator('[data-pick-poll="transfer"][data-pick-choice="A"]').focus();
    const tops = [];
    for (const key of ['1', '2', '3', '4', '1', '2']) {
      await page.keyboard.press(key);
      tops.push(await page.evaluate(() => [Math.round(document.activeElement.getBoundingClientRect().top), document.querySelector('[data-pick-poll][aria-pressed="true"]').dataset.pickChoice]));
    }
    await page.close();
    return { width, tops, ok: tops.map(t => t[1]).join('') === 'ABCDAB' && tops.every(([top]) => top >= 0 && Math.abs(top - tops[0][0]) <= 2) };
  }));
  log('키보드로 답을 바꿔도 고르던 버튼이 화면에서 밀리지 않음', moved.every(m => m.ok), JSON.stringify(moved));
}

/** 4단계는 3단계에서 틀린 문제를 칭찬으로 덮지 않고, 어느 문제인지 알려 주고 그 문제로 돌려보내야 한다. */
async function testResultReview(browser) {
  // [처음 문제, 응용 문제, 색종이, 점선으로 두른 칸, 스탬프]
  const cases = [
    ['A', 'B', 1, '', 1], ['A', 'A', 0, 'transfer', 1], ['B', 'B', 0, 'again', 1], ['C', 'A', 0, 'again,transfer', 1],
    ['A', 'D', 0, 'transfer', 1], ['A', '', 0, 'transfer', 0], ['', 'A', 0, 'again,transfer', 0], ['B', '', 0, 'again,transfer', 0],
  ];
  const wrong = (await Promise.all(cases.map(async ([again, transfer, confetti, marked, stamp], i) => {
    const page = await browser.newPage({ viewport: i % 2 ? { width: 390, height: 844 } : { width: 1180, height: 820 } });
    const bad = [];
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    if (again) await answer(page, 'again', again);
    if (transfer) await answer(page, 'transfer', transfer);
    await show(page, 3);
    if (await page.locator('.result .lead').innerText() !== '오늘 알아낸 것을 한 문장으로!' || await page.locator('#confetti-burst').count()) bad.push('문장을 고르기 전에 칭찬함');
    await press(page, '[data-rule-choice="smaller"]');
    const seen = await page.evaluate(() => ({
      confetti: document.querySelectorAll('#confetti-burst').length,
      marked: [...document.querySelectorAll('.box')].filter(e => getComputedStyle(e).borderTopStyle === 'dashed' && e.textContent.includes('다시 풀기')).map(e => e.dataset.reviewPoll).join(),
      tagged: (document.querySelector('.boxes').textContent.match(/다시 풀기/g) ?? []).length,
      empty: [...document.querySelectorAll('.box')].slice(1).map(e => e.textContent.includes('아직 안 풀었어요')).join(),
      stamp: document.querySelectorAll('.stamps .done').length,
    }));
    if (seen.confetti !== confetti) bad.push('색종이');
    if (seen.marked !== marked || seen.tagged !== marked.split(',').filter(Boolean).length) bad.push('점선');
    if (seen.empty !== `${!again},${!transfer}`) bad.push('안 푼 문제');
    if (seen.stamp !== stamp) bad.push('스탬프');
    for (const back of marked.split(',').filter(Boolean)) {
      await press(page, `[data-review-poll="${back}"]`);
      const there = await page.evaluate(() => [document.querySelector('.step-pill.current').dataset.stepIndex, document.querySelector('.fork-btn').dataset.pickPoll, document.activeElement.localName, scrollY].join());
      if (there !== `2,${back},h2,0`) bad.push(`돌아간 자리 ${there}`);
      // 이어서 누른 엔터·스페이스는 답이 되지 않고, 숫자 키는 돌아간 문제의 답만 바꾼다
      const picked = () => page.evaluate(() => document.querySelector('.fork-btn[aria-pressed="true"]')?.dataset.pickChoice ?? '');
      const was = await picked();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      if (was !== (back === 'again' ? again : transfer) || await picked() !== was) bad.push(`엔터·스페이스로 답이 골라짐 ${await picked()}`);
      await page.keyboard.press('4');
      if (await picked() !== 'D') bad.push(`숫자 키 ${await picked()}`);
      await press(page, `[data-pick-poll="${back}"][data-pick-choice="${back === 'again' ? 'A' : 'B'}"]`);
      await show(page, 3); // 완성한 문장은 그대로라 자란 길이 바로 보인다
    }
    // 다시 풀어 둘 다 맞히면 색종이가 나오고, 남은 점선이 없다
    if (await page.locator('#confetti-burst').count() !== 1 || await page.locator('[data-review-poll]').count() || await page.locator('.box.right').count() !== 2) bad.push('다시 맞힌 뒤');
    await page.close();
    return bad.length ? `${again || '-'}·${transfer || '-'}: ${bad.join(', ')} ${JSON.stringify(seen)}` : '';
  }))).filter(Boolean);
  log('4단계: 틀리거나 안 푼 문제는 점선으로 알려 주고 그 문제로 돌아가며, 색종이는 다시 풀 문제가 없을 때만', wrong.length === 0, wrong.join(' / '));
}

async function testRememberedSettings(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const asked = [];
  page.on('dialog', d => { asked.push(d.type()); void d.accept(); });
  const state = () => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, scale: document.documentElement.dataset.scale, sound: document.querySelector('#sound-toggle').getAttribute('aria-pressed') }));
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  await menuClick(page, '#theme-toggle');
  await menuClick(page, '#scale-toggle');
  await menuClick(page, '#sound-toggle');
  await page.reload({ waitUntil: 'domcontentloaded' });
  const kept = await state();
  log('화면 설정(어두운 화면·큰글씨·효과음)을 다시 열어도 기억', kept.theme === 'dark' && kept.scale === 'large' && kept.sound === 'false', JSON.stringify(kept));
  log('답이 없으면 나갈 때 묻지 않음', asked.length === 0);

  await page.click('button[data-pick-poll="first"][data-pick-choice="A"]');
  await page.reload({ waitUntil: 'domcontentloaded' });
  const stored = await page.evaluate(() => Object.entries(localStorage));
  const answerGone = await page.locator('button[data-pick-poll="first"][data-pick-choice="A"]').getAttribute('aria-pressed') === 'false';
  log('답이 있으면 나가기 전에 한 번 묻고, 답은 저장하지 않음', asked.join() === 'beforeunload' && answerGone && stored.length === 1 && stored[0][0] === 'thinking-settings' && stored[0][1] === '{"theme":"dark","scale":"large","sound":false}', JSON.stringify(stored));

  await page.evaluate(() => localStorage.setItem('thinking-settings', '{broken'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  log('설정이 깨져도 기본 화면으로 열림', (await state()).sound === 'true' && await page.locator('#step h2').isVisible());
  await context.close();

  const darkContext = await browser.newContext({ colorScheme: 'dark' });
  const darkPage = await darkContext.newPage();
  await darkPage.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  await menuClick(darkPage, '#theme-toggle');
  log('기기가 어두운 화면이면 첫 번째 누름에 바로 밝아짐', await darkPage.evaluate(() => document.documentElement.dataset.theme) === 'light');
  await darkContext.close();
}

async function testLessonAiPanelFeatures(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404 (Not Found)')) errors.push(m.text()); });

  // 1단계(think)에서 바로 로컬 AI 패널이 활성화됨
  await page.goto(`${BASE}lesson-ai.html?topic=1`, { waitUntil: 'domcontentloaded' });
  await page.locator('#lesson-ai-panel').waitFor();

  const countText = await page.locator('#lesson-ai-count').textContent();
  log('AI 보조 수업 패널 글자 수 카운터 표시', countText === '0/160자', `"${countText}"`);

  await page.click('button[data-ai-chip="0"]');
  const chipValue = await page.locator('#lesson-ai-query').inputValue();
  log('재미 개선 #10: AI 보조 수업 패널 자주 나오는 학생 생각 1클릭 칩 입력 작동', chipValue.includes('1/5 한 조각이 더 길다고'), `"${chipValue}"`);

  await page.locator('#lesson-ai-query').fill('분모가 크면 조각도 크다고 생각해요');
  const updatedCount = await page.locator('#lesson-ai-count').textContent();
  const kwHighlightText = await page.locator('#ai-keyword-highlights').textContent();
  log('AI 보조 수업 패널 글자 수 실시간 갱신 및 개념 단서(고도화 #10) 하이라이트', updatedCount === '19/160자' && (kwHighlightText?.includes('분모') ?? false), `"${updatedCount}"`);

  const progressExists = await page.locator('#lesson-ai-progress').count() > 0;
  log('AI 보조 수업 패널 진행률 바 DOM 존재', progressExists);

  await page.click('.ai-coaching-preview summary');
  await page.click('button[data-pick-poll="first"][data-pick-choice="A"]');
  const coachingStillOpen = await page.locator('.ai-coaching-preview'). evaluate(el => el.hasAttribute('open'));
  const coachingCount = await page.locator('.ai-coaching-card').count();
  const counterExampleCount = await page.locator('.coaching-counter').count();
  log('추가 개발 #10 & 고도화 #10: 교사용 3단계 발문 코칭 및 맞춤 반례 힌트 제공·열림 상태 유지', coachingCount === 3 && counterExampleCount === 3 && coachingStillOpen, `${coachingCount}개 카드 시나리오`);

  await pickStory(page, 'button[data-unit-id="M02"]');
  const m02ChipText = await page.locator('button[data-ai-chip="0"]').textContent();
  log('추가보완 #5: 단원 전환(M02: 1/4 vs 1/7) 시 로컬 AI 패널 예시 칩·발문 가이드 문맥 자동 동기화', m02ChipText?.includes('1/7') ?? false, `"${m02ChipText?.trim()}"`);

  log('AI 보조 수업 JS 에러 없음', errors.length === 0, errors.length > 0 ? errors.join('; ') : '');

  await page.close();
}

// ─── 실행 ──────────────────────────────────────────────────────
const browserPath = process.env.M0_BROWSER_PATH || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft Edge/Application/msedge.exe',
].find(existsSync);
const launchOptions = browserPath ? { executablePath: browserPath, headless: true } : { channel: 'msedge', headless: true };
const browser = await chromium.launch(launchOptions);
try {
  await testM0Features(browser);
  await testLessonFeatures(browser);
  await testAnswerFairnessAndAccess(browser);
  await testClassroomLayout(browser);
  await testOneThing(browser);
  await testHoverContrast(browser);
  await testBarTextSize(browser);
  await testNumberLineText(browser);
  await testStartScreen(browser);
  await testThinkOrder(browser);
  await testThinkDetails(browser);
  await testThinkQuestion(browser);
  await testBarsStacked(browser);
  await testExploreControls(browser);
  await testExploreHidesAnswer(browser);
  await testHintFirst(browser);
  await testSameColours(browser);
  await testChocolateCells(browser);
  await testCellLines(browser);
  await testTalkBell(browser);
  await testBoardPictures(browser);
  await testFlagsStartEmpty(browser);
  await testResultFold(browser);
  await testPrintAnywhere(browser);
  await testStackedFractions(browser);
  await testPlainWords(browser);
  await testDesign(browser);
  await testPollHidesAnswer(browser);
  await testKeepsRecords(browser);
  await testDoubleTap(browser);
  await testAnswerLook(browser);
  await testBackKeepsQrLesson(launchOptions);
  await testDeviceBack(browser);
  await testKakaoKeepsLesson(browser);
  await testAnswerPlaces(browser);
  await testAgainPicture(browser);
  await testKeyboardStaysPut(browser);
  await testResultReview(browser);
  await testRememberedSettings(browser);
  await testLessonAiPanelFeatures(browser);
} finally {
  await browser.close();
}

const passed = results.filter(r => r.pass).length;
const failed = results.filter(r => !r.pass).length;
console.log(`\n총 ${results.length}건: ✅ ${passed} / ❌ ${failed}`);
if (failed > 0) {
  console.log('\n실패 항목:');
  results.filter(r => !r.pass).forEach(r => console.log(`  - ${r.name}: ${r.detail}`));
}
process.exit(failed > 0 ? 1 : 0);
