/**
 * M03 단위분수 응용 비교 · 단원 설정.
 *
 * 같은 전체에서 등분 수 차이가 큰 단위분수(1/2 vs 1/6, 전이 1/3 vs 1/8)를 비교하며
 * 단위분수의 크기 관계를 일반화합니다.
 */
import type { UnitConfig } from '../unit-types';

/** 수업 화면이 쓰는 기본 정보. AI 예문 등과 나누어 두어 필요한 것만 불러온다. */
export const topic: Pick<UnitConfig, 'id' | 'title' | 'denominators'> = {
  id: 'M03',
  title: '🎀 색테이프 자르기 · 단위분수 응용 비교 (1/2과 1/6)',
  denominators: {
    first: [2, 6],
    transfer: [3, 8],
  },
};

const m03: UnitConfig = {
  ...topic,
  description: '길이가 같은 색테이프와 리본을 똑같이 나누어 1/2과 1/6 한 조각의 크기를 비교합니다.',

  cards: [
    {
      id: 'A',
      title: '반으로 나누기와 여섯으로 나누기',
      text: '같은 길이의 전체를 2등분과 6등분해 한 조각의 길이를 직접 비교합니다.',
      hint: '6이 2보다 크니까 1/6이 더 크다는 생각을 점검합니다.',
    },
    {
      id: 'B',
      title: '등분 배수와 조각 크기 관계',
      text: '2등분한 조각을 다시 3등분하면 6등분이 된다는 점을 통해 조각 크기를 관찰합니다.',
      hint: '나누는 수가 커질수록 한 조각이 얼마나 작아지는지 살펴봅니다.',
    },
    {
      id: 'C',
      title: '단위분수 개수로 전체 채우기',
      text: '1/2 두 조각과 1/6 여섯 조각을 모아 같은 전체가 되는지 확인합니다.',
      hint: '분모가 전체를 똑같이 나눈 조각 수임을 확인합니다.',
    },
  ],

  examples: [
    { id: 'E1', text: '6이 2보다 훨씬 크니까 1/6 조각이 더 길다고 생각해요.', expected: 'A' },
    { id: 'E2', text: '같은 전체를 더 많이 나누면 한 조각의 길이는 짧아져요.', expected: 'B' },
    { id: 'E3', text: '전체 리본의 길이가 서로 다르면 비교할 수 없어요.', expected: 'hold' },
    { id: 'E4', text: '1/6이 무엇을 나타내는지 잘 모르겠어요.', expected: 'C' },
    { id: 'E5', text: '길이에 대한 설명이 없어서 알기 어려워요.', expected: 'hold' },
    { id: 'E6', text: '쉬는 시간에 물 마시러 다녀왔어요.', expected: 'hold' },
  ],

  holdPatterns: [
    { pattern: '전체.{0,8}(서로 다르|다르)|서로 다른 전체', reason: '전체의 크기가 다르다는 조건이 있어 별도 확인이 필요합니다.' },
    { pattern: '더 많이 나누면.{0,12}(작아|짧아)|더 많이 나눌수록.{0,12}(작아|짧아)', reason: '같은 전체에서 한 조각이 작아진다는 설명입니다. 혼동으로 단정하지 않습니다.' },
    { pattern: '모르겠|정보가 없|알 수 없', reason: '설명 정보가 부족해 이유를 더 확인해야 합니다.' },
  ],

  thresholds: {
    minSimilarity: 0.48,
    minMargin: 0.045,
  },
};

export default m03;
