/* DJ Hendrix Dashboard – Oberfläche (ohne Frameworks, läuft komplett lokal). */
"use strict";

let DB = null;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $("#app");

const STATUS = ["Anfrage", "Angebot", "Vertrag", "Gebucht", "Erledigt", "Abgesagt"];
const STATUS_LABEL = { Anfrage: "Neue Anfrage", Angebot: "Angebot verschickt", Vertrag: "Vertrag verschickt", Gebucht: "Gebucht", Erledigt: "Erledigt", Abgesagt: "Abgesagt" };
const TYPEN = ["Hochzeit", "Geburtstag", "Firmenfeier", "Fotobox-Vermietung", "Sonstiges"];
const FOTOBOX = { nein: "Keine Fotobox", digital: "Fotobox mit digitalen Bildern", druck: "Fotobox mit 300 Ausdrucken vor Ort" };

/* ---------- Speichern / Laden ---------- */
async function load() {
  const r = await fetch("/api/db");
  let data = await r.json();
  if (!data || !data.settings) data = structuredClone(window.DEFAULTS);
  // fehlende neue Standardwerte ergänzen
  const d = window.DEFAULTS;
  data.settings = { ...structuredClone(d.settings), ...data.settings, firma: { ...d.settings.firma, ...(data.settings.firma || {}) } };
  data.vorlagen = { ...structuredClone(d.vorlagen), ...(data.vorlagen || {}) };
  data.events ||= []; data.counters ||= {};
  if ((data.vertragVersion || 1) < d.vertragVersion) { // neuer Mustervertrag, alter bleibt als Sicherung
    if (data.vorlagen.vertrag && data.vorlagen.vertrag !== d.vorlagen.vertrag) data.vorlagen.vertragAlt = data.vorlagen.vertrag;
    data.vorlagen.vertrag = d.vorlagen.vertrag; data.vertragVersion = d.vertragVersion;
  }
  DB = data;
  await save(true);
}
let saveTimer = null;
function save(now) {
  clearTimeout(saveTimer);
  const run = () => fetch("/api/db", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(DB) })
    .catch(() => toast("Speichern fehlgeschlagen – läuft der Server noch?"));
  if (now) return run();
  saveTimer = setTimeout(run, 300);
}

/* ---------- Helfer ---------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const eur = n => (n == null || isNaN(n)) ? "nach Absprache" : Number(n).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const todayISO = () => new Date().toISOString().slice(0, 10);
const fmtDate = iso => iso ? new Date(iso + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "–";
const fmtLong = iso => iso ? new Date(iso + "T12:00").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "–";
const addDays = (iso, n) => { const d = new Date((iso || todayISO()) + "T12:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const daysUntil = iso => Math.round((new Date(iso + "T12:00") - new Date(todayISO() + "T12:00")) / 864e5);
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2200); }
async function copy(text) { await navigator.clipboard.writeText(text); toast("In die Zwischenablage kopiert"); }
const kundeName = ev => [ev.kunde?.vorname, ev.kunde?.nachname].filter(Boolean).join(" ") || "Ohne Namen";
const getEv = id => DB.events.find(e => e.id === id);
const badge = s => `<span class="badge b-${esc(s)}">${esc(STATUS_LABEL[s] || s)}</span>`;

function newEvent(partial = {}) {
  return {
    id: uid(), created: todayISO(), status: "Anfrage", typ: "Hochzeit", quelle: "E-Mail",
    kunde: { vorname: "", nachname: "", strasse: "", plz: "", ort: "", email: "", telefon: "" },
    datum: "", beginn: "", ende: "", location: "", locationAdresse: "", personen: "",
    besonderheiten: "", notizen: "",
    leistungen: { dj: true, technik: true, fotobox: "nein", requisiten: false, layout: false },
    hochzeit: { partner1: "", partner2: "", trauung: "", ablauf: "", eroeffnungstanz: "", musikwuensche: "", nogos: "", ansprechpartner: "" },
    positionen: [], anzahlung: null,
    angebot: { nr: "", datum: "" }, vertrag: { datum: "", unterschrieben: false },
    zahlung: { anzahlung: false, rest: false, rechnungNr: "", meinbuero: false },
    verlauf: [{ datum: todayISO(), text: "Anfrage angelegt" }],
    ...partial
  };
}

/* ---------- Beträge ---------- */
function summe(ev) { return (ev.positionen || []).reduce((a, p) => a + (Number(p.preis) || 0) * (Number(p.menge) || 1), 0); }
function anzahlungBetrag(ev) {
  if (ev.anzahlung != null && ev.anzahlung !== "") return Number(ev.anzahlung);
  return Math.round(summe(ev) * (DB.settings.anzahlungProzent / 100));
}
function anzahlungFaellig(ev) { return addDays(ev.vertrag?.datum || todayISO(), DB.settings.anzahlungFaelligTage); }
function restFaellig(ev) { return ev.datum ? addDays(ev.datum, -DB.settings.restFaelligTageVorher) : ""; }
function offenerBetrag(ev) {
  if (!["Vertrag", "Gebucht", "Erledigt"].includes(ev.status)) return 0;
  let o = 0; const s = summe(ev), a = anzahlungBetrag(ev);
  if (!ev.zahlung.anzahlung) o += a;
  if (!ev.zahlung.rest) o += s - a;
  return o;
}

/* ---------- Platzhalter ---------- */
function vars(ev) {
  const f = DB.settings.firma, k = ev?.kunde || {};
  const fb = ev?.leistungen?.fotobox || "nein";
  const fbText = [FOTOBOX[fb], ev?.leistungen?.requisiten ? "inkl. Requisiten und Hintergründe" : "", ev?.leistungen?.layout ? "mit individuellem Drucklayout" : ""].filter(Boolean).join(", ");
  const aufbau = ev?.beginn ? (() => { let [h, m] = ev.beginn.split(":").map(Number); h = (h + 22) % 24; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`; })() : "–";
  return {
    "firma.name": f.name, "firma.adresse": `${f.strasse}, ${f.plz} ${f.ort}`, "firma.ort": f.ort, "firma.email": f.email,
    "firma.telefon": f.telefon, "firma.web": f.web, "firma.instagram": f.instagram,
    "firma.bank": f.iban ? `${f.bank ? f.bank + ", " : ""}IBAN ${f.iban}${f.bic ? ", BIC " + f.bic : ""}` : "wird mit der Rechnung mitgeteilt",
    "vorname": k.vorname || "", "kunde.name": kundeName(ev || {}), "kunde.adresse": [k.strasse, [k.plz, k.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "–",
    "kunde.email": k.email, "kunde.telefon": k.telefon,
    "event.typ": ev?.typ || "", "event.datum": fmtDate(ev?.datum), "event.beginn": ev?.beginn || "–", "event.ende": ev?.ende || "open end", "event.zeit": ev?.beginn ? (ev.ende ? `${ev.beginn} bis ${ev.ende} Uhr` : `ab ${ev.beginn} Uhr (open end)`) : "nach Absprache",
    "event.location": ev?.location || "–", "event.adresse": ev?.locationAdresse || "–", "event.personen": ev?.personen || "–",
    "event.besonderheiten": ev?.besonderheiten || "keine", "aufbau": aufbau,
    "leistungen": (ev?.positionen || []).map(p => `- ${p.text}${Number(p.menge) > 1 ? ` (${p.menge}×)` : ""}`).join("\n") || "- DJ-Leistung inkl. Ton- und Lichttechnik",
    "summe": eur(summe(ev || {})), "anzahlung": eur(anzahlungBetrag(ev || {})), "anzahlung.faellig": fmtDate(anzahlungFaellig(ev || {})),
    "rest": eur(summe(ev || {}) - anzahlungBetrag(ev || {})), "rest.faellig": ev?.datum ? fmtDate(restFaellig(ev)) : "7 Tage vor der Veranstaltung",
    "verlaengerung": DB.settings.verlaengerung, "verlaengerung.satz": (() => { const n = parseFloat(String(DB.settings.verlaengerung).replace(",", ".")); return isNaN(n) ? "gesondert vereinbart" : `mit ${eur(n)} je angefangener Stunde berechnet`; })(),
    "firma.inhaber.klammer": f.inhaber ? ` (Inh. ${f.inhaber})` : "", "event.ansprechpartner": ev?.hochzeit?.ansprechpartner || "wird im Vorgespräch festgelegt", "angebot.nr": ev?.angebot?.nr || "(noch ohne Nummer)", "angebot.gueltig": fmtDate(addDays(ev?.angebot?.datum, DB.settings.angebotGueltigTage)),
    "ust.hinweis": DB.settings.kleinunternehmer ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet." : "",
    "fotobox.text": fbText, "heute": fmtDate(todayISO()), "_fotobox": fb !== "nein", "_hochzeit": ev?.typ === "Hochzeit"
  };
}
function fill(tpl, ev) {
  const v = vars(ev);
  tpl = tpl.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, k, inner) => v["_" + k] ? inner : "");
  return tpl.replace(/\{\{([\w.]+)\}\}/g, (m, k) => k in v ? (v[k] ?? "") : m);
}

/* ---------- Router ---------- */
const routes = { dashboard, events: eventsPage, event: eventPage, kalender, angebote, vertraege, fotobox, rechnungen, vorlagen, einstellungen };
function route() {
  const [r, id, tab] = (location.hash.replace(/^#\/?/, "") || "dashboard").split("/");
  $$("#nav a").forEach(a => a.classList.toggle("active", a.dataset.r === r || (r === "event" && a.dataset.r === "events")));
  (routes[r] || dashboard)(id, tab);
  $("#brandLogo").src = logoUrl();
  $("#brandName").textContent = DB.settings.firma.name;
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
const go = h => { location.hash = h; };

/* ---------- Übersicht ---------- */
function dashboard() {
  const evs = DB.events;
  const kommend = evs.filter(e => e.datum && daysUntil(e.datum) >= 0 && !["Abgesagt", "Erledigt"].includes(e.status)).sort((a, b) => a.datum.localeCompare(b.datum));
  const neu = evs.filter(e => e.status === "Anfrage");
  const offenAng = evs.filter(e => e.status === "Angebot");
  const offenVer = evs.filter(e => e.status === "Vertrag");
  const offen = evs.reduce((a, e) => a + offenerBetrag(e), 0);
  const todos = [];
  for (const e of evs) {
    if (e.status === "Anfrage") todos.push([e, "Anfrage beantworten und Angebot schicken"]);
    if (e.status === "Angebot" && e.angebot.datum && daysUntil(addDays(e.angebot.datum, 5)) <= 0) todos.push([e, "Beim Angebot nachfragen"]);
    if (["Vertrag", "Gebucht"].includes(e.status) && !e.zahlung.anzahlung && summe(e) > 0) todos.push([e, `Anzahlung ${eur(anzahlungBetrag(e))} offen`]);
    if (e.status === "Gebucht" && e.datum && daysUntil(e.datum) <= 7 && daysUntil(e.datum) >= 0) todos.push([e, "Erinnerung an den Kunden schicken"]);
    if (e.status === "Gebucht" && e.datum && daysUntil(e.datum) < 0) todos.push([e, "Event als erledigt markieren und Rechnung prüfen"]);
  }
  const hour = new Date().getHours();
  app.innerHTML = `
  <div class="head"><div><h1>${hour < 11 ? "Guten Morgen" : hour < 18 ? "Hallo" : "Guten Abend"}, ${esc(DB.settings.firma.name)} 👋</h1>
  <p class="sub">${fmtLong(todayISO())}</p></div>
  <div class="row"><button class="btn" id="aiBtn">✨ E-Mail-Anfrage einfügen</button><button class="btn primary" id="newBtn">+ Neue Anfrage</button></div></div>
  <div class="grid g4">
    <div class="card kpi" data-h="#/events/Anfrage"><div class="l">Neue Anfragen</div><div class="n">${neu.length}</div></div>
    <div class="card kpi" data-h="#/angebote"><div class="l">Offene Angebote</div><div class="n">${offenAng.length}</div></div>
    <div class="card kpi" data-h="#/vertraege"><div class="l">Verträge ohne Rücklauf</div><div class="n">${offenVer.length}</div></div>
    <div class="card kpi" data-h="#/rechnungen"><div class="l">Offene Zahlungen</div><div class="n">${eur(offen)}</div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h2>Nächste Termine</h2>${kommend.slice(0, 6).map(evItem).join("") || `<div class="empty">Noch keine Termine</div>`}</div>
    <div class="card"><h2>Zu erledigen</h2>${todos.slice(0, 8).map(([e, t]) => `<div class="list-item" data-id="${e.id}"><div><strong>${esc(t)}</strong><div class="small muted">${esc(kundeName(e))} · ${esc(e.typ)} · ${fmtDate(e.datum)}</div></div><span>›</span></div>`).join("") || `<div class="empty">Alles erledigt 🎉</div>`}</div>
  </div>`;
  $$(".kpi", app).forEach(k => k.onclick = () => go(k.dataset.h));
  $$("[data-id]", app).forEach(k => k.onclick = () => go("#/event/" + k.dataset.id));
  $("#newBtn").onclick = () => { const e = newEvent(); DB.events.push(e); save(); go("#/event/" + e.id); };
  $("#aiBtn").onclick = aiImport;
}
function evItem(e) {
  const d = e.datum ? new Date(e.datum + "T12:00") : null;
  return `<div class="list-item" data-id="${e.id}"><div class="row" style="flex-wrap:nowrap">
    <div class="date-chip">${d ? d.getDate() : "?"}<small>${d ? d.toLocaleDateString("de-DE", { month: "short" }) : ""}</small></div>
    <div><strong>${esc(e.typ)}: ${esc(kundeName(e))}</strong><div class="small muted">${esc(e.location || "Ort offen")}${e.beginn ? " · " + esc(e.beginn) + " Uhr" : ""}${e.leistungen.fotobox !== "nein" ? " · 📸 Fotobox" : ""}</div></div></div>
    <div>${badge(e.status)}</div></div>`;
}

/* ---------- Liste Anfragen & Events ---------- */
function eventsPage(filter) {
  filter = decodeURIComponent(filter || "alle");
  const q = (window._q || "").toLowerCase();
  let list = DB.events.filter(e => filter === "alle" || e.status === filter)
    .filter(e => !q || JSON.stringify([e.kunde, e.location, e.typ, e.notizen]).toLowerCase().includes(q))
    .sort((a, b) => (a.datum || "9999").localeCompare(b.datum || "9999"));
  app.innerHTML = `<div class="head"><div><h1>Anfragen &amp; Events</h1><p class="sub">Alle Kunden und Veranstaltungen an einem Ort.</p></div>
  <div class="row"><button class="btn" id="aiBtn">✨ E-Mail-Anfrage einfügen</button><button class="btn primary" id="newBtn">+ Neue Anfrage</button></div></div>
  <div class="row" style="margin-bottom:14px"><div class="pipeline">${["alle", ...STATUS].map(s => `<button class="${s === filter ? "on" : ""}" data-s="${s}">${s === "alle" ? "Alle" : STATUS_LABEL[s]} (${s === "alle" ? DB.events.length : DB.events.filter(e => e.status === s).length})</button>`).join("")}</div>
  <input id="q" placeholder="Suchen: Name, Ort …" style="max-width:260px;margin-left:auto" value="${esc(window._q || "")}"></div>
  <div class="card" style="padding:6px 10px">${list.length ? `<table><tr><th>Datum</th><th>Kunde</th><th>Art</th><th>Ort</th><th>Betrag</th><th>Status</th></tr>
  ${list.map(e => `<tr class="click" data-id="${e.id}"><td>${fmtDate(e.datum)}</td><td><strong>${esc(kundeName(e))}</strong><div class="small muted">${esc(e.kunde.telefon || e.kunde.email || "")}</div></td><td>${esc(e.typ)}${e.leistungen.fotobox !== "nein" ? " 📸" : ""}</td><td>${esc(e.location || "–")}</td><td>${summe(e) ? eur(summe(e)) : "–"}</td><td>${badge(e.status)}</td></tr>`).join("")}</table>` : `<div class="empty">Keine Einträge</div>`}</div>`;
  $$(".pipeline button", app).forEach(b => b.onclick = () => go("#/events/" + b.dataset.s));
  $$("tr[data-id]", app).forEach(r => r.onclick = () => go("#/event/" + r.dataset.id));
  $("#q").oninput = e => { window._q = e.target.value; clearTimeout(window._qt); window._qt = setTimeout(() => { eventsPage(filter); $("#q").focus(); $("#q").setSelectionRange(99, 99); }, 250); };
  $("#newBtn").onclick = () => { const e = newEvent(); DB.events.push(e); save(); go("#/event/" + e.id); };
  $("#aiBtn").onclick = aiImport;
}

/* ---------- Einzelnes Event ---------- */
function input(path, label, type = "text", extra = "") {
  return `<div><label>${label}</label><input data-p="${path}" type="${type}" ${extra}></div>`;
}
function area(path, label, rows = 3) { return `<div><label>${label}</label><textarea data-p="${path}" rows="${rows}"></textarea></div>`; }
function getP(o, p) { return p.split(".").reduce((a, k) => a?.[k], o); }
function setP(o, p, v) { const ks = p.split("."); const last = ks.pop(); ks.reduce((a, k) => a[k] ||= {}, o)[last] = v; }
function bindFields(root, obj, onChange) {
  $$("[data-p]", root).forEach(el => {
    const v = getP(obj, el.dataset.p);
    if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? "";
    el.addEventListener(el.tagName === "SELECT" || el.type === "checkbox" ? "change" : "input", () => {
      let val = el.type === "checkbox" ? el.checked : el.value;
      if (el.type === "number") val = el.value === "" ? null : Number(el.value);
      setP(obj, el.dataset.p, val); save(); onChange?.(el);
    });
  });
}

function eventPage(id, tab = "details") {
  const ev = getEv(id);
  if (!ev) return go("#/events");
  const tabs = [["details", "Details"], ...(ev.typ === "Hochzeit" ? [["hochzeit", "Hochzeit"]] : []), ["angebot", "Angebot"], ["vertrag", "Vertrag"], ["nachrichten", "WhatsApp & E-Mail"], ["rechnung", "Zahlung & Rechnung"]];
  app.innerHTML = `<div class="head"><div><a href="#/events" class="small">‹ Alle Anfragen</a><h1>${esc(ev.typ)}: ${esc(kundeName(ev))}</h1>
  <p class="sub">${ev.datum ? fmtLong(ev.datum) : "Datum noch offen"}${ev.location ? " · " + esc(ev.location) : ""}</p></div>
  <div class="row"><button class="btn danger small" id="delBtn">Löschen</button></div></div>
  <div class="pipeline">${STATUS.map(s => `<button class="${ev.status === s ? "on" : ""}" data-s="${s}">${STATUS_LABEL[s]}</button>`).join("")}</div>
  <div class="tabs">${tabs.map(([k, l]) => `<a href="#/event/${ev.id}/${k}" class="${k === tab ? "active" : ""}">${l}</a>`).join("")}</div>
  <div id="tab"></div>`;
  $$(".pipeline button", app).forEach(b => b.onclick = () => { setStatus(ev, b.dataset.s); eventPage(id, tab); });
  $("#delBtn").onclick = () => { if (confirm("Diesen Eintrag wirklich löschen?")) { DB.events = DB.events.filter(e => e !== ev); save(); go("#/events"); } };
  ({ details: tabDetails, hochzeit: tabHochzeit, angebot: tabAngebot, vertrag: tabVertrag, nachrichten: tabNachrichten, rechnung: tabRechnung }[tab] || tabDetails)(ev, $("#tab"));
}
function setStatus(ev, s) { if (ev.status !== s) { ev.status = s; ev.verlauf.push({ datum: todayISO(), text: "Status: " + STATUS_LABEL[s] }); save(); } }

function tabDetails(ev, el) {
  el.innerHTML = `<div class="grid g2">
  <div class="card"><h2>Kunde</h2><div class="f2">${input("kunde.vorname", "Vorname")}${input("kunde.nachname", "Nachname")}</div>
  ${input("kunde.strasse", "Straße und Hausnummer")}<div class="f2">${input("kunde.plz", "PLZ")}${input("kunde.ort", "Ort")}</div>
  <div class="f2">${input("kunde.telefon", "Telefon / WhatsApp", "tel")}${input("kunde.email", "E-Mail", "email")}</div>
  <div class="f2"><div><label>Anfrage kam über</label><select data-p="quelle">${["E-Mail", "WhatsApp", "Instagram", "Telefon", "Website", "Empfehlung", "Sonstiges"].map(x => `<option>${x}</option>`).join("")}</select></div>${input("created", "Anfrage vom", "date")}</div></div>
  <div class="card"><h2>Veranstaltung</h2><div class="f2"><div><label>Art</label><select data-p="typ">${TYPEN.map(x => `<option>${x}</option>`).join("")}</select></div>${input("datum", "Datum", "date")}</div>
  <div class="f3">${input("beginn", "Beginn", "time")}${input("ende", "Ende", "time")}${input("personen", "Gäste (ca.)", "number")}</div>
  ${input("location", "Location")}${input("locationAdresse", "Adresse der Location")}
  ${area("besonderheiten", "Besonderheiten (z. B. Überraschungen, Programmpunkte)", 2)}</div>
  <div class="card"><h2>Leistungen</h2>
  <label class="check"><input type="checkbox" data-p="leistungen.dj"> DJ-Leistung</label>
  <label class="check"><input type="checkbox" data-p="leistungen.technik"> Licht- und Tontechnik</label>
  <label>Fotobox</label><select data-p="leistungen.fotobox">${Object.entries(FOTOBOX).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
  <label class="check"><input type="checkbox" data-p="leistungen.requisiten"> Requisiten und Hintergründe (+30 €)</label>
  <label class="check"><input type="checkbox" data-p="leistungen.layout"> Individuelles Drucklayout</label>
  <p class="small muted">Die Preise kommen im Reiter „Angebot“ aus deiner Preisliste.</p></div>
  <div class="card"><h2>Notizen</h2>${area("notizen", "Eigene Notizen (erscheinen auch im Kalender)", 6)}
  <h3>Verlauf</h3>${ev.verlauf.slice().reverse().map(v => `<div class="small"><span class="muted">${fmtDate(v.datum)}</span> · ${esc(v.text)}</div>`).join("")}</div></div>`;
  bindFields(el, ev, f => { if (f.dataset.p === "typ") eventPage(ev.id, "details"); });
}

function tabHochzeit(ev, el) {
  el.innerHTML = `<div class="grid g2"><div class="card"><h2>Brautpaar</h2><div class="f2">${input("hochzeit.partner1", "Partner/in 1")}${input("hochzeit.partner2", "Partner/in 2")}</div>
  ${input("hochzeit.ansprechpartner", "Ansprechpartner am Tag (Trauzeuge o. Ä.) mit Telefon")}
  ${area("hochzeit.trauung", "Trauung (Ort, Uhrzeit, Musik zum Einzug/Auszug)", 3)}
  ${input("hochzeit.eroeffnungstanz", "Eröffnungstanz (Titel, Uhrzeit)")}</div>
  <div class="card"><h2>Ablauf &amp; Musik</h2>${area("hochzeit.ablauf", "Tagesablauf (Sektempfang, Essen, Reden, Torte, Spiele …)", 6)}
  ${area("hochzeit.musikwuensche", "Musikwünsche", 3)}${area("hochzeit.nogos", "No-Gos", 2)}</div></div>`;
  bindFields(el, ev);
}

/* --- Angebot --- */
function vorschlagPositionen(ev) {
  const k = Object.fromEntries(DB.settings.katalog.map(x => [x.id, x]));
  const pos = [];
  const add = id => k[id] && pos.push({ text: k[id].name, menge: 1, preis: k[id].preis });
  if (ev.leistungen.dj) add({ Hochzeit: "dj-hochzeit", Firmenfeier: "dj-firma" }[ev.typ] || (ev.typ === "Fotobox-Vermietung" ? null : "dj-privat"));
  if (ev.leistungen.fotobox === "digital") add("fb-digital");
  if (ev.leistungen.fotobox === "druck") add("fb-druck");
  if (ev.leistungen.requisiten) add("fb-requisiten");
  if (ev.leistungen.layout) add("fb-layout");
  add("anfahrt");
  return pos;
}
function tabAngebot(ev, el) {
  if (!ev.positionen.length) ev.positionen = vorschlagPositionen(ev);
  const render = () => {
    el.innerHTML = `<div class="card"><div class="head"><h2>Positionen</h2><div class="row">
    <button class="btn small" id="regen">↻ Aus Leistungen neu erzeugen</button><button class="btn small" id="addKat">+ Aus Preisliste</button><button class="btn small" id="addPos">+ Freie Position</button></div></div>
    <table class="pos"><tr><th>Leistung</th><th style="width:90px">Menge</th><th style="width:140px">Preis (€)</th><th style="width:120px" class="right">Summe</th><th style="width:40px"></th></tr>
    ${ev.positionen.map((p, i) => `<tr><td><input data-i="${i}" data-k="text" value="${esc(p.text)}"></td><td><input data-i="${i}" data-k="menge" type="number" min="1" value="${esc(p.menge)}"></td>
    <td><input data-i="${i}" data-k="preis" type="number" step="0.01" placeholder="offen" value="${p.preis ?? ""}"></td><td class="right">${p.preis == null || p.preis === "" ? "<span class='muted'>offen</span>" : eur(p.preis * (p.menge || 1))}</td><td><button class="btn small" data-del="${i}">✕</button></td></tr>`).join("")}
    <tr><td colspan="3" class="right"><strong>Gesamt</strong></td><td class="right"><strong>${eur(summe(ev))}</strong></td><td></td></tr></table>
    ${ev.positionen.some(p => p.preis == null || p.preis === "") ? `<div class="note">Einige Positionen haben noch keinen Preis. Trag ihn hier ein oder hinterlege ihn dauerhaft unter Einstellungen → Preisliste.</div>` : ""}
    ${DB.settings.kleinunternehmer ? `<p class="small muted">Hinweis auf dem Angebot: Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>` : ""}
    <div class="f3"><div><label>Anzahlung (leer = ${DB.settings.anzahlungProzent} %)</label><input type="number" id="anz" value="${ev.anzahlung ?? ""}" placeholder="${anzahlungBetrag(ev)}"></div>
    <div><label>Angebotsnummer</label><input value="${esc(ev.angebot.nr || "wird beim Erstellen vergeben")}" disabled></div><div><label>Angebotsdatum</label><input value="${fmtDate(ev.angebot.datum)}" disabled></div></div>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="pdf">📄 Angebot als PDF</button><button class="btn" id="mail">✉ Per E-Mail senden</button><button class="btn" id="kopie">Text kopieren</button></div>
    <p class="small muted">„Angebot als PDF“ öffnet die Druckansicht. Dort „Als PDF sichern“ wählen und die Datei an die E-Mail hängen.</p></div>`;
    $$("input[data-i]", el).forEach(inp => inp.onchange = () => { const p = ev.positionen[inp.dataset.i]; p[inp.dataset.k] = inp.dataset.k === "text" ? inp.value : (inp.value === "" ? null : Number(inp.value)); save(); render(); });
    $$("[data-del]", el).forEach(b => b.onclick = () => { ev.positionen.splice(b.dataset.del, 1); save(); render(); });
    $("#regen").onclick = () => { ev.positionen = vorschlagPositionen(ev); save(); render(); };
    $("#addPos").onclick = () => { ev.positionen.push({ text: "", menge: 1, preis: null }); save(); render(); };
    $("#addKat").onclick = () => pickKatalog(item => { ev.positionen.push({ text: item.name, menge: 1, preis: item.preis }); save(); render(); });
    $("#anz").onchange = e => { ev.anzahlung = e.target.value === "" ? null : Number(e.target.value); save(); };
    $("#pdf").onclick = () => { ensureAngebotNr(ev); printDoc(angebotHTML(ev), `Angebot ${ev.angebot.nr}`); render(); };
    $("#mail").onclick = () => { ensureAngebotNr(ev); mailto(ev, DB.vorlagen.emailAngebot); if (ev.status === "Anfrage") setStatus(ev, "Angebot"); render(); };
    $("#kopie").onclick = () => { ensureAngebotNr(ev); copy(fill(DB.vorlagen.emailAngebot.text, ev)); };
  };
  render();
}
function ensureAngebotNr(ev) {
  if (ev.angebot.nr) return;
  const y = new Date().getFullYear();
  DB.counters["AN" + y] = (DB.counters["AN" + y] || 0) + 1;
  ev.angebot.nr = `AN-${y}-${String(DB.counters["AN" + y]).padStart(3, "0")}`;
  ev.angebot.datum = todayISO();
  ev.verlauf.push({ datum: todayISO(), text: "Angebot " + ev.angebot.nr + " erstellt" });
  save();
}
function pickKatalog(cb) {
  modal(`<h2>Aus Preisliste hinzufügen</h2>${DB.settings.katalog.map((k, i) => `<div class="list-item" data-i="${i}"><span>${esc(k.name)}</span><strong>${eur(k.preis)}</strong></div>`).join("")}<div class="row" style="margin-top:12px"><button class="btn" id="mClose">Schließen</button></div>`);
  $$("#modalBox [data-i]").forEach(r => r.onclick = () => { cb(DB.settings.katalog[r.dataset.i]); closeModal(); });
  $("#mClose").onclick = closeModal;
}

/* --- Dokumente drucken --- */
function logoUrl(abs) { return DB.settings.logo || (abs ? location.origin : "") + "/assets/logo-dunkel.svg"; }
function letterHead(ev) {
  const f = DB.settings.firma, k = ev.kunde;
  return `<div class="lh"><div><img src="${logoUrl(true)}" class="logo"></div>
  <div class="snd">${esc(f.name)}<br>${esc(f.strasse)}<br>${esc(f.plz)} ${esc(f.ort)}<br>${esc(f.email)}${f.telefon ? "<br>" + esc(f.telefon) : ""}<br>${esc(f.web)}</div></div>
  <div class="addr"><div class="small">${esc(f.name)} · ${esc(f.strasse)} · ${esc(f.plz)} ${esc(f.ort)}</div>${esc(kundeName(ev))}<br>${esc(k.strasse)}<br>${esc(k.plz)} ${esc(k.ort)}</div>`;
}
const DOC_CSS = `body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#1d2330;font-size:11pt;line-height:1.45;margin:0}
.page{padding:18mm 20mm}.lh{display:flex;justify-content:space-between;align-items:flex-start}.logo{max-height:70px;max-width:220px}.fn{font-size:22pt;font-weight:700}
.snd{text-align:right;font-size:9pt;color:#555}.addr{margin:14mm 0 10mm}.addr .small{font-size:7.5pt;color:#777;border-bottom:1px solid #ccc;display:table;margin-bottom:4px}
h1{font-size:17pt;margin:0 0 4px}h2{font-size:12pt;margin:16px 0 4px}table{width:100%;border-collapse:collapse;margin:14px 0}th,td{padding:7px 6px;border-bottom:1px solid #ddd;text-align:left}
th{font-size:9pt;color:#666}.r{text-align:right}.tot td{font-weight:700;border-bottom:2px solid #333}.meta{color:#555;font-size:10pt}.foot{margin-top:18mm;font-size:8.5pt;color:#777;border-top:1px solid #ddd;padding-top:6px}
.sig{display:flex;gap:20mm;margin-top:6mm;page-break-inside:avoid}.sig>div{flex:1}.sig .ln{border-top:1px solid #333;padding-top:4px;font-size:9pt;margin-top:16mm}.vlogo{float:right;max-height:52px;margin:0 0 6mm 8mm}ul{margin:4px 0;padding-left:18px}p{margin:6px 0}
@media print{.page{padding:0}@page{margin:16mm 18mm}}`;
function angebotHTML(ev) {
  const f = DB.settings.firma;
  return `<div class="page">${letterHead(ev)}
  <h1>Angebot ${esc(ev.angebot.nr)}</h1><div class="meta">Datum: ${fmtDate(ev.angebot.datum)} · gültig bis ${fmtDate(addDays(ev.angebot.datum, DB.settings.angebotGueltigTage))}</div>
  <p style="margin-top:14px">Hallo ${esc(ev.kunde.vorname || "")},<br>vielen Dank für deine Anfrage. Gerne biete ich dir folgende Leistungen an:</p>
  <p class="meta"><strong>${esc(ev.typ)}</strong> am ${fmtDate(ev.datum)}${ev.beginn ? `, ${esc(ev.beginn)}–${esc(ev.ende || "open end")} Uhr` : ""}${ev.location ? `, ${esc(ev.location)}` : ""}${ev.personen ? `, ca. ${esc(ev.personen)} Gäste` : ""}</p>
  <table><tr><th>Pos.</th><th>Leistung</th><th class="r">Menge</th><th class="r">Einzelpreis</th><th class="r">Gesamt</th></tr>
  ${ev.positionen.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.text)}</td><td class="r">${esc(p.menge || 1)}</td><td class="r">${eur(p.preis)}</td><td class="r">${p.preis == null ? "nach Absprache" : eur(p.preis * (p.menge || 1))}</td></tr>`).join("")}
  <tr class="tot"><td></td><td>Gesamtbetrag</td><td></td><td></td><td class="r">${eur(summe(ev))}</td></tr></table>
  ${DB.settings.kleinunternehmer ? "<p>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>" : ""}
  <p>Bei Buchung wird eine Anzahlung von ${eur(anzahlungBetrag(ev))} fällig, der Restbetrag bis ${DB.settings.restFaelligTageVorher} Tage vor der Veranstaltung. Die Buchung wird mit einem kurzen Vertrag festgehalten.</p>
  <p>Ich freue mich auf deine Rückmeldung!<br>Liebe Grüße<br>${esc(f.name)}</p>
  <div class="foot">${esc(f.name)}${f.inhaber ? " · Inh. " + esc(f.inhaber) : ""} · ${esc(f.strasse)}, ${esc(f.plz)} ${esc(f.ort)} · ${esc(f.email)} · ${esc(f.web)}${f.steuernr ? " · St.-Nr. " + esc(f.steuernr) : ""}${f.iban ? " · IBAN " + esc(f.iban) : ""}</div></div>`;
}
function md(text) {
  // sehr einfache Umwandlung: # Überschrift, ## Abschnitt, - Liste, **fett**
  const out = []; let list = false;
  for (const raw of text.split("\n")) {
    const l = esc(raw).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    if (/^- /.test(raw)) { if (!list) { out.push("<ul>"); list = true; } out.push(`<li>${l.slice(2)}</li>`); continue; }
    if (list) { out.push("</ul>"); list = false; }
    if (raw.startsWith("## ")) out.push(`<h2>${l.slice(3)}</h2>`);
    else if (raw.startsWith("# ")) out.push(`<h1>${l.slice(2)}</h1>`);
    else if (raw.trim() === "[[unterschrift]]") out.push(`<div class="sig"><div><div class="ln">Ort, Datum</div><div class="ln">Unterschrift ${esc(DB.settings.firma.name)} (DJ)</div></div><div><div class="ln">Ort, Datum</div><div class="ln">Unterschrift Auftraggeber/in</div></div></div>`);
    else if (raw.trim()) out.push(`<p>${l}</p>`);
  }
  if (list) out.push("</ul>");
  return out.join("\n");
}
function vertragHTML(ev) { return `<div class="page"><img src="${logoUrl(true)}" class="vlogo">${md(ev.vertrag.text || fill(DB.vorlagen.vertrag, ev))}</div>`; }
function printDoc(html, title) {
  const w = window.open("", "_blank");
  if (!w) return toast("Bitte Pop-ups für diese Seite erlauben");
  w.document.write(`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${DOC_CSS}</style></head><body>${html}</body></html>`);
  w.document.close(); setTimeout(() => w.print(), 400);
}
function mailto(ev, tpl) {
  if (!ev.kunde.email) return toast("Beim Kunden ist noch keine E-Mail-Adresse eingetragen");
  location.href = `mailto:${encodeURIComponent(ev.kunde.email)}?subject=${encodeURIComponent(fill(tpl.betreff, ev))}&body=${encodeURIComponent(fill(tpl.text, ev))}`;
}

/* --- Vertrag --- */
function tabVertrag(ev, el) {
  const render = () => {
    el.innerHTML = `<div class="card"><div class="head"><h2>Vertrag</h2><div class="row">
    <button class="btn small" id="reset">↻ Aus Mustervertrag neu erzeugen</button></div></div>
    <div class="info">Der Vertrag wird aus deinem Mustervertrag und den Daten dieser Anfrage erzeugt. Änderungen nur für diesen Kunden kannst du direkt hier machen. Das Muster selbst änderst du unter „Vorlagen“.</div>
    ${(() => { const fehlt = [!ev.kunde.nachname && "Name", !(ev.kunde.strasse && ev.kunde.plz) && "Anschrift des Kunden", !ev.kunde.email && "E-Mail", !ev.datum && "Datum", !ev.beginn && "Beginn", !ev.location && "Location", !summe(ev) && "Preise im Angebot", ev.positionen.some(p => p.preis == null || p.preis === "") && "Preise bei allen Positionen"].filter(Boolean); return fehlt.length ? `<div class="note">Für einen vollständigen Vertrag fehlen noch: ${fehlt.join(", ")}. Trag sie unter „Details“ bzw. „Angebot“ ein.</div>` : `<div class="info">✅ Alle wichtigen Angaben sind vorhanden.</div>`; })()}
    ${ev.vertrag.text ? `<div class="note">Dieser Vertrag ist gespeichert${ev.vertrag.datum ? " (erstellt am " + fmtDate(ev.vertrag.datum) + ")" : ""}. Wenn du danach Daten oder Preise geändert hast, klick auf „Aus Mustervertrag neu erzeugen“.</div>` : ""}
    <textarea id="vt" rows="22" style="font-family:ui-monospace,Menlo,monospace;font-size:13px">${esc(ev.vertrag.text || fill(DB.vorlagen.vertrag, ev))}</textarea>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="pdf">📄 Vertrag als PDF</button><button class="btn" id="mail">✉ Per E-Mail senden</button>
    <label class="check" style="margin-left:12px"><input type="checkbox" id="sig" ${ev.vertrag.unterschrieben ? "checked" : ""}> Unterschrieben zurück</label></div></div>`;
    $("#vt").oninput = e => { ev.vertrag.text = e.target.value; save(); };
    $("#reset").onclick = () => { if (!ev.vertrag.text || confirm("Eigene Änderungen an diesem Vertrag überschreiben?")) { ev.vertrag.text = ""; save(); render(); } };
    $("#pdf").onclick = () => { stampVertrag(ev); printDoc(vertragHTML(ev), "Vertrag " + kundeName(ev)); };
    $("#mail").onclick = () => { stampVertrag(ev); mailto(ev, DB.vorlagen.emailVertrag); if (["Anfrage", "Angebot"].includes(ev.status)) setStatus(ev, "Vertrag"); render(); };
    $("#sig").onchange = e => { ev.vertrag.unterschrieben = e.target.checked; if (e.target.checked) setStatus(ev, "Gebucht"); save(); };
  };
  render();
}
function stampVertrag(ev) {
  ensureAngebotNr(ev);
  if (!ev.vertrag.datum) { ev.vertrag.datum = todayISO(); ev.verlauf.push({ datum: todayISO(), text: "Vertrag erstellt" }); }
  if (!ev.vertrag.text) ev.vertrag.text = fill(DB.vorlagen.vertrag, ev);
  save();
}

/* --- Nachrichten --- */
function waNumber(t) {
  let n = String(t || "").replace(/[^\d+]/g, "");
  if (n.startsWith("+")) n = n.slice(1); else if (n.startsWith("00")) n = n.slice(2); else if (n.startsWith("0")) n = "49" + n.slice(1);
  return n;
}
function tabNachrichten(ev, el) {
  el.innerHTML = `<div class="info">Tipp: „In WhatsApp öffnen“ öffnet den Chat mit dem fertigen Text. Du musst nur noch auf Senden drücken. ${ev.kunde.telefon ? "" : "<strong>Beim Kunden fehlt noch die Telefonnummer.</strong>"}</div>
  <div class="grid g2">${DB.vorlagen.whatsapp.map((t, i) => { const txt = fill(t.text, ev); return `<div class="card"><h3 style="margin-top:0">${esc(t.name)}</h3><div class="tpl">${esc(txt)}</div>
  <div class="row"><button class="btn small" data-c="${i}">Kopieren</button>${ev.kunde.telefon ? `<a class="btn small wa" target="_blank" href="https://wa.me/${waNumber(ev.kunde.telefon)}?text=${encodeURIComponent(txt)}">In WhatsApp öffnen</a>` : ""}</div></div>`; }).join("")}
  <div class="card"><h3 style="margin-top:0">✨ Eigene Nachricht mit KI</h3><p class="small muted">Beschreib kurz, was du schreiben willst. Die lokale KI (Ollama) formuliert es locker im Du-Ton.</p>
  <textarea id="aiWish" rows="2" placeholder="z. B. Frag nach, ob sie die Location schon fest haben und ob es eine Lichtanlage vor Ort gibt"></textarea>
  <div class="row" style="margin-top:8px"><button class="btn small primary" id="aiGo">Entwurf schreiben</button></div><div id="aiOut"></div></div></div>`;
  $$("[data-c]", el).forEach(b => b.onclick = () => copy(fill(DB.vorlagen.whatsapp[b.dataset.c].text, ev)));
  $("#aiGo").onclick = async () => {
    const out = $("#aiOut"); out.innerHTML = `<p class="small muted">Schreibe …</p>`;
    try {
      const txt = await ollama(`Du bist ${DB.settings.firma.name}, ein DJ. Schreibe eine kurze, freundliche WhatsApp-Nachricht auf Deutsch im Du-Ton (max. 5 Sätze, 1–2 passende Emojis) an ${ev.kunde.vorname || "den Kunden"}.
Kontext: ${ev.typ} am ${fmtDate(ev.datum)}, Location: ${ev.location || "offen"}, Gäste: ${ev.personen || "offen"}.
Anliegen: ${$("#aiWish").value}
Unterschreibe mit "${DB.settings.firma.name}". Gib nur die Nachricht aus.`);
      out.innerHTML = `<div class="tpl">${esc(txt.trim())}</div><div class="row"><button class="btn small" id="aiCopy">Kopieren</button>${ev.kunde.telefon ? `<a class="btn small wa" target="_blank" href="https://wa.me/${waNumber(ev.kunde.telefon)}?text=${encodeURIComponent(txt.trim())}">In WhatsApp öffnen</a>` : ""}</div>`;
      $("#aiCopy").onclick = () => copy(txt.trim());
    } catch (e) { out.innerHTML = `<div class="note">${esc(e.message)}</div>`; }
  };
}

/* --- Zahlung & Rechnung --- */
function rechnungText(ev) {
  return [`Rechnungsdaten für WISO MeinBüro`, `Kunde: ${kundeName(ev)}, ${vars(ev)["kunde.adresse"]}`, `E-Mail: ${ev.kunde.email || "-"}`,
    `Leistungsdatum: ${fmtDate(ev.datum)} (${ev.typ}${ev.location ? ", " + ev.location : ""})`, ``,
    ...ev.positionen.map(p => `${p.menge || 1} × ${p.text}: ${p.preis == null ? "offen" : eur(p.preis * (p.menge || 1))}`), ``,
    `Gesamt: ${eur(summe(ev))}`, `Davon Anzahlung: ${eur(anzahlungBetrag(ev))} (${ev.zahlung.anzahlung ? "bezahlt" : "offen"})`,
    DB.settings.kleinunternehmer ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet." : ""].join("\n");
}
function tabRechnung(ev, el) {
  el.innerHTML = `<div class="grid g2"><div class="card"><h2>Zahlungen</h2>
  <table><tr><td>Gesamt</td><td class="right"><strong>${eur(summe(ev))}</strong></td></tr>
  <tr><td>Anzahlung (fällig ${fmtDate(anzahlungFaellig(ev))})</td><td class="right">${eur(anzahlungBetrag(ev))}</td></tr>
  <tr><td>Rest (fällig ${ev.datum ? fmtDate(restFaellig(ev)) : "–"})</td><td class="right">${eur(summe(ev) - anzahlungBetrag(ev))}</td></tr></table>
  <label class="check"><input type="checkbox" data-p="zahlung.anzahlung"> Anzahlung erhalten</label>
  <label class="check"><input type="checkbox" data-p="zahlung.rest"> Restbetrag erhalten</label></div>
  <div class="card"><h2>Rechnung in WISO MeinBüro</h2>
  <p class="small muted">Rechnungen schreibst du weiter in MeinBüro, damit Nummern, E-Rechnung und der Export an WISO Steuer stimmen. Die automatische Übergabe per MeinBüro-Schnittstelle kommt im nächsten Schritt. Bis dahin: Daten kopieren und in MeinBüro einfügen.</p>
  <div class="tpl small">${esc(rechnungText(ev))}</div>
  <div class="row"><button class="btn small" id="cp">Rechnungsdaten kopieren</button><a class="btn small" href="https://app.meinbuero.de" target="_blank">MeinBüro öffnen ↗</a></div>
  <label class="check"><input type="checkbox" data-p="zahlung.meinbuero"> Rechnung in MeinBüro erstellt</label>
  ${input("zahlung.rechnungNr", "Rechnungsnummer aus MeinBüro")}</div></div>`;
  bindFields(el, ev);
  $("#cp").onclick = () => copy(rechnungText(ev));
}

/* ---------- Kalender ---------- */
function kalender(ym) {
  const now = new Date();
  let [y, m] = (ym || `${now.getFullYear()}-${now.getMonth() + 1}`).split("-").map(Number);
  const first = new Date(y, m - 1, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${m - 1}`, next = m === 12 ? `${y + 1}-1` : `${y}-${m + 1}`;
  const byDay = {}; DB.events.filter(e => e.datum && e.status !== "Abgesagt").forEach(e => (byDay[e.datum] ||= []).push(e));
  let cells = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    cells += `<div class="day ${d.getMonth() !== m - 1 ? "other" : ""} ${iso === todayISO() ? "today" : ""}" data-day="${iso}"><strong>${d.getDate()}</strong>
    ${(byDay[iso] || []).map(e => `<span class="ev ${e.status}" data-id="${e.id}" title="${esc(e.notizen)}">${esc(e.beginn || "")} ${esc(kundeName(e))}</span>`).join("")}</div>`;
  }
  const feed = `${location.origin}/calendar.ics`;
  app.innerHTML = `<div class="head"><div><h1>Kalender</h1><p class="sub">Grün = gebucht, lila = noch offen. Doppelklick auf einen Tag legt eine Anfrage an.</p></div>
  <div class="row"><a class="btn" href="#/kalender/${prev}">‹</a><strong style="min-width:150px;text-align:center">${first.toLocaleDateString("de-DE", { month: "long", year: "numeric" })}</strong><a class="btn" href="#/kalender/${next}">›</a></div></div>
  <div class="cal">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(d => `<div class="dow">${d}</div>`).join("")}${cells}</div>
  <div class="card" style="margin-top:18px"><h2>In Apple Kalender anzeigen</h2>
  <p class="small">In Apple Kalender: <strong>Ablage → Neues Kalenderabonnement…</strong> und diese Adresse einfügen. Alle Events mit Ort und Notizen erscheinen dann dort und aktualisieren sich automatisch, solange das Dashboard läuft.</p>
  <div class="row"><code>${esc(feed)}</code><button class="btn small" id="cpFeed">Adresse kopieren</button><a class="btn small" href="/calendar.ics" download="dj-hendrix.ics">Als Datei herunterladen</a></div></div>`;
  $$(".ev", app).forEach(e => e.onclick = ev => { ev.stopPropagation(); go("#/event/" + e.dataset.id); });
  $$(".day", app).forEach(d => d.ondblclick = () => { const e = newEvent({ datum: d.dataset.day }); DB.events.push(e); save(); go("#/event/" + e.id); });
  $("#cpFeed").onclick = () => copy(feed);
}

/* ---------- Übersichtslisten ---------- */
function simpleList(title, sub, list, cols, empty) {
  app.innerHTML = `<div class="head"><div><h1>${title}</h1><p class="sub">${sub}</p></div></div>
  <div class="card" style="padding:6px 10px">${list.length ? `<table><tr>${cols.map(c => `<th>${c[0]}</th>`).join("")}</tr>${list.map(e => `<tr class="click" data-id="${e.id}" data-tab="${cols.tab || ""}">${cols.map(c => `<td>${c[1](e)}</td>`).join("")}</tr>`).join("")}</table>` : `<div class="empty">${empty}</div>`}</div>`;
  $$("tr[data-id]", app).forEach(r => r.onclick = () => go(`#/event/${r.dataset.id}/${r.dataset.tab}`));
}
function angebote() {
  const list = DB.events.filter(e => e.angebot.nr).sort((a, b) => b.angebot.datum.localeCompare(a.angebot.datum));
  const cols = [["Nr.", e => esc(e.angebot.nr)], ["Datum", e => fmtDate(e.angebot.datum)], ["Kunde", e => `<strong>${esc(kundeName(e))}</strong>`], ["Event", e => `${esc(e.typ)} · ${fmtDate(e.datum)}`], ["Betrag", e => eur(summe(e))], ["Status", e => badge(e.status)]];
  cols.tab = "angebot";
  simpleList("Angebote", "Angebote erstellst du direkt in einer Anfrage im Reiter „Angebot“.", list, cols, "Noch keine Angebote erstellt");
}
function vertraege() {
  const list = DB.events.filter(e => e.vertrag.datum).sort((a, b) => (a.datum || "").localeCompare(b.datum || ""));
  const cols = [["Event", e => `${esc(e.typ)} · ${fmtDate(e.datum)}`], ["Kunde", e => `<strong>${esc(kundeName(e))}</strong>`], ["Verschickt", e => fmtDate(e.vertrag.datum)], ["Unterschrieben", e => e.vertrag.unterschrieben ? "✅ ja" : "⏳ ausstehend"], ["Anzahlung", e => e.zahlung.anzahlung ? "✅ bezahlt" : eur(anzahlungBetrag(e))]];
  cols.tab = "vertrag";
  simpleList("Verträge", "Den Mustervertrag änderst du unter „Vorlagen“.", list, cols, "Noch keine Verträge erstellt");
}
function fotobox() {
  const list = DB.events.filter(e => e.leistungen.fotobox !== "nein" || e.typ === "Fotobox-Vermietung").sort((a, b) => (a.datum || "").localeCompare(b.datum || ""));
  const cols = [["Datum", e => fmtDate(e.datum)], ["Kunde", e => `<strong>${esc(kundeName(e))}</strong>`], ["Paket", e => esc(FOTOBOX[e.leistungen.fotobox] || "noch offen") + (e.leistungen.requisiten ? " + Requisiten" : "") + (e.leistungen.layout ? " + Layout" : "")], ["Art", e => e.typ === "Fotobox-Vermietung" ? "Einzelvermietung" : "Mit DJ"], ["Status", e => badge(e.status)]];
  simpleList("Fotobox", "Alle Termine mit Fotobox, auch Einzelvermietungen.", list, cols, "Noch keine Fotobox-Termine");
  $(".head", app).insertAdjacentHTML("beforeend", `<button class="btn primary" id="fbNew">+ Fotobox-Vermietung</button>`);
  $("#fbNew").onclick = () => { const e = newEvent({ typ: "Fotobox-Vermietung", leistungen: { dj: false, technik: false, fotobox: "digital", requisiten: false, layout: false } }); DB.events.push(e); save(); go("#/event/" + e.id); };
}
function rechnungen() {
  const list = DB.events.filter(e => ["Vertrag", "Gebucht", "Erledigt"].includes(e.status)).sort((a, b) => (a.datum || "").localeCompare(b.datum || ""));
  const cols = [["Event", e => `${esc(e.typ)} · ${fmtDate(e.datum)}`], ["Kunde", e => `<strong>${esc(kundeName(e))}</strong>`], ["Gesamt", e => eur(summe(e))], ["Anzahlung", e => e.zahlung.anzahlung ? "✅" : "⏳"], ["Rest", e => e.zahlung.rest ? "✅" : "⏳"], ["Offen", e => offenerBetrag(e) ? `<strong>${eur(offenerBetrag(e))}</strong>` : "–"], ["MeinBüro", e => e.zahlung.meinbuero ? `✅ ${esc(e.zahlung.rechnungNr)}` : "–"]];
  cols.tab = "rechnung";
  simpleList("Zahlungen & Rechnungen", "Überblick über Anzahlungen, Restzahlungen und Rechnungen in MeinBüro.", list, cols, "Noch keine gebuchten Events");
}

/* ---------- Vorlagen ---------- */
function vorlagen() {
  const V = DB.vorlagen;
  app.innerHTML = `<div class="head"><div><h1>Vorlagen</h1><p class="sub">Einmal anpassen, für jeden Kunden wiederverwenden. Platzhalter in {{…}} werden automatisch ersetzt.</p></div></div>
  <div class="info small">Platzhalter: {{vorname}} {{kunde.name}} {{kunde.adresse}} {{event.typ}} {{event.datum}} {{event.zeit}} {{event.beginn}} {{event.ende}} {{event.location}} {{event.adresse}} {{event.personen}} {{event.besonderheiten}} {{leistungen}} {{summe}} {{anzahlung}} {{anzahlung.faellig}} {{rest}} {{rest.faellig}} {{verlaengerung}} {{angebot.nr}} {{angebot.gueltig}} {{aufbau}} {{fotobox.text}} {{firma.name}} {{firma.email}} {{firma.instagram}} {{heute}}<br>
  Abschnitte nur bei Fotobox: {{#fotobox}} … {{/fotobox}} · Überschriften: # und ## · Listen: - · fett: **Text** · Unterschriftsfeld: [[unterschrift]]</div>
  <div class="card"><div class="head"><h2>Mustervertrag</h2><button class="btn small" id="vReset">Auf Standard zurücksetzen</button></div>
  <textarea id="vVertrag" rows="20" style="font-family:ui-monospace,Menlo,monospace;font-size:13px"></textarea>
  <div class="note">Der Mustervertrag ist eine solide Grundlage, ersetzt aber keine Rechtsberatung. Lass ihn am besten einmal von einem Anwalt oder deiner IHK prüfen.</div></div>
  <div class="grid g2" style="margin-top:16px">
  <div class="card"><h2>E-Mail: Angebot</h2><label>Betreff</label><input data-p="emailAngebot.betreff"><label>Text</label><textarea data-p="emailAngebot.text" rows="8"></textarea></div>
  <div class="card"><h2>E-Mail: Vertrag</h2><label>Betreff</label><input data-p="emailVertrag.betreff"><label>Text</label><textarea data-p="emailVertrag.text" rows="8"></textarea></div></div>
  <div class="head" style="margin-top:22px"><h2>WhatsApp-Vorlagen</h2><button class="btn small" id="waAdd">+ Neue Vorlage</button></div>
  <div class="grid g2">${V.whatsapp.map((t, i) => `<div class="card"><input data-p="whatsapp.${i}.name" style="font-weight:600"><textarea data-p="whatsapp.${i}.text" rows="6" style="margin-top:8px"></textarea><button class="btn small danger" data-del="${i}" style="margin-top:8px">Löschen</button></div>`).join("")}</div>`;
  bindFields(app, V);
  $("#vVertrag").value = V.vertrag; $("#vVertrag").oninput = e => { V.vertrag = e.target.value; save(); };
  $("#vReset").onclick = () => { if (confirm("Mustervertrag auf den Standard zurücksetzen?")) { V.vertrag = window.DEFAULTS.vorlagen.vertrag; save(); vorlagen(); } };
  $("#waAdd").onclick = () => { V.whatsapp.push({ name: "Neue Vorlage", text: "Hey {{vorname}}, …" }); save(); vorlagen(); };
  $$("[data-del]", app).forEach(b => b.onclick = () => { if (confirm("Vorlage löschen?")) { V.whatsapp.splice(b.dataset.del, 1); save(); vorlagen(); } });
}

/* ---------- Einstellungen ---------- */
async function einstellungen() {
  const S = DB.settings;
  app.innerHTML = `<div class="head"><div><h1>Einstellungen</h1><p class="sub">Deine Grunddaten. Einmal eintragen, überall verwendet.</p></div></div>
  <div class="grid g2"><div class="card"><h2>Dein Business</h2>${input("firma.name", "Name")}${input("firma.inhaber", "Inhaber (für Rechnungen/Verträge)")}
  ${input("firma.strasse", "Straße")}<div class="f2">${input("firma.plz", "PLZ")}${input("firma.ort", "Ort")}</div>
  <div class="f2">${input("firma.email", "E-Mail")}${input("firma.telefon", "Telefon")}</div><div class="f2">${input("firma.web", "Website")}${input("firma.instagram", "Instagram")}</div>
  ${input("firma.steuernr", "Steuernummer")}<label class="check"><input type="checkbox" data-p="kleinunternehmer"> Kleinunternehmer nach § 19 UStG</label></div>
  <div class="card"><h2>Bank &amp; Zahlung</h2>${input("firma.iban", "IBAN")}<div class="f2">${input("firma.bic", "BIC")}${input("firma.bank", "Bank")}</div>
  <div class="f2">${input("anzahlungProzent", "Anzahlung in %", "number")}${input("anzahlungFaelligTage", "Anzahlung fällig nach (Tagen)", "number")}</div>
  <div class="f2">${input("restFaelligTageVorher", "Rest fällig (Tage vor Event)", "number")}${input("angebotGueltigTage", "Angebot gültig (Tage)", "number")}</div>
  ${input("verlaengerung", "Verlängerungsstunde (Text oder Betrag)")}
  <h3>Logo</h3><div class="row"><img src="${logoUrl()}" style="max-height:60px"><input type="file" id="logo" accept="image/*" style="max-width:260px">${S.logo ? `<button class="btn small" id="logoDel">Standard-Logo nutzen</button>` : ""}</div></div>
  <div class="card"><div class="head"><h2>Preisliste</h2><button class="btn small" id="katAdd">+ Position</button></div>
  <p class="small muted">Leer lassen = „nach Absprache“. Diese Preise landen automatisch in neuen Angeboten.</p>
  <table>${S.katalog.map((k, i) => `<tr><td><input data-p="katalog.${i}.name"></td><td style="width:120px"><input type="number" step="0.01" data-p="katalog.${i}.preis" placeholder="offen"></td><td style="width:40px"><button class="btn small" data-kdel="${i}">✕</button></td></tr>`).join("")}</table></div>
  <div class="card"><h2>Lokale KI (Ollama)</h2><p class="small muted">Wird für „E-Mail-Anfrage einfügen“ und KI-Nachrichten genutzt. Läuft komplett auf deinem Mac.</p>
  <label>Modell</label><select data-p="ollamaModel" id="model"><option value="">wird geladen …</option></select><div id="ollamaInfo" class="small muted"></div>
  <h3>Datensicherung</h3><p class="small muted">Alle Daten liegen auf deinem Mac unter <code>~/Library/Application Support/DJ-Hendrix-Dashboard</code>, mit täglicher automatischer Sicherung. Updates der App löschen sie nicht.</p>
  <div class="row"><button class="btn small" id="exp">Sicherung herunterladen</button><label class="btn small">Sicherung einspielen<input type="file" id="imp" accept=".json" class="hidden"></label></div></div></div>`;
  bindFields(app, S);
  $("#logo").onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { S.logo = r.result; save(); einstellungen(); route(); }; r.readAsDataURL(f); };
  $("#logoDel") && ($("#logoDel").onclick = () => { S.logo = ""; save(); einstellungen(); });
  $("#katAdd").onclick = () => { S.katalog.push({ id: uid(), name: "Neue Leistung", preis: null }); save(); einstellungen(); };
  $$("[data-kdel]", app).forEach(b => b.onclick = () => { S.katalog.splice(b.dataset.kdel, 1); save(); einstellungen(); });
  $("#exp").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(DB, null, 1)], { type: "application/json" })); a.download = `dj-hendrix-sicherung-${todayISO()}.json`; a.click(); };
  $("#imp").onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { if (!confirm("Alle aktuellen Daten durch die Sicherung ersetzen?")) return; DB = JSON.parse(t); save(true).then(() => location.reload()); }); };
  const r = await fetch("/api/ollama/models").then(r => r.json()).catch(() => ({ models: [] }));
  const sel = $("#model"); if (!sel) return;
  sel.innerHTML = r.models.length ? r.models.map(m => `<option>${esc(m)}</option>`).join("") : `<option value="">Kein Modell gefunden</option>`;
  if (r.models.length && !r.models.includes(S.ollamaModel)) { S.ollamaModel = r.models[0]; save(); }
  sel.value = S.ollamaModel;
  $("#ollamaInfo").innerHTML = r.models.length ? "Ollama läuft ✅" : "Ollama ist nicht erreichbar. Starte die Ollama-App und lade ein Modell, z. B. im Terminal: <code>ollama pull llama3.1:8b</code>";
}

/* ---------- KI: E-Mail-Anfrage auslesen ---------- */
async function ollama(prompt, json = false) {
  if (!DB.settings.ollamaModel) {
    const r = await fetch("/api/ollama/models").then(r => r.json());
    if (!r.models?.length) throw new Error("Ollama ist nicht erreichbar oder es ist kein Modell installiert. Siehe Einstellungen → Lokale KI.");
    DB.settings.ollamaModel = r.models[0]; save();
  }
  const r = await fetch("/api/ollama/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: DB.settings.ollamaModel, prompt, json }) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error || "KI-Fehler");
  return d.text;
}
function aiImport() {
  modal(`<h2>✨ E-Mail-Anfrage einfügen</h2><p class="small muted">Kopiere die Anfrage aus deinem Postfach (oder eine WhatsApp-Nachricht) hier hinein. Die lokale KI liest Name, Datum, Ort usw. heraus und legt die Anfrage an. Nichts verlässt deinen Mac.</p>
  <textarea id="mailTxt" rows="12" placeholder="Hallo, wir heiraten am 14.06.2027 in der Scheune XY in Gifhorn …"></textarea>
  <div class="row" style="margin-top:12px"><button class="btn primary" id="mGo">Auslesen und anlegen</button><button class="btn" id="mManual">Ohne KI anlegen</button><button class="btn" id="mClose">Abbrechen</button></div><div id="mOut"></div>`);
  $("#mClose").onclick = closeModal;
  $("#mManual").onclick = () => { const e = newEvent({ notizen: $("#mailTxt").value }); DB.events.push(e); save(); closeModal(); go("#/event/" + e.id); };
  $("#mGo").onclick = async () => {
    const txt = $("#mailTxt").value.trim(); if (!txt) return;
    $("#mOut").innerHTML = `<p class="small muted">Die KI liest die Anfrage … (kann beim ersten Mal 20–60 Sekunden dauern)</p>`;
    try {
      const out = await ollama(`Lies die folgende Anfrage an einen DJ und gib NUR JSON zurück mit diesen Feldern (leere Zeichenkette, wenn unbekannt):
{"vorname":"","nachname":"","email":"","telefon":"","strasse":"","plz":"","ort":"","typ":"Hochzeit|Geburtstag|Firmenfeier|Fotobox-Vermietung|Sonstiges","datum":"YYYY-MM-DD","beginn":"HH:MM","ende":"HH:MM","location":"","locationAdresse":"","personen":"","fotobox":"nein|digital|druck","besonderheiten":"","partner1":"","partner2":""}
Heute ist ${todayISO()}. Wenn kein Jahr genannt ist, nimm das nächste passende Datum in der Zukunft.
Anfrage:
"""${txt}"""`, true);
      const j = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
      const e = newEvent({
        typ: TYPEN.includes(j.typ) ? j.typ : "Sonstiges", datum: /^\d{4}-\d\d-\d\d$/.test(j.datum) ? j.datum : "", beginn: /^\d\d:\d\d$/.test(j.beginn) ? j.beginn : "", ende: /^\d\d:\d\d$/.test(j.ende) ? j.ende : "",
        location: j.location || "", locationAdresse: j.locationAdresse || "", personen: String(j.personen || "").replace(/\D/g, ""), besonderheiten: j.besonderheiten || "",
        notizen: "Original-Anfrage:\n" + txt
      });
      Object.assign(e.kunde, { vorname: j.vorname || "", nachname: j.nachname || "", email: j.email || "", telefon: j.telefon || "", strasse: j.strasse || "", plz: j.plz || "", ort: j.ort || "" });
      if (["digital", "druck"].includes(j.fotobox)) e.leistungen.fotobox = j.fotobox;
      if (e.typ === "Fotobox-Vermietung") { e.leistungen.dj = false; e.leistungen.technik = false; if (e.leistungen.fotobox === "nein") e.leistungen.fotobox = "digital"; }
      Object.assign(e.hochzeit, { partner1: j.partner1 || "", partner2: j.partner2 || "" });
      e.verlauf = [{ datum: todayISO(), text: "Anfrage per KI aus Nachricht angelegt" }];
      DB.events.push(e); save(); closeModal(); toast("Anfrage angelegt – bitte kurz prüfen"); go("#/event/" + e.id);
    } catch (err) { $("#mOut").innerHTML = `<div class="note">${esc(err.message)}</div>`; }
  };
}

/* ---------- Modal ---------- */
function modal(html) { $("#modalBox").innerHTML = html; $("#modal").classList.remove("hidden"); }
function closeModal() { $("#modal").classList.add("hidden"); }
$("#modal").addEventListener("click", e => { if (e.target.id === "modal") closeModal(); });

load().then(route);
