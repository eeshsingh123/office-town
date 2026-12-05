import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@office-town/service",
    // Scratch lives in the home folder, so tests get their own home and never touch the user's.
    setupFiles: ["test/support/own-home.ts"],
  },
});
