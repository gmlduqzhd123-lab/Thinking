import { CHOICES, choiceOrder, emptyCounts, parseParticipants, percentagePointChange, validateCounts, withSubject, type Choice, type RawCounts } from './lesson-core';
import { MAX_PARTICIPANTS, DENOMINATOR_MIN, DENOMINATOR_MAX } from './constants';
import { topic as m01 } from './units/m01';
import { topic as m02 } from './units/m02';
import { topic as m03 } from './units/m03';
import './lesson.css';
import { loadSettings, saveSetting } from './settings';
import { askDialog, installHidden, openInstall } from './ys-kit';
import { ICONS, LOGO, UNIT_ICONS } from './lesson-icons';
import { createLessonQrSvg, copyLessonUrl } from './lesson-share';
import { barFractionSvg, barPart, renderChocolate, renderFlagNumberLineSvg, type VisualModel } from './lesson-svg';

// 수업 화면은 제목·분모만 쓴다. AI 예문 등 나머지 단원 자료는 묶음 파일에 넣지 않는다.
const TOPICS = [m01, m02, m03];

type Poll = 'first' | 'again' | 'transfer';
type Step = 'think' | 'explore' | 'check' | 'result';
type Phase = 'start' | Step;
type DuelPick = 'left' | 'right';
type RuleChoice = 'bigger' | 'smaller' | 'same' | '';
type LetterChoice = 'correct' | 'wrong' | '';
type ConfidenceLevel = 'low' | 'mid' | 'high' | '';
type DuelRound = { id: number; leftDenom: number; rightDenom: number; answer: DuelPick };

// ─── 상수 ────────────────────────────────────────────────────────
// 이야기 고르기(시작 화면)가 0번이고, 화면에 적힌 1~4단계는 그대로 1~4번이다.
const order: Phase[] = ['start', 'think', 'explore', 'check', 'result'];
const phaseLabels: Record<Phase, string> = {
  start: '이야기 고르기',
  think: '생각 고르기',
  explore: '직접 실험하기',
  check: '다시 점검하기',
  result: '오늘의 발견',
};

const storyDilemmas: Record<string, { badge: string; friend: string }> = {
  M01: { badge: '민수의 고민', friend: '민수' },
  M02: { badge: '서연이의 고민', friend: '서연이' },
  M03: { badge: '준호의 고민', friend: '준호' },
};

const teacherTalkPrompts: Record<Step, string> = {
  think: '선생님 질문 톡: "짝에게 내가 고른 답과 이유를 30초 동안 설명해 볼까요?"',
  explore: '선생님 질문 톡: "나누는 수가 커질수록 한 조각이 어떻게 달라지는지, 이유와 함께 짝에게 말해 보세요!"',
  check: '선생님 질문 톡: "처음 생각과 지금 생각이 어떻게 달라졌는지 이야기해 볼까요?"',
  result: '선생님 질문 톡: "오늘 발견한 단위분수의 규칙을 한 문장으로 함께 읽어 봐요!"',
};

const talkFrames: Record<Step, string> = {
  think: '저는 1/○이 더 크다고 생각해요. 왜냐하면 ___ 때문이에요.',
  explore: '실험해 보니 나누는 수가 클수록 한 조각이 ___졌어요.',
  check: '분모가 작을수록 한 조각의 크기가 더 ___요.',
  result: '같은 전체를 더 많이 나눌수록 한 조각은 ___집니다.',
};

const RANDOM_PAIR_POOL: readonly [number, number][] = [
  [2, 5],
  [3, 7],
  [4, 9],
  [2, 8],
  [3, 10],
  [5, 12],
];

const DEFAULT_DUEL_ROUNDS: DuelRound[] = [
  { id: 0, leftDenom: 7, rightDenom: 2, answer: 'right' },
  { id: 1, leftDenom: 3, rightDenom: 9, answer: 'left' },
  { id: 2, leftDenom: 11, rightDenom: 4, answer: 'right' },
];
const EXTRA_BATTLE_ROUND: DuelRound = { id: 3, leftDenom: 5, rightDenom: 10, answer: 'left' };

const QUICK_DENOMS = [2, 3, 5, 8, 12] as const;
const TRAIN_POOLS: readonly (readonly [number, number, number])[] = [
  [6, 2, 9],
  [8, 3, 11],
  [5, 2, 10],
];
const MYSTERY_SETS: readonly { low: number; high: number; candidates: readonly number[] }[] = [
  { low: 3, high: 7, candidates: [2, 4, 5, 6, 8] },
  { low: 2, high: 6, candidates: [2, 3, 4, 5, 7] },
  { low: 4, high: 9, candidates: [3, 5, 6, 8, 10] },
];
const TALK_DURATIONS = [30, 15, 60] as const;
const FLAG_DENOMS = [2, 3, 4, 6, 12] as const;

const reasonCards = [
  '분모가 클수록 조각이 크다고 생각함',
  '더 많이 나눌수록 조각이 작아진다고 생각함',
  '전체가 같은지 확인이 필요함',
] as const;

const reasonStudentBubbles = [
  '"분모 숫자가 클수록 조각도 커요"',
  '"많이 나눌수록 한 조각은 작아져요"',
  '"원래 전체 크기가 같은지 봐야 해요"',
] as const;

// ─── DOM ─────────────────────────────────────────────────────────
const app = document.querySelector<HTMLElement>('#lesson-app')!;
const aiEnabled = app.dataset.aiEnabled === 'true';

// ─── 상태 ────────────────────────────────────────────────────────
let aiPanel: { sync(active: boolean, denomA?: number, denomB?: number, itemName?: string): void; dispose(): void } | undefined;
let sharedAudioCtx: AudioContext | undefined;
let { unit: selectedUnitId, pair: customPair } = lessonFromAddress();
let randomPairIdx = 0;
let visualModel: VisualModel = 'bar';
let phase: Phase = lessonFromAddress().asked ? 'think' : 'start';
let soundEnabled = true;
let ttsNote = '';
let spoilerPreview = false;
let patternMode = false;
let myChoices: Record<Poll, Choice | null> = { first: null, again: null, transfer: null };
let confidence: Record<'first' | 'again', ConfidenceLevel> = { first: '', again: '' };
let reasonSelected = '';
let aiLinkedCardTitle = '';
let showOverlap = false;
let showTrapExperiment = false;
let showRealLife = false;
let exploreTab: 'all' | 'core' | 'concept' | 'life' = 'core';
let gamesOpen = false;
let moreOpen = false;
let teacherToolsOpen = false;
let teacherToolsUsed = false;
let fairCutAligned = false;
let pinnedFlags: number[] = [];
let exploreDenominator = 5;
let exploreMoved = false;
let filledPieces = 1;
let duelRounds: DuelRound[] = DEFAULT_DUEL_ROUNDS.map(r => ({ ...r }));
let duelPicks: Record<number, DuelPick | null> = { 0: null, 1: null, 2: null, 3: null };
let duelStreak = 0;
let duelShuffleCount = 0;
let duelBattleMode = false;
let battleScores: [number, number] = [0, 0];
let puzzleSetIdx = 0;
let trainOrder: number[] = [];
let mysteryDenomPick: number | null = null;
let ruleChoice: RuleChoice = '';
let notebookBlankRevealed = false;
let friendLetterChoice: LetterChoice = '';
let bridgeChoice: DuelPick | '' = '';
let clearedUnits = new Set<string>();
let classPollOpen: Record<Poll, boolean> = { first: false, again: false, transfer: false };
let pollBlind = false;
let participantsRaw = '20';
let pollData: Record<Poll, RawCounts | null> = { first: null, again: null, transfer: null };
let talkDurationIdx = 0;
let talkSecondsLeft = 0;
let talkFinished = false;
let talkInterval: ReturnType<typeof setInterval> | undefined;
let pickedGroup: number | null = null;
let qrModalOpen = false;
let copyStatus: 'idle' | 'copying' | 'copied' | 'failed' = 'idle';
let copyRequest = 0;
let error = '';

// ─── 헬퍼 ────────────────────────────────────────────────────────
/** QR·공유 주소(?topic=2&pair=3-8)가 정한 이야기와 분수. 잘못 적혔으면 첫 이야기로 연다. 아무것도 없으면(asked) 이야기부터 고른다. */
function lessonFromAddress(): { unit: string; pair: [number, number] | null; asked: boolean } {
  const params = new URLSearchParams(window.location.search);
  const topic = /^(?:M0)?([123])$/.exec(params.get('topic') || params.get('unit') || '');
  const [a, b] = (params.get('pair') ?? '').split('-').map(Number);
  const valid = Number.isInteger(a) && Number.isInteger(b) && a >= DENOMINATOR_MIN && b <= DENOMINATOR_MAX && a < b;
  return { unit: `M0${topic?.[1] ?? 1}`, pair: valid ? [a, b] : null, asked: ['topic', 'unit', 'pair'].some(key => params.has(key)) };
}

function currentUnit() {
  return TOPICS.find(t => t.id === selectedUnitId) ?? m01;
}

function activeDenominators(): { readonly first: readonly [number, number]; readonly transfer: readonly [number, number] } {
  if (customPair) {
    const [a, b] = customPair;
    return { first: [a, b], transfer: [Math.min(11, a + 1), Math.min(12, b + 2)] };
  }
  return currentUnit().denominators;
}

function isDarkTheme(): boolean {
  const theme = document.documentElement.getAttribute('data-theme');
  return theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
}

function isLargeScale(): boolean {
  return document.documentElement.getAttribute('data-scale') === 'large';
}

function isBoardMode(): boolean {
  return document.documentElement.hasAttribute('data-board');
}

/** 수업 화면(넓은 배치·큰 글씨) 전환. 답과 진행 상태는 그대로 둔다. */
function setBoardMode(on: boolean) {
  document.documentElement.toggleAttribute('data-board', on);
  app.querySelector('#board-toggle')?.setAttribute('aria-pressed', String(on));
}

function stopSpeech() {
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // 음성 합성 미지원 환경 무시
  }
}

// 울리던 종을 바로 멈춘다. 다음 소리가 날 때 새로 만든다.
function stopSounds() {
  void sharedAudioCtx?.close().catch(() => {});
  sharedAudioCtx = undefined;
}

// 소리마다 [높이(Hz), 시작(초), 길이(초), 크기]. 종은 떠드는 교실에서도 들리게 크고 길게 세 번 울린다.
const SOUNDS = {
  click: [[440, 0, 0.11, 0.04]],
  correct: [[523.25, 0, 0.11, 0.04]],
  fanfare: [[659.25, 0, 0.11, 0.04]],
  bell: [[1318.5, 0, 2.2, 0.5], [1046.5, 0.6, 2.2, 0.5], [784, 1.2, 2.2, 0.5]],
};

function playSound(kind: keyof typeof SOUNDS) {
  if (!soundEnabled) return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new Ctx();
    }
    // 아이패드는 다른 앱에 다녀오면 'interrupted'가 되기도 한다.
    if (sharedAudioCtx.state !== 'running') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    for (const [pitch, start, length, volume] of SOUNDS[kind]) {
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      const from = sharedAudioCtx.currentTime + start;
      if (kind === 'bell') osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch, from);
      gain.gain.setValueAtTime(volume, from);
      gain.gain.exponentialRampToValueAtTime(0.001, from + length);
      osc.start(from);
      osc.stop(from + length);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    }
  } catch {
    // 오디오 컨텍스트 미지원 환경 무시
  }
}

function currentTrainPool(): readonly [number, number, number] {
  return TRAIN_POOLS[puzzleSetIdx % TRAIN_POOLS.length];
}

function currentMysterySet() {
  return MYSTERY_SETS[puzzleSetIdx % MYSTERY_SETS.length];
}

function talkDuration(): number {
  return TALK_DURATIONS[talkDurationIdx % TALK_DURATIONS.length];
}

/** 1단계의 질문. 제목으로 크게 보이고 읽어주기에도 나온다. */
function thinkQuestion(): string {
  const [first, second] = activeDenominators().first;
  const [a, b] = choiceOrder(first, second);
  return `1/${a}과 1/${b}, 어느 쪽이 더 클까요?`;
}

/** 친구의 틀린 생각 */
function storyLead(): string {
  const [a, b] = activeDenominators().first;
  const [piece, big] = selectedUnitId === 'M03' && !customPair ? ['색테이프가', '길지'] : ['조각이', '크지'];
  return `"${a}보다 ${withSubject(b)} 더 크니까 1/${b} ${piece} 1/${a}보다 더 ${big} 않을까?"`;
}

const CANNOT_SPEAK = '이 브라우저에서는 소리로 읽을 수 없어요.';


function stopTalkCountdown() {
  if (talkInterval) {
    clearInterval(talkInterval);
    talkInterval = undefined;
  }
  talkSecondsLeft = 0;
  talkFinished = false;
}

/** 눈금 힌트를 켜고 끈다. 켠 그림이 화면 아래에 있으면 보이는 곳까지 내린다. */
function toggleHint() {
  spoilerPreview = !spoilerPreview;
  render();
  app.querySelector('.hint-pictures')?.scrollIntoView({ block: 'nearest' });
}

function closeQr() {
  qrModalOpen = false;
  copyStatus = 'idle';
  copyRequest++;
}

function resetSession(keepUnit = false, keepStamps = false) {
  aiPanel?.dispose();
  stopSpeech();
  stopTalkCountdown();
  phase = 'think';
  if (!keepUnit) {
    // 화면을 떠났다 돌아오면 답은 비우되, 문제는 QR·공유 주소가 정한 것으로 되돌린다
    const asked = lessonFromAddress();
    ({ unit: selectedUnitId, pair: customPair } = asked);
    if (!asked.asked) phase = 'start';
    // 떠나기 전에 열어 둔 창(지울지 묻는 창, 설치 안내)이 남아 다른 문제로 바꾸지 않게 닫는다
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close());
  }
  if (!keepStamps) clearedUnits.clear();
  visualModel = 'bar';
  ttsNote = '';
  spoilerPreview = false;
  patternMode = false;
  myChoices = { first: null, again: null, transfer: null };
  confidence = { first: '', again: '' };
  reasonSelected = '';
  aiLinkedCardTitle = '';
  showOverlap = false;
  showTrapExperiment = false;
  showRealLife = false;
  exploreTab = 'core';
  gamesOpen = false;
  moreOpen = false;
  fairCutAligned = false;
  pinnedFlags = [];
  exploreDenominator = activeDenominators().first[1];
  exploreMoved = false;
  filledPieces = 1;
  duelRounds = DEFAULT_DUEL_ROUNDS.map(r => ({ ...r }));
  duelPicks = { 0: null, 1: null, 2: null, 3: null };
  duelStreak = 0;
  duelShuffleCount = 0;
  duelBattleMode = false;
  battleScores = [0, 0];
  puzzleSetIdx = 0;
  trainOrder = [];
  mysteryDenomPick = null;
  ruleChoice = '';
  notebookBlankRevealed = false;
  friendLetterChoice = '';
  bridgeChoice = '';
  pickedGroup = null;
  closeQr();
  classPollOpen = { first: false, again: false, transfer: false };
  pollBlind = false;
  if (!keepUnit) participantsRaw = '20';
  pollData = { first: null, again: null, transfer: null };
  error = '';
  render();
}

/** 이야기를 바꾸거나 다시 시작하면 거수 기록이 지워진다. 기록이 있을 때만 한 번 묻는다(학생 기기에서는 묻지 않음). */
function leaveStory(go: () => void) {
  if (!Object.values(pollData).some(hasPollInput)) return go();
  void askDialog('거수 기록을 지울까요?', '지금까지 적은 인원이 모두 지워져요.', '지우고 계속하기').then(yes => { if (yes) go(); });
}

/** 이야기와 분수를 정해 1단계부터 새로 시작한다. 스탬프는 그대로 둔다. */
function startStory(unit: string, pair: [number, number] | null) {
  leaveStory(() => {
    selectedUnitId = unit;
    customPair = pair;
    resetSession(true, true);
    goToStep(1);
  });
}

function snackName(): string {
  if (selectedUnitId === 'M01') return '초코바';
  if (selectedUnitId === 'M02') return '피자';
  return '색테이프';
}

function bar(denominator: number, undividedPreview = false, model = visualModel): string {
  return barFractionSvg(denominator, undividedPreview, {
    snackName: snackName(),
    patternMode,
    visualModel: model,
  });
}

/** 응용 문제 그림. 조각 길이가 곧 정답이므로, 답을 고르기 전에는 자르지 않은 모형만 보여 준다. */
function renderTransferVisual(dA: number, dB: number): string {
  if (!myChoices.transfer) {
    return `<p class="visual-toolbar transfer-note">먼저 답을 고르면 조각 그림이 나와요!</p>
    <div class="bar-pair">${bar(dA, true)}${bar(dB, true)}</div>`;
  }
  return `<div class="visual-toolbar" role="group" aria-label="분수 모양 바꾸기">
      <button type="button" data-action="toggle-model" class="secondary-btn visual-btn" aria-pressed="${visualModel === 'circle'}">${visualModel === 'circle' ? '막대 모양' : '원형 모양'}</button>
      <button type="button" data-action="toggle-numberline" class="secondary-btn visual-btn" aria-pressed="${visualModel === 'numberline'}">수직선</button>
      <button type="button" data-action="toggle-cup" class="secondary-btn visual-btn" aria-pressed="${visualModel === 'cup'}">주스 컵</button>
    </div>
    <div class="bar-pair">${bar(dA)}${bar(dB)}</div>`;
}

/** 처음 문제 그림. 답을 고른 뒤에 보여 준다. 2번에서 모양을 바꿔도 위쪽 높이가 달라지지 않게 늘 막대로 그린다. */
function renderAgainVisual(dA: number, dB: number): string {
  return myChoices.again ? `<div class="bar-pair again-visual">${bar(dA, false, 'bar')}${bar(dB, false, 'bar')}</div>` : '';
}

// ─── 선택지 및 피드백 렌더링 ────

function correctChoiceForPoll(poll: Poll): Choice {
  const { first, transfer } = activeDenominators();
  const [dA, dB] = poll === 'transfer' ? transfer : first;
  return choiceOrder(dA, dB)[0] === dA ? 'A' : 'B';
}

function choiceLabel(choice: Choice | null, dA: number, dB: number): string {
  if (!choice) return '아직 선택하지 않음';
  const [leftD, rightD] = choiceOrder(dA, dB);
  const labels: Record<Choice, string> = {
    A: `1/${leftD}이 더 크다`,
    B: `1/${rightD}이 더 크다`,
    C: '두 조각의 크기가 같다',
    D: '아직 잘 모르겠다',
  };
  return labels[choice];
}

/** 고른 뒤 맞고 틀림이 정해진 버튼과 설명 상자의 모양. 맞으면 채운 색과 ✓, 아니면 점선. */
const pickedClass = (correct: boolean): string => correct ? 'solo-choice-selected choice-correct' : 'rule-card-wrong';
const feedbackClass = (correct: boolean): string => correct ? 'feedback-correct' : 'feedback-hint';

function renderChoiceButtons(poll: 'again' | 'transfer', dA: number, dB: number): string {
  const selected = myChoices[poll];
  const [leftD, rightD] = choiceOrder(dA, dB);
  const labels = [
    `A. 1/${leftD}이 더 크다`,
    `B. 1/${rightD}이 더 크다`,
    'C. 크기가 같다',
    'D. 잘 모르겠다',
  ];
  // '잘 모르겠다'는 틀린 답이 아니어서 빨간색을 쓰지 않는다.
  const cls = selected === null ? '' : selected === 'D' ? 'choice-unsure' : pickedClass(selected === correctChoiceForPoll(poll));
  return `<div class="solo-choice-grid" role="group" aria-label="생각 선택 보기">
    ${CHOICES.map((ch, i) =>
      `<button type="button" data-pick-poll="${poll}" data-pick-choice="${ch}" class="solo-choice-btn ${selected === ch ? cls : ''}" aria-pressed="${selected === ch}">${labels[i]}</button>`
    ).join('')}
  </div>`;
}

function renderInstantFeedback(poll: 'again' | 'transfer', dA: number, dB: number): string {
  const selected = myChoices[poll];
  if (!selected) return '';
  const correctCh = correctChoiceForPoll(poll);
  if (selected === correctCh) {
    return `<p class="answer feedback-correct" role="status"><strong>정답이에요!</strong> 덜 나눈 <strong>1/${dA}</strong>이 <strong>1/${dB}</strong>보다 더 큽니다.</p>`;
  }
  if (selected === 'C') {
    return `<p class="answer feedback-hint" role="status"><strong>다시 살펴볼까요?</strong> ${dA}등분과 ${dB}등분은 조각 크기가 달라요. 덜 나눈 <strong>1/${dA}</strong>이 더 큽니다.</p>`;
  }
  if (selected === 'D') {
    return `<p class="answer feedback-hint" role="status"><strong>괜찮아요!</strong> 덜 나눌수록 한 조각이 커져서 <strong>1/${dA}</strong>이 더 큽니다.</p>`;
  }
  return `<p class="answer feedback-hint" role="status"><strong>다시 살펴볼까요?</strong> 더 많이 나눌수록 한 조각은 작아져요! <strong>1/${dA}</strong>(${correctCh}번)이 더 큽니다.</p>`;
}

function formatClassPollStatus(poll: Poll): string {
  if (pollBlind) {
    return '현재 학생들의 거수 투표 결과를 가려 두었습니다. [결과 공개하기]를 누르면 나타납니다.';
  }
  const counts = { ...(pollData[poll] ?? emptyCounts()) };
  // 한 칸이라도 적었으면 빈 칸은 0명으로 센다 (4단계 결과와 같은 기준)
  if (hasPollInput(counts)) for (const ch of CHOICES) counts[ch] = counts[ch].trim() || '0';
  const n = parseParticipants(participantsRaw);
  if (!n) {
    return `참여 인원은 1~${MAX_PARTICIPANTS} 사이의 자연수로 입력해 주세요.`;
  }
  const checked = validateCounts(counts, n);
  if (checked) {
    return `집계 완료: 합계 ${n - checked.noResponse}/${n}명 · 미응답 ${checked.noResponse}명`;
  }
  const allDigits = CHOICES.every(c => /^(?:0|[1-9]\d*)$/.test(counts[c]));
  if (allDigits) {
    const sum = CHOICES.reduce((acc, c) => acc + Number(counts[c]), 0);
    if (sum > n) {
      return `보기 인원 합계(${sum}명)가 참여 인원(${n}명)보다 많습니다. 인원수를 확인해 주세요.`;
    }
  }
  return '학급 인원 집계를 기록하려면 숫자를 입력하거나 ＋1 버튼을 누르세요.';
}

/** 1·3단계 거수 그래프. 답을 미리 알려 주지 않게 막대는 모두 같은 색이고, 정답 인원은 4단계에서만 보여 준다. */
function renderLivePollChart(poll: Poll, dA: number, dB: number): string {
  if (pollBlind) {
    return `<div class="live-poll-chart" data-chart-poll="${poll}"><p class="chart-blind-msg">결과 공개 시 보기별 막대그래프가 표시됩니다.</p></div>`;
  }
  const counts = pollData[poll] ?? emptyCounts();
  const [leftD, rightD] = choiceOrder(dA, dB);
  const labels: Record<Choice, string> = {
    A: `A (1/${leftD})`,
    B: `B (1/${rightD})`,
    C: 'C (같다)',
    D: 'D (모름)',
  };
  const vals = CHOICES.map(ch => headcount(counts, ch));
  const sum = vals.reduce((a, b) => a + b, 0);
  const denom = Math.max(1, parseParticipants(participantsRaw) ?? 20, sum);

  return `<div class="live-poll-chart" data-chart-poll="${poll}" role="region" aria-label="학급 투표 실시간 막대그래프">
    ${CHOICES.map((ch, idx) => {
      const v = vals[idx];
      const pct = Math.min(100, Math.round((v / denom) * 100));
      return `<div class="poll-bar-row">
        <span class="poll-bar-label">${labels[ch]}</span>
        <div class="poll-bar-track"><svg class="poll-bar-svg" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true"><rect class="poll-bar-fill" x="0" y="0" width="${pct}" height="14"/></svg></div>
        <span class="poll-bar-val">${v}명 (${pct}%)</span>
      </div>`;
    }).join('')}
  </div>`;
}

const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  '': '미선택',
  low: '헷갈려요',
  mid: '조금 자신 있어요',
  high: '확신해요!',
};

function renderConfidencePicker(poll: 'first' | 'again'): string {
  const current = confidence[poll];
  const levels = (['low', 'mid', 'high'] as const).map(key => ({ key, label: CONFIDENCE_LABELS[key] }));
  return `<div class="confidence-picker" role="group" aria-label="내 생각 확신 온도계">
    <span class="confidence-label">얼마나 확신하나요?</span>
    <div class="confidence-btns">
      ${levels.map(l => `<button type="button" data-conf-poll="${poll}" data-conf-level="${l.key}" class="secondary-btn conf-btn ${current === l.key ? 'solo-choice-selected' : ''}" aria-pressed="${current === l.key}">${l.label}</button>`).join('')}
    </div>
  </div>`;
}

function currentShareUrl(): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams();
  const topicNum = selectedUnitId === 'M02' ? '2' : selectedUnitId === 'M03' ? '3' : '1';
  if (phase !== 'start') params.set('topic', topicNum);
  if (customPair && phase !== 'start') params.set('pair', `${customPair[0]}-${customPair[1]}`);
  if (isLargeScale()) params.set('scale', 'large');
  const query = String(params);
  return query ? `${base}?${query}` : base;
}

function renderQrModalBox(): string {
  if (!qrModalOpen) return '';
  const url = currentShareUrl();
  let qrSvg: string;
  try {
    qrSvg = createLessonQrSvg(url);
  } catch {
    qrSvg = '<p role="status">QR을 만들지 못했습니다. 아래 수업 주소를 직접 복사해 주세요.</p>';
  }
  const copyLabel = copyStatus === 'copying' ? '복사 중…' : copyStatus === 'copied' ? '주소 복사 완료!' : '수업 주소 복사';
  return `<div id="qr-modal-box" class="qr-modal-box" role="region" aria-label="학생 접속 QR 및 공유 링크">
    ${qrSvg}
    <div class="qr-modal-info">
      <strong>카메라로 찍으면 지금 수업이 바로 열려요</strong>
      <code id="qr-share-url">${url}</code>
      <div class="qr-modal-actions">
        <button type="button" id="copy-share-btn" data-action="copy-share-url" ${copyStatus === 'copying' ? 'disabled' : ''} class="secondary-btn talk-dock-btn">${copyLabel}</button>
        <button type="button" data-action="close-qr" class="secondary-btn talk-dock-btn">닫기</button>
      </div>
      <p role="status" aria-live="polite">${copyStatus === 'failed' ? '주소를 복사하지 못했습니다. 위 수업 주소를 직접 선택해 복사해 주세요.' : copyStatus === 'copied' ? '수업 주소가 클립보드에 복사되었습니다.' : ''}</p>
    </div>
  </div>`;
}

function talkBellLabel(): string {
  return talkSecondsLeft > 0 ? `짝 토론 (${talkSecondsLeft}초)` : talkFinished ? '토론 종료!' : `${talkDuration()}초 짝 토론`;
}

/** 접힌 상태에서도 남은 토론 시간이 보이도록 도구 제목 옆에 붙이는 글. */
function talkSummaryText(): string {
  return talkSecondsLeft > 0 || talkFinished ? ` · ${talkBellLabel()}` : '';
}

/** 질문 톡은 항상 보이고, 토론 벨·모둠 뽑기·거수 투표는 접히는 '선생님 도구' 한 곳에 모은다. */
function renderTeacherTools(p: Step, pollsHtml = ''): string {
  const groupBadge = pickedGroup !== null
    ? `<span id="picked-group-badge" class="picked-group-badge" role="status">발표: <strong>${pickedGroup}모둠</strong>! · 말틀: <em>"${talkFrames[p]}"</em></span>`
    : '';
  return `<div class="teacher-dock-zone" role="region" aria-label="선생님 수업 도구">
    <div class="teacher-talk-banner"><p class="teacher-talk-text">${teacherTalkPrompts[p]}</p>${groupBadge}</div>
    <details class="fold-box teacher-tools" data-fold="tools" ${teacherToolsOpen ? 'open' : ''}>
      <summary data-fold-title="tools">선생님 도구<span id="talk-summary">${talkSummaryText()}</span></summary>
      <div class="talk-dock" role="group" aria-label="짝 토론 및 발표 모둠 도구">
        <button type="button" id="talk-bell-btn" data-action="talk-bell" class="secondary-btn talk-dock-btn ${talkFinished ? 'talk-bell-done' : ''}" aria-pressed="${talkSecondsLeft > 0}">${talkBellLabel()}</button>
        <button type="button" id="talk-duration-btn" data-action="cycle-talk-duration" class="secondary-btn talk-dock-btn" aria-label="토론 시간 바꾸기">${talkDuration()}초</button>
        <button type="button" data-action="pick-group" class="secondary-btn talk-dock-btn">모둠 뽑기</button>
      </div>
      ${pollsHtml}
    </details>
  </div>`;
}

const headcount = (counts: RawCounts | null, ch: Choice): number => Math.max(0, parseInt(counts?.[ch] ?? '', 10) || 0);

/** 손든 사람을 한 명이라도 적었으면 거수 기록이 있는 것으로 본다. 잘못 눌렀다 되돌린 0은 기록이 아니다. */
function hasPollInput(counts: RawCounts | null): boolean {
  return CHOICES.some(ch => headcount(counts, ch) > 0);
}

/** 4단계에 보여 줄 정답 인원. 빈 칸은 0명이고, 투표 뒤에 참여 인원을 줄였으면 그때 센 합계를 전체로 본다. */
function pollResult(poll: Poll): { right: number; n: number } | null {
  const counts = pollData[poll];
  if (pollBlind || !hasPollInput(counts)) return null;
  const sum = CHOICES.reduce((acc, ch) => acc + headcount(counts, ch), 0);
  return { right: headcount(counts, correctChoiceForPoll(poll)), n: Math.max(parseParticipants(participantsRaw) ?? 0, sum) };
}

function renderBeforeAfterPollComparison(): string {
  const [first, again] = [pollResult('first'), pollResult('again')];
  if (!first || !again) return '';
  const [fA] = activeDenominators().first;
  const [firstA, againA] = [first.right, again.right];
  const firstPct = Math.round((firstA / first.n) * 100);
  const againPct = Math.round((againA / again.n) * 100);
  const delta = againA - firstA;
  const deltaSign = delta > 0 ? `+${delta}명` : `${delta}명`;

  return `<div id="poll-before-after-chart" class="poll-before-after-chart" role="region" aria-label="실험 전후 학급 정답 인원 비교 차트">
    <strong>실험 전(1단계) vs 실험 후(3단계) 정답(1/${fA}) 인원 변화 (${deltaSign})</strong>
    <div class="poll-bar-row">
      <span class="poll-bar-label">1단계 처음</span>
      <div class="poll-bar-track"><svg class="poll-bar-svg" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true"><rect class="poll-bar-fill" x="0" y="0" width="${firstPct}" height="14"/></svg></div>
      <span class="poll-bar-val">${firstA}명 (${firstPct}%)</span>
    </div>
    <div class="poll-bar-row">
      <span class="poll-bar-label">3단계 실험 후</span>
      <div class="poll-bar-track"><svg class="poll-bar-svg" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true"><rect class="poll-bar-fill poll-bar-correct" x="0" y="0" width="${againPct}" height="14"/></svg></div>
      <span class="poll-bar-val">${againA}명 (${againPct}%)</span>
    </div>
  </div>`;
}

/** #7 교사용 선택형 학급 인원 집계 (+1/-1 스마트보드 터치 카운터 & 결과 가리기 & 실시간 막대그래프 포함). */
function renderOptionalClassPoll(poll: Poll, dA: number, dB: number): string {
  const counts = pollData[poll] ?? emptyCounts();
  const [leftD, rightD] = choiceOrder(dA, dB);
  const labels = [`A (1/${leftD})`, `B (1/${rightD})`, 'C (같다)', 'D (모름)'];
  const participantsId = poll === 'transfer' ? 'participants-transfer' : 'participants';

  return `<details class="class-poll-details" data-poll-details="${poll}" ${classPollOpen[poll] ? 'open' : ''}>
    <summary>거수 투표·인원 기록${poll === 'first' ? '' : poll === 'again' ? ' · 처음 문제 다시 고르기' : ' · 응용 문제'}</summary>
    <div class="class-poll-body">
      <div class="poll-top-row">
        <label>참여 인원(1~${MAX_PARTICIPANTS}명) <input id="${participantsId}" data-participants-input="${poll}" type="text" inputmode="numeric" value="${participantsRaw}" autocomplete="off"></label>
        <button type="button" data-action="toggle-poll-blind" data-target-poll="${poll}" class="secondary-btn" aria-pressed="${pollBlind}">${pollBlind ? '결과 공개하기' : '결과 잠시 가리기'}</button>
      </div>
      <div class="class-poll-inputs">${CHOICES.map((ch, i) => `<div class="poll-counter-card"><label>${labels[i]} <input data-count="${ch}" data-count-poll="${poll}" type="text" inputmode="numeric" value="${pollBlind ? '•' : counts[ch]}" aria-label="${ch} 선택 인원" autocomplete="off" ${pollBlind ? 'readonly' : ''}></label><div class="poll-touch-btns"><button type="button" data-vote-poll="${poll}" data-vote-choice="${ch}" data-vote-delta="-1" class="secondary-btn vote-step-btn" aria-label="${ch} 인원 1명 줄이기">−1</button><button type="button" data-vote-poll="${poll}" data-vote-choice="${ch}" data-vote-delta="1" class="secondary-btn vote-step-btn" aria-label="${ch} 인원 1명 추가">＋1</button></div></div>`).join('')}</div>
      <div class="poll-helpers">
        <button type="button" data-action="fill-zeros" data-target-poll="${poll}" class="secondary-btn">빈 칸 0으로 채우기</button>
        <button type="button" data-action="fill-sample" data-target-poll="${poll}" class="secondary-btn">예시 인원 채우기</button>
      </div>
      ${renderLivePollChart(poll, dA, dB)}
      <p class="class-poll-status" data-status-poll="${poll}" role="status">${formatClassPollStatus(poll)}</p>
    </div>
  </details>`;
}

// ─── 4단계 화면별 본문 ───────────────────────────────────────────

/** 시작 화면: 이야기 하나를 누르면 바로 1단계 질문이 나온다. */
function renderStartPhase(): string {
  const tiles = TOPICS.map(({ id, title, denominators: { first: [a, b] } }) =>
    `<button type="button" data-unit-id="${id}" class="story-tile">${UNIT_ICONS[id]}<strong>${title.split(' · ')[0]}</strong><span>1/${a}과 1/${b}${clearedUnits.has(id) ? ' <small class="unit-stamp-tag">✓ 완료</small>' : ''}</span></button>`
  ).join('');
  return `<div class="start-page">
    <h2 tabindex="-1">어떤 이야기로 <span class="keep-together">생각해 볼까요?</span></h2>
    <div class="story-tiles" role="group" aria-label="탐구할 분수 이야기 고르기">${tiles}</div>
    <div class="start-foot">
      <ol aria-label="수업 순서">${order.slice(1).map((p, i) => `<li><i>${i + 1}</i>${phaseLabels[p]}</li>`).join('')}</ol>
      ${customPair ? `<button type="button" data-action="next" class="primary-next-btn">1/${customPair[0]}과 1/${customPair[1]} 이어서 하기</button>` : ''}
      <button type="button" id="random-unit-btn" data-action="random-unit" class="secondary-btn">깜짝 분수 뽑기</button>
    </div>
  </div>`;
}

// 갈림길: 두 표지판에서 내려와 가운데에서 만나는 길. 칸에 맞춰 늘어나고 굵기는 lesson.css가 정한다.
const LANES = ['M50 85V80Q50 60 40 48L25 0', 'M50 85V80Q50 60 60 48L75 0'];

/** 1단계: 질문 → 친구의 고민 → 갈림길 보기 → (답을 고르면) 이유·확신·다음. 눈금 힌트와 선생님 도구는 메뉴에서 켰을 때만 나온다. */
function renderThinkPhase(): string {
  const [firstA, firstB] = activeDenominators().first;
  const [leftD, rightD] = choiceOrder(firstA, firstB);
  const picked = myChoices.first;
  const asked = picked || reasonSelected;
  const whole = `${snackName()} ${selectedUnitId === 'M02' ? '1판을' : '1개를'}`;
  const pick = (ch: Choice, body: string, cls = '') =>
    `<button type="button" data-pick-poll="first" data-pick-choice="${ch}" class="fork-btn ${cls}" aria-pressed="${picked === ch}"><b>${ch}</b>${body}<i class="ring"></i></button>`;
  const sign = (ch: Choice, d: number) => pick(ch, `<strong>1/${d}</strong><span class="sharing"><svg viewBox="0 0 ${d * 20} 22" aria-hidden="true">${
    Array.from({ length: d }, (_, i) => `<path transform="translate(${i * 20})" d="M10 1a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM2.5 21v-3a7.5 7 0 0 1 15 0v3z"/>`).join('')
  }</svg><span>똑같은 ${whole} <span class="keep-together">${d}명이 나눠요</span></span></span>`, 'sign');
  const lanes = LANES.map((d, i) => `<path d="${d}"${picked === CHOICES[i] ? ' class="on"' : ''}/>`);
  if (picked === 'A') lanes.reverse(); // 고른 길이 위에 온다

  return `<div class="think-page">
    <h2 tabindex="-1">${thinkQuestion().replace(', ', ', <span class="keep-together">')}</span></h2>
    <div class="story-dilemma-card">
      <p class="question-lead"><span class="story-badge">${storyDilemmas[selectedUnitId].badge}</span> ${storyLead()}</p>
      <button type="button" data-action="speak-story" class="secondary-btn tts-btn" aria-label="읽어주기" title="읽어주기">${ICONS.sound}</button>
      ${ttsNote ? `<p id="tts-status" class="tts-status" role="status">${ttsNote}</p>` : ''}
    </div>
    <div class="fork" role="group" aria-label="생각 선택 보기">
      ${sign('A', leftD)}${sign('B', rightD)}
      <div class="road"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lanes.join('')}</svg></div>
      ${pick('C', '크기가 같다')}${pick('D', '잘 모르겠다')}
      <p class="unit-word">분자가 1인 분수를 <strong>단위분수</strong>라고 해요.</p>
    </div>
    ${spoilerPreview ? `<div class="hint-pictures"><div class="bar-pair">${bar(leftD)}${bar(rightD)}</div>
      <div class="visual-toolbar" role="group" aria-label="그림 모양 바꾸기">
        <button type="button" data-action="toggle-model" class="secondary-btn visual-btn" aria-pressed="${visualModel === 'circle'}">${visualModel === 'circle' ? '막대 모양' : '원형 모양'}</button>
        <button type="button" data-action="toggle-pattern" class="secondary-btn visual-btn" aria-pressed="${patternMode}">${patternMode ? '기본 색상' : '빗금 패턴'}</button>
      </div></div>` : ''}
    ${asked || teacherToolsUsed ? `<div class="after">${asked ? `<div class="followup-zone">
        <h3>왜 그렇게 생각했나요?</h3>
        <div class="reason-bubble-list">${reasonCards.map((label, i) => `<button type="button" data-reason="${i}" class="reason-bubble-btn" aria-label="${label}" aria-pressed="${reasonSelected === String(i)}"><span class="student-bubble">${reasonStudentBubbles[i]}</span></button>`).join('')}</div>
        ${aiLinkedCardTitle ? `<p class="ai-linked-badge">AI 추천 연결: <strong>${aiLinkedCardTitle}</strong></p>` : ''}
      </div>${renderConfidencePicker('first')}` : ''}
      <div class="next-step-bar"><button type="button" data-action="next" class="primary-next-btn">직접 실험하러 가기 →</button></div>
    </div>` : ''}
    ${teacherToolsUsed ? renderTeacherTools('think', renderOptionalClassPoll('first', firstA, firstB)) : ''}
  </div>`;
}

/** 실험 2에서 나누는 사람 수. 학생이 바꾸기 전에는 위쪽 막대와 같게 두어, 실험하기 전에 비교의 답이 보이지 않는다. */
function peopleNow(): number {
  return exploreMoved ? exploreDenominator : activeDenominators().first[0];
}

function setPeople(count: number) {
  if (count === peopleNow()) return;
  exploreDenominator = count;
  filledPieces = 1;
  exploreMoved = true;
  updateExploreDOM();
}

function renderExploreDynamicComparison(): { barsHtml: string; badgeHtml: string; discoveryHtml: string } {
  const baseD = activeDenominators().first[0];
  const cmpSymbol = baseD < exploreDenominator ? '>' : baseD > exploreDenominator ? '<' : '=';
  const cmpDesc = baseD < exploreDenominator
    ? `${baseD}등분 한 조각이 ${exploreDenominator}등분 한 조각보다 더 큽니다`
    : baseD > exploreDenominator
      ? `${exploreDenominator}등분 한 조각이 ${baseD}등분 한 조각보다 더 큽니다`
      : '두 조각의 크기가 같습니다';

  return {
    barsHtml: `${bar(baseD)}${bar(peopleNow())}`,
    badgeHtml: exploreMoved
      ? `크기 비교: <strong>1/${baseD} ${cmpSymbol} 1/${exploreDenominator}</strong> (${cmpDesc})`
      : `${baseD}명보다 많은 사람이 나누면 한 조각이 커질까요, 작아질까요?`,
    discoveryHtml: exploreMoved
      ? `<p class="answer"><strong>발견 2</strong>: 같은 크기의 전체를 더 많은 조각으로 나눌수록(분모가 커질수록) 한 조각의 크기는 점점 작아집니다!</p>`
      : '',
  };
}

function renderFillWholeContent(): string {
  const clampedFilled = Math.max(1, Math.min(exploreDenominator, filledPieces));
  const segW = 600 / exploreDenominator;
  const filledW = segW * clampedFilled;
  const dividers = Array.from({ length: exploreDenominator - 1 }, (_, i) => {
    const x = ((i + 1) * segW).toFixed(2);
    return `<line x1="${x}" y1="10" x2="${x}" y2="54" class="bar-gap"/>`;
  }).join('');
  const hitSlices = Array.from({ length: exploreDenominator }, (_, i) => {
    const x = (i * segW).toFixed(2);
    return `<rect class="svg-hit-slice" tabindex="0" role="button" aria-label="1/${exploreDenominator} 조각 ${i + 1}개 채우기" data-fill-slice="${i + 1}" x="${x}" y="10" width="${segW.toFixed(2)}" height="44" fill="transparent"/>`;
  }).join('');
  const isComplete = clampedFilled === exploreDenominator;
  const fillPattern = patternMode
    ? `<line x1="4" y1="22" x2="${Math.max(6, filledW - 4).toFixed(2)}" y2="22" class="bar-pattern" stroke-dasharray="6 4"/><line x1="4" y1="42" x2="${Math.max(6, filledW - 4).toFixed(2)}" y2="42" class="bar-pattern" stroke-dasharray="2 5"/>`
    : '';

  return `<figure class="whole-fill-figure ${patternMode ? 'pattern-active' : ''}">
      <svg class="touchable-svg" viewBox="0 0 600 66" role="img" aria-label="1/${exploreDenominator} 조각을 ${clampedFilled}개 모아 ${clampedFilled}/${exploreDenominator}만큼 채운 막대">
        <rect x="0" y="10" width="600" height="44" rx="8" class="bar-track"/>
        ${isComplete ? '<rect x="0" y="10" width="600" height="44" rx="8" class="bar-fill"/>' : barPart(10, filledW, 44, 8)}
        ${fillPattern}
        ${dividers}
        ${hitSlices}
      </svg>
      <figcaption>1/${exploreDenominator} 조각 <strong>${clampedFilled}개</strong> = <strong>${clampedFilled}/${exploreDenominator}</strong> ${isComplete ? '(= 전체 1 완성!)' : ''}</figcaption>
    </figure>
    <div class="fill-whole-controls" role="group" aria-label="단위분수 조각 모아 전체 1 채우기 조작">
      <button type="button" data-action="fill-piece-add" class="secondary-btn" ${isComplete ? 'disabled' : ''}>1/${exploreDenominator} 추가</button>
      <button type="button" data-action="fill-piece-full" class="secondary-btn" ${isComplete ? 'disabled' : ''}>끝까지 채우기</button>
      <button type="button" data-action="fill-piece-reset" class="secondary-btn" ${clampedFilled <= 1 ? 'disabled' : ''}>비우기</button>
    </div>
    <p id="fill-whole-status" class="answer" role="status">${
      isComplete
        ? `<strong>전체 1 완성!</strong> <strong>1/${exploreDenominator}</strong> 조각 <strong>${exploreDenominator}개</strong>로 전체 1을 채웠어요!`
        : `현재 <strong>${clampedFilled}/${exploreDenominator}</strong> · 전체 1까지 <strong>${exploreDenominator - clampedFilled}개</strong> 남았어요!`
    }</p>`;
}

function syncExploreCompletionDOM() {
  const coreDone = showOverlap || exploreMoved;
  const conceptDone = filledPieces === exploreDenominator || fairCutAligned;
  const lifeDone = pinnedFlags.length >= 4 || showTrapExperiment || showRealLife;
  const anyExpDone = coreDone || conceptDone || lifeDone;

  const coreBtn = app.querySelector<HTMLButtonElement>('button[data-explore-tab="core"]');
  if (coreBtn) coreBtn.textContent = `핵심 비교 (실험 1·2)${coreDone ? '\u00a0✓' : ''}`;
  const conceptBtn = app.querySelector<HTMLButtonElement>('button[data-explore-tab="concept"]');
  if (conceptBtn) conceptBtn.textContent = `원리 실험 (실험 3·4)${conceptDone ? '\u00a0✓' : ''}`;
  const lifeBtn = app.querySelector<HTMLButtonElement>('button[data-explore-tab="life"]');
  if (lifeBtn) lifeBtn.textContent = `수직선·실생활 (실험 5·6·7)${lifeDone ? '\u00a0✓' : ''}`;
  const nextBtn = app.querySelector<HTMLButtonElement>('.primary-next-btn[data-action="next"]');
  if (nextBtn) nextBtn.classList.toggle('next-btn-ready', anyExpDone);
}

function updateExploreDOM() {
  filledPieces = Math.max(1, Math.min(exploreDenominator, filledPieces));
  const { barsHtml, badgeHtml, discoveryHtml } = renderExploreDynamicComparison();

  const barsEl = app.querySelector<HTMLElement>('#explore-exp2-bars');
  if (barsEl) barsEl.innerHTML = barsHtml;

  const outputEl = app.querySelector<HTMLElement>('#explore-denom-output');
  if (outputEl) outputEl.textContent = `${exploreDenominator}명이 나눔 (1/${exploreDenominator})`;

  const lessBtn = app.querySelector<HTMLButtonElement>('button[data-action="less"]');
  const moreBtn = app.querySelector<HTMLButtonElement>('button[data-action="more"]');
  if (lessBtn && moreBtn) {
    const focused = document.activeElement;
    lessBtn.disabled = exploreDenominator <= DENOMINATOR_MIN;
    moreBtn.disabled = exploreDenominator >= DENOMINATOR_MAX;
    // 끝까지 누르면 그 버튼이 꺼지므로, 키보드 위치를 반대쪽 버튼으로 넘긴다.
    if (focused === moreBtn && moreBtn.disabled) lessBtn.focus();
    if (focused === lessBtn && lessBtn.disabled) moreBtn.focus();
  }

  app.querySelectorAll<HTMLButtonElement>('button[data-quick-denom]').forEach(btn => {
    const active = Number(btn.dataset.quickDenom) === exploreDenominator;
    btn.setAttribute('aria-pressed', String(active));
    btn.classList.toggle('quick-denom-active', active);
  });

  const badgeEl = app.querySelector<HTMLElement>('#explore-cmp-badge');
  if (badgeEl) badgeEl.innerHTML = badgeHtml;

  const discEl = app.querySelector<HTMLElement>('#explore-discovery-2');
  if (discEl) discEl.innerHTML = discoveryHtml;

  const fillWholeEl = app.querySelector<HTMLElement>('#fill-whole-box');
  if (fillWholeEl) fillWholeEl.innerHTML = renderFillWholeContent();

  syncExploreCompletionDOM();
}

/** 미션 안의 실험 이름. 누르면 그 실험이 있는 묶음을 열고 바로 이동한다. */
function expLink(no: 1 | 2 | 3 | 4 | 5 | 6, name: string): string {
  return `<button type="button" class="secondary-btn exp-link" data-goto-exp="${no}">실험 ${no} · ${name}</button>`;
}

function renderAdaptiveMissionGuide(firstB: number): string {
  const lead = '<strong>맞춤 실험 미션</strong>:';
  const right = correctChoiceForPoll('first');
  if (myChoices.first === (right === 'A' ? 'B' : 'A') || reasonSelected === '0') {
    return `${lead} 분모(${firstB})가 클수록 조각도 클까요? ${expLink(1, '조각 포개기')} ${expLink(3, '전체 1 채우기')}`;
  }
  if (myChoices.first === 'C' || reasonSelected === '2') {
    return `${lead} 이 실험부터 확인해 보세요! ${expLink(4, '똑같이 나누기')} ${expLink(6, '전체 크기가 다를 때')}`;
  }
  if (myChoices.first === right || reasonSelected === '1') {
    return `${lead} 이 실험에 도전해 보세요! ${expLink(2, '분모 자유 비교')} ${expLink(5, '수직선 깃발')}`;
  }
  return `${lead} 조각 크기부터 비교해 보세요! ${expLink(1, '조각 포개기')}`;
}

function renderFlagNumberLine(): string {
  return renderFlagNumberLineSvg(pinnedFlags, FLAG_DENOMS);
}

/** 2단계: 탭형 카테고리 필터 + 2열 컴팩트 그리드 실험 + 하단 교사 독. */
function renderExplorePhase(): string {
  const [firstA, firstB] = activeDenominators().first;
  const myFirstText = choiceLabel(myChoices.first, firstA, firstB);
  const myReasonText = reasonSelected !== '' ? reasonStudentBubbles[Number(reasonSelected)] : '직접 실험으로 확인하기';

  const wA = 600 / firstA;
  const wB = 600 / firstB;
  const diffW = Math.max(0, wA - wB);
  const { barsHtml, badgeHtml, discoveryHtml } = renderExploreDynamicComparison();

  const people = peopleNow();
  const quickDenomBtns = QUICK_DENOMS.map(d => {
    const active = people === d;
    return `<button type="button" data-quick-denom="${d}" class="secondary-btn quick-denom-btn ${active ? 'quick-denom-active' : ''}" aria-pressed="${active}">${d}명</button>`;
  }).join('');

  const flagBtns = FLAG_DENOMS.map(d => {
    const active = pinnedFlags.includes(d);
    return `<button type="button" data-flag-denom="${d}" class="secondary-btn ${active ? 'quick-denom-active' : ''}" aria-pressed="${active}">1/${d}</button>`;
  }).join('');

  const showCore = exploreTab === 'all' || exploreTab === 'core';
  const showConcept = exploreTab === 'all' || exploreTab === 'concept';
  const showLife = exploreTab === 'all' || exploreTab === 'life';

  const coreDone = showOverlap || exploreMoved;
  const conceptDone = filledPieces === exploreDenominator || fairCutAligned;
  const lifeDone = pinnedFlags.length >= 4 || showTrapExperiment || showRealLife;
  const anyExpDone = coreDone || conceptDone || lifeDone;

  return `<div class="step-card">
    <h2 tabindex="-1">직접 실험하기 · 눈으로 확인하는 분수 실험</h2>
    <div class="hypothesis-banner" role="region" aria-label="나의 처음 생각">
      <p><strong>처음 생각</strong>: <strong>${myFirstText}</strong> <span class="hypothesis-sub">(${myReasonText})</span></p>
      <p id="adaptive-mission-card" class="adaptive-mission-card">${renderAdaptiveMissionGuide(firstB)}</p>
    </div>
    <div class="exp-tab-bar" role="group" aria-label="실험 묶음 선택">
      <button type="button" data-explore-tab="core" class="secondary-btn exp-tab-btn ${exploreTab === 'core' ? 'quick-denom-active' : ''}" aria-pressed="${exploreTab === 'core'}">핵심 비교 (실험 1·2)${coreDone ? '\u00a0✓' : ''}</button>
      <button type="button" data-explore-tab="concept" class="secondary-btn exp-tab-btn ${exploreTab === 'concept' ? 'quick-denom-active' : ''}" aria-pressed="${exploreTab === 'concept'}">원리 실험 (실험 3·4)${conceptDone ? '\u00a0✓' : ''}</button>
      <button type="button" data-explore-tab="life" class="secondary-btn exp-tab-btn ${exploreTab === 'life' ? 'quick-denom-active' : ''}" aria-pressed="${exploreTab === 'life'}">수직선·실생활 (실험 5·6·7)${lifeDone ? '\u00a0✓' : ''}</button>
      <button type="button" data-explore-tab="all" class="secondary-btn exp-tab-btn ${exploreTab === 'all' ? 'quick-denom-active' : ''}" aria-pressed="${exploreTab === 'all'}">모두 펼치기</button>
    </div>
    ${showCore ? `<div class="exp-core-grid"><section class="experiment-box" aria-label="실험 1 조각 포개어 비교하기">
      <h3>실험 1 · 두 조각 포개어 대어 보기</h3>
      <button type="button" data-action="toggle-overlap" class="overlap-trigger-btn" aria-pressed="${showOverlap}">${showOverlap ? '포개어 비교한 결과 닫기' : '1/' + firstA + ' 조각과 1/' + firstB + ' 조각 포개어 비교하기'}</button>
      ${showOverlap ? `<div class="overlap-comparison" role="region" aria-label="조각 포개어 겹쳐 비교하기">
        <svg viewBox="0 0 600 92" role="img" aria-label="1/${firstA} 조각과 1/${firstB} 조각을 겹쳐 길이 차이를 비교한 그림"><rect x="0" y="8" width="600" height="74" rx="8" class="bar-track"/><rect x="0" y="14" width="${wA.toFixed(2)}" height="26" rx="4" class="bar-fill"/><rect x="0" y="46" width="${wB.toFixed(2)}" height="26" rx="4" class="bar-fill-2"/><rect x="${wB.toFixed(2)}" y="46" width="${diffW.toFixed(2)}" height="26" rx="4" class="bar-uneven" stroke="var(--lesson-error)" stroke-width="2" stroke-dasharray="4 2"/><line x1="${wB.toFixed(2)}" y1="10" x2="${wB.toFixed(2)}" y2="78" stroke="var(--lesson-error)" stroke-width="2.5" stroke-dasharray="4 3"/></svg><p class="bar-note">위: 1/${firstA} 한 조각 · 아래: 1/${firstB} 한 조각<br>빨간 점선만큼 1/${firstA}이 더 길어요!</p>
        <p class="answer"><strong>발견 1</strong>: 덜 나눈 <strong>1/${firstA}</strong> 조각이 <strong>1/${firstB}</strong> 조각보다 빨간 점선 칸만큼 확실히 더 깁니다!</p>
      </div>` : ''}
    </section>
    <section class="experiment-box" aria-label="실험 2 나누는 조각 수 바꿔 보기">
      <h3>실험 2 · 나누는 사람 수 바꿔 보기</h3>
      <p class="people-lead">똑같은 ${snackName()}를 몇 명이 나눌까요?</p>
      <div class="people-controls">
        <div class="quick-denom-bar" role="group" aria-label="나누는 사람 수 고르기">${quickDenomBtns}</div>
        <div class="people-step" role="group" aria-label="한 명씩 바꾸기">
          <button type="button" data-action="less" ${people <= DENOMINATOR_MIN ? 'disabled' : ''} aria-label="한 명 줄이기">−</button>
          <output id="explore-denom-output" aria-live="polite">${people}명이 나눔 (1/${people})</output>
          <button type="button" data-action="more" ${people >= DENOMINATOR_MAX ? 'disabled' : ''} aria-label="한 명 늘리기">＋</button>
        </div>
      </div>
      <div id="explore-exp2-bars" class="bar-pair">${barsHtml}</div>
      <p id="explore-cmp-badge" class="comparison-badge" aria-live="polite">${badgeHtml}</p>
      <div id="explore-discovery-2" aria-live="polite">${discoveryHtml}</div>
      <div class="visual-toolbar" role="group" aria-label="그림 모양 바꾸기">
        <button type="button" data-action="toggle-model" class="secondary-btn visual-btn" aria-pressed="${visualModel === 'circle'}">${visualModel === 'circle' ? '막대 모양' : '원형 모양'}</button>
        <button type="button" data-action="toggle-pattern" class="secondary-btn visual-btn" aria-pressed="${patternMode}">${patternMode ? '기본 색상' : '빗금 패턴'}</button>
      </div>
    </section></div>` : ''}
    ${showConcept ? `<div class="exp-grid-2col">
      <section class="experiment-box" aria-label="실험 3 단위분수 조각 모아 전체 1 채우기">
        <h3>실험 3 · 조각 모아 '전체 1' 채우기</h3>
        <div id="fill-whole-box">${renderFillWholeContent()}</div>
      </section>
      <section class="experiment-box fair-cut-box" aria-label="실험 4 공평하게 똑같이 나누기 조건 실험">
        <h3>실험 4 · 똑같이 나누어야 1/3</h3>
        <figure class="fair-cut-figure"><svg class="touchable-svg" tabindex="0" role="button" data-svg-action="toggle-fair-cut" viewBox="0 0 600 66" aria-label="${fairCutAligned ? '눈금을 똑같은 간격(200씩)으로 정렬해 바르게 3등분한 1/3 모형' : '눈금이 90, 260으로 똑같지 않게 잘려 크기가 서로 다른 3조각 모형'}"><rect x="0" y="10" width="600" height="44" rx="8" class="bar-track"/>${fairCutAligned ? barPart(10, 200, 44, 8) : barPart(10, 90, 44, 8, 'bar-uneven')}<line x1="${fairCutAligned ? 200 : 90}" y1="10" x2="${fairCutAligned ? 200 : 90}" y2="54" class="bar-gap"/><line x1="${fairCutAligned ? 400 : 260}" y1="10" x2="${fairCutAligned ? 400 : 260}" y2="54" class="bar-gap"/></svg><figcaption class="bar-note">${fairCutAligned ? '세 조각의 크기가 모두 똑같음 → 진짜 1/3!' : '조각 크기가 서로 다름 → 1/3이 아니에요!'}</figcaption></figure>
        <button type="button" data-action="toggle-fair-cut" class="secondary-btn" aria-pressed="${fairCutAligned}">${fairCutAligned ? '다르게 나눈 모습 보기' : '똑같은 간격으로 나누기'}</button>
        <p id="fair-cut-status" class="answer" role="status">${fairCutAligned ? '<strong>똑같이 나누기 성공!</strong> 전체를 <strong>똑같은 크기</strong>로 나누었을 때만 <strong>1/3</strong>이라고 부를 수 있어요!' : '조각 크기가 다르면 3조각 중 1조각이어도 <strong>1/3이 아닙니다</strong>. 똑같이 나누어 보세요!'}</p>
      </section>
    </div>` : ''}
    ${showLife ? `<section class="experiment-box flag-line-box" aria-label="실험 5 수직선 위에 단위분수 깃발 꽂기">
      <h3>실험 5 · 0~1 수직선 단위분수 깃발 꽂기</h3>
      <div class="flag-controls" role="group" aria-label="수직선 깃발 선택">${flagBtns}<button type="button" data-action="flag-all" class="secondary-btn">모두 꽂기</button><button type="button" data-action="flag-reset" class="secondary-btn">모두 빼기</button></div>
      ${renderFlagNumberLine()}
      <p id="flag-line-status" class="answer" role="status">${pinnedFlags.length >= 4 ? '<strong>한눈에 발견!</strong> 분모가 <strong>2 → 3 → 4 → 6 → 12</strong>로 커질수록 깃발이 <strong>0 쪽으로 가까워집니다!</strong>' : pinnedFlags.length ? '깃발을 더 눌러 분모가 커질수록 0과 1 중 어디에 가까워지는지 비교해 보세요!' : '0과 1 사이 어디에 꽂을지 먼저 생각해 보고, 분수를 눌러 깃발을 꽂아 보세요!'}</p>
    </section>
    <div class="exp-grid-2col">
      <section class="experiment-box trap-box" data-exp="6" aria-label="깜짝 실험 원래 전체 크기가 다를 때">
        <h3>실험 6 · 원래 ${snackName()} 전체 크기가 다르면?</h3>
        <button type="button" data-action="toggle-trap" class="secondary-btn" aria-pressed="${showTrapExperiment}">${showTrapExperiment ? '깜짝 실험 닫기' : '작은 간식의 1/2과 큰 간식의 1/4 비교하기'}</button>
        ${showTrapExperiment ? `<div class="trap-experiment-content" role="region" aria-label="전체 크기가 서로 다른 두 간식 비교"><svg viewBox="0 0 600 84" role="img" aria-label="작은 미니 간식의 1/2 조각(길이 100)과 특대형 간식의 1/4 조각(길이 140) 비교"><rect x="0" y="10" width="200" height="26" rx="6" class="bar-track"/>${barPart(10, 100, 26, 6)}<line x1="100" y1="10" x2="100" y2="36" class="bar-gap"/><rect x="0" y="46" width="560" height="26" rx="6" class="bar-track"/>${barPart(46, 140, 26, 6, 'bar-fill-2')}<line x1="140" y1="46" x2="140" y2="72" class="bar-gap"/><line x1="280" y1="46" x2="280" y2="72" class="bar-gap"/><line x1="420" y1="46" x2="420" y2="72" class="bar-gap"/></svg><p class="bar-note">위: 작은 미니 ${snackName()}의 1/2<br>아래: 특대형 ${snackName()}의 1/4 (더 큼!)</p><p class="answer"><strong>깜짝 발견!</strong> 원래 전체 크기가 다르면 <strong>1/4</strong>이 <strong>1/2</strong>보다 클 수도 있어요! 반드시 <strong>"전체 크기가 같다"</strong>는 약속이 필요합니다.</p></div>` : ''}
      </section>
      <section class="experiment-box reallife-box" aria-label="생활 속 숨은 단위분수 찾기">
        <h3>실험 7 · 시계(60분)·판초콜릿(12칸) 분수</h3>
        <button type="button" data-action="toggle-reallife" class="secondary-btn" aria-pressed="${showRealLife}">${showRealLife ? '생활 속 실험 닫기' : '1시간의 1/2(30분)과 1/4(15분), 12칸 초콜릿 보기'}</button>
        ${showRealLife ? `<div class="reallife-content" role="region" aria-label="시계판과 12칸 초콜릿 단위분수 비교"><div class="reallife-grid"><div class="reallife-item"><strong>1시간(60분) 시계판</strong><div class="reallife-svg-wrap"><svg viewBox="0 0 220 82" role="img" aria-label="1시간의 1/2(30분 반원)과 1/4(15분 부채꼴) 비교 시계판"><circle cx="55" cy="45" r="34" class="bar-track"/><path d="M 55 45 L 55 11 A 34 34 0 0 1 55 79 Z" class="bar-fill"/><circle cx="165" cy="45" r="34" class="bar-track"/><path d="M 165 45 L 165 11 A 34 34 0 0 1 199 45 Z" class="bar-fill-2"/></svg></div><div class="reallife-notes"><span>1/2시간 = 30분</span><span>1/4시간 = 15분</span></div><p><strong>1/2시간(30분) &gt; 1/4시간(15분)</strong></p></div><div class="reallife-item"><strong>12칸 판초콜릿</strong><div class="reallife-svg-wrap"><svg viewBox="0 0 220 82" role="img" aria-label="가로 4칸, 세로 3칸으로 모두 12칸인 판초콜릿의 1/3(가로 한 줄 4칸)과 1/4(세로 한 줄 3칸) 비교">${renderChocolate(10, 3)}${renderChocolate(120, 4)}</svg></div><div class="reallife-notes"><span>12칸의 1/3 = 4칸</span><span>12칸의 1/4 = 3칸</span></div><p><strong>1/3(4칸) &gt; 1/4(3칸)</strong></p></div></div></div>` : ''}
      </section>
    </div>` : ''}
    ${renderTeacherTools('explore')}
    <div class="actions next-step-bar">
      <button type="button" data-action="back" class="secondary-btn">← 이전 단계</button>
      <button type="button" data-action="next" class="primary-next-btn ${anyExpDone ? 'next-btn-ready' : ''}">내 생각 다시 점검하기 →</button>
    </div>
  </div>`;
}

/** 3단계: 2열 컴팩트 점검 카드 + 번개 미니게임 + 기차/추리 2열 퍼즐 + 하단 교사 독. */
function renderCheckPhase(): string {
  const { first: [firstA, firstB], transfer: [transferA, transferB] } = activeDenominators();
  const [againL, againR] = choiceOrder(firstA, firstB);
  const [transferL, transferR] = choiceOrder(transferA, transferB);

  const duelScore = duelRounds.filter(r => duelPicks[r.id] === r.answer).length;
  const duelRowsHtml = duelRounds.map(r => {
    const picked = duelPicks[r.id];
    const isCorrect = picked === r.answer;
    const teamTag = duelBattleMode ? (r.id % 2 === 0 ? ' · <b class="team-blue">청팀</b>' : ' · <b class="team-red">홍팀</b>') : '';
    return `<div class="duel-round-row">
      <span class="duel-round-badge">문제 ${r.id + 1}${teamTag}</span>
      <div class="duel-btn-pair" role="group" aria-label="문제 ${r.id + 1} 더 큰 분수 고르기">
        <button type="button" data-duel-round="${r.id}" data-duel-pick="left" class="secondary-btn duel-card-btn ${picked === 'left' ? pickedClass(isCorrect) : ''}" aria-pressed="${picked === 'left'}">1/${r.leftDenom} 조각</button>
        <span class="duel-vs">VS</span>
        <button type="button" data-duel-round="${r.id}" data-duel-pick="right" class="secondary-btn duel-card-btn ${picked === 'right' ? pickedClass(isCorrect) : ''}" aria-pressed="${picked === 'right'}">1/${r.rightDenom} 조각</button>
      </div>
      <span class="duel-result-tag" role="status">${picked === null ? '터치!' : isCorrect ? '정답!' : `1/${Math.min(r.leftDenom, r.rightDenom)}이 더 커요!`}</span>
    </div>`;
  }).join('');

  const tPool = currentTrainPool();
  const sortedTrain = [...tPool].sort((a, b) => a - b);
  const trainComplete = trainOrder.length === tPool.length;
  const trainCorrect = trainComplete && trainOrder[0] === sortedTrain[0] && trainOrder[1] === sortedTrain[1] && trainOrder[2] === sortedTrain[2];
  const trainStatusHtml = !trainComplete
    ? '가장 큰 조각부터 차례대로 눌러 1호차 → 2호차 → 3호차에 태워 보세요!'
    : trainCorrect
      ? `<strong>칙칙폭폭 출발!</strong> <strong>1/${sortedTrain[0]} &gt; 1/${sortedTrain[1]} &gt; 1/${sortedTrain[2]}</strong> 순서로 완벽하게 줄을 세웠어요!`
      : `<strong>다시 줄을 세워 볼까요?</strong> 분모가 작을수록 조각이 더 커요. 가장 큰 조각(1/${sortedTrain[0]})부터 태워 보세요!`;

  const mSet = currentMysterySet();
  const mysteryCorrect = mysteryDenomPick !== null && mysteryDenomPick > mSet.low && mysteryDenomPick < mSet.high;
  const mysteryStatusHtml = mysteryDenomPick === null
    ? `1/${mSet.low}보다 작고 1/${mSet.high}보다 큰 단위분수의 분모 □를 골라 보세요!`
    : mysteryCorrect
      ? `<strong>추리 성공!</strong> ${mSet.low} &lt; <strong>${mysteryDenomPick}</strong> &lt; ${mSet.high}이므로 <strong>1/${mSet.low} &gt; 1/${mysteryDenomPick} &gt; 1/${mSet.high}</strong>이 성립합니다!`
      : `<strong>다시 추리해 볼까요?</strong> ${mSet.low}과(와) ${mSet.high} 사이에 있는 분모 숫자를 골라 보세요!`;

  const allDuelPicked = duelRounds.every(r => duelPicks[r.id] !== null);
  const battleResultTag = allDuelPicked
    ? battleScores[0] > battleScores[1]
      ? ' · 청팀 승리!'
      : battleScores[1] > battleScores[0]
        ? ' · 홍팀 승리!'
        : ' · 무승부!'
    : '';

  return `<div class="step-card">
    <h2 tabindex="-1">다시 점검하기 · 내 생각 확인</h2>
    <div class="check-grid-2col">
      <section class="check-subcard" aria-label="같은 문제 다시 선택하기">
        <h3 id="again-title" tabindex="-1">1. 처음 문제 다시 고르기 (1/${againL}과 1/${againR})</h3>
        <p class="first-memory-tag">1단계 처음 생각: <strong>${choiceLabel(myChoices.first, firstA, firstB)}</strong></p>
        ${renderChoiceButtons('again', firstA, firstB)}
        ${renderInstantFeedback('again', firstA, firstB)}
        ${renderAgainVisual(againL, againR)}
        ${renderConfidencePicker('again')}
      </section>
      <section class="check-subcard" aria-label="한 걸음 더 새로운 응용 문제">
        <h3 id="transfer-title" tabindex="-1">2. 응용 문제 도전 (<strong>1/${transferL}</strong>과 <strong>1/${transferR}</strong>)</h3>
        ${renderTransferVisual(transferL, transferR)}
        ${renderChoiceButtons('transfer', transferA, transferB)}
        ${renderInstantFeedback('transfer', transferA, transferB)}
      </section>
    </div>
    <details class="fold-box" data-fold="games" ${gamesOpen ? 'open' : ''}>
    <summary data-fold-title="games">더 해 보기 · 분수 게임 3가지</summary>
    <section class="check-subcard duel-game-box" aria-label="번개 미니게임 더 큰 단위분수 찾기">
      <div class="duel-header-row">
        <h3>번개 미니게임 · 더 큰 분수 고르기</h3>
        <div class="duel-header-actions">
          <button type="button" id="duel-battle-toggle" data-action="toggle-duel-battle" class="secondary-btn" aria-pressed="${duelBattleMode}">${duelBattleMode ? '1:1 대결 켜짐' : '1:1 대결 모드'}</button>
          <button type="button" data-action="duel-shuffle" class="secondary-btn">새 문제 ${duelBattleMode ? 4 : 3}개</button>
        </div>
      </div>
      ${duelBattleMode ? `<div id="duel-battle-board" class="duel-battle-board" role="status"><b class="team-blue">청팀 ${battleScores[0]}점</b> <span class="battle-vs">VS</span> <b class="team-red">홍팀 ${battleScores[1]}점</b>${battleResultTag}</div>` : ''}
      <div class="duel-rounds-list">${duelRowsHtml}</div>
      <p class="duel-score-banner" role="status">점수: <strong>${duelScore} / ${duelRounds.length}</strong> ${duelScore === duelRounds.length ? '모두 맞혔어요!' : ''} · <span id="duel-streak-badge">연속 정답: ${duelStreak}개</span></p>
    </section>
    <div class="check-grid-2col">
      <section class="check-subcard train-puzzle-box" aria-label="분수 기차 줄 세우기 퍼즐">
        <div class="duel-header-row">
          <h3>분수 기차 (큰 조각부터 태우기)</h3>
          <button type="button" id="puzzle-shuffle-btn" data-action="puzzle-shuffle" class="secondary-btn">새 퍼즐</button>
        </div>
        <div class="train-pick-row" role="group" aria-label="기차에 태울 단위분수 고르기">
          ${tPool.map(d => `<button type="button" data-train-denom="${d}" class="secondary-btn train-pick-btn" ${trainOrder.includes(d) ? 'disabled' : ''}>1/${d} 태우기</button>`).join('')}
          <button type="button" data-action="train-reset" class="secondary-btn">다시</button>
        </div>
        <div class="train-cars" role="group" aria-label="분수 기차 칸">${[0, 1, 2].map(idx => `<div class="train-car">${idx + 1}호차: <strong>${trainOrder[idx] ? `1/${trainOrder[idx]}` : '빈칸'}</strong></div>`).join('<span class="train-link" aria-hidden="true">&gt;</span>')}</div>
        <p id="train-status" class="answer ${trainComplete ? feedbackClass(trainCorrect) : ''}" role="status">${trainStatusHtml}</p>
      </section>
      <section class="check-subcard mystery-quiz-box" aria-label="숨은 분모 추리 퀴즈">
        <h3>숨은 분모 추리 (<strong class="mystery-equation">1/${mSet.low} &gt; 1/□ &gt; 1/${mSet.high}</strong>)</h3>
        <div class="mystery-pick-row" role="group" aria-label="빈칸 분모 후보 고르기">${mSet.candidates.map(d => `<button type="button" data-mystery-denom="${d}" class="secondary-btn mystery-btn ${mysteryDenomPick === d ? pickedClass(mysteryCorrect) : ''}" aria-pressed="${mysteryDenomPick === d}">□ = ${d} (1/${d})</button>`).join('')}</div>
        <p id="mystery-status" class="answer ${mysteryDenomPick === null ? '' : feedbackClass(mysteryCorrect)}" role="status">${mysteryStatusHtml}</p>
      </section>
    </div>
    </details>
    ${renderTeacherTools('check', renderOptionalClassPoll('again', firstA, firstB) + renderOptionalClassPoll('transfer', transferA, transferB))}
    <div class="actions next-step-bar">
      <button type="button" data-action="back" class="secondary-btn">← 이전 단계</button>
      <button type="button" data-action="next" class="primary-next-btn ${myChoices.again && myChoices.transfer ? 'next-btn-ready' : ''}">오늘의 발견 결과 보기 →</button>
    </div>
  </div>`;
}

/** 재선택·응용 문제에 개인 선택이나 학급 거수 기록이 있으면 답한 것으로 본다. */
function isPollAnswered(poll: Poll): boolean {
  return myChoices[poll] !== null || hasPollInput(pollData[poll]);
}

/** 4단계: 성장 카드 + 규칙 + 스탬프 한 줄 + 접어 둔 편지·다음 차시 + 하단 교사 독. */
function renderResultPhase(): string {
  const stampEarned = isPollAnswered('again') && isPollAnswered('transfer');
  if (stampEarned) clearedUnits.add(selectedUnitId);
  const { first: [fA, fB], transfer: [tA, tB] } = activeDenominators();
  const [firstPair, transferPair] = [choiceOrder(fA, fB), choiceOrder(tA, tB)].map(([l, r]) => `(1/${l}과 1/${r})`);
  const story = storyDilemmas[selectedUnitId] ?? storyDilemmas.M01;
  const blankText = notebookBlankRevealed ? '작아집니다' : ruleChoice === 'bigger' ? '커집니다(?)' : ruleChoice === 'same' ? '같습니다(?)' : '______';

  const againCorrect = myChoices.again === correctChoiceForPoll('again');
  const transferCorrect = myChoices.transfer === correctChoiceForPoll('transfer');
  // 정답이 아니거나 '잘 모르겠다'를 고른 문제. 칭찬만 하지 않고 다시 볼 길을 준다. 바로 아래 빈칸의 답(작아집니다)은 말하지 않는다.
  const reviewPolls = (['again', 'transfer'] as const).filter(p => myChoices[p] !== null && myChoices[p] !== correctChoiceForPoll(p));
  const backTo = (['again', 'transfer'] as const).find(p => !isPollAnswered(p) || reviewPolls.includes(p));
  const growthMessage = !stampEarned
    ? '아직 답하지 않은 문제가 있어요. 3단계의 두 문제에 답하면 스탬프를 받아요!'
    : reviewPolls.length > 0
      ? `${againCorrect || transferCorrect ? '한 문제를 맞혔어요!' : '끝까지 실험하고 답했어요!'} 점선으로 두른 문제는 한 번 더 살펴볼까요?`
      : againCorrect && transferCorrect
        ? '최고예요! 단위분수의 크기를 비교하는 방법을 완벽하게 알아냈어요!'
        : '끝까지 스스로 실험하며 단위분수의 비밀을 탐구했어요!'; // 거수로만 답한 수업
  const journeyMark = (poll: 'again' | 'transfer', correct: boolean): string => correct ? 'journey-correct' : reviewPolls.includes(poll) ? 'journey-review' : '';
  const reviewTag = (poll: 'again' | 'transfer'): string => reviewPolls.includes(poll) ? ' <b>다시 볼 문제</b>' : '';

  const [firstPoll, againPoll, transferPoll] = [pollResult('first'), pollResult('again'), pollResult('transfer')];
  const people = (p: { right: number; n: number }): string => `${p.right}/${p.n}명`;
  const classSummaryParts: string[] = [];
  if (firstPoll && againPoll) {
    const diffPp = percentagePointChange(firstPoll.right / firstPoll.n, againPoll.right / againPoll.n, 1);
    classSummaryParts.push(`처음·재선택 정답(1/${fA}) 인원: <strong>${people(firstPoll)} → ${people(againPoll)}</strong> (${diffPp >= 0 ? '+' : ''}${diffPp.toFixed(1)}%p)`);
  } else if (firstPoll || againPoll) {
    // 한 번만 조사했으면 비교하지 않고 그 인원만 보여 준다
    classSummaryParts.push(`${firstPoll ? '처음' : '재선택'} 정답(1/${fA}) 인원: <strong>${people((firstPoll ?? againPoll)!)}</strong>`);
  }
  if (transferPoll) {
    classSummaryParts.push(`응용 문제 정답(1/${tA}, ${correctChoiceForPoll('transfer')}번) 인원: <strong>${people(transferPoll)}</strong>`);
  }
  const classSummaryHtml = classSummaryParts.length > 0
    ? `<p class="comparison"><strong>학급 집계 요약</strong>: ${classSummaryParts.join(' · ')}</p>`
    : '';

  const ruleFeedbackHtml = notebookBlankRevealed
    ? '<p class="answer feedback-correct" role="status"><strong>정답이에요!</strong> 더 많이 나눌수록 한 조각의 크기는 <strong>점점 작아집니다!</strong></p>'
    : ruleChoice === 'bigger' || ruleChoice === 'same'
      ? '<p class="answer feedback-hint" role="status"><strong>다시 골라 볼까요?</strong> 나누는 사람 수를 늘렸을 때 한 조각 크기가 어떻게 변했나요?</p>'
      : '';

  const letterReplyHtml = friendLetterChoice === 'correct'
    ? `<p id="letter-reply" class="answer feedback-correct" role="status"><strong>${story.friend}의 답장</strong>: "아하! 더 많은 사람이 나눌수록 한 조각이 작아지니까 분모가 작은 단위분수가 더 크구나. 고마워!"</p>`
    : friendLetterChoice === 'wrong'
      ? `<p id="letter-reply" class="answer feedback-hint" role="status">${story.friend}가 아직 헷갈려해요! 더 많이 나눌수록 한 조각이 어떻게 변했는지 다시 골라 볼까요?</p>`
      : '';

  const metacogHtml = `<p id="metacog-summary" class="metacog-summary"><strong>확신 온도 변화</strong>: 처음 <strong>[${CONFIDENCE_LABELS[confidence.first]}]</strong> → 실험 후 <strong>[${CONFIDENCE_LABELS[confidence.again]}]</strong></p>`;

  const bridgeStatusHtml = bridgeChoice === 'right'
    ? '<strong>정답이에요!</strong> 같은 <strong>1/5</strong> 조각을 더 많이 모은 <strong>3/5</strong>(3개)이 <strong>2/5</strong>(2개)보다 더 큽니다!'
    : bridgeChoice === 'left'
      ? '<strong>다시 살펴볼까요?</strong> 똑같은 <strong>1/5 조각</strong> 2개와 3개 중 어느 쪽이 더 길까요?'
      : '똑같은 1/5 조각을 2개 모은 2/5와 3개 모은 3/5 중 더 큰 쪽을 골라 보세요!';

  const allUnits = TOPICS;
  // 스탬프를 받지 않고 넘어가도 지금 이야기로 되돌아오지 않게, 다음 순서부터 찾는다.
  const currentIdx = allUnits.findIndex(u => u.id === selectedUnitId);
  const otherUnits = [...allUnits.slice(currentIdx + 1), ...allUnits.slice(0, currentIdx)];
  const nextUncleared = otherUnits.find(u => !clearedUnits.has(u.id)) ?? otherUnits[0];
  const stampsHtml = allUnits.map(u => {
    const title = u.title.split('·')[0].trim();
    return clearedUnits.has(u.id) ? `<strong class="stamp-item">${title} ✓</strong>` : `<span class="stamp-item">${title}</span>`;
  }).join('');

  return `<div class="step-card">
    ${stampEarned && reviewPolls.length === 0 ? `<div id="confetti-burst" class="confetti-burst" aria-hidden="true"><svg viewBox="0 0 600 28" preserveAspectRatio="none"><circle cx="45" cy="14" r="5" fill="#f59e0b"/><rect x="110" y="6" width="10" height="6" rx="2" fill="#3b82f6"/><circle cx="185" cy="18" r="6" fill="#10b981"/><rect x="260" y="5" width="12" height="6" rx="2" fill="#ec4899"/><circle cx="340" cy="16" r="5" fill="#8b5cf6"/><rect x="415" y="8" width="10" height="6" rx="2" fill="#f97316"/><circle cx="490" cy="12" r="6" fill="#06b6d4"/><rect x="550" y="6" width="10" height="6" rx="2" fill="#eab308"/></svg></div>` : ''}
    <h2 tabindex="-1">오늘의 발견 · 성장 카드와 스탬프</h2>
    <div class="solo-report-card" role="region" aria-label="내 생각의 성장 카드">
      <div class="praise-row">
        <p class="praise-badge">${growthMessage}</p>
        ${backTo ? `<button type="button" data-review-poll="${backTo}" class="secondary-btn">${stampEarned ? '3단계에서 다시 풀기' : '3단계로 돌아가기'}</button>` : ''}
      </div>
      <div class="growth-journey-grid">
        <div class="journey-step"><span class="journey-label">처음 생각 ${firstPair}</span><strong>${choiceLabel(myChoices.first, fA, fB)}</strong></div>
        <div class="journey-arrow" aria-hidden="true">→</div>
        <div class="journey-step ${journeyMark('again', againCorrect)}"><span class="journey-label">실험 후 ${firstPair}${reviewTag('again')}</span><strong>${choiceLabel(myChoices.again, fA, fB)} ${againCorrect ? '✓' : ''}</strong></div>
        <div class="journey-arrow" aria-hidden="true">→</div>
        <div class="journey-step ${journeyMark('transfer', transferCorrect)}"><span class="journey-label">응용 문제 ${transferPair}${reviewTag('transfer')}</span><strong>${choiceLabel(myChoices.transfer, tA, tB)} ${transferCorrect ? '✓' : ''}</strong></div>
      </div>
      ${metacogHtml}
      ${classSummaryHtml}
      ${renderBeforeAfterPollComparison()}
    </div>
    <div class="notebook-summary-card" role="region" aria-label="오늘 내가 발견한 규칙">
      <h3>오늘의 단위분수 규칙 완성하기</h3>
      <div class="notebook-line"><p>"같은 전체를 똑같이 더 많이 나눌수록(분모가 커질수록), 한 조각의 크기는 <strong class="notebook-blank">[ ${blankText} ]</strong>"</p></div>
      <div class="rule-word-cards" role="group" aria-label="빈칸에 들어갈 알맞은 말 고르기">
        <button type="button" data-rule-choice="bigger" class="secondary-btn rule-card-btn ${ruleChoice === 'bigger' ? 'rule-card-wrong' : ''}" aria-pressed="${ruleChoice === 'bigger'}">커집니다</button>
        <button type="button" data-rule-choice="smaller" data-action="toggle-notebook-blank" class="secondary-btn rule-card-btn ${notebookBlankRevealed ? pickedClass(true) : ''}" aria-pressed="${notebookBlankRevealed}">작아집니다</button>
        <button type="button" data-rule-choice="same" class="secondary-btn rule-card-btn ${ruleChoice === 'same' ? 'rule-card-wrong' : ''}" aria-pressed="${ruleChoice === 'same'}">같습니다</button>
      </div>
      ${ruleFeedbackHtml}
    </div>
    <div class="stamp-tour-board" role="region" aria-label="분수 탐구 스탬프"><h3>스탬프 ${clearedUnits.size} / ${allUnits.length}</h3>${stampsHtml}</div>
    <div class="fold-box more-box">
      <details data-fold="more" ${moreOpen ? 'open' : ''}><summary data-fold-title="more">더 해 보기 · 편지 쓰기, 다음 시간</summary></details>
      <div class="result-grid-2col">
      <div class="friend-letter-card" role="region" aria-label="고민하던 친구에게 보내는 설명 편지">
        <h3>${story.friend}에게 설명 편지 보내기</h3>
        <div class="letter-choice-list" role="group" aria-label="친구에게 보낼 설명 고르기">
          <button type="button" data-letter-choice="correct" class="secondary-btn letter-choice-btn ${friendLetterChoice === 'correct' ? pickedClass(true) : ''}" aria-pressed="${friendLetterChoice === 'correct'}">"같은 전체를 더 많이 나눌수록 한 조각의 크기는 작아지기 때문이야!"</button>
          <button type="button" data-letter-choice="wrong" class="secondary-btn letter-choice-btn ${friendLetterChoice === 'wrong' ? 'rule-card-wrong' : ''}" aria-pressed="${friendLetterChoice === 'wrong'}">"분모 숫자가 크면 한 조각의 크기도 항상 커지기 때문이야!"</button>
        </div>
        <div class="print-only letter-print-line">${friendLetterChoice === 'correct' ? '<p>"같은 전체를 더 많이 나눌수록 한 조각의 크기는 작아지기 때문이야!"</p>' : `<p class="write-line">${story.friend}에게:</p><p class="write-line"></p><p class="write-line"></p>`}</div>
        ${letterReplyHtml}
      </div>
      <div class="bridge-mission-card" role="region" aria-label="다음 시간 맛보기 분모가 같은 분수 비교">
        <h3>다음 시간 맛보기 · <strong>2/5와 3/5</strong></h3>
        <figure class="bridge-figure"><svg viewBox="0 0 600 84" role="img" aria-label="5등분 중 2조각을 칠한 2/5 막대와 3조각을 칠한 3/5 막대 비교"><rect x="0" y="8" width="600" height="28" rx="6" class="bar-track"/>${barPart(8, 240, 28, 6)}<line x1="120" y1="8" x2="120" y2="36" class="bar-gap"/><line x1="240" y1="8" x2="240" y2="36" class="bar-gap"/><line x1="360" y1="8" x2="360" y2="36" class="bar-gap"/><line x1="480" y1="8" x2="480" y2="36" class="bar-gap"/><rect x="0" y="46" width="600" height="28" rx="6" class="bar-track"/>${barPart(46, 360, 28, 6, 'bar-fill-2')}<line x1="120" y1="46" x2="120" y2="74" class="bar-gap"/><line x1="240" y1="46" x2="240" y2="74" class="bar-gap"/><line x1="360" y1="46" x2="360" y2="74" class="bar-gap"/><line x1="480" y1="46" x2="480" y2="74" class="bar-gap"/></svg><figcaption class="bar-note">위: 2/5 (1/5이 2개) · 아래: 3/5 (1/5이 3개)</figcaption></figure>
        <div class="bridge-choice-row" role="group" aria-label="2/5와 3/5 중 더 큰 분수 고르기">
          <button type="button" data-bridge-pick="left" class="secondary-btn ${bridgeChoice === 'left' ? 'rule-card-wrong' : ''}" aria-pressed="${bridgeChoice === 'left'}">2/5가 더 크다</button>
          <button type="button" data-bridge-pick="right" class="secondary-btn ${bridgeChoice === 'right' ? pickedClass(true) : ''}" aria-pressed="${bridgeChoice === 'right'}">3/5가 더 크다</button>
        </div>
        <p id="bridge-status" class="answer ${bridgeChoice ? feedbackClass(bridgeChoice === 'right') : ''}" role="status">${bridgeStatusHtml}</p>
      </div>
      </div>
    </div>
    <div class="print-certificate-box print-only" role="region" aria-label="단위분수 탐구 박사 인증서 서명란">
      <p class="cert-title">단위분수 탐구 박사 인증서 · 배움 공책 붙임용</p>
      <p class="write-line">학번·이름:</p>
      <p class="write-line">오늘 나의 소감:</p>
      <p class="write-line"></p>
    </div>
    ${renderTeacherTools('result')}
    <div class="actions next-step-bar">
      <button type="button" data-action="back" class="secondary-btn">← 이전 단계</button>
      <button type="button" data-action="print-summary" class="secondary-btn">결과 인쇄</button>
      <button type="button" data-action="next-unit" data-next-unit-id="${nextUncleared.id}" class="primary-next-btn">다음 이야기(${nextUncleared.title.split('·')[0].trim()}) →</button>
      <button type="button" data-action="restart" class="secondary-btn">다시 하기</button>
    </div>
  </div>`;
}

function body(): string {
  switch (phase) {
    case 'start': return renderStartPhase();
    case 'think': return renderThinkPhase();
    case 'explore': return renderExplorePhase();
    case 'check': return renderCheckPhase();
    case 'result': return renderResultPhase();
  }
}

// ─── 위쪽 줄: 이야기로 돌아가기 · 4단계 · 메뉴 ────────────────────

const menuItem = (icon: keyof typeof ICONS, label: string, attrs: string, on?: boolean): string =>
  `<button type="button" ${attrs}${on === undefined ? '' : ` aria-pressed="${on}"`}>${ICONS[icon]}<b>${label}</b></button>`;

/** 자주 쓰지 않는 단추는 모두 메뉴에 모은다. 켜고 끄는 것은 단추 이름은 그대로 두고 켜짐 표시만 바뀐다. */
function renderMenu(): string {
  return `<details class="menu"><summary id="menu-btn">메뉴</summary>
    <div class="menu-panel">
      <p>화면</p>
      ${menuItem('text', '글씨 크게', 'id="scale-toggle"', isLargeScale())}
      ${menuItem('moon', '어두운 화면', 'id="theme-toggle"', isDarkTheme())}
      ${menuItem('board', '수업 화면', 'id="board-toggle"', isBoardMode())}
      <p>수업</p>
      ${phase === 'start' ? '' : menuItem('tools', '선생님 도구', 'data-action="open-tools"')}
      ${phase === 'think' ? menuItem('hint', '눈금 힌트', 'data-action="toggle-spoiler"', spoilerPreview) : ''}
      ${menuItem('qr', 'QR 보여 주기', 'id="qr-share-btn" data-action="toggle-qr-modal"')}
      ${menuItem('sound', '효과음', 'id="sound-toggle"', soundEnabled)}
      ${installHidden() ? '' : menuItem('install', '앱 설치', 'data-action="ys-install"')}
    </div>
  </details>`;
}

function renderPageHeader(): string {
  const now = order.indexOf(phase);
  const steps = order.slice(1).map((p, i) => {
    const at = i + 1;
    const label = at === now ? `${at} ${phaseLabels[p]}` : String(at);
    return `<button type="button" class="step-pill ${at < now ? 'done' : at === now ? 'current' : ''}" data-step-index="${i}" aria-current="${at === now ? 'step' : 'false'}" aria-label="${at}단계 ${phaseLabels[p]}" title="${phaseLabels[p]}"><span>${label}</span></button>`;
  }).join('');
  return `<header data-at="${now}">
    <h1>${LOGO}생각의 갈림길</h1>
    ${now ? `<button type="button" class="home-btn" data-action="home"><i>← </i><span>다른 </span>이야기</button><nav aria-label="탐구 4단계 진행">${steps}</nav>` : ''}
    ${renderMenu()}
  </header>`;
}

/** 메뉴 밖을 누르거나 초점이 밖으로 나가면 메뉴를 접는다. */
function closeMenu(event?: Event) {
  const menu = app.querySelector<HTMLDetailsElement>('.menu[open]');
  if (!menu || (event && menu.contains(event.target as Node))) return;
  const el = document.activeElement as HTMLElement | null;
  // 접힌 단추에 초점이 남으면 스페이스가 그 단추를 다시 누른다. 키보드로 쓰던 중이면 메뉴 단추로 보낸다.
  if (menu.contains(el)) {
    if (el!.matches(':focus-visible')) menu.querySelector('summary')!.focus();
    else el!.blur();
  }
  menu.open = false;
}
for (const type of ['click', 'focusin']) document.addEventListener(type, closeMenu);

/** 키보드로 조작 중인 요소를 다시 그린 화면에서 찾기 위한 선택자. 마우스·터치 조작이면 빈 문자열. */
function keyboardFocusSelector(): string {
  const el = document.activeElement;
  if (!el || el === app || !app.contains(el) || !el.matches(':focus-visible')) return '';
  if (el.id) return `#${CSS.escape(el.id)}`;
  const data = el.getAttributeNames().filter(name => name.startsWith('data-'));
  if (data.length > 0) return el.localName + data.map(name => `[${name}="${CSS.escape(el.getAttribute(name) ?? '')}"]`).join('');
  const poll = el.closest<HTMLElement>('[data-poll-details]')?.dataset.pollDetails;
  return poll && el.localName === 'summary' ? `[data-poll-details="${poll}"] > summary` : '';
}

/** 다시 그린 뒤 키보드 위치 복원. 버튼이 사라졌거나 비활성이면 가까운 버튼, 없으면 단계 제목으로 보낸다. */
function restoreKeyboardFocus(selector: string) {
  let el = app.querySelector<HTMLElement>(selector);
  el = el?.closest('.menu')?.querySelector('summary') ?? el; // 메뉴는 다시 그리면 접히므로 메뉴 단추로 보낸다
  const target = el?.matches(':disabled') ? el.parentElement?.querySelector<HTMLElement>('button:enabled') : el;
  (target ?? app.querySelector<HTMLElement>('#step h2'))?.focus({ preventScroll: Boolean(target) });
}

// 인원(3/25명)과 글자 수(0/200자)는 분수가 아니므로 뺀다
const FRACTION = '\\d+/(?:\\d+|□)(?![\\d자명])';
const readFractions = (text: string): string => text.replace(new RegExp(FRACTION, 'g'), f => {
  const [top, bottom] = f.split('/');
  return `${bottom === '□' ? '네모' : bottom}분의 ${top}`;
});

/** 화면의 1/3을 교과서처럼 위아래로 쌓고, 화면 읽기 프로그램에는 "3분의 1"로 알린다. */
function stackFractions() {
  app.querySelectorAll('[aria-label*="/"]').forEach(el => el.setAttribute('aria-label', readFractions(el.getAttribute('aria-label')!)));
  const walker = document.createTreeWalker(app, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (/\d\/[\d□]/.test(node.data) && !node.parentElement!.closest('svg, textarea')) found.push(node);
  }
  for (const node of found) {
    const parts = node.data.split(new RegExp(`(${FRACTION})`)).map((part, i) => {
      if (i % 2 === 0) return part;
      const el = document.createElement('span');
      el.className = 'frac';
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', readFractions(part));
      const [top, bottom] = part.split('/');
      el.innerHTML = `<span>${top}</span><i>/</i><span>${bottom}</span>`;
      return el;
    });
    if (parts.length === 1) continue;
    // 가로로 늘어놓는 칸에서는 글과 분수가 따로 떨어지지 않게 한 덩어리로 묶는다
    if (getComputedStyle(node.parentElement!).display.includes('flex')) {
      const line = document.createElement('span');
      line.append(...parts);
      node.replaceWith(line);
    } else {
      node.replaceWith(...parts);
    }
  }
}
// 화면이 어떤 길로 바뀌어도 그려지기 전에 한곳에서 처리한다
new MutationObserver(stackFractions).observe(app, { childList: true, subtree: true, characterData: true });

/** 단계 이동은 모두 이곳을 거친다. 없는 단계면 그대로 둔다. */
function goToStep(idx: number) {
  if (!order[idx]) return;
  stopSpeech();
  stopTalkCountdown();
  if (!idx || phase === 'start') closeQr(); // 첫 화면과 이야기 화면은 QR 주소가 다르다
  phase = order[idx];
  error = '';
  render(true);
  window.scrollTo?.({ top: 0 });
}

// ─── 기기의 '뒤로'로 이전 단계 가기 ───────────────────────────────
// 브라우저 기록을 단계와 맞춰 쌓는다. 3단계라면 이야기 고르기→1→2→3이 쌓여 있어 '뒤로'가 늘 바로 앞 화면으로 가고,
// 이야기 고르기에서만 앱을 나간다. QR로 1단계부터 열었어도 앞에 이야기 고르기를 쌓아 둔다.
// 기록에는 단계 번호만 남기고 답은 남기지 않는다. 주소도 바꾸지 않는다.
const STEP_KEY = 'thinking-step';
// 기록을 옮기는 중이거나 나가는 중. 새로고침했으면 다 열린 뒤에 처음 화면으로 맞춘다.
// 새로 열었을 때는 바로 쌓는다. 인터넷이 느리면 다 열리기 전에도 단계를 옮길 수 있다.
let historyBusy = !!history.state;

const historyStep = (): number => Number(history.state?.[STEP_KEY]) || 0;

function syncHistory() {
  if (historyBusy) return;
  const [now, want] = [historyStep(), order.indexOf(phase)];
  if (now > want) {
    historyBusy = true; // 끝나면 popstate가 온다
    history.go(want - now);
  }
  for (let i = now + 1; i <= want; i++) history.pushState({ [STEP_KEY]: i }, '');
}

function render(focus = false) {
  const focusSelector = focus ? '' : keyboardFocusSelector();
  if (phase !== 'check' && (visualModel === 'numberline' || visualModel === 'cup')) {
    visualModel = 'bar';
  }
  const currentLabel = phaseLabels[phase];
  app.innerHTML = [
    renderPageHeader(),
    renderQrModalBox(),
    `<section id="step" role="region" aria-label="${currentLabel}">${body()}<p id="error" role="alert">${error}</p></section>`,
    `<div id="step-announce" class="sr-only" aria-live="assertive" role="status"></div>`,
    '<footer>활동 내용은 현재 브라우저 메모리에만 머물며 외부로 전송·저장되지 않습니다.<p class="ys-credit">© 2026 엽쌤. All rights reserved. · <a href="https://gmlduqzhd123-lab.github.io/YScode/">엽쌤의 다른 앱 보기 →</a></p></footer>',
  ].join('');

  const [fA, fB] = activeDenominators().first;
  aiPanel?.sync(phase === 'think', fA, fB, selectedUnitId === 'M01' && !customPair ? '리본' : snackName());
  // 분수를 위아래로 쌓아 높이를 정한 뒤에 초점을 옮긴다. 나중에 쌓으면 그만큼 화면이 밀린다.
  stackFractions();
  if (focus) {
    app.querySelector<HTMLElement>('#step h2')?.focus();
    const announce = app.querySelector('#step-announce');
    if (announce) announce.textContent = `${phaseLabels[phase]} 화면으로 이동했습니다.`;
  } else if (focusSelector) {
    restoreKeyboardFocus(focusSelector);
  }
  syncHistory();
}

function updateClassPollStatusesDOM() {
  const { first: [fA, fB], transfer: [tA, tB] } = activeDenominators();
  app.querySelectorAll<HTMLElement>('.class-poll-status[data-status-poll]').forEach(el => {
    const p = el.dataset.statusPoll as Poll;
    el.textContent = formatClassPollStatus(p);
  });
  app.querySelectorAll<HTMLElement>('.live-poll-chart[data-chart-poll]').forEach(el => {
    const p = el.dataset.chartPoll as Poll;
    const [dA, dB] = p === 'transfer' ? [tA, tB] : [fA, fB];
    el.outerHTML = renderLivePollChart(p, dA, dB);
  });
  app.querySelectorAll<HTMLInputElement>('input[data-participants-input]').forEach(el => {
    if (el !== document.activeElement && el.value !== participantsRaw) {
      el.value = participantsRaw;
    }
  });
}

// ─── 이벤트 핸들러 ───────────────────────────────────────────────

/** 접는 칸의 열림 상태를 기억해 다시 그릴 때 그대로 둔다. */
function rememberFold(details: HTMLElement, open: boolean) {
  const { fold, pollDetails } = details.dataset;
  if (fold === 'tools') {
    teacherToolsOpen = open;
    teacherToolsUsed ||= open; // 한 번 쓰면 1단계에도 둔다
  }
  else if (fold === 'more') moreOpen = open;
  else if (fold) gamesOpen = open;
  else if (pollDetails) classPollOpen[pollDetails as Poll] = open;
}

app.addEventListener('toggle', event => {
  const details = event.target;
  if (details instanceof HTMLDetailsElement) rememberFold(details, details.open);
}, true);

// toggle 알림은 늦게 온다. 그 전에 다시 그리면 칸이 도로 닫히고 키보드 위치도 사라지므로, 누르는 순간 먼저 기억한다.
app.addEventListener('click', event => {
  const details = (event.target as HTMLElement).closest('summary')?.parentElement;
  if (details instanceof HTMLDetailsElement) rememberFold(details, !details.open);
}, true);

app.addEventListener('input', event => {
  const target = event.target as HTMLInputElement;

  if (target.id === 'participants' || target.dataset.participantsInput) {
    participantsRaw = target.value;
    const p = (target.dataset.participantsInput || 'first') as Poll;
    classPollOpen[p] = true;
    updateClassPollStatusesDOM();
    return;
  }

  if (target.dataset.count && target.dataset.countPoll) {
    if (pollBlind) return;
    const p = target.dataset.countPoll as Poll;
    const ch = target.dataset.count as Choice;
    pollData[p] ??= emptyCounts();
    pollData[p]![ch] = target.value;
    classPollOpen[p] = true;
    updateClassPollStatusesDOM();
  }
});

// 단축키 지원 (Alt+←, Alt+→, 무선 프리젠터 PageDown/PageUp, Space 액션, 1~4 숫자키)
window.addEventListener('keydown', event => {
  if (event.repeat || document.querySelector('dialog[open]')) return;
  const activeEl = document.activeElement as HTMLElement | null;
  const activeTag = activeEl?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

  if ((event.key === 'Enter' || event.key === ' ') && activeEl && (activeEl.hasAttribute('data-fill-slice') || activeEl.hasAttribute('data-svg-flag') || activeEl.hasAttribute('data-svg-action'))) {
    event.preventDefault();
    activeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return;
  }

  if (event.key === 'Escape') return closeMenu();

  const idx = order.indexOf(phase);

  if (!event.altKey && !event.ctrlKey && !event.metaKey) {
    if (['1', '2', '3', '4'].includes(event.key)) {
      if (phase === 'think' || phase === 'check') {
        const inTransfer = (document.activeElement as HTMLElement | null)?.closest('[aria-label="한 걸음 더 새로운 응용 문제"]') !== null;
        const targetPoll: Poll = phase === 'think' ? 'first' : inTransfer ? 'transfer' : 'again';
        const ch = CHOICES[Number(event.key) - 1];
        if (ch) {
          pickChoice(targetPoll, ch);
        }
      }
      return;
    }
    if (event.key === 'PageDown' && idx < order.length - 1) {
      event.preventDefault();
      goToStep(idx + 1);
      return;
    }
    if (event.key === 'PageUp' && idx > 0) {
      event.preventDefault();
      goToStep(idx - 1);
      return;
    }
    if (event.key === ' ' && (activeTag === 'BODY' || activeTag === 'MAIN' || activeTag === 'H2')) {
      event.preventDefault();
      if (phase === 'think') toggleHint();
      else if (phase === 'explore') showOverlap = !showOverlap;
      else if (phase === 'result') notebookBlankRevealed = !notebookBlankRevealed;
      playSound('click');
      render();
      return;
    }
  }

  if (!event.altKey) return;

  if (event.key === 'ArrowRight' && idx < order.length - 1) {
    event.preventDefault();
    goToStep(idx + 1);
  } else if (event.key === 'ArrowLeft' && idx > 0) {
    event.preventDefault();
    goToStep(idx - 1);
  }
});

function pickChoice(poll: Poll, ch: Choice) {
  const asked = app.querySelector('.followup-zone');
  myChoices[poll] = ch;
  error = '';
  playSound(poll !== 'first' && ch === correctChoiceForPoll(poll) ? 'correct' : 'click');
  render();
  if (poll !== 'first') return;
  // 처음 고르면 아래에 묻는 칸이 생긴다. 화면 밖이면 보이는 곳까지만 내리고, 화면을 못 보는 학생에게는 말로 알린다.
  if (!asked) app.querySelector(innerWidth < 700 ? '[data-reason]' : '.after')!.scrollIntoView({ block: 'nearest' });
  app.querySelector('#step-announce')!.textContent = `${ch}를 골랐어요. 왜 그렇게 생각했나요?`;
}

// '다음'을 톡톡 두 번 누르면 두 번째 누름이 바뀐 화면의 같은 자리에 들어간다.
// 앞의 누름으로 단계·창·메뉴가 바뀌었고, 같은 자리를 0.6초 안에 이어서 누른 것만 무시한다.
// 브라우저가 세는 횟수(detail)는 아이패드나 터치를 마우스로 보내는 칠판에서 늘지 않아 시간과 자리로 본다.
const screenKey = (): string => phase + ['dialog[open]', '.menu[open]', '.after'].filter(s => document.querySelector(s));
let lastTap = { screen: '', at: 0, x: 0, y: 0 };
function skipRepeatedTap(event: MouseEvent) {
  if (event.detail === 0) return; // 키보드로 누른 것
  const { timeStamp: at, clientX: x, clientY: y } = event;
  if (at - lastTap.at < 600 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30 && lastTap.screen !== screenKey()) {
    event.preventDefault(); // mousedown에서 막아야 키보드 위치도 옮겨 가지 않는다
    event.stopPropagation();
    lastTap.at = at;
  } else if (event.type === 'click') {
    closeMenu(event); // 열린 메뉴의 바깥을 눌렀으면 접힌 뒤의 화면을 적는다
    lastTap = { screen: screenKey(), at, x, y };
  }
}
window.addEventListener('mousedown', skipRepeatedTap, true);
window.addEventListener('click', skipRepeatedTap, true);

app.addEventListener('click', async event => {
  const targetEl = event.target as HTMLElement;

  const fillSliceEl = targetEl.closest<SVGElement>('[data-fill-slice]');
  if (fillSliceEl && fillSliceEl.dataset.fillSlice) {
    filledPieces = Math.max(1, Math.min(exploreDenominator, Number(fillSliceEl.dataset.fillSlice)));
    playSound(filledPieces === exploreDenominator ? 'fanfare' : 'click');
    render();
    return;
  }

  const svgFlagEl = targetEl.closest<SVGElement>('[data-svg-flag]');
  if (svgFlagEl && svgFlagEl.dataset.svgFlag) {
    const d = Number(svgFlagEl.dataset.svgFlag);
    pinnedFlags = pinnedFlags.includes(d) ? pinnedFlags.filter(x => x !== d) : [...pinnedFlags, d];
    playSound('click');
    render();
    return;
  }

  const svgActionEl = targetEl.closest<SVGElement>('[data-svg-action]');
  if (svgActionEl && svgActionEl.dataset.svgAction) {
    const svgAct = svgActionEl.dataset.svgAction;
    if (svgAct === 'toggle-fair-cut') {
      fairCutAligned = !fairCutAligned;
      playSound(fairCutAligned ? 'correct' : 'click');
      render();
      return;
    }
  }

  const button = targetEl.closest<HTMLButtonElement>('button');
  if (!button) return;

  // 효과음·어두운 화면·큰 글씨·수업 화면
  const press = (on: boolean) => button.setAttribute('aria-pressed', String(on));
  if (button.id === 'sound-toggle') {
    soundEnabled = !soundEnabled;
    if (!soundEnabled) {
      stopSpeech();
      stopSounds();
    }
    press(soundEnabled);
    if (soundEnabled) playSound('click');
    saveSetting({ sound: soundEnabled });
    return;
  }

  if (button.id === 'theme-toggle') {
    const nextTheme = isDarkTheme() ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', nextTheme);
    press(nextTheme === 'dark');
    saveSetting({ theme: nextTheme });
    return;
  }

  if (button.id === 'board-toggle') {
    const on = !isBoardMode();
    setBoardMode(on);
    closeMenu();
    try {
      if (on) await document.documentElement.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // 전체 화면을 막은 기기에서도 넓은 배치는 그대로 쓴다.
    }
    return;
  }

  if (button.id === 'scale-toggle') {
    const nextScale = isLargeScale() ? 'normal' : 'large';
    document.documentElement.setAttribute('data-scale', nextScale);
    press(nextScale === 'large');
    saveSetting({ scale: nextScale });
    return;
  }

  // 4단계에서 다시 볼 문제나 답하지 않은 문제로 바로 돌아간다.
  // 보기가 아니라 문제 제목에 초점을 둔다. 이어서 엔터나 스페이스를 눌러도 답이 골라지지 않게 하려는 것이다.
  const reviewPoll = button.dataset.reviewPoll;
  if (reviewPoll) {
    goToStep(order.indexOf('check'));
    const title = app.querySelector<HTMLElement>(`#${reviewPoll}-title`);
    title?.closest('section')?.scrollIntoView({ block: 'start' });
    title?.focus({ preventScroll: true });
    return;
  }

  // 상단 4단계 탭 직접 클릭 이동
  if (button.dataset.stepIndex !== undefined) {
    goToStep(Number(button.dataset.stepIndex) + 1);
    return;
  }

  // 1단계·3단계 확신 온도계 선택
  if (button.dataset.confPoll && button.dataset.confLevel) {
    const p = button.dataset.confPoll as 'first' | 'again';
    const lvl = button.dataset.confLevel as ConfidenceLevel;
    confidence[p] = lvl;
    playSound('click');
    render();
    return;
  }

  // 2단계 실험 카테고리 탭 전환
  if (button.dataset.exploreTab) {
    exploreTab = button.dataset.exploreTab as 'all' | 'core' | 'concept' | 'life';
    playSound('click');
    render();
    return;
  }

  // 2단계 수직선 단위분수 깃발 꽂기/빼기
  if (button.dataset.flagDenom !== undefined) {
    const d = Number(button.dataset.flagDenom);
    if (pinnedFlags.includes(d)) {
      pinnedFlags = pinnedFlags.filter(x => x !== d);
    } else {
      pinnedFlags = [...pinnedFlags, d];
    }
    playSound('click');
    render();
    return;
  }

  // 3단계 숨은 분모 추리 퀴즈 선택
  if (button.dataset.mysteryDenom !== undefined) {
    const d = Number(button.dataset.mysteryDenom);
    const mSet = currentMysterySet();
    mysteryDenomPick = d;
    playSound(d > mSet.low && d < mSet.high ? 'correct' : 'click');
    render();
    return;
  }

  // 4단계 다음 시간 맛보기(2/5와 3/5) 선택
  if (button.dataset.bridgePick) {
    const pick = button.dataset.bridgePick as DuelPick;
    bridgeChoice = pick;
    playSound(pick === 'right' ? 'fanfare' : 'click');
    render();
    return;
  }

  // 시작 화면에서 이야기 고르기. 하던 이야기를 다시 누르면 고른 답을 그대로 두고 이어서 한다.
  const unitId = button.dataset.unitId;
  if (unitId) {
    if (unitId === selectedUnitId && !customPair) goToStep(1);
    else startStory(unitId, null);
    return;
  }

  // 2단계 맞춤 미션에서 해당 실험으로 이동
  if (button.dataset.gotoExp) {
    const no = Number(button.dataset.gotoExp);
    if (exploreTab !== 'all') exploreTab = no <= 2 ? 'core' : no <= 4 ? 'concept' : 'life';
    playSound('click');
    render();
    const box = app.querySelector<HTMLElement>(`.experiment-box[aria-label^="실험 ${no}"], .experiment-box[data-exp="${no}"]`);
    box?.scrollIntoView({ block: 'center' });
    box?.querySelector<HTMLElement>('button:enabled')?.focus({ preventScroll: true });
    return;
  }

  // 2단계 빠른 등분 인원 버튼 클릭
  if (button.dataset.quickDenom !== undefined) {
    playSound('click');
    setPeople(Number(button.dataset.quickDenom));
    return;
  }

  // 3단계 번개 미니게임 카드 선택
  if (button.dataset.duelRound !== undefined && button.dataset.duelPick) {
    const r = Number(button.dataset.duelRound);
    const pick = button.dataset.duelPick as DuelPick;
    if (duelPicks[r] === pick) return;
    duelPicks[r] = pick;
    const roundObj = duelRounds.find(item => item.id === r);
    if (roundObj && roundObj.answer === pick) {
      duelStreak++;
      playSound('correct');
    } else {
      duelStreak = 0;
    }
    battleScores = [
      duelRounds.filter(item => item.id % 2 === 0 && duelPicks[item.id] === item.answer).length,
      duelRounds.filter(item => item.id % 2 === 1 && duelPicks[item.id] === item.answer).length,
    ];
    render();
    return;
  }

  // 3단계 분수 기차 줄 세우기
  if (button.dataset.trainDenom !== undefined) {
    const denom = Number(button.dataset.trainDenom);
    const tPool = currentTrainPool();
    const sorted = [...tPool].sort((a, b) => a - b);
    if (!trainOrder.includes(denom) && trainOrder.length < tPool.length) {
      trainOrder = [...trainOrder, denom];
      if (trainOrder.length === 3 && trainOrder[0] === sorted[0] && trainOrder[1] === sorted[1] && trainOrder[2] === sorted[2]) {
        playSound('fanfare');
      } else {
        playSound('click');
      }
      render();
    }
    return;
  }

  // 4단계 단어 카드 규칙 퀴즈 선택
  if (button.dataset.ruleChoice) {
    const picked = button.dataset.ruleChoice as RuleChoice;
    ruleChoice = picked;
    notebookBlankRevealed = picked === 'smaller';
    if (notebookBlankRevealed) playSound('correct');
    render();
    return;
  }

  // 4단계 친구에게 보내는 설명 편지 선택
  if (button.dataset.letterChoice) {
    friendLetterChoice = button.dataset.letterChoice as LetterChoice;
    if (friendLetterChoice === 'correct') playSound('fanfare');
    render();
    return;
  }

  // 교사용 스마트보드 +1 / -1 거수 투표 카운터
  if (button.dataset.votePoll && button.dataset.voteChoice && button.dataset.voteDelta) {
    const p = button.dataset.votePoll as Poll;
    const ch = button.dataset.voteChoice as Choice;
    const delta = Number(button.dataset.voteDelta);
    pollData[p] ??= { A: '0', B: '0', C: '0', D: '0' };
    for (const c of CHOICES) {
      if (!/^(?:0|[1-9]\d*)$/.test(pollData[p]![c].trim())) pollData[p]![c] = '0';
    }
    const otherSum = CHOICES.filter(c => c !== ch).reduce((acc, c) => acc + (parseInt(pollData[p]![c], 10) || 0), 0);
    const currentVal = parseInt(pollData[p]![ch], 10) || 0;
    const maxForChoice = Math.max(0, MAX_PARTICIPANTS - otherSum);
    const nextVal = Math.max(0, Math.min(maxForChoice, currentVal + delta));
    pollData[p]![ch] = String(nextVal);
    const totalNow = otherSum + nextVal;
    const parsedN = parseParticipants(participantsRaw);
    if (!parsedN || totalNow > parsedN) {
      participantsRaw = String(Math.max(1, Math.min(MAX_PARTICIPANTS, totalNow)));
    }
    classPollOpen[p] = true;
    render();
    return;
  }

  // 4지선다 보기 1클릭 선택
  if (button.dataset.pickPoll && button.dataset.pickChoice) {
    pickChoice(button.dataset.pickPoll as Poll, button.dataset.pickChoice as Choice);
    return;
  }

  // 생각 이유 말풍선 선택
  if (button.dataset.reason !== undefined) {
    reasonSelected = button.dataset.reason;
    aiLinkedCardTitle = '';
    playSound('click');
    render();
    return;
  }

  const action = button.dataset.action;

  if (action === 'random-unit') {
    playSound('click');
    startStory(selectedUnitId, RANDOM_PAIR_POOL[randomPairIdx++ % RANDOM_PAIR_POOL.length] as [number, number]);
  } else if (action === 'home') {
    goToStep(0);
  } else if (action === 'open-tools') {
    teacherToolsOpen = teacherToolsUsed = true;
    render();
    app.querySelector<HTMLElement>('[data-fold-title="tools"]')!.focus({ preventScroll: true });
    app.querySelector('.teacher-tools')!.scrollIntoView({ block: 'nearest' });
  } else if (action === 'ys-install') {
    closeMenu();
    void openInstall(currentShareUrl());
  } else if (action === 'toggle-qr-modal' || action === 'close-qr') {
    qrModalOpen = !qrModalOpen;
    copyStatus = 'idle';
    copyRequest++;
    playSound('click');
    render();
  } else if (action === 'copy-share-url') {
    if (copyStatus === 'copying') return;
    const url = currentShareUrl();
    const request = ++copyRequest;
    copyStatus = 'copying';
    render();
    const copied = await copyLessonUrl(url, navigator.clipboard);
    // Ignore a late clipboard response after closing, resetting, or changing units.
    if (request !== copyRequest || !qrModalOpen || url !== currentShareUrl()) return;
    copyStatus = copied ? 'copied' : 'failed';
    if (copied) playSound('correct');
    render();
  } else if (action === 'toggle-duel-battle') {
    duelBattleMode = !duelBattleMode;
    if (duelBattleMode && duelRounds.length < 4) {
      duelRounds = [...duelRounds, { ...EXTRA_BATTLE_ROUND }];
    } else if (!duelBattleMode && duelRounds.length > 3) {
      duelRounds = duelRounds.slice(0, 3);
    }
    battleScores = [
      duelRounds.filter(item => item.id % 2 === 0 && duelPicks[item.id] === item.answer).length,
      duelRounds.filter(item => item.id % 2 === 1 && duelPicks[item.id] === item.answer).length,
    ];
    playSound('click');
    render();
  } else if (action === 'speak-story') {
    const canSpeak = window.speechSynthesis && 'SpeechSynthesisUtterance' in window;
    ttsNote = canSpeak ? '안 들리면 소리를 켜세요.' : CANNOT_SPEAK;
    playSound('click');
    render();
    if (!canSpeak) return;
    stopSpeech();
    const story = (storyDilemmas[selectedUnitId] ?? storyDilemmas.M01).badge;
    const u = new SpeechSynthesisUtterance(readFractions(`${story}. ${storyLead().replace(/"/g, '')} ${thinkQuestion()}`));
    u.lang = 'ko-KR';
    // 기기에 목소리가 없으면 읽지 못한다. 다시 누르거나 단계를 옮겨 멈춘 것은 실패가 아니다.
    u.onerror = event => {
      const note = app.querySelector('#tts-status');
      if (note && !['canceled', 'interrupted'].includes(event.error)) note.textContent = ttsNote = CANNOT_SPEAK;
    };
    window.speechSynthesis.speak(u);
  } else if (action === 'toggle-model') {
    visualModel = visualModel === 'circle' ? 'bar' : 'circle';
    render();
  } else if (action === 'toggle-spoiler') {
    toggleHint();
  } else if (action === 'toggle-pattern') {
    patternMode = !patternMode;
    playSound('click');
    render();
  } else if (action === 'toggle-fair-cut') {
    fairCutAligned = !fairCutAligned;
    playSound(fairCutAligned ? 'correct' : 'click');
    render();
  } else if (action === 'flag-all') {
    pinnedFlags = [...FLAG_DENOMS];
    playSound('fanfare');
    render();
  } else if (action === 'flag-reset') {
    pinnedFlags = [];
    playSound('click');
    render();
  } else if (action === 'talk-bell') {
    if (talkSecondsLeft > 0) {
      stopTalkCountdown();
      playSound('click');
      render();
    } else {
      stopTalkCountdown();
      talkFinished = false;
      talkSecondsLeft = talkDuration();
      playSound('click');
      render();
      talkInterval = setInterval(() => {
        talkSecondsLeft = Math.max(0, talkSecondsLeft - 1);
        if (talkSecondsLeft <= 0) talkFinished = true;
        const summaryEl = app.querySelector<HTMLElement>('#talk-summary');
        if (summaryEl) summaryEl.textContent = talkSummaryText();
        const bellBtn = app.querySelector<HTMLButtonElement>('#talk-bell-btn');
        if (bellBtn) {
          bellBtn.textContent = talkBellLabel();
          bellBtn.setAttribute('aria-pressed', String(talkSecondsLeft > 0));
          bellBtn.classList.toggle('talk-bell-done', talkSecondsLeft <= 0);
        }
        if (talkSecondsLeft <= 0) {
          stopTalkCountdown();
          talkFinished = true;
          if (summaryEl) summaryEl.textContent = talkSummaryText();
          playSound('bell');
        }
      }, 1000);
    }
  } else if (action === 'cycle-talk-duration') {
    talkDurationIdx = (talkDurationIdx + 1) % TALK_DURATIONS.length;
    if (talkSecondsLeft > 0) stopTalkCountdown();
    talkFinished = false;
    playSound('click');
    render();
  } else if (action === 'pick-group') {
    pickedGroup = ((pickedGroup ?? 0) % 6) + 1;
    playSound('click');
    render();
  } else if (action === 'toggle-numberline') {
    visualModel = visualModel === 'numberline' ? 'bar' : 'numberline';
    render();
  } else if (action === 'toggle-cup') {
    visualModel = visualModel === 'cup' ? 'bar' : 'cup';
    render();
  } else if (action === 'toggle-overlap') {
    showOverlap = !showOverlap;
    render();
  } else if (action === 'toggle-trap') {
    showTrapExperiment = !showTrapExperiment;
    render();
  } else if (action === 'toggle-reallife') {
    showRealLife = !showRealLife;
    render();
  } else if (action === 'toggle-poll-blind') {
    pollBlind = !pollBlind;
    const p = (button.dataset.targetPoll || 'first') as Poll;
    classPollOpen[p] = true;
    render();
  } else if (action === 'less' || action === 'more') {
    setPeople(Math.max(DENOMINATOR_MIN, Math.min(DENOMINATOR_MAX, peopleNow() + (action === 'more' ? 1 : -1))));
  } else if (action === 'fill-piece-add') {
    filledPieces = Math.min(exploreDenominator, filledPieces + 1);
    if (filledPieces === exploreDenominator) playSound('fanfare');
    else playSound('click');
    const fillWholeEl = app.querySelector<HTMLElement>('#fill-whole-box');
    if (fillWholeEl) fillWholeEl.innerHTML = renderFillWholeContent();
    syncExploreCompletionDOM();
  } else if (action === 'fill-piece-full') {
    filledPieces = exploreDenominator;
    playSound('fanfare');
    const fillWholeEl = app.querySelector<HTMLElement>('#fill-whole-box');
    if (fillWholeEl) fillWholeEl.innerHTML = renderFillWholeContent();
    syncExploreCompletionDOM();
  } else if (action === 'fill-piece-reset') {
    filledPieces = 1;
    const fillWholeEl = app.querySelector<HTMLElement>('#fill-whole-box');
    if (fillWholeEl) fillWholeEl.innerHTML = renderFillWholeContent();
    syncExploreCompletionDOM();
  } else if (action === 'duel-shuffle') {
    duelShuffleCount++;
    const pool = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const roundIds = duelBattleMode ? [0, 1, 2, 3] : [0, 1, 2];
    duelRounds = roundIds.map(id => {
      const i1 = (id * 3 + duelShuffleCount * 2 + duelStreak) % pool.length;
      const i2 = (i1 + id + (duelShuffleCount % 4) + 2) % pool.length;
      const leftDenom = pool[i1];
      const rightDenom = pool[i2] === leftDenom ? pool[(i2 + 1) % pool.length] : pool[i2];
      return {
        id,
        leftDenom,
        rightDenom,
        answer: leftDenom < rightDenom ? 'left' : 'right',
      };
    });
    duelPicks = { 0: null, 1: null, 2: null, 3: null };
    battleScores = [0, 0];
    playSound('click');
    render();
  } else if (action === 'puzzle-shuffle') {
    puzzleSetIdx = (puzzleSetIdx + 1) % TRAIN_POOLS.length;
    trainOrder = [];
    mysteryDenomPick = null;
    playSound('click');
    render();
  } else if (action === 'train-reset') {
    trainOrder = [];
    render();
  } else if (action === 'toggle-notebook-blank') {
    notebookBlankRevealed = true;
    render();
  } else if (action === 'fill-zeros') {
    const p = (button.dataset.targetPoll || 'first') as Poll;
    pollData[p] ??= emptyCounts();
    for (const ch of CHOICES) {
      if (!/^(?:0|[1-9]\d*)$/.test(pollData[p]![ch].trim())) pollData[p]![ch] = '0';
    }
    classPollOpen[p] = true;
    render();
  } else if (action === 'fill-sample') {
    const p = (button.dataset.targetPoll || 'first') as Poll;
    const n = parseParticipants(participantsRaw) ?? 20;
    const correctCh = correctChoiceForPoll(p);
    const wrongCh: Choice = correctCh === 'A' ? 'B' : 'A';
    const major = p === 'first' ? Math.round(n * 0.4) : Math.round(n * 0.8);
    const minor = p === 'first' ? Math.round(n * 0.45) : Math.round(n * 0.1);
    const c = Math.round(n * 0.05);
    const d = Math.max(0, n - major - minor - c);
    const nextCounts: RawCounts = { A: '0', B: '0', C: String(c), D: String(d) };
    nextCounts[correctCh] = String(major);
    nextCounts[wrongCh] = String(minor);
    pollData[p] = nextCounts;
    classPollOpen[p] = true;
    render();
  } else if (action === 'next' || action === 'back') {
    goToStep(order.indexOf(phase) + (action === 'next' ? 1 : -1));
  } else if (action === 'next-unit') {
    startStory(button.dataset.nextUnitId || 'M02', null);
  } else if (action === 'print-summary') {
    window.print();
  } else if (action === 'restart') {
    // 지금 이야기만 처음부터. 스탬프와 깜짝 분수(QR로 받은 분수)는 그대로 둔다.
    startStory(selectedUnitId, customPair);
  }
});

// Esc 등으로 전체 화면을 나가면 수업 화면 배치도 함께 끈다.
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && isBoardMode()) setBoardMode(false);
});

// ─── 세션 보호 ───────────────────────────────────────────────────
// 답이나 집계가 있을 때만, 실수로 닫거나 새로고침하기 전에 브라우저가 한 번 묻게 한다.
window.addEventListener('beforeunload', event => {
  const hasWork = clearedUnits.size > 0 || reasonSelected || ruleChoice
    || Object.values(myChoices).some(Boolean) || Object.values(pollData).some(hasPollInput);
  if (!hasWork) return;
  event.preventDefault();
  event.returnValue = true; // 예전 브라우저용
});
window.addEventListener('pagehide', () => {
  historyBusy = true; // 나가는 중에는 기록을 옮기지 않는다
  // 돌아왔을 때 남은 종이 이어서 울리지 않게 한다
  stopSounds();
  resetSession();
});
// 처음 열 때도 온다. 새로고침하면 화면은 처음으로 돌아가므로 기록도 맞춘다.
window.addEventListener('pageshow', event => {
  historyBusy = false;
  if (!event.persisted) return syncHistory();
  resetSession();
  window.scrollTo?.({ top: 0 });
});
window.addEventListener('popstate', () => {
  if (historyBusy) {
    historyBusy = false; // 앱이 스스로 옮긴 것. 그사이 단계가 또 바뀌었으면 다시 맞춘다
    syncHistory();
  } else if (order.indexOf(phase) !== historyStep()) {
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close());
    goToStep(historyStep());
  }
});
history.scrollRestoration = 'manual'; // 단계마다 길이가 달라 브라우저가 기억한 위치는 맞지 않는다

// ─── 초기 렌더 ───────────────────────────────────────────────────
const remembered = loadSettings();
if (remembered.theme) document.documentElement.setAttribute('data-theme', remembered.theme);
if (remembered.scale) document.documentElement.setAttribute('data-scale', remembered.scale);
soundEnabled = remembered.sound ?? true;
if (new URLSearchParams(window.location.search).get('scale') === 'large') document.documentElement.setAttribute('data-scale', 'large');
exploreDenominator = activeDenominators().first[1];
render();

// 게시된 주소(/Thinking/)에서만 오프라인 열기를 준비한다. 실패해도 수업에는 영향이 없다.
if (import.meta.env.BASE_URL !== '/' && !aiEnabled) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL;
    navigator.serviceWorker?.register(`${base}sw.js`, { scope: base, updateViaCache: 'none' }).catch(() => {});
  });
}

if (aiEnabled) {
  void import('./lesson-ai-panel').then(({ createLessonAiPanel }) => {
    aiPanel = createLessonAiPanel(app, (cardId, cardTitle) => {
      const mapped = cardId === 'A' ? '0' : cardId === 'B' ? '1' : '2';
      reasonSelected = mapped;
      aiLinkedCardTitle = cardTitle;
      render();
    });
    const [fA, fB] = activeDenominators().first;
    aiPanel.sync(phase === 'think', fA, fB, selectedUnitId === 'M01' && !customPair ? '리본' : snackName());
  });
}
