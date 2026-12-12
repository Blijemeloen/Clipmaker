// Klantvelden van het bestelformulier en opslag van de instellingen.
// Elk veld: label (wat ze ziet), hint (uitleg voor de AI), keywords (woorden
// waarmee het veld op de website gevonden wordt), selector (optioneel, exacte
// CSS-selector op de website) en multiline (groot tekstvak in de app).

// type: "tekst" (standaard) of "janee" (een rondje/vinkje op het formulier).
// role: speciale betekenis voor de berekening van het totaal.
export const DEFAULT_FIELDS = [
  { label: "Voornaam", hint: "Voornaam van de klant.", keywords: ["voornaam", "first name", "firstname"] },
  { label: "Achternaam", hint: "Achternaam, inclusief tussenvoegsel.", keywords: ["achternaam", "last name", "lastname"] },
  { label: "Straat", hint: "Straatnaam, zonder huisnummer.", keywords: ["straat", "straatnaam", "street", "adres"] },
  { label: "Huisnummer", hint: "Huisnummer met eventuele toevoeging (het vakje 'nr').", keywords: ["huisnummer", "huisnr", "nr"] },
  { label: "Postcode", hint: "Postcode, bijv. 1234 AB.", keywords: ["postcode", "zip", "postal"] },
  { label: "Plaats", hint: "Woonplaats.", keywords: ["plaats", "woonplaats", "city"] },
  { label: "Telefoon", hint: "Telefoonnummer van de klant (bovenste vak, niet dat van de consulente).", keywords: ["telefoon", "telefoonnummer", "tel", "mobiel", "phone"] },
  { label: "E-mail", hint: "E-mailadres van de klant.", keywords: ["e mail", "email", "emailadres", "mail"] },
  { label: "Partydatum", hint: "Datum van de party, als DD-MM-JJJJ.", keywords: ["partydatum", "party datum"] },
  { label: "VIP-kaart nummer", hint: "Nummer van de VIP-kaart (door consulente ingevuld).", keywords: ["vip kaart", "vipkaart", "vip"] },
  { label: "Datum", hint: "Datum naast de handtekening van de klant, als DD-MM-JJJJ.", keywords: ["datum", "date"] },
  { label: "Wil gastvrouw worden", type: "janee", hint: "Rondje 'Ik wil ook als gastvrouw een party organiseren' aangekruist?", keywords: ["gastvrouw"] },
  { label: "Contact opnemen in (maand)", hint: "Maand bij 'Neem hierover in ... contact met mij op'.", keywords: ["contact", "maand contact"] },
  { label: "Party in (maand)", hint: "Maand bij 'voor een party in ...'.", keywords: ["party in", "maand party"] },
  { label: "Interesse consulente", type: "janee", hint: "Rondje 'Ik heb interesse om ook consulente te worden' aangekruist?", keywords: ["consulente"] },
  { label: "Nieuwsbrief", type: "janee", hint: "Rondje 'Ik wil per e-mail op de hoogte worden gebracht van speciale acties' aangekruist?", keywords: ["nieuwsbrief", "acties", "op de hoogte"] },
  { label: "Thuis bezorgen", type: "janee", role: "thuis", hint: "Rondje 'Ik wil de zending thuis ontvangen (+ 7,50)' aangekruist?", keywords: ["thuis", "zending thuis"] },
  { label: "Niet bij buren", type: "janee", role: "nietBijBuren", hint: "Rondje 'de zending mag niet bij buren worden afgeleverd (+ 0,50)' aangekruist?", keywords: ["buren", "niet bij buren"] },
  { label: "Naam gastvrouw", hint: "Naam gastvrouw, onderaan het formulier.", keywords: ["gastvrouw naam", "naam gastvrouw"] },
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
      type: raw.type === "janee" ? "janee" : "tekst",
      role: ["thuis", "nietBijBuren"].includes(raw.role) ? raw.role : "",
    });
  }
  return out;
}

// Ophogen als DEFAULT_FIELDS wezenlijk verandert: oude opgeslagen velden vervallen dan.
export const FIELDS_VERSION = 2;

export const DEFAULT_PHONE_URL = "https://blijemeloen.github.io/Clipmaker/bestel-extensie/telefoon/";

export async function loadSettings() {
  const stored = await chrome.storage.local.get(["apiKey", "fields", "fieldsVersion", "autoFill", "phoneUrl", "pairing"]);
  const useStored = stored.fields?.length && stored.fieldsVersion === FIELDS_VERSION;
  return {
    apiKey: stored.apiKey || "",
    fields: normalizeFields(useStored ? stored.fields : DEFAULT_FIELDS),
    autoFill: stored.autoFill !== false,
    phoneUrl: stored.phoneUrl || DEFAULT_PHONE_URL,
    pairing: stored.pairing || null,
  };
}

export async function savePhoneSettings({ autoFill, phoneUrl }) {
  const url = String(phoneUrl || "").trim();
  if (url && !/^https:\/\//.test(url)) throw new Error("Het adres van de telefoonpagina moet met https:// beginnen.");
  await chrome.storage.local.set({ autoFill: Boolean(autoFill), phoneUrl: url || DEFAULT_PHONE_URL });
}

export async function saveSettings({ apiKey, fields }) {
  await chrome.storage.local.set({
    apiKey: String(apiKey || "").trim(),
    fields: normalizeFields(fields),
    fieldsVersion: FIELDS_VERSION,
  });
}
