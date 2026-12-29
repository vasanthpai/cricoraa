import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { readFileSync } from 'node:fs';
import { chooseLook, MODE_KEY, SITE_THEME_KEY } from './src/lib/early-look.ts';
import { readFlags, THEME_MODES } from './src/lib/theme-flags.ts';

/**
 * The release name Sentry groups errors by: the app version (release-please bumps the root
 * package.json), plus the commit on staging, where the version doesn't change between deploys.
 */
const version = (
  JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;
const commit = process.env.GITHUB_SHA?.slice(0, 7);
const release = process.env.VITE_APP_ENV === 'staging' && commit ? `${version}+${commit}` : version;

// Source maps go to Sentry only from the deploy workflows, which have the token; they are
// deleted after the upload so readable code is never served.
const uploadSourceMaps = !!process.env.SENTRY_AUTH_TOKEN;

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

/**
 * Sets the theme and mode before the first paint (ADR 0025), so a light page never flashes
 * dark while the app loads. The script is the app's own chooseLook, inlined with the build's
 * default theme; it reads the admin's theme as this phone last heard it (ADR 0026). The app runs
 * the same function again once it starts.
 */
function earlyLook(): Plugin {
  let env: Record<string, string> = {};
  return {
    name: 'cricoraa-early-look',
    configResolved(config) {
      env = { ...loadEnv(config.mode, config.envDir || process.cwd(), 'VITE_') };
      for (const key of ['VITE_DEFAULT_THEME']) {
        if (process.env[key]) env[key] = process.env[key]!;
      }
    },
    transformIndexHtml() {
      const flags = readFlags(env);
      const settings = JSON.stringify({
        defaultTheme: flags.defaultTheme,
        modes: THEME_MODES,
      });
      const script = `(function () {
  try {
    var settings = ${settings};
    var saved = function (key) { try { return localStorage.getItem(key); } catch (e) { return null; } };
    var look = (${chooseLook.toString()})({
      search: location.search,
      siteTheme: saved(${JSON.stringify(SITE_THEME_KEY)}),
      savedMode: saved(${JSON.stringify(MODE_KEY)}),
      prefersDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
      defaultTheme: settings.defaultTheme,
      modes: settings.modes,
    });
    document.documentElement.setAttribute('data-theme', look.theme);
    document.documentElement.setAttribute('data-mode', look.mode);
  } catch (e) {}
})();`;
      return [{ tag: 'script', children: script, injectTo: 'head' }];
    },
  };
}

export default defineConfig({
  define: { __APP_RELEASE__: JSON.stringify(release) },
  build: { sourcemap: uploadSourceMaps ? 'hidden' : false },
  plugins: [
    react(),
    earlyLook(),
    liveConfig(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Cricoraa',
        short_name: 'Cricoraa',
        description: 'Score matches and run cricket tournaments — even offline.',
        // Broadcast (ADR 0025): the navy of its panels and its light page background.
        theme_color: '#0d1b3e',
        background_color: '#f4f6fa',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // Admin, blog, the streaming overlay and the big screen are useless offline: phones don't download them
        // with the app.
        // PostBody holds what the admin editor and the blog pages share.
        globIgnores: [
          '**/node_modules/**/*',
          '**/AdminPage-*.js',
          '**/BlogPages-*.js',
          '**/PostBody-*.js',
          '**/OverlayPage-*.js',
          '**/ScreenPage-*.js',
          '**/Printables-*.js',
        ],
      },
    }),
    uploadSourceMaps &&
      sentryVitePlugin({
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        authToken: process.env.SENTRY_AUTH_TOKEN,
        release: { name: release },
        sourcemaps: { delete: true },
        telemetry: false,
      }),
  ],
  server: { port: 5173 },
  test: {
    name: '@cricoraa/web',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
