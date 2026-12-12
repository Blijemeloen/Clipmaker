import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FIELDS, normalizeFields, slugify } from "../src/lib/fields.js";

test("slugify makes API-safe keys", () => {
  assert.equal(slugify("E-mail adres"), "e_mail_adres");
  assert.equal(slugify("Café / Plaats"), "cafe_plaats");
  assert.equal(slugify("!!!"), "veld");
});

test("normalizeFields drops empty rows, dedupes keys and splits keywords", () => {
  const out = normalizeFields([
    { label: "Naam", keywords: "naam, klant ,," },
    { label: "" },
    { label: "Naam", keywords: ["x"] },
  ]);
  assert.deepEqual(out.map((f) => f.key), ["naam", "naam_2"]);
  assert.deepEqual(out[0].keywords, ["naam", "klant"]);
  assert.match(out[0].key, /^[a-zA-Z0-9_.-]{1,64}$/);
});

test("default fields normalize without loss", () => {
  assert.equal(normalizeFields(DEFAULT_FIELDS).length, DEFAULT_FIELDS.length);
});
