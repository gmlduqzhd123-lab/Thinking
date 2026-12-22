/**
 * M02 단위분수 심화 비교 · 단원 설정.
 *
 * 같은 전체에서 등분 수가 더 세밀해진 단위분수(1/4 vs 1/7, 전이 1/5 vs 1/8)를 비교합니다.
 */
import type { UnitConfig } from '../unit-types';

/** 수업 화면이 쓰는 기본 정보. AI 예문 등과 나누어 두어 필요한 것만 불러온다. */
export const topic: Pick<UnitConfig, 'id' | 'title' | 'denominators'> = {
  id: 'M02',
  title: '🍕 피자 조각 고르기 · 단위분수 심화 비교 (1/4과 1/7)',
  denominators: {
    first: [4, 7],
    transfer: [5, 8],
  },
};

const m02: UnitConfig = {
  ...topic,
  description: '크기가 같은 피자와 리본을 똑같이 나누어 1/4과 1/7 한 조각의 크기를 비교합니다.',

  cards: [
    {
      id: 'A',
      title: '같은 전체 세밀하게 나누기',
      text: '같은 길이의 전체를 4등분과 7등분해 한 조각의 길이를 직접 비교합니다.',
      hint: '분모 7이 4보다 크니까 1/7이 크다는 생각을 살핍니다.',
    },
    {
      id: 'B',
      title: '등분 수와 조각 크기 규칙 찾기',
      text: '등분 수를 4에서 7로 늘릴 때 한 조각의 크기가 어떻게 변하는지 규칙을 찾습니다.',
      hint: '나누는 횟수가 늘어날수록 한 조각이 작아지는 이유를 설명해 봅니다.',
    },
    {
      id: 'C',
      title: '단위분수 모아 전체 확인하기',
      text: '1/4 네 조각과 1/7 일곱 조각을 각각 모아 처음 전체와 같은지 확인합니다.',
      hint: '단위분수가 전체의 몇 분의 일인지 의미를 되짚습니다.',
    },
  ],

  examples: [
    { id: 'E1', text: '7이 4보다 크니까 1/7 조각이 더 크다고 생각해요.', expected: 'A' },
    { id: 'E2', text: '같은 전체를 더 여러 번 나눌수록 한 조각은 줄어들어요.', expected: 'B' },
    { id: 'E3', text: '전체 크기가 서로 다르면 1/4과 1/7을 바로 비교할 수 없어요.', expected: 'hold' },
    { id: 'E4', text: '1/7이 전체를 어떻게 나눈 것인지 잘 모르겠어요.', expected: 'C' },
    { id: 'E5', text: '문제에 그림이나 길이 설명이 전혀 없어요.', expected: 'hold' },
    { id: 'E6', text: '점심시간에 친구들과 축구를 했어요.', expected: 'hold' },
  ],

  holdPatterns: [
    { pattern: '전체.{0,8}(서로 다르|다르)|서로 다른 전체', reason: '전체의 크기가 다르다는 조건이 있어 별도 확인이 필요합니다.' },
    { pattern: '더 많이 나누면.{0,12}작아|더 많이 나눌수록.{0,12}작아|여러 번 나눌수록.{0,12}줄어', reason: '같은 전체에서 한 조각이 작아진다는 설명입니다. 혼동으로 단정하지 않습니다.' },
    { pattern: '모르겠|정보가 없|알 수 없', reason: '설명 정보가 부족해 이유를 더 확인해야 합니다.' },
  ],

  thresholds: {
    minSimilarity: 0.48,
    minMargin: 0.045,
  },
};

export default m02;
