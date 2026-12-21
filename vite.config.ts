import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages 배포 시 서브경로(예: /tichu/)와 로컬 루트(/)를 모두 지원하도록 base를 환경변수로 설정합니다.
const base = process.env.VITE_BASE_PATH || './';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // workbox.globPatterns가 dist 내 모든 코드·아이콘·57장 카드 WebP를 중복 없이 자동 프리캐싱합니다.
      includeAssets: [],
      manifest: {
        name: '솔로 티츄 — 오프라인 공식 티츄',
        short_name: '솔로 티츄',
        description: '광고 없이 혼자서 오프라인으로 즐기는 100% 공식 룰 티츄 게임',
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
