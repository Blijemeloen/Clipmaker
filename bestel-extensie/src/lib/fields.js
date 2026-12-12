// Standaardvelden en opslag van de instellingen.
// Elk veld: label (wat ze ziet), hint (uitleg voor de AI), keywords (woorden
// waarmee het veld op de website gevonden wordt), selector (optioneel, exacte
// CSS-selector op de website) en multiline (groot tekstvak in de app).

export const DEFAULT_FIELDS = [
  { label: "Naam", hint: "Volledige naam van de klant.", keywords: ["naam", "name", "klant", "klantnaam"] },
  { label: "Adres", hint: "Straat en huisnummer.", keywords: ["adres", "straat", "address", "street"] },
  { label: "Postcode", hint: "Nederlandse postcode, bijv. 1234 AB.", keywords: ["postcode", "zip", "postal"] },
  { label: "Plaats", hint: "Woonplaats.", keywords: ["plaats", "woonplaats", "stad", "city"] },
  { label: "Telefoon", hint: "Telefoonnummer, alleen cijfers en eventueel +.", keywords: ["telefoon", "telefoonnummer", "tel", "mobiel", "phone"] },
  { label: "E-mail", hint: "E-mailadres.", keywords: ["e mail", "email", "mail", "emailadres"] },
  { label: "Datum", hint: "Datum op het formulier, als DD-MM-JJJJ.", keywords: ["datum", "date"] },
  {
    label: "Bestelling",
    hint: "Wat er besteld wordt: één regel per artikel, in de vorm 'aantal x omschrijving'.",
    keywords: ["bestelling", "artikelen", "artikel", "producten", "omschrijving", "order"],
    multiline: true,
  },
  { label: "Opmerkingen", hint: "Overige opmerkingen of wensen van de klant.", keywords: ["opmerking", "opmerkingen", "notitie", "toelichting", "comments"], multiline: true },
];

export function slugify(text) {
  const slug = String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return slug || "veld";
}

// Maakt de velden schoon en geeft elk veld een unieke, API-veilige sleutel.
export function normalizeFields(fields) {
  const used = new Set();
  const out = [];
  for (const raw of Array.isArray(fields) ? fields : []) {
    const label = String(raw?.label ?? "").trim();
    if (!label) continue;
    let key = slugify(label);
    for (let i = 2; used.has(key); i++) key = `${slugify(label)}_${i}`;
    used.add(key);
    const keywords = (Array.isArray(raw.keywords) ? raw.keywords : String(raw.keywords ?? "").split(","))
      .map((k) => String(k).trim())
      .filter(Boolean);
    out.push({
      key,
      label,
      hint: String(raw.hint ?? "").trim(),
      keywords,
      selector: String(raw.selector ?? "").trim(),
      multiline: Boolean(raw.multiline),
    });
  }
  return out;
}

export async function loadSettings() {
  const stored = await chrome.storage.local.get(["apiKey", "fields"]);
  return {
    apiKey: stored.apiKey || "",
    fields: normalizeFields(stored.fields?.length ? stored.fields : DEFAULT_FIELDS),
  };
}

export async function saveSettings({ apiKey, fields }) {
  await chrome.storage.local.set({ apiKey: String(apiKey || "").trim(), fields: normalizeFields(fields) });
}
