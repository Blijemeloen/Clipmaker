import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSchema, extractOrder, MODEL, NOTES_KEY, parseResponse } from "../src/lib/extract.js";
import { normalizeFields } from "../src/lib/fields.js";

const fields = normalizeFields([{ label: "Naam" }, { label: "Bestelling", multiline: true }]);
const textResponse = (obj, stop = "end_turn") => ({ stop_reason: stop, content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(obj) }] });

test("schema requires every field plus notes and forbids extra keys", () => {
  const s = buildSchema(fields);
  assert.deepEqual(s.required, ["naam", "bestelling", NOTES_KEY]);
  assert.equal(s.additionalProperties, false);
});

test("extractOrder sends images and structured output request", async () => {
  let sent;
  const client = { beta: { messages: { create: async (req) => ((sent = req), textResponse({ naam: " Jan ", bestelling: "2 x brood", [NOTES_KEY]: "" })) } } };
  const res = await extractOrder({ client, images: [{ mediaType: "image/jpeg", data: "AAAA" }], fields });
  assert.deepEqual(res, { values: { naam: "Jan", bestelling: "2 x brood" }, notes: "" });
  assert.equal(sent.model, MODEL);
  assert.equal(sent.output_config.format.type, "json_schema");
  assert.equal(sent.fallbacks, "default");
  assert.equal(sent.messages[0].content[0].type, "image");
  assert.equal(sent.messages[0].content.at(-1).type, "text");
});

test("parseResponse handles refusal, truncation, bad JSON and missing keys", () => {
  assert.throws(() => parseResponse(textResponse({}, "refusal"), fields), /niet verwerken/);
  assert.throws(() => parseResponse(textResponse({}, "max_tokens"), fields), /afgebroken/);
  assert.throws(() => parseResponse({ stop_reason: "end_turn", content: [{ type: "text", text: "{" }] }, fields), /niet worden gelezen/);
  assert.deepEqual(parseResponse(textResponse({ naam: 5 }), fields).values, { naam: "", bestelling: "" });
});

test("extractOrder validates input before calling the API", async () => {
  await assert.rejects(extractOrder({ apiKey: "", images: [{}], fields }), /API-sleutel/);
  await assert.rejects(extractOrder({ apiKey: "k", images: [], fields }), /foto/);
});
