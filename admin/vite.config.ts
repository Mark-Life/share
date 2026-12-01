import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { ADMIN_PATH } from "../skills/share/scripts/meta.ts";
import { API_PREFIX } from "../src/api/paths.ts";

const API_PORT = 8788;

export default defineConfig({
  root: "admin",
  base: `/${ADMIN_PATH}/`,
  plugins: [tailwindcss()],
  build: {
    outDir: "../dist/admin",
    emptyOutDir: true,
    target: "es2022",
  },
  server: {
    // `bun run preview` serves the API over a fake bucket; only the dev server proxies
    proxy: { [API_PREFIX]: `http://localhost:${API_PORT}` },
  },
});
