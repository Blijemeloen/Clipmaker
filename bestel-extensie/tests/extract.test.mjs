import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPrompt, buildSchema, extractOrder, MODEL, NOTES_KEY, parseResponse } from "../src/lib/extract.js";
import { DEFAULT_FIELDS, normalizeFields } from "../src/lib/fields.js";

const fields = normalizeFields([{ label: "Voornaam" }, { label: "Thuis bezorgen", type: "janee", role: "thuis" }]);
const textResponse = (obj, stop = "end_turn") => ({ stop_reason: stop, content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(obj) }] });
const sample = {
  klant: { voornaam: " Anna ", thuis_bezorgen: true },
  regels: [{ code: "G 30", aantal: 1, naam: "", prijs: "" }],
  totaal_aantal_geschreven: "1",
  totaal_bedrag_geschreven: "62,49",
  [NOTES_KEY]: "",
};

test("schema: typed customer fields, order lines, written totals; no extra keys", () => {
  const s = buildSchema(fields);
  assert.deepEqual(s.required, ["klant", "regels", "totaal_aantal_geschreven", "totaal_bedrag_geschreven", NOTES_KEY]);
  assert.equal(s.properties.klant.properties.thuis_bezorgen.type, "boolean");
  assert.equal(s.properties.klant.properties.voornaam.type, "string");
  assert.equal(s.properties.regels.items.properties.aantal.type, "integer");
  const walk = (o) => (o.type === "object" ? assert.equal(o.additionalProperties, false) || Object.values(o.properties).forEach(walk) : o.items && walk(o.items));
  walk(s);
});

test("prompt lists catalog codes and the default fields", () => {
  const p = buildPrompt(normalizeFields(DEFAULT_FIELDS));
  assert.match(p, /G30 Aphrodite/);
  assert.match(p, /huisnummer/);
});

test("extractOrder sends images and structured output request", async () => {
  let sent;
  const client = { beta: { messages: { create: async (req) => ((sent = req), textResponse(sample)) } } };
  const res = await extractOrder({ client, images: [{ mediaType: "image/jpeg", data: "AAAA" }, { mediaType: "image/jpeg", data: "BBBB" }], fields });
  assert.deepEqual(res, {
    values: { voornaam: "Anna", thuis_bezorgen: true },
    regels: [{ code: "G 30", aantal: 1, naam: "", prijs: "" }],
    written: { aantal: "1", bedrag: "62,49" },
    notes: "",
  });
  assert.equal(sent.model, MODEL);
  assert.equal(sent.output_config.format.type, "json_schema");
  assert.equal(sent.fallbacks, "default");
  assert.deepEqual(sent.messages[0].content.map((c) => c.type), ["image", "image", "text"]);
});

test("parseResponse handles refusal, truncation, bad JSON and missing keys", () => {
  assert.throws(() => parseResponse(textResponse({}, "refusal"), fields), /niet verwerken/);
  assert.throws(() => parseResponse(textResponse({}, "max_tokens"), fields), /afgebroken/);
  assert.throws(() => parseResponse({ stop_reason: "end_turn", content: [{ type: "text", text: "{" }] }, fields), /niet worden gelezen/);
  const r = parseResponse(textResponse({ klant: { voornaam: 5, thuis_bezorgen: "ja" } }), fields);
  assert.deepEqual(r.values, { voornaam: "", thuis_bezorgen: false });
  assert.deepEqual(r.regels, []);
});

test("extractOrder validates input before calling the API", async () => {
  await assert.rejects(extractOrder({ apiKey: "", images: [{}], fields }), /API-sleutel/);
  await assert.rejects(extractOrder({ apiKey: "k", images: [], fields }), /foto/);
  await assert.rejects(extractOrder({ apiKey: "k", images: new Array(11).fill({}), fields }), /Maximaal/);
});
