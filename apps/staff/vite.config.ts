import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import path from "node:path";

export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, path.resolve(__dirname, "../.."), "");
  const basePath = rootEnv.VITE_STAFF_BASE_PATH || "/staff/";
  return {
    base: basePath,
    envDir: path.resolve(__dirname, "../.."),
    plugins: [
      react(),
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["favicon.svg", "apple-touch-icon.png"],
        manifest: {
          id: basePath,
          name: "Wawancellcomp · Portal Karyawan",
          short_name: "Wawan Staff",
          description: "Portal kerja dan operasional karyawan Wawancellcomp.",
          lang: "id",
          start_url: basePath,
          scope: basePath,
          display: "standalone",
          orientation: "portrait-primary",
          theme_color: "#080c12",
          background_color: "#080c12",
          icons: [
            { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
            { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
            { src: "pwa-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
          ]
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,ico,png,svg,webmanifest}"]
        }
      })
    ],
    resolve: {
      alias: {
        "@wawancellcomp/shared": path.resolve(__dirname, "../../packages/shared/src")
      }
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("/node_modules/firebase/") || id.includes("/node_modules/@firebase/")) {
              return "firebase";
            }
          }
        }
      }
    }
  };
});
