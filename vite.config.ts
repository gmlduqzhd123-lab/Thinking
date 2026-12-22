import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// 화면 틀(템플릿 문자열)의 줄 앞 들여쓰기를 빼 묶음 용량을 줄인다. 줄바꿈은 남아 HTML 표시는 같다.
const stripTemplateIndent = {
  name: 'strip-template-indent',
  apply: 'build' as const,
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    return id.endsWith('/src/lesson.ts') ? { code: code.replace(/\n[ \t]+/g, '\n'), map: null } : null;
  },
};

export default defineConfig({
  plugins: [stripTemplateIndent],
  base: process.env.APP_BASE || '/',
  build: {
    target: 'es2022',
    rollupOptions: {
      output: { manualChunks: { 'qr-encoder': ['qrcode-generator'] } },
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        lesson: resolve(import.meta.dirname, 'lesson.html'),
        lessonAi: resolve(import.meta.dirname, 'lesson-ai.html'),
      },
    },
  },
});
