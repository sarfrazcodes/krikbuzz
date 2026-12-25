import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "../../", "");
  return {
    envDir: "../../",
    plugins: [react(), tailwind()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        "/ws": { target: "ws://127.0.0.1:" + (env.PORT || 4000), ws: true },
        "/api": "http://127.0.0.1:" + (env.PORT || 4000),
      },
    },
  };
});
