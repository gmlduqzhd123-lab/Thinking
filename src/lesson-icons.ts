// 화면 아이콘. 그림 문자(이모지)는 기기마다 모양이 달라 쓰지 않고, 여기서 직접 그린다.
const line = (d: string) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

export const LOGO = '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 30V18M16 19C16 12 6 14 6 5M16 19c0-7 10-5 10-14"/><circle cx="26" cy="5" r="4.2"/></svg>';

export const ICONS = {
  install: line('M12 4v11m-4-4 4 4 4-4M5 20h14'),
  qr: line('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM19 14v2M14 19h2M19 19h1v1'),
  sound: line('M4 9h4l5-4v14l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11'),
  board: line('M3 5h18v12H3zM8 21h8M12 17v4'),
  text: line('M3 19 9 5l6 14M5 14.5h8M19 9v8M15 13h8'),
  tools: line('M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5'),
  hint: line('M4 8h16v8H4zM9.3 8v8M14.7 8v8'),
  moon: line('M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z'),
};

const unit = (body: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;

/** 주제 카드 그림: 초코바·피자·색테이프 */
export const UNIT_ICONS: Record<string, string> = {
  M01: unit('<path d="M10 9h28a4 4 0 0 1 4 4v14c-3-1-5 1-5 3-3 0-4 2-3 5-3 0-5 2-4 5H10a4 4 0 0 1-4-4V13a4 4 0 0 1 4-4z" fill="#6b3a26"/><path d="M10 15h9v9h-9zM21 15h9v9h-9zM32 15h7v9h-7zM10 27h9v9h-9zM21 27h8v9h-8z" fill="#8a5038"/>'),
  M02: unit('<path d="M6 13C16 5 32 5 42 13l-3 5C30 11 18 11 9 18z" fill="#c9773a"/><path d="M9 18C18 11 30 11 39 18L24 44z" fill="#ffcf5a"/><g fill="#e2472f"><circle cx="19" cy="21" r="3.6"/><circle cx="29" cy="20" r="3.6"/><circle cx="24" cy="31" r="3.6"/></g>'),
  M03: unit('<path d="M20 38h24l-4-4 4-4H30z" fill="#ff93a8"/><circle cx="20" cy="22" r="16" fill="#f0506e"/><circle cx="20" cy="22" r="10" fill="#ff93a8"/><circle cx="20" cy="22" r="6" fill="#fff"/>'),
};

/** 나누는 사람 한 명 */
export const PERSON = '<svg viewBox="0 0 20 22" aria-hidden="true"><path d="M10 1a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM2.5 21v-3a7.5 7 0 0 1 15 0v3z"/></svg>';

// 다른 실험과 더 해 보기를 고르는 작은 그림. a·b는 두 막대의 색, t는 칠하지 않은 막대이고, 마지막은 검은 선이다.
const tile = (shapes: string, lines: string) => `<svg viewBox="0 0 56 36" aria-hidden="true">${shapes.replace(/([abt])(\d+),(\d+),(\d+),(\d+)/g, '<rect class="$1" x="$2" y="$3" width="$4" height="$5" rx="3"/>')}<path d="${lines}"/></svg>`;
type Tile = readonly [string, string];

export const EXPERIMENT_TILES: readonly Tile[] = [
  ['조각 모으기', tile('t2,11,52,15 b2,11,31,15', 'M12.5 11v15M23 11v15M33 11v15M43.5 11v15')],
  ['똑같이 나누기', tile('t2,3,52,12 b2,21,17,12', 'M11 3v12M27 3v12M19 21v12M37 21v12')],
  ['수직선에 놓기', tile('a28,3,12,9 a16,13,10,8', 'M4 29h48M4 24v10M52 24v10M28 29V3M16 29V13')],
  ['전체가 다르면', tile('t2,4,22,11 a2,4,11,11 t2,20,52,13 b2,20,13,13', 'M13 4v11M15 20v13M28 20v13M41 20v13')],
  ['시계와 초콜릿', tile('t29,8,24,20 b29,8,8,20', 'M37 8v20M45 8v20M29 18h24M25 18a11 11 0 1 1-22 0 11 11 0 0 1 22 0M14 11v7h6')],
];

export const EXTRA_TILES: readonly Tile[] = [
  ['친구에게 편지', tile('t10,6,36,24', 'M10 6h36v24H10zM10 8l18 13L46 8')],
  ['더 큰 분수 고르기', tile('a6,4,20,28 b30,14,20,18', 'M16 11v3M12 18h8M16 22v5M40 18v2M36 23h8M40 26v3')],
  ['분수 기차', tile('b2,6,20,18 a26,11,13,13 t43,16,10,8', 'M22 21h4M39 21h4M8 29h.1M16 29h.1M30 29h.1M36 29h.1M48 29h.1')],
  ['숨은 분모 찾기', tile('t18,17,20,16', 'M28 3v7M18 13.5h20M25.5 22a2.5 2.5 0 1 1 3.5 2.5q-1 .5-1 2M28 29.5h.1')],
  ['다음 시간 맛보기', tile('t2,4,52,12 a2,4,21,12 t2,20,52,12 b2,20,31,12', 'M12.5 4v12M23 4v12M33 4v12M43.5 4v12M12.5 20v12M23 20v12M33 20v12M43.5 20v12')],
];
