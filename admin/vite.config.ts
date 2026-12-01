import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const API_PORT = 8788;

export default defineConfig({
  root: "admin",
  base: "/admin/",
  plugins: [tailwindcss()],
  build: {
    outDir: "../dist/admin",
    emptyOutDir: true,
    target: "es2022",
  },
  server: {
    // the preview harness serves the API with a fake bucket; only the dev server proxies
    proxy: { "/admin/api": `http://localhost:${API_PORT}` },
  },
});
