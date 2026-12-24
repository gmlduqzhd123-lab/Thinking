export const FIRST_ITEM = { id: 'M01-UF-01', version: 1 } as const;
export const TRANSFER_ITEM = { id: 'M01-UF-02', version: 1 } as const;
export const CHOICES = ['A', 'B', 'C', 'D'] as const;
export type Choice = typeof CHOICES[number];
export type RawCounts = Record<Choice, string>;

export function emptyCounts(): RawCounts { return { A: '', B: '', C: '', D: '' }; }

export function parseParticipants(raw: string): number | null {
  if (!/^(?:[1-9]|[1-5][0-9]|60)$/.test(raw)) return null;
  return Number(raw);
}

export function validateCounts(raw: RawCounts, participants: number): { counts: Record<Choice, number>; noResponse: number } | null {
  if (!Number.isInteger(participants) || participants < 1 || participants > 60) return null;
  if (CHOICES.some(choice => !/^(?:0|[1-9]\d*)$/.test(raw[choice]))) return null;
  const counts = Object.fromEntries(CHOICES.map(choice => [choice, Number(raw[choice])])) as Record<Choice, number>;
  const total = CHOICES.reduce((sum, choice) => sum + counts[choice], 0);
  if (total > participants) return null;
  return { counts, noResponse: participants - total };
}

export function percentagePointChange(first: number, second: number, participants: number): number {
  return ((second - first) / participants) * 100;
}

/**
 * 보기 A·B에 놓을 순서. 정답 자리를 외우지 못하게 분수마다 다르다.
 * 거수 투표에서 칠판과 학생 화면의 A·B가 같도록, 무작위가 아니라 분수로만 정한다.
 * 3·7·4는 이야기 3개와 깜짝 분수에서 A와 B가 고르게 나오도록 고른 수이다.
 */
export function choiceOrder(bigger: number, smaller: number): [number, number] {
  return (smaller * 3 - bigger) % 7 < 4 ? [smaller, bigger] : [bigger, smaller];
}

/** 소리 내어 읽을 때 맞는 말: 이·사·오·구로 끝나면 '가', 나머지는 '이' (12가, 8이) */
export function withSubject(n: number): string {
  return `${n}${[2, 4, 5, 9].includes(n % 10) ? '가' : '이'}`;
}

export function fractionSegments(denominator: number): { start: number; end: number }[] {
  if (!Number.isInteger(denominator) || denominator < 2 || denominator > 12) throw new RangeError('denominator must be 2–12');
  return Array.from({ length: denominator }, (_, index) => ({ start: index / denominator, end: (index + 1) / denominator }));
}
