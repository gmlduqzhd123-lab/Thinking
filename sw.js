// 인터넷이 끊겨도 수업 화면이 열리게 하는 서비스 워커.
// CLAUDE.md 보호 규칙: 캐시 이름은 thinking-으로 시작하고, 지울 때도 thinking-만 지우며,
// 아래 목록(수업 화면 파일) 밖의 요청은 가로채지 않는다. AI 모델·WASM은 목록에 넣지 않는다.
const CACHE = 'thinking-offline-c440b5d728b0';
const FILES = new Set(["","index.html","lesson.html","manifest.webmanifest","icons/favicon-32.png","assets/constants-CYr9ulPU.js","assets/lesson-CTbKgJns.css","assets/lesson-DbRgJXst.js","assets/qr-encoder-QMPRWlhW.js","assets/thinking-sans-t7nZZ6OU.woff2"].map(path => new URL(path, self.registration.scope).href));
const PAGE_WAIT_MS = 3000;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll([...FILES].map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('thinking-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const key = url.origin + url.pathname;
  if (event.request.method !== 'GET' || !FILES.has(key)) return;
  event.respondWith(event.request.mode === 'navigate' ? openPage(event.request, key) : openFile(event.request, key));
});

async function saved(key) {
  return (await caches.open(CACHE)).match(key);
}

/** 화면 파일 이름에는 내용 표시가 붙어 있어 저장본이 곧 최신이다. */
async function openFile(request, key) {
  return (await saved(key)) ?? fetch(request);
}

/** 인터넷이 되면 항상 최신 화면을, 끊겼거나 3초 넘게 느리면 저장해 둔 화면을 연다. */
async function openPage(request, key) {
  const offline = await saved(key);
  if (!offline) return fetch(request);
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), PAGE_WAIT_MS);
  try {
    const latest = await fetch(request, { cache: 'no-cache', signal: wait.signal });
    return latest.ok || latest.type === 'opaqueredirect' ? latest : offline;
  } catch {
    return offline;
  } finally {
    clearTimeout(timer);
  }
}
