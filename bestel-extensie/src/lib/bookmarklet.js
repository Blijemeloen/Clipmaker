// Invulknop als bladwijzer (voor de iPhone, waar geen extensies zijn).
// De app kopieert de bestelling naar het klembord; de bladwijzer plakt en vult in.
import { fillPage } from "./fill.js";

export const PAYLOAD_PREFIX = "BESTEL1:";

export function encodePayload(items) {
  const bytes = new TextEncoder().encode(JSON.stringify(items));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return PAYLOAD_PREFIX + btoa(bin);
}

export function decodePayload(text) {
  const t = String(text || "").trim();
  if (!t.startsWith(PAYLOAD_PREFIX)) return null;
  try {
    const bytes = Uint8Array.from(atob(t.slice(PAYLOAD_PREFIX.length)), (c) => c.charCodeAt(0));
    const items = JSON.parse(new TextDecoder().decode(bytes));
    return Array.isArray(items) ? items : null;
  } catch {
    return null;
  }
}

// De code van de bladwijzer: lees het klembord (of vraag om plakken) en vul in.
// Alleen fillPage komt via toString() mee (die is op zichzelf staand); de rest staat
// hier letterlijk, zodat het ook na verkleinen (minify) van de app blijft werken.
const DECODE = `t=>{t=String(t||"").trim();if(!t.startsWith(${JSON.stringify(PAYLOAD_PREFIX)}))return null;try{const b=Uint8Array.from(atob(t.slice(${PAYLOAD_PREFIX.length})),c=>c.charCodeAt(0));const i=JSON.parse(new TextDecoder().decode(b));return Array.isArray(i)?i:null}catch(e){return null}}`;

export function bookmarkletCode() {
  const body = `(async()=>{
const decode=${DECODE};
let t="";
try{t=await navigator.clipboard.readText()}catch(e){}
let items=decode(t);
if(!items)items=decode(prompt("Plak hier de bestelling (eerst in de app op 'Kopieer voor invullen' tikken):")||"");
if(!items){alert("Geen bestelling gevonden. Tik eerst in de app op 'Kopieer voor invullen'.");return}
const r=(${fillPage.toString()})(items);
const ok=r.filter(x=>x.status==="ingevuld").length;
const mis=r.filter(x=>x.status==="niet gevonden"||x.status==="fout").map(x=>x.label);
alert(ok+" veld(en) ingevuld."+(mis.length?"\\nNiet gevonden: "+mis.join(", "):"")+"\\nControleer alles en verstuur zelf.");
})()`;
  // Regeleindes blijven (als %0A): de code kan //-commentaar bevatten.
  return `javascript:${encodeURIComponent(body)}`;
}
