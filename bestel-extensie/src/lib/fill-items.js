// Zet de klantvelden om naar de lijst die fillPage invult.
// Velden met [?] (twijfel) gaan niet mee; die staan in `unsure`.
export function fillItems(fields, values) {
  const unsure = fields.filter((f) => typeof values[f.key] === "string" && values[f.key].includes("[?]"));
  const skip = new Set(unsure.map((f) => f.key));
  const items = fields.map((f) => ({
    label: f.label,
    keywords: f.keywords,
    selector: f.selector,
    type: f.type,
    value: skip.has(f.key) ? "" : values[f.key] ?? "",
  }));
  return { items, unsure };
}
