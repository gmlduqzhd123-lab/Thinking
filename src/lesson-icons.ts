// 화면 아이콘. 그림 문자(이모지)는 기기마다 모양이 달라 쓰지 않고, 여기서 직접 그린다.
const line = (d: string) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

export const LOGO = '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 30V18M16 19C16 12 6 14 6 5M16 19c0-7 10-5 10-14"/><circle cx="26" cy="5" r="4.2"/></svg>';

export const ICONS = {
  install: line('M12 4v11m-4-4 4 4 4-4M5 20h14'),
  qr: line('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM19 14v2M14 19h2M19 19h1v1'),
  sound: line('M4 9h4l5-4v14l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11'),
  mute: line('M4 9h4l5-4v14l-5-4H4zM17 9.5l5 5M22 9.5l-5 5'),
  board: line('M3 5h18v12H3zM8 21h8M12 17v4'),
  unboard: line('M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'),
  text: line('M3 19 9 5l6 14M5 14.5h8M19 9v8M15 13h8'),
  untext: line('M3 19 9 5l6 14M5 14.5h8M16 13h7'),
  moon: line('M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z'),
  sun: line('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19'),
};

const unit = (body: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;

/** 주제 카드 그림: 초코바·피자·색테이프 */
export const UNIT_ICONS: Record<string, string> = {
  M01: unit('<path d="M10 9h28a4 4 0 0 1 4 4v14c-3-1-5 1-5 3-3 0-4 2-3 5-3 0-5 2-4 5H10a4 4 0 0 1-4-4V13a4 4 0 0 1 4-4z" fill="#6b3a26"/><path d="M10 15h9v9h-9zM21 15h9v9h-9zM32 15h7v9h-7zM10 27h9v9h-9zM21 27h8v9h-8z" fill="#8a5038"/>'),
  M02: unit('<path d="M6 13C16 5 32 5 42 13l-3 5C30 11 18 11 9 18z" fill="#c9773a"/><path d="M9 18C18 11 30 11 39 18L24 44z" fill="#ffcf5a"/><g fill="#e2472f"><circle cx="19" cy="21" r="3.6"/><circle cx="29" cy="20" r="3.6"/><circle cx="24" cy="31" r="3.6"/></g>'),
  M03: unit('<path d="M20 38h24l-4-4 4-4H30z" fill="#ff93a8"/><circle cx="20" cy="22" r="16" fill="#f0506e"/><circle cx="20" cy="22" r="10" fill="#ff93a8"/><circle cx="20" cy="22" r="6" fill="#fff"/>'),
};
