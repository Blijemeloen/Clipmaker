// Leest een foto van een bestelblaadje uit met Claude.
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-5";
export const NOTES_KEY = "lees_notities";

export function buildSchema(fields) {
  const properties = {};
  for (const f of fields) {
    properties[f.key] = { type: "string", description: [f.label, f.hint].filter(Boolean).join(": ") };
  }
  properties[NOTES_KEY] = {
    type: "string",
    description: "Korte notitie over woorden of cijfers die moeilijk te lezen waren. Leeg als alles duidelijk was.",
  };
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

export function buildPrompt(fields) {
  const list = fields.map((f) => `- ${f.key}: ${f.label}${f.hint ? ` (${f.hint})` : ""}`).join("\n");
  return [
    "Op de foto('s) staat een met de hand ingevuld bestelformulier.",
    "Lees de volgende velden uit:",
    list,
    "",
    "Regels:",
    "- Neem over wat er staat; verzin niets en vul niets aan.",
    "- Is een veld leeg of staat het niet op het formulier, geef dan een lege string.",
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
  const values = {};
  for (const f of fields) values[f.key] = typeof data[f.key] === "string" ? data[f.key].trim() : "";
  const notes = typeof data[NOTES_KEY] === "string" ? data[NOTES_KEY].trim() : "";
  return { values, notes };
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
