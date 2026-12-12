// Vult velden op de geopende webpagina in.
// LET OP: fillPage wordt met chrome.scripting.executeScript in de pagina
// uitgevoerd en mag dus niets van buiten deze functie gebruiken.
//
// items: [{ label, keywords: [], selector, value, type }]
//   type "tekst": value is tekst; type "janee": value is true/false (vinkje/rondje).
// Geeft terug: [{ label, status: "ingevuld" | "niet gevonden" | "leeg" | "fout", detail }]
export function fillPage(items) {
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
  return results;
}
