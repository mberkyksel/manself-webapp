import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { thirdPartyNotices } from './build/third-party-notices.js';

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), thirdPartyNotices()],
  test: {
    environment: 'jsdom',
    restoreMocks: true,
  },
  server: {
    port: 5173,
    proxy: {
      // Forward API calls to the Express backend during local development.
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
