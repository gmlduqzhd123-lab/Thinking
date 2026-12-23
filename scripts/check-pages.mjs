const base = process.env.PAGES_URL ?? 'https://gmlduqzhd123-lab.github.io/Thinking/';
const origin = new URL(base);
if (!origin.pathname.endsWith('/')) {
  throw new Error('PAGES_URL must end with /');
}

const checks = [
  { path: '', expected: 200, marker: '<title>생각의 갈림길 AI · 단위분수 비교 수업</title>' },
  { path: 'lesson.html', expected: 200, marker: '<title>생각의 갈림길 AI · 단위분수 비교 수업</title>' },
  { path: 'sw.js', expected: 200, marker: "'thinking-offline-" },
  { path: 'HOLDOUT_DRAFT.tsv', expected: 404 },
  { path: 'models/m01/onnx/model_quantized.onnx', expected: 404 },
  { path: 'wasm/ort-wasm-simd-threaded.jsep.wasm', expected: 404 },
];

let failed = false;
const assetUrls = new Set();
for (const check of checks) {
  const url = new URL(check.path, origin);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    const body = check.marker && response.ok ? await response.text() : '';
    const passed = response.status === check.expected && (!check.marker || body.includes(check.marker));
    console.log(`${passed ? 'PASS' : 'FAIL'} ${url.pathname}: HTTP ${response.status}, expected ${check.expected}${check.marker ? ', content verified' : ''}`);
    failed ||= !passed;
    if (body) {
      for (const match of body.matchAll(/(?:src|href)="([^"]+\.(?:js|css|woff2))"/g)) {
        assetUrls.add(new URL(match[1], origin.origin).toString());
      }
    }
  } catch (error) {
    console.error(`FAIL ${url.pathname}: ${error.message}`);
    failed = true;
  }
}

for (const assetUrl of assetUrls) {
  try {
    const res = await fetch(assetUrl, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    const passed = res.status === 200;
    console.log(`${passed ? 'PASS' : 'FAIL'} ${new URL(assetUrl).pathname}: HTTP ${res.status}, expected 200`);
    failed ||= !passed;
  } catch (error) {
    console.error(`FAIL ${assetUrl}: ${error.message}`);
    failed = true;
  }
}

if (failed) process.exitCode = 1;
