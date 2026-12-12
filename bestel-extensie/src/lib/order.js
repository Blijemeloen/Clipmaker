// Rekent de bestelregels uit en controleert ze tegen de productlijst.
import { CATALOG, SHIPPING } from "./catalog.js";

export function normalizeCode(code) {
  let c = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^0\d*$/.test(c)) c = `O${c.slice(1)}`; // Stoutlet "O" wordt soms als nul gelezen
  return c;
}

// "€ 12,50" / "12.50" / "12,-" -> 12.5 ; leeg of onleesbaar -> null
export function parseAmount(text) {
  const s = String(text ?? "").replace(/[€\s]/g, "").replace(/,-$/, "").replace(/\.-$/, "");
  if (!s) return null;
  const m = s.match(/^(\d{1,5})(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  return Number(`${m[1]}.${(m[2] || "0").padEnd(2, "0")}`);
}

export function formatEuro(n) {
  return n == null || Number.isNaN(n) ? "–" : `€ ${n.toFixed(2).replace(".", ",")}`;
}

const round2 = (n) => Math.round(n * 100) / 100;

// regels: [{ code, aantal, naam, prijs }] zoals uitgelezen of bewerkt.
export function priceLines(regels) {
  return (regels || []).map((r) => {
    const code = normalizeCode(r.code);
    const aantal = Math.max(0, parseInt(r.aantal, 10) || 0);
    const item = CATALOG[code];
    const warnings = [];
    let naam = String(r.naam || "").trim();
    let prijs = null;
    let vastePrijs = false;

    if (item && item.price != null) {
      naam = item.name;
      prijs = item.price;
      vastePrijs = true;
    } else if (code === "T1") {
      naam = item.name;
      prijs = parseAmount(r.prijs);
      if (prijs == null) warnings.push("bedrag cadeaukaart ontbreekt");
      else if (prijs < 10 || prijs % 5 !== 0) warnings.push("cadeaukaart: minimaal 10, oplopend met 5");
    } else if (/^O\d*$/.test(code)) {
      prijs = parseAmount(r.prijs);
      if (!naam) warnings.push("naam Stoutlet-artikel ontbreekt");
      if (prijs == null) warnings.push("prijs Stoutlet-artikel ontbreekt");
    } else {
      warnings.push(code ? "onbekende code" : "code ontbreekt");
      prijs = parseAmount(r.prijs);
    }
    if (aantal === 0) warnings.push("aantal ontbreekt");
    const subtotaal = prijs == null ? null : round2(prijs * aantal);
    return { code, aantal, naam, prijs, vastePrijs, subtotaal, warnings };
  });
}

// Controles over de hele bestelling.
export function orderWarnings(lines) {
  const out = [];
  const vip = lines.filter((l) => /^U[123]$/.test(l.code)).reduce((s, l) => s + l.aantal, 0);
  if (vip > 1) out.push("Er mag maar 1 VIP-product per persoon besteld worden.");
  if (lines.some((l) => l.code === "R1") && lines.every((l) => l.code === "R1")) {
    out.push("De Toycleaner (R1) mag alleen als extra bij een andere bestelling.");
  }
  const seen = new Set();
  for (const l of lines) {
    if (l.code && !/^O/.test(l.code) && seen.has(l.code)) out.push(`Code ${l.code} staat er twee keer in.`);
    seen.add(l.code);
  }
  return out;
}

export function totals(lines, { thuis = false, nietBijBuren = false } = {}) {
  const aantal = lines.reduce((s, l) => s + l.aantal, 0);
  const producten = round2(lines.reduce((s, l) => s + (l.subtotaal || 0), 0));
  const verzending = round2((thuis ? SHIPPING.thuis : 0) + (thuis && nietBijBuren ? SHIPPING.nietBijBuren : 0));
  return { aantal, producten, verzending, totaal: round2(producten + verzending), onvolledig: lines.some((l) => l.subtotaal == null) };
}

// Vergelijkt met wat de klant zelf als totaal heeft opgeschreven.
export function compareWritten(t, { aantal, bedrag }) {
  const out = [];
  const n = parseInt(String(aantal ?? "").replace(/\D/g, ""), 10);
  if (!Number.isNaN(n) && n !== t.aantal) out.push(`Klant schreef ${n} producten, berekend: ${t.aantal}.`);
  const b = parseAmount(bedrag);
  if (b != null && Math.abs(b - t.producten) > 0.01 && Math.abs(b - t.totaal) > 0.01) {
    out.push(`Klant schreef ${formatEuro(b)} als totaal, berekend: ${formatEuro(t.totaal)}.`);
  }
  return out;
}

export function orderText(lines) {
  return lines
    .filter((l) => l.aantal > 0)
    .map((l) => `${l.aantal}x ${l.code} ${l.naam} ${formatEuro(l.prijs)}`)
    .join("\n");
}
