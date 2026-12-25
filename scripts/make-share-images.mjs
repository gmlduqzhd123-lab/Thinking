// 링크 미리보기 그림(public/og-image.jpg)과 앱 아이콘(public/icons)을 만든다. 로고의 길과 점 자리는 화면 머리글이 쓰는 src/lesson-icons.ts에서 가져온다.
// 그림을 바꾸면 lesson.html과 manifest.webmanifest의 ?v= 숫자도 올린다(메신저와 브라우저가 예전 그림을 기억하기 때문).
// 학생도 받는 링크이므로 정답(더 큰 분수)이 보이면 안 된다. 두 분수는 크기가 같고, 정사각형으로 잘려도 함께 잘리게 위아래로 놓는다.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '..');
const [ink, blue, amber, white, dot] = ['#15181e', '#1f5eff', '#ffb224', '#fff', '#ffc940'];
const [, road, cx, cy] = (await readFile(resolve(root, 'src/lesson-icons.ts'), 'utf8')).match(/LOGO = .*?<path d="([^"]+)"\/><circle cx="([\d.]+)" cy="([\d.]+)"/);
const font = (await readFile(resolve(root, 'src/fonts/thinking-sans.woff2'))).toString('base64');

const share = `<style>
@font-face { font-family: T; src: url(data:font/woff2;base64,${font}); font-weight: 400 800 }
* { box-sizing: border-box; margin: 0 }
body { position: relative; width: 1200px; height: 630px; background: ${white}; color: ${ink}; font: 800 142px/1.08 T; letter-spacing: -.045em; overflow: hidden }
body > * { position: absolute; white-space: nowrap }
h1 { left: 78px; top: 92px; font: inherit }
p { left: 82px; top: 438px; font-size: 64px; letter-spacing: -.045em }
b { left: 922px; width: 216px; height: 216px; border-radius: 50%; background: ${amber}; display: grid; place-content: center; justify-items: center; font-size: 84px; line-height: .9; letter-spacing: -.02em }
b i { font-style: normal; padding: 0 .1em }
b i:first-child { border-bottom: .085em solid; padding-bottom: .045em; margin-bottom: .075em }
</style>
<svg width="1200" height="630"><path d="M640 315H706C850 315 800 164 960 164M706 315C850 315 800 466 960 466" fill="none" stroke="${ink}" stroke-width="66" stroke-linecap="round"/><circle cx="640" cy="315" r="56" fill="${blue}"/></svg>
<b style="top:56px"><i>1</i><i>3</i></b><b style="top:358px"><i>1</i><i>5</i></b>
<h1>생각의<br>갈림길</h1><p>어느 쪽이 더 클까요?</p>`;

const browser = await chromium.launch({ executablePath: process.env.M0_BROWSER_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(share);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot();
  await sharp(png).jpeg({ quality: 92, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(resolve(root, 'public/og-image.jpg'));
} finally { await browser.close(); }

// [파일, 크기, 로고가 차지하는 비율, 선 굵기]. maskable은 기기가 가장자리를 잘라 내므로 로고를 작게, 탭 아이콘은 작게 보이므로 굵게 그린다.
for (const [name, size, scale, line] of [['icon-192', 192, 74, 4.4], ['icon-512', 512, 74, 4.4], ['icon-maskable-512', 512, 60, 4.4], ['apple-touch-icon', 180, 70, 4.4], ['favicon-64', 64, 88, 5.4]]) {
  const edge = (100 - scale) / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="${blue}"/><svg x="${edge}" y="${edge}" width="${scale}" height="${scale}" viewBox="1 -1 30 34"><path d="${road}" fill="none" stroke="${white}" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${cx}" cy="${cy}" r="${line > 5 ? 5 : 4.4}" fill="${dot}"/></svg></svg>`;
  await writeFile(resolve(root, `public/icons/${name}.png`), await sharp(Buffer.from(svg)).removeAlpha().png({ compressionLevel: 9, palette: true }).toBuffer());
}
