import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSettings, loadSettings, saveSetting } from '../src/settings.ts';

test('settings keep only known values', () => {
  assert.deepEqual(parseSettings('{"theme":"dark","scale":"large","sound":false,"answer":"A"}'), { theme: 'dark', scale: 'large', sound: false });
  assert.deepEqual(parseSettings('{"theme":"pink","scale":3,"sound":"no"}'), {});
});

test('broken or missing settings fall back to defaults', () => {
  for (const raw of [null, '', '{', 'null', '3', '[]']) assert.deepEqual(parseSettings(raw), {});
});

test('blocked storage never throws', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  try {
    assert.deepEqual(loadSettings(), {});
    saveSetting({ theme: 'dark' });
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
