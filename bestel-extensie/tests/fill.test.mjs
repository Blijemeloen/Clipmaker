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
const run2 = (items, lines) => page.evaluate(`(${fillPage.toString()})(${JSON.stringify(items)}, ${JSON.stringify(lines)})`);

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

test("fills product quantities in a table that looks like the paper form", async () => {
  await page.setContent(`<form>
    <label for=vn>Voornaam</label><input id=vn>
    <table>
      <tr><td>G 3</td><td>I Want*</td><td>34,99</td><td><input type=number id=g3></td></tr>
      <tr><td>G 30</td><td>Aphrodite* (Nieuw!)</td><td>54,99</td><td><input type=number id=g30></td></tr>
      <tr><td>D 3</td><td>Oral Pleasures Pornstar Martini</td><td>19,99</td><td><select id=d3><option>0</option><option>1</option><option>2</option></select></td></tr>
      <tr><td>R 1</td><td>Toycleaner</td><td>9,99</td><td><input id=r1></td></tr>
    </table></form>`);
  const res = await run2(
    [{ label: "Voornaam", keywords: ["voornaam"], value: "Anna" }],
    [
      { code: "G30", naam: "Aphrodite", aantal: 1 },
      { code: "D3", naam: "Oral Pleasures Pornstar Martini", aantal: 2 },
      { code: "Z9", naam: "Truth/Dare", aantal: 1 },
      { code: "R1", naam: "Toycleaner", aantal: 0 },
    ],
  );
  assert.deepEqual(res.map((r) => [r.label, r.status, Boolean(r.product)]), [
    ["Voornaam", "ingevuld", false],
    ["G30 Aphrodite", "ingevuld", true],
    ["D3 Oral Pleasures Pornstar Martini", "ingevuld", true],
    ["Z9 Truth/Dare", "niet gevonden", true],
    ["R1 Toycleaner", "leeg", true],
  ]);
  const v = await page.evaluate(() => ["vn", "g3", "g30", "d3", "r1"].map((id) => document.getElementById(id).value));
  assert.deepEqual(v, ["Anna", "", "1", "2", ""], "G 3 mag niet als G 30 gelden");
});

test("fills product quantities in shop-style cards found by name only", async () => {
  await page.setContent(`<div class=shop>
    <div class=card><h3>Lover Plus</h3><span>€ 49,99</span><input aria-label="Aantal" value="0"><button>+</button></div>
    <div class=card><h3>The Royal</h3><span>€ 69,99</span><input aria-label="Aantal" value="0"><button>+</button></div>
  </div>`);
  const res = await run2([], [{ code: "K7", naam: "The Royal", aantal: 3 }]);
  assert.equal(res[0].status, "ingevuld");
  const v = await page.evaluate(() => [...document.querySelectorAll("input")].map((i) => i.value));
  assert.deepEqual(v, ["0", "3"]);
});
