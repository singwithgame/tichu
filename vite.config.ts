import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages 배포 시 서브경로(예: /tichu/)와 로컬 루트(/)를 모두 지원하도록 base를 환경변수로 설정합니다.
const base = process.env.VITE_BASE_PATH || './';

// package.json 버전과 현재 커밋 해시를 빌드 시점에 자동 주입합니다.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};
let buildHash = 'local';
try {
  buildHash = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim();
} catch {
  // git 환경이 없을 때는 기본값 유지
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_HASH__: JSON.stringify(buildHash),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // workbox.globPatterns가 dist 내 모든 코드·아이콘·57장 카드 WebP를 중복 없이 자동 프리캐싱합니다.
      includeAssets: [],
      manifest: {
        name: 'Tichu Training',
        short_name: 'Tichu',
        description: '혼자서 오프라인으로 실전 감각을 키우는 티츄 트레이닝 앱',
        lang: 'ko',
        theme_color: '#0e1116',
        background_color: '#0e1116',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // 모든 코드·스타일·카드 일러스트를 캐싱해 완전 오프라인(비행기 모드)에서도 동작하게 합니다.
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  build: {
    target: 'es2022',
  },
});
