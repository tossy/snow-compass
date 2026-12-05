import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative base: the same build works on GitHub Pages (/repo-name/) and on a root domain.
export default defineConfig({
  base: "./",
  plugins: [react()],
});
