import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Relative base: the same build works on GitHub Pages (/repo-name/) and on a root domain.
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    // Offline use on the mountain: the app shell is precached, and the data files are
    // served from the network when reachable, otherwise from the last copy.
    VitePWA({
      registerType: "autoUpdate",
      manifest: false, // public/manifest.webmanifest is used as is
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        globIgnores: ["data/**"],
        navigateFallbackDenylist: [/\/data\//, /llms\.txt$/],
        runtimeCaching: [
          {
            // The JSON API under data/api is for agents; the app never reads it.
            urlPattern: ({ url }) => url.pathname.includes("/data/") && !url.pathname.includes("/data/api/"),
            handler: "NetworkFirst",
            options: { cacheName: "data", networkTimeoutSeconds: 5, expiration: { maxEntries: 20 } },
          },
        ],
      },
    }),
  ],
});
