// Bouwt de extensie naar dist/ (dit is de map die je in Chrome laadt)
// en de telefoonpagina naar telefoon/app.js.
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

// Telefoonpagina: wordt via GitHub Pages geserveerd, dus het resultaat staat in git.
await build({
  entryPoints: ["telefoon/src/main.js"],
  bundle: true,
  format: "esm",
  target: ["safari15", "chrome110"],
  outfile: "telefoon/app.js",
  minify: true,
  legalComments: "none",
  banner: { js: "// Gebouwd uit telefoon/src/main.js met npm run build. Niet met de hand aanpassen." },
  logLevel: "info",
});
