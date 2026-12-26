import { CHOICES, choiceOrder, emptyCounts, parseParticipants, percentagePointChange, validateCounts, withSubject, type Choice, type RawCounts } from './lesson-core';
import { MAX_PARTICIPANTS, DENOMINATOR_MIN, DENOMINATOR_MAX } from './constants';
import { topic as m01 } from './units/m01';
import { topic as m02 } from './units/m02';
import { topic as m03 } from './units/m03';
import './lesson.css';
import { loadSettings, saveSetting } from './settings';
import { askDialog, installHidden, openInstall } from './ys-kit';
import { EXPERIMENT_TILES, EXTRA_TILES, ICONS, LOGO, PERSON, UNIT_ICONS } from './lesson-icons';
import { createLessonQrSvg, copyLessonUrl } from './lesson-share';
import { barFractionSvg, renderChocolateSvg, renderClockSvg, renderFlagNumberLineSvg, renderOverlaySvg, type VisualModel } from './lesson-svg';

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
// '다음'과 '뒤로'로 넘기는 화면 차례. 2단계는 실험 두 개, 3단계는 문제 두 개를 한 화면에 하나씩 보여 준다.
const SCREENS: readonly Phase[] = ['start', 'think', 'explore', 'explore', 'check', 'check', 'result'];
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

const LETTER = '"같은 전체를 더 많이 나눌수록 한 조각의 크기는 작아지기 때문이야!"';
const CONFETTI = '<div id="confetti-burst" class="confetti-burst" aria-hidden="true"><svg viewBox="0 0 600 28" preserveAspectRatio="none"><circle cx="45" cy="14" r="5" fill="#f59e0b"/><rect x="110" y="6" width="10" height="6" rx="2" fill="#3b82f6"/><circle cx="185" cy="18" r="6" fill="#10b981"/><rect x="260" y="5" width="12" height="6" rx="2" fill="#ec4899"/><circle cx="340" cy="16" r="5" fill="#8b5cf6"/><rect x="415" y="8" width="10" height="6" rx="2" fill="#f97316"/><circle cx="490" cy="12" r="6" fill="#06b6d4"/><rect x="550" y="6" width="10" height="6" rx="2" fill="#eab308"/></svg></div>';

// ─── DOM ─────────────────────────────────────────────────────────
const app = document.querySelector<HTMLElement>('#lesson-app')!;
const aiEnabled = app.dataset.aiEnabled === 'true';
// 화면을 다시 그려도 남아 있어야 화면 읽기 프로그램이 바뀐 말을 읽는다
const announcer = document.createElement('div');
announcer.id = 'step-announce';
announcer.className = 'sr-only';
announcer.setAttribute('role', 'status');
announcer.setAttribute('aria-live', 'assertive');
document.body.append(announcer);
const announce = (text: string): void => { announcer.textContent = readFractions(text); };

// ─── 상태 ────────────────────────────────────────────────────────
let aiPanel: { sync(active: boolean, denomA?: number, denomB?: number, itemName?: string): void; dispose(): void } | undefined;
let sharedAudioCtx: AudioContext | undefined;
let { unit: selectedUnitId, pair: customPair } = lessonFromAddress();
let randomPairIdx = 0;
let visualModel: VisualModel = 'bar';
let at = lessonFromAddress().asked ? 1 : 0; // SCREENS에서 지금 화면
let phase: Phase = SCREENS[at];
let side = 0; // 곁가지 화면 번호: 다른 실험·더 해 보기의 1~5번째. 0이면 큰 길
let soundEnabled = true;
let ttsNote = '';
let spoilerPreview = false;
let patternMode = false;
let myChoices: Record<Poll, Choice | null> = { first: null, again: null, transfer: null };
let confidence: Record<'first' | 'again', ConfidenceLevel> = { first: '', again: '' };
let reasonSelected = '';
let aiLinkedCardTitle = '';
let tries: Record<Poll, string> = { first: '', again: '', transfer: '' }; // 고른 답을 차례로 적은 것. 예: 'DBA'
let cut = 0; // 실험 1: 0 자르기 전, 1 똑같이 나눔, 2 포갬
let people = 0; // 실험 2: 바꾼 사람 수. 0이면 아직 바꾸지 않음
let teacherToolsOpen = false;
let teacherToolsUsed = false;
let filledPieces = 1;
let fairCut = false;
let pinnedFlags: number[] = [];
let trapCut = false;
let realDenom = 0; // 시계와 초콜릿을 나눈 수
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

/** 두 분수를 견주는 질문. 제목으로 크게 보이고, 1단계에서는 읽어주기에도 나온다. */
function question([big, small]: readonly [number, number]): string {
  const [a, b] = choiceOrder(big, small);
  return `1/${a}과 1/${b}, 어느 쪽이 더 클까요?`;
}

/** 같은 단계의 두 번째 화면(실험 2, 문제 2)인가 */
const second = (): boolean => SCREENS[at - 1] === phase;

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
  at = 1;
  side = 0;
  if (!keepUnit) {
    // 화면을 떠났다 돌아오면 답은 비우되, 문제는 QR·공유 주소가 정한 것으로 되돌린다
    const asked = lessonFromAddress();
    ({ unit: selectedUnitId, pair: customPair } = asked);
    if (!asked.asked) at = 0;
    // 떠나기 전에 열어 둔 창(지울지 묻는 창, 설치 안내)이 남아 다른 문제로 바꾸지 않게 닫는다
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close());
  }
  phase = SCREENS[at];
  if (!keepStamps) clearedUnits.clear();
  visualModel = 'bar';
  ttsNote = '';
  spoilerPreview = false;
  patternMode = false;
  myChoices = { first: null, again: null, transfer: null };
  confidence = { first: '', again: '' };
  reasonSelected = '';
  aiLinkedCardTitle = '';
  tries = { first: '', again: '', transfer: '' };
  cut = people = realDenom = 0;
  filledPieces = 1;
  fairCut = trapCut = false;
  pinnedFlags = [];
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
    goTo(1);
  });
}

function snackName(): string {
  if (selectedUnitId === 'M01') return '초코바';
  if (selectedUnitId === 'M02') return '피자';
  return '색테이프';
}

/** 1단계 눈금 힌트 그림 */
function bar(denominator: number): string {
  return barFractionSvg(denominator, { snackName: snackName(), patternMode, visualModel });
}

// ─── 선택지와 거수 투표 ─────────────────────────────────────────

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
  '': '',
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

/** 메뉴에서 '선생님 도구'를 켰을 때만 화면 아래에 나온다. 질문 톡은 늘 보이고 토론 벨·모둠 뽑기·거수 투표는 접힌다. */
function teacherTools(pollsHtml = ''): string {
  if (!teacherToolsUsed) return '';
  const p = phase as Step;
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

// ─── 화면 조각: 막대·보기·아래 단추 ───────────────────────────────

/** 같은 전체를 d칸으로 똑같이 나누고 앞에서 n칸을 칠한 막대. 'whole'이면 자르기 전 모습이다. 화면 읽기에는 label로 알린다. */
const cells = (d: number, cls: string, label: string, n = 1): string =>
  `<div class="cells ${cls}" role="img" aria-label="${label}">${Array.from({ length: d }, (_, i) => `<i${i < n ? ' class="on"' : ''}>${PERSON}</i>`).join('')}</div>`;

const cutLabel = (d: number, n = 1): string => `똑같이 ${d}칸으로 나누어 ${n}칸을 칠한 막대, ${n}/${d}`;

/** 분수 이름표와 막대 한 줄. 막대 위의 사람 그림이 몇 명이 나누는지 보여 준다. */
const lane = (d: number, tone: string, whole = false, note = `${d}명이 나눠요`): string =>
  `<div class="lane"><strong class="chip ${tone}">1/${d}</strong><span class="share">${note}</span>${cells(d, tone + (whole ? ' whole' : ''), whole ? `아직 자르지 않은 막대, ${d}명이 똑같이 나눌 예정` : cutLabel(d))}</div>`;

/** 이 문제에서 분수마다 정해진 색. 1단계 표지판과 같아서 A는 파랑, B는 주황이다. [큰 분수, 작은 분수] 순서로 준다. */
function tones([big, small]: readonly [number, number]): [string, string] {
  return choiceOrder(big, small)[0] === big ? ['a', 'b'] : ['b', 'a'];
}

/** 화면에서 가장 먼저 눌러야 하는 파란 단추. 하나만 두고, 눌러서 이름이 바뀌어도 키보드 위치가 남도록 id를 붙인다. */
const mainButton = (label: string, action: string, cls = ''): string =>
  `<button type="button" id="go" data-action="${action}" class="primary-next-btn ${cls}">${label}</button>`;

/** 제목 위의 '실험 1 ● ·'. 점을 누르면 그 화면으로 간다. */
const progress = (word: string): string => `<div class="kicker" role="group" aria-label="${word} 고르기">${word} ${second() ? 2 : 1}${[0, 1].map(i => {
  const screen = SCREENS.indexOf(phase) + i;
  return `<button type="button" data-screen="${screen}" aria-label="${word} ${i + 1}" aria-current="${screen === at ? 'step' : 'false'}"></button>`;
}).join('')}</div>`;

/** '다른 실험 5가지'처럼 누르면 그림 단추 다섯 개가 펼쳐지는 칸. 고르면 곁가지 화면이 열린다. */
const moreTiles = (label: string, tiles: readonly (readonly [string, string])[]): string =>
  `<details class="more"><summary id="more-btn">${label}</summary><div class="tiles" role="group" aria-label="${label}">${tiles.map(([name, icon], i) =>
    `<button type="button" data-side="${i + 1}" aria-current="${side === i + 1}">${icon}<span>${name.replace('친구', storyDilemmas[selectedUnitId].friend)}</span></button>`).join('')}</div></details>`;

/** 곁가지 화면(다른 실험·더 해 보기)의 틀. 질문 하나, 그림 하나, 알게 된 것 한 줄, 단추 하나로 만든다. */
type SideView = [question: string, picture: string, found: string, action?: string];
const sideScreen = ([question, picture, found, action = '']: SideView, name: string, back: string, foot: string): string => `<div class="screen side">
    <p class="kicker">${name}</p>
    <h2 tabindex="-1">${question}</h2>
    <div class="stage">${picture}<p class="found">${found}</p><div class="acts">${action}</div></div>
    <div class="foot"><button type="button" data-action="side-back" class="secondary-btn">← ${back}</button>${foot}</div>
    ${teacherTools()}
  </div>`;

const sideAction = (label: string, action: string, again = false): string =>
  `<button type="button" data-action="${action}" class="act ${again ? 'secondary-btn' : ''}">${label}</button>`;

/** 1단계에서 고른 답을 되짚는 말. 고르지 않았거나 '잘 모르겠다'면 비워 둔다. */
function firstThought(): string {
  const pick = myChoices.first;
  if (!pick || pick === 'D') return '';
  const [left, right] = choiceOrder(...activeDenominators().first);
  return `처음에는 <strong>${pick === 'C' ? '크기가 같다' : `1/${pick === 'A' ? left : right}이 더 크다`}</strong>고`;
}

/** 보기 네 개. 1단계와 3단계가 같은 표지판을 쓴다. 3단계에서는 고른 답이 맞으면 굵은 선, 다시 볼 답이면 점선으로 두른다. */
function renderFork(poll: Poll, road = '', tail = ''): string {
  const { first, transfer } = activeDenominators();
  const [left, right] = choiceOrder(...(poll === 'transfer' ? transfer : first));
  const picked = myChoices[poll];
  const whole = `${snackName()} ${selectedUnitId === 'M02' ? '1판을' : '1개를'}`;
  const pick = (ch: Choice, body: string, cls = '') => {
    const miss = poll !== 'first' && picked === ch && ch !== correctChoiceForPoll(poll);
    const was = poll === 'again' && myChoices.first === ch ? '<em class="was">처음에 고른 답</em>' : '';
    return `<button type="button" data-pick-poll="${poll}" data-pick-choice="${ch}" class="fork-btn ${cls}${miss ? ' miss' : ''}" aria-pressed="${picked === ch}"><b>${ch}${cls && was}</b>${body}${cls ? '' : was}<i class="ring"></i></button>`;
  };
  const sign = (ch: Choice, d: number) => pick(ch, `<strong>1/${d}</strong><span class="sharing"><span class="people" aria-hidden="true">${PERSON.repeat(d)}</span><span>똑같은 ${whole} <span class="keep-together">${d}명이 나눠요</span></span></span>`, 'sign');
  return `<div class="fork" role="group" aria-label="생각 선택 보기">
      ${sign('A', left)}${sign('B', right)}${road}
      ${pick('C', '크기가 같다')}${pick('D', '잘 모르겠다')}${tail}
    </div>`;
}

// ─── 첫 화면과 1단계 ───────────────────────────────────────────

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
  const pair = activeDenominators().first;
  const [leftD, rightD] = choiceOrder(...pair);
  const picked = myChoices.first;
  const asked = picked || reasonSelected;
  const lanes = LANES.map((d, i) => `<path d="${d}"${picked === CHOICES[i] ? ' class="on"' : ''}/>`);
  if (picked === 'A') lanes.reverse(); // 고른 길이 위에 온다

  return `<div class="think-page">
    <h2 tabindex="-1">${question(pair).replace(', ', ', <span class="keep-together">')}</span></h2>
    <div class="story-dilemma-card">
      <p class="question-lead"><span class="story-badge">${storyDilemmas[selectedUnitId].badge}</span> ${storyLead()}</p>
      <button type="button" data-action="speak-story" class="secondary-btn tts-btn" aria-label="읽어주기" title="읽어주기">${ICONS.sound}</button>
      ${ttsNote ? `<p id="tts-status" class="tts-status" role="status">${ttsNote}</p>` : ''}
    </div>
    ${renderFork('first', `<div class="road"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lanes.join('')}</svg></div>`, '<p class="unit-word">분자가 1인 분수를 <strong>단위분수</strong>라고 해요.</p>')}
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
      <div class="next-step-bar">${mainButton('직접 실험하러 가기 →', 'next')}</div>
    </div>` : ''}
    ${teacherTools(renderOptionalClassPoll('first', ...pair))}
  </div>`;
}

// ─── 2단계: 직접 실험하기 ─────────────────────────────────────────

/** 실험 2에서 나누는 사람 수. 학생이 바꾸기 전에는 위쪽 막대와 같게 두어, 실험하기 전에 비교의 답이 보이지 않는다. */
const peopleNow = (): number => people || activeDenominators().first[0];

/** 실험 1: 자르지 않은 막대 → 똑같이 나누기 → 조각 포개기. 파란 단추 하나로 차례로 넘어간다. */
function renderOverlapExperiment(): string {
  const pair = activeDenominators().first;
  const thought = firstThought();
  return `<div class="screen">
    ${progress('실험')}
    <h2 tabindex="-1">두 조각을 <span class="keep-together">포개어 볼까요?</span></h2>
    <p class="lead">${thought ? `${thought} <span class="keep-together">생각했어요.</span> <span class="keep-together">정말 그럴까요?</span>` : '어느 조각이 더 긴지 <span class="keep-together">그림으로 확인해 봐요.</span>'}</p>
    <div class="stage">${cut < 2
      ? `<div class="lanes big">${choiceOrder(...pair).map((d, i) => lane(d, 'ab'[i], !cut)).join('')}</div>`
      : `${renderOverlaySvg(...pair, tones(pair), snackName())}<p class="found">덜 나눈 <strong>1/${pair[0]}</strong> 조각이 <span class="keep-together">더 길어요!</span></p>`}</div>
    <div class="foot mid">${mainButton(['똑같이 나누기', '조각 포개기', '다음 실험 →'][cut], cut < 2 ? 'cut' : 'next')}</div>
    ${teacherTools()}
  </div>`;
}

/** 실험 2: 위쪽 막대는 그대로 두고 아래쪽 막대의 사람 수만 바꾼다. */
function renderPeopleExperiment(): string {
  const pair = activeDenominators().first;
  const [fixed, moving] = tones(pair);
  const [base, now] = [pair[0], peopleNow()];
  const step = (action: string, sign: string, name: string, end: number) =>
    `<button type="button" data-action="${action}" aria-label="${name}" ${now === end ? 'disabled' : ''}>${sign}</button>`;
  return `<div class="screen">
    ${progress('실험')}
    <h2 tabindex="-1">나누는 사람이 늘면 <span class="keep-together">한 조각은 어떻게 될까요?</span></h2>
    <div class="stage">
      <div class="lanes">${lane(base, fixed)}${lane(now, moving)}</div>
      <div class="stepper" role="group" aria-label="나누는 사람 수 바꾸기">${step('less', '−', '한 명 줄이기', DENOMINATOR_MIN)}<output>${now}명</output>${step('more', '＋', '한 명 늘리기', DENOMINATOR_MAX)}</div>
      <p class="found ${people ? '' : 'ask'}">${!people ? '+를 눌러 사람을 늘려 보세요'
        : now === base ? '두 조각의 크기가 <strong>같아요</strong>'
        : `${base}명이 나눌 때보다 한 조각이 <strong>${now > base ? '작아졌어요' : '커졌어요'}</strong>`}</p>
    </div>
    <div class="foot two">${moreTiles('다른 실험 5가지', EXPERIMENT_TILES)}${people ? mainButton('내 생각 다시 점검하기 →', 'next') : ''}</div>
    ${teacherTools()}
  </div>`;
}

/** 다른 실험 5가지. 하나씩 따로 연다. */
function otherExperiment(): SideView {
  const snack = snackName();
  if (side === 1) {
    const d = activeDenominators().first[1];
    const full = filledPieces === d;
    return [`1/${d} 조각을 몇 개 모으면 <span class="keep-together">전체 1이 될까요?</span>`,
      cells(d, tones(activeDenominators().first)[1], `1/${d} 조각 ${filledPieces}개를 모은 막대, ${filledPieces}/${d}`, filledPieces),
      full ? `<strong>${d}개</strong>를 모으면 <strong>전체 1</strong>이에요!` : `1/${d} 조각이 <strong>${filledPieces}개</strong> 있어요.`,
      sideAction(full ? '다시 하나부터' : '조각 하나 더 놓기', 'fill-piece', full)];
  }
  if (side === 2) return ['이것도 1/3일까요?',
    fairCut ? cells(3, 'b', cutLabel(3)) : cells(3, 'b odd', '크기가 서로 다른 세 조각으로 나누고 첫 조각을 칠한 막대'),
    fairCut ? '<strong>똑같이</strong> 나누었으니 1/3이에요! <span class="keep-together">아까 조각은 1/3이 아니었어요.</span>' : '세 조각의 크기를 <span class="keep-together">비교해 보세요.</span>',
    sideAction(fairCut ? '다르게 나눈 모습 보기' : '똑같이 나누기', 'fair-cut', fairCut)];
  if (side === 3) return ['분수는 0과 1 사이 <span class="keep-together">어디에 있을까요?</span>',
    renderFlagNumberLineSvg(pinnedFlags, FLAG_DENOMS),
    pinnedFlags.length > 1
      ? `<strong>${[...pinnedFlags].sort((a, b) => a - b).map(d => `1/${d}`).join(' > ')}</strong> <br>많이 나눌수록 <span class="keep-together">0에 가까워져요!</span>`
      : '먼저 어디일지 생각하고 <span class="keep-together">분수를 눌러 보세요.</span>',
    FLAG_DENOMS.map(d => `<button type="button" data-flag-denom="${d}" class="secondary-btn act" aria-pressed="${pinnedFlags.includes(d)}">1/${d}</button>`).join('')];
  if (side === 4) return [`${snack}의 전체 크기가 <span class="keep-together">서로 다르면?</span>`,
    `<div class="lanes trap">${lane(2, 'a', !trapCut, `작은 ${snack}`)}${lane(4, 'b', !trapCut, `큰 ${snack}`)}</div>`,
    trapCut ? `큰 ${snack}의 1/4 조각이 더 커요. <span class="keep-together"><strong>전체가 같아야</strong> 비교해요!</span>`
      : `작은 ${snack}의 1/2과 큰 ${snack}의 1/4, <span class="keep-together">어느 쪽이 클까요?</span>`,
    sideAction(trapCut ? '나누기 전 모습 보기' : '나누어 보기', 'trap-cut', trapCut)];
  return ['생활 속에서 <span class="keep-together">분수를 찾아볼까요?</span>',
    `<div class="real">${renderClockSvg(realDenom)}${renderChocolateSvg(realDenom)}</div>`,
    realDenom ? `1시간의 1/${realDenom}은 <strong>${60 / realDenom}분</strong>, <span class="keep-together">12칸의 1/${realDenom}은 <strong>${12 / realDenom}칸</strong></span>` : '분수를 눌러 시계와 초콜릿을 <span class="keep-together">칠해 보세요.</span>',
    [2, 3, 4].map(d => `<button type="button" data-real-denom="${d}" class="secondary-btn act" aria-pressed="${realDenom === d}">1/${d}</button>`).join('')];
}

function renderExplorePhase(): string {
  if (side) return sideScreen(otherExperiment(), EXPERIMENT_TILES[side - 1][0], '실험 2', `${moreTiles('다른 실험', EXPERIMENT_TILES)}<button type="button" data-action="next" class="secondary-btn end">내 생각 다시 점검하기 →</button>`);
  return second() ? renderPeopleExperiment() : renderOverlapExperiment();
}

// ─── 3단계: 다시 점검하기 ─────────────────────────────────────────

/** 문제 하나를 풀고 막대로 확인한다. 처음 틀렸을 때는 정답을 말하지 않고 그림을 다시 보게 하고, 또 틀리면 까닭과 함께 알려 준다. */
function renderCheckPhase(): string {
  const poll = second() ? 'transfer' : 'again';
  const pair = activeDenominators()[second() ? 'transfer' : 'first'];
  const [big, small] = pair;
  const picked = myChoices[poll];
  const answer = correctChoiceForPoll(poll);
  const right = picked === answer;
  const misses = [...tries[poll]].filter(ch => ch !== answer && ch !== 'D').length; // '잘 모르겠다'는 틀린 것으로 세지 않는다
  const thought = second() ? '' : firstThought();
  const verdict = right ? `<strong>맞아요!</strong> 덜 나눈 <strong>1/${big}</strong> 조각이 <span class="keep-together">더 커요.</span>`
    : misses > 1 ? `더 많이 나누면 한 조각은 작아져요. <span class="keep-together">그래서 <strong>1/${big}</strong> 조각이 더 커요.</span>`
    : `<strong>${picked === 'D' ? '괜찮아요!' : '다시 볼까요?'}</strong> 그림에서 <span class="keep-together">어느 조각이 더 긴가요?</span>`;
  return `<div class="screen check">
    ${progress('문제')}
    <h2 tabindex="-1">${second() ? '이번에는 ' : ''}${question(pair).replace(', ', ', <span class="keep-together">')}</span></h2>
    ${thought ? `<p class="lead">${thought} 골랐어요.</p>` : ''}
    ${renderFork(poll)}
    ${picked ? `<div class="verdict"><p class="found">${verdict}</p><div class="pair">${choiceOrder(big, small).map((d, i) => `<strong>1/${d}</strong>${cells(d, 'ab'[i], cutLabel(d))}`).join('')}</div></div>` : ''}
    <div class="foot">${picked && !second() ? renderConfidencePicker('again') : ''}${isPollAnswered(poll) || teacherToolsUsed ? mainButton(second() ? '오늘의 발견 보기 →' : '응용 문제 풀기 →', 'next', right ? 'end' : 'end secondary-btn') : ''}</div>
    ${teacherTools(renderOptionalClassPoll(poll, big, small))}
  </div>`;
}

// ─── 4단계: 오늘의 발견 ───────────────────────────────────────────

/** 재선택·응용 문제에 개인 선택이나 학급 거수 기록이 있으면 답한 것으로 본다. */
function isPollAnswered(poll: Poll): boolean {
  return myChoices[poll] !== null || hasPollInput(pollData[poll]);
}

/** 더 해 보기 5가지. 하나씩 따로 연다. */
function extraActivity(): SideView {
  if (side === 1) {
    const { friend } = storyDilemmas[selectedUnitId];
    const card = (id: LetterChoice, text: string) => `<button type="button" data-letter-choice="${id}" class="word ${friendLetterChoice !== id ? '' : id === 'correct' ? 'right' : 'miss'}" aria-pressed="${friendLetterChoice === id}">${text}</button>`;
    return [`${friend}에게 <span class="keep-together">어떻게 알려 줄까요?</span>`,
      `<div class="words one" role="group" aria-label="친구에게 보낼 설명 고르기">${card('correct', LETTER)}${card('wrong', '"분모 숫자가 크면 한 조각의 크기도 항상 커지기 때문이야!"')}</div>`,
      friendLetterChoice === 'correct' ? `<strong>${friend}의 답장</strong> "아하! 분모가 작은 단위분수가 더 크구나. 고마워!"`
        : friendLetterChoice ? `${friend}가 아직 헷갈려해요. 더 많이 나누면 <span class="keep-together">한 조각이 어떻게 변하나요?</span>` : '알맞은 설명을 골라 편지를 보내요.'];
  }
  if (side === 2) {
    const score = duelRounds.filter(r => duelPicks[r.id] === r.answer).length;
    const card = (r: DuelRound, pick: DuelPick, d: number) => `<button type="button" data-duel-round="${r.id}" data-duel-pick="${pick}" class="word ${duelPicks[r.id] !== pick ? '' : pick === r.answer ? 'right' : 'miss'}" aria-pressed="${duelPicks[r.id] === pick}">1/${d}</button>`;
    const team = (r: DuelRound) => !duelBattleMode ? '' : r.id % 2 ? '<b class="team-red">홍팀</b>' : '<b class="team-blue">청팀</b>';
    const result = !duelRounds.every(r => duelPicks[r.id]) ? '' : battleScores[0] === battleScores[1] ? ' · 무승부!' : battleScores[0] > battleScores[1] ? ' · 청팀 승리!' : ' · 홍팀 승리!';
    return ['더 큰 분수를 골라 보세요',
      `<div class="duel">${duelRounds.map(r => `<div class="duel-row" role="group" aria-label="문제 ${r.id + 1} 더 큰 분수 고르기"><span>문제 ${r.id + 1} ${team(r)}</span>${card(r, 'left', r.leftDenom)}${card(r, 'right', r.rightDenom)}</div>`).join('')}</div>`,
      duelBattleMode ? `<b class="team-blue">청팀 ${battleScores[0]}점</b> : <b class="team-red">홍팀 ${battleScores[1]}점</b>${result}` : `점수 <strong>${score} / ${duelRounds.length}</strong> · 연속 정답 ${duelStreak}개`,
      `<button type="button" data-action="duel-shuffle" class="secondary-btn act">새 문제</button><button type="button" id="duel-battle-toggle" data-action="toggle-duel-battle" class="secondary-btn act" aria-pressed="${duelBattleMode}">둘이서 대결</button>`];
  }
  if (side === 3) {
    const pool = currentTrainPool();
    const sorted = [...pool].sort((a, b) => a - b);
    const full = trainOrder.length === pool.length;
    return ['큰 조각부터 <span class="keep-together">기차에 태워요</span>',
      `<div class="train" role="group" aria-label="분수 기차 칸">${[0, 1, 2].map(i => `<div><span>${i + 1}호차</span><strong>${trainOrder[i] ? `1/${trainOrder[i]}` : '?'}</strong></div>`).join('')}</div>
      <div class="acts" role="group" aria-label="기차에 태울 단위분수 고르기">${pool.map(d => `<button type="button" data-train-denom="${d}" class="act" ${trainOrder.includes(d) ? 'disabled' : ''}>1/${d}</button>`).join('')}</div>`,
      !full ? '가장 큰 조각부터 차례로 눌러 보세요.' : trainOrder.join() === sorted.join() ? '<strong>출발!</strong> 큰 조각부터 줄을 잘 세웠어요.' : '<strong>다시 세워 볼까요?</strong> 덜 나눈 조각이 더 커요.',
      '<button type="button" data-action="train-reset" class="secondary-btn act">다시</button><button type="button" data-action="puzzle-shuffle" class="secondary-btn act">새 퍼즐</button>'];
  }
  if (side === 4) {
    const { low, high, candidates } = currentMysterySet();
    const right = mysteryDenomPick !== null && mysteryDenomPick > low && mysteryDenomPick < high;
    return ['□에 들어갈 수를 찾아보세요',
      `<p class="equation">1/${low} &gt; 1/${right ? mysteryDenomPick : '□'} &gt; 1/${high}</p>
      <div class="acts" role="group" aria-label="빈칸에 들어갈 수 고르기">${candidates.map(d => `<button type="button" data-mystery-denom="${d}" class="secondary-btn act ${mysteryDenomPick !== d ? '' : right ? 'right' : 'miss'}" aria-pressed="${mysteryDenomPick === d}">${d}</button>`).join('')}</div>`,
      mysteryDenomPick === null ? `1/${low}보다 작고 1/${high}보다 큰 분수예요.` : right ? `<strong>맞아요!</strong> ${mysteryDenomPick}는 ${low}보다 크고 ${high}보다 작아요.`.replace(/(\d+)는/, (_, n) => `${n}${withSubject(+n).endsWith('가') ? '는' : '은'}`) : `<strong>다시 볼까요?</strong> ${low}보다 많이, ${high}보다 적게 나눈 수예요.`,
      '<button type="button" data-action="puzzle-shuffle" class="secondary-btn act">새 퍼즐</button>'];
  }
  const card = (pick: DuelPick, n: number, tone: string) => `<button type="button" data-bridge-pick="${pick}" class="word ${bridgeChoice !== pick ? '' : pick === 'right' ? 'right' : 'miss'}" aria-pressed="${bridgeChoice === pick}">${n}/5</button>${cells(5, tone, bridgeChoice ? cutLabel(5, n) : '똑같이 5칸으로 나눈 막대', bridgeChoice ? n : 0)}`;
  return ['2/5와 3/5, <span class="keep-together">어느 쪽이 더 클까요?</span>',
    `<div class="pair bridge" role="group" aria-label="2/5와 3/5 중 더 큰 분수 고르기">${card('left', 2, 'a')}${card('right', 3, 'b')}</div>`,
    bridgeChoice === 'right' ? '<strong>맞아요!</strong> 1/5 조각 3개가 2개보다 더 길어요.' : bridgeChoice ? '<strong>다시 볼까요?</strong> 1/5 조각 2개와 3개 중 <span class="keep-together">어느 쪽이 더 긴가요?</span>' : '다음 시간에 배울 내용이에요. 먼저 골라 보세요.'];
}

/** 4단계: 규칙 한 문장을 완성하면 내 생각이 자란 길과 스탬프, 다음 할 일이 나온다. */
function renderResultPhase(): string {
  if (isPollAnswered('again') && isPollAnswered('transfer')) clearedUnits.add(selectedUnitId);
  const solved = ruleChoice === 'smaller';
  const { first, transfer } = activeDenominators();
  const { friend } = storyDilemmas[selectedUnitId];

  // 틀렸거나 '잘 모르겠다'를 고른 문제와 답하지 않은 문제는 점선 칸으로 두고, 누르면 그 문제로 돌아간다.
  const redo = (poll: Poll): boolean => poll !== 'first' && (myChoices[poll] ? myChoices[poll] !== correctChoiceForPoll(poll) : !isPollAnswered(poll));
  const box = (title: string, poll: Poll): string => {
    const pick = myChoices[poll];
    const right = poll !== 'first' && pick === correctChoiceForPoll(poll);
    const [a, b] = poll === 'transfer' ? transfer : first;
    const sure = poll !== 'transfer' && CONFIDENCE_LABELS[confidence[poll]];
    const note = redo(poll) ? '<b>다시 풀기 →</b>' : right && tries[poll].length > 1 ? '다시 생각해서 맞혔어요' : sure;
    const body = `<span>${title}</span><span class="print-only">${choiceOrder(a, b).map(d => `1/${d}`).join('과 ')}</span><strong>${pick ? choiceLabel(pick, a, b) : isPollAnswered(poll) ? '손을 들어 답했어요' : '아직 안 풀었어요'}${right ? ' ✓' : ''}</strong>${note ? `<small>${note}</small>` : ''}`;
    return redo(poll) ? `<button type="button" data-review-poll="${poll}" class="box miss">${body}</button>` : `<div class="box ${right ? 'right' : ''}">${body}</div>`;
  };

  const [firstPoll, againPoll, transferPoll] = [pollResult('first'), pollResult('again'), pollResult('transfer')];
  const count = (p: { right: number; n: number }): string => `${p.right}/${p.n}명`;
  const summary: string[] = [];
  if (firstPoll && againPoll) {
    const diffPp = percentagePointChange(firstPoll.right / firstPoll.n, againPoll.right / againPoll.n, 1);
    summary.push(`처음·재선택 정답(1/${first[0]}) 인원: <strong>${count(firstPoll)} → ${count(againPoll)}</strong> (${diffPp >= 0 ? '+' : ''}${diffPp.toFixed(1)}%p)`);
  } else if (firstPoll || againPoll) {
    // 한 번만 조사했으면 비교하지 않고 그 인원만 보여 준다
    summary.push(`${firstPoll ? '처음' : '재선택'} 정답(1/${first[0]}) 인원: <strong>${count((firstPoll ?? againPoll)!)}</strong>`);
  }
  if (transferPoll) summary.push(`응용 문제 정답(1/${transfer[0]}, ${correctChoiceForPoll('transfer')}번) 인원: <strong>${count(transferPoll)}</strong>`);

  // 스탬프를 받지 않고 넘어가도 지금 이야기로 되돌아오지 않게, 다음 순서부터 찾는다.
  const now = TOPICS.findIndex(u => u.id === selectedUnitId);
  const others = [...TOPICS.slice(now + 1), ...TOPICS.slice(0, now)];
  const next = others.find(u => !clearedUnits.has(u.id)) ?? others[0];
  const name = (u: { title: string }): string => u.title.split(' · ')[0];
  const words: [RuleChoice, string][] = [['bigger', '커집니다'], ['smaller', '작아집니다'], ['same', '같습니다']];

  const title = `<h2 tabindex="-1">같은 전체를 똑같이 <span class="keep-together">더 많이 나눌수록</span> <br>한 조각의 크기는 <span class="blank">${solved ? '작아집니다' : '?'}</span></h2>`;
  // 결과 종이. 어느 화면에서 인쇄해도 같은 것이 나온다.
  const sheet = `<div class="solved ${solved ? '' : 'print-only'}">
      <div class="boxes" role="group" aria-label="내 생각이 자란 길">${box('처음 생각', 'first')}${box('실험 후', 'again')}${box('응용 문제', 'transfer')}</div>
      ${summary.length ? `<p class="comparison"><strong>학급 집계 요약</strong>: ${summary.join(' · ')}</p>${renderBeforeAfterPollComparison()}` : ''}
      <div class="stamps" role="group" aria-label="이야기 스탬프 ${TOPICS.length}개 중 ${clearedUnits.size}개">${TOPICS.map(u => {
        const done = clearedUnits.has(u.id);
        return `<div data-stamp="${u.id}" class="${done ? 'done' : ''}">${UNIT_ICONS[u.id]}<span>${name(u)}${done ? ' ✓' : ''}</span></div>`;
      }).join('')}</div>
    </div>
    <div class="print-only paper">
      <div class="paper-grid">
        <div class="letter"><h3>${friend}에게 설명 편지 보내기</h3>${friendLetterChoice === 'correct' ? `<p>${LETTER}</p>` : `<p class="write-line">${friend}에게:</p><p class="write-line"></p><p class="write-line"></p>`}</div>
        <div><h3>다음 시간 맛보기 · 2/5와 3/5</h3><div class="pair"><strong>2/5</strong>${cells(5, 'a', cutLabel(5, 2), 2)}<strong>3/5</strong>${cells(5, 'b', cutLabel(5, 3), 3)}</div></div>
      </div>
      <div class="certificate">
        <p class="cert-title">단위분수 탐구 박사 인증서 · 배움 공책 붙임용</p>
        <p class="write-line">학번·이름:</p>
        <p class="write-line">오늘 나의 소감:</p>
        <p class="write-line"></p>
      </div>
    </div>`;
  if (side) return `${sideScreen(extraActivity(), EXTRA_TILES[side - 1][0].replace('친구', friend), '오늘의 발견', moreTiles('더 해 보기', EXTRA_TILES))}<div class="result print-only">${title}${sheet}</div>`;

  return `<div class="screen result">
    ${solved && clearedUnits.has(selectedUnitId) && !redo('again') && !redo('transfer') ? CONFETTI : ''}
    <p class="lead">${solved ? '<strong>맞아요!</strong> 스스로 알아낸 규칙이에요.' : '오늘 알아낸 것을 한 문장으로!'}</p>
    ${title}
    ${solved ? '' : `<div class="words" role="group" aria-label="빈칸에 들어갈 알맞은 말 고르기">${words.map(([id, word]) =>
      `<button type="button" data-rule-choice="${id}" class="word ${ruleChoice === id ? 'miss' : ''}" aria-pressed="${ruleChoice === id}">${word}</button>`).join('')}</div>
    <p class="found">${ruleChoice ? '<strong>다시 골라 볼까요?</strong> 사람을 늘렸을 때 <span class="keep-together">한 조각이 어떻게 변했나요?</span>' : ''}</p>`}
    ${sheet}
    ${solved ? `<div class="foot">
      <button type="button" data-action="print-summary" class="secondary-btn">결과 인쇄</button>${moreTiles('더 해 보기', EXTRA_TILES)}<button type="button" data-action="restart" class="secondary-btn">다시 하기</button>
      <button type="button" id="go" data-action="next-unit" data-next-unit-id="${next.id}" class="primary-next-btn end">다음 이야기 · ${name(next)} →</button>
    </div>` : ''}
    ${teacherTools()}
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
      ${phase === 'start' ? '' : menuItem('tools', '선생님 도구', 'data-action="open-tools"', teacherToolsUsed)}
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

/** 메뉴나 '다른 실험' 칸의 밖을 누르거나 초점이 밖으로 나가면 접는다. */
function closeMenu(event?: Event) {
  app.querySelectorAll<HTMLDetailsElement>('.menu[open], .more[open]').forEach(menu => {
    if (event && menu.contains(event.target as Node)) return;
    const el = document.activeElement as HTMLElement | null;
    // 접힌 단추에 초점이 남으면 스페이스가 그 단추를 다시 누른다. 키보드로 쓰던 중이면 메뉴 단추로 보낸다.
    if (menu.contains(el)) {
      if (el!.matches(':focus-visible')) menu.querySelector('summary')!.focus();
      else el!.blur();
    }
    menu.open = false;
  });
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

/** 화면 이동은 모두 이곳을 거친다. 없는 화면이면 그대로 둔다. */
function goTo(screen: number) {
  const next = SCREENS[screen];
  if (!next) return;
  stopSpeech();
  if (next !== phase) stopTalkCountdown();
  if (!screen || !at) closeQr(); // 첫 화면과 이야기 화면은 QR 주소가 다르다
  at = screen;
  phase = next;
  openSide(0);
}

/** 곁가지 화면(다른 실험·더 해 보기)을 열거나, 0으로 큰 길에 돌아온다. */
function openSide(no: number) {
  side = no;
  error = '';
  render(true);
  window.scrollTo?.({ top: 0 });
}

/** 바로 앞 화면으로. 곁가지 화면에서는 큰 길로 돌아온다. */
const goBack = (): void => side ? openSide(0) : goTo(at - 1);

// ─── 기기의 '뒤로'로 이전 단계 가기 ───────────────────────────────
// 브라우저 기록을 화면 차례(SCREENS)와 맞춰 쌓는다. 곁가지 화면은 그 위에 하나를 더 쌓는다. 그래서 '뒤로'가 늘 바로 앞 화면으로 가고,
// 이야기 고르기에서만 앱을 나간다. QR로 1단계부터 열었어도 앞에 이야기 고르기를 쌓아 둔다.
// 기기의 '뒤로'를 받은 때에는 쌓지 않는다. 크롬은 손으로 누르지 않고 쌓은 기록을 건너뛰어 다음 '뒤로'에 앱을 나가 버린다.
// 기록에는 화면 번호만 남기고 답은 남기지 않는다. 주소도 바꾸지 않는다.
const STEP_KEY = 'thinking-step';
// 기록을 옮기는 중이거나 나가는 중. 새로고침했으면 다 열린 뒤에 처음 화면으로 맞춘다.
// 새로 열었을 때는 바로 쌓는다. 인터넷이 느리면 다 열리기 전에도 단계를 옮길 수 있다.
let historyBusy = !!history.state;

const historyStep = (): number => Number(history.state?.[STEP_KEY]) || 0;
const depth = (): number => at + (side ? 1 : 0);

function syncHistory() {
  if (historyBusy) return;
  const [now, want] = [historyStep(), depth()];
  if (now > want) {
    historyBusy = true; // 끝나면 popstate가 온다
    history.go(want - now);
  }
  for (let i = now + 1; i <= want; i++) history.pushState({ [STEP_KEY]: i }, '');
}

function render(focus = false) {
  const focusSelector = focus ? '' : keyboardFocusSelector();
  const currentLabel = phaseLabels[phase];
  app.innerHTML = [
    renderPageHeader(),
    renderQrModalBox(),
    `<section id="step" role="region" aria-label="${currentLabel}">${body()}<p id="error" role="alert">${error}</p></section>`,
    '<footer>활동 내용은 현재 브라우저 메모리에만 머물며 외부로 전송·저장되지 않습니다.<p class="ys-credit">© 2026 엽쌤. All rights reserved. · <a href="https://gmlduqzhd123-lab.github.io/YScode/">엽쌤의 다른 앱 보기 →</a></p></footer>',
  ].join('');

  const [fA, fB] = activeDenominators().first;
  aiPanel?.sync(phase === 'think', fA, fB, selectedUnitId === 'M01' && !customPair ? '리본' : snackName());
  // 분수를 위아래로 쌓아 높이를 정한 뒤에 초점을 옮긴다. 나중에 쌓으면 그만큼 화면이 밀린다.
  stackFractions();
  if (focus) {
    app.querySelector<HTMLElement>('#step h2')?.focus();
    announce(`${phaseLabels[phase]} ${side || second() ? app.querySelector('.kicker')!.textContent : ''} 화면으로 이동했습니다.`);
  } else if (focusSelector) {
    restoreKeyboardFocus(focusSelector);
  }
  syncHistory();
}

/** 다시 그리고, 알게 된 것 한 줄을 화면 읽기 프로그램에 알린다. seek이면 그 줄이 보이는 곳까지 내린다(낮은 화면). */
function renderAndTell(seek = false) {
  render();
  const found = app.querySelector('.found');
  announce(found?.textContent ?? '');
  if (seek) found?.scrollIntoView({ block: 'nearest' });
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
  else if (pollDetails) classPollOpen[pollDetails as Poll] = open;
}

app.addEventListener('toggle', event => {
  const details = event.target;
  if (details instanceof HTMLDetailsElement) rememberFold(details, details.open);
  if (details === app.querySelector('.more[open]')) app.querySelector('.tiles')!.scrollIntoView({ block: 'nearest' });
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

  if ((event.key === 'Enter' || event.key === ' ') && activeEl?.hasAttribute('data-svg-flag')) {
    event.preventDefault();
    activeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return;
  }

  if (event.key === 'Escape') return closeMenu();

  if (!event.altKey && !event.ctrlKey && !event.metaKey) {
    if (['1', '2', '3', '4'].includes(event.key)) {
      if (phase === 'think' || phase === 'check') {
        const targetPoll: Poll = phase === 'think' ? 'first' : second() ? 'transfer' : 'again';
        const ch = CHOICES[Number(event.key) - 1];
        if (ch) {
          pickChoice(targetPoll, ch);
        }
      }
      return;
    }
    if (event.key === 'PageDown' && SCREENS[at + 1]) {
      event.preventDefault();
      goTo(at + 1);
      return;
    }
    if (event.key === 'PageUp' && at) {
      event.preventDefault();
      goBack();
      return;
    }
    if (event.key === ' ' && (activeTag === 'BODY' || activeTag === 'MAIN' || activeTag === 'H2')) {
      event.preventDefault();
      if (phase === 'think') toggleHint();
      else if (phase === 'explore' && !second()) cut = (cut + 1) % 3;
      else if (phase === 'result' && !side) ruleChoice = ruleChoice === 'smaller' ? '' : 'smaller';
      else return;
      playSound('click');
      if (phase !== 'think') renderAndTell();
      return;
    }
  }

  if (!event.altKey) return;

  if (event.key === 'ArrowRight' && SCREENS[at + 1]) {
    event.preventDefault();
    goTo(at + 1);
  } else if (event.key === 'ArrowLeft' && at) {
    event.preventDefault();
    goBack();
  }
});

function pickChoice(poll: Poll, ch: Choice) {
  const right = ch === correctChoiceForPoll(poll);
  const asked = app.querySelector('.followup-zone, .verdict');
  if (myChoices[poll] !== ch) tries[poll] += ch;
  myChoices[poll] = ch;
  error = '';
  playSound(poll !== 'first' && right ? 'correct' : 'click');
  render();
  // 처음 고르면 아래에 묻는 칸이나 확인하는 그림이 생긴다. 화면 밖이면 보이는 곳까지만 내리고, 화면을 못 보는 학생에게는 말로 알린다.
  if (poll !== 'first') {
    if (!asked) app.querySelector('.verdict')!.scrollIntoView({ block: 'nearest' });
    announce(app.querySelector('.verdict .found')!.textContent!);
    return;
  }
  if (!asked) app.querySelector(innerWidth < 700 ? '[data-reason]' : '.after')!.scrollIntoView({ block: 'nearest' });
  announce(`${ch}를 골랐어요. 왜 그렇게 생각했나요?`);
}

// '다음'을 톡톡 두 번 누르면 두 번째 누름이 바뀐 화면의 같은 자리에 들어간다.
// 앞의 누름으로 화면·창·메뉴가 바뀌었고, 같은 자리를 0.6초 안에 이어서 누른 것만 무시한다.
// 브라우저가 세는 횟수(detail)는 아이패드나 터치를 마우스로 보내는 칠판에서 늘지 않아 시간과 자리로 본다.
const screenKey = (): string => [at, side, cut, fairCut, trapCut, duelBattleMode, filledPieces === activeDenominators().first[1], ruleChoice === 'smaller'].join() + ['dialog[open]', '.menu[open]', '.more[open]', '.after', '.verdict'].filter(s => document.querySelector(s));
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

function toggleFlag(d: number) {
  pinnedFlags = pinnedFlags.includes(d) ? pinnedFlags.filter(x => x !== d) : [...pinnedFlags, d];
  playSound('click');
  renderAndTell();
}

app.addEventListener('click', async event => {
  const targetEl = event.target as HTMLElement;

  const svgFlagEl = targetEl.closest<SVGElement>('[data-svg-flag]');
  if (svgFlagEl && svgFlagEl.dataset.svgFlag) {
    const d = Number(svgFlagEl.dataset.svgFlag);
    toggleFlag(d);
    return;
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
  // 초점은 보기가 아니라 문제 제목에 있다. 이어서 엔터나 스페이스를 눌러도 답이 골라지지 않게 하려는 것이다.
  const reviewPoll = button.dataset.reviewPoll;
  if (reviewPoll) {
    goTo(SCREENS.indexOf('check') + (reviewPoll === 'transfer' ? 1 : 0));
    return;
  }

  // 상단 4단계 탭 직접 클릭 이동
  if (button.dataset.stepIndex !== undefined) {
    goTo(SCREENS.indexOf(order[Number(button.dataset.stepIndex) + 1]));
    return;
  }

  // 실험 1·2, 문제 1·2를 오가는 점
  if (button.dataset.screen) return goTo(Number(button.dataset.screen));

  // 다른 실험 5가지, 더 해 보기 5가지
  if (button.dataset.side) {
    playSound('click');
    return openSide(Number(button.dataset.side));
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

  // 다른 실험: 수직선 깃발, 시계와 초콜릿
  if (button.dataset.flagDenom) return toggleFlag(Number(button.dataset.flagDenom));
  if (button.dataset.realDenom) {
    realDenom = Number(button.dataset.realDenom);
    playSound('click');
    return renderAndTell();
  }

  // 더 해 보기: 숨은 분모 추리 퀴즈 선택
  if (button.dataset.mysteryDenom !== undefined) {
    const d = Number(button.dataset.mysteryDenom);
    const mSet = currentMysterySet();
    mysteryDenomPick = d;
    playSound(d > mSet.low && d < mSet.high ? 'correct' : 'click');
    renderAndTell();
    return;
  }

  // 더 해 보기: 다음 시간 맛보기(2/5와 3/5)
  if (button.dataset.bridgePick) {
    const pick = button.dataset.bridgePick as DuelPick;
    bridgeChoice = pick;
    playSound(pick === 'right' ? 'fanfare' : 'click');
    renderAndTell();
    return;
  }

  // 시작 화면에서 이야기 고르기. 하던 이야기를 다시 누르면 고른 답을 그대로 두고 이어서 한다.
  const unitId = button.dataset.unitId;
  if (unitId) {
    if (unitId === selectedUnitId && !customPair) goTo(1);
    else startStory(unitId, null);
    return;
  }

  // 더 해 보기: 번개 미니게임 카드 선택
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
    renderAndTell();
    return;
  }

  // 더 해 보기: 분수 기차 줄 세우기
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
      renderAndTell();
    }
    return;
  }

  // 4단계 단어 카드 규칙 퀴즈 선택
  if (button.dataset.ruleChoice) {
    ruleChoice = button.dataset.ruleChoice as RuleChoice;
    if (ruleChoice !== 'smaller') return renderAndTell(true);
    playSound('correct');
    render();
    announce('맞아요! 같은 전체를 똑같이 더 많이 나눌수록 한 조각의 크기는 작아집니다.');
    return;
  }

  // 더 해 보기: 친구에게 보내는 설명 편지 선택
  if (button.dataset.letterChoice) {
    friendLetterChoice = button.dataset.letterChoice as LetterChoice;
    if (friendLetterChoice === 'correct') playSound('fanfare');
    renderAndTell();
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
    goTo(0);
  } else if (action === 'open-tools') {
    teacherToolsOpen = teacherToolsUsed = !teacherToolsUsed;
    render();
    if (!teacherToolsUsed) return;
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
    const u = new SpeechSynthesisUtterance(readFractions(`${story}. ${storyLead().replace(/"/g, '')} ${question(activeDenominators().first)}`));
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
  } else if (action === 'cut') {
    cut++;
    playSound('click');
    renderAndTell(true);
  } else if (action === 'fill-piece') {
    const full = activeDenominators().first[1];
    filledPieces = filledPieces % full + 1;
    playSound(filledPieces === full ? 'fanfare' : 'click');
    renderAndTell();
  } else if (action === 'fair-cut') {
    fairCut = !fairCut;
    playSound(fairCut ? 'correct' : 'click');
    renderAndTell();
  } else if (action === 'trap-cut') {
    trapCut = !trapCut;
    playSound('click');
    renderAndTell();
  } else if (action === 'side-back') {
    openSide(0);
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
  } else if (action === 'toggle-poll-blind') {
    pollBlind = !pollBlind;
    const p = (button.dataset.targetPoll || 'first') as Poll;
    classPollOpen[p] = true;
    render();
  } else if (action === 'less' || action === 'more') {
    people = Math.max(DENOMINATOR_MIN, Math.min(DENOMINATOR_MAX, peopleNow() + (action === 'more' ? 1 : -1)));
    playSound('click');
    renderAndTell();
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
  } else if (action === 'next') {
    goTo(at + 1);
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
  } else if (depth() !== historyStep()) {
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close());
    if (at === historyStep()) openSide(0); // 곁가지 화면에서는 큰 길로 돌아온다
    else if (SCREENS[historyStep()]) goTo(historyStep());
    else syncHistory(); // 마지막 화면의 곁가지로 '앞으로' 간 것
  }
});
history.scrollRestoration = 'manual'; // 단계마다 길이가 달라 브라우저가 기억한 위치는 맞지 않는다

// ─── 초기 렌더 ───────────────────────────────────────────────────
const remembered = loadSettings();
if (remembered.theme) document.documentElement.setAttribute('data-theme', remembered.theme);
if (remembered.scale) document.documentElement.setAttribute('data-scale', remembered.scale);
soundEnabled = remembered.sound ?? true;
if (new URLSearchParams(window.location.search).get('scale') === 'large') document.documentElement.setAttribute('data-scale', 'large');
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
