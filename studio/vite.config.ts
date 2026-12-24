import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const studioRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(studioRoot, "..");

/**
 * The core engine uses NodeNext-style `.js` import specifiers so the same files
 * compile with tsc for CLI/MCP and are bundled here by Vite. Resolve those
 * specifiers to their .ts/.tsx sources for files that exist inside the repo.
 */
function tsExtensionFallback() {
  return {
    name: "kit-ts-extension-fallback",
    enforce: "pre" as const,
    async resolveId(this: any, source: string, importer: string | undefined) {
      if (!importer || !source.startsWith(".") || !source.endsWith(".js")) return null;
      const resolved = await this.resolve(source, importer, { skipSelf: true });
      if (resolved) return resolved;
      const base = path.resolve(path.dirname(importer), source.replace(/\.js$/, ""));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
        if (fs.existsSync(candidate)) return candidate;
      }
      return null;
    },
  };
}

export default defineConfig({
  root: studioRoot,
  base: "/",
  plugins: [tsExtensionFallback()],
  esbuild: { jsx: "automatic" },
  resolve: {
    dedupe: ["react", "react-dom", "remotion", "@remotion/player"],
  },
  server: {
    fs: { allow: [repoRoot] },
  },
  build: {
    outDir: path.resolve(repoRoot, "dist/studio"),
    emptyOutDir: true,
    sourcemap: false,
    target: "es2022",
    chunkSizeWarningLimit: 9000,
  },
});
