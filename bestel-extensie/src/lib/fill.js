// Vult velden op de geopende webpagina in.
// LET OP: fillPage wordt met chrome.scripting.executeScript in de pagina
// uitgevoerd en mag dus niets van buiten deze functie gebruiken.
//
// items: [{ label, keywords: [], selector, value, type }]
//   type "tekst": value is tekst; type "janee": value is true/false (vinkje/rondje).
// lines: [{ code, naam, aantal }] bestelregels; het aantal komt in het vak op de rij
//   waar de productcode (bijv. "G 30") of de productnaam staat.
// Geeft terug: [{ label, status: "ingevuld" | "niet gevonden" | "leeg" | "fout", detail, product }]
export function fillPage(items, lines = []) {
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const compact = (s) => norm(s).replace(/ /g, "");

  const SKIP_TYPES = ["hidden", "submit", "button", "file", "image", "reset", "password", "range", "color"];
  const isToggle = (el) => ["checkbox", "radio"].includes((el.type || "").toLowerCase());
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
  };
  const controls = [...document.querySelectorAll("input, textarea, select")].filter(
    (el) => !el.disabled && !el.readOnly && !SKIP_TYPES.includes((el.type || "").toLowerCase()) && isVisible(el),
  );

  // Teksten die bij een invoerveld horen, van sterk naar zwak.
  const describe = (el) => {
    const strong = [];
    if (el.labels) for (const l of el.labels) strong.push(l.textContent);
    if (el.getAttribute("aria-label")) strong.push(el.getAttribute("aria-label"));
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      for (const id of labelledBy.split(/\s+/)) {
        const ref = document.getElementById(id);
        if (ref) strong.push(ref.textContent);
      }
    }
    if (el.placeholder) strong.push(el.placeholder);
    if (el.title) strong.push(el.title);
    // Tekst in de cel of het element vlak vóór het veld (tabel- en div-layouts).
    const cell = el.closest("td, th, dd");
    const prev = cell ? cell.previousElementSibling : el.previousElementSibling;
    if (prev && prev.textContent.length < 80) strong.push(prev.textContent);
    if (isToggle(el)) {
      // Bij vinkjes staat de tekst meestal erna.
      const next = cell ? cell.nextElementSibling : el.nextElementSibling;
      if (next && next.textContent.length < 120) strong.push(next.textContent);
      const after = el.nextSibling;
      if (after && after.nodeType === 3 && after.textContent.trim()) strong.push(after.textContent);
    }
    const attrs = [el.name, el.id, el.getAttribute("autocomplete")].filter(Boolean);
    return { strong: strong.map(norm).filter(Boolean), attrs: attrs.map(compact) };
  };

  const score = (terms, d) => {
    let best = 0;
    for (const t of terms) {
      if (!t) continue;
      const tc = t.replace(/ /g, "");
      for (const s of d.strong) {
        if (s === t) best = Math.max(best, 100);
        else if (` ${s} `.includes(` ${t} `)) best = Math.max(best, 60 - Math.min(20, s.split(" ").length));
        // Samengestelde woorden: "emailadres" begint met "email" (maar "voornaam" niet met "naam").
        else if (tc.length >= 4 && s.split(" ").some((w) => w.startsWith(tc))) best = Math.max(best, 35);
      }
      for (const a of d.attrs) {
        if (a === tc) best = Math.max(best, 50);
        else if (tc.length >= 3 && a.startsWith(tc)) best = Math.max(best, 30);
        else if (tc.length >= 4 && a.includes(tc)) best = Math.max(best, 15);
      }
    }
    return best;
  };

  const toDateInput = (v) => {
    const m = String(v).match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v;
  };

  const setValue = (el, value) => {
    if (isToggle(el)) {
      if (!el.checked) el.click();
      if (!el.checked) {
        el.checked = true;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      el.style.outline = "3px solid #2e9e5b";
      return true;
    }
    if (el.tagName === "SELECT" && value === true) value = "ja";
    if (el.tagName === "SELECT") {
      const v = norm(value);
      const opts = [...el.options];
      const opt =
        opts.find((o) => norm(o.textContent) === v || norm(o.value) === v) ||
        opts.find((o) => v && norm(o.textContent) && (norm(o.textContent).includes(v) || v.includes(norm(o.textContent))));
      if (!opt) return false;
      el.value = opt.value;
    } else {
      let v = value;
      if ((el.type || "").toLowerCase() === "date") v = toDateInput(v);
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      // Via de native setter, zodat ook React/Vue-formulieren de wijziging zien.
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    el.style.outline = "3px solid #2e9e5b";
    el.style.outlineOffset = "1px";
    return true;
  };

  const results = items.map((it) => ({ label: it.label, status: "niet gevonden", detail: "" }));
  const taken = new Set();
  const target = new Array(items.length).fill(null);

  // 1. Velden met een vaste CSS-selector.
  items.forEach((it, i) => {
    if (!it.selector) return;
    let el = null;
    try {
      el = document.querySelector(it.selector);
    } catch {
      results[i].status = "fout";
      results[i].detail = "ongeldige selector";
      return;
    }
    if (el) {
      target[i] = el;
      taken.add(el);
    } else results[i].detail = "selector niet gevonden";
  });

  // 2. De rest: beste match op label/naam, elk invoerveld maar één keer.
  const descs = controls.map(describe);
  const pairs = [];
  items.forEach((it, i) => {
    if (it.selector) return;
    const terms = [it.label, ...(it.keywords || [])].map(norm);
    const wantsToggle = it.type === "janee";
    controls.forEach((el, j) => {
      // Ja/nee-velden horen bij vinkjes of keuzelijsten, tekst bij tekstvakken.
      if (wantsToggle ? !(isToggle(el) || el.tagName === "SELECT") : isToggle(el)) return;
      const s = score(terms, descs[j]);
      if (s > 0) pairs.push({ i, el, s });
    });
  });
  pairs.sort((a, b) => b.s - a.s);
  for (const p of pairs) {
    if (target[p.i] || taken.has(p.el)) continue;
    target[p.i] = p.el;
    taken.add(p.el);
  }

  items.forEach((it, i) => {
    if (it.value === false || it.value == null || (typeof it.value === "string" && !it.value.trim())) {
      results[i].status = "leeg";
      return;
    }
    const el = target[i];
    if (!el) return;
    if (setValue(el, it.value)) results[i].status = "ingevuld";
    else {
      results[i].status = "fout";
      results[i].detail = "keuze niet gevonden in de lijst";
    }
  });

  // 3. Bestelregels: zoek per product de rij met de code of naam en vul het aantal in.
  const rowText = (el) => {
    const row = el.closest("tr, li, [role=row]");
    if (row) return row.textContent;
    // Anders: het grootste blok rond het vak waarin geen ander invulvak zit.
    let node = el;
    let text = "";
    for (let k = 0; k < 5 && node.parentElement; k++) {
      node = node.parentElement;
      if (node.querySelectorAll("input:not([type=hidden]), select, textarea").length > 1) break;
      text = node.textContent;
      if (text.length > 300) break;
    }
    return text;
  };
  const qtyControls = controls.filter((el) => !taken.has(el) && !isToggle(el) && el.tagName !== "TEXTAREA");
  const qtyTexts = qtyControls.map((el) => `${rowText(el)} ${describe(el).strong.join(" ")}`);
  const codeRegex = (code) => {
    const m = String(code || "").toUpperCase().match(/^([A-Z])(\d+)$/);
    return m ? new RegExp(`(^|[^A-Za-z0-9])${m[1]}\\s*-?\\s*0*${m[2]}(?![0-9])`) : null; // hoofdlettergevoelig: "e 1" in gewone tekst telt niet
  };
  const lineResults = lines.map((l) => ({ label: `${l.code} ${l.naam}`.trim(), status: "niet gevonden", detail: "", product: true }));
  const linePairs = [];
  lines.forEach((l, i) => {
    const re = codeRegex(l.code);
    const name = norm(l.naam);
    qtyControls.forEach((el, j) => {
      const text = qtyTexts[j];
      let sc = 0;
      if (re && re.test(text)) sc += 100;
      if (name.length >= 3 && ` ${norm(text)} `.includes(` ${name} `)) sc += 60;
      if (sc && (el.type || "").toLowerCase() === "number") sc += 10;
      if (sc) linePairs.push({ i, el, sc });
    });
  });
  linePairs.sort((a, b) => b.sc - a.sc);
  const lineTarget = new Array(lines.length).fill(null);
  for (const p of linePairs) {
    if (lineTarget[p.i] || taken.has(p.el)) continue;
    lineTarget[p.i] = p.el;
    taken.add(p.el);
  }
  lines.forEach((l, i) => {
    if (!(l.aantal > 0)) {
      lineResults[i].status = "leeg";
      return;
    }
    const el = lineTarget[i];
    if (!el) return;
    if (setValue(el, String(l.aantal))) lineResults[i].status = "ingevuld";
    else {
      lineResults[i].status = "fout";
      lineResults[i].detail = "aantal niet in de keuzelijst";
    }
  });
  return results.concat(lineResults);
}
