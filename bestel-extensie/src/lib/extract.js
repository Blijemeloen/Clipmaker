// Leest foto's van een LadiesNight-bestelformulier uit met Claude.
import Anthropic from "@anthropic-ai/sdk";
import { catalogText } from "./catalog.js";

export const MODEL = "claude-opus-5-5";
export const NOTES_KEY = "lees_notities";
export const MAX_IMAGES = 10;

export function buildSchema(fields) {
  const klant = {};
  for (const f of fields) {
    klant[f.key] = {
      type: f.type === "janee" ? "boolean" : "string",
      description: [f.label, f.hint].filter(Boolean).join(": "),
    };
  }
  const regel = {
    type: "object",
    properties: {
      code: { type: "string", description: "Productcode zoals A1, G30, T1 of O1 (Stoutlet)." },
      aantal: { type: "integer", description: "Aantal dat de klant op de stippellijn voor de code schreef." },
      naam: { type: "string", description: "Alleen bij Stoutlet (O): de opgeschreven naam. Anders leeg." },
      prijs: { type: "string", description: "Alleen bij Cadeaukaart (T1) of Stoutlet (O): het opgeschreven bedrag. Anders leeg." },
    },
    required: ["code", "aantal", "naam", "prijs"],
    additionalProperties: false,
  };
  const properties = {
    klant: { type: "object", properties: klant, required: Object.keys(klant), additionalProperties: false },
    regels: { type: "array", items: regel, description: "Alle producten waarbij een aantal is ingevuld." },
    totaal_aantal_geschreven: { type: "string", description: "Wat bij TOTAAL AANTAL PRODUCTEN staat. Leeg als niet ingevuld." },
    totaal_bedrag_geschreven: { type: "string", description: "Wat bij TOTAAL BESTELBEDRAG staat. Leeg als niet ingevuld." },
    [NOTES_KEY]: {
      type: "string",
      description: "Korte notitie over dingen die moeilijk te lezen of onduidelijk waren. Leeg als alles duidelijk was.",
    },
  };
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

export function buildPrompt(fields) {
  const list = fields.map((f) => `- ${f.key}: ${f.label}${f.hint ? ` (${f.hint})` : ""}`).join("\n");
  return [
    "Op de foto's staat een met de hand ingevuld LadiesNight-bestelformulier.",
    "Het heeft productpagina's (per regel: stippellijn voor het aantal, dan een code zoals G 30, de naam en de prijs)",
    "en een pagina met klantgegevens. Dezelfde pagina kan op meerdere foto's staan: tel een regel dan maar één keer.",
    "",
    "1. Bestelregels: geef elke productregel waarbij op de stippellijn vóór de code een aantal staat.",
    "   Een streepje, kruisje of vinkje zonder getal telt als 1. Lege stippellijnen sla je over.",
    "   Let goed op dat het aantal bij de juiste regel hoort (de prijzen staan iets hoger dan hun regel).",
    "   Bij Cadeaukaart (T1) zet je het ingevulde bedrag in 'prijs'.",
    "   Bij Stoutlet (code O + nummer, bijv. O12) zet je naam en prijs zoals opgeschreven.",
    "   Geldige codes:",
    catalogText(),
    "",
    "2. Klantgegevens (klant):",
    list,
    "   Ja/nee-velden zijn true als het rondje is aangekruist, ingekleurd of aangevinkt.",
    "",
    "3. Neem de opgeschreven totalen over zoals ze er staan.",
    "",
    "Regels:",
    "- Neem over wat er staat; verzin niets en vul niets aan.",
    "- Is een tekstveld leeg, geef dan een lege string.",
    "- Zet [?] direct achter een woord of getal waar je niet zeker van bent.",
    "- Datums schrijf je als DD-MM-JJJJ.",
  ].join("\n");
}

export function parseResponse(response, fields) {
  if (response.stop_reason === "refusal") {
    throw new Error("Claude wilde deze foto niet verwerken. Probeer een andere foto.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("Het antwoord was te lang en is afgebroken. Probeer het opnieuw.");
  }
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Het antwoord kon niet worden gelezen. Probeer het opnieuw.");
  }
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const klant = data?.klant && typeof data.klant === "object" ? data.klant : {};
  const values = {};
  for (const f of fields) values[f.key] = f.type === "janee" ? klant[f.key] === true : str(klant[f.key]);
  const regels = (Array.isArray(data?.regels) ? data.regels : []).map((r) => ({
    code: String(r?.code ?? "").trim(),
    aantal: Number.isInteger(r?.aantal) ? r.aantal : parseInt(r?.aantal, 10) || 0,
    naam: String(r?.naam ?? "").trim(),
    prijs: String(r?.prijs ?? "").trim(),
  }));
  return {
    values,
    regels,
    written: { aantal: str(data?.totaal_aantal_geschreven), bedrag: str(data?.totaal_bedrag_geschreven) },
    notes: str(data?.[NOTES_KEY]),
  };
}

function friendlyError(err) {
  if (err instanceof Anthropic.AuthenticationError) return "De API-sleutel klopt niet. Controleer hem bij Instellingen.";
  if (err instanceof Anthropic.PermissionDeniedError) return "Deze API-sleutel heeft geen toegang. Controleer je Anthropic-account.";
  if (err instanceof Anthropic.RateLimitError) return "Even te veel verzoeken. Wacht een minuut en probeer opnieuw.";
  if (err instanceof Anthropic.BadRequestError) return `De foto kon niet worden verwerkt: ${err.message}`;
  if (err instanceof Anthropic.APIConnectionError) return "Geen verbinding met Claude. Controleer je internet.";
  if (err instanceof Anthropic.APIError) return `Er ging iets mis bij Claude (${err.status ?? "?"}). Probeer het opnieuw.`;
  return err?.message || String(err);
}

// images: [{ mediaType: "image/jpeg", data: "<base64>" }]
export async function extractOrder({ apiKey, images, fields, client }) {
  if (!apiKey && !client) throw new Error("Vul eerst je API-sleutel in bij Instellingen.");
  if (!images?.length) throw new Error("Kies eerst een foto.");
  if (images.length > MAX_IMAGES) throw new Error(`Maximaal ${MAX_IMAGES} foto's per bestelling.`);
  if (!fields?.length) throw new Error("Er zijn geen velden ingesteld.");

  const anthropic = client ?? new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  try {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "high",
        format: { type: "json_schema", schema: buildSchema(fields) },
      },
      messages: [
        {
          role: "user",
          content: [
            ...images.map((img) => ({
              type: "image",
              source: { type: "base64", media_type: img.mediaType, data: img.data },
            })),
            { type: "text", text: buildPrompt(fields) },
          ],
        },
      ],
    });
    return parseResponse(response, fields);
  } catch (err) {
    throw new Error(friendlyError(err));
  }
}
