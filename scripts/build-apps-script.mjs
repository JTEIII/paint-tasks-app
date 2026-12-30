import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outfile = join(root, "apps-script", "Code.js");

mkdirSync(join(root, "apps-script"), { recursive: true });

await build({
  entryPoints: [join(root, "apps-script", "src", "main.ts")],
  bundle: true,
  outfile,
  format: "iife",
  target: "es2019",
  platform: "neutral",
  banner: {
    js: "/* paint-tasks-app Apps Script bundle. Do not edit by hand; run npm run build:apps-script. */",
  },
  footer: {
    js: "function doPost(e){return globalThis.doPost(e);} function doGet(e){return globalThis.doGet(e);} function revokeSessionsFor(name){return globalThis.revokeSessionsFor(name);}",
  },
});

console.log("Wrote", outfile);
