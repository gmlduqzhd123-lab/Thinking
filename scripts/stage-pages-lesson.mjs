import { createHash } from 'node:crypto';
import { readFile, readdir, mkdir, copyFile, writeFile } from 'node:fs/promises';
import { resolve, join, basename } from 'node:path';

const targetArg = process.argv[2];
if (!targetArg) throw new Error('Usage: node scripts/stage-pages-lesson.mjs <empty-stage-directory> [dist-directory]');
const target = resolve(targetArg);
const dist = resolve(process.argv[3] ?? join(import.meta.dirname, '../dist'));
const html = await readFile(join(dist, 'lesson.html'), 'utf8');
if (!html.includes('<title>생각의 갈림길 AI · 단위분수 비교 수업</title>')) throw new Error('Missing lesson page title');
const references = [...html.matchAll(/(?:src|href)="(\/Thinking\/assets\/[^"\s]+)"/g)].map(match => match[1]);
const assets = [...new Set(references.map(reference => reference.split('/').at(-1)))];
if (assets.length !== 5 || !assets.some(name => /^thinking-sans-.+\.woff2$/.test(name)) || !assets.some(name => /^lesson-.+\.js$/.test(name)) || !assets.some(name => /^lesson-.+\.css$/.test(name)) || !assets.some(name => /^(?:modulepreload-polyfill|constants)-.+\.js$/.test(name))) throw new Error('Unexpected lesson asset graph');
if (!assets.some(name => /^qr-encoder-.+\.js$/.test(name))) throw new Error('Missing local QR encoder');
if (assets.some(name => basename(name) !== name)) throw new Error('Unexpected asset path');
try { await readdir(target); throw new Error('Stage directory already exists'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
await mkdir(join(target, 'assets'), { recursive: true });
await copyFile(join(dist, 'lesson.html'), join(target, 'lesson.html'));
await copyFile(join(dist, 'lesson.html'), join(target, 'index.html'));
for (const asset of assets) await copyFile(join(dist, 'assets', asset), join(target, 'assets', asset));
// 엽쌤 앱 공통 파일(앱 설치·QR·공유 그림·아이콘). 모델·WASM은 여기 없다.
const PUBLIC_FILES = ['manifest.webmanifest', 'qr.svg', 'og-image.jpg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];
await mkdir(join(target, 'icons'), { recursive: true });
for (const file of PUBLIC_FILES) await copyFile(join(dist, file), join(target, file));
const staged = await readdir(join(target, 'assets'));
if (staged.length !== 5) throw new Error('Staged asset count mismatch');
// 오프라인용 sw.js: 방금 게시 폴더에 담은 수업 화면 파일만 저장 목록에 넣고, 내용이 바뀌면 버전도 바뀐다.
const offlineFiles = ['', 'index.html', 'lesson.html', 'manifest.webmanifest', 'icons/favicon-32.png', ...staged.map(name => `assets/${name}`)];
const template = await readFile(resolve(import.meta.dirname, '../src/service-worker.js'), 'utf8');
const hash = createHash('sha256').update(template);
for (const file of offlineFiles) hash.update(file).update(await readFile(join(target, file || 'index.html')));
await writeFile(join(target, 'sw.js'), template.replace(/^\/\/ scripts.*\n/m, '').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(offlineFiles)));
console.log(JSON.stringify({ staged: ['index.html', 'lesson.html', ...PUBLIC_FILES, 'sw.js', ...staged.map(name => `assets/${name}`)], omitted: 'local ONNX model, WASM, holdout TSV' }, null, 2));
