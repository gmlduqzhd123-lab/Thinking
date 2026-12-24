import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_ITEM, TRANSFER_ITEM, choiceOrder, fractionSegments, parseParticipants, percentagePointChange, validateCounts, withSubject } from '../src/lesson-core.ts';

test('participant and complete count validation keep unknown separate from no response', () => {
  for (const invalid of ['', '0', '-1', '1.5', '61', '01', ' 20']) assert.equal(parseParticipants(invalid), null);
  assert.equal(parseParticipants('1'), 1); assert.equal(parseParticipants('60'), 60);
  const valid = validateCounts({ A: '10', B: '5', C: '2', D: '1' }, 20);
  assert.equal(valid?.counts.D, 1);
  assert.equal(valid?.noResponse, 2);
  for (const value of ['', '-1', '1.5', '1e2']) assert.equal(validateCounts({ A: value, B: '0', C: '0', D: '0' }, 20), null);
  assert.equal(validateCounts({ A: '21', B: '0', C: '0', D: '0' }, 20), null);
});

test('숫자 뒤의 이·가는 소리 내어 읽을 때에 맞다', () => {
  assert.equal([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(withSubject).join(' '), '2가 3이 4가 5가 6이 7이 8이 9가 10이 11이 12가');
});

test('정답 자리: 이야기 3개에 A와 B가 섞이고, 모든 분수에서 한쪽으로 몰리지 않는다', () => {
  const side = ([a, b]) => choiceOrder(a, b)[0] === a ? 'A' : 'B';
  // 이야기 차례대로 [처음 문제, 응용 문제]. 바꾸면 칠판과 학생 기기의 버전이 다른 동안 거수가 어긋난다.
  assert.deepEqual([[[3, 5], [4, 6]], [[4, 7], [5, 8]], [[2, 6], [3, 8]]].map(story => story.map(side).join('')), ['AB', 'BA', 'BB']);
  const pairs = [];
  for (let a = 2; a < 12; a++) for (let b = a + 1; b <= 12; b++) pairs.push([a, b]);
  for (const [a, b] of pairs) assert.deepEqual(choiceOrder(a, b).toSorted((x, y) => x - y), [a, b]);
  const share = pairs.filter(pair => side(pair) === 'A').length / pairs.length;
  assert.ok(share > 0.4 && share < 0.6, `A 비율 ${share}`);
  // 깜짝 분수는 [처음, 응용] 네 가지 조합이 고루 나와야 1번 답으로 2번 답을 짐작하지 못한다
  const both = {};
  for (const [a, b] of pairs) { const key = side([a, b]) + side([Math.min(11, a + 1), Math.min(12, b + 2)]); both[key] = (both[key] ?? 0) + 1 / pairs.length; }
  assert.ok(['AA', 'AB', 'BA', 'BB'].every(key => both[key] > 0.15 && both[key] < 0.35), JSON.stringify(both));
});

test('first and reselect share an item; transfer differs; 10/20 to 15/20 is 25 percentage points', () => {
  assert.equal(FIRST_ITEM.id, 'M01-UF-01'); assert.equal(FIRST_ITEM.version, 1);
  assert.notEqual(FIRST_ITEM.id, TRANSFER_ITEM.id);
  assert.equal(percentagePointChange(10, 15, 20), 25);
});

test('all supported unit fraction bars partition one exact whole', () => {
  for (let denominator = 2; denominator <= 12; denominator++) {
    const segments = fractionSegments(denominator);
    assert.equal(segments.length, denominator);
    assert.equal(segments[0].start, 0);
    assert.equal(segments.at(-1).end, 1);
    for (let i = 1; i < segments.length; i++) assert.equal(segments[i].start, segments[i - 1].end);
  }
  assert.throws(() => fractionSegments(1), RangeError);
  assert.throws(() => fractionSegments(13), RangeError);
});
