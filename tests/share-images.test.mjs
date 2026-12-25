import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const read = path => readFile(new URL(`../${path}`, import.meta.url));
const html = String(await read('lesson.html'));
const manifest = JSON.parse(await read('public/manifest.webmanifest'));
const stage = String(await read('scripts/stage-pages-lesson.mjs'));
const listed = name => JSON.parse(stage.match(new RegExp(`const ${name} = (\\[.*?)(?:, \\.\\.\\..*)?\\];`))[1].replaceAll("'", '"') + ']');
const [published, offline] = [listed('PUBLIC_FILES'), listed('offlineFiles')];
const version = html.match(/og-image\.jpg\?v=(\d+)/)[1];
const size = async path => { const { width, height } = await sharp(await read(`public/${path}`)).metadata(); return `${width}x${height}`; };

test('링크 미리보기 그림은 1200x630이고 게시 목록에 있다', async () => {
  const images = [...html.matchAll(/(?:og|twitter):image" content="https:\/\/gmlduqzhd123-lab\.github\.io\/Thinking\/([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(images, [`og-image.jpg?v=${version}`, `og-image.jpg?v=${version}`]);
  assert.equal(await size('og-image.jpg'), '1200x630');
  assert.ok(published.includes('og-image.jpg'));
});

test('앱 아이콘은 적힌 크기와 같고, 같은 판 번호를 쓰며, 게시 목록에 있다', async () => {
  assert.equal(manifest.id, '/Thinking/');
  for (const icon of manifest.icons) {
    const [path, v] = icon.src.split('?v=');
    assert.equal(await size(path), icon.sizes, path);
    assert.equal(v, version, path);
    assert.ok(published.includes(path), path);
  }
  assert.ok(html.includes(`<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png?v=${version}">`));
  assert.equal(await size('icons/apple-touch-icon.png'), '180x180');
  assert.ok(published.includes('icons/apple-touch-icon.png'));
});

test('탭 아이콘은 게시 목록과 오프라인 저장 목록에 모두 있다', async () => {
  const path = html.match(/<link rel="icon" href="\/([^"]+)">/)[1];
  assert.equal(await size(path), '64x64');
  assert.ok(published.includes(path) && offline.includes(path), path);
});
