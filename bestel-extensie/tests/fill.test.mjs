// Test het invullen op een nagebootst bestelformulier in een echte browser.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
// Playwright is vooraf globaal geïnstalleerd; via require vindt Node hem ook buiten node_modules.
const { chromium } = createRequire(import.meta.url)("playwright");
import { fillPage } from "../src/lib/fill.js";

const PAGE = `<!doctype html><form>
  <label for="vn">Voornaam</label><input id="vn">
  <label for="an">Achternaam</label><input id="an">
  <label>Naam klant <input name="klantnaam"></label>
  <table><tr><td>Postcode</td><td><input name="f_12"></td></tr></table>
  <input placeholder="E-mailadres" type="email">
  <input name="leverdatum" type="date" aria-label="Datum">
  <select name="plaats"><option value="">Kies</option><option value="ams">Amsterdam</option><option value="utr">Utrecht</option></select>
  <textarea id="order" aria-label="Bestelling"></textarea>
  <input id="verborgen" style="display:none" aria-label="Opmerkingen">
  <input id="custom">
</form>
<script>window.events=[];document.addEventListener('input',e=>events.push(e.target.id||e.target.name),true)</script>`;

let browser, page;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.setContent(PAGE);
});
after(() => browser?.close());

const run = (items) => page.evaluate(`(${fillPage.toString()})(${JSON.stringify(items)})`);

test("fills fields by label, table cell, placeholder, aria-label and selector", async () => {
  const res = await run([
    { label: "Naam", keywords: ["naam", "klant"], value: "Jan Jansen" },
    { label: "Postcode", keywords: ["postcode"], value: "1234 AB" },
    { label: "E-mail", keywords: ["email", "mail"], value: "jan@example.com" },
    { label: "Datum", keywords: ["datum"], value: "5-3-2027" },
    { label: "Plaats", keywords: ["plaats"], value: "utrecht" },
    { label: "Bestelling", keywords: ["bestelling"], value: "2 x brood\n1 x kaas" },
    { label: "Opmerkingen", keywords: ["opmerkingen"], value: "achterdeur" },
    { label: "Extra", keywords: [], selector: "#custom", value: "via selector" },
    { label: "Telefoon", keywords: ["telefoon"], value: "" },
  ]);
  const status = Object.fromEntries(res.map((r) => [r.label, r.status]));
  assert.deepEqual(status, {
    Naam: "ingevuld", Postcode: "ingevuld", "E-mail": "ingevuld", Datum: "ingevuld", Plaats: "ingevuld",
    Bestelling: "ingevuld", Opmerkingen: "niet gevonden", Extra: "ingevuld", Telefoon: "leeg",
  });
  const v = await page.evaluate(() => ({
    klant: document.querySelector("[name=klantnaam]").value,
    voornaam: document.getElementById("vn").value,
    postcode: document.querySelector("[name=f_12]").value,
    datum: document.querySelector("[name=leverdatum]").value,
    plaats: document.querySelector("[name=plaats]").value,
    order: document.getElementById("order").value,
    custom: document.getElementById("custom").value,
    events: window.events.length,
  }));
  assert.equal(v.klant, "Jan Jansen");
  assert.equal(v.voornaam, "", "'naam' mag niet in 'voornaam' terechtkomen");
  assert.equal(v.postcode, "1234 AB");
  assert.equal(v.datum, "2027-03-05");
  assert.equal(v.plaats, "utr");
  assert.equal(v.order, "2 x brood\n1 x kaas");
  assert.equal(v.custom, "via selector");
  assert.ok(v.events >= 7, "input-events moeten afgevuurd worden");
});

test("reports a bad selector and an unknown select option", async () => {
  await page.setContent(PAGE);
  const res = await run([
    { label: "Kapot", selector: "[[", value: "x" },
    { label: "Plaats", keywords: ["plaats"], value: "Rotterdam" },
  ]);
  assert.deepEqual(res.map((r) => r.status), ["fout", "fout"]);
});

test("ticks checkboxes for yes/no fields and leaves 'no' alone", async () => {
  await page.setContent(`<form>
    <label><input type="checkbox" id="thuis"> Zending thuis ontvangen</label>
    <input type="checkbox" id="buren"><span>Niet bij buren afleveren</span>
    <label><input type="checkbox" id="nieuws"> Nieuwsbrief</label>
    <label>Thuis opmerking <input id="tekst"></label>
  </form>`);
  const res = await run([
    { label: "Thuis bezorgen", type: "janee", keywords: ["thuis"], value: true },
    { label: "Niet bij buren", type: "janee", keywords: ["buren"], value: true },
    { label: "Nieuwsbrief", type: "janee", keywords: ["nieuwsbrief"], value: false },
  ]);
  assert.deepEqual(res.map((r) => r.status), ["ingevuld", "ingevuld", "leeg"]);
  const v = await page.evaluate(() => ["thuis", "buren", "nieuws"].map((id) => document.getElementById(id).checked).concat(document.getElementById("tekst").value));
  assert.deepEqual(v, [true, true, false, ""]);
});
