// 화면 설정(어두운 화면·큰글씨·효과음)만 기기에 기억한다. 학생 답·학급 집계는 저장하지 않는다.
// 이름은 CLAUDE.md 보호 규칙에 따라 thinking-으로 시작한다.
const KEY = 'thinking-settings';

export type Settings = { theme?: 'light' | 'dark'; scale?: 'normal' | 'large'; sound?: boolean };

/** 저장된 글을 읽는다. 모르는 값이나 깨진 글은 버린다. */
export function parseSettings(raw: string | null): Settings {
  const out: Settings = {};
  try {
    const data = JSON.parse(raw ?? '{}') ?? {};
    if (data.theme === 'light' || data.theme === 'dark') out.theme = data.theme;
    if (data.scale === 'normal' || data.scale === 'large') out.scale = data.scale;
    if (typeof data.sound === 'boolean') out.sound = data.sound;
  } catch {
    // 깨진 글은 기본 설정으로 본다.
  }
  return out;
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return {}; // 저장을 막은 기기
  }
}

/** 방금 바꾼 설정 하나만 더해 기억한다. */
export function saveSetting(change: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadSettings(), ...change }));
  } catch {
    // 저장을 막은 기기에서는 이번 화면에만 적용된다.
  }
}
