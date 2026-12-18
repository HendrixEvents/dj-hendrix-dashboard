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
  for (const e of data.events) if (e.vertrag && e.vertrag.manuell === undefined) { e.vertrag.manuell = false; e.vertrag.text = ""; }
  if ((data.katalogVersion || 1) < 2) { // DJ-Pakete und Fotobox-Kombi-Vorteil ergänzen
    const fehlt = d.settings.katalog.filter(k => k.id.startsWith("paket-") && !data.settings.katalog.some(x => x.id === k.id));
    data.settings.katalog = [...structuredClone(fehlt), ...data.settings.katalog];
    const fb = (data.vorlagen.whatsapp || []).find(w => w.name === "Fotobox-Anfrage");
    const fbNeu = d.vorlagen.whatsapp.find(w => w.name === "Fotobox-Anfrage");
    if (fb && fbNeu && !fb.text.includes("🎁")) fb.text = fbNeu.text;
    const vl = data.settings.katalog.find(k => k.id === "verlaengerung"); if (vl && (vl.preis == null || vl.preis === 90)) { vl.preis = 90; vl.name = "Verlängerungsstunde (vor oder nach der Spielzeit)"; }
    if (!data.settings.verlaengerung || ["nach Absprache", "90 € pro Stunde"].includes(data.settings.verlaengerung)) data.settings.verlaengerung = d.settings.verlaengerung;
    data.katalogVersion = 2;
  }
  if ((data.katalogVersion || 1) < 3) { // nach dem ersten Erstgespräch: Basis 18–2 Uhr ab 1.250 €, Verlängerung 90 €
    const b = data.settings.katalog.find(k => k.id === "paket-basis");
    if (b) { if (b.preis === 1200) b.preis = 1250; b.inhalt = (b.inhalt || []).map(x => x === "Spielzeit 18 bis 1 Uhr" ? "Spielzeit 18 bis 2 Uhr" : x); }
    const vl = data.settings.katalog.find(k => k.id === "verlaengerung"); if (vl && (vl.preis == null || vl.preis === 100)) vl.preis = 90;
    if (["100 € pro Stunde", "nach Absprache", ""].includes(data.settings.verlaengerung || "")) data.settings.verlaengerung = "90 € pro Stunde";
    data.katalogVersion = 3;
  }
  if ((data.katalogVersion || 1) < 4) { // Premium: Moving Heads auf Towern
    const pr = data.settings.katalog.find(k => k.id === "paket-premium");
    if (pr) pr.inhalt = (pr.inhalt || []).map(x => x === "Bewegte Lichteffekte wie im Club (Moving Heads)" ? "Bewegte Lichteffekte wie im Club: Moving Heads auf Towern" : x);
    data.katalogVersion = 4;
  }
  { const ev = data.vorlagen?.emailVertrag, alt = "Bitte schick mir den Vertrag unterschrieben zurück (Foto oder Scan reicht).";
    if (ev?.text?.includes(alt)) ev.text = ev.text.replace(alt, d.vorlagen.emailVertrag.text.match(/Unterschreiben geht[\s\S]*?natürlich auch\./)[0]); }
  if (data.settings.restFaelligTageVorher != null) { delete data.settings.restFaelligTageVorher; data.settings.restFaelligTageNach = 1; } // Rest jetzt 1 Tag nach dem Event
  if (!data.settings.gueltig30) { if (data.settings.angebotGueltigTage == null || data.settings.angebotGueltigTage === 14) data.settings.angebotGueltigTage = 30; data.settings.gueltig30 = true; } // Hendrix: Angebote 30 Tage gültig
  if (!data.settings.paketOffenMigriert) { // früher wurde Basis automatisch gesetzt
    for (const e of data.events || []) if (e.paket === "basis" && e.status === "Anfrage" && !e.vertrag?.gesendet && !e.einzelpreis) {
      e.paket = ""; e.positionen = (e.positionen || []).filter(p => p.kid !== "paket-basis" && !p.kombi); }
    data.settings.paketOffenMigriert = true;
  }
  if ((data.vertragVersion || 1) < d.vertragVersion) { // neuer Mustervertrag, alter bleibt als Sicherung
    if (data.vorlagen.vertrag && data.vorlagen.vertrag !== d.vorlagen.vertrag) data.vorlagen.vertragAlt = data.vorlagen.vertrag;
    data.vorlagen.vertrag = d.vorlagen.vertrag; data.vertragVersion = d.vertragVersion;
  }
  DB = data;
  await save(true);
}
let saveTimer = null;
// Sichtbare Speicher-Anzeige oben rechts
function saveState(t, cls = "") { const el = document.getElementById("saveState"); if (el) { el.textContent = t; el.className = cls; } }
const uhr = () => new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
function save(now) {
  clearTimeout(saveTimer);
  saveState("Speichert …", "busy");
  const run = () => { saveTimer = null; return fetch("/api/db", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(DB) })
    .then(r => { if (!r.ok) throw new Error(); return r.json(); })
    .then(r => { saveState("✓ Gespeichert · " + uhr() + " Uhr", "ok"); if (r.rev) { const merged = r.rev > (DB.rev || 0) + 1; DB.rev = r.rev; if (merged) refreshFromServer(); } })
    .catch(() => { saveState("⚠︎ Nicht gespeichert – läuft das Dashboard noch?", "err"); toast("Speichern fehlgeschlagen – läuft der Server noch?"); }); };
  if (now) return run();
  saveTimer = setTimeout(run, 300);
}

// Neue Anfragen aus dem Hintergrund-Abruf übernehmen, ohne laufende Eingaben zu stören
async function refreshFromServer(force) {
  if (saveTimer) return;
  const a = document.activeElement;
  if (!force && a && ["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName)) return;
  const before = DB.events.length;
  const data = await fetch("/api/db").then(r => r.json());
  if (!data.settings) return;
  DB = data;
  if (DB.events.length > before) toast(`🎉 ${DB.events.length - before} neue Anfrage(n) aus Hotmail`);
  if (!$("#modal").classList.contains("hidden")) return;
  route();
}
setInterval(async () => {
  if (!DB) return;
  const r = await fetch("/api/rev").then(r => r.json()).catch(() => null);
  if (r && r.rev > (DB.rev || 0)) refreshFromServer();
}, 20000);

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
function restFaellig(ev) { return ev.datum ? addDays(ev.datum, Number(DB.settings.restFaelligTageNach ?? 1)) : ""; }
const restText = () => `der Restbetrag inklusive eventueller Verlängerungsstunden ${Number(DB.settings.restFaelligTageNach ?? 1) === 1 ? "einen Tag" : (DB.settings.restFaelligTageNach || 1) + " Tage"} nach der Veranstaltung per Überweisung`;
function offenerBetrag(ev) {
  if (!["Vertrag", "Gebucht", "Erledigt"].includes(ev.status)) return 0;
  let o = 0; const s = summe(ev), a = anzahlungBetrag(ev);
  if (!ev.zahlung.anzahlung) o += a;
  if (!ev.zahlung.rest) o += s - a;
  return o;
}

/* ---------- Platzhalter ---------- */
// Preis je Verlängerungsstunde: eigener Wert im Angebot, sonst Standard aus den Einstellungen
function verlSatz(ev) {
  if (ev?.verlaengerung != null && ev.verlaengerung !== "") return Number(ev.verlaengerung);
  return parseFloat(String(DB.settings.verlaengerung).replace(",", "."));
}
const verlZeile = ev => ev?.leistungen?.dj && !isNaN(verlSatz(ev)) ? `<p>Jede weitere Stunde vor oder nach der Spielzeit: <strong>${eur(verlSatz(ev))}</strong>.</p>` : "";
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
    "leistungen": (ev?.positionen || []).map(p => `- ${p.text}${Number(p.menge) > 1 ? ` (${p.menge}×)` : ""}${p.beschreibung?.length ? ": " + p.beschreibung.join(", ") : ""}`).join("\n") || "- DJ-Leistung inkl. Ton- und Lichttechnik",
    "absprachen.text": absprachen(ev).map(x => "- " + x).join("\n"), "_absprachen": absprachen(ev).length > 0,
    "summe": eur(summe(ev || {})), "anzahlung": eur(anzahlungBetrag(ev || {})), "anzahlung.faellig": fmtDate(anzahlungFaellig(ev || {})),
    "rest": eur(summe(ev || {}) - anzahlungBetrag(ev || {})), "rest.faellig": ev?.datum ? fmtDate(restFaellig(ev)) : "einen Tag nach der Veranstaltung",
    "verlaengerung": DB.settings.verlaengerung, "verlaengerung.satz": (() => { const n = verlSatz(ev); return isNaN(n) ? "gesondert vereinbart" : `mit ${eur(n)} je angefangener Stunde berechnet`; })(),
    "firma.inhaber.klammer": f.inhaber ? ` (Inh. ${f.inhaber})` : "", "event.ansprechpartner": ev?.hochzeit?.ansprechpartner || "wird im Vorgespräch festgelegt", "angebot.nr": ev?.angebot?.nr || "(noch ohne Nummer)", "angebot.gueltig": fmtDate(addDays(ev?.angebot?.datum, DB.settings.angebotGueltigTage)),
    "ust.hinweis": DB.settings.kleinunternehmer ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet." : "",
    "fotobox.text": fbText, "heute": fmtDate(todayISO()), "_fotobox": fb !== "nein", "_hochzeit": ev?.typ === "Hochzeit"
  };
}
// Wichtige Antworten aus dem Vorgespräch, die in den Vertrag gehören
function absprachen(ev) {
  const v = ev?.vorgespraech || {};
  return [["farben", "Farben der Ambientebeleuchtung"], ["sekt", "Sektempfang"], ["mikro", "Reden und Mikrofon"], ["laerm", "Lautstärke und Sperrzeit"],
    ["nebel", "Nebel/Hazer"], ["verpflegung", "Verpflegung DJ"], ["fotos", "Fotos/Videos für Website und Social Media"]]
    .filter(([k]) => String(v[k] || "").trim()).map(([k, l]) => `${l}: ${String(v[k]).trim().replace(/\n+/g, "; ")}`)
    .concat(v.sektJa === "Ja" && !String(v.sekt || "").trim() ? [`Sektempfang: ja${v.sektZeit ? ", ab " + v.sektZeit + " Uhr" : ""}`] : []);
}
function fill(tpl, ev) {
  const v = vars(ev);
  tpl = tpl.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, k, inner) => v["_" + k] ? inner : "");
  return tpl.replace(/\{\{([\w.]+)\}\}/g, (m, k) => k in v ? (v[k] ?? "") : m);
}

/* ---------- Router ---------- */
const routes = { dashboard, postfach, events: eventsPage, event: eventPage, kalender, angebote, vertraege, fotobox, rechnungen, vorlagen, einstellungen, hilfe };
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
    const nf = e.vorgespraech?.nachfassen;
    if (["Anfrage", "Angebot"].includes(e.status) && nf && daysUntil(nf) <= 0) todos.push([e, "Nachfassen (wie im Erstgespräch vereinbart)"]);
    else if (e.status === "Angebot" && e.angebot.datum && daysUntil(addDays(e.angebot.datum, 5)) <= 0) todos.push([e, "Beim Angebot nachfragen"]);
    if (["Vertrag", "Gebucht"].includes(e.status) && !e.zahlung.anzahlung && summe(e) > 0) todos.push([e, `Anzahlung ${eur(anzahlungBetrag(e))} offen`]);
    if (e.status === "Gebucht" && e.datum && daysUntil(e.datum) <= 7 && daysUntil(e.datum) >= 0) todos.push([e, "Erinnerung an den Kunden schicken"]);
    if (e.status === "Gebucht" && e.datum && daysUntil(e.datum) < 0) todos.push([e, "Event als erledigt markieren und Rechnung prüfen"]);
  }
  const hour = new Date().getHours();
  app.innerHTML = `
  <div class="head"><div><h1>${hour < 11 ? "Guten Morgen" : hour < 18 ? "Hallo" : "Guten Abend"}, ${esc(DB.settings.firma.name)} 👋</h1>
  <p class="sub">${fmtLong(todayISO())}</p></div>
  <div class="row"><button class="btn" id="aiBtn">✨ E-Mail-Anfrage einfügen</button><button class="btn" id="callBtn">📞 Erstgespräch</button><button class="btn primary" id="newBtn">+ Neue Anfrage</button></div></div>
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
  aiBanner();
  updateBanner();
  fensterTipp();
  if (!DB.settings.hilfeAus) {
    $(".grid.g2", app).insertAdjacentHTML("afterend", `<div class="card" style="margin-top:16px" id="howto"><div class="head"><h2 style="margin:0">So läuft eine Anfrage</h2><a href="#" class="small" id="howtoX">Ausblenden</a></div>${ablaufSchritte()}
    <p class="small muted" style="margin:10px 0 0">Du musst dir nichts merken: In jeder Anfrage zeigt dir oben der Kasten „Nächster Schritt“, was als Nächstes dran ist. Mehr unter <a href="#/hilfe">Hilfe</a>.</p></div>`);
    $("#howtoX").onclick = e => { e.preventDefault(); DB.settings.hilfeAus = true; save(); $("#howto").remove(); };
  }
  $$(".kpi", app).forEach(k => k.onclick = () => go(k.dataset.h));
  $$("[data-id]", app).forEach(k => k.onclick = () => go("#/event/" + k.dataset.id));
  $("#newBtn").onclick = () => { const e = newEvent(); DB.events.push(e); save(); go("#/event/" + e.id); };
  $("#aiBtn").onclick = aiImport;
  $("#callBtn") && ($("#callBtn").onclick = erstgespraech);
}
/* ---------- Eigenes Fenster (Web-App im Dock) ---------- */
const imEigenenFenster = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function fensterTipp() {
  if (imEigenenFenster() || DB.settings.fensterTippAus) return;
  const box = $(".grid.g4", app); if (!box || $("#winTip")) return;
  const safari = /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
  box.insertAdjacentHTML("beforebegin", `<div class="info" id="winTip" style="margin-bottom:16px">🪟 <strong>Dashboard als eigenes Programm statt Browser-Tab:</strong>
  ${safari ? "In Safari oben im Menü <strong>Ablage → „Zum Dock hinzufügen …“</strong> wählen und auf <strong>Hinzufügen</strong> klicken."
    : "Öffne <strong>http://127.0.0.1:8787</strong> einmal in <strong>Safari</strong> und wähle dort im Menü <strong>Ablage → „Zum Dock hinzufügen …“</strong>."}
  Danach öffnet sich das Dashboard im eigenen Fenster mit eigenem Symbol im Dock, und „DJ Dashboard“ auf dem Schreibtisch öffnet automatisch dieses Fenster. <a href="#" id="winTipX">Ausblenden</a></div>`);
  $("#winTipX").onclick = e => { e.preventDefault(); DB.settings.fensterTippAus = true; save(); $("#winTip").remove(); };
}

/* ---------- Updates von GitHub ---------- */
async function updateCheck(force) {
  if (!force && window._upd && Date.now() - window._upd.t < 6 * 3600e3) return window._upd.r;
  const r = await fetch("/api/update/check", { method: "POST" }).then(r => r.json()).catch(e => ({ error: e.message }));
  window._upd = { t: Date.now(), r }; return r;
}
async function updateInstall(btn) {
  if (btn) { btn.disabled = true; btn.textContent = "Lade Update …"; }
  const r = await fetch("/api/update/install", { method: "POST" }).then(r => r.json()).catch(e => ({ error: e.message }));
  if (r.error) { toast(r.error); if (btn) { btn.disabled = false; btn.textContent = "⬇︎ Update holen"; } return; }
  toast(`Update installiert, Dashboard startet neu …`);
  await new Promise(res => setTimeout(res, 2500));
  for (let i = 0; i < 40; i++) { try { if ((await fetch("/api/rev")).ok) break; } catch {} await new Promise(res => setTimeout(res, 500)); }
  window._upd = null; location.reload();
}
const changesHTML = r => r.changes?.length ? `<ul class="small" style="margin:6px 0 0">${r.changes.map(c => `<li>${esc(c)}</li>`).join("")}</ul>` : "";
const versionText = r => r?.version ? `Version ${esc(r.version)}${r.versionDatum ? " · " + fmtDate(r.versionDatum) : ""}` : "Version unbekannt";
// Immer sichtbar unten in der Seitenleiste: Version und Update-Knopf
async function sideUpdate(force) {
  const box = $("#sideUpd"); if (!box) return;
  const r = await updateCheck(force);
  box.innerHTML = r?.error ? `<div style="margin-bottom:6px">⚠︎ Updates: <a href="#/einstellungen">Schlüssel eintragen</a></div>` : r?.available ? `<button class="btn small primary" id="sideUpdGo" style="width:100%;margin-bottom:8px">⬇︎ Update holen</button>`
    : `<div style="margin-bottom:6px">${versionText(r)}<br><a href="#" id="sideUpdChk">Nach Updates suchen</a></div>`;
  $("#sideUpdGo") && ($("#sideUpdGo").onclick = e => updateInstall(e.target));
  $("#sideUpdChk") && ($("#sideUpdChk").onclick = async e => { e.preventDefault(); e.target.textContent = "prüfe …"; await sideUpdate(true); if (!window._upd?.r?.available) toast(window._upd?.r?.error || "Du hast die neueste Version ✅"); });
}
async function updateBanner() {
  const r = await updateCheck(false);
  const box = $(".grid.g4", app); if (!r?.available || !box || $("#updBan")) return;
  box.insertAdjacentHTML("beforebegin", `<div class="info" id="updBan" style="margin-bottom:16px">✨ Es gibt eine neue Version des Dashboards. <button class="btn small primary" id="updBanGo">Update holen</button> <a href="#/einstellungen" class="small">Was ist neu?</a></div>`);
  $("#updBanGo").onclick = e => updateInstall(e.target);
}
async function setupUpdates() {
  const show = r => {
    const info = $("#updInfo"); if (!info) return;
    $("#updGo").classList.toggle("hidden", !r.available || !!r.error);
    info.innerHTML = r.error ? `<span class="note" style="display:block">${esc(r.error)}</span>`
      : r.available ? `<strong>Neue Version ${esc(r.neueVersion || "")} verfügbar</strong>${r.date ? " (Stand " + fmtDate(r.date.slice(0, 10)) + ")" : ""}. Du hast ${versionText(r)}. Deine Daten bleiben beim Update erhalten.${changesHTML(r)}`
      : `Du hast die neueste Version: ${versionText(r)} ✅`;
  };
  show(await updateCheck(false));
  $("#updCheck").onclick = async () => { $("#updInfo").textContent = "Prüfe …"; show(await updateCheck(true)); };
  $("#updGo").onclick = e => updateInstall(e.target);
  $("#ghTokSave").onclick = async () => { await fetch("/api/update/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: $("#ghTok").value }) }); $("#ghTok").value = ""; toast("Schlüssel gespeichert"); show(await updateCheck(true)); sideUpdate(false); };
}

// Hinweis, solange die lokale KI noch eingerichtet wird
async function aiBanner(target) {
  const st = await fetch("/api/ollama/setup").then(r => r.json()).catch(() => null);
  if (!st || st.status === "bereit") return;
  const box = target || $(".grid.g4", app); if (!box || $("#aiBan")) return;
  const html = st.status === "laedt" ? `🤖 Die KI wird eingerichtet: ${st.percent} % heruntergeladen. Das passiert nur einmal, du kannst nebenbei schon arbeiten.<div style="height:6px;background:#fff;border-radius:4px;margin-top:6px"><div style="height:6px;width:${st.percent}%;background:var(--accent);border-radius:4px"></div></div>`
    : st.status === "fehlt" ? `🤖 Für die KI-Knöpfe fehlt noch Ollama. Lade es kostenlos von <a href="https://ollama.com/download" target="_blank">ollama.com</a>, öffne es einmal und klick dann <a href="#" id="aiRetry">hier</a>.`
    : st.status === "fehler" ? `🤖 ${esc(st.message)} <a href="#" id="aiRetry">Erneut versuchen</a>`
    : `🤖 Die KI wird vorbereitet …`;
  box.insertAdjacentHTML("beforebegin", `<div class="info" id="aiBan" style="margin-bottom:16px">${html}</div>`);
  $("#aiRetry") && ($("#aiRetry").onclick = async e => { e.preventDefault(); await fetch("/api/ollama/setup", { method: "POST" }); $("#aiBan").remove(); setTimeout(() => aiBanner(target), 1500); });
  if (["laedt", "startet", "unbekannt"].includes(st.status)) setTimeout(() => { $("#aiBan")?.remove(); if (location.hash.includes("dashboard") || !location.hash || target) aiBanner(target); }, 4000);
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
  <div class="row"><label class="btn">⤓ Termine importieren<input type="file" id="termImp" accept=".json" class="hidden"></label><button class="btn" id="aiBtn">✨ E-Mail-Anfrage einfügen</button><button class="btn" id="callBtn">📞 Erstgespräch</button><button class="btn primary" id="newBtn">+ Neue Anfrage</button></div></div>
  <div class="row" style="margin-bottom:14px"><div class="pipeline">${["alle", ...STATUS].map(s => `<button class="${s === filter ? "on" : ""}" data-s="${s}">${s === "alle" ? "Alle" : STATUS_LABEL[s]} (${s === "alle" ? DB.events.length : DB.events.filter(e => e.status === s).length})</button>`).join("")}</div>
  <input id="q" placeholder="Suchen: Name, Ort …" style="max-width:260px;margin-left:auto" value="${esc(window._q || "")}"></div>
  <div class="card" style="padding:6px 10px">${list.length ? `<table><tr><th>Datum</th><th>Kunde</th><th>Art</th><th>Ort</th><th>Betrag</th><th>Status</th></tr>
  ${list.map(e => `<tr class="click" data-id="${e.id}"><td>${fmtDate(e.datum)}</td><td><strong>${esc(kundeName(e))}</strong>${e.neu ? ' <span class="badge b-Anfrage">neu</span>' : ""}<div class="small muted">${esc(e.kunde.telefon || e.kunde.email || "")}</div></td><td>${esc(e.typ)}${e.leistungen.fotobox !== "nein" ? " 📸" : ""}</td><td>${esc(e.location || "–")}</td><td>${summe(e) ? eur(summe(e)) : "–"}</td><td>${badge(e.status)}</td></tr>`).join("")}</table>` : `<div class="empty">Keine Einträge</div>`}</div>`;
  $$(".pipeline button", app).forEach(b => b.onclick = () => go("#/events/" + b.dataset.s));
  $$("tr[data-id]", app).forEach(r => r.onclick = () => go("#/event/" + r.dataset.id));
  $("#termImp").onchange = e => termineImportieren(e.target.files[0]);
  $("#q").oninput = e => { window._q = e.target.value; clearTimeout(window._qt); window._qt = setTimeout(() => { eventsPage(filter); $("#q").focus(); $("#q").setSelectionRange(99, 99); }, 250); };
  $("#newBtn").onclick = () => { const e = newEvent(); DB.events.push(e); save(); go("#/event/" + e.id); };
  $("#aiBtn").onclick = aiImport;
  $("#callBtn") && ($("#callBtn").onclick = erstgespraech);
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
  if (ev.neu) { delete ev.neu; save(); }
  const tabs = [["details", "① Kunde & Event"], ["vorgespraech", "② Vorgespräch"], ["angebot", "③ Angebot"], ["vertrag", "④ Vertrag"], ["nachrichten", "⑤ WhatsApp & E-Mail"], ["rechnung", "⑥ Zahlung & Rechnung"]];
  app.innerHTML = `<div class="head"><div><a href="#/events" class="small">‹ Alle Anfragen</a><h1>${esc(ev.typ)}: ${esc(kundeName(ev))}</h1>
  <p class="sub">${ev.datum ? fmtLong(ev.datum) : "Datum noch offen"}${ev.location ? " · " + esc(ev.location) : ""}</p></div>
  <div class="row"><button class="btn danger small" id="delBtn">Löschen</button></div></div>
  <div class="pipeline">${STATUS.map(s => `<button class="${ev.status === s ? "on" : ""}" data-s="${s}">${STATUS_LABEL[s]}</button>`).join("")}</div>
  ${naechsterSchritt(ev)}
  <div class="tabs">${tabs.map(([k, l]) => `<a href="#/event/${ev.id}/${k}" class="${k === tab ? "active" : ""}">${l}</a>`).join("")}</div>
  <div id="tab"></div>`;
  $$(".pipeline button", app).forEach(b => b.onclick = () => { setStatus(ev, b.dataset.s); eventPage(id, tab); });
  $("#delBtn").onclick = () => { if (confirm("Diesen Eintrag wirklich löschen?")) { DB.events = DB.events.filter(e => e !== ev); save(); go("#/events"); } };
  ({ details: tabDetails, vorgespraech: tabVorgespraech, hochzeit: tabHochzeit, angebot: tabAngebot, vertrag: tabVertrag, nachrichten: tabNachrichten, rechnung: tabRechnung }[tab] || tabDetails)(ev, $("#tab"));
}
function naechsterSchritt(ev) {
  const L = (txt, tab, btn) => `<div class="card" style="margin:10px 0 0;border-color:var(--accent);background:var(--accent-soft);display:flex;justify-content:space-between;align-items:center;gap:12px"><div><div class="small muted">Nächster Schritt</div><strong>${txt}</strong></div><a class="btn primary" href="#/event/${ev.id}/${tab}">${btn} ›</a></div>`;
  const offenPreis = ev.positionen.some(p => p.preis == null || p.preis === "");
  if (ev.status === "Abgesagt") return "";
  if (ev.status === "Anfrage") {
    if (!ev.kunde.vorname || !ev.datum) return L("Name und Datum eintragen", "details", "Details");
    if (!ev.antwort?.text && !ev.angebot.nr) return L("Kurz antworten: persönliche Nachricht verschicken", "nachrichten", "Nachricht");
    if (offenPreis || !summe(ev)) return L("Preise im Angebot ergänzen", "angebot", "Angebot");
    return L("Angebot als PDF erstellen und per E-Mail senden", "angebot", "Angebot");
  }
  if (ev.status === "Angebot") return L(fehlendeAngaben(ev).length ? `Für den Vertrag fehlen noch: ${fehlendeAngaben(ev).join(", ")}` : "Kunde hat zugesagt? Dann Vertrag senden", fehlendeAngaben(ev).length ? "details" : "vertrag", fehlendeAngaben(ev).length ? "Ergänzen" : "Vertrag");
  if (ev.status === "Vertrag") return L("Unterschriebenen Vertrag abhaken, sobald er zurück ist", "vertrag", "Vertrag");
  if (ev.status === "Gebucht") {
    if (!ev.zahlung.anzahlung) return L(`Anzahlung ${eur(anzahlungBetrag(ev))} bis ${fmtDate(anzahlungFaellig(ev))} abhaken`, "rechnung", "Zahlung");
    if (ev.datum && daysUntil(ev.datum) >= 0 && daysUntil(ev.datum) <= 10) return L("Erinnerung an den Kunden schicken", "nachrichten", "Nachricht");
    if (ev.datum && daysUntil(ev.datum) < 0 && !ev.zahlung.meinbuero) return L("Rechnung in MeinBüro erstellen", "rechnung", "Rechnung");
    if (ev.datum && daysUntil(ev.datum) < 0) return L("Danke-Nachricht schicken und als erledigt markieren", "nachrichten", "Nachricht");
    if (!ev.vorgespraech?.datum && ev.typ !== "Fotobox-Vermietung") return L("Vorgespräch führen (Leitfaden zum Durchklicken)", "vorgespraech", "Leitfaden");
    return "";
  }
  return "";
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
  ${ev.leistungen.dj ? paketWahl(ev) : ""}
  <label>Fotobox</label><select data-p="leistungen.fotobox">${Object.entries(FOTOBOX).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
  <label class="check"><input type="checkbox" data-p="leistungen.requisiten"> Requisiten und Hintergründe (+30 €)</label>
  <label class="check"><input type="checkbox" data-p="leistungen.layout"> Individuelles Drucklayout</label>
  <p class="small muted">Die Preise kommen im Reiter „Angebot“ aus deiner Preisliste.</p></div>
  <div class="card"><h2>Notizen</h2>${area("notizen", "Eigene Notizen (erscheinen auch im Kalender)", 6)}
  <h3>Verlauf</h3>${ev.verlauf.slice().reverse().map(v => `<div class="small"><span class="muted">${fmtDate(v.datum)}</span> · ${esc(v.text)}</div>`).join("")}</div></div>`;
  bindFields(el, ev, f => {
    if (f.dataset.p.startsWith("leistungen.") || f.dataset.p === "typ" || f.dataset.p === "paket") syncLeistungen(ev);
    if (["typ", "paket", "leistungen.dj", "leistungen.fotobox"].includes(f.dataset.p)) eventPage(ev.id, "details");
  });
  locationSuche(el, ev);
}

function paketWahl(ev) {
  const p = PAKETE().find(k => k.id === "paket-" + ev.paket);
  return `<label>Gebuchtes Paket <span class="muted">(erst wählen, wenn der Kunde zugesagt hat)</span></label><select data-p="paket"><option value="">Noch offen: alle 3 Pakete anbieten</option>${PAKETE().map(k => `<option value="${k.id.slice(6)}">${esc(k.name.replace("DJ-Paket ", ""))} · ab ${eur(k.preis)}</option>`).join("")}</select>
  ${p?.inhalt?.length ? `<ul class="small muted" style="margin:6px 0 0;padding-left:18px">${p.inhalt.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
  ${istKombi(ev) ? `<div class="info small" style="margin-top:8px">🎁 Kombi-Vorteil aktiv: Requisiten, Hintergründe und Drucklayout sind gratis.</div>` : ev.paket ? `<p class="small muted">Mit Fotobox dazu: Requisiten, Hintergründe und Drucklayout gratis.</p>` : ""}`;
}
/* --- Location-Suche: bekannte Locations + OpenStreetMap --- */
function bekannteLocations() {
  const m = new Map();
  for (const e of DB.events) if (e.location) { const k = e.location.trim().toLowerCase(); if (!m.has(k) || (!m.get(k).adresse && e.locationAdresse)) m.set(k, { name: e.location.trim(), adresse: e.locationAdresse || "", art: "schon gespielt" }); }
  return [...m.values()];
}
function locationSuche(root, ev) {
  $$('input[data-p="location"]', root).forEach(inp => {
    if (inp.dataset.ls) return; inp.dataset.ls = "1"; inp.setAttribute("autocomplete", "off");
    inp.placeholder ||= "Name eintippen, z. B. Schloss Wolfsburg";
    const wrap = inp.parentElement; wrap.style.position = "relative";
    const box = document.createElement("div"); box.className = "ls-box hidden"; wrap.appendChild(box);
    let timer, items = [];
    const pick = it => {
      ev.location = it.name; if (it.adresse) ev.locationAdresse = it.adresse; save();
      $$('input[data-p="location"]', app).forEach(x => x.value = ev.location);
      $$('input[data-p="locationAdresse"]', app).forEach(x => x.value = ev.locationAdresse || "");
      box.classList.add("hidden"); toast(it.adresse ? "Adresse übernommen" : "Location übernommen");
    };
    const show = (list, loading) => {
      items = list;
      box.innerHTML = list.map((it, i) => `<div class="ls-it" data-i="${i}"><strong>${esc(it.name)}</strong>${it.art === "schon gespielt" ? ' <span class="badge-empf">schon gespielt</span>' : ""}<div class="small muted">${esc(it.adresse || "ohne Adresse")}</div></div>`).join("")
        + (loading ? `<div class="ls-it small muted">Suche auf der Karte …</div>` : "")
        + (!list.length && !loading ? `<div class="ls-it small muted">Nichts gefunden. Adresse bitte von Hand eintragen.</div>` : "");
      box.classList.toggle("hidden", !list.length && !loading && inp.value.trim().length < 3);
      $$(".ls-it[data-i]", box).forEach(d => d.onmousedown = e => { e.preventDefault(); pick(items[d.dataset.i]); });
    };
    inp.addEventListener("input", () => {
      clearTimeout(timer);
      const q = inp.value.trim(); if (q.length < 3) { box.classList.add("hidden"); return; }
      const lokal = bekannteLocations().filter(l => l.name.toLowerCase().includes(q.toLowerCase()) && l.name.toLowerCase() !== q.toLowerCase()).slice(0, 3);
      show(lokal, true);
      timer = setTimeout(async () => {
        const r = await fetch("/api/location?q=" + encodeURIComponent(q)).then(r => r.json()).catch(() => ({ results: [] }));
        if (inp.value.trim() !== q) return;
        const keys = new Set(lokal.map(l => l.name.toLowerCase()));
        show([...lokal, ...(r.results || []).filter(x => !keys.has(x.name.toLowerCase()))].slice(0, 8), false);
      }, 450);
    });
    inp.addEventListener("blur", () => setTimeout(() => box.classList.add("hidden"), 150));
  });
  $$('input[data-p="locationAdresse"]', root).forEach(inp => {
    if (inp.dataset.map) return; inp.dataset.map = "1";
    const a = document.createElement("a"); a.className = "small"; a.target = "_blank"; a.textContent = "🗺 In Karten prüfen";
    const upd = () => { const q = [ev.location, ev.locationAdresse].filter(Boolean).join(", "); a.href = "https://maps.apple.com/?q=" + encodeURIComponent(q); a.style.display = q ? "" : "none"; };
    upd(); inp.addEventListener("input", upd); inp.parentElement.appendChild(a);
  });
}
/* --- Vorgespräch: Leitfaden zum Durchklicken --- */
function erstgespraech() { const e = newEvent({ quelle: "Telefon" }); e.verlauf = [{ datum: todayISO(), text: "Erstgespräch am Telefon" }]; DB.events.push(e); save(); go("#/event/" + e.id + "/vorgespraech"); }
// f: [Pfad im Event, Frage, Feldart, Hinweis, nur für Typen]
const LEITFADEN = [
  { id: "rahmen", t: "1. Kennenlernen & Rahmen", intro: "Locker starten: gratulieren, kurz vorstellen (wer du bist, wie lange du auflegst), dann zuhören. Wer im ersten Gespräch mehr fragt als erzählt, wirkt kompetent.", f: [
    ["kunde.vorname", "Vorname"], ["kunde.nachname", "Nachname"], ["kunde.telefon", "Telefon / WhatsApp", "tel"], ["kunde.email", "E-Mail", "email"],
    ["vorgespraech.quelle", "Wie seid ihr auf mich gekommen?", "text", "", null, "Zeigt dir, welche Werbung wirkt. Bei Empfehlung: kurz nachfragen, wer es war, und dich später bedanken."],
    ["typ", "Was wird gefeiert?", "typ"], ["hochzeit.partner1", "Partner/in 1", "text", "", ["Hochzeit"]], ["hochzeit.partner2", "Partner/in 2", "text", "", ["Hochzeit"]], ["datum", "Datum", "date", "", null, "Datum ganz früh klären und sagen, ob es frei ist. Beliebte Samstage sind schnell weg, das schafft ehrlich Verbindlichkeit."],
    ["vorgespraech.vision", "Euer perfekter Abend: Was muss passieren, damit ihr am Ende sagt „genau so“?", "area", "", null, "Die wichtigste Frage. Die Antwort zeigt, was ihnen wirklich wichtig ist (volle Tanzfläche, entspannte Stimmung, bestimmte Momente). Greif sie später im Angebot und beim Paket wieder auf."],
    ["beginn", "Spielzeit von", "time"], ["ende", "Spielzeit bis", "time", "", null, "Nach Sperrstunde der Location fragen. Erklären: Verlängerung vor oder nach der Spielzeit ist jederzeit möglich, 90 € pro Stunde."],
    ["personen", "Wie viele Gäste?", "number", "", null, "Wichtig für Technik und Fläche: ab ca. 100 Gästen braucht es mehr Leistung und Licht für die Tanzfläche."],
    ["vorgespraech.gaeste", "Wer feiert mit? (Alter, Familie/Freunde, Tanzfreude, Kinder)", "area", "", null, "Erklär, warum du fragst: Die Mischung der Gäste bestimmt die Musik. Ein guter DJ holt Oma und die Freunde gleichzeitig auf die Fläche."],
    ["vorgespraech.sprachen", "Gäste aus anderen Ländern oder mit anderer Musikkultur?", "text", "", null, "Ein, zwei Songs aus der Heimat der Familie sorgen oft für die emotionalsten Momente des Abends."]] },
  { id: "location", t: "2. Location & Technik", intro: "Hier zeigst du Erfahrung: Je mehr du über die Location weißt oder fragst, desto sicherer fühlen sich die beiden.", f: [
    ["location", "Location", "text", "", null, "Kennst du die Location? Dann erzähl kurz davon (wo du aufbaust, was dort gut funktioniert). Das schafft sofort Vertrauen."], ["locationAdresse", "Adresse der Location"],
    ["vorgespraech.locKontakt", "Ansprechpartner der Location (Name, Telefon)", "text", "", null, "Sag, dass du dich direkt mit der Location abstimmst. Das nimmt dem Paar Arbeit ab."],
    ["vorgespraech.aufbau", "Aufbau: ab wann Zugang? Treppen/Aufzug, Parken, Ladezone", "area", "", null, "Du baust fertig auf, bevor die Gäste kommen. Unsichtbar und ohne Stress fürs Paar."],
    ["vorgespraech.platz", "Wo stehen DJ und Tanzfläche? Strom in der Nähe?", "area", "", null, "Tipp fürs Paar: DJ und Tanzfläche nah zusammen und nicht hinter den Tischen, sonst bleibt die Fläche leer."],
    ["vorgespraech.laerm", "Lautstärkebegrenzung, Sperrstunde, Außenbereich?", "text", "", null, "Bei Limitern hilft gute Technik: sauberer Klang statt lauter Klang. Ein Argument für Profi-Equipment."],
    ["vorgespraech.nebel", "Nebel/Hazer erlaubt? Rauchmelder?", "text", "Wichtig für Moving Heads (Premium)", null, "Ohne Hazer sieht man die Lichtstrahlen kaum. Vorher klären, sonst gibt es Ärger mit der Brandmeldeanlage."],
    ["vorgespraech.wetter", "Teile draußen? Plan B bei Regen?", "text", "", null, "Für Sektempfang oder Trauung draußen: Strom, Regenschutz für die Technik und Plan B klären."]] },
  { id: "paket", t: "3. Paket & Extras", intro: "Erst nach Vision und Rahmen über Pakete sprechen. Dann kannst du das passende Paket mit ihren eigenen Wünschen begründen.", f: [
    ["vorgespraech.budget", "Habt ihr euch schon einen Rahmen für DJ und Musik überlegt?", "text", "", null, "Offen und ohne Druck fragen. So kannst du gleich das passende Paket zeigen, statt am Ende über den Preis zu diskutieren."],
    ["paket", "Welches Paket?", "paket", "", null, "Pakete von oben nach unten vorstellen (Premium zuerst), dann wirken Ambiente und Basis gut erreichbar. Immer erklären, was der Unterschied für ihren Abend bedeutet."],
    ["leistungen.fotobox", "Fotobox dazu?", "fotobox", "DJ-Paket + Fotobox: Requisiten, Hintergründe und Drucklayout gratis", null, "Kombi-Vorteil aktiv ansprechen: Die Fotobox ist der Liebling der Gäste und die Bilder bleiben als Erinnerung."],
    ["vorgespraech.farben", "Hochzeitsfarben für die Ambientebeleuchtung", "text", "Ambiente und Premium", ["Hochzeit"], "Raumlicht in ihren Farben verwandelt die Location komplett, vor allem abends. Auf Fotos sieht man den Unterschied sofort."],
    ["vorgespraech.sekt", "Sektempfang: wo, wann, welche Musik?", "area", "Ambiente: Box zum Selbst-Abspielen per Handy · Premium: 2 Std. DJ-Musik inklusive", ["Hochzeit"], "Musik vom ersten Moment an sorgt für Stimmung, wenn die Gäste ankommen. Stille beim Empfang wirkt schnell steif."],
    ["hochzeit.trauung", "Freie Trauung? (Ort, Uhrzeit, Musik zum Einzug/Auszug)", "area", "", ["Hochzeit"], "Bei freier Trauung vor Ort: Mikro für Redner, Einzugslied und Timing genau absprechen."],
    ["vorgespraech.mikro", "Reden und Mikrofon: wer spricht, wann?", "area", "", null, "Funkmikro ist dabei. Tipp: Reden vor dem Hauptgang oder zwischen den Gängen, dann ist es abends auf der Tanzfläche ruhig vom Programm."],
    ["vorgespraech.verlaengerung", "Verlängerung möglich/gewünscht?", "text", "Jede weitere Stunde vor oder nach der Spielzeit: 90 €"]] },
  { id: "ablauf", t: "4. Ablauf", intro: "Den Tag einmal gemeinsam durchgehen. Hier merken die beiden, dass du mitdenkst und den Abend steuerst.", f: [
    ["hochzeit.ablauf", "Tagesablauf (Empfang, Essen, Reden, Torte, Spiele, Mitternachtssnack …)", "area", "", null, "Erfahrung teilen: Die Party läuft am besten, wenn nach dem Essen direkt der Eröffnungstanz kommt und danach keine langen Pausen."],
    ["vorgespraech.einzug", "Einzug in den Saal: welches Lied?", "text", "", ["Hochzeit"]],
    ["hochzeit.eroeffnungstanz", "Eröffnungstanz (Titel, Uhrzeit, Länge/Schnitt)", "text", "", ["Hochzeit"], "Anbieten, den Song zu kürzen oder in einen Partysong übergehen zu lassen. So kommen sofort alle auf die Tanzfläche."],
    ["vorgespraech.programm", "Spiele, Überraschungen, Programmpunkte der Gäste", "area", "", null, "Programmpunkte der Gäste laufen über dich bzw. den Ansprechpartner, damit nichts den Abend ausbremst."],
    ["hochzeit.ansprechpartner", "Ansprechpartner am Tag (z. B. Trauzeuge) mit Telefon", "text", "", null, "Das Paar soll am Tag nichts organisieren müssen. Alle Fragen gehen an diese Person."],
    ["vorgespraech.dienstleister", "Fotograf, Videograf, Planer (Kontakte)", "area", "", null, "Du stimmst dich mit Fotograf und Videograf ab, damit beim Eröffnungstanz das Licht passt."]] },
  { id: "musik", t: "5. Musik", intro: "Hier kannst du am meisten zeigen, dass du kein Playlist-Abspieler bist.", f: [
    ["vorgespraech.richtungen", "Musikrichtungen und Jahrzehnte", "area", "", null, "Erklären: Wünsche sind die Richtung, auf der Tanzfläche reagierst du auf die Stimmung. Das ist der Unterschied zur Spotify-Playlist."],
    ["hochzeit.musikwuensche", "Lieblingssongs / Must-plays", "area", "", null, "Lieber 10 bis 20 echte Herzenssongs als 200 Titel. Gerne als Playlist schicken lassen."],
    ["hochzeit.nogos", "No-Gos (Songs, Genres)", "area", "", null, "No-Gos werden zu 100 % eingehalten, auch wenn Gäste danach fragen."],
    ["vorgespraech.essen", "Musik beim Essen (Stil, Lautstärke)"],
    ["vorgespraech.gastwuensche", "Musikwünsche der Gäste annehmen?", "select:Ja|Nein|Nach Absprache", "", null, "Viele Paare finden gut: Wünsche ja, aber nur, wenn sie zur Stimmung passen."],
    ["vorgespraech.letzter", "Letzter Song des Abends", "text", "", null, "Ein fester letzter Song ist ein schönes Ritual zum Abschluss."]] },
  { id: "orga", t: "6. Organisatorisches", f: [
    ["vorgespraech.verpflegung", "Verpflegung für den DJ (wann, wo?)", "text", "", null, "Am besten zeitgleich mit den Gästen essen, dann bist du danach sofort wieder an der Musik."],
    ["vorgespraech.fotos", "Darf ich Fotos/Videos für Website und Instagram nutzen?", "select:Ja|Nein|Nur ohne erkennbare Gesichter"],
    ["vorgespraech.dresscode", "Dresscode für den DJ?"], ["kunde.strasse", "Rechnungsadresse: Straße"], ["kunde.plz", "PLZ"], ["kunde.ort", "Ort"],
    ["vorgespraech.zahlung", "Anzahlung, Storno und Ablauf erklärt", "check", "", null, "Kurz und offen erklären: 30 % Anzahlung sichern den Termin, Rest bequem einen Tag nach der Feier, dann sind auch Verlängerungsstunden gleich mit drin. Klare Regeln schaffen Vertrauen."]] },
  { id: "abschluss", t: "7. Abschluss & nächster Schritt", intro: "Kein Gespräch ohne nächsten Schritt. Freundlich, aber konkret.", f: [
    ["vorgespraech.offeneFragen", "Habt ihr noch Fragen an mich?", "area", "", null, "Zum Schluss Raum für ihre Fragen lassen. Unsicherheiten jetzt klären, nicht per E-Mail."],
    ["vorgespraech.andere", "Habt ihr noch andere DJs angefragt?", "text", "", null, "Ohne Druck fragen. Dann kannst du ganz konkret sagen, was dich unterscheidet (siehe Argumente)."],
    ["vorgespraech.entscheidung", "Bis wann möchtet ihr euch entscheiden?", "date", "", null, "Anbieten, den Termin bis dahin unverbindlich freizuhalten."],
    ["vorgespraech.angebotPer", "Angebot schicken per", "select:E-Mail|WhatsApp|Beides", "", null, "Angebot am besten noch am selben Tag schicken, solange das Gespräch frisch ist."],
    ["vorgespraech.nachfassen", "Nachfassen am", "date", "", null, "Kurz melden, wenn bis dahin keine Antwort kommt. Das ist Service, kein Drängeln."]] }
];
function leitfadenFeld(ev, [p, l, typ = "text", hint = "", , tipp = ""]) {
  const h = (hint ? `<div class="small muted" style="margin-top:2px">${esc(hint)}</div>` : "") + (tipp ? `<div class="vg-tipp">💬 ${esc(tipp)}</div>` : "");
  if (typ === "area") return `<div><label>${esc(l)}</label><textarea data-p="${p}" rows="2"></textarea>${h}</div>`;
  if (typ === "check") return `<label class="check"><input type="checkbox" data-p="${p}"> ${esc(l)}</label>${h}`;
  if (typ === "paket") return `<div>${paketWahl(ev)}${h}</div>`;
  if (typ === "paketinfo") return `<div style="grid-column:1/-1"><label>${esc(l)}</label><div class="pk-info">${PAKETE().map(k => `<div><strong>${esc(k.name.replace("DJ-Paket ", ""))}</strong> <span class="muted">ab ${eur(k.preis)}</span><ul>${(k.inhalt || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}</div>${h}</div>`;
  if (typ === "typ") return `<div><label>${esc(l)}</label><select data-p="typ">${TYPEN.map(x => `<option>${x}</option>`).join("")}</select>${h}</div>`;
  if (typ === "fotobox") return `<div><label>${esc(l)}</label><select data-p="${p}">${Object.entries(FOTOBOX).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>${h}</div>`;
  if (typ.startsWith("select:")) return `<div><label>${esc(l)}</label><select data-p="${p}"><option value="">–</option>${typ.slice(7).split("|").map(o => `<option>${esc(o)}</option>`).join("")}</select>${h}</div>`;
  return `<div><label>${esc(l)}</label><input data-p="${p}" type="${typ}">${h}</div>`;
}
// Argumente für das Gespräch (Einstellungen → Argumente fürs Gespräch)
function stuetzen(id) {
  const a = DB.settings.argumente?.[id] || []; if (!a.length) return "";
  return `<details class="tip"${id === "paket" ? " open" : ""}><summary>💡 Argumente, warum sich ein Profi lohnt</summary><ul>${a.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>`;
}
const leitfadenFuer = ev => LEITFADEN.map(s => ({ ...s, f: s.f.filter(f => !f[4] || f[4].includes(ev.typ)) }));
// Das Wichtigste fürs Erstgespräch auf einen Blick; alles andere ist optional
const KURZ = [
  ["kunde.vorname", "Vorname"], ["kunde.nachname", "Nachname"], ["kunde.telefon", "Telefon / WhatsApp", "tel"], ["kunde.email", "E-Mail", "email"],
  ["typ", "Anlass", "typ"], ["datum", "Datum", "date"], ["location", "Location"], ["personen", "Gäste (ca.)", "number"], ["locationAdresse", "Adresse der Location"],
  ["beginn", "DJ-Start (Spielzeit von)", "time"], ["ende", "Spielzeit bis", "time", "Jede Stunde vor oder nach der Spielzeit: 90 €"],
  ["vorgespraech.sektJa", "Sektempfang?", "select:Ja|Nein|Noch offen"], ["vorgespraech.sektZeit", "Sektempfang ab", "time"],
  ["paket", "Pakete (kommen alle 3 ins Angebot)", "paketinfo"], ["leistungen.fotobox", "Fotobox gewünscht?", "fotobox", "DJ-Paket + Fotobox: Requisiten, Hintergründe und Drucklayout gratis"],
  ["vorgespraech.richtungen", "Musikrichtung", "area"]
];
function tabVorgespraech(ev, el) {
  ev.vorgespraech ||= {}; ev.vorgespraech.done ||= {};
  const secs = leitfadenFuer(ev);
  const fertig = secs.filter(s => ev.vorgespraech.done[s.id]).length;
  el.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="head"><div><h2 style="margin:0">Leitfaden fürs Vorgespräch</h2>
  <p class="small muted" style="margin:4px 0 0">Fürs Telefonat reicht „Das Wichtigste“. Weitere Fragen sind unten optional. Alles wird sofort gespeichert und fließt automatisch in Angebot, Vertrag und Kalender.</p></div>
  <div class="row"><label class="check small" style="margin:0"><input type="checkbox" id="vgTipps"${DB.settings.leitfadenTipps === false ? "" : " checked"}> Gesprächstipps zeigen</label><button class="btn small" id="vgPrint">🖨 Ablaufplan drucken</button><button class="btn small primary" id="vgDone">${ev.vorgespraech.datum ? `✓ Geführt am ${fmtDate(ev.vorgespraech.datum)}` : "Vorgespräch abgeschlossen"}</button></div></div>
  <div style="height:6px;background:var(--line,#eee);border-radius:4px;margin-top:10px"><div style="height:6px;width:${Math.round(fertig / secs.length * 100)}%;background:var(--accent);border-radius:4px"></div></div>
  <div class="small muted" style="margin-top:4px">${fertig} von ${secs.length} weiteren Themen besprochen</div></div>
  <div class="card diktat" style="margin-bottom:16px"><h2 style="margin-top:0">🎙 Diktieren</h2>
  <p class="small muted" style="margin:0 0 8px">Ins Feld klicken, zweimal die <strong>Fn-Taste (🌐)</strong> drücken und einfach erzählen, z. B. „Lisa und Tom Becker, Hochzeit am 12. Juni 2027 im Schloss Wolfsburg, 120 Gäste, Sektempfang ab 15 Uhr, DJ ab 18 Uhr, Fotobox mit Druck, Musik Charts und 90er“. Dann auf „In Felder übernehmen“. Was du nicht erwähnst, bleibt leer und taucht nirgends auf.</p>
  <textarea id="vgDiktat" rows="4" placeholder="Hier diktieren oder tippen …">${esc(ev.vorgespraech.diktat || "")}</textarea>
  <div class="row" style="margin-top:8px"><button class="btn primary" id="vgDiktatGo">✨ In Felder übernehmen</button><span id="vgDiktatInfo" class="small muted"></span></div></div>
  <div class="card" style="margin-bottom:16px"><h2 style="margin-top:0">Das Wichtigste</h2><div class="kurz">${KURZ.map(f => leitfadenFeld(ev, f)).join("")}</div>${stuetzen("paket")}</div>
  <details id="vgMehr"${DB.settings.leitfadenMehr ? " open" : ""}><summary style="cursor:pointer;margin:0 0 12px"><strong>Weitere Fragen (optional)</strong> <span class="small muted">für ein ausführliches Vorgespräch, z. B. kurz vor der Hochzeit</span></summary>
  <div class="grid g2">${secs.map(s => `<div class="card${ev.vorgespraech.done[s.id] ? " vg-done" : ""}"><div class="head"><h2 style="margin:0">${esc(s.t)}</h2><label class="check small" style="margin:0"><input type="checkbox" data-p="vorgespraech.done.${s.id}"> besprochen</label></div>
  ${s.intro ? `<p class="small" style="margin:6px 0 8px;color:var(--muted)">${esc(s.intro)}</p>` : ""}${stuetzen(s.id)}${s.f.map(f => leitfadenFeld(ev, f)).join("")}</div>`).join("")}</div></details>`;
  bindFields(el, ev, f => {
    const p = f.dataset.p;
    if (p === "paket" || p === "typ" || p.startsWith("leistungen.")) { syncLeistungen(ev); if (p === "typ") return eventPage(ev.id, "vorgespraech"); tabVorgespraech(ev, el); }
    if (p.startsWith("vorgespraech.done.")) tabVorgespraech(ev, el);
  });
  $("#vgDiktat").oninput = e => { ev.vorgespraech.diktat = e.target.value; save(); };
  $("#vgDiktatGo").onclick = async () => {
    const text = $("#vgDiktat").value.trim(), info = $("#vgDiktatInfo"), btn = $("#vgDiktatGo");
    if (!text) return toast("Erst etwas diktieren oder eintippen");
    btn.disabled = true; info.textContent = "Die KI liest mit … (ca. 10–30 Sekunden)";
    try {
      const neu = diktatUebernehmen(ev, await diktatAuslesen(text));
      ev.vorgespraech.diktat = ""; save(); eventPage(ev.id, "vorgespraech");
      $("#vgDiktatInfo").textContent = neu.length ? "✅ Übernommen: " + neu.join(", ") + ". Bitte kurz prüfen." : "Keine passenden Angaben gefunden.";
    } catch (e) { info.textContent = "⚠︎ " + e.message; btn.disabled = false; }
  };
  $("#vgDone").onclick = () => {
    if (!ev.vorgespraech.datum) { ev.vorgespraech.datum = todayISO(); ev.verlauf.push({ datum: todayISO(), text: "Vorgespräch geführt" }); save(); toast("Vorgespräch gespeichert"); }
    eventPage(ev.id, "vorgespraech");
  };
  el.classList.toggle("no-tipps", DB.settings.leitfadenTipps === false);
  $("#vgMehr").ontoggle = e => { DB.settings.leitfadenMehr = e.target.open; save(); };
  locationSuche(el, ev);
  $("#vgTipps").onchange = e => { DB.settings.leitfadenTipps = e.target.checked; save(); el.classList.toggle("no-tipps", !e.target.checked); };
  $("#vgPrint").onclick = () => printDoc(ablaufplanHTML(ev), `Ablaufplan ${kundeName(ev)}`);
}
/* --- Diktat: lokale KI verteilt den Text auf die Felder --- */
async function diktatAuslesen(text) {
  const prompt = `Du hilfst einem DJ. Lies die diktierte Notiz zu einer Kundenanfrage und gib NUR ein JSON-Objekt zurück.
Heute ist ${todayISO()}. Nimm nur Angaben auf, die wirklich in der Notiz stehen. Lass alle anderen Schlüssel weg (nichts erfinden, keine leeren Werte).
Schlüssel:
- vorname, nachname (Hauptansprechpartner), partner2 (Vorname des Partners bei Hochzeiten), telefon, email
- typ: genau einer von ${TYPEN.join(", ")}
- datum: JJJJ-MM-TT (ohne Jahr: nächstes passendes Datum in der Zukunft)
- location (Name), locationAdresse, personen (Zahl)
- beginn, ende: Spielzeit des DJs als HH:MM
- sektJa: "Ja" oder "Nein"; sektZeit: HH:MM
- paket: "basis", "ambiente" oder "premium" (nur wenn der Kunde sich schon entschieden hat)
- fotobox: "nein", "digital" (nur digitale Bilder) oder "druck" (mit Ausdrucken)
- richtungen: Musikrichtungen und Wünsche als kurzer Text
- notizen: alles Weitere Wichtige in einem kurzen Satz
Notiz:
"""${text}"""`;
  const out = await ollama(prompt, true);
  try { return JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)); }
  catch { throw new Error("Die KI-Antwort war nicht lesbar. Bitte noch einmal versuchen."); }
}
function diktatUebernehmen(ev, j) {
  const neu = [], leer = v => v == null || String(v).trim() === "" || /^(null|unbekannt|keine angabe|-|–)$/i.test(String(v).trim());
  const zeit = v => { const m = String(v).match(/(\d{1,2})(?:[:.](\d{2}))?/); return m && +m[1] < 24 ? `${m[1].padStart(2, "0")}:${m[2] || "00"}` : ""; };
  const felder = [
    ["vorname", "kunde.vorname", "Vorname"], ["nachname", "kunde.nachname", "Nachname"], ["partner2", "hochzeit.partner2", "Partner/in"],
    ["telefon", "kunde.telefon", "Telefon"], ["email", "kunde.email", "E-Mail"],
    ["typ", "typ", "Anlass", v => TYPEN.find(t => t.toLowerCase() === String(v).toLowerCase()) || ""],
    ["datum", "datum", "Datum", v => /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ""],
    ["location", "location", "Location"], ["locationAdresse", "locationAdresse", "Adresse"],
    ["personen", "personen", "Gäste", v => parseInt(v) || ""],
    ["beginn", "beginn", "DJ-Start", zeit], ["ende", "ende", "Spielzeit bis", zeit],
    ["sektJa", "vorgespraech.sektJa", "Sektempfang", v => /^j/i.test(v) ? "Ja" : /^n/i.test(v) ? "Nein" : ""],
    ["sektZeit", "vorgespraech.sektZeit", "Sektempfang ab", zeit],
    ["paket", "paket", "Paket", v => ["basis", "ambiente", "premium"].includes(String(v).toLowerCase()) ? String(v).toLowerCase() : ""],
    ["fotobox", "leistungen.fotobox", "Fotobox", v => v in FOTOBOX ? v : ""],
    ["richtungen", "vorgespraech.richtungen", "Musik"]
  ];
  for (const [k, p, l, f = v => String(v).trim()] of felder) {
    if (leer(j[k])) continue; const v = f(j[k]); if (v === "" || v == null) continue;
    if (getP(ev, p) !== v) { setP(ev, p, v); neu.push(l); }
  }
  if (j.sektZeit && !leer(j.sektZeit) && !ev.vorgespraech.sektJa) ev.vorgespraech.sektJa = "Ja";
  if (!leer(j.notizen) && !(ev.notizen || "").includes(String(j.notizen).trim())) { ev.notizen = [ev.notizen, String(j.notizen).trim()].filter(Boolean).join("\n"); neu.push("Notiz"); }
  if (neu.length) { syncLeistungen(ev); ev.verlauf ||= []; ev.verlauf.push({ datum: todayISO(), text: "Diktat übernommen: " + neu.join(", ") }); save(); }
  return neu;
}
function ablaufplanHTML(ev) {
  const wert = (p, typ) => {
    if (typ === "paket") { const k = PAKETE().find(k => k.id === "paket-" + ev.paket); return k ? k.name : ""; }
    if (typ === "fotobox") return ev.leistungen.fotobox !== "nein" ? FOTOBOX[ev.leistungen.fotobox] : "";
    const v = getP(ev, p); if (typ === "check") return v ? "Ja" : "";
    if (typ === "date") return v ? fmtDate(v) : "";
    return v == null ? "" : String(v);
  };
  return `<div class="page"><img src="${logoUrl(true)}" class="vlogo"><h1>Ablaufplan: ${esc(ev.typ)} ${esc(kundeName(ev))}</h1>
  <div class="meta">${fmtDate(ev.datum)}${ev.location ? " · " + esc(ev.location) : ""}${ev.kunde.telefon ? " · Kunde: " + esc(ev.kunde.telefon) : ""}</div>
  ${leitfadenFuer(ev).map(s => { const rows = s.f.map(([p, l, typ]) => [l, wert(p, typ)]).filter(([, v]) => v.trim());
    return rows.length ? `<h2>${esc(s.t.replace(/^\d+\. /, ""))}</h2><table>${rows.map(([l, v]) => `<tr><td style="width:38%;color:#555;vertical-align:top">${esc(l)}</td><td>${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>` : ""; }).join("")}
  ${ev.notizen ? `<h2>Notizen</h2><p>${esc(ev.notizen).replace(/\n/g, "<br>")}</p>` : ""}</div>`;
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
  const add = (id, extra = {}) => k[id] && pos.push({ kid: id, text: k[id].name, menge: 1, preis: k[id].preis, ...(k[id].inhalt?.length ? { beschreibung: [...k[id].inhalt] } : {}), ...extra });
  if (ev.einzelpreis && ev.leistungen.dj) pos.push(einzelPos(ev));
  else if (ev.leistungen.dj && !(mitPaketen(ev) && !ev.paket)) add(ev.paket && k["paket-" + ev.paket] ? "paket-" + ev.paket : { Hochzeit: "dj-hochzeit", Firmenfeier: "dj-firma" }[ev.typ] || (ev.typ === "Fotobox-Vermietung" ? null : "dj-privat"));
  if (ev.leistungen.fotobox === "digital") add("fb-digital");
  if (ev.leistungen.fotobox === "druck") add("fb-druck");
  if (istKombi(ev)) { ev.leistungen.requisiten = ev.leistungen.layout = true; add("fb-requisiten", KOMBI("fb-requisiten")); add("fb-layout", KOMBI("fb-layout")); }
  else { if (ev.leistungen.requisiten) add("fb-requisiten"); if (ev.leistungen.layout) add("fb-layout"); }
  if (!ev.einzelpreis) add("anfahrt"); // beim Einzelpreis sind An- und Abfahrt schon enthalten
  return pos;
}
/* --- Einzelpreis statt 3 Pakete (für ältere Angebote) --- */
const EINZEL_STANDARD = { text: "DJ-Service", leistungen: "Musikalische Begleitung der Veranstaltung\nStandard-Ton- und Lichttechnik\nFunkmikrofon für Reden und Ansprachen\nKompletter Auf- und Abbau\nAn- und Abfahrt" };
function einzelPos(ev) {
  ev.einzel ||= { ...(DB.settings.einzelVorlage || EINZEL_STANDARD), preis: null };
  return { kid: "dj-einzel", text: ev.einzel.text || "DJ-Service", menge: 1, preis: ev.einzel.preis ?? null,
    beschreibung: String(ev.einzel.leistungen || "").split("\n").map(x => x.trim()).filter(Boolean) };
}
function einzelUmschalten(ev, an) {
  if (an && istKombi(ev)) ev.leistungen.requisiten = ev.leistungen.layout = false; // Kombi-Extras gibt es nur mit Paket
  ev.einzelpreis = an;
  ev.positionen = ev.positionen.filter(p => !/^(paket|dj)-/.test(p.kid || "") && p.kid !== "anfahrt" && !p.kombi);
  syncLeistungen(ev);
  ev.positionen.sort((a, b) => (b.kid === "dj-einzel") - (a.kid === "dj-einzel")); save();
}
function einzelAktualisieren(ev) {
  const i = ev.positionen.findIndex(p => p.kid === "dj-einzel"), np = einzelPos(ev);
  if (i >= 0) ev.positionen[i] = np; else ev.positionen.unshift(np);
  DB.settings.einzelVorlage = { text: ev.einzel.text, leistungen: ev.einzel.leistungen }; // Vorlage fürs nächste Mal
  save();
}
// Kombi-Vorteil: DJ-Paket + Fotobox = Requisiten, Hintergründe und Drucklayout gratis
const istKombi = ev => !ev.einzelpreis && !!ev.leistungen?.dj && !!ev.paket && ev.leistungen.fotobox !== "nein";
const KOMBI = id => ({ preis: 0, kombi: true, text: (DB.settings.katalog.find(k => k.id === id)?.name || "") + " – gratis (Kombi-Vorteil DJ-Paket + Fotobox)" });
function kombiSync(ev) {
  const kombi = istKombi(ev);
  for (const id of ["fb-requisiten", "fb-layout"]) {
    const p = ev.positionen.find(x => x.kid === id);
    if (kombi) {
      if (p) Object.assign(p, KOMBI(id)); else ev.positionen.push({ kid: id, menge: 1, ...KOMBI(id) });
    } else if (p?.kombi) {
      if (ev.leistungen.fotobox === "nein") ev.positionen = ev.positionen.filter(x => x !== p);
      else { const k = DB.settings.katalog.find(x => x.id === id); Object.assign(p, { kombi: false, text: k?.name || p.text, preis: k?.preis ?? null }); }
    }
  }
  if (kombi) ev.leistungen.requisiten = ev.leistungen.layout = true;
  else if (ev.leistungen.fotobox === "nein") ev.leistungen.requisiten = ev.leistungen.layout = false;
}
const PAKETE = () => DB.settings.katalog.filter(k => k.id.startsWith("paket-"));
const AUTO_KIDS = ["dj-einzel", "paket-basis", "paket-ambiente", "paket-premium", "dj-hochzeit", "dj-privat", "dj-firma", "fb-digital", "fb-druck", "fb-requisiten", "fb-layout", "anfahrt"];
// Leistungen (Details) und Angebotspositionen synchron halten, eigene Preise bleiben erhalten
function syncLeistungen(ev) {
  const want = vorschlagPositionen(ev);
  const wantKids = want.map(p => p.kid);
  ev.positionen = ev.positionen.filter(p => !AUTO_KIDS.includes(p.kid) || wantKids.includes(p.kid) || p.kid === "anfahrt");
  for (const w of want) if (!ev.positionen.some(p => p.kid === w.kid)) ev.positionen.push(w);
  kombiSync(ev);
  ev.positionen.sort((a, b) => (a.kid === "anfahrt") - (b.kid === "anfahrt")); // Anfahrt immer ans Ende
  save();
}
function chipToggle(ev, item) {
  const has = ev.positionen.some(p => p.kid === item.id || p.text === item.name);
  if (has) ev.positionen = ev.positionen.filter(p => !(p.kid === item.id || p.text === item.name));
  else ev.positionen.push({ kid: item.id, text: item.name, menge: 1, preis: item.preis });
  const L = ev.leistungen, on = !has;
  if (item.id === "fb-digital") L.fotobox = on ? "digital" : (L.fotobox === "digital" ? "nein" : L.fotobox);
  if (item.id === "fb-druck") L.fotobox = on ? "druck" : (L.fotobox === "druck" ? "nein" : L.fotobox);
  if (on && item.id === "fb-digital") ev.positionen = ev.positionen.filter(p => p.kid !== "fb-druck");
  if (on && item.id === "fb-druck") ev.positionen = ev.positionen.filter(p => p.kid !== "fb-digital");
  if (item.id === "fb-requisiten") L.requisiten = on;
  if (item.id === "fb-layout") L.layout = on;
  if (item.id.startsWith("paket-")) {
    ev.paket = on ? item.id.slice(6) : "";
    if (on) { ev.positionen = ev.positionen.filter(p => !/^(paket|dj)-/.test(p.kid || "") || p.kid === item.id); const p = ev.positionen.find(p => p.kid === item.id); if (item.inhalt?.length) p.beschreibung = [...item.inhalt]; }
  }
  if (/^(dj|paket)-/.test(item.id)) L.dj = ev.positionen.some(p => /^(dj|paket)-/.test(p.kid || ""));
  kombiSync(ev);
  save();
}
function tabAngebot(ev, el) {
  if (!ev.positionen.length) ev.positionen = vorschlagPositionen(ev);
  const render = () => {
    const einzelKarte = ev.leistungen.dj ? `<div class="card" style="margin-bottom:16px"><div class="head"><div><h2 style="margin:0">Angebotsart</h2>
      <p class="small muted" style="margin:4px 0 0">Für ältere Anfragen ohne Pakete: ein DJ-Preis mit deinem eigenen Leistungstext.</p></div>
      <div class="seg"><button class="${ev.einzelpreis ? "" : "on"}" data-art="pakete">3 Pakete</button><button class="${ev.einzelpreis ? "on" : ""}" data-art="einzel">Einzelpreis</button></div></div>
      ${ev.einzelpreis ? (einzelPos(ev), `<div class="f2" style="margin-top:12px"><div><label>Bezeichnung</label><input id="ezText" value="${esc(ev.einzel.text || "")}"></div>
      <div><label>Preis (€)</label><input id="ezPreis" type="number" step="0.01" placeholder="z. B. 1100" value="${ev.einzel.preis ?? ""}"></div></div>
      <label>Enthaltene Leistungen (eine pro Zeile)</label><textarea id="ezLeist" rows="5">${esc(ev.einzel.leistungen || "")}</textarea>
      <p class="small muted">Dein Text wird gemerkt und beim nächsten Einzelpreis-Angebot vorgeschlagen. Eine Fotobox kannst du unten zusätzlich anklicken.</p>`) : ""}</div>` : "";
    const pk = PAKETE();
    const paketKasten = mitPaketen(ev) ? `<div class="card" style="margin-bottom:16px;border:2px solid var(--accent)"><div class="head"><div><h2 style="margin:0">✅ Im Angebot stehen alle 3 Pakete</h2>
      <p class="small muted" style="margin:4px 0 0">Du musst dich nicht entscheiden: Der Kunde sieht alle Pakete nebeneinander, dazu beide Fotobox-Varianten und die Gesamtpreise.</p></div><button class="btn small" id="vorschau">👁 Vorschau ansehen</button></div>
      <div class="pk-mini">${pk.map(k => `<div class="${ev.paket && "paket-" + ev.paket === k.id ? "on" : ""}"><strong>${esc(k.name.replace("DJ-Paket ", ""))}</strong><span>${pv(k.preis)}</span></div>`).join("")}</div>
      <div style="margin-top:12px;max-width:420px">${paketWahl(ev)}</div></div>`
      : ev.typ === "Fotobox-Vermietung" && !ev.leistungen.dj ? `<div class="info" style="margin-bottom:16px">📄 Das Angebot zeigt dem Kunden automatisch <strong>beide Fotobox-Varianten</strong> mit Preisen.</div>` : "";
    el.innerHTML = einzelKarte + paketKasten + `<div class="card" style="margin-bottom:16px"><h2>Leistungen anklicken</h2><p class="small muted" style="margin-top:-6px">Einfach antippen, um eine Leistung ins Angebot zu nehmen oder herauszunehmen.</p>
    <div class="pipeline">${DB.settings.katalog.map((k, i) => mitPaketen(ev) && /^(paket|dj)-/.test(k.id) ? "" : `<button class="${ev.positionen.some(p => p.kid === k.id || p.text === k.name) ? "on" : ""}" data-chip="${i}">${esc(k.name)} · ${k.preis == null ? "offen" : eur(k.preis)}</button>`).join("")}</div></div>
    <div class="card"><div class="head"><div><h2 style="margin:0">${mitPaketen(ev) ? "Positionen für Vertrag und Rechnung" : "Positionen"}</h2>${mitPaketen(ev) && !ev.paket ? `<p class="small muted" style="margin:4px 0 0">Das gebuchte Paket kommt hier dazu, sobald du es oben auswählst. Bis dahin stehen hier nur Extras wie Fotobox oder Anfahrt.</p>` : ""}</div><div class="row">
    <button class="btn small" id="regen">↻ Aus Leistungen neu erzeugen</button><button class="btn small" id="addKat">+ Aus Preisliste</button><button class="btn small" id="addPos">+ Freie Position</button></div></div>
    <table class="pos"><tr><th>Leistung</th><th style="width:90px">Menge</th><th style="width:140px">Preis (€)</th><th style="width:120px" class="right">Summe</th><th style="width:40px"></th></tr>
    ${ev.positionen.map((p, i) => `<tr><td><input data-i="${i}" data-k="text" value="${esc(p.text)}">${p.beschreibung?.length ? `<div class="small muted" style="margin:4px 2px 0">${p.beschreibung.map(esc).join(" · ")}</div>` : ""}</td><td><input data-i="${i}" data-k="menge" type="number" min="1" value="${esc(p.menge)}"></td>
    <td><input data-i="${i}" data-k="preis" type="number" step="0.01" placeholder="offen" value="${p.preis ?? ""}"></td><td class="right">${p.preis == null || p.preis === "" ? "<span class='muted'>offen</span>" : eur(p.preis * (p.menge || 1))}</td><td><button class="btn small" data-del="${i}">✕</button></td></tr>`).join("")}
    <tr><td colspan="3" class="right"><strong>Gesamt</strong></td><td class="right"><strong>${eur(summe(ev))}</strong></td><td></td></tr></table>
    ${ev.positionen.some(p => p.preis == null || p.preis === "") ? `<div class="note">Einige Positionen haben noch keinen Preis. Trag ihn hier ein oder hinterlege ihn dauerhaft unter Einstellungen → Preisliste.</div>` : ""}
    ${DB.settings.kleinunternehmer ? `<p class="small muted">Hinweis auf dem Angebot: Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>` : ""}
    <div class="f3" style="grid-template-columns:repeat(4,1fr)"><div><label>Anzahlung (leer = ${DB.settings.anzahlungProzent} %)</label><input type="number" id="anz" value="${ev.anzahlung ?? ""}" placeholder="${anzahlungBetrag(ev)}"></div>
    ${ev.leistungen.dj ? `<div><label>Jede weitere Stunde (€)</label><input type="number" step="0.01" id="verl" value="${ev.verlaengerung ?? ""}" placeholder="Standard: ${esc(String(DB.settings.verlaengerung))}"><div class="small muted" style="margin-top:2px">Vor oder nach der Spielzeit. Leer lassen = Standard.</div></div>` : ""}
    <div><label>Angebotsnummer</label><input value="${esc(ev.angebot.nr || "wird beim Erstellen vergeben")}" disabled></div><div><label>Angebotsdatum</label><input value="${fmtDate(ev.angebot.datum)}" disabled></div></div>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="pdf">📄 Angebot als PDF</button><button class="btn" id="mail">✉ Per E-Mail senden</button><button class="btn wa" id="waSend">💬 Per WhatsApp senden</button><button class="btn" id="kopie">Text kopieren</button></div>
    <p class="small muted">„Angebot als PDF“ öffnet die Druckansicht. Dort „Als PDF sichern“ wählen und die Datei an die E-Mail hängen.</p></div>`;
    $$("input[data-i]", el).forEach(inp => inp.onchange = () => { const p = ev.positionen[inp.dataset.i]; p[inp.dataset.k] = inp.dataset.k === "text" ? inp.value : (inp.value === "" ? null : Number(inp.value)); if (p.kid === "dj-einzel" && ev.einzel && inp.dataset.k !== "menge") ev.einzel[inp.dataset.k] = p[inp.dataset.k]; save(); render(); });
    $$("[data-del]", el).forEach(b => b.onclick = () => { ev.positionen.splice(b.dataset.del, 1); save(); render(); });
    $$("[data-chip]", el).forEach(b => b.onclick = () => { chipToggle(ev, DB.settings.katalog[b.dataset.chip]); render(); });
    $("#regen").onclick = () => { ev.positionen = vorschlagPositionen(ev); save(); render(); };
    $("#addPos").onclick = () => { ev.positionen.push({ text: "", menge: 1, preis: null }); save(); render(); };
    $("#addKat").onclick = () => pickKatalog(item => { ev.positionen.push({ kid: item.id, text: item.name, menge: 1, preis: item.preis }); save(); render(); });
    $$('[data-p="paket"]', el).forEach(sel => { sel.value = ev.paket || ""; sel.onchange = () => { ev.paket = sel.value; syncLeistungen(ev); render(); }; });
    $$("[data-art]", el).forEach(b => b.onclick = () => { einzelUmschalten(ev, b.dataset.art === "einzel"); render(); });
    if ($("#ezText")) {
      $("#ezText").onchange = e => { ev.einzel.text = e.target.value; einzelAktualisieren(ev); render(); };
      $("#ezLeist").onchange = e => { ev.einzel.leistungen = e.target.value; einzelAktualisieren(ev); render(); };
      $("#ezPreis").onchange = e => { ev.einzel.preis = e.target.value === "" ? null : Number(e.target.value); einzelAktualisieren(ev); render(); };
    }
    if ($("#verl")) $("#verl").onchange = e => { ev.verlaengerung = e.target.value === "" ? null : Number(e.target.value); save(); };
    $("#anz").onchange = e => { ev.anzahlung = e.target.value === "" ? null : Number(e.target.value); save(); };
    $("#pdf").onclick = () => { ensureAngebotNr(ev); printDoc(angebotHTML(ev), `Angebot ${ev.angebot.nr}`); render(); };
    $("#vorschau") && ($("#vorschau").onclick = () => { ensureAngebotNr(ev); const w = window.open("", "_blank"); if (!w) return toast("Bitte Pop-ups erlauben");
      w.document.write(`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Vorschau</title><style>${DOC_CSS}body{max-width:210mm;margin:0 auto;background:#fff}</style></head><body>${angebotHTML(ev)}</body></html>`); w.document.close(); });
    $("#mail").onclick = () => { ensureAngebotNr(ev); mailto(ev, DB.vorlagen.emailAngebot); if (ev.status === "Anfrage") setStatus(ev, "Angebot"); render(); };
    $("#waSend").onclick = () => { ensureAngebotNr(ev); waSenden(ev, "angebot"); };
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
.snd{text-align:right;font-size:9pt;color:#555}.addr{margin:14mm 0 10mm}.vmeta{text-align:right;font-size:10pt;color:#333;margin:-24mm 0 12mm}.parteien{display:flex;gap:14mm;margin:4mm 0 6mm;font-size:10.5pt;line-height:1.5}.parteien>div{flex:1;border-left:3px solid #c8a46a;padding:1mm 0 1mm 4mm}.parteien .pl{font-size:9pt;color:#777;text-transform:uppercase;letter-spacing:.06em}.parteien .pn{font-size:9pt;color:#555;margin-top:2mm;font-style:italic}.addr .small{font-size:7.5pt;color:#777;border-bottom:1px solid #ccc;display:table;margin-bottom:4px}
h1{font-size:17pt;margin:0 0 4px}h2{font-size:12pt;margin:16px 0 4px}table{width:100%;border-collapse:collapse;margin:14px 0}th,td{padding:7px 6px;border-bottom:1px solid #ddd;text-align:left}
th{font-size:9pt;color:#666}.r{text-align:right}.tot td{font-weight:700;border-bottom:2px solid #333}.meta{color:#555;font-size:10pt}.foot{margin-top:18mm;font-size:8.5pt;color:#777;border-top:1px solid #ddd;padding-top:6px}
.sig{display:flex;gap:20mm;margin-top:6mm;page-break-inside:avoid}.sig>div{flex:1}.sig .slot{height:17mm;display:flex;align-items:flex-end;font-size:10.5pt;padding-bottom:1mm}.sig .slot img{max-height:16mm;max-width:70mm}.sig .ln2{border-top:1px solid #333;padding-top:4px;font-size:9pt}.sig .ln{border-top:1px solid #333;padding-top:4px;font-size:9pt;margin-top:16mm}.vlogo{float:right;max-height:52px;margin:0 0 6mm 8mm}ul{margin:4px 0;padding-left:18px}p{margin:6px 0}
.pv th{background:#f6efe4;color:#1d2330;font-size:11pt;text-align:left;vertical-align:top;border:1px solid #e6dccb}.pv td{border:1px solid #e6dccb;font-size:9.5pt}.pv .pp{font-size:10pt;color:#9a7646;font-weight:600;margin-top:2px}.pv ul{padding-left:16px;margin:2px 0}
@media print{.page{padding:0}@page{margin:16mm 18mm}}`;
const mitPaketen = ev => !ev.einzelpreis && !!ev.leistungen?.dj && PAKETE().length > 0 && (ev.typ === "Hochzeit" || !!ev.paket);
const FB_KIDS = ["fb-digital", "fb-druck", "fb-requisiten", "fb-layout"];
const katPreis = id => DB.settings.katalog.find(k => k.id === id)?.preis;
const pv = (x, frei) => frei ? "<strong>gratis</strong>" : x == null ? "nach Absprache" : eur(x);
// Fotobox-Varianten immer alle zeigen; mit DJ-Paket ist das Zubehör gratis
function fotoboxHTML(mitDj) {
  return `<h2>${mitDj ? "Fotobox dazu (optional)" : "Deine Fotobox-Varianten"}</h2>
  <table class="pv"><tr><th>Fotobox digital<div class="pp">${pv(katPreis("fb-digital"))}</div></th><th>Fotobox mit 300 Ausdrucken vor Ort<div class="pp">${pv(katPreis("fb-druck"))}</div></th></tr>
  <tr><td><ul><li>Alle Bilder digital per Download-Link</li><li>Auf- und Abbau</li></ul></td><td><ul><li>Bis zu 300 Sofortdrucke direkt vor Ort</li><li>Alle Bilder zusätzlich digital</li><li>Auf- und Abbau</li></ul></td></tr></table>
  <table><tr><td>Requisiten und Hintergründe</td><td class="r">${pv(katPreis("fb-requisiten"), mitDj)}</td></tr><tr><td>Individuelles Drucklayout</td><td class="r">${pv(katPreis("fb-layout"), mitDj)}</td></tr></table>
  ${mitDj ? `<p>🎁 <strong>Kombi-Vorteil:</strong> Wenn du ein DJ-Paket und die Fotobox zusammen buchst, sind Requisiten, Hintergründe und das individuelle Drucklayout gratis.</p>` : ""}`;
}
// Alle 3 DJ-Pakete nebeneinander + Fotobox-Varianten + Gesamtpreise
function paketVergleichHTML(ev) {
  const rest = ev.positionen.filter(p => !/^(paket|dj)-/.test(p.kid || "") && !FB_KIDS.includes(p.kid));
  const restSumme = rest.reduce((a, p) => a + (Number(p.preis) || 0) * (Number(p.menge) || 1), 0);
  const pk = PAKETE();
  const fbD = katPreis("fb-digital"), fbP = katPreis("fb-druck");
  const tot = (k, fb) => k.preis == null || (fb !== 0 && fb == null) ? "nach Absprache" : eur(k.preis + restSumme + fb);
  return `<h2>Deine DJ-Pakete zur Auswahl</h2>
  <table class="pv"><tr>${pk.map(k => `<th style="width:${100 / pk.length}%">${esc(k.name.replace("DJ-Paket ", ""))}<div class="pp">${pv(k.preis)}</div></th>`).join("")}</tr>
  <tr>${pk.map(k => `<td style="vertical-align:top"><ul>${(k.inhalt || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></td>`).join("")}</tr></table>
  ${fotoboxHTML(true)}
  ${rest.length ? `<h2>Außerdem</h2><table>${rest.map(p => `<tr><td>${esc(p.text)}</td><td class="r">${p.preis == null ? "nach Absprache" : eur(p.preis * (p.menge || 1))}</td></tr>`).join("")}</table>` : ""}
  <h2>Gesamtpreise auf einen Blick</h2>
  <table><tr><th>Paket</th><th class="r">nur DJ</th><th class="r">+ Fotobox digital</th><th class="r">+ Fotobox mit Druck</th></tr>
  ${pk.map(k => `<tr><td>${esc(k.name.replace("DJ-Paket ", ""))}</td><td class="r">${tot(k, 0)}</td><td class="r">${tot(k, fbD)}</td><td class="r">${tot(k, fbP)}</td></tr>`).join("")}</table>
  <p class="meta">${rest.some(p => p.preis != null) ? "Inklusive der Positionen unter „Außerdem“. " : ""}${rest.filter(p => p.preis == null).map(p => `Zzgl. ${esc(p.text.replace(/ \(.*\)$/, ""))} nach Absprache. `).join("")}Mit Fotobox sind Requisiten, Hintergründe und Drucklayout schon gratis enthalten. Verlängerung vor oder nach der Spielzeit: ${esc(DB.settings.verlaengerung)}.</p>`;
}
function angebotHTML(ev) {
  const f = DB.settings.firma;
  if (mitPaketen(ev)) return `<div class="page">${letterHead(ev)}
  <h1>Angebot ${esc(ev.angebot.nr)}</h1><div class="meta">Datum: ${fmtDate(ev.angebot.datum)} · gültig bis ${fmtDate(addDays(ev.angebot.datum, DB.settings.angebotGueltigTage))}</div>
  <p style="margin-top:14px">Hallo ${esc(ev.kunde.vorname || "")},<br>vielen Dank für das nette Gespräch! Wie besprochen bekommst du hier meine drei Pakete. Such dir einfach aus, was am besten zu euch passt.</p>
  <p class="meta"><strong>${esc(ev.typ)}</strong>${ev.datum ? " am " + fmtDate(ev.datum) : ""}${ev.beginn ? `, ${esc(ev.beginn)}–${esc(ev.ende || "open end")} Uhr` : ""}${ev.location ? `, ${esc(ev.location)}` : ""}${ev.personen ? `, ca. ${esc(ev.personen)} Gäste` : ""}</p>
  ${paketVergleichHTML(ev)}
  ${DB.settings.kleinunternehmer ? "<p>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>" : ""}
  ${verlZeile(ev)}
  <p>Bei Buchung wird eine Anzahlung von ${DB.settings.anzahlungProzent} % fällig, ${restText()}. Sag mir einfach, welches Paket du möchtest, dann schicke ich dir den Vertrag.</p>
  <p>Ich freue mich auf deine Rückmeldung!<br>Liebe Grüße<br>${esc(f.name)}</p>
  <div class="foot">${esc(f.name)}${f.inhaber ? " · Inh. " + esc(f.inhaber) : ""} · ${esc(f.strasse)}, ${esc(f.plz)} ${esc(f.ort)} · ${esc(f.email)} · ${esc(f.web)}${f.steuernr ? " · St.-Nr. " + esc(f.steuernr) : ""}</div></div>`;
  if (ev.typ === "Fotobox-Vermietung" && !ev.leistungen.dj) return `<div class="page">${letterHead(ev)}
  <h1>Angebot ${esc(ev.angebot.nr)}</h1><div class="meta">Datum: ${fmtDate(ev.angebot.datum)} · gültig bis ${fmtDate(addDays(ev.angebot.datum, DB.settings.angebotGueltigTage))}</div>
  <p style="margin-top:14px">Hallo ${esc(ev.kunde.vorname || "")},<br>vielen Dank für deine Anfrage zur Fotobox! Hier sind beide Varianten, such dir einfach die passende aus.</p>
  <p class="meta"><strong>Fotobox</strong>${ev.datum ? " am " + fmtDate(ev.datum) : ""}${ev.location ? `, ${esc(ev.location)}` : ""}${ev.personen ? `, ca. ${esc(ev.personen)} Gäste` : ""}</p>
  ${fotoboxHTML(false)}
  <p class="meta">🎁 Tipp: Mit einem DJ-Paket dazu sind Requisiten, Hintergründe und das Drucklayout gratis.</p>
  ${DB.settings.kleinunternehmer ? "<p>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>" : ""}
  <p>Bei Buchung wird eine Anzahlung von ${DB.settings.anzahlungProzent} % fällig, ${restText()}.</p>
  <p>Ich freue mich auf deine Rückmeldung!<br>Liebe Grüße<br>${esc(f.name)}</p>
  <div class="foot">${esc(f.name)} · ${esc(f.strasse)}, ${esc(f.plz)} ${esc(f.ort)} · ${esc(f.email)} · ${esc(f.web)}</div></div>`;
  return `<div class="page">${letterHead(ev)}
  <h1>Angebot ${esc(ev.angebot.nr)}</h1><div class="meta">Datum: ${fmtDate(ev.angebot.datum)} · gültig bis ${fmtDate(addDays(ev.angebot.datum, DB.settings.angebotGueltigTage))}</div>
  <p style="margin-top:14px">Hallo ${esc(ev.kunde.vorname || "")},<br>vielen Dank für deine Anfrage. Gerne biete ich dir folgende Leistungen an:</p>
  <p class="meta"><strong>${esc(ev.typ)}</strong>${ev.datum ? " am " + fmtDate(ev.datum) : ""}${ev.beginn ? `, ${esc(ev.beginn)}–${esc(ev.ende || "open end")} Uhr` : ""}${ev.location ? `, ${esc(ev.location)}` : ""}${ev.personen ? `, ca. ${esc(ev.personen)} Gäste` : ""}</p>
  <table><tr><th>Pos.</th><th>Leistung</th><th class="r">Menge</th><th class="r">Einzelpreis</th><th class="r">Gesamt</th></tr>
  ${ev.positionen.map((p, i) => `<tr><td style="vertical-align:top">${i + 1}</td><td>${esc(p.text)}${p.beschreibung?.length ? `<ul style="margin:3px 0 0;font-size:9.5pt;color:#444">${p.beschreibung.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</td><td class="r">${esc(p.menge || 1)}</td><td class="r">${eur(p.preis)}</td><td class="r">${p.preis == null ? "nach Absprache" : eur(p.preis * (p.menge || 1))}</td></tr>`).join("")}
  <tr class="tot"><td></td><td>Gesamtbetrag</td><td></td><td></td><td class="r">${eur(summe(ev))}</td></tr></table>
  ${DB.settings.kleinunternehmer ? "<p>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>" : ""}
  ${istKombi(ev) ? "<p>🎁 <strong>Kombi-Vorteil:</strong> Weil du DJ und Fotobox zusammen buchst, sind Requisiten, Hintergründe und das individuelle Drucklayout gratis.</p>" : ev.paket && ev.leistungen.fotobox === "nein" ? "<p class=\"meta\">Tipp: Mit der Fotobox dazu bekommst du Requisiten, Hintergründe und ein individuelles Drucklayout gratis.</p>" : ""}
  ${verlZeile(ev)}
  <p>Bei Buchung wird eine Anzahlung von ${eur(anzahlungBetrag(ev))} fällig, ${restText()}. Die Buchung wird mit einem kurzen Vertrag festgehalten.</p>
  <p>Ich freue mich auf deine Rückmeldung!<br>Liebe Grüße<br>${esc(f.name)}</p>
  <div class="foot">${esc(f.name)}${f.inhaber ? " · Inh. " + esc(f.inhaber) : ""} · ${esc(f.strasse)}, ${esc(f.plz)} ${esc(f.ort)} · ${esc(f.email)} · ${esc(f.web)}${f.steuernr ? " · St.-Nr. " + esc(f.steuernr) : ""}${f.iban ? " · IBAN " + esc(f.iban) : ""}</div></div>`;
}
// Unterschriften: deine wird automatisch eingesetzt, der Kunde unterschreibt im PDF oder auf Papier
function unterschriftBlock() {
  const S = DB.settings, slot = (inhalt, label) => `<div class="slot">${inhalt}</div><div class="ln2">${label}</div>`;
  const dj = S.unterschrift
    ? slot(`${esc(S.firma.ort || "")}, ${fmtDate(todayISO())}`, "Ort, Datum") + slot(`<img src="${S.unterschrift}" alt="">`, `Unterschrift ${esc(S.firma.name)} (DJ)`)
    : slot("", "Ort, Datum") + slot("", `Unterschrift ${esc(S.firma.name)} (DJ)`);
  return `<div class="sig"><div>${dj}</div><div>${slot("", "Ort, Datum") + slot("", "Unterschrift Auftraggeber/in")}</div></div>`;
}
function md(text, ev) {
  // sehr einfache Umwandlung: # Überschrift, ## Abschnitt, - Liste, **fett**
  const out = []; let list = false;
  for (const raw of text.split("\n")) {
    const l = esc(raw).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    if (/^- /.test(raw)) { if (!list) { out.push("<ul>"); list = true; } out.push(`<li>${l.slice(2)}</li>`); continue; }
    if (list) { out.push("</ul>"); list = false; }
    if (raw.startsWith("## ")) out.push(`<h2>${l.slice(3)}</h2>`);
    else if (raw.startsWith("# ")) out.push(`<h1>${l.slice(2)}</h1>`);
    else if (raw.trim() === "[[unterschrift]]") out.push(unterschriftBlock());
    else if (raw.trim() === "[[parteien]]") out.push(parteienHTML(ev));
    else if (raw.trim()) out.push(`<p>${l}</p>`);
  }
  if (list) out.push("</ul>");
  return out.join("\n");
}
function vertragHTML(ev) {
  const f = DB.settings.firma, nr = ev.angebot?.nr;
  return `<div class="page">${letterHead(ev)}<div class="vmeta">${esc(f.ort || "")}, ${fmtDate(ev.vertrag?.datum || todayISO())}${nr ? `<br>zum Angebot ${esc(nr)}` : ""}</div>${md(vertragText(ev), ev)}</div>`;
}
// Vertragsparteien als zwei saubere Adressblöcke
function parteienHTML(ev) {
  const f = DB.settings.firma, k = ev?.kunde || {};
  const zeilen = a => a.filter(x => x && String(x).trim()).map(esc).join("<br>");
  const dj = zeilen([f.inhaber ? `Inh. ${f.inhaber}` : "", f.strasse, [f.plz, f.ort].filter(Boolean).join(" "), f.telefon, f.email]);
  const kd = zeilen([[k.strasse].join(""), [k.plz, k.ort].filter(Boolean).join(" "), k.telefon, k.email]);
  return `<div class="parteien"><div><div class="pl">zwischen</div><strong>${esc(f.name)}</strong><br>${dj}<div class="pn">nachfolgend „DJ“</div></div>
    <div><div class="pl">und</div><strong>${esc(kundeName(ev || {}))}</strong>${kd ? "<br>" + kd : ""}<div class="pn">nachfolgend „Auftraggeber“</div></div></div>`;
}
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
function vertragText(ev) { return ev.vertrag.manuell && ev.vertrag.text ? ev.vertrag.text : ohneLeere(fill(DB.vorlagen.vertrag, ev)); }
// Angaben, die (noch) nicht besprochen sind, erscheinen nicht im Vertrag
function ohneLeere(t) {
  return t.replace(/, (Telefon|E-Mail) ?(?=,)/g, "").replace(/\*\*, –,/g, "**,").replace(/, –(?=,|$)/gm, "")
    .replace(/^(Gäste \(ca\.\)|Ort|Besonderheiten|Datum|Spielzeit|Art der Veranstaltung): *(–|keine)? *$\n?/gm, "");
}
function fehlendeAngaben(ev) {
  return [!ev.kunde.nachname && "Name", !(ev.kunde.strasse && ev.kunde.plz) && "Anschrift des Kunden", !ev.kunde.email && "E-Mail", !ev.datum && "Datum", !ev.beginn && "Beginn", !ev.location && "Location", !summe(ev) && "Preise im Angebot", ev.positionen.some(p => p.preis == null || p.preis === "") && "Preise bei allen Positionen"].filter(Boolean);
}
function tabVertrag(ev, el) {
  const render = () => {
    const fehlt = fehlendeAngaben(ev);
    el.innerHTML = `<div class="card"><div class="head"><h2>Vertrag</h2>${ev.vertrag.manuell ? `<button class="btn small" id="reset">↻ Zurück zur automatischen Fassung</button>` : ""}</div>
    ${ev.vertrag.manuell ? `<div class="note">Du hast diesen Vertrag von Hand angepasst. Er aktualisiert sich deshalb nicht mehr automatisch.</div>` : `<div class="info">✨ Der Vertrag füllt sich automatisch aus deinem Mustervertrag und den Daten dieser Anfrage und ist immer aktuell. Willst du nur für diesen Kunden etwas ändern, schreib einfach im Text unten.</div>`}
    ${fehlt.length ? `<div class="note">Es fehlen noch: ${fehlt.join(", ")}. <a href="#/event/${ev.id}/details">Details ergänzen</a> · <a href="#/event/${ev.id}/angebot">Preise ergänzen</a></div>` : `<div class="info">✅ Alle wichtigen Angaben sind vorhanden.</div>`}
    <textarea id="vt" rows="22" style="font-family:ui-monospace,Menlo,monospace;font-size:13px">${esc(vertragText(ev))}</textarea>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="pdf">📄 Vertrag als PDF</button><button class="btn" id="mail">✉ Per E-Mail senden</button><button class="btn wa" id="waSend">💬 Per WhatsApp senden</button>
    <label class="check" style="margin-left:12px"><input type="checkbox" id="sig" ${ev.vertrag.unterschrieben ? "checked" : ""}> Unterschrieben zurück</label></div>
    ${ev.vertrag.datum ? `<p class="small muted">Zuletzt erstellt am ${fmtDate(ev.vertrag.datum)}.</p>` : ""}</div>`;
    $("#vt").oninput = e => { ev.vertrag.text = e.target.value; if (!ev.vertrag.manuell) { ev.vertrag.manuell = true; save(); render(); $("#vt").focus(); } else save(); };
    $("#reset") && ($("#reset").onclick = () => { if (confirm("Deine Änderungen an diesem Vertrag verwerfen?")) { ev.vertrag.manuell = false; ev.vertrag.text = ""; save(); render(); } });
    $("#pdf").onclick = () => { stampVertrag(ev); printDoc(vertragHTML(ev), "Vertrag " + kundeName(ev)); render(); };
    $("#mail").onclick = () => { stampVertrag(ev); mailto(ev, DB.vorlagen.emailVertrag); if (["Anfrage", "Angebot"].includes(ev.status)) setStatus(ev, "Vertrag"); eventPage(ev.id, "vertrag"); };
    $("#waSend").onclick = () => { stampVertrag(ev); waSenden(ev, "vertrag"); };
    $("#sig").onchange = e => { ev.vertrag.unterschrieben = e.target.checked; if (e.target.checked) setStatus(ev, "Gebucht"); save(); eventPage(ev.id, "vertrag"); };
  };
  render();
}
function stampVertrag(ev) {
  ensureAngebotNr(ev);
  ev.vertrag.datum = todayISO();
  ev.vertrag.gesendet = vertragText(ev); // Fassung, die rausging
  ev.verlauf.push({ datum: todayISO(), text: "Vertrag erstellt" });
  save();
}

/* --- Nachrichten --- */
// PDF + WhatsApp: WhatsApp kann keine Datei per Link anhängen, daher zwei kurze Schritte
function waSenden(ev, art) {
  if (!ev.kunde.telefon) return toast("Beim Kunden ist noch keine Telefonnummer eingetragen (① Kunde & Event)");
  const vertrag = art === "vertrag", name = vertrag ? "Vertrag " + kundeName(ev) : "Angebot " + ev.angebot.nr;
  const text = vertrag
    ? `Hallo ${ev.kunde.vorname || ""}, hier ist euer Vertrag für den ${fmtDate(ev.datum)} 😊 Unterschreiben geht direkt im PDF: am iPhone PDF öffnen → Stift-Symbol → „+“ → „Unterschrift hinzufügen“ (am Mac in „Vorschau“, sonst mit dem kostenlosen Adobe Acrobat Reader). Schick mir die unterschriebene PDF einfach hier zurück. Die Anzahlung von ${eur(anzahlungBetrag(ev))} bitte bis zum ${fmtDate(anzahlungFaellig(ev))}. Liebe Grüße, ${DB.settings.firma.name}`
    : `Hallo ${ev.kunde.vorname || ""}, wie besprochen schicke ich dir hier mein Angebot${ev.datum ? " für den " + fmtDate(ev.datum) : ""} 😊 Schau es dir in Ruhe an und sag mir einfach, welches Paket am besten zu euch passt. Bei Fragen melde dich gern! Liebe Grüße, ${DB.settings.firma.name}`;
  const url = `https://wa.me/${waNumber(ev.kunde.telefon)}?text=${encodeURIComponent(text)}`;
  modal(`<h2 style="margin-top:0">💬 ${vertrag ? "Vertrag" : "Angebot"} per WhatsApp senden</h2>
    <ol style="line-height:1.7;padding-left:20px">
    <li><button class="btn small primary" id="waPdf">📄 PDF erstellen</button><br><span class="small muted">Im Druckfenster unten links „PDF“ → „Als PDF sichern“ wählen und in „Downloads“ speichern (Name: „${esc(name)}“).</span></li>
    <li><a class="btn small wa" id="waGo" target="_blank" href="${url}">💬 WhatsApp-Chat öffnen</a><br><span class="small muted">Der Text ist schon eingetragen${vertrag ? ", inklusive Anleitung zum Unterschreiben" : ""}.</span></li>
    <li>Die PDF aus „Downloads“ ins Chatfenster ziehen und auf Senden drücken.</li></ol>
    <div class="row" style="justify-content:flex-end"><button class="btn small" id="waZu">Fertig</button></div>`);
  $("#waPdf").onclick = () => printDoc(vertrag ? vertragHTML(ev) : angebotHTML(ev), name);
  $("#waGo").onclick = () => { ev.verlauf ||= []; ev.verlauf.push({ datum: todayISO(), text: (vertrag ? "Vertrag" : "Angebot") + " per WhatsApp geschickt" });
    if (vertrag && ["Anfrage", "Angebot"].includes(ev.status)) setStatus(ev, "Vertrag"); else if (!vertrag && ev.status === "Anfrage") setStatus(ev, "Angebot"); save(); };
  $("#waZu").onclick = () => { closeModal(); eventPage(ev.id, vertrag ? "vertrag" : "angebot"); };
}
function waNumber(t) {
  let n = String(t || "").replace(/[^\d+]/g, "");
  if (n.startsWith("+")) n = n.slice(1); else if (n.startsWith("00")) n = n.slice(2); else if (n.startsWith("0")) n = "49" + n.slice(1);
  return n;
}
// Welche Nachricht passt gerade zum Stand der Anfrage?
function empfohleneVorlage(ev) {
  const d = ev.datum ? daysUntil(ev.datum) : null;
  if (ev.status === "Anfrage") return ev.typ === "Fotobox-Vermietung" ? "Fotobox-Anfrage" : "Erste Antwort auf Anfrage";
  if (ev.status === "Angebot") return "Angebot verschickt";
  if (ev.status === "Vertrag") return "Vertrag verschickt";
  if (ev.status === "Gebucht") return !ev.zahlung.anzahlung ? "Erinnerung Anzahlung" : d != null && d >= 0 && d <= 10 ? "Erinnerung eine Woche vorher" : !ev.vorgespraech?.datum ? "Vorgespräch vereinbaren" : d != null && d < 0 ? "Danke nach dem Event" : "";
  if (ev.status === "Erledigt") return "Danke nach dem Event";
  return "";
}
function tabNachrichten(ev, el) {
  const wa = t => ev.kunde.telefon ? `<a class="btn small wa" target="_blank" href="https://wa.me/${waNumber(ev.kunde.telefon)}?text=${encodeURIComponent(t)}">In WhatsApp öffnen</a>` : "";
  const ant = ev.antwort || {};
  const antwortCard = (ev.anfrageText || ev.notizen) ? `<div class="card" style="margin-bottom:16px;border-color:var(--accent)"><div class="head"><h2>✨ Persönliche Antwort auf die Anfrage</h2><button class="btn small" id="antNeu">↻ Neu schreiben</button></div>
    ${ant.status === "laeuft" ? `<p class="muted">Die KI schreibt gerade … <a href="#" id="antReload">aktualisieren</a></p>` : ant.text ? `<textarea id="antTxt" rows="7">${esc(ant.text)}</textarea>
    <div class="row" style="margin-top:8px"><button class="btn small" id="antCopy">Kopieren</button>${wa(ant.text)}<button class="btn small" id="antMail">✉ Als E-Mail</button></div>` : `<p class="muted">Noch keine Antwort geschrieben.</p>`}</div>` : "";
  el.innerHTML = antwortCard + `<div class="info">Tipp: „In WhatsApp öffnen“ öffnet den Chat mit dem fertigen Text. Du musst nur noch auf Senden drücken. ${ev.kunde.telefon ? "" : "<strong>Beim Kunden fehlt noch die Telefonnummer.</strong>"}</div>
  <div class="grid g2">${DB.vorlagen.whatsapp.map((t, i) => [t, i]).sort((a, b) => (b[0].name === empfohleneVorlage(ev)) - (a[0].name === empfohleneVorlage(ev))).map(([t, i]) => { const txt = fill(t.text, ev); const em = t.name === empfohleneVorlage(ev); return `<div class="card${em ? " empf" : ""}"><h3 style="margin-top:0">${esc(t.name)}${em ? `<span class="badge-empf">jetzt passend</span>` : ""}</h3><div class="tpl">${esc(txt)}</div>
  <div class="row"><button class="btn small" data-c="${i}">Kopieren</button>${ev.kunde.telefon ? `<a class="btn small wa" target="_blank" href="https://wa.me/${waNumber(ev.kunde.telefon)}?text=${encodeURIComponent(txt)}">In WhatsApp öffnen</a>` : ""}</div></div>`; }).join("")}
  <div class="card"><h3 style="margin-top:0">✨ Eigene Nachricht mit KI</h3><p class="small muted">Beschreib kurz, was du schreiben willst. Die lokale KI (Ollama) formuliert es locker im Du-Ton.</p>
  <textarea id="aiWish" rows="2" placeholder="z. B. Frag nach, ob sie die Location schon fest haben und ob es eine Lichtanlage vor Ort gibt"></textarea>
  <div class="row" style="margin-top:8px"><button class="btn small primary" id="aiGo">Entwurf schreiben</button></div><div id="aiOut"></div></div></div>`;
  $$("[data-c]", el).forEach(b => b.onclick = () => copy(fill(DB.vorlagen.whatsapp[b.dataset.c].text, ev)));
  $("#antNeu") && ($("#antNeu").onclick = async () => { $("#antNeu").textContent = "Schreibe …"; try { await antwortEntwurf(ev); } catch (e) { ev.antwort = { status: "fehler" }; toast(e.message); } tabNachrichten(ev, el); });
  $("#antReload") && ($("#antReload").onclick = e => { e.preventDefault(); tabNachrichten(ev, el); });
  $("#antTxt") && ($("#antTxt").oninput = e => { ev.antwort.text = e.target.value; save(); });
  $("#antCopy") && ($("#antCopy").onclick = () => copy(ev.antwort.text));
  $("#antMail") && ($("#antMail").onclick = () => mailto(ev, { betreff: "Re: deine Anfrage für den {{event.datum}}", text: ev.antwort.text }));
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
  <p class="small muted">Ein Klick legt Kunde und Rechnung als <strong>Entwurf</strong> in MeinBüro an. Dort prüfst du sie, schreibst sie fest und verschickst sie. Nummern, E-Rechnung und Export an WISO Steuer laufen so wie gewohnt über MeinBüro.</p>
  ${ev.zahlung.mbId ? `<div class="info">✅ In MeinBüro angelegt: Rechnung ${esc(ev.zahlung.rechnungNr || "")} ${ev.zahlung.mbStatus ? "· Status: " + esc(ev.zahlung.mbStatus) : ""}</div><div class="row"><a class="btn small" target="_blank" href="/api/mb/invoice-pdf/${esc(ev.zahlung.mbId)}">📄 Rechnung ansehen</a><a class="btn small" href="https://app.meinbuero.de" target="_blank">MeinBüro öffnen ↗</a></div>`
    : `<div class="row"><button class="btn primary" id="mbCreate">Rechnung in MeinBüro anlegen</button></div><div id="mbOut"></div>`}
  <details style="margin-top:12px"><summary class="small muted">Rechnungsdaten von Hand übertragen</summary>
  <div class="tpl small">${esc(rechnungText(ev))}</div>
  <div class="row"><button class="btn small" id="cp">Rechnungsdaten kopieren</button><a class="btn small" href="https://app.meinbuero.de" target="_blank">MeinBüro öffnen ↗</a></div>
  <label class="check"><input type="checkbox" data-p="zahlung.meinbuero"> Rechnung in MeinBüro erstellt</label>
  ${input("zahlung.rechnungNr", "Rechnungsnummer aus MeinBüro")}</details></div></div>`;
  bindFields(el, ev);
  $("#cp").onclick = () => copy(rechnungText(ev));
  $("#mbCreate") && ($("#mbCreate").onclick = async () => {
    const fehlt = [!ev.kunde.nachname && "Nachname", !ev.datum && "Datum", !ev.positionen.length && "Positionen", ev.positionen.some(p => p.preis == null || p.preis === "") && "Preise"].filter(Boolean);
    if (fehlt.length) return $("#mbOut").innerHTML = `<div class="note">Es fehlen noch: ${fehlt.join(", ")}.</div>`;
    if (!confirm(`Rechnung über ${eur(summe(ev))} für ${kundeName(ev)} als Entwurf in MeinBüro anlegen?`)) return;
    $("#mbCreate").disabled = true; $("#mbCreate").textContent = "Lege an …";
    const r = await fetch("/api/mb/invoice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kleinunternehmer: DB.settings.kleinunternehmer, event: { ...ev, datumText: fmtDate(ev.datum), anzahlungBezahlt: ev.zahlung.anzahlung, anzahlungText: eur(anzahlungBetrag(ev)) } }) }).then(r => r.json());
    if (r.error) { $("#mbOut").innerHTML = `<div class="note">${esc(r.error)}</div>`; $("#mbCreate").disabled = false; $("#mbCreate").textContent = "Rechnung in MeinBüro anlegen"; return; }
    Object.assign(ev.zahlung, { meinbuero: true, rechnungNr: r.number || "", mbId: r.id, mbStatus: r.state || "Entwurf" });
    ev.verlauf.push({ datum: todayISO(), text: `Rechnung ${r.number || ""} in MeinBüro angelegt${r.customerNew ? " (neuer Kunde)" : ""}` });
    save(); toast("Rechnung in MeinBüro angelegt"); eventPage(ev.id, "rechnung");
  });
}

/* ---------- Kalender ---------- */
const TYP_FARBE = { "Hochzeit": "#c2547a", "Geburtstag": "#3d7be0", "Firmenfeier": "#5b6474", "Fotobox-Vermietung": "#b8873b", "Sonstiges": "#2f9e7a" };
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function evChip(e, kurz) {
  const c = TYP_FARBE[e.typ] || "#888", fest = ["Gebucht", "Erledigt"].includes(e.status);
  return `<span class="ev" data-id="${e.id}" title="${esc(e.typ)} · ${esc(kundeName(e))} · ${esc(STATUS_LABEL[e.status])}${e.location ? " · " + esc(e.location) : ""}"
    style="background:${fest ? c : "#fff"};color:${fest ? "#fff" : c};border:1.5px ${fest ? "solid" : "dashed"} ${c}">${kurz ? "" : esc(e.beginn || "") + " "}${esc(kundeName(e))}${e.leistungen?.fotobox !== "nein" ? " 📸" : ""}</span>`;
}
function kalender(a, b) {
  const now = new Date();
  const view = ["jahr", "liste"].includes(a) ? a : "monat";
  const kalEvents = DB.events.filter(e => e.datum && e.status !== "Abgesagt");
  const legende = `<div class="row small" style="margin:0 0 14px;gap:14px">${Object.entries(TYP_FARBE).map(([t, c]) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${c};margin-right:4px"></span>${t}</span>`).join("")}
    <span class="muted">· ausgefüllt = gebucht, gestrichelt = noch offen</span></div>`;
  const tabs = `<div class="pipeline" style="margin:0">${[["monat", "Monat", "#/kalender"], ["jahr", "Jahr", `#/kalender/jahr/${now.getFullYear()}`], ["liste", "Liste", "#/kalender/liste"]].map(([k, l, h]) => `<button class="${view === k ? "on" : ""}" data-h="${h}">${l}</button>`).join("")}</div>`;
  let body = "", nav = "";
  if (view === "monat") {
    let [y, m] = (a || `${now.getFullYear()}-${now.getMonth() + 1}`).split("-").map(Number);
    const first = new Date(y, m - 1, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${m - 1}`, next = m === 12 ? `${y + 1}-1` : `${y}-${m + 1}`;
    const byDay = {}; kalEvents.forEach(e => (byDay[e.datum] ||= []).push(e));
    let cells = "";
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i); const iso = isoOf(d);
      cells += `<div class="day ${d.getMonth() !== m - 1 ? "other" : ""} ${iso === todayISO() ? "today" : ""}" data-day="${iso}"><strong>${d.getDate()}</strong>${(byDay[iso] || []).map(e => evChip(e)).join("")}</div>`;
    }
    const n = kalEvents.filter(e => e.datum.startsWith(`${y}-${String(m).padStart(2, "0")}`)).length;
    nav = `<a class="btn" href="#/kalender/${prev}">‹</a><strong style="min-width:170px;text-align:center">${first.toLocaleDateString("de-DE", { month: "long", year: "numeric" })} <span class="muted small">(${n})</span></strong><a class="btn" href="#/kalender/${next}">›</a><a class="btn small" href="#/kalender">Heute</a>`;
    body = `<div class="cal">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(d => `<div class="dow">${d}</div>`).join("")}${cells}</div>`;
  } else if (view === "jahr") {
    const y = Number(b) || now.getFullYear();
    const byDay = {}; kalEvents.forEach(e => (byDay[e.datum] ||= []).push(e));
    const yearEvents = kalEvents.filter(e => e.datum.startsWith(y + "-"));
    const months = [];
    for (let m = 0; m < 12; m++) {
      const first = new Date(y, m, 1), off = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
      let cells = "<span></span>".repeat(off);
      for (let d = 1; d <= days; d++) {
        const iso = isoOf(new Date(y, m, d)), evs = byDay[iso] || [];
        const e = evs[0], c = e ? TYP_FARBE[e.typ] || "#888" : "", fest = e && ["Gebucht", "Erledigt"].includes(e.status);
        cells += `<span class="yd${iso === todayISO() ? " t" : ""}${e ? " has" : ""}" ${e ? `data-id="${e.id}" title="${evs.map(x => esc(x.typ + ": " + kundeName(x))).join(" | ")}" style="background:${fest ? c : "#fff"};color:${fest ? "#fff" : c};border-color:${c}"` : ""}>${d}</span>`;
      }
      const cnt = yearEvents.filter(e => Number(e.datum.slice(5, 7)) === m + 1).length;
      months.push(`<div class="card ym"><a href="#/kalender/${y}-${m + 1}" class="ymh"><strong>${first.toLocaleDateString("de-DE", { month: "long" })}</strong>${cnt ? `<span class="badge b-Gebucht">${cnt}</span>` : ""}</a>
        <div class="ygrid">${["M", "D", "M", "D", "F", "S", "S"].map(x => `<span class="muted">${x}</span>`).join("")}${cells}</div></div>`);
    }
    const geb = yearEvents.filter(e => ["Gebucht", "Erledigt"].includes(e.status));
    nav = `<a class="btn" href="#/kalender/jahr/${y - 1}">‹</a><strong style="min-width:90px;text-align:center">${y}</strong><a class="btn" href="#/kalender/jahr/${y + 1}">›</a>`;
    body = `<div class="grid g4" style="margin-bottom:16px"><div class="card"><div class="small muted">Events ${y}</div><div style="font-size:26px;font-weight:700">${yearEvents.length}</div></div>
      <div class="card"><div class="small muted">Davon gebucht</div><div style="font-size:26px;font-weight:700">${geb.length}</div></div>
      <div class="card"><div class="small muted">Hochzeiten</div><div style="font-size:26px;font-weight:700">${yearEvents.filter(e => e.typ === "Hochzeit").length}</div></div>
      <div class="card"><div class="small muted">Umsatz gebucht</div><div style="font-size:26px;font-weight:700">${eur(geb.reduce((s, e) => s + summe(e), 0))}</div></div></div>
      <div class="ycal">${months.join("")}</div>`;
  } else {
    const ab = todayISO();
    const list = kalEvents.filter(e => e.datum >= ab).sort((x, y) => x.datum.localeCompare(y.datum));
    const groups = {};
    list.forEach(e => (groups[e.datum.slice(0, 7)] ||= []).push(e));
    nav = `<span class="muted small">${list.length} kommende Events</span>`;
    body = Object.entries(groups).map(([ym, evs]) => `<h3>${new Date(ym + "-01T12:00").toLocaleDateString("de-DE", { month: "long", year: "numeric" })} <span class="muted small">(${evs.length})</span></h3>
      <div class="card" style="padding:4px 16px">${evs.map(e => `<div class="list-item" data-id="${e.id}"><div class="row" style="flex-wrap:nowrap">
      <div class="date-chip" style="background:${TYP_FARBE[e.typ]}22;color:${TYP_FARBE[e.typ]}">${new Date(e.datum + "T12:00").getDate()}<small>${new Date(e.datum + "T12:00").toLocaleDateString("de-DE", { weekday: "short" })}</small></div>
      <div><strong>${esc(e.typ)}: ${esc(kundeName(e))}</strong><div class="small muted">${esc(e.location || "Ort offen")}${e.beginn ? " · " + esc(e.beginn) + (e.ende ? "–" + esc(e.ende) : "") + " Uhr" : ""}${e.personen ? " · " + esc(e.personen) + " Gäste" : ""}${e.leistungen?.fotobox !== "nein" ? " · 📸 Fotobox" : ""}</div></div></div>
      <div class="right">${badge(e.status)}<div class="small muted" style="margin-top:4px">noch ${daysUntil(e.datum)} Tage</div></div></div>`).join("")}</div>`).join("") || `<div class="card empty">Keine kommenden Events</div>`;
  }
  const feed = `${location.origin}/calendar.ics`;
  app.innerHTML = `<div class="head"><div><h1>Kalender</h1><p class="sub">${view === "monat" ? "Klick auf ein Event öffnet es, Doppelklick auf einen Tag legt eine Anfrage an." : view === "jahr" ? "Jahresüberblick: farbige Tage haben Events. Klick auf einen Monat öffnet ihn." : "Alle kommenden Events nach Monaten."}</p></div>
  <div class="row">${tabs}${nav}</div></div>${legende}${body}
  <div class="card" style="margin-top:18px"><h2>In Apple Kalender anzeigen</h2>
  <p class="small">In Apple Kalender: <strong>Ablage → Neues Kalenderabonnement…</strong> und diese Adresse einfügen. Alle Events mit Ort und Notizen erscheinen dann dort und aktualisieren sich automatisch, solange das Dashboard läuft.</p>
  <div class="row"><code>${esc(feed)}</code><button class="btn small" id="cpFeed">Adresse kopieren</button><a class="btn small" href="/calendar.ics" download="dj-hendrix.ics">Als Datei herunterladen</a></div></div>`;
  $$("[data-h]", app).forEach(x => x.onclick = () => go(x.dataset.h));
  $$(".ev, .yd.has, .list-item[data-id]", app).forEach(e => e.onclick = ev => { ev.stopPropagation(); ev.preventDefault(); go("#/event/" + e.dataset.id); });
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
  $(".head", app).insertAdjacentHTML("beforeend", `<button class="btn" id="mbSync">↻ Zahlungsstatus aus MeinBüro holen</button>`);
  $("#mbSync").onclick = async () => {
    $("#mbSync").textContent = "Gleiche ab …";
    const r = await fetch("/api/mb/invoices").then(r => r.json());
    if (r.error) { toast(r.error); $("#mbSync").textContent = "↻ Zahlungsstatus aus MeinBüro holen"; return; }
    let n = 0;
    for (const e of DB.events) {
      const inv = r.invoices.find(i => (e.zahlung.mbId && String(i.id) === String(e.zahlung.mbId)) || (e.zahlung.rechnungNr && i.number === e.zahlung.rechnungNr));
      if (!inv) continue;
      e.zahlung.mbId ||= inv.id; e.zahlung.mbStatus = inv.state;
      if (inv.state === "paid" || inv.outstanding === 0) { if (!e.zahlung.rest) n++; e.zahlung.anzahlung = true; e.zahlung.rest = true; }
    }
    save(); toast(`Abgleich fertig, ${n} Zahlung(en) neu als bezahlt markiert`); rechnungen();
  };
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
// Leiste mit Sprungzielen zu allen Bereichen einer langen Seite
function unterschriftPad(S) {
  const c = $("#sigPad"), x = c.getContext("2d"); let zieht = false, leer = true;
  x.lineWidth = 2.6; x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#1a2340";
  const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.onpointerdown = e => { zieht = true; leer = false; c.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...pt(e)); };
  c.onpointermove = e => { if (zieht) { x.lineTo(...pt(e)); x.stroke(); } };
  c.onpointerup = c.onpointercancel = () => { zieht = false; };
  $("#sigClear").onclick = () => { x.clearRect(0, 0, c.width, c.height); leer = true; };
  // nur den gezeichneten Bereich speichern, transparent
  const zuschneiden = src => { const d = src.getContext("2d").getImageData(0, 0, src.width, src.height).data; let a = src.width, b = src.height, cc = 0, dd = 0;
    for (let yy = 0; yy < src.height; yy++) for (let xx = 0; xx < src.width; xx++) if (d[(yy * src.width + xx) * 4 + 3] > 20) { a = Math.min(a, xx); b = Math.min(b, yy); cc = Math.max(cc, xx); dd = Math.max(dd, yy); }
    if (cc <= a) return null; const o = document.createElement("canvas"); o.width = cc - a + 12; o.height = dd - b + 12; o.getContext("2d").drawImage(src, a - 6, b - 6, o.width, o.height, 0, 0, o.width, o.height); return o.toDataURL("image/png"); };
  $("#sigSave").onclick = () => { if (leer) return toast("Erst im Feld unterschreiben"); const u = zuschneiden(c); if (!u) return; S.unterschrift = u; save(); toast("Unterschrift gespeichert"); einstellungen(); };
  // Foto: Papier weiß machen, nur die Tinte behalten
  $("#sigFile").onchange = e => { const f = e.target.files[0]; if (!f) return; const img = new Image(); img.onload = () => {
    const k = Math.min(1, 900 / img.width), t = document.createElement("canvas"); t.width = img.width * k; t.height = img.height * k; const g = t.getContext("2d"); g.drawImage(img, 0, 0, t.width, t.height);
    const id = g.getImageData(0, 0, t.width, t.height), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const hell = (d[i] + d[i + 1] + d[i + 2]) / 3; if (hell > 150) d[i + 3] = 0; else { d[i] = 26; d[i + 1] = 35; d[i + 2] = 64; d[i + 3] = Math.min(255, (150 - hell) * 3); } }
    g.putImageData(id, 0, 0); const u = zuschneiden(t); if (!u) return toast("Auf dem Bild war keine Unterschrift zu erkennen");
    S.unterschrift = u; save(); toast("Unterschrift gespeichert"); einstellungen(); }; img.src = URL.createObjectURL(f); };
  $("#sigDel") && ($("#sigDel").onclick = () => { S.unterschrift = ""; save(); einstellungen(); });
}
function sprungLeiste() {
  const hs = $$(".card > h2, .card > .head > h2", app); if (hs.length < 4) return;
  hs.forEach((h, i) => h.closest(".card").id ||= "abschnitt" + i);
  $(".head", app).insertAdjacentHTML("afterend", `<div class="jump">${hs.map(h => `<a href="#" data-j="${h.closest(".card").id}">${esc(h.textContent)}</a>`).join("")}</div>`);
  $$(".jump a", app).forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById(a.dataset.j).scrollIntoView({ behavior: "smooth", block: "start" }); });
}
async function einstellungen() {
  const S = DB.settings;
  app.innerHTML = `<div class="head"><div><h1>Einstellungen</h1><p class="sub">Deine Grunddaten. Einmal eintragen, überall verwendet.</p></div></div>
  <div class="grid g2"><div class="card"><h2>Dein Business</h2>${input("firma.name", "Name")}${input("firma.inhaber", "Inhaber (für Rechnungen/Verträge)")}
  ${input("firma.strasse", "Straße")}<div class="f2">${input("firma.plz", "PLZ")}${input("firma.ort", "Ort")}</div>
  <div class="f2">${input("firma.email", "E-Mail")}${input("firma.telefon", "Telefon")}</div><div class="f2">${input("firma.web", "Website")}${input("firma.instagram", "Instagram")}</div>
  ${input("firma.steuernr", "Steuernummer")}<label class="check"><input type="checkbox" data-p="kleinunternehmer"> Kleinunternehmer nach § 19 UStG</label></div>
  <div class="card"><h2>Bank &amp; Zahlung</h2>${input("firma.iban", "IBAN")}<div class="f2">${input("firma.bic", "BIC")}${input("firma.bank", "Bank")}</div>
  <div class="f2">${input("anzahlungProzent", "Anzahlung in %", "number")}${input("anzahlungFaelligTage", "Anzahlung fällig nach (Tagen)", "number")}</div>
  <div class="f2">${input("restFaelligTageNach", "Rest fällig (Tage nach Event)", "number")}${input("angebotGueltigTage", "Angebot gültig (Tage)", "number")}</div>
  ${input("verlaengerung", "Verlängerungsstunde (Text oder Betrag)")}
  <h3>Logo</h3><div class="row"><img src="${logoUrl()}" style="max-height:60px"><input type="file" id="logo" accept="image/*" style="max-width:260px">${S.logo ? `<button class="btn small" id="logoDel">Standard-Logo nutzen</button>` : ""}</div></div>
  <div class="card" style="grid-column:1/-1"><h2>Deine Unterschrift</h2>
  <p class="small muted">Wird automatisch mit Ort und Datum in jeden Vertrag gesetzt. Sie bleibt nur auf diesem Mac. Zeichne mit Maus oder Trackpad (auf dem Trackpad: Taste gedrückt halten und ziehen) oder lade ein Foto deiner Unterschrift hoch (am besten schwarz auf weißem Papier).</p>
  <div class="row" style="align-items:flex-start;gap:16px"><div><canvas id="sigPad" width="520" height="160" style="border:1px dashed #bbb;border-radius:8px;background:#fff;touch-action:none;cursor:crosshair;max-width:100%"></canvas>
  <div class="row" style="margin-top:6px"><button class="btn small primary" id="sigSave">Unterschrift übernehmen</button><button class="btn small" id="sigClear">Feld leeren</button>
  <label class="btn small" style="cursor:pointer">Bild hochladen<input type="file" id="sigFile" accept="image/*" style="display:none"></label></div></div>
  <div><div class="small muted">Aktuell im Vertrag:</div>${S.unterschrift ? `<img src="${S.unterschrift}" style="max-height:70px;display:block;margin:6px 0;background:#fff"><button class="btn small danger" id="sigDel">Entfernen</button>` : `<div class="small" style="margin-top:6px">Noch keine. Im Vertrag bleibt die Linie leer.</div>`}</div></div></div>
  <div class="card" style="grid-column:1/-1"><div class="head"><h2>Preisliste</h2><button class="btn small" id="katAdd">+ Position</button></div>
  <p class="small muted">Leer lassen = „nach Absprache“. Diese Preise landen automatisch in neuen Angeboten.</p>
  <table>${S.katalog.map((k, i) => `<tr><td><input data-p="katalog.${i}.name">${k.inhalt ? `<textarea data-inh="${i}" rows="${k.inhalt.length + 1}" class="small" style="margin-top:4px" placeholder="Inhalt, eine Zeile pro Punkt">${esc(k.inhalt.join("\n"))}</textarea>` : ""}</td><td style="width:120px;vertical-align:top"><input type="number" step="0.01" data-p="katalog.${i}.preis" placeholder="offen"></td><td style="width:40px;vertical-align:top"><button class="btn small" data-kdel="${i}">✕</button></td></tr>`).join("")}</table>
  <p class="small muted">Paketinhalte erscheinen im Angebot und im Vertrag. Wer ein DJ-Paket und die Fotobox bucht, bekommt Requisiten, Hintergründe und Drucklayout automatisch gratis.</p></div>
  <div class="card" id="mbCard"><h2>WISO MeinBüro</h2><div id="mbState" class="small muted">Prüfe …</div>
  <details><summary class="small">So richtest du es einmalig ein</summary><ol class="small">
  <li>In <a href="https://app.meinbuero.de" target="_blank">MeinBüro</a> anmelden → <strong>Marktplatz → Eigene Erweiterungen → Erweiterung erstellen</strong> (Herausgeber-Angaben ausfüllen).</li>
  <li>„+ Erweiterung erstellen“, Name z. B. „DJ Dashboard“, als <strong>Callback-URL</strong> eintragen: <code>${location.origin}/meinbuero/callback</code></li>
  <li><strong>API-Key generieren</strong> und Key und Secret unten eintragen.</li>
  <li>Unter <strong>API-Zugriffe</strong> mindestens Kunden und Rechnungen anhaken, dann <strong>Als Entwurf speichern</strong>.</li>
  <li><strong>Erweiterung testen</strong> klicken: MeinBüro leitet zurück zum Dashboard und die Ownership-ID wird automatisch gespeichert.</li></ol></details>
  <div class="f2"><div><label>API-Key</label><input id="mbKey" type="password" autocomplete="off" placeholder="nur lokal gespeichert"></div><div><label>API-Secret</label><input id="mbSecret" type="password" autocomplete="off" placeholder="nur lokal gespeichert"></div></div>
  <label>Ownership-ID (kommt automatisch über „Erweiterung testen“)</label><input id="mbOwn" autocomplete="off">
  <div class="row" style="margin-top:10px"><button class="btn small primary" id="mbSave">Speichern</button><button class="btn small" id="mbTest">Verbindung testen</button></div></div>
  <div class="card" id="msCard"><h2>Postfach</h2><div id="mailState" class="small muted">Prüfe …</div>
  <label>Mails abrufen über</label><select data-p="mailQuelle" id="mailQuelle"><option value="apple">Apple Mail auf diesem Mac (empfohlen)</option><option value="microsoft">Microsoft direkt (nur mit eigener App-Registrierung)</option></select>
  <div id="appleBox"><ol class="small">
  <li>Öffne <strong>Systemeinstellungen → Internetaccounts → Account hinzufügen → Microsoft Exchange</strong> und melde dich mit deiner DJ-Adresse an. „Mail“ eingeschaltet lassen. (Ist das Konto schon in Apple Mail, überspringen.)</li>
  <li>Klick unten auf <strong>„Verbindung testen“</strong>. Der Mac fragt einmal, ob das Dashboard „Mail“ steuern darf: <strong>OK</strong> klicken.</li></ol>
  <p class="small muted">Das Dashboard liest nur den Posteingang von Apple Mail. Es sendet und löscht nichts. Weiterleitungen an deine private Adresse werden auch erkannt, wenn das Konto in Apple Mail ist.</p>
  <button class="btn small primary" id="appleTest">Verbindung testen</button></div>
  <label>Absender des Website-Formulars</label><input data-p="anfrageAbsender" placeholder="anfrage@hendrix-dj.de">
  <p class="small muted" style="margin-top:2px">Mails von dieser Adresse sind immer Anfragen und werden ohne KI direkt ausgelesen. Mehrere Adressen mit Komma trennen.</p>
  <label>Postfach automatisch prüfen alle … Tage</label><select data-p="mailIntervallTage">${[1, 2, 3, 7].map(n => `<option value="${n}">${n === 7 ? "7 (einmal pro Woche)" : n}</option>`).join("")}</select>
  <div id="msBox"><details><summary class="small">Anleitung Microsoft-Registrierung</summary><ol class="small">
  <li><a href="https://entra.microsoft.com" target="_blank">entra.microsoft.com</a> öffnen (funktioniert nur mit einem Konto, das Zugriff auf ein Microsoft-Verzeichnis hat).</li>
  <li><strong>App-Registrierungen → + Neue Registrierung</strong>, Kontotyp „Organisationsverzeichnis und persönliche Microsoft-Konten“, Umleitungs-URI leer.</li>
  <li>Unter <strong>Authentifizierung</strong> „Öffentliche Clientflows zulassen“ auf Ja.</li>
  <li>Anwendungs-ID unten eintragen und „Mit Hotmail verbinden“.</li></ol></details>
  <div id="msState" class="small muted"></div>
  <label>Anwendungs-ID (Client-ID)</label><input id="msClient" autocomplete="off" placeholder="z. B. 1a2b3c4d-…">
  <div class="row" style="margin-top:10px"><button class="btn small" id="msSave">Speichern</button><button class="btn small primary" id="msLogin">Mit Hotmail verbinden</button><button class="btn small danger" id="msLogout">Trennen</button></div><div id="msCode"></div></div></div>
  <div class="card"><h2>Argumente fürs Gespräch</h2><p class="small muted" style="margin-top:-6px">Erscheinen im Leitfaden fürs Vorgespräch beim jeweiligen Thema. Ein Punkt pro Zeile.</p>
  ${LEITFADEN.map(s => `<label>${esc(s.t)}</label><textarea data-arg="${s.id}" rows="3">${esc((S.argumente?.[s.id] || []).join("\n"))}</textarea>`).join("")}</div>
  <div class="card" id="updCard"><h2>Updates</h2><div id="updInfo" class="small muted">Prüfe auf neue Version …</div>
  <div class="row" style="margin-top:10px"><button class="btn small" id="updCheck">Nach Updates suchen</button><button class="btn small primary hidden" id="updGo">⬇︎ Update holen</button></div>
  <details style="margin-top:10px"><summary class="small">Nur nötig, wenn dein GitHub-Repository privat ist</summary>
  <ol class="small"><li>Öffne <a href="https://github.com/settings/personal-access-tokens/new" target="_blank">github.com → Neuer Zugangsschlüssel</a>.</li>
  <li>Name z. B. „DJ Dashboard Update“, Ablauf so lang wie möglich, bei <strong>Repository access</strong> „Only select repositories“ → <strong>dj-hendrix-dashboard</strong>.</li>
  <li>Bei <strong>Permissions → Contents</strong> „Read-only“ wählen, dann „Generate token“.</li>
  <li>Den Schlüssel hier einfügen und speichern. Er bleibt nur auf deinem Mac.</li></ol>
  <div class="row"><input id="ghTok" type="password" autocomplete="off" placeholder="github_pat_…" style="flex:1"><button class="btn small" id="ghTokSave">Speichern</button></div></details></div>
  <div class="card"><h2>Lokale KI (Ollama)</h2><p class="small muted">Wird für „E-Mail-Anfrage einfügen“ und KI-Nachrichten genutzt. Läuft komplett auf deinem Mac.</p>
  <label>Modell</label><select data-p="ollamaModel" id="model"><option value="">wird geladen …</option></select><div id="ollamaInfo" class="small muted"></div>
  <h3>Datensicherung</h3><p class="small muted">Alle Daten liegen auf deinem Mac unter <code>~/Library/Application Support/DJ-Hendrix-Dashboard</code>, mit täglicher automatischer Sicherung. Updates der App löschen sie nicht.</p>
  <div class="row"><button class="btn small" id="exp">Sicherung herunterladen</button><label class="btn small">Sicherung einspielen<input type="file" id="imp" accept=".json" class="hidden"></label></div></div></div>`;
  bindFields(app, S);
  $("#logo").onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { S.logo = r.result; save(); einstellungen(); route(); }; r.readAsDataURL(f); };
  unterschriftPad(S);
  $("#logoDel") && ($("#logoDel").onclick = () => { S.logo = ""; save(); einstellungen(); });
  $$("[data-arg]", app).forEach(t => t.onchange = () => { S.argumente ||= {}; S.argumente[t.dataset.arg] = t.value.split("\n").map(x => x.trim()).filter(Boolean); save(); });
  $$("[data-inh]", app).forEach(t => t.onchange = () => { S.katalog[t.dataset.inh].inhalt = t.value.split("\n").map(x => x.trim()).filter(Boolean); save(); });
  $("#katAdd").onclick = () => { S.katalog.push({ id: uid(), name: "Neue Leistung", preis: null }); save(); einstellungen(); };
  $$("[data-kdel]", app).forEach(b => b.onclick = () => { S.katalog.splice(b.dataset.kdel, 1); save(); einstellungen(); });
  $("#exp").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(DB, null, 1)], { type: "application/json" })); a.download = `dj-hendrix-sicherung-${todayISO()}.json`; a.click(); };
  $("#imp").onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { if (JSON.parse(t).format === "dj-hendrix-dashboard/events") return termineImportieren(f); if (!confirm("Alle aktuellen Daten durch die Sicherung ersetzen?")) return; DB = JSON.parse(t); save(true).then(() => location.reload()); }); };
  setupIntegrations();
  setupUpdates();
  sprungLeiste();
  const r = await fetch("/api/ollama/models").then(r => r.json()).catch(() => ({ models: [] }));
  const sel = $("#model"); if (!sel) return;
  sel.innerHTML = r.models.length ? r.models.map(m => `<option>${esc(m)}</option>`).join("") : `<option value="">Kein Modell gefunden</option>`;
  if (r.models.length && !r.models.includes(S.ollamaModel)) { S.ollamaModel = r.models[0]; save(); }
  sel.value = S.ollamaModel;
  $("#ollamaInfo").innerHTML = r.models.length ? "Ollama läuft ✅" : `<button class="btn small primary" id="aiSetup">KI automatisch einrichten</button> <span class="muted">startet Ollama und lädt das Modell (einmalig, ca. 5 GB)</span>`;
  $("#aiSetup") && ($("#aiSetup").onclick = async () => { await fetch("/api/ollama/setup", { method: "POST" }); setTimeout(() => aiBanner($("#ollamaInfo")), 800); });
  if (!r.models.length) aiBanner($("#ollamaInfo"));
}

async function setupIntegrations() {
  const post = (u, b) => fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b || {}) }).then(r => r.json());
  const mbState = async test => {
    const st = await fetch("/api/mb/status" + (test ? "?test=1" : "")).then(r => r.json());
    if (!$("#mbState")) return;
    $("#mbState").innerHTML = !st.configured ? `Noch nicht eingerichtet${st.hasKey && !st.hasOwnership ? " – es fehlt noch die Ownership-ID („Erweiterung testen“ in MeinBüro klicken)" : ""}.`
      : test ? (st.ok ? `✅ Verbunden (${esc(st.user)})` : `❌ ${esc(st.error)}`) : "Eingerichtet. Zum Prüfen „Verbindung testen“ klicken.";
  };
  mbState(false);
  $("#mbSave").onclick = async () => { const b = { apiKey: $("#mbKey").value || undefined, apiSecret: $("#mbSecret").value || undefined, ownershipId: $("#mbOwn").value || undefined }; Object.keys(b).forEach(k => b[k] === undefined && delete b[k]); await post("/api/mb/config", b); $("#mbKey").value = $("#mbSecret").value = $("#mbOwn").value = ""; toast("Gespeichert"); mbState(false); };
  $("#mbTest").onclick = () => { $("#mbState").textContent = "Teste …"; mbState(true); };
  const msState = async () => {
    const st = await fetch("/api/ms/status").then(r => r.json());
    if (!$("#msState")) return st;
    $("#msState").innerHTML = st.connected ? `✅ Verbunden${st.account ? " mit " + esc(st.account) : ""}. Mails findest du unter <a href="#/postfach">Postfach</a>.` : st.clientId ? "Client-ID gespeichert, noch nicht verbunden." : "Noch nicht eingerichtet.";
    const L = st.login || {};
    $("#msCode").innerHTML = L.status === "waiting" ? `<div class="info">Öffne <a href="${esc(L.url)}" target="_blank">${esc(L.url)}</a> und gib diesen Code ein: <strong style="font-size:18px;letter-spacing:2px">${esc(L.code)}</strong> <button class="btn small" id="msCopy">Code kopieren</button></div>` : L.status === "error" ? `<div class="note">${esc(L.message)}</div>` : "";
    $("#msCopy") && ($("#msCopy").onclick = () => copy(L.code));
    return st;
  };
  const showSrc = () => { const ap = $("#mailQuelle").value !== "microsoft"; $("#appleBox").classList.toggle("hidden", !ap); $("#msBox").classList.toggle("hidden", ap); };
  $("#mailQuelle").addEventListener("change", () => { showSrc(); mailState(); });
  showSrc();
  const mailState = async () => { const m = await fetch("/api/mail/status").then(r => r.json()); if ($("#mailState")) $("#mailState").innerHTML = m.connected ? `✅ Verbunden (${esc(m.account || m.source)}). Mails findest du unter <a href="#/postfach">Postfach</a>.` : "Noch nicht verbunden."; };
  mailState();
  $("#appleTest").onclick = async () => {
    await save(true);
    $("#appleTest").textContent = "Teste … (ggf. Nachfrage des Mac bestätigen)"; $("#appleTest").disabled = true;
    const r = await fetch("/api/mail/test", { method: "POST" }).then(r => r.json());
    $("#appleTest").textContent = "Verbindung testen"; $("#appleTest").disabled = false;
    if (r.error) $("#mailState").innerHTML = `<span style="color:var(--bad)">❌ ${esc(r.error)}</span>`; else { toast(`Verbunden, ${r.count} Mails der letzten 7 Tage gefunden`); mailState(); }
  };
  let st = await msState();
  $("#msSave").onclick = async () => { await post("/api/ms/config", { clientId: $("#msClient").value }); $("#msClient").value = ""; toast("Gespeichert"); msState(); };
  $("#msLogout").onclick = async () => { await post("/api/ms/logout"); msState(); };
  $("#msLogin").onclick = async () => {
    if ($("#msClient").value) await post("/api/ms/config", { clientId: $("#msClient").value });
    const r = await post("/api/ms/login"); if (r.error) return toast(r.error);
    window.open(r.url, "_blank");
    const poll = async () => { st = await msState(); if (st.login?.status === "waiting" && $("#msCode")) setTimeout(poll, 3000); else if (st.connected) toast("Hotmail verbunden 🎉"); };
    poll();
  };
}

/* ---------- KI: E-Mail-Anfrage auslesen ---------- */
async function ollama(prompt, json = false) {
  if (!DB.settings.ollamaModel) {
    const r = await fetch("/api/ollama/models").then(r => r.json());
    if (!r.models?.length) { fetch("/api/ollama/setup", { method: "POST" }); throw new Error("Die KI wird gerade eingerichtet (einmaliger Download). Den Fortschritt siehst du auf der Übersicht. Bitte gleich noch einmal versuchen."); }
    DB.settings.ollamaModel = r.models[0]; save();
  }
  const r = await fetch("/api/ollama/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: DB.settings.ollamaModel, prompt, json }) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error || "KI-Fehler");
  return d.text;
}
const formAbsender = () => String(DB.settings.anfrageAbsender ?? "anfrage@hendrix-dj.de").toLowerCase().split(/[,;\s]+/).filter(Boolean);
const istFormular = m => !!m?.from && formAbsender().includes(m.from.toLowerCase());
async function formularLesen(m) {
  const r = await fetch("/api/parse-form", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: m.text, replyTo: m.replyTo || "" }) }).then(r => r.json()).catch(() => ({}));
  return r.result && (r.result.vorname || r.result.email) ? r.result : null;
}
// Gibt es zu dieser Anfrage schon ein Event (z. B. aus dem Termin-Import)? Dann nicht doppelt anlegen.
function vorhandenesEvent(j) {
  const mail = (j.email || "").toLowerCase(), name = `${j.vorname || ""} ${j.nachname || ""}`.trim().toLowerCase();
  return DB.events.find(e => e.datum && e.datum === j.datum && ((mail && (e.kunde.email || "").toLowerCase() === mail) || (name && kundeName(e).toLowerCase() === name)));
}
async function anfrageAusText(txt, meta = {}) {
  let j = istFormular(meta) ? await formularLesen(meta) : null;
  if (j) {
    const da = vorhandenesEvent(j);
    if (da) { if (!da.kunde.email && j.email) da.kunde.email = j.email; if (!da.kunde.telefon && j.telefon) da.kunde.telefon = j.telefon; da.verlauf ||= []; da.verlauf.push({ datum: todayISO(), text: "Website-Anfrage aus dem Postfach zugeordnet" }); da.anfrageText ||= txt; save(); return da; }
  } else {
  const out = await ollama(`Lies die folgende Anfrage an einen DJ und gib NUR JSON zurück mit diesen Feldern (leere Zeichenkette, wenn unbekannt):
{"vorname":"","nachname":"","email":"","telefon":"","strasse":"","plz":"","ort":"","typ":"Hochzeit|Geburtstag|Firmenfeier|Fotobox-Vermietung|Sonstiges","datum":"YYYY-MM-DD","beginn":"HH:MM","ende":"HH:MM","location":"","locationAdresse":"","personen":"","fotobox":"nein|digital|druck","besonderheiten":"","partner1":"","partner2":""}
Heute ist ${(meta.received || todayISO()).slice(0, 10)}. Wenn kein Jahr genannt ist, nimm das nächste passende Datum in der Zukunft.
${meta.from ? `Absender: ${meta.fromName || ""} <${meta.from}>` : ""}
Anfrage:
"""${txt}"""`, true);
  j = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  }
  const e = newEvent({
    typ: TYPEN.includes(j.typ) ? j.typ : "Sonstiges", datum: /^\d{4}-\d\d-\d\d$/.test(j.datum) ? j.datum : "", beginn: /^\d\d:\d\d$/.test(j.beginn) ? j.beginn : "", ende: /^\d\d:\d\d$/.test(j.ende) ? j.ende : "",
    location: j.location || "", locationAdresse: j.locationAdresse || "", personen: String(j.personen || "").replace(/\D/g, ""), besonderheiten: j.besonderheiten || "",
    notizen: "Original-Anfrage:\n" + txt, quelle: j.quelle || "E-Mail", created: (meta.received || todayISO()).slice(0, 10)
  });
  Object.assign(e.kunde, { vorname: j.vorname || "", nachname: j.nachname || "", email: j.email || meta.replyTo || (istFormular(meta) ? "" : meta.from) || "", telefon: j.telefon || "", strasse: j.strasse || "", plz: j.plz || "", ort: j.ort || "" });
  if (["digital", "druck"].includes(j.fotobox)) e.leistungen.fotobox = j.fotobox;
  if (e.typ === "Fotobox-Vermietung") { e.leistungen.dj = false; e.leistungen.technik = false; if (e.leistungen.fotobox === "nein") e.leistungen.fotobox = "digital"; }
  Object.assign(e.hochzeit, { partner1: j.partner1 || "", partner2: j.partner2 || "", musikwuensche: j.musik || "" });
  e.positionen = vorschlagPositionen(e);
  e.verlauf = [{ datum: todayISO(), text: j.quelle === "Website" ? "Website-Anfrage aus dem Postfach übernommen" : meta.from ? "Anfrage aus dem Postfach übernommen" : "Anfrage per KI aus Nachricht angelegt" }];
  e.anfrageText = txt;
  DB.events.push(e); save();
  antwortEntwurf(e).catch(() => {}); // persönliche Antwort im Hintergrund vorbereiten
  return e;
}
async function antwortEntwurf(e) {
  e.antwort = { status: "laeuft" }; save();
  let txt;
  try { txt = await ollama(`Du bist ${DB.settings.firma.name}, ein DJ aus ${DB.settings.firma.ort}. Schreibe eine persönliche, kurze Antwort (WhatsApp-tauglich, Du-Ton, 4–7 Sätze, 1–2 Emojis) auf diese Anfrage.
Bedanke dich mit Namen, geh konkret auf Datum, Anlass, Ort und Wünsche ein, sag dass du gern ein Angebot schickst, und frag nur nach Infos, die noch fehlen (z. B. Location, Uhrzeit, Gästezahl).
${e.leistungen.fotobox !== "nein" || /fotobox/i.test(e.anfrageText || "") ? "Erwähne kurz die Fotobox-Optionen (digital 200 €, mit 300 Ausdrucken 250 €, Requisiten +30 €)." : "Erwähne am Ende kurz, dass es auch eine Fotobox gibt."}
Unterschreibe mit "${DB.settings.firma.name}". Gib nur die Nachricht aus.
Anfrage:
"""${e.anfrageText || e.notizen}"""`); } catch (err) { e.antwort = { status: "fehler" }; save(); throw err; }
  e.antwort = { status: "fertig", text: txt.trim(), datum: todayISO() }; save();
  return e.antwort.text;
}
// Termine aus einer Importdatei ({format: "dj-hendrix-dashboard/events", events: [...]}) hinzufügen.
// Vorhandene Einträge bleiben unverändert; schon importierte oder gleiche Termine werden übersprungen.
async function termineImportieren(file) {
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { return toast("Die Datei konnte nicht gelesen werden"); }
  if (data.format !== "dj-hendrix-dashboard/events" || !Array.isArray(data.events)) return toast("Das ist keine Termin-Importdatei");
  const key = e => `${e.datum}|${kundeName(e).toLowerCase()}`;
  const have = new Set(DB.events.flatMap(e => [e.id, key(e)]));
  const neu = data.events.filter(e => !have.has(e.id) && !have.has(key(e)));
  const skip = data.events.length - neu.length;
  if (!neu.length) return toast("Alle Termine sind schon im Dashboard");
  if (!confirm(`${neu.length} Termine ins Dashboard übernehmen?${skip ? ` (${skip} sind schon vorhanden und werden übersprungen)` : ""}`)) return;
  for (const e of neu) {
    const base = newEvent();
    DB.events.push({ ...base, ...e, kunde: { ...base.kunde, ...e.kunde }, leistungen: { ...base.leistungen, ...e.leistungen },
      hochzeit: { ...base.hochzeit, ...e.hochzeit }, zahlung: { ...base.zahlung, ...e.zahlung },
      vertrag: { ...base.vertrag, manuell: false, text: "", ...e.vertrag }, positionen: e.positionen || [], verlauf: e.verlauf || base.verlauf });
  }
  await save(true);
  toast(`${neu.length} Termine übernommen`);
  if (location.hash.startsWith("#/events")) route(); else go("#/events");
}

function aiImport() {
  modal(`<h2>✨ E-Mail-Anfrage einfügen</h2><p class="small muted">Kopiere die Anfrage aus deinem Postfach (oder eine WhatsApp-Nachricht) hier hinein. Die lokale KI liest Name, Datum, Ort usw. heraus, legt die Anfrage samt Angebot an und schreibt dir eine persönliche Antwort vor. Nichts verlässt deinen Mac.</p>
  <textarea id="mailTxt" rows="12" placeholder="Hallo, wir heiraten am 14.06.2027 in der Scheune XY in Gifhorn …"></textarea>
  <div class="row" style="margin-top:12px"><button class="btn primary" id="mGo">Auslesen und anlegen</button><button class="btn" id="mManual">Ohne KI anlegen</button><button class="btn" id="mClose">Abbrechen</button></div><div id="mOut"></div>`);
  $("#mClose").onclick = closeModal;
  $("#mManual").onclick = () => { const e = newEvent({ notizen: $("#mailTxt").value }); DB.events.push(e); save(); closeModal(); go("#/event/" + e.id); };
  $("#mGo").onclick = async () => {
    const txt = $("#mailTxt").value.trim(); if (!txt) return;
    $("#mOut").innerHTML = `<p class="small muted">Die KI liest die Anfrage … (kann beim ersten Mal 20–60 Sekunden dauern)</p>`;
    try { const e = await anfrageAusText(txt); closeModal(); toast("Anfrage angelegt – bitte kurz prüfen"); go("#/event/" + e.id); }
    catch (err) { $("#mOut").innerHTML = `<div class="note">${esc(err.message)}</div>`; }
  };
}

/* ---------- Postfach (Hotmail) ---------- */
let MAILS = null;
async function postfach() {
  DB.mail ||= { imported: {}, ignored: {}, klass: {} };
  const st = await fetch("/api/mail/status").then(r => r.json());
  const since = window._since || addDays(todayISO(), -90);
  app.innerHTML = `<div class="head"><div><h1>Postfach</h1><p class="sub">Anfragen aus ${esc(st.account || "deinem Postfach")} direkt übernehmen.</p></div>
  ${st.connected ? `<div class="row"><label class="small muted" style="margin:0">Mails seit</label><input type="date" id="since" value="${since}" style="width:160px"><button class="btn" id="load">↻ Abrufen</button><select id="mFilter" style="width:auto"><option value="anfragen">Nur Anfragen</option><option value="web">Nur Website-Formular</option><option value="alle">Alle Mails</option></select><button class="btn primary" id="auto">✨ Alle mit KI prüfen</button></div>` : ""}</div>
  ${st.connected ? `<div class="card" style="padding:6px 10px" id="mlist"><div class="empty">Klick auf „Abrufen“.</div></div>` : `<div class="card"><h2>Noch nicht verbunden</h2><p>Verbinde dein Postfach einmalig unter <a href="#/einstellungen">Einstellungen → Postfach</a>.</p></div>`}`;
  if (!st.connected) return;
  const ws = await fetch("/api/worker/status").then(r => r.json());
  $(".sub", app).insertAdjacentHTML("afterend", `<div class="info small">🔄 Automatischer Abruf alle ${DB.settings.mailIntervallTage || 3} Tage (änderbar unter Einstellungen)${ws.lastRun ? ` · zuletzt ${esc(ws.lastRun.replace("T", " "))}: ${esc(ws.lastResult)}` : ""} <a href="#" id="wRun">Jetzt prüfen</a></div>`);
  $("#wRun").onclick = async e => { e.preventDefault(); await fetch("/api/worker/run", { method: "POST" }); toast("Prüfe Postfach im Hintergrund …"); setTimeout(() => refreshFromServer(true), 15000); };
  const list = () => {
    const box = $("#mlist"); if (!box) return;
    if (!MAILS) return;
    const f = window._mFilter || "anfragen";
    MAILS.forEach(m => { if (istFormular(m)) DB.mail.klass[m.id] = true; });
    const rows = MAILS.filter(m => !DB.mail.ignored[m.id] && (f === "alle" || (f === "web" ? istFormular(m) : DB.mail.klass[m.id] !== false)));
    const offenWeb = MAILS.filter(m => istFormular(m) && !DB.mail.imported[m.id] && !DB.mail.ignored[m.id]).length;
    $("#webAll")?.remove();
    if (offenWeb) box.insertAdjacentHTML("beforebegin", `<div class="info small" id="webAll">📝 ${offenWeb} Anfrage(n) vom Website-Formular noch nicht übernommen. <button class="btn small primary" id="webGo">Alle übernehmen</button></div>`);
    $("#webGo") && ($("#webGo").onclick = async () => { for (const m of MAILS.filter(m => istFormular(m) && !DB.mail.imported[m.id] && !DB.mail.ignored[m.id])) await importMail(m); });
    box.innerHTML = rows.length ? `<table><tr><th>Datum</th><th>Von</th><th>Betreff</th><th>Art</th><th></th></tr>${rows.map(m => {
      const ev = DB.mail.imported[m.id] && getEv(DB.mail.imported[m.id]); const k = DB.mail.klass[m.id];
      return `<tr><td class="small">${fmtDate(m.received.slice(0, 10))}</td><td><strong>${esc(ev && istFormular(m) ? kundeName(ev) : m.fromName || m.from)}</strong><div class="small muted">${esc(m.replyTo || m.from)}</div></td>
      <td><a href="#" data-show="${esc(m.id)}">${esc(m.subject)}</a><div class="small muted">${esc(m.preview)}</div></td>
      <td class="small">${istFormular(m) ? "📝 Website" : k === true ? "🎉 Anfrage" : k === false ? "<span class='muted'>keine Anfrage</span>" : "<span class='muted'>ungeprüft</span>"}</td>
      <td class="right">${ev ? `<a class="btn small" href="#/event/${ev.id}">Öffnen ›</a>` : `<div class="row" style="justify-content:flex-end"><button class="btn small primary" data-imp="${esc(m.id)}">Übernehmen</button><button class="btn small" data-ign="${esc(m.id)}">Ausblenden</button></div>`}</td></tr>`; }).join("")}</table>` : `<div class="empty">Keine Mails im Zeitraum</div>`;
    $$("[data-imp]", box).forEach(b => b.onclick = () => importMail(MAILS.find(m => m.id === b.dataset.imp), b));
    $$("[data-ign]", box).forEach(b => b.onclick = () => { DB.mail.ignored[b.dataset.ign] = true; save(); list(); });
    $$("[data-show]", box).forEach(a => a.onclick = ev => { ev.preventDefault(); const m = MAILS.find(x => x.id === a.dataset.show); modal(`<h2>${esc(m.subject)}</h2><p class="small muted">${esc(m.fromName)} &lt;${esc(m.from)}&gt; · ${fmtDate(m.received.slice(0, 10))}</p><div class="tpl">${esc(m.text)}</div><div class="row"><button class="btn" id="mClose">Schließen</button></div>`); $("#mClose").onclick = closeModal; });
  };
  const importMail = async (m, btn) => {
    btn && (btn.textContent = istFormular(m) ? "Lese …" : "KI liest …", btn.disabled = true);
    try { const e = await anfrageAusText(`Betreff: ${m.subject}\n\n${m.text}`, m); DB.mail.imported[m.id] = e.id; save(); list(); toast(`${kundeName(e)} übernommen`); }
    catch (err) { toast(err.message); btn && (btn.textContent = "Übernehmen", btn.disabled = false); }
  };
  const load = async () => {
    window._since = $("#since").value;
    $("#mlist").innerHTML = `<div class="empty">Lade Mails …</div>`;
    const r = await fetch("/api/mail/messages?since=" + window._since).then(r => r.json());
    if (r.error) { $("#mlist").innerHTML = `<div class="note">${esc(r.error)}</div>`; return; }
    MAILS = r.messages; list();
  };
  $("#load").onclick = load;
  $("#mFilter").value = window._mFilter || "anfragen";
  $("#mFilter").onchange = () => { window._mFilter = $("#mFilter").value; list(); };
  $("#auto").onclick = async () => {
    if (!MAILS) await load();
    let n = 0, neu = 0;
    for (const m of MAILS.filter(m => istFormular(m) && !DB.mail.imported[m.id] && !DB.mail.ignored[m.id])) { await importMail(m); neu++; }
    const todo = MAILS.filter(m => !istFormular(m) && !DB.mail.imported[m.id] && !DB.mail.ignored[m.id] && DB.mail.klass[m.id] === undefined);
    for (const m of todo) {
      $("#auto").textContent = `Prüfe ${++n}/${todo.length} …`;
      try {
        const a = await ollama(`Ist diese E-Mail eine Anfrage an einen DJ oder eine Fotobox-Vermietung (Buchung, Preisanfrage, Verfügbarkeit für eine Feier)? Antworte NUR mit JSON {"anfrage": true} oder {"anfrage": false}.\nBetreff: ${m.subject}\nVon: ${m.from}\n${m.text.slice(0, 2500)}`, true);
        DB.mail.klass[m.id] = /true/.test(a);
        if (DB.mail.klass[m.id]) { await importMail(m); neu++; }
      } catch (err) { toast(err.message); break; }
      save(); list();
    }
    $("#auto").textContent = "✨ Alle mit KI prüfen"; toast(`${neu} neue Anfrage(n) übernommen`);
  };
  if (MAILS) list(); else load();
}

/* ---------- Hilfe ---------- */
function ablaufSchritte() {
  return `<div class="steps">${[["1 · Anfrage", "kommt per Mail (Postfach) oder du legst sie an: „📞 Erstgespräch“ oder „+ Neue Anfrage“."],
    ["2 · Erstgespräch", "Reiter „② Vorgespräch“: Fragen durchgehen und abhaken. Alles landet automatisch im Angebot und Vertrag."],
    ["3 · Angebot", "Reiter „③ Angebot“: Paket ist schon drin. „📄 Angebot als PDF“ und per Mail oder WhatsApp schicken."],
    ["4 · Vertrag", "Reiter „④ Vertrag“: fertig ausgefüllt. Als PDF schicken, unterschrieben zurück = abhaken."],
    ["5 · Gebucht", "Status oben auf „Gebucht“: Termin im Kalender ohne ❓. Anzahlung abhaken, Erinnerungen kommen von selbst."],
    ["6 · Nach dem Event", "Reiter „⑥ Zahlung & Rechnung“: Rechnung in MeinBüro, Danke-Nachricht, Status „Erledigt“."]]
    .map(([t, x]) => `<div><b>${t}</b><span class="small">${x}</span></div>`).join("")}</div>`;
}
function hilfe() {
  const q = (f, a) => `<details style="margin:6px 0"><summary><strong>${f}</strong></summary><p class="small" style="margin:6px 0 0 16px">${a}</p></details>`;
  app.innerHTML = `<div class="head"><div><h1>Hilfe</h1><p class="sub">Alles Wichtige auf einen Blick.</p></div></div>
  <div class="card"><h2>So läuft eine Anfrage</h2>${ablaufSchritte()}</div>
  <div class="grid g2" style="margin-top:16px"><div class="card"><h2>Wo finde ich …?</h2>
  ${[["Alle Kunden und Termine", "Anfragen & Events"], ["Neue Mails von der Website", "Postfach"], ["Termine im Monat oder Jahr", "Kalender"], ["Alle Angebote, Verträge, Rechnungen als Liste", "Dokumente in der Seitenleiste"],
     ["Preise, Pakete, Paketinhalte", "Einstellungen → Preisliste"], ["Argumente fürs Gespräch", "Einstellungen → Argumente fürs Gespräch"], ["WhatsApp-Texte, Mustervertrag", "Texte & Vorlagen"],
     ["Deine Adresse, Bank, Logo", "Einstellungen → Dein Business"], ["Updates", "unten links in der Seitenleiste"]].map(([a, b]) => `<div class="list-item"><span>${a}</span><span class="muted">${b}</span></div>`).join("")}</div>
  <div class="card"><h2>Häufige Fragen</h2>
  ${q("Wird alles automatisch gespeichert?", "Ja, jede Eingabe sofort. Es gibt keinen Speichern-Knopf in den Anfragen.")}
  ${q("Wie verschicke ich ein Angebot oder einen Vertrag?", "In der Anfrage auf „📄 … als PDF“ klicken und im Druckfenster „Als PDF sichern“ wählen. Dann „✉ Per E-Mail senden“ und die PDF anhängen, oder über „⑤ WhatsApp & E-Mail“ verschicken.")}
  ${q("Was bedeutet das ❓ im Kalender?", "Der Termin ist noch nicht bestätigt. Sobald du oben in der Anfrage „Gebucht“ wählst, verschwindet es.")}
  ${q("Wie bekomme ich die Termine in Apple Kalender?", "Apple Kalender → Ablage → Neues Kalenderabonnement → <code>http://127.0.0.1:8787/calendar.ics</code> eintragen, Aktualisieren: alle 15 Minuten.")}
  ${q("Ich habe mich vertippt oder etwas gelöscht.", "Jeden Tag wird automatisch eine Sicherung angelegt. Unter Einstellungen → Datensicherung kannst du jederzeit eine Sicherung herunterladen oder einspielen.")}
  ${q("Wo liegen meine Daten?", "Nur auf deinem Mac: Benutzerordner → Library → Application Support → DJ-Hendrix-Dashboard. Diesen Ordner nicht löschen.")}
  ${q("Wie bekomme ich die neueste Version?", "Unten links „Nach Updates suchen“, dann „⬇︎ Update holen“. Deine Daten bleiben erhalten.")}
  </div></div>`;
}

/* ---------- Modal ---------- */
function modal(html) { $("#modalBox").innerHTML = html; $("#modal").classList.remove("hidden"); }
function closeModal() { $("#modal").classList.add("hidden"); }
$("#modal").addEventListener("click", e => { if (e.target.id === "modal") closeModal(); });

load().then(route).then(() => sideUpdate(false));
