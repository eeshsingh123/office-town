import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// GitHub Pages serves the site from the repo's folder, so every link starts with its name.
export default defineConfig({
  root: import.meta.dirname,
  base: "/office-town/",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true },
});
