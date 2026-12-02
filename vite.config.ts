import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages project sites live under /<repo-name>/. The deploy workflow sets VITE_BASE;
// locally it stays "/".
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
});
