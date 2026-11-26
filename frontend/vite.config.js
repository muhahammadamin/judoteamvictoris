import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// В разработке запросы к API и загруженным файлам проксируются на бэкенд (порт 3000).
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3000",
      "/uploads": "http://localhost:3000",
    },
  },
});
