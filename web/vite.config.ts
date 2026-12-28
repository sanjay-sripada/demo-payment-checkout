import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const proxy = {
  "/api": {
    target: process.env.API_URL ?? "http://localhost:3001",
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy,
  },
  // Serves the built site in production.
  preview: {
    host: "0.0.0.0",
    port: Number(process.env.PORT ?? 4173),
    strictPort: true,
    allowedHosts: [".up.railway.app"],
    proxy,
  },
});
