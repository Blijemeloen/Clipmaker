// De invulknop draait als bladwijzer op de bestelsite; test hem in een echte browser.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { bookmarkletCode, decodePayload, encodePayload } from "../src/lib/bookmarklet.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const items = [
  { label: "Voornaam", keywords: ["voornaam"], value: "Zoë" },
  { label: "Thuis bezorgen", type: "janee", keywords: ["thuis"], value: true },
  { label: "Fax", keywords: ["fax"], value: "123" },
];
const PAGE = `<label for=v>Voornaam</label><input id=v><label><input type=checkbox id=t> Zending thuis</label>
  <table><tr><td>G 30</td><td>Aphrodite</td><td><input type=number id=q></td></tr></table>`;

let browser;
before(async () => (browser = await chromium.launch()));
after(() => browser?.close());

test("payload round-trips unicode and rejects junk", () => {
  const lines = [{ code: "G30", naam: "Aphrodite", aantal: 1 }];
  assert.deepEqual(decodePayload(encodePayload(items, lines)), { items, lines });
  assert.deepEqual(decodePayload(encodePayload(items)), { items, lines: [] });
  assert.equal(decodePayload("hallo"), null);
  assert.equal(decodePayload("BESTEL1:!!!"), null);
});

test("bookmarklet fills the page from the clipboard", async () => {
  const page = await browser.newPage();
  await page.setContent(PAGE);
  await page.evaluate(
    (t) => Object.defineProperty(navigator, "clipboard", { value: { readText: async () => t } }),
    encodePayload(items, [{ code: "G30", naam: "Aphrodite", aantal: 2 }]),
  );
  const alerts = [];
  page.on("dialog", (d) => (alerts.push(d.message()), d.accept()));
  const code = bookmarkletCode();
  assert.ok(code.startsWith("javascript:"));
  await page.evaluate(decodeURIComponent(code.slice("javascript:".length)));
  await page.waitForFunction(() => document.getElementById("v").value !== "");
  assert.equal(await page.inputValue("#v"), "Zoë");
  assert.equal(await page.isChecked("#t"), true);
  assert.equal(await page.inputValue("#q"), "2");
  await page.waitForTimeout(100);
  assert.match(alerts[0], /2 veld\(en\) en 1 product\(en\) ingevuld.*\n.*Fax/s);
  await page.close();
});

test("bookmarklet falls back to a paste prompt when the clipboard is unavailable", async () => {
  const page = await browser.newPage();
  await page.setContent(PAGE);
  // about:blank heeft geen navigator.clipboard, net als Safari zonder toestemming.
  const payload = encodePayload(items);
  page.on("dialog", (d) => (d.type() === "prompt" ? d.accept(payload) : d.accept()));
  await page.evaluate(decodeURIComponent(bookmarkletCode().slice("javascript:".length)));
  await page.waitForFunction(() => document.getElementById("v").value === "Zoë");
  await page.close();
});

test("bookmarklet still works when the app code is minified", async () => {
  const { build } = await import("esbuild");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(`${tmpdir()}/bladwijzer-`);
  try {
    await build({ entryPoints: ["src/lib/bookmarklet.js"], bundle: true, minify: true, format: "esm", outfile: `${dir}/b.mjs`, logLevel: "silent" });
    const minified = await import(`${dir}/b.mjs`);
    const page = await browser.newPage();
    await page.setContent(PAGE);
    await page.evaluate((t) => Object.defineProperty(navigator, "clipboard", { value: { readText: async () => t } }), encodePayload(items));
    page.on("dialog", (d) => d.accept());
    await page.evaluate(decodeURIComponent(minified.bookmarkletCode().slice("javascript:".length)));
    await page.waitForFunction(() => document.getElementById("v").value === "Zoë");
    await page.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
