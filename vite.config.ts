import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
// Shown in Account so we can tell which release a phone is running.
// "0.6.0 · abc1234 · 20261206-142205": package version, commit (Netlify COMMIT_REF) and build time
// (seconds, so every build is different — the self-update test relies on that).
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const version = `${pkg.version} · ${process.env.COMMIT_REF?.slice(0, 7) ?? 'local'} · ${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}`

// The app's name, in one place (app.config.json): page title, manifest, push worker, and __APP_NAME__
// for the app code (src/lib/app.ts).
const app = JSON.parse(readFileSync(new URL('./app.config.json', import.meta.url), 'utf8')) as { name: string; site: string; listed: boolean; licensed: boolean }
const pushSw = () => readFileSync(new URL('./src/sw/push-sw.js', import.meta.url), 'utf8').replaceAll('__APP_NAME__', app.name.replace(/'/g, "\\'"))
const appName = (): Plugin => ({
  name: 'app-name',
  transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', app.name).replaceAll('%APP_SITE%', app.site).replace('%APP_ROBOTS%', app.listed ? 'index, follow' : 'noindex'),
  // /push-sw.js: served in dev, written into the build.
  configureServer(server) {
    server.middlewares.use('/push-sw.js', (_req, res) => { res.setHeader('Content-Type', 'text/javascript'); res.end(pushSw()) })
  },
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'push-sw.js', source: pushSw() }) },
})

// Stage 8: production builds run on Preact's React-compatible layer (about 55 KB less to download
// on the first screen). `npm run dev` keeps React for fast refresh; the browser tests run the build.
const preact = {
  'react-dom/test-utils': 'preact/test-utils',
  'react-dom/client': 'preact/compat/client',
  'react-dom': 'preact/compat',
  'react/jsx-runtime': 'preact/jsx-runtime',
  'react/jsx-dev-runtime': 'preact/jsx-dev-runtime',
  react: 'preact/compat',
}

export default defineConfig(({ command }) => ({
  resolve: command === 'build' ? { alias: preact } : {},
  define: { __APP_VERSION__: JSON.stringify(version), __APP_NAME__: JSON.stringify(app.name), __LICENSED__: JSON.stringify(app.licensed), __PREVIEW__: JSON.stringify(process.env.CONTEXT !== 'production') },
  plugins: [
    react(),
    appName(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered in src/lib/pwa.ts so the app can control when it reloads onto a new version.
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      // Splash screens are fetched by iOS when the app is added to the home screen, not precached.
      manifest: {
        id: '/',
        name: app.name,
        short_name: app.name,
        description: 'A family investing app for Australian teens and their parents.',
        lang: 'en-AU',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#fffdf5',
        theme_color: '#1d4a3b',
        icons: [
          { src: '/icons/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell only. Supabase API calls always go to the network.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // A course is only downloaded by someone who opens it, then kept for later (and for no signal).
        globIgnores: ['splash/**', 'assets/course[1-6]-*.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/\.netlify\//],
        runtimeCaching: [{ urlPattern: /\/assets\/course[1-6]-[\w-]+\.js$/, handler: 'CacheFirst', options: { cacheName: 'courses', expiration: { maxEntries: 12 } } }],
        // Stage 13: web push (show a notification, open its screen when tapped).
        importScripts: ['/push-sw.js'],
        // A new version takes over as soon as it has downloaded.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
}))
