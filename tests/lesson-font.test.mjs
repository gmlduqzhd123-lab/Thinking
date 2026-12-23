import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const list = (dir, pattern) => readdirSync(new URL(`../${dir}`, import.meta.url)).filter(f => pattern.test(f)).map(f => `${dir}/${f}`);
const screens = ['lesson.html', 'src/ys-kit.ts', ...list('src', /^lesson.*\.ts$/), ...list('src/units', /\.ts$/)];

test('수업 화면 글자는 모두 앱 글꼴에 들어 있다', () => {
  const inFont = new Set(read('src/fonts/thinking-sans.txt'));
  // 설치 안내에서 브라우저 메뉴 모양을 그대로 보여 주는 기호는 기기 글꼴로 보인다
  const deviceOnly = new Set('⋮≡');
  const missing = new Set(screens.flatMap(path => [...read(path).replace(/^\s*\/\/.*$/gm, '')]).filter(c => c > '~' && !inFont.has(c) && !deviceOnly.has(c)));
  assert.deepEqual([...missing], [], 'scripts/subset-font.py를 다시 실행하세요');
});

test('수업 화면 코드에는 그림 문자(이모지)를 쓰지 않는다', () => {
  for (const path of screens) assert.deepEqual((read(path).match(/\p{Extended_Pictographic}/gu) ?? []).filter(c => c !== '©'), [], path);
});
