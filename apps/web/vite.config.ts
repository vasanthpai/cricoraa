import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Writes live-config.json for the link-preview Pages Function (functions/m). It holds only the
 * public Supabase URL and anon key, which the app bundle already contains.
 */
function liveConfig(): Plugin {
  let env: Record<string, string> = {};
  return {
    name: 'cricoraa-live-config',
    apply: 'build',
    configResolved(config) {
      env = loadEnv(config.mode, config.envDir || process.cwd(), 'VITE_');
    },
    generateBundle() {
      const supabaseUrl = env.VITE_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
      const anonKey = env.VITE_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !anonKey) return;
      this.emitFile({
        type: 'asset',
        fileName: 'live-config.json',
        source: JSON.stringify({ supabaseUrl, anonKey }),
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    liveConfig(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Cricoraa',
        short_name: 'Cricoraa',
        description: 'Score matches and run cricket tournaments — even offline.',
        theme_color: '#1f7a4d',
        background_color: '#f7faf8',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
      },
    }),
  ],
  server: { port: 5173 },
  test: {
    name: '@cricoraa/web',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
