import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOG } from "../src/lib/catalog.js";
import { compareWritten, formatEuro, normalizeCode, orderText, orderWarnings, parseAmount, priceLines, totals } from "../src/lib/order.js";

test("catalog has the expected size and spot-check prices", () => {
  assert.equal(Object.keys(CATALOG).length, 89);
  assert.equal(CATALOG.G30.price, 54.99);
  assert.equal(CATALOG.N14.price, 59.99);
  assert.equal(CATALOG.V1.price, 119.99);
  assert.equal(CATALOG.T1.price, null);
});

test("normalizeCode and parseAmount handle handwriting variants", () => {
  assert.equal(normalizeCode("g 30"), "G30");
  assert.equal(normalizeCode("0 12"), "O12");
  assert.equal(parseAmount("€ 12,50"), 12.5);
  assert.equal(parseAmount("25,-"), 25);
  assert.equal(parseAmount("abc"), null);
  assert.equal(formatEuro(1234.5), "€ 1234,50");
});

test("priceLines prices catalog, giftcard and stoutlet lines", () => {
  const lines = priceLines([
    { code: "G 30", aantal: 2 },
    { code: "T1", aantal: 1, prijs: "25" },
    { code: "O7", aantal: 1, naam: "Rabbit", prijs: "12,50" },
    { code: "X9", aantal: 1 },
  ]);
  assert.deepEqual(lines.map((l) => l.subtotaal), [109.98, 25, 12.5, null]);
  assert.equal(lines[0].naam, "Aphrodite");
  assert.deepEqual(lines[3].warnings, ["onbekende code"]);
  assert.deepEqual(priceLines([{ code: "T1", aantal: 1, prijs: "12" }])[0].warnings, ["cadeaukaart: minimaal 10, oplopend met 5"]);
});

test("totals add shipping only for home delivery", () => {
  const lines = priceLines([{ code: "A1", aantal: 1 }, { code: "R1", aantal: 1 }]);
  assert.deepEqual(totals(lines), { aantal: 2, producten: 38.98, verzending: 0, totaal: 38.98, onvolledig: false });
  assert.equal(totals(lines, { thuis: true, nietBijBuren: true }).totaal, 46.98);
  assert.equal(totals(lines, { nietBijBuren: true }).verzending, 0);
});

test("order warnings and written-total comparison", () => {
  const vip = priceLines([{ code: "U1", aantal: 1 }, { code: "U2", aantal: 1 }]);
  assert.match(orderWarnings(vip).join(), /1 VIP-product/);
  assert.match(orderWarnings(priceLines([{ code: "R1", aantal: 1 }])).join(), /Toycleaner/);
  const t = totals(priceLines([{ code: "A1", aantal: 1 }]), { thuis: true });
  assert.deepEqual(compareWritten(t, { aantal: "1", bedrag: "28,99" }), []); // zonder verzending ook goed
  assert.deepEqual(compareWritten(t, { aantal: "1", bedrag: "36,49" }), []);
  assert.equal(compareWritten(t, { aantal: "2", bedrag: "30" }).length, 2);
  assert.equal(orderText(priceLines([{ code: "a1", aantal: 2 }])), "2x A1 Femme Intime Watermeloen € 28,99");
});
