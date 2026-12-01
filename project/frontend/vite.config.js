import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react()],
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: "./src/setupTests.js",
    },
    server: {
      port: Number(env.VITE_PORT) || 5173,
      proxy: {
        "/api": env.VITE_API_PROXY_TARGET || "http://127.0.0.1:3001",
      },
    },
  };
});
