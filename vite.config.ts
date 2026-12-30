import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  const isE2e = mode === "e2e";
  const isPreview = mode === "preview";
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (command === "build" && !isE2e && !(env.VITE_API_URL || "").trim()) {
    throw new Error("VITE_API_URL must be set for production and preview builds.");
  }
  return {
    base: process.env.VITE_BASE || (isPreview ? "/paint-tasks-app/preview/" : "/"),
    build: {
      outDir: isE2e ? "dist-e2e" : isPreview ? "dist-preview" : "dist",
      emptyOutDir: true,
      sourcemap: false,
    },
    preview: {
      host: "127.0.0.1",
      port: isE2e ? 4173 : 4174,
      strictPort: true,
    },
  };
});
