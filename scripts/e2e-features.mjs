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
/** 선생님 도구와 그 안의 거수 투표까지 펼친다. 1단계에서는 메뉴에서 켜야 나온다. */
const openTools = async page => {
  if (!await page.locator('.teacher-tools').count()) await menuClick(page, '[data-action="open-tools"]');
  await page.evaluate(() => { for (const d of document.querySelectorAll('.teacher-tools, .class-poll-details')) d.open = true; });
};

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

  // #6. 2단계 이동 시 내가 고른 처음 생각과 이유 말풍선이 상단 배너로 연결됨 + 맞춤형 실험 처방(#1) + 실험 카테고리 탭 전환
  await page.click('button[data-action="next"]');
  const hypothesisText = await page.locator('.hypothesis-banner').textContent();
  const adaptiveMissionText = await page.locator('#adaptive-mission-card').textContent();
  log('개선 #6 & 고도화 #1: 처음 생각·이유 연결 및 오개념 맞춤형 실험 미션 처방', (hypothesisText?.includes('1/5이 더 크다') ?? false) && (adaptiveMissionText?.includes('맞춤 실험 미션') ?? false));

  await page.click('button[data-explore-tab="core"]');
  const coreExpCount = await page.locator('.experiment-box').count();
  await page.click('button[data-explore-tab="all"]');
  const allExpCount = await page.locator('.experiment-box').count();
  log('디자인 통합 개편: 2단계 실험 묶음 탭 필터(핵심 비교 2개 ↔ 전체 7개) 작동', coreExpCount === 2 && allExpCount === 7, `core=${coreExpCount}, all=${allExpCount}`);

  // #5 & #6. 조각 포개어 차이 보기 + 나누는 사람 수 바꾸기(#2) + 조각 모아 전체 1 채우기(#1) + 실생활 분수(#6)
  await page.click('button[data-action="toggle-overlap"]');
  const overlapText = await page.locator('.overlap-comparison').textContent();
  log('재미 개선 #5: 실험 1 조각 포개어 길이 차이 강조 및 발견 1 표시', (overlapText?.includes('발견 1') && overlapText?.includes('더 길어요')) ?? false);

  await page.click('button[data-quick-denom="8"]');
  const quickOutput = await page.locator('#explore-denom-output').textContent();
  log('재미 개선 #5: 빠른 인원(8명) 원터치 비교 버튼 작동', quickOutput?.includes('8명이 나눔') ?? false);

  await page.locator('button[data-action="more"]').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
  const atEnd = await page.evaluate(() => ({
    out: document.querySelector('#explore-denom-output').textContent,
    focus: document.activeElement?.dataset.action,
    top: document.querySelector('#explore-exp2-bars svg').getAttribute('aria-label'),
  }));
  const expText = await page.locator('#step').textContent();
  log('개선 #7·#8: 실험 2 한 명씩 늘리기로 12명까지, 발견 2 표시, 위쪽 막대 1/3 고정, 키보드 위치 유지', (expText?.includes('발견 2') ?? false) && atEnd.out.includes('12명') && atEnd.focus === 'less' && atEnd.top.includes('3분의 1'), JSON.stringify(atEnd));

  await page.click('button[data-action="fill-piece-full"]');
  const fillWholeText = await page.locator('#fill-whole-status').textContent();
  log('추가 개발 #1: 실험 3 단위분수 조각을 모아 전체 1 채우기 완성 작동', fillWholeText?.includes('전체 1 완성') ?? false);

  await page.click('button[data-action="toggle-fair-cut"]');
  const fairCutText = await page.locator('#fair-cut-status').textContent();
  log('고도화 #4: 실험 4 불공평 분할 vs 공평한 등분할 조건 실험 작동', fairCutText?.includes('똑같이 나누기 성공') ?? false);

  await page.click('button[data-action="flag-all"]');
  const flagLineText = await page.locator('#flag-line-status').textContent();
  await page.click('button[data-action="flag-reset"]');
  const resetFlagCaption = await page.locator('.flag-line-figure figcaption').textContent();
  log('고도화 #6: 실험 5 0~1 수직선 위에 여러 단위분수 깃발 꽂기 및 초기화 작동', (flagLineText?.includes('한눈에 발견') ?? false) && (resetFlagCaption?.includes('0개') ?? false));

  await page.click('button[data-action="toggle-trap"]');
  const trapText = await page.locator('.trap-experiment-content').textContent();
  log('재미 개선 #6: 원래 전체 크기가 다를 때 깜짝 함정 실험 작동', trapText?.includes('깜짝 발견') ?? false);

  await page.click('button[data-action="toggle-reallife"]');
  const realLifeText = await page.locator('.reallife-content').textContent();
  log('추가 개발 #6: 생활 속 시계판(30분 vs 15분) & 12칸 초콜릿 단위분수 실험 작동', realLifeText?.includes('30분') ?? false);

  // #4. 3단계 다시 점검하기: 응용 문제(B가 정답), 중복 ID 부재, 무한 미니게임(#4) 및 분수 기차 줄 세우기(#3)
  await page.click('button[data-action="next"]');
  const duplicateIds = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map(el => el.id).filter(Boolean);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  log('3단계 DOM 중복 ID 없음', duplicateIds.length === 0, duplicateIds.length > 0 ? duplicateIds.join(', ') : '');
  await page.click('button[data-pick-poll="again"][data-pick-choice="A"]');
  await page.click('button[data-conf-poll="again"][data-conf-level="high"]');
  const checkText = await page.locator('#step').textContent();
  log('개선 #8: 3단계 재선택 클릭 즉시 정답 피드백 표시', checkText?.includes('정답이에요') ?? false);

  await page.click('.class-poll-details[data-poll-details="again"] summary');
  await page.click('button[data-action="fill-sample"][data-target-poll="again"]');
  const baEarly = await page.locator('#poll-before-after-chart').count();

  // 응용 문제는 답을 고르기 전까지 조각 크기를 보여 주지 않고, 고른 뒤 모형을 바꿔 볼 수 있다 (B: 1/4 조각이 더 크다가 정답)
  const transferBox = page.locator('[aria-label="한 걸음 더 새로운 응용 문제"]');
  const transferView = async () => ({
    cut: await transferBox.locator('svg[aria-label*="등분하고"]').count(),
    whole: await transferBox.locator('svg[aria-label*="아직 자르지 않은"]').count(),
    icons: await transferBox.locator('.solo-choice-btn svg').count(),
    tools: await transferBox.locator('.visual-btn').count(),
  });
  const beforePick = await transferView();
  await transferBox.locator('.bar-pair svg').first().click();
  const afterTap = await transferView();
  await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
  const afterPick = await transferView();
  log('3단계 응용 문제: 고르기 전에는 조각 크기를 숨기고 고른 뒤 표시',
    JSON.stringify(beforePick) === '{"cut":0,"whole":2,"icons":0,"tools":0}' && JSON.stringify(afterTap) === JSON.stringify(beforePick)
    && JSON.stringify(afterPick) === '{"cut":2,"whole":0,"icons":0,"tools":3}', JSON.stringify([beforePick, afterTap, afterPick]));
  await page.click('button[data-action="toggle-numberline"]');
  log('응용 문제 수직선 모형 전환 작동', (await page.locator('.fraction-numberline').count()) === 2);
  await page.click('button[data-action="toggle-cup"]');
  log('응용 문제 주스 컵 모형 전환 작동', (await page.locator('.fraction-cup').count()) === 2);

  await page.click('[data-fold-title="games"]');
  // 3연속 번개 미니게임 클리어 & 연속 정답 콤보 & 새 랜덤 문제 뽑기 확인
  await page.click('button[data-duel-round="0"][data-duel-pick="right"]');
  await page.click('button[data-duel-round="0"][data-duel-pick="right"]'); // 중복 클릭 시 콤보 중복 증가 방지 검증
  await page.click('button[data-duel-round="1"][data-duel-pick="left"]');
  await page.click('button[data-duel-round="2"][data-duel-pick="right"]');
  const duelBanner = await page.locator('.duel-score-banner').textContent();
  log('재미 개선 #4 & 추가 개발 #4: 번개 미니게임 퍼펙트 클리어 및 3연속 콤보 작동', (duelBanner?.includes('3 / 3') && duelBanner?.includes('연속 정답: 3개')) ?? false, `"${duelBanner}"`);
  await page.click('button[data-action="duel-shuffle"]');
  const firstShuffleRound = await page.locator('.duel-round-row').first().textContent();
  await page.click('button[data-action="duel-shuffle"]');
  const secondShuffleRound = await page.locator('.duel-round-row').first().textContent();
  const shuffledBanner = await page.locator('.duel-score-banner').textContent();
  log('추가 개발 #4: 새로운 랜덤 대결 3문제 뽑기 작동', (shuffledBanner?.includes('0 / 3') ?? false) && firstShuffleRound !== secondShuffleRound);

  // 4) 분수 기차 줄 세우기 퍼즐 확인 (1/2 > 1/6 > 1/9)
  await page.click('button[data-train-denom="2"]');
  await page.click('button[data-train-denom="6"]');
  await page.click('button[data-train-denom="9"]');
  const trainStatus = await page.locator('#train-status').textContent();
  log('추가 개발 #3: 분수 기차 줄 세우기 퍼즐(1/2 > 1/6 > 1/9) 완성 작동', trainStatus?.includes('칙칙폭폭 출발') ?? false);

  // 5) 고도화 #3: 숨은 분모 추리 퀴즈 (1/3 > 1/□ > 1/7)
  await page.click('button[data-mystery-denom="5"]');
  const mysteryStatus = await page.locator('#mystery-status').textContent();
  log('고도화 #3: 역방향 추론 숨은 분모 추리 퀴즈(1/3 > 1/5 > 1/7) 작동', mysteryStatus?.includes('추리 성공') ?? false);

  // #8 & #9. 4단계 오늘의 발견: 성장 카드 + 메타인지 리포트(#5) + 진분수 브릿지(#2) + 단어 카드 규칙 퀴즈 + 친구 설명 편지(#7) + 인증서(#9) + 스탬프 투어
  await page.click('button[data-action="next"]');
  const reportVisible = await page.locator('.solo-report-card').isVisible();
  const journeySteps = await page.locator('.journey-step').count();
  const metacogText = await page.locator('#metacog-summary').textContent();
  log('개선 #10 & 고도화 #5: 4단계 내 생각의 성장 카드 및 확신 온도 메타인지 리포트 표시', reportVisible && journeySteps === 3 && (metacogText?.includes('확신해요') ?? false));

  const baChartVisible = await page.locator('#poll-before-after-chart').isVisible();
  log('고도화 #9: 실험 전(1단계)과 후(3단계) 학급 생각 변화 비교 차트는 4단계에서 표시', baChartVisible && baEarly === 0);

  await page.click('[data-fold-title="more"]');
  await page.click('button[data-bridge-pick="right"]');
  const bridgeStatus = await page.locator('#bridge-status').textContent();
  log('고도화 #2: 4단계 다음 개념 연결(진분수 2/5 vs 3/5 비교 브릿지 미션) 작동', bridgeStatus?.includes('정답이에요') ?? false);

  await page.click('button[data-rule-choice="smaller"]');
  await page.click('button[data-rule-choice="smaller"]'); // 재클릭 시에도 정답 빈칸 해제되지 않음 검증
  const blankText = await page.locator('.notebook-blank').textContent();
  log('재미 개선 #8: 단어 카드 콕콕 선택으로 규칙 빈칸 완성 작동', blankText?.includes('작아집니다') ?? false);

  await page.click('button[data-letter-choice="correct"]');
  const letterReply = await page.locator('#letter-reply').textContent();
  log('추가 개발 #7: 고민하던 친구(민수)에게 보내는 설명 편지 및 답장 작동', letterReply?.includes('민수의 답장') ?? false);

  const cert = page.locator('.print-certificate-box');
  const certOnScreen = await cert.isVisible();
  await page.emulateMedia({ media: 'print' });
  const certOnPaper = await cert.isVisible();
  const certLines = await handwritingLines(cert, '.cert-title');
  // 알맞은 설명을 고르면 빈 줄 대신 그 문장이, 낱말 중간에서 끊기지 않게 나온다.
  const letterPaper = await page.locator('.letter-print-line').evaluate(el => ({ text: el.innerText.trim(), blanks: el.querySelectorAll('.write-line').length, wordBreak: getComputedStyle(el.firstElementChild ?? el).wordBreak }));
  await page.emulateMedia({ media: null });
  log('추가 개발 #9: 단위분수 탐구 박사 인증서 서명란은 인쇄할 때만 표시', !certOnScreen && certOnPaper);
  log('인증서: 이름 한 줄과 소감 두 줄을 손으로 쓸 만큼 넓게 인쇄', certLines.ok && certLines.labels === '학번·이름:|오늘 나의 소감:|', JSON.stringify(certLines));

  log('편지: 알맞은 설명을 고르면 그 문장을 낱말째 줄 바꿔 인쇄', letterPaper.text === '"같은 전체를 더 많이 나눌수록 한 조각의 크기는 작아지기 때문이야!"' && letterPaper.blanks === 0 && letterPaper.wordBreak === 'keep-all', JSON.stringify(letterPaper));

  const stampTitle = await page.locator('.stamp-tour-board h3').textContent();
  log('재미 개선 #9: 3대 주제 스탬프 투어 보드 획득 확인', stampTitle?.includes('1 / 3') ?? false, `"${stampTitle}"`);
  const confettiExists = await page.locator('#confetti-burst').count() === 1;
  log('제로클러터 전략 #5: 4단계 클리어 순간 무중력 색종이(#confetti-burst) 연출 작동', confettiExists);

  await page.click('button[data-action="next-unit"]');
  await page.click('#ys-ask-dialog button:has-text("지우고")'); // 앞에서 거수 기록을 적었으므로 먼저 묻는다
  await page.locator('#ys-ask-dialog').waitFor({ state: 'detached' });
  const nextUnitH2 = await page.locator('#step h2').textContent();
  log('재미 개선 #9: 다음 이야기 도전하기 버튼으로 즉시 다음 주제(1/4 vs 1/7) 시작', nextUnitH2?.includes('1/7과 1/4') ?? false);

  // 제로클러터 10대 전략 추가 검증 (미니 분수 아이콘, 수업 QR 모달, 깜짝 분수 뽑기, SVG 직접 터치, 1:1 대결 모드, 프리젠터 리모컨 키)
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

  await page.click('#talk-duration-btn');
  const talkDurText = await page.locator('#talk-duration-btn').textContent();
  log('추가보완 #7: 교사 독 짝 토론 타이머 시간(30초/15초/60초) 순환 선택 작동', talkDurText?.includes('15초') ?? false, `"${talkDurText?.trim()}"`);

  await page.keyboard.press('PageDown');
  const afterPgDnH2 = await page.locator('#step h2').textContent();
  log('제로클러터 전략 #9: 무선 프리젠터 PageDown 키로 다음 단계(직접 실험하기) 즉시 이동', afterPgDnH2?.includes('직접 실험하기') ?? false);

  await page.click('button[data-explore-tab="concept"]');
  await page.locator('[data-fill-slice="3"]').focus();
  await page.keyboard.press('Enter');
  const fillAfterSliceTouch = await page.locator('#fill-whole-status').textContent();
  await page.click('button[data-action="toggle-fair-cut"]');
  const conceptTabBeforeFull = await page.locator('button[data-explore-tab="concept"]').textContent();
  await page.click('button[data-action="fill-piece-full"]');
  const conceptTabDone = await page.locator('button[data-explore-tab="concept"]').textContent();
  log('제로클러터 전략 #1·#7 & 추가보완 #3·#6: SVG 키보드(Enter)/터치 조작 및 실험 탭 완료(✓) 표시 실시간 동기화', (fillAfterSliceTouch?.includes('3/') ?? false) && (conceptTabDone?.includes('✓') ?? false), `탭="${conceptTabBeforeFull?.trim()} -> ${conceptTabDone?.trim()}"`);

  await page.keyboard.press('PageDown');
  await page.click('[data-fold-title="games"]');
  await page.click('#duel-battle-toggle');
  const battleRoundCount = await page.locator('.duel-round-row').count();
  await page.click('button[data-duel-round="0"][data-duel-pick="right"]');
  await page.click('button[data-duel-round="1"][data-duel-pick="left"]');
  await page.click('button[data-duel-round="2"][data-duel-pick="right"]');
  await page.click('button[data-duel-round="3"][data-duel-pick="left"]');
  const battleBoardText = await page.locator('#duel-battle-board').textContent();
  log('제로클러터 전략 #4 & 추가보완 #2: 1:1 대결 모드 4라운드 균형 배정 및 승리/무승부 판정 배지 표시', battleRoundCount === 4 && (battleBoardText?.includes('청팀') ?? false) && (battleBoardText?.includes('무승부') || battleBoardText?.includes('승리')), `"${battleBoardText?.trim()}"`);

  await page.click('#puzzle-shuffle-btn');
  const shuffledMysteryEq = await page.locator('.mystery-equation').textContent();
  log('추가보완 #4: 3단계 분수 기차 & 숨은 분모 추리 새 퍼즐 뽑기 작동', shuffledMysteryEq?.includes('1/6') ?? false, `"${shuffledMysteryEq?.trim()}"`);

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
  const stampTitle = () => page.locator('.stamp-tour-board h3').textContent();
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });

  // 답 없이 넘기기만 하면 스탬프·색종이 없음, 다음 이야기는 다른 이야기로
  const skip = async () => { for (let i = 1; i < 4; i++) await page.locator(`button[data-step-index="${i}"]`).press('Enter'); };
  await skip();
  const emptyTitle = await stampTitle();
  log('스탬프: 답하지 않으면 획득 안 됨·색종이 없음', (emptyTitle?.includes('0 / 3') ?? false) && (await page.locator('#confetti-burst').count()) === 0, `"${emptyTitle}"`);
  const ruleLabels = await page.locator('.rule-word-cards button').allTextContents();
  log('4단계 규칙 보기: 정답에만 붙은 느낌표 힌트 없음', ruleLabels.length === 3 && ruleLabels.every(t => !t.includes('!')), ruleLabels.join(' / '));
  const pagesEmpty = await printedPages(page);
  await page.emulateMedia({ media: 'print' });
  const letterLine = await page.locator('.letter-print-line').isVisible() && await page.locator('.bridge-figure').isVisible();
  const letterLines = await handwritingLines(page.locator('.friend-letter-card'), 'h3');
  await page.emulateMedia({ media: null });
  log('인쇄: 답하지 않은 상태 A4 1쪽·접어 둔 편지 쓰는 줄과 다음 차시 그림도 표시', pagesEmpty === 1 && letterLine, `${pagesEmpty}쪽`);
  log('편지: 친구에게 쓰는 세 줄을 손으로 쓸 만큼 넓게 인쇄', letterLines.ok && letterLines.labels === '민수에게:||', JSON.stringify(letterLines));
  const visited = [];
  for (let u = 0; u < 3; u++) {
    await page.locator('button[data-action="next-unit"]').press('Enter');
    visited.push((await page.locator('.story-badge').textContent()).slice(0, 2));
    await skip();
  }
  log('스탬프 없이 다음 이야기를 눌러도 세 이야기를 차례로 순환', visited.join() === '서연,준호,민수', visited.join(' → '));

  // 한 문제만 답하면 미획득, 두 문제 모두 답하면 획득
  await page.click('button[data-action="back"]');
  await page.click('button[data-pick-poll="again"][data-pick-choice="A"]');
  await page.click('button[data-action="next"]');
  const halfTitle = await stampTitle();
  await page.click('button[data-action="back"]');
  await page.click('button[data-pick-poll="transfer"][data-pick-choice="D"]');
  await page.click('button[data-action="next"]');
  const fullTitle = await stampTitle();
  await page.click('button[data-review-poll="transfer"]');
  await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
  await page.click('button[data-action="next"]');
  log('스탬프: 재선택과 응용 문제에 모두 답해야 획득', (halfTitle?.includes('0 / 3') ?? false) && (fullTitle?.includes('1 / 3') ?? false), `"${halfTitle}" → "${fullTitle}"`);
  const motion = await page.evaluate(() => getComputedStyle(document.querySelector('#confetti-burst')).animationName);
  log('동작 줄이기 설정 시 색종이 움직임 없음', motion === 'none', motion);

  // 내용이 가장 많은 상태(학급 집계·모든 답변·다시 볼 문제 두 칸)와 화면 설정별 인쇄
  await page.click('button[data-step-index="2"]');
  await page.click('button[data-pick-poll="again"][data-pick-choice="C"]');
  await page.click('button[data-pick-poll="transfer"][data-pick-choice="D"]');
  await page.click('button[data-step-index="0"]');
  await openTools(page);
  for (const [poll, step] of [['first', 0], ['again', 2], ['transfer', 2]]) {
    await page.click(`button[data-step-index="${step}"]`);
    await page.locator(`[data-poll-details="${poll}"]`).evaluate(el => { el.open = true; });
    await page.click(`button[data-action="fill-sample"][data-target-poll="${poll}"]`);
  }
  await page.click('button[data-step-index="3"]');
  await page.click('button[data-rule-choice="smaller"]');
  await page.click('[data-fold-title="more"]');
  await page.click('button[data-bridge-pick="right"]');
  // 틀린 설명을 고르면 쓰는 줄과 친구의 답장이 함께 나와 종이가 가장 길다. 맞는 문장을 대신 인쇄하지 않는다.
  await page.click('button[data-letter-choice="wrong"]');
  const pages = { wrongLetter: await printedPages(page) };
  const linesOnScreen = await page.locator('.letter-print-line').isVisible();
  await page.emulateMedia({ media: 'print' });
  const wrongLetterLines = await handwritingLines(page.locator('.friend-letter-card'), 'h3');
  await page.emulateMedia({ media: null });
  log('편지: 틀린 설명을 골라도 쓰는 줄이 인쇄되고 화면에는 나오지 않음', !linesOnScreen && wrongLetterLines.ok && wrongLetterLines.lines.length === 3, JSON.stringify(wrongLetterLines));
  await page.click('button[data-letter-choice="correct"]');
  pages.full = await printedPages(page);
  await menuClick(page, '#scale-toggle');
  pages.large = await printedPages(page);
  await menuClick(page, '#theme-toggle');
  pages.largeDark = await printedPages(page);
  log('인쇄: 내용이 가장 많은 상태·큰글씨·다크 모드 모두 A4 1쪽', Object.values(pages).every(n => n === 1), JSON.stringify(pages));

  // 학급 거수 기록만으로도 답한 것으로 인정
  await page.reload();
  await page.click('button[data-step-index="2"]');
  await page.click('[data-fold-title="tools"]');
  for (const poll of ['again', 'transfer']) {
    await page.locator(`[data-poll-details="${poll}"]`).evaluate(el => { el.open = true; });
    await page.click(`button[data-action="fill-sample"][data-target-poll="${poll}"]`);
  }
  await page.click('button[data-step-index="3"]');
  log('스탬프: 학급 거수 기록으로도 획득', (await stampTitle())?.includes('1 / 3') ?? false);
  const handsOnly = await page.evaluate(() => [document.querySelector('.praise-badge').textContent, document.querySelectorAll('#confetti-burst').length, document.querySelectorAll('[data-review-poll], .journey-review').length]);
  log('거수로만 답한 수업: 다시 볼 문제 표시 없이 탐구한 것을 칭찬', handsOnly[0].startsWith('끝까지 스스로') && handsOnly[1] === 1 && handsOnly[2] === 0, JSON.stringify(handsOnly));

  // 키보드 위치 유지 (마우스 조작은 기존처럼 Space 단축키 사용 가능)
  await page.reload();
  await page.keyboard.press('Tab');
  await page.locator('button[data-pick-poll="first"][data-pick-choice="B"]').focus();
  await page.keyboard.press('Enter');
  const kept = await activeInfo();
  await page.keyboard.press('Tab');
  const moved = await activeInfo();
  log('키보드: 답을 고른 뒤 그 버튼에 머물고 Tab으로 다음 보기 이동', kept.choice === 'B' && moved.choice === 'C', JSON.stringify([kept, moved]));
  await page.click('button[data-step-index="2"]');
  await page.click('[data-fold-title="games"]');
  await page.locator('button[data-train-denom="2"]').focus();
  await page.keyboard.press('Enter');
  const afterDisabled = await activeInfo();
  log('키보드: 누른 버튼이 비활성으로 바뀌면 옆 버튼으로 이동', afterDisabled.tag === 'BUTTON' && afterDisabled.text.includes('태우기'), JSON.stringify(afterDisabled));
  // 브라우저의 toggle 알림은 늦게 온다. 알림 전에 화면을 다시 그려도 접는 칸은 방금 누른 상태여야 한다.
  const folds = await page.evaluate(() => {
    const out = [];
    for (const selector of ['[data-fold="games"]', '[data-fold="tools"]', '[data-poll-details="again"]']) {
      for (let i = 0; i < 2; i++) {
        const before = document.querySelector(selector);
        const want = !before.open;
        before.querySelector('summary').click();
        document.querySelector('button[data-train-denom]:enabled, button[data-action="train-reset"]').click();
        const after = document.querySelector(selector);
        out.push({ selector, want, open: after.open, redrawn: after !== before });
      }
    }
    return out;
  });
  log('접는 칸: 열고 닫은 직후 바로 다른 버튼을 눌러도 상태 유지', folds.every(f => f.redrawn && f.open === f.want), JSON.stringify(folds.filter(f => !f.redrawn || f.open !== f.want)));
  await page.click('button[data-step-index="0"]');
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
  const controls = () => page.evaluate(() => [...document.querySelectorAll('#step button, #step summary, #step input')].filter(el => el.checkVisibility()).length);
  const layout = () => page.evaluate(() => ({
    fits: document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth,
    used: document.querySelector('#step').getBoundingClientRect().width / innerWidth,
    font: parseFloat(getComputedStyle(document.documentElement).fontSize),
  }));
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  await page.click('button[data-pick-poll="first"][data-pick-choice="C"]');

  // 수업 화면: 1~3단계가 스크롤 없이 한 화면, 답은 유지, Esc(전체 화면 종료)로 함께 해제
  await menuClick(page, '#board-toggle');
  await page.waitForFunction(() => document.fullscreenElement !== null);
  const kept = await page.locator('button[data-pick-poll="first"][data-pick-choice="C"]').getAttribute('aria-pressed');
  const steps = [];
  for (let i = 0; i < 3; i++) {
    await page.click(`button[data-step-index="${i}"]`);
    steps.push(await layout());
  }
  log('수업 화면(1920×1080): 1~3단계 스크롤 없음·폭 95% 이상·글씨 22px 이상', steps.every(x => x.fits && x.used > 0.95 && x.font >= 22), JSON.stringify(steps));
  log('수업 화면 전환 시 고른 답 유지', kept === 'true');
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-board'));
  log('전체 화면을 나가면 수업 화면도 해제', await page.locator('#board-toggle').getAttribute('aria-pressed') === 'false');
  await page.evaluate(() => { Element.prototype.requestFullscreen = () => Promise.reject(new Error('blocked')); });
  await menuClick(page, '#board-toggle');
  log('전체 화면이 막힌 기기에서도 넓은 배치 적용', await page.evaluate(() => document.documentElement.hasAttribute('data-board')));
  await menuClick(page, '#board-toggle');

  // 2단계: 핵심 비교만 먼저, 미션에서 다른 묶음의 실험으로 이동
  await page.click('button[data-step-index="1"]');
  const firstBoxes = await page.locator('.experiment-box').count();
  await page.click('button[data-goto-exp="6"]');
  const trapVisible = await page.locator('[data-exp="6"]').isVisible();
  const focused = await page.evaluate(() => document.activeElement.dataset.action);
  log('2단계: 핵심 비교(실험 2개)만 먼저 열리고 맞춤 미션으로 실험 6 이동', firstBoxes === 2 && trapVisible && focused === 'toggle-trap', `${firstBoxes}개, 초점=${focused}`);

  // 3단계: 게임·선생님 도구는 접힘, 열어 둔 도구는 단계를 옮겨도 유지
  await page.click('button[data-step-index="2"]');
  const closedCount = await controls();
  const gameHidden = !(await page.locator('#duel-streak-badge').isVisible());
  log('3단계: 게임·선생님 도구가 접혀 조작 요소 25개 이하', closedCount <= 25 && gameHidden, `${closedCount}개`);
  await page.locator('[data-fold-title="games"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('#duel-streak-badge').waitFor();
  await page.click('[data-fold-title="tools"]');
  await page.click('button[data-action="pick-group"]');
  const stillOpen = await page.locator('button[data-action="talk-bell"]').isVisible() && await page.locator('#duel-streak-badge').isVisible();
  await page.click('button[data-step-index="0"]');
  log('접는 칸: 키보드로 열기·다시 그려도 유지·선생님 도구는 다음 단계에서도 유지', stillOpen && await page.locator('button[data-action="talk-bell"]').isVisible());
  await page.click('button[data-action="talk-bell"]');
  await page.click('[data-fold-title="tools"]');
  const closedTimer = await page.locator('#talk-summary').textContent();
  log('선생님 도구를 접어도 남은 토론 시간 표시', /\d+초/.test(closedTimer ?? '') && await page.locator('#talk-summary').isVisible(), `"${closedTimer}"`);

  // QR 버튼은 하나, 휴대폰에는 수업 화면 버튼 없음
  await page.click('button[data-step-index="0"]');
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

/** 단계마다 보이는 버튼에 마우스를 올려, 글씨 명암비가 4.5보다 낮은 버튼을 모은다. */
async function testHoverContrast(browser) {
  const low = [];
  let checked = 0;
  await Promise.all(['light', 'dark'].map(async colorScheme => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme, bypassCSP: true }); // 전환 효과를 끄는 스타일을 넣기 위해
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' });
    // 첫 화면(0)과 네 단계, 그리고 단계마다 메뉴 안쪽
    for (const step of ['첫 화면', 0, 1, 2, 3, '메뉴']) {
      if (step === '첫 화면') await page.click('[data-action="home"]');
      else if (step === 0) await page.click('[data-unit-id="M01"]');
      else if (step === '메뉴') await page.click('#menu-btn');
      else await page.click(`button[data-step-index="${step}"]`);
      const pick = page.locator('button[data-pick-choice="B"]').first();
      if (await pick.count()) await pick.click();
      if (step === 0) await openTools(page);
      await page.evaluate(() => document.querySelectorAll('details:not(.menu)').forEach(d => { d.open = true; }));
      for (const button of await page.locator(step === '메뉴' ? '.menu button:visible' : 'button:enabled:visible').all()) {
        await button.hover();
        checked++;
        const found = await button.evaluate(el => {
          const rgb = c => c.match(/[\d.]+/g).map(Number);
          const light = c => rgb(c).slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
          const style = getComputedStyle(el);
          if ((rgb(style.backgroundColor)[3] ?? 1) < 1) return null; // 머리글의 반투명 버튼은 바탕색을 따로 계산해야 해서 뺀다.
          const [a, b] = [light(style.color), light(style.backgroundColor)].sort((x, y) => y - x);
          const ratio = (a + 0.05) / (b + 0.05);
          return ratio < 4.5 ? `${el.textContent.trim().slice(0, 16)}(${ratio.toFixed(1)})` : null;
        });
        if (found) low.push(`${colorScheme} ${typeof step === 'number' ? `${step + 1}단계` : step} ${found}`);
      }
    }
    await page.close();
  }));
  log('명암비: 마우스를 올린 버튼의 글씨가 모두 읽힘(4.5 이상)', checked > 100 && low.length === 0, `${checked}개 확인${low.length ? `, 낮음 ${low.length}개: ${low.join(', ')}` : ''}`);
}

// 막대 그림은 화면 너비에 맞춰 줄어드므로, 글씨는 그림 밖 본문 크기로 두어야 휴대폰에서도 읽힌다
async function testBarTextSize(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
  const problems = [];
  let bars = 0;
  const measure = async label => {
    const r = await page.evaluate(() => {
      const figures = [...document.querySelectorAll('.fraction:not(.fraction-circle, .fraction-numberline, .fraction-cup), .overlap-comparison, .fair-cut-figure, .trap-experiment-content, .bridge-figure')].filter(f => f.checkVisibility());
      return { bars: figures.length, bad: figures.flatMap(f => {
        const inside = [...f.querySelectorAll('svg text')].map(t => t.textContent);
        const note = f.querySelector('figcaption, .bar-note');
        const size = note ? parseFloat(getComputedStyle(note).fontSize) : 0;
        return [...inside, ...(size >= 16 ? [] : [`${f.className} 설명 ${size}px`])];
      }) };
    });
    bars += r.bars;
    problems.push(...r.bad.map(b => `${label} ${b}`));
  };
  await menuClick(page, '[data-action="toggle-spoiler"]');
  await measure('1단계 눈금 힌트');
  await page.click('button[data-step-index="1"]');
  await page.click('button[data-explore-tab="all"]');
  await page.click('button[data-action="toggle-overlap"]');
  await page.click('button[data-action="toggle-trap"]');
  await measure('2단계');
  await page.click('button[data-step-index="2"]');
  await measure('3단계');
  await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
  await measure('3단계 고른 뒤');
  await page.click('button[data-step-index="3"]');
  await page.click('[data-fold-title="more"]');
  await measure('4단계');
  log('막대 그림 글씨: 휴대폰에서도 그림 밖 16px 이상으로 표시', bars >= 12 && problems.length === 0, `${bars}개 확인${problems.length ? `, 작음: ${problems.join(', ')}` : ''}`);
  await context.close();
}

// 수직선 글씨는 눈금 자리에 있어야 하므로 그림 안에 두되, 화면이 좁아져도 줄거나 겹치지 않아야 한다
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
        let bgEl = svg;
        while (bgEl.parentElement && rgb(getComputedStyle(bgEl).backgroundColor)[3] === 0) bgEl = bgEl.parentElement;
        const bg = lum(getComputedStyle(bgEl).backgroundColor);
        const texts = [...svg.querySelectorAll('text')].map(t => ({ t, name: t.textContent, box: t.getBoundingClientRect() }));
        const poles = [...svg.querySelectorAll('g line')].map(l => ({ l, box: l.getBoundingClientRect() }));
        for (const [i, { t, name, box }] of texts.entries()) {
          count += 1;
          const size = parseFloat(getComputedStyle(t).fontSize) * svg.getScreenCTM().a;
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
    await page.click('button[data-step-index="1"]');
    await page.click('button[data-explore-tab="life"]');
    await page.click('button[data-action="flag-all"]');
    const flags = await measure('.flag-line-figure > svg');
    const cloths = await page.locator('.flag-line-figure .flag-cloth').count();
    await page.click('.flag-line-figure g[data-svg-flag="3"] text');
    const tapped = await page.locator('.flag-line-figure g[data-svg-flag]').count();
    await page.click('button[data-step-index="2"]');
    await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
    await page.click('button[data-action="toggle-numberline"]');
    const lines = await measure('.fraction-numberline svg');
    await context.close();
    return { count: flags.count + lines.count, cloths, tapped, bad: [...flags.bad, ...lines.bad].map(b => `${width}px ${b}`) };
  }));
  const bad = results.flatMap(r => r.bad);
  log('수직선 글씨: 모든 화면에서 16px 이상·겹침과 잘림 없음·명암비 4.5 이상', results.every(r => r.count === 20 && r.cloths === 5) && bad.length === 0, `${results.map(r => r.count).join('/')}개 확인${bad.length ? `, 문제 ${bad.length}개: ${bad.join(', ')}` : ''}`);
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

// 막대와 수직선은 왼쪽 끝과 전체 길이가 같게 위아래로 놓여야 한 조각의 길이를 바로 견줄 수 있다
async function testBarsStacked(browser) {
  const cases = [[390, 844, false], [600, 960, false], [820, 1180, false], [1280, 720, false], [1920, 1080, true]];
  const problems = (await Promise.all(cases.map(async ([width, height, board]) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    if (board) await menuClick(page, '#board-toggle');
    const bad = [];
    const check = async label => {
      const r = await page.evaluate(() => {
        const [a, b] = [...document.querySelectorAll('.bar-pair svg')].map(s => s.getBoundingClientRect());
        return { stacked: Math.abs(a.left - b.left) < 1 && Math.abs(a.width - b.width) < 1 && b.top >= a.bottom - 12, scroll: document.documentElement.scrollHeight - innerHeight };
      });
      if (!r.stacked) bad.push(`${label} 나란히`);
      if (board && r.scroll > 0) bad.push(`${label} 스크롤 ${r.scroll}px`);
    };
    await menuClick(page, '[data-action="toggle-spoiler"]');
    await check('1단계 눈금 힌트');
    await page.click('button[data-step-index="1"]');
    await check('2단계');
    await page.click('button[data-step-index="2"]');
    await check('3단계');
    await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
    await check('3단계 고른 뒤');
    await page.click('button[data-action="toggle-numberline"]');
    await check('3단계 수직선');
    await context.close();
    return bad.map(b => `${width}px ${b}`);
  }))).flat();
  log('막대·수직선: 모든 화면에서 왼쪽 끝을 맞춰 위아래로 놓고, 수업 화면은 스크롤 없음', problems.length === 0, problems.join(', '));
}

// 실험 2는 인원 버튼과 −/＋만 막대 바로 위에 두고, 휴대폰에서도 비교 결과까지 한 화면에 보여야 한다
async function testExploreControls(browser) {
  const cases = [[320, 720, 'large'], [390, 664, ''], [820, 1180, ''], [1280, 720, ''], [1920, 1080, 'board']];
  const problems = (await Promise.all(cases.map(async ([width, height, mode]) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto(`${BASE}lesson.html?topic=3${mode === 'large' ? '&scale=large' : ''}`, { waitUntil: 'domcontentloaded' });
    if (mode === 'board') await menuClick(page, '#board-toggle');
    await page.click('button[data-step-index="1"]');
    await page.click('[data-quick-denom="8"]'); // 비교 결과는 인원을 바꾼 뒤에 나온다
    const bad = await page.evaluate(isPhone => {
      const box = document.querySelector('[aria-label^="실험 2"]');
      const rect = s => box.querySelector(s).getBoundingClientRect();
      const buttons = [...box.querySelectorAll('button')];
      const out = [];
      if (box.querySelector('input')) out.push('슬라이더 남음');
      if (buttons.length !== 9) out.push(`버튼 ${buttons.length}개`);
      if (!box.querySelector('.people-lead').textContent.includes('색테이프를')) out.push('주제 이름 다름');
      if (rect('.people-controls').bottom > rect('#explore-exp2-bars').top) out.push('버튼이 막대 위에 없음');
      if (rect('.visual-toolbar').top < rect('#explore-cmp-badge').bottom) out.push('모양 버튼이 비교 결과보다 위에 있음');
      for (const b of buttons) {
        const r = b.getBoundingClientRect();
        if (r.width < 44 || r.height < 44) out.push(`${b.textContent} 버튼 ${Math.round(r.width)}×${Math.round(r.height)}`);
        if (b.scrollWidth > b.clientWidth) out.push(`${b.textContent} 글씨 넘침`);
        const range = document.createRange();
        range.selectNodeContents(b);
        if (b.dataset.quickDenom && new Set([...range.getClientRects()].map(c => Math.round(c.top))).size > 1) out.push(`${b.textContent} 글씨 두 줄`);
        if (r.right > box.getBoundingClientRect().right - 8) out.push(`${b.textContent} 버튼이 칸 밖으로 나감`);
      }
      if (new Set([...box.querySelectorAll('[data-quick-denom]')].map(b => Math.round(b.getBoundingClientRect().top))).size !== 1) out.push('인원 버튼이 여러 줄');
      const span = Math.round(rect('#explore-cmp-badge').bottom - box.getBoundingClientRect().top);
      if (isPhone && span > innerHeight) out.push(`비교 결과까지 ${span}px`);
      const long = document.documentElement.scrollHeight - innerHeight;
      if (document.documentElement.hasAttribute('data-board') && long > 0) out.push(`결과가 나온 칠판 스크롤 ${long}px`);
      if (document.documentElement.scrollWidth > innerWidth) out.push('가로 넘침');
      return out;
    }, width === 390);
    await context.close();
    return bad.map(b => `${width}px ${b}`);
  }))).flat();
  log('2단계 실험 2: 인원 버튼과 −/＋만 막대 바로 위에 있고 비교 결과까지 한 화면에 보임', problems.length === 0, problems.join(', '));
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
    const step = async n => { await page.waitForTimeout(650); await page.click(`[data-step-index="${n}"]`); await page.waitForTimeout(650); };
    const contrast = (...names) => page.evaluate(found => {
      const [a, b] = found.map(name => {
        const { stroke, fill } = getComputedStyle(document.querySelector(name));
        return (stroke === 'none' ? fill : stroke).match(/\d+/g).slice(0, 3).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0.05);
      });
      return Math.max(a, b) / Math.min(a, b);
    }, names);
    const look = async (where, box, count) => {
      const pictures = await page.locator(`${box} svg:has(.bar-gap)`).all();
      const lines = [];
      for (const picture of pictures) {
        await picture.scrollIntoViewIfNeeded();
        const image = (await page.screenshot()).toString('base64');
        lines.push(...await picture.evaluate(async (svg, data) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
          canvas.drawImage(bitmap, 0, 0);
          const light = (x, y) => {
            const rgb = [...canvas.getImageData(Math.floor(x * 2), Math.floor(y * 2), 1, 1).data].slice(0, 3);
            const [r, g, b] = rgb.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
          };
          return [...svg.querySelectorAll('.bar-gap')].map(line => {
            const [a, b] = [1, 2].map(n => new DOMPoint(line[`x${n}`].baseVal.value, line[`y${n}`].baseVal.value).matrixTransform(line.getScreenCTM()));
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
      await page.click('[data-action="toggle-model"]');
      await look('1단계 원', '.bar-pair', 15);
      await page.click('[data-action="toggle-model"]');
      await step(1);
      await page.click('[data-explore-tab="all"]');
      await page.click('[data-action="toggle-trap"]');
      await page.click('[data-action="toggle-overlap"]');
      const dash = await contrast('.overlap-comparison line', '.overlap-comparison .bar-track');
      if (dash < 3) bad.push(`${width}px ${colorScheme} 실험 1 빨간 점선 흐림 ${dash.toFixed(1)}`);
      await look('모아 채우기', '.whole-fill-figure', 11);
      await look('실험 4', '.fair-cut-figure', 2);
      await look('실험 6', '.trap-experiment-content', 4);
      await step(2);
      for (const poll of ['again', 'transfer']) await page.locator(`[data-pick-poll="${poll}"]`).first().click();
      await page.click('[data-action="toggle-cup"]');
      await look('3단계 컵', '.bar-pair', 27); // 1번 막대 2+11, 컵 3+11
      await step(3);
      await page.click('[data-fold-title="more"]');
      await look('다음 시간', '.bridge-figure', 8);
      const fills = [];
      for (const name of ['bar-fill', 'bar-fill-2']) fills.push(await contrast(`.bridge-figure .${name}`, '.bridge-figure .bar-track'));
      if (colorScheme === 'dark' && fills.some(v => v < 3)) bad.push(`${width}px 어두운 화면에서 칠한 칸과 빈칸이 비슷함 ${fills.map(v => v.toFixed(1))}`);
    } catch (e) { bad.push(`${width}px ${colorScheme} ${e.message.split('\n')[0]}`); }
    await page.close();
  }));
  log('그림을 나누는 선이 휴대폰·태블릿·큰 화면, 밝은·어두운 화면에서 모두 또렷하다 (막대·원·컵·실험)', bad.length === 0 && seen > 250, bad.slice(0, 4).join(' | ') || `선 ${seen}개`);
}

/** 실험 7: 판초콜릿 그림에서 12칸을 직접 셀 수 있고, 칠한 칸이 글에 적힌 4칸·3칸과 같다. 화면에 찍힌 색으로 센다. */
async function testChocolateCells(browser) {
  const bad = [];
  await Promise.all([[390, 844, 'light'], [390, 844, 'dark'], [320, 568, 'light', '?scale=large'], [1180, 820, 'light'], [1920, 1080, 'light', '', true]].map(async ([width, height, colorScheme, query = '', board]) => {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme, deviceScaleFactor: 2 });
    page.on('pageerror', e => bad.push(e.message));
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    if (board) await menuClick(page, '#board-toggle');
    for (const s of ['[data-step-index="1"]', '[data-explore-tab="life"]', '[data-action="toggle-reallife"]']) await page.click(s);
    const picture = page.locator('.reallife-item', { hasText: '12칸 판초콜릿' }).locator('svg');
    const image = (await picture.screenshot()).toString('base64');
    const seen = await page.evaluate(async ([data, view]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      canvas.drawImage(bitmap, 0, 0);
      const { width: w, height: h, data: px } = canvas.getImageData(0, 0, bitmap.width, bitmap.height);
      const rgb = name => { const e = document.querySelector(`.reallife-item .${name}`); return getComputedStyle(e).fill.match(/\d+/g).map(Number); };
      const colors = [['빈칸', rgb('bar-track')], ['1/3', rgb('bar-fill')], ['1/4', rgb('bar-fill-2')]];
      const kind = i => colors.findIndex(([, c]) => c.every((v, n) => Math.abs(v - px[i * 4 + n]) < 9));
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
        if (size > 40) cells.push({ side: (box.x + box.right) / 2 < w / 2 ? '왼쪽' : '오른쪽', name: colors[k][0], small: Math.min(box.right - box.x, box.bottom - box.y) / view });
      }
      const count = (side, name) => cells.filter(c => c.side === side && (!name || c.name === name)).length;
      return { cells: ['왼쪽', '오른쪽'].map(s => [count(s), count(s, '1/3'), count(s, '1/4')].join()).join(' | '), smallest: Math.min(...cells.map(c => c.small)) };
    }, [image, 2]);
    const text = await page.locator('.reallife-item', { hasText: '12칸 판초콜릿' }).textContent();
    if (seen.cells !== '12,4,0 | 12,0,3' || seen.smallest < 12 || !/4칸.*3칸/s.test(text)) bad.push(`${width}px ${colorScheme}: ${seen.cells}, 가장 좁은 칸 ${seen.smallest.toFixed(1)}px`);
    await page.close();
  }));
  log('실험 7: 판초콜릿 그림에서 12칸이 보이고 칠한 칸이 4칸·3칸', bad.length === 0, bad.join(' / '));
}

// 칠판의 원·컵 그림: 전보다 크고, 큰 칠판에서는 스크롤 없이 들어오며, 버튼을 덮지 않고, 누르면 눈금이 열리고, 설명이 바뀌어도 제자리에 있다
async function testBoardPictures(browser) {
  const bad = [];
  const seen = [];
  await Promise.all([[1024, 768], [1024, 1366], [1366, 768], [1920, 1080], [3840, 2160]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => bad.push(e.message));
    page.setDefaultTimeout(5000);
    const name = `${width}×${height}`;
    const look = async (where, count = 2) => {
      const r = await page.evaluate(() => {
        const shapes = [...document.querySelectorAll('.fraction-circle, .fraction-cup')].map(f => ({
          shape: f.querySelector('.bar-track, circle').getBoundingClientRect(),
          caption: f.querySelector('figcaption').getBoundingClientRect(),
        }));
        const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const controls = [...document.querySelectorAll('#step button')].filter(b => b.checkVisibility()).map(b => b.getBoundingClientRect());
        return {
          size: shapes.map(({ shape }) => Math.round(shape.height)),
          left: shapes.map(({ shape }) => Math.round(shape.left)),
          touching: shapes.filter(({ shape, caption }) => overlap(shape, caption) || controls.some(c => overlap(shape, c) || overlap(caption, c))).length,
          stacked: shapes.length > 1 && Math.abs(shapes[0].shape.top - shapes[1].shape.top) > 2,
          over: Math.max(document.documentElement.scrollHeight - innerHeight, 0),
          wide: Math.max(document.documentElement.scrollWidth - innerWidth, 0),
        };
      });
      if (width === 1920) seen.push(`${where} ${r.size[0]}px`);
      if (r.size.length !== count || r.size.some(h => h < Math.min(height, width) * 0.18) || r.touching || r.stacked || r.wide || (width >= 1920 && r.over)) bad.push(`${name} ${where} ${JSON.stringify(r)}`);
      return r.left.join();
    };
    try {
      await page.goto(`${BASE}lesson.html?topic=2`, { waitUntil: 'domcontentloaded' });
      await menuClick(page, '#board-toggle');
      await page.evaluate(() => document.fonts.ready);
      await menuClick(page, '[data-action="toggle-spoiler"]');
      await page.click('#step [data-action="toggle-model"]');
      await look('1단계 눈금 힌트');
      await page.click('[data-pick-poll="first"][data-pick-choice="A"]');
      await page.click('[data-step-index="1"]');
      await page.click('#step [data-quick-denom="8"]');
      await page.click('#step [data-action="more"]');
      const nine = await look('2단계 9명');
      await page.click('#step [data-action="more"]');
      const ten = await look('2단계 10명');
      if (nine !== ten) bad.push(`${name} 사람 수를 바꾸면 원이 움직임 ${nine} → ${ten}`);
      await page.click('[data-step-index="2"]');
      await page.click('[data-pick-poll="transfer"][data-pick-choice="A"]');
      await look('3단계 원');
      await page.click('#step [data-action="toggle-cup"]');
      await look('3단계 컵');
      await page.click('#step [data-action="toggle-model"]');
      await look('컵에서 원으로');
      await menuClick(page, '#board-toggle');
      const normal = await page.locator('.fraction-circle svg').first().evaluate(e => e.getBoundingClientRect().height);
      if (normal > 156) bad.push(`${name} 기본 화면 그림이 달라짐 ${normal}px`);
    } catch (e) {
      bad.push(`${name} ${e.message.split('\n')[0]}`);
    }
    await page.close();
  }));
  log('칠판 원·컵 그림: 크게 보이고, 큰 칠판은 스크롤 없이 들어오며, 버튼을 덮지 않음(화면 5가지)', bad.length === 0, bad.join(' / ') || seen.join(', '));
}

// 실험 5는 깃발 없이 시작하고, 학생이 두 개를 꽂은 뒤에야 크기 비교가 나온다. 첫 깃발을 꽂아도 아래가 밀리지 않는다
async function testFlagsStartEmpty(browser) {
  const bad = [];
  await Promise.all([[360, 740], [390, 844], [480, 800], [1180, 820]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => bad.push(e.message));
    const look = () => page.evaluate(() => {
      const box = document.querySelector('.flag-line-box');
      return {
        flags: box.querySelectorAll('g[data-svg-flag]').length,
        pressed: box.querySelectorAll('[data-flag-denom][aria-pressed="true"]').length,
        text: box.querySelector('figcaption').textContent,
        help: box.querySelector('#flag-line-status').textContent,
        name: box.querySelector('.flag-line-figure > svg').getAttribute('aria-label'),
        below: document.querySelector('.trap-box').getBoundingClientRect().top - box.getBoundingClientRect().top,
        done: document.querySelector('[data-explore-tab="life"]').textContent.includes('✓'),
      };
    });
    const expect = (where, ok, seen) => { if (!ok) bad.push(`${width}px ${where} ${JSON.stringify(seen)}`); };
    const isEmpty = x => x.flags === 0 && x.pressed === 0 && !x.text.includes('>') && !/\d\/\d/.test(x.text) && x.help.includes('먼저 생각해') && x.name.includes('꽂지 않은') && !x.done;
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    await page.click('[data-step-index="1"]');
    await page.click('[data-explore-tab="life"]');
    const start = await look();
    expect('처음', isEmpty(start), start);
    await page.click('[data-flag-denom="4"]');
    const one = await look();
    expect('깃발 1개', one.flags === 1 && !one.text.includes('>') && Math.abs(one.below - start.below) <= 3, one);
    await page.click('[data-flag-denom="2"]');
    const two = await look();
    expect('깃발 2개', two.flags === 2 && two.text.includes('>') && two.text.indexOf('2', two.text.indexOf(':')) < two.text.lastIndexOf('4'), two);
    await page.click('[data-action="flag-reset"]');
    const cleared = await look();
    expect('모두 빼기', isEmpty(cleared), cleared);
    await page.click('[data-action="flag-all"]');
    await pickStory(page, '[data-unit-id="M02"]');
    await page.click('[data-step-index="1"]');
    await page.click('[data-explore-tab="life"]');
    const next = await look();
    expect('다른 이야기', isEmpty(next), next);
    await page.close();
  }));
  log('실험 5: 깃발 없이 시작하고, 두 개를 꽂아야 크기 비교가 나옴', bad.length === 0, bad.join(' / '));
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

/** 2단계를 열었을 때 실험하기 전에는 답도 규칙도 보이지 않고, 인원을 바꾸면 그때 비교 결과가 나와야 한다. */
async function testExploreHidesAnswer(browser) {
  const cases = [['', 'A'], ['?topic=2', 'B'], ['?topic=3&scale=large', ''], ['?pair=5-12', 'C'], ['?pair=2-5', 'D'], ['?pair=11-12', 'A']];
  const wrong = (await Promise.all(cases.map(async ([query, choice], i) => {
    const page = await browser.newPage({ viewport: i % 2 ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
    const bad = [];
    const say = (ok, text) => { if (!ok) bad.push(text); };
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    const [small, big] = (await page.locator('[data-pick-poll="first"]').allTextContents()).slice(0, 2).map(t => Number(t.replace(/\s/g, '').match(/1\/(\d+)/)[1])).sort((x, y) => x - y);
    const look = () => page.evaluate(() => {
      const box = document.querySelector('[aria-label^="실험 2"]');
      const bare = e => e.textContent.replace(/\s/g, '');
      return {
        step: document.querySelector('#step').innerText.replace(/\s/g, ''),
        badge: bare(box.querySelector('#explore-cmp-badge')),
        people: bare(box.querySelector('#explore-denom-output')),
        on: [...box.querySelectorAll('[data-quick-denom][aria-pressed="true"]')].map(e => e.dataset.quickDenom).join(),
        found: bare(box.querySelector('#explore-discovery-2')),
        bars: [...box.querySelectorAll('.bar-pair .fraction')].map(f => f.querySelectorAll('.bar-gap').length + 1).join(),
        widths: [...box.querySelectorAll('.bar-pair .bar-fill')].map(e => Math.round(e.getBoundingClientRect().width)),
        done: document.querySelector('[data-explore-tab="core"]').textContent.includes('✓'),
      };
    });
    const hidden = (now, when) => {
      say(now.bars === `${small},${small}` && now.widths[0] === now.widths[1], `${when} 막대 ${now.bars}`);
      say(!/[<>=]|더큽니다|더작|작아지|작아집|더길|더깁/.test(now.step), `${when} 답이 보임 "${now.step.match(/.{0,14}([<>=]|더큽니다|더작|작아지|작아집|더길|더깁).{0,14}/)?.[0]}"`);
      say(now.badge === `${small}명보다많은사람이나누면한조각이커질까요,작아질까요?` && now.people === `${small}명이나눔(1/${small})`, `${when} 글 ${now.badge} ${now.people}`);
      say(now.on === ([2, 3, 5, 8, 12].includes(small) ? String(small) : '') && now.found === '' && !now.done, `${when} 버튼 ${now.on} 발견 "${now.found}" 완료 ${now.done}`);
    };
    const step = index => page.click(`button[data-step-index="${index}"]`);
    if (choice) await page.click(`[data-pick-poll="first"][data-pick-choice="${choice}"]`);
    await step(1);
    hidden(await look(), '처음');
    // 이미 켜져 있는 인원을 눌러도 바뀐 것이 없으니 답이 나오지 않는다
    if ([2, 3, 5, 8, 12].includes(small)) {
      await page.click(`[data-quick-denom="${small}"]`);
      hidden(await look(), '같은 인원');
    }
    if (bad.length) {
      await page.close();
      return bad.map(b => `${query || '첫 이야기'} ${b}`);
    }
    // 실험 3은 큰 분모 조각으로 시작한다
    const pieces = async when => {
      await page.click('[data-explore-tab="concept"]');
      say((await page.locator('[data-action="fill-piece-add"]').textContent()).replace(/\s/g, '') === `1/${big}추가`, `${when} 실험 3의 조각`);
      await page.click('[data-explore-tab="core"]');
    };
    await pieces('처음');
    for (let d = small; d < big; d++) {
      await page.click('[data-action="more"]');
      const now = await look();
      say(now.badge === `크기비교:1/${small}>1/${d + 1}(${small}등분한조각이${d + 1}등분한조각보다더큽니다)` && now.bars === `${small},${d + 1}` && now.widths[0] > now.widths[1] && now.found.includes('발견2') && now.done, `${d + 1}명 ${now.badge} ${now.bars}`);
    }
    // 다른 단계에 다녀와도 바꾼 인원이 그대로이고, 되돌리면 같다고 나온다
    await step(2);
    await step(1);
    say((await look()).bars === `${small},${big}`, '다녀온 뒤 막대');
    for (let d = big; d > small; d--) await page.click('[data-action="less"]');
    say((await look()).badge === `크기비교:1/${small}=1/${small}(두조각의크기가같습니다)`, '되돌린 뒤 비교');
    if (small > 2) {
      await page.click('[data-action="less"]');
      say((await look()).badge === `크기비교:1/${small}<1/${small - 1}(${small - 1}등분한조각이${small}등분한조각보다더큽니다)`, '줄인 뒤 비교');
    }
    await step(3);
    await page.click('[data-action="restart"]');
    await step(1);
    hidden(await look(), '다시 하기 뒤');
    await pieces('다시 하기 뒤');
    await page.close();
    return bad.map(b => `${query || '첫 이야기'} ${b}`);
  }))).flat();
  log('2단계: 실험하기 전에는 답과 규칙이 보이지 않고, 인원을 바꾸면 비교 결과가 나옴', wrong.length === 0, wrong.slice(0, 5).join(' / '));
}

// 4단계는 성장 카드·규칙·스탬프 한 줄만 펼쳐 두고, 편지와 다음 차시는 접어 두어야 한다
async function testResultFold(browser) {
  const cases = [[320, 720, 'large'], [390, 844, ''], [820, 1180, ''], [1920, 1080, 'board']];
  const problems = (await Promise.all(cases.map(async ([width, height, mode]) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto(think(mode === 'large' ? '?scale=large' : ''), { waitUntil: 'domcontentloaded' });
    if (mode === 'board') await menuClick(page, '#board-toggle');
    await page.click('button[data-step-index="2"]');
    await page.click('button[data-pick-poll="again"][data-pick-choice="A"]');
    await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
    await page.click('button[data-step-index="3"]');
    const bad = [];
    const shown = s => page.locator(s).isVisible();
    if (await shown('.friend-letter-card') || await shown('.bridge-mission-card')) bad.push('처음부터 펼쳐짐');
    if (!await shown('.notebook-summary-card') || !await shown('.stamp-tour-board')) bad.push('규칙이나 스탬프가 안 보임');
    for (const when of ['처음', '규칙을 고른 뒤']) {
      if (when !== '처음') await page.click('button[data-rule-choice="smaller"]');
      const size = await page.evaluate(() => ({ long: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth }));
      if (width >= 820 && size.long > 0) bad.push(`${when} 스크롤 ${size.long}px`);
      if (size.wide > 0) bad.push(`${when} 가로 넘침 ${size.wide}px`);
    }
    // 키보드로 펼치고, 답을 골라 다시 그려도 펼친 채로 있어야 한다
    await page.locator('[data-fold-title="more"]').focus();
    await page.keyboard.press('Enter');
    if (!await shown('.friend-letter-card') || !await shown('.bridge-mission-card')) bad.push('펼쳐지지 않음');
    else {
      await page.click('button[data-letter-choice="wrong"]');
      if (!await shown('#letter-reply')) bad.push('답을 고르면 도로 접힘');
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) bad.push('펼친 뒤 가로 넘침');
      await page.click('[data-fold-title="more"]');
      if (await shown('.friend-letter-card')) bad.push('다시 접히지 않음');
    }
    await context.close();
    return bad.map(b => `${width}px ${b}`);
  }))).flat();
  log('4단계: 편지와 다음 차시는 접어 두고, 태블릿과 수업 화면은 한 화면에 들어옴', problems.length === 0, problems.join(', '));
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
    await click('button[data-step-index="1"]');
    await check('2단계', true);
    await click('[data-explore-tab="all"]');
    for (const a of ['toggle-overlap', 'more', 'fill-piece-full', 'toggle-trap', 'toggle-reallife', 'flag-all']) await click(`button[data-action="${a}"]`);
    await check('2단계 실험 뒤');
    await click('button[data-step-index="2"]');
    await click('[data-pick-poll="again"][data-pick-choice="B"]');
    await click('[data-pick-poll="transfer"][data-pick-choice="A"]');
    await check('3단계 틀림', true);
    await click('[data-pick-poll="again"][data-pick-choice="A"]');
    await click('[data-pick-poll="transfer"][data-pick-choice="B"]');
    await click('button[data-action="toggle-numberline"]');
    await check('3단계 수직선', true);
    await click('[data-fold-title="games"]');
    await check('3단계 게임');
    await click('button[data-step-index="3"]');
    await click('[data-rule-choice="smaller"]');
    await check('4단계', true);
    await click('[data-fold-title="more"]');
    await click('[data-letter-choice="correct"]');
    await click('[data-bridge-pick="right"]');
    await check('4단계 펼침');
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
  log('세로 분수: 모든 단계에서 위아래로 쌓고 서로 닿지 않음, 칠판 한 화면 유지', bad.length === 0 && results.every(r => r.count > 100), `${results.map(r => r.count).join('/')}개 확인${bad.length ? `, 문제 ${bad.length}개: ${bad.slice(0, 12).join(', ')}` : ''}`);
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
    const open = () => page.evaluate(() => document.querySelectorAll('details:not(.menu)').forEach(d => { d.open = true; }));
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
    await click('button[data-step-index="1"]');
    await click('[data-explore-tab="all"]');
    for (const a of ['toggle-overlap', 'more', 'toggle-trap', 'toggle-reallife', 'flag-all']) await click(`button[data-action="${a}"]`);
    await scan('2단계');
    await click('button[data-step-index="2"]');
    await click('[data-pick-poll="again"][data-pick-choice="A"]');
    await click('[data-pick-poll="transfer"][data-pick-choice="B"]');
    await open();
    await click('#duel-battle-toggle');
    await scan('3단계');
    await click('button[data-step-index="3"]');
    await open();
    await click('[data-rule-choice="bigger"]');
    await scan('4단계');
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
  const hard = ['브릿지', '마스터', '차시', '퍼펙트', '콤보', '랜덤', '라운드', '등분할', '불공평', '진분수', ' vs ', '비슷해요', '🥖'];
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
  await click('button[data-step-index="1"]');
  await click('[data-explore-tab="all"]');
  await scan('2단계');
  for (const a of ['toggle-overlap', 'more', 'toggle-fair-cut', 'toggle-trap', 'toggle-reallife']) await click(`button[data-action="${a}"]`);
  await scan('2단계 실험 뒤');
  await click('button[data-step-index="2"]');
  await click('[data-pick-poll="again"][data-pick-choice="A"]');
  await click('[data-pick-poll="transfer"][data-pick-choice="B"]');
  await click('[data-conf-poll="again"][data-conf-level="high"]');
  await click('[data-fold-title="games"]');
  await scan('3단계');
  for (const [round, pick] of [[0, 'right'], [1, 'left'], [2, 'right']]) await click(`[data-duel-round="${round}"][data-duel-pick="${pick}"]`);
  await scan('3단계 게임 뒤');
  await click('button[data-step-index="3"]');
  await click('[data-fold-title="more"]');
  await click('[data-bridge-pick="right"]');
  await scan('4단계');
  const report = await page.locator('#metacog-summary').textContent();
  const same = report.includes('조금 자신 있어요') && report.includes('확신해요!');
  log('학생 화면: 어려운 말이 없고, 확신 온도는 고른 말 그대로 4단계에 나옴', found.size === 0 && chars > 3000 && same, [...found].join(', ') || report.trim());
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
  await page.click('button[data-step-index="2"]');
  await fill('again', { A: 20, B: 3, C: 1, D: 0 });
  await fill('transfer', { A: 2, B: 22, C: 0, D: 1 });
  const step3 = await look();
  log('거수 투표 3단계: 정답을 알려 주지 않고 인원만 표시', !step3.answer && new Set(step3.colors).size === 1 && step3.colors.length === 8
    && step3.status[0] === '집계 완료: 합계 24/25명 · 미응답 1명' && await page.locator('#poll-before-after-chart').count() === 0, JSON.stringify(step3));
  await page.click('button[data-step-index="3"]');
  const report = (await page.locator('.solo-report-card').innerText()).replace(/\s+/g, ' ');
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
      await page.click(`button[data-step-index="${poll === 'first' ? 0 : 2}"]`);
      await openTools(page);
      if (n) await fill(poll, counts, n);
      if (tap) for (const delta of [1, -1]) await page.click(`[data-vote-poll="${poll}"][data-vote-choice="B"][data-vote-delta="${delta}"]`);
    }
    await page.click('button[data-step-index="3"]');
    const text = async selector => (await page.locator(selector).allTextContents()).join('').replace(/\s+/g, ' ').trim();
    const seen = [await text('.solo-report-card .comparison'), await text('#poll-before-after-chart'), await text('.stamp-tour-board h3')];
    if ([line, chart].some((want, i) => want ? !want.test(seen[i]) : seen[i] !== '')) wrong.push(`${name}: ${seen.join(' | ')}`);
    if (name !== '되돌린 0') continue;
    await page.click('button[data-action="restart"]');
    if (await page.locator('#ys-ask-dialog').count() || !seen[2].includes('0 / 3')) wrong.push(`${name}: 기록이 없는데 묻거나 스탬프를 줌`);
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
  await goto(2);
  await page.click('button[data-pick-poll="again"][data-pick-choice="A"]');
  await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
  await goto(3);
  await page.click('button[data-action="restart"]');
  const again = { asked: await ask.count(), title: await title(), picked: await page.locator('[data-pick-poll="first"][aria-pressed="true"]').count() };
  await goto(3);
  again.stamp = await page.locator('.stamp-tour-board h3').textContent();
  log('다시 하기: 묻지 않고 답만 비우며, 받은 분수와 스탬프는 그대로', again.asked === 0 && again.title.includes('1/8과 1/3') && again.picked === 0 && again.stamp.includes('1 / 3'), JSON.stringify(again));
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
    else await goto(step);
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
  await page.click('[data-step-index="2"]');
  await page.click('[data-pick-poll="again"][data-pick-choice="A"]');
  await page.click('[data-pick-poll="transfer"][data-pick-choice="B"]');
  await page.click('[data-step-index="3"]');
  await page.click('[data-action="home"]');
  const stamp = await page.locator('.story-tile .unit-stamp-tag').first().evaluate(e => getComputedStyle(e).color);
  say(stamp === 'rgb(21, 24, 30)', `어두운 화면의 완료 표시 ${stamp}`);
  await page.close();
  log('1단계와 메뉴: 두 번 눌러도 답이 안 바뀌고, 연 것이 보이고, 글씨를 키워도 분수가 작아지거나 겹치지 않음(화면 5가지)', bad.length === 0, bad.join(' / '));
}
async function testDoubleTap(browser) {
  const bad = [];
  let tried = 0;
  await Promise.all([[1180, 820, true], [1280, 720, false], [390, 844, true]].map(async ([width, height, hasTouch]) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // 누른 자국이 하나라도 남으면 다른 화면이 된다
    const state = () => page.evaluate(() => [document.querySelector('.step-pill.current')?.dataset.stepIndex ?? '첫 화면', document.querySelector('.story-badge')?.textContent,
      ...[...document.querySelectorAll('#step [aria-pressed="true"]')].map(e => e.textContent.trim()), document.querySelector('#explore-denom-output')?.textContent, document.querySelectorAll('dialog[open]').length, document.activeElement?.localName].join('|'));
    // 사람이 누르듯 조금씩 밀리며 이어서 누른다. 횟수(detail)는 늘 1로 둔다: 아이패드와 터치를 마우스로 보내는 칠판이 그렇다
    const press = async (x, y, times, gap = 0) => {
      for (let i = 0; i < times; i++) {
        if (i) await page.waitForTimeout(gap);
        if (hasTouch) await page.touchscreen.tap(x + i * 6, y);
        else await page.mouse.click(x + i * 6, y);
      }
    };
    const center = async selector => {
      const el = page.locator(selector);
      await el.scrollIntoViewIfNeeded();
      const box = await el.boundingBox();
      if (!hasTouch) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    for (const step of [-1, 0, 1, 2]) { // -1은 첫 화면: 이야기 카드를 두 번 눌러도 갈림길의 답이 골라지지 않아야 한다
      const seen = [];
      for (const [times, gap] of [[1, 0], [2, 0], [2, 250], [3, 330]]) {
        await page.goto(step < 0 ? `${BASE}lesson.html` : think(), { waitUntil: 'domcontentloaded' });
        if (step >= 0) await page.click(`button[data-step-index="${step}"]`);
        if (step === 0) await page.click('[data-pick-choice="A"]');
        await page.mouse.move(0, 0);
        await page.waitForTimeout(620);
        await press(...await center(step < 0 ? '[data-unit-id="M02"]' : 'button[data-action="next"]'), times, gap);
        await page.waitForTimeout(60);
        seen.push(await state());
      }
      tried++;
      if (!seen[0].startsWith(String(step + 1)) || seen.some(s => s !== seen[0])) bad.push(`${width} ${step + 1}단계: ${JSON.stringify(seen)}`);
    }
    // 잠깐 쉬었다가 누르면 바로 다음으로 가고, 같은 화면 안의 빠른 누름(＋1)은 모두 센다
    await page.waitForTimeout(650);
    await page.click('button[data-step-index="0"]');
    await openTools(page);
    await press(...await center('button[data-vote-choice="A"][data-vote-delta="1"]'), 3, 60);
    const votes = await page.locator('input[data-count-poll="first"][data-count="A"]').inputValue();
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(650);
      await press(...await center('button[data-action="next"]'), 1);
    }
    const steps = await page.locator('.step-pill.current').getAttribute('data-step-index');
    if (votes !== '3' || steps !== '2' || errors.length) bad.push(`${width} ＋1 ${votes}, 천천히 두 번 ${steps}, ${errors.join()}`);
    await context.close();
  }));
  log("'다음'을 톡톡 두세 번 눌러도 한 단계만 이동하고, 빠른 ＋1과 천천히 누르기는 그대로", tried === 12 && bad.length === 0, bad.join(' / '));
}

// 맞은 답과 다시 볼 답은 색과 모양이 모두 달라야 한다 (색만 다르면 구별하기 어려운 학생이 있다)
async function testAnswerLook(browser) {
  const bad = [];
  let boxes = 0;
  for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, colorScheme });
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    const look = selector => page.locator(selector).evaluate(el => {
      const [r, s, e] = [getComputedStyle(el), getComputedStyle(el, '::before').content, getComputedStyle(el, '::after').content];
      const rgb = c => (c.match(/[\d.]+/g) ?? []).map(Number);
      const lum = c => rgb(c).slice(0, 3).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      let bg = el;
      while (rgb(getComputedStyle(bg).backgroundColor)[3] === 0) bg = bg.parentElement;
      const [a, b] = [lum(r.color), lum(getComputedStyle(bg).backgroundColor)].sort((x, y) => y - x);
      return { line: r.borderTopStyle, mark: `${s}${e}`.includes('✓'), bg: r.backgroundColor, ratio: (a + 0.05) / (b + 0.05) };
    });
    const pair = async (name, right, wrong) => {
      boxes++;
      const [r, w] = [await look(right), await look(wrong)];
      const ok = r.mark && !w.mark && r.line === 'solid' && w.line === 'dashed' && r.bg !== w.bg && r.ratio >= 4.5 && w.ratio >= 4.5;
      if (!ok) bad.push(`${colorScheme} ${name}: ${JSON.stringify([r, w])}`);
    };
    await page.click('button[data-pick-poll="first"][data-pick-choice="A"]');
    const first = await look('button[data-pick-poll="first"][aria-pressed="true"]');
    if (first.mark || first.line !== 'solid') bad.push(`${colorScheme} 1단계에서 정답 표시: ${JSON.stringify(first)}`);
    await page.click('button[data-step-index="2"]');
    await page.click('button[data-pick-poll="transfer"][data-pick-choice="B"]');
    for (const wrong of ['B', 'C', 'D']) {
      await page.click(`button[data-pick-poll="again"][data-pick-choice="${wrong}"]`);
      await pair(`3단계 ${wrong} 버튼`, 'button[data-pick-poll="transfer"][aria-pressed="true"]', 'button[data-pick-poll="again"][aria-pressed="true"]');
      await pair(`3단계 ${wrong} 설명`, '.feedback-correct', '.feedback-hint');
    }
    await page.click('[data-fold-title="games"]');
    await page.click('[data-duel-round="0"][data-duel-pick="right"]');
    await page.click('[data-duel-round="1"][data-duel-pick="right"]');
    await pair('번개 게임', '[data-duel-round="0"][aria-pressed="true"]', '[data-duel-round="1"][aria-pressed="true"]');
    await page.click('[data-mystery-denom="5"]');
    const good = [await look('[data-mystery-denom="5"]'), await look('#mystery-status')];
    await page.locator('[data-mystery-denom]').last().click();
    const off = [await look('[data-mystery-denom][aria-pressed="true"]'), await look('#mystery-status')];
    if (!good.every(g => g.mark && g.line === 'solid') || !off.every(o => !o.mark && o.line === 'dashed')) bad.push(`${colorScheme} 숨은 분모: ${JSON.stringify([good, off])}`);
    await page.click('button[data-step-index="3"]');
    await page.click('[data-fold-title="more"]');
    await page.click('button[data-letter-choice="wrong"]');
    await page.click('button[data-rule-choice="smaller"]');
    await pair('4단계 버튼', 'button[data-rule-choice="smaller"]', 'button[data-letter-choice="wrong"]');
    await pair('4단계 설명', '.notebook-summary-card .feedback-correct', '#letter-reply');
    await page.close();
  }
  log('맞은 답은 채운 색과 ✓, 다시 볼 답은 점선 (밝은·어두운 화면, 1단계는 표시 없음)', boxes === 18 && bad.length === 0, bad.join(' / '));

  // 좁은 화면의 큰글씨에서도 ✓가 붙으면서 작은 버튼이 커지거나 다음 줄로 밀리지 않아야 한다
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await page.goto(`${BASE}lesson.html?topic=1&scale=large`, { waitUntil: 'domcontentloaded' });
  const jumps = [];
  for (const [step, fold, selectors] of [[2, 'games', ['[data-duel-round="0"][data-duel-pick="right"]', '[data-mystery-denom="4"]']], [3, 'more', ['[data-letter-choice="correct"]', '[data-bridge-pick="right"]']]]) {
    await page.click(`button[data-step-index="${step}"]`);
    await page.click(`[data-fold-title="${fold}"]`);
    for (const selector of selectors) {
      const row = () => page.locator(selector).evaluate(el => [...el.parentElement.children].map(e => { const [r, p] = [e.getBoundingClientRect(), el.parentElement.getBoundingClientRect()]; return [r.x - p.x, r.y - p.y, r.width, r.height].map(Math.round).join(); }).join(' '));
      const before = await row();
      await page.click(selector);
      if (await row() !== before) jumps.push(`${selector}: ${before} → ${await row()}`);
    }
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
  const [next, prev, home, pick] = ['button[data-action="next"]', 'button[data-action="back"]', '[data-action="home"]', '[data-pick-choice="A"]'];
  // [이름, 순서대로 할 일, 그때마다 있어야 할 단계]. ㅇ은 첫 화면, x는 앱 밖이다. QR로 1단계부터 열어도 '뒤로'는 첫 화면을 거친다.
  const cases = [
    ['차례로 간 뒤', [pick, next, next, next, '뒤로', '뒤로', '뒤로', '뒤로', '뒤로'], '1234321ㅇx'],
    ['한 번에 4단계로 간 뒤', [tab(3), '뒤로', '뒤로', '뒤로', '뒤로', '뒤로'], '4321ㅇx'],
    ['이전 단계 버튼과 섞어서', [tab(1), next, prev, next, prev, '뒤로', '뒤로', '뒤로'], '232321ㅇx'],
    ['앞으로 가기', [tab(2), '뒤로', '앞으로', '뒤로', '뒤로', '앞으로', '뒤로', '뒤로', '뒤로'], '3232121ㅇx'],
    ['키보드', ['PageDown', 'Alt+ArrowRight', 'PageUp', 'PageDown', '뒤로', '뒤로', '뒤로', '뒤로'], '232321ㅇx'],
    ['다시 하기', [tab(3), 'button[data-action="restart"]', tab(1), '뒤로', '뒤로', '뒤로'], '4121ㅇx'],
    ['다음 이야기', [tab(3), 'button[data-action="next-unit"]', '뒤로', '뒤로'], '41ㅇx'],
    ['첫 화면으로 가서 다른 이야기', [tab(2), home, '[data-unit-id="M03"]', '뒤로', '뒤로'], '3ㅇ1ㅇx'],
    ['새로고침', [tab(2), '새로고침', tab(1), '뒤로', '뒤로', '뒤로'], '3121ㅇx'],
    ['새로고침하고 바로', [tab(2), '새로고침', '뒤로', '뒤로'], '31ㅇx'],
    ['기록을 옮기는 사이에 또 누르기', [[tab(3), tab(0), tab(2)], '뒤로', '뒤로', '뒤로', '뒤로'], '321ㅇx'],
    ['첫 화면부터 연 뒤', ['[data-unit-id="M02"]', tab(1), '뒤로', '뒤로', '앞으로', '뒤로', '뒤로'], '121ㅇ1ㅇx', ''],
  ];
  const wrong = (await Promise.all(cases.map(async ([name, acts, want, query = '?topic=2'], i) => {
    const page = await browser.newPage({ viewport: i % 2 ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => void d.accept());
    await page.goto(`${BASE}manifest.webmanifest`);
    await page.goto(`${BASE}lesson.html${query}`, { waitUntil: 'load' });
    const step = () => page.evaluate(() => {
      const on = document.querySelector('[data-step-index][aria-current="step"]');
      return on ? String(Number(on.dataset.stepIndex) + 1) : document.querySelector('.start-page') ? 'ㅇ' : 'x';
    }).catch(() => '?');
    let got = '';
    for (const [n, act] of acts.entries()) {
      if (act === '뒤로') await page.goBack();
      else if (act === '앞으로') await page.goForward();
      else if (act === '새로고침') await page.reload({ waitUntil: 'load' });
      else if (Array.isArray(act)) await page.evaluate(all => { for (const s of all) document.querySelector(s).click(); }, act);
      else if (/^(Page|Alt)/.test(act)) await page.keyboard.press(act);
      else await page.locator(act).first().evaluate(e => e.click());
      for (let t = 0; t < 40 && await step() !== want[n]; t++) await page.waitForTimeout(25);
      await page.waitForTimeout(60); // 기록을 옮기는 일은 화면이 바뀐 바로 뒤에 끝난다
      got += await step();
    }
    await page.close();
    return got === want && errors.length === 0 ? '' : `${name}: ${got} (바른 순서 ${want}) ${errors.join()}`;
  }))).filter(Boolean);
  log("기기의 '뒤로'는 앞 화면으로 가고 첫 화면에서만 앱을 나감", wrong.length === 0, wrong.join(' / '));

  // 뒤로 가도 고른 답과 거수 기록은 그대로이고, 열어 둔 창은 닫힌다. 기록에는 단계 번호만, 주소는 그대로.
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${BASE}lesson.html?topic=2`, { waitUntil: 'load' });
  await page.click('[data-pick-poll="first"][data-pick-choice="A"]');
  await openTools(page);
  await page.click('[data-vote-poll="first"][data-vote-choice="B"][data-vote-delta="1"]');
  await page.click(tab(2));
  await page.click('[data-pick-poll="again"][data-pick-choice="C"]');
  await page.click(tab(3));
  await page.click('button[data-action="restart"]');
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
  kept.push((third.on === 'againC' && third.asking === 0 && third.focus === 'H2' && third.note === '{"thinking-step":3}' && third.query === '?topic=2') || `3단계 ${JSON.stringify(third)}`);
  await page.goBack();
  await page.goBack();
  const first = await look();
  kept.push((first.on === 'firstA' && first.count === '1' && first.note === '{"thinking-step":1}' && first.query === '?topic=2' && first.saved === '') || `1단계 ${JSON.stringify(first)}`);
  await page.goBack();
  await page.click('[data-unit-id="M02"]');
  const again = await look();
  kept.push((again.on === 'firstA' && again.count === '1') || `첫 화면에 다녀온 뒤 ${JSON.stringify(again)}`);
  await page.close();
  const lost = kept.filter(k => k !== true);
  log("기기의 '뒤로'로 가도 고른 답과 거수 기록이 그대로이고 묻는 창은 닫힘", lost.length === 0, lost.join(' / '));

  // 인터넷이 느려 글꼴이 아직 안 왔을 때: 화면은 이미 쓸 수 있으므로 '뒤로'도 앞 단계로 가야 한다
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
  log("화면이 다 열리기 전에도 기기의 '뒤로'가 앞 단계로 감", early.join(' ') === 'interactive,2,3 interactive,1,2 complete,1,2', early.join(' '));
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
    const click = selector => page.click(selector);
    // 이 문제의 제목·막대·보기·거수 칸이 적은 분모 순서
    const orders = (poll, title) => page.evaluate(([poll, title]) => {
      const box = poll === 'first' ? document.querySelector('.think-page') : document.querySelector(title).closest('section');
      const nums = text => [...text.replace(/\s/g, '').matchAll(/1\/(\d+)/g)].map(m => m[1]);
      const texts = selector => [...document.querySelectorAll(selector)].map(e => e.textContent).join(' ');
      return {
        제목: nums(document.querySelector(title).textContent).join(),
        막대: [...box.querySelectorAll('.bar-pair .fraction')].map(e => nums(e.querySelector('figcaption').textContent)[0]).join(),
        보기: nums(texts(`[data-pick-poll="${poll}"]`)).join(),
        거수: nums([...document.querySelectorAll(`[data-poll-details="${poll}"] .poll-counter-card label`)].map(e => e.textContent).join(' ')).join(),
        그래프: nums(texts(`[data-chart-poll="${poll}"] .poll-bar-label`)).join(),
      };
    }, [poll, title]);
    const answer = async (poll, title) => {
      const before = await orders(poll, title);
      const order = before.보기.split(',').map(Number);
      const rightLetter = order[0] < order[1] ? 'A' : 'B';
      asked.push(`${rightLetter}:${order}`);
      const pick = `[data-pick-poll="${poll}"][data-pick-choice="${wrongWay ? (rightLetter === 'A' ? 'B' : 'A') : rightLetter}"]`;
      // 1단계 보기에는 분수와 사람 수가 적혀 있고, 뒤 단계에서는 '1/3이 더 크다'로 보여 준다
      const said = (await page.locator(pick).textContent()).replace(/\s/g, '');
      picked.push(poll === 'first' ? `1/${order[rightLetter === 'A' === wrongWay ? 1 : 0]}이더크다` : said.slice(2));
      await click(pick);
      for (const [name, seen] of [...Object.entries(before), ...Object.entries(await orders(poll, title))]) {
        say(seen === String(order) || (name === '막대' && seen === '' && (poll === 'again' || (poll === 'first' && !boardMode))), `${poll} ${name} ${seen}≠${order}`);
      }
      // 예시 인원은 3단계에서 정답 쪽이 80%이다
      await openTools(page);
      await click(`[data-action="fill-sample"][data-target-poll="${poll}"]`);
      return { rightLetter, right: Math.min(...order), box: poll === 'first' ? null : page.locator(title).locator('xpath=ancestor::section[1]') };
    };
    await page.goto(think(query), { waitUntil: 'domcontentloaded' });
    if (boardMode) await menuClick(page, '#board-toggle');
    await openTools(page);
    if (boardMode) await menuClick(page, '[data-action="toggle-spoiler"]'); // 눈금 힌트 막대의 순서도 본다
    await answer('first', '#step h2');
    // '처음 생각'으로 다시 보여 주는 글은 누른 버튼의 글과 같아야 한다
    const recalls = async (...selectors) => {
      for (const selector of selectors) {
        const text = (await page.locator(selector).first().textContent()).replace(/\s/g, '');
        say(text.includes(picked[0]), `처음 고른 답 "${picked[0]}"이 "${text}"로 나옴`);
      }
    };
    await click('button[data-step-index="1"]');
    await recalls('#step p:has(.hypothesis-sub)');
    const mission = await page.locator('.exp-link').evaluateAll(links => links.map(e => e.dataset.gotoExp).join());
    say(mission.startsWith(wrongWay ? '1,3' : '2,5'), `맞춤 미션 ${mission}`);
    await click('button[data-step-index="2"]');
    await recalls('.first-memory-tag');
    const results = [];
    for (const [poll, title] of [['again', '#again-title'], ['transfer', '#transfer-title']]) {
      const { rightLetter, right, box } = await answer(poll, title);
      const text = (await box.locator('.answer').first().textContent()).replace(/\s/g, '');
      say(wrongWay ? text.includes(`1/${right}(${rightLetter}번)이더큽니다`) : text.startsWith(`정답이에요!덜나눈1/${right}이`), `${poll} 풀이 "${text}"`);
      say(await box.locator('.choice-correct').count() === (wrongWay ? 0 : 1), `${poll} 맞음 표시`);
      results.push([rightLetter, right]);
    }
    await click('button[data-step-index="3"]');
    say(await page.locator('.journey-correct').count() === (wrongWay ? 0 : 2) && await page.locator('.journey-review').count() === (wrongWay ? 2 : 0), '4단계 표시');
    const labels = (await page.locator('.journey-label').allTextContents()).map(t => t.replace(/\s/g, '').match(/1\/(\d+)과1\/(\d+)/)?.slice(1).join());
    say(labels.join('|') === [asked[0], asked[1], asked[2]].map(a => a.split(':')[1]).join('|'), `4단계 문제 이름 ${labels}`);
    const shown = (await page.locator('.journey-step > strong').allTextContents()).map(t => t.replace(/[\s✓]/g, ''));
    say(String(shown) === String(picked), `4단계 고른 답 ${shown}≠${picked}`);
    const summary = (await page.locator('.comparison').first().textContent()).replace(/\s/g, '');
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

/** 3단계 1번도 답을 고르면 비교 막대를 보여 준다. 보기 버튼은 제자리에 있고, 2번에서 모양을 바꿔도 그대로여야 한다. */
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
    await page.click('button[data-step-index="2"]');
    const look = () => page.evaluate(() => {
      const box = document.querySelector('#again-title').closest('section');
      const rect = e => e.getBoundingClientRect();
      const inside = rect(box);
      return {
        asked: document.querySelector('#again-title').textContent.match(/\d+/g).slice(-4).join(),
        buttons: [...box.querySelectorAll('.solo-choice-btn')].map(e => rect(e).top + scrollY),
        bars: [...box.querySelectorAll('.fraction')].map(f => {
          const [svg, fill, text] = [f.querySelector('svg'), f.querySelector('.bar-fill'), f.querySelector('figcaption')].map(e => e && rect(e));
          const apart = text.left >= svg.right || text.top >= fill.bottom;
          return { pieces: f.querySelectorAll('.bar-gap').length + 1, left: Math.round(fill.left), whole: Math.round(svg.width), part: fill.width / svg.width, ok: apart && svg.right <= inside.right && text.right <= inside.right };
        }),
        // 위에서부터 설명 글 → 막대 → 확신 버튼, 위아래 분수도 서로 떨어져 있어야 한다
        rows: [box.querySelector('.answer'), ...box.querySelectorAll('.again-visual .fraction svg'), box.querySelector('.confidence-btns')].filter(Boolean).map(rect).every((r, i, all) => i === 0 || all[i - 1].bottom <= r.top + 1),
        fracs: [...box.querySelectorAll('.again-visual .frac'), box.querySelector('.confidence-btns')].filter(Boolean).map(rect).every((r, i, all) => i === 0 || all[i - 1].bottom <= r.top + 0.5),
        conf: rect(box.querySelector('.confidence-btns')).bottom + scrollY,
        wide: document.documentElement.scrollWidth - innerWidth,
      };
    });
    const before = await look();
    if (before.bars.length) bad.push('고르기 전에 그림이 보임');
    await page.click(`[data-pick-poll="again"][data-pick-choice="${choice}"]`);
    const after = await look();
    const [a, b] = after.bars;
    if (after.bars.length !== 2) bad.push(`막대 ${after.bars.length}개`);
    else {
      if (`1,${a.pieces},1,${b.pieces}` !== after.asked) bad.push('문제와 다른 분수');
      if (a.left !== b.left || a.whole !== b.whole) bad.push('막대의 왼쪽 끝이나 전체 길이가 다름');
      if (Math.abs(a.part * a.pieces - 1) > 0.02 || Math.abs(b.part * b.pieces - 1) > 0.02) bad.push('조각 길이');
      if (!a.ok || !b.ok) bad.push('설명이 막대와 겹치거나 칸 밖으로 나감');
    }
    // 고른 버튼의 테두리가 굵어지는 만큼(1~2px)은 괜찮다
    if (after.buttons.some((top, i) => Math.abs(top - before.buttons[i]) > 2)) bad.push('보기 버튼이 움직임');
    if (!after.rows) bad.push('설명 글·막대·확신 버튼 순서');
    if (!after.fracs) bad.push('위아래 분수나 확신 버튼이 겹침');
    if (after.wide > 0) bad.push(`가로 넘침 ${after.wide}px`);
    if (board && after.conf > height) bad.push('확신 버튼이 화면 밖');
    await page.click('[data-pick-poll="transfer"][data-pick-choice="B"]');
    await page.click('button[data-action="toggle-cup"]');
    if (JSON.stringify((await look()).bars) !== JSON.stringify(after.bars)) bad.push('2번 모양을 바꾸면 1번 그림이 달라짐');
    await page.close();
    return bad.length ? `${width}px ${query || '초코바'} ${choice}: ${bad.join(', ')} ${JSON.stringify(after.bars)}` : '';
  }))).filter(Boolean);
  log('3단계 1번: 답을 고르면 두 분수의 비교 막대가 나오고 보기 버튼은 제자리', wrong.length === 0, wrong.join(' / '));
}

/** 한 줄로 놓이는 좁은 창에서 숫자 키로 답을 바꿔도 고르던 버튼이 화면에서 밀려나지 않아야 한다. */
async function testKeyboardStaysPut(browser) {
  const moved = await Promise.all([[640, 720], [390, 844]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    await page.click('button[data-step-index="2"]');
    await page.click('[data-pick-poll="again"][data-pick-choice="B"]');
    await page.click('[data-fold-title="games"]');
    await page.locator('[data-pick-poll="transfer"][data-pick-choice="A"]').focus();
    const tops = [];
    for (const key of ['1', '2', '3', '4', '1', '2']) {
      await page.keyboard.press(key);
      tops.push(await page.evaluate(() => Math.round(document.activeElement.getBoundingClientRect().top)));
    }
    await page.close();
    return { width, tops, ok: tops.every(top => Math.abs(top - tops[0]) <= 2) };
  }));
  log('키보드로 답을 바꿔도 고르던 버튼이 화면에서 밀리지 않음', moved.every(m => m.ok), JSON.stringify(moved));
}

/** 4단계는 3단계에서 틀린 문제를 칭찬으로 덮지 않고, 어느 문제인지 알려 주고 그 문제로 돌려보내야 한다. */
async function testResultReview(browser) {
  // [처음 문제, 응용 문제, 안내 글, 색종이, 점선으로 두른 칸, 돌아갈 문제, 스탬프]
  const cases = [
    ['A', 'B', /^최고예요!/, 1, '', '', 1],
    ['A', 'A', /^한 문제를 맞혔어요!.*한 번 더/, 0, '응용 문제', 'transfer', 1],
    ['B', 'B', /^한 문제를 맞혔어요!.*한 번 더/, 0, '실험 후', 'again', 1],
    ['C', 'A', /^끝까지 실험하고 답했어요!.*한 번 더/, 0, '실험 후,응용 문제', 'again', 1],
    ['A', 'D', /^한 문제를 맞혔어요!.*한 번 더/, 0, '응용 문제', 'transfer', 1],
    ['A', '', /답하지 않은 문제가 있어요/, 0, '', 'transfer', 0],
    ['', 'A', /답하지 않은 문제가 있어요/, 0, '응용 문제', 'again', 0],
    ['B', '', /답하지 않은 문제가 있어요/, 0, '실험 후', 'again', 0],
  ];
  const wrong = (await Promise.all(cases.map(async ([again, transfer, message, confetti, marked, back, stamp], i) => {
    const page = await browser.newPage({ viewport: i % 2 ? { width: 390, height: 844 } : { width: 1180, height: 820 } });
    const bad = [];
    await page.goto(`${BASE}lesson.html?topic=1`, { waitUntil: 'domcontentloaded' });
    await page.click('button[data-step-index="2"]');
    if (again) await page.click(`[data-pick-poll="again"][data-pick-choice="${again}"]`);
    if (transfer) await page.click(`[data-pick-poll="transfer"][data-pick-choice="${transfer}"]`);
    await page.click('button[data-step-index="3"]');
    const seen = await page.evaluate(() => ({
      message: document.querySelector('.praise-badge').textContent.trim(),
      confetti: document.querySelectorAll('#confetti-burst').length,
      marked: [...document.querySelectorAll('.journey-step')].filter(e => getComputedStyle(e).borderTopStyle === 'dashed' && e.textContent.includes('다시 볼 문제')).map(e => e.textContent.match(/실험 후|응용 문제/)[0]).join(),
      tagged: (document.querySelector('.growth-journey-grid').textContent.match(/다시 볼 문제/g) ?? []).length,
      back: document.querySelector('[data-review-poll]')?.dataset.reviewPoll ?? '',
      stamp: Number(document.querySelector('.stamp-tour-board h3').textContent.match(/\d/)[0]),
    }));
    if (!message.test(seen.message)) bad.push('안내 글');
    if (/작아/.test(seen.message)) bad.push('빈칸의 답이 먼저 보임');
    if (seen.confetti !== confetti) bad.push('색종이');
    if (seen.marked !== marked || seen.tagged !== marked.split(',').filter(Boolean).length) bad.push('점선');
    if (seen.back !== back) bad.push('돌아갈 문제');
    if (seen.stamp !== stamp) bad.push('스탬프');
    if (back && seen.back === back) {
      await page.click('[data-review-poll]');
      const there = await page.evaluate(poll => {
        const box = document.querySelector(`[data-pick-poll="${poll}"]`).closest('section').getBoundingClientRect();
        return { step: document.querySelector('.step-pill.current').dataset.stepIndex, focus: document.activeElement.id, seen: box.top >= -1 && box.top < innerHeight / 2 };
      }, back);
      if (there.step !== '2' || there.focus !== `${back}-title` || !there.seen) bad.push(`돌아간 자리 ${JSON.stringify(there)}`);
      // 이어서 누른 엔터·스페이스는 답이 되지 않고, 숫자 키는 돌아간 문제의 답만 바꾼다
      const picked = () => page.evaluate(() => ['again', 'transfer'].map(p => document.querySelector(`[data-pick-poll="${p}"][aria-pressed="true"]`)?.dataset.pickChoice ?? '').join('·'));
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      if (await picked() !== `${again}·${transfer}`) bad.push(`엔터·스페이스로 답이 골라짐 ${await picked()}`);
      await page.keyboard.press('3');
      await page.keyboard.press('4');
      if (await picked() !== (back === 'again' ? `D·${transfer}` : `${again}·D`)) bad.push(`숫자 키 ${await picked()}`);
      // 다시 풀어 둘 다 맞히면 칭찬과 색종이가 나온다
      await page.click('[data-pick-poll="again"][data-pick-choice="A"]');
      await page.click('[data-pick-poll="transfer"][data-pick-choice="B"]');
      await page.click('button[data-step-index="3"]');
      if (!(await page.locator('.praise-badge').textContent()).startsWith('최고예요') || await page.locator('#confetti-burst').count() !== 1 || await page.locator('[data-review-poll]').count()) bad.push('다시 맞힌 뒤');
    }
    await page.close();
    return bad.length ? `${again || '-'}·${transfer || '-'}: ${bad.join(', ')} ${JSON.stringify(seen)}` : '';
  }))).filter(Boolean);
  log('4단계: 틀린 문제는 점선으로 알려 주고 그 문제로 돌아가며, 색종이는 다시 볼 문제가 없을 때만', wrong.length === 0, wrong.join(' / '));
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
  await testChocolateCells(browser);
  await testCellLines(browser);
  await testTalkBell(browser);
  await testBoardPictures(browser);
  await testFlagsStartEmpty(browser);
  await testResultFold(browser);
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
