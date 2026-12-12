// Bouwt de extensie naar dist/ (dit is de map die je in Chrome laadt).
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
await build({
  entryPoints: ["src/sidepanel.js", "src/options.js", "src/background.js"],
  bundle: true,
  format: "esm",
  target: "chrome120",
  outdir: "dist",
  minify: true,
  logLevel: "info",
});
for (const f of ["manifest.json", "sidepanel.html", "options.html", "style.css"]) cpSync(`src/${f}`, `dist/${f}`);
