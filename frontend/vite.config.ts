import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

/** Dark charcoal surface (`--wb-bg` in src/index.css). */
const CHARCOAL = "#09090b";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      // `globPatterns` below already covers public/ icons; avoid duplicate precache entries.
      includeManifestIcons: false,
      manifest: {
        id: "/",
        name: "Lexflare",
        short_name: "Lexflare",
        description: "Fast, focused academic English vocabulary training. Works fully offline.",
        lang: "en",
        start_url: ".",
        scope: ".",
        display: "standalone",
        orientation: "any",
        theme_color: CHARCOAL,
        background_color: CHARCOAL,
        categories: ["education"],
        icons: [
          { src: "icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "icons/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // App shell + every vocabulary chunk (data/manifest.json, data/sections/*.json) and the
        // locally bundled fonts, so every section and game runs fully offline once installed.
        globPatterns: ["**/*.{html,js,css,svg,png,ico,json,woff2}"],
        // wordLoader appends `?v=<hash>` to section URLs; match them to the precached entry.
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Fonts are bundled locally via @fontsource; this only guards any future external font CDN.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: {
              cacheName: "lexflare-fonts",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    target: "es2022",
    cssMinify: true,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
