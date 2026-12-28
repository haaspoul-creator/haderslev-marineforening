// Vagter: kun for logget ind. Sæt flueben for at tage en vagt, fjern det for at afmelde.
import { api, $, h, visStatus, fejlTekst, fmtDag, fmtTid, grupperEfterMaaned, hentBruger, erAdmin, kanSkrive, loginBoks, sletKnap, opdaterJaevnligt, redigerbarForm } from "./app.js";

const liste = $("#vagter");
const status = $("#status");
let mig = null;
let editor = null;
let senesteVagter = [];

async function hent() {
  try { senesteVagter = await api("/vagter"); vis(senesteVagter); opdaterPerioder(); } catch (e) { visStatus(status, fejlTekst(e), "fejl"); }
}

function vis(rows) {
  const fokusId = document.activeElement && document.activeElement.id;
  const rulX = liste.querySelector(".tabel-ramme")?.scrollLeft || 0;
  liste.textContent = "";
  if (!rows.length) {
    liste.append(h("div", { class: "kort" }, h("p", { class: "muted" }, "Der er ingen kommende vagter lige nu.")));
    return;
  }
  const admin = erAdmin(mig);
  const skriv = kanSkrive(mig);
  const kolonner = ["Dato", "Tid", "Vagt", "Sted", "Tilmeldte", "Jeg tager vagten"];
  if (admin) kolonner.push("Handling");
  const tabel = h("table", { class: "tabel bred kortvisning" }, h("thead", {}, h("tr", {}, kolonner.map((k) => h("th", { scope: "col" }, k)))));

  for (const gruppe of grupperEfterMaaned(rows)) {
    const tb = h("tbody", {}, h("tr", { class: "maaned" }, h("th", { colspan: kolonner.length, scope: "colgroup" }, gruppe.maaned)));
    for (const v of gruppe.raekker) {
      const min = v.tilmeldte.some((t) => String(t.bruger_id) === String(mig.id));
      const fuld = v.tilmeldte.length >= v.pladser && !min;
      const navne = v.tilmeldte.map((t) => (String(t.bruger_id) === String(mig.id) ? "dig" : t.navn || "Medlem"));
      let valg;
      if (fuld) valg = h("span", { class: "fuld" }, "Fuld");
      else {
        const id = "vagt-" + v.id;
        const cb = h("input", { type: "checkbox", id });
        cb.checked = min;
        cb.disabled = !skriv;
        cb.addEventListener("change", () => skift(v, cb));
        valg = h("label", { class: "flueben", for: id }, cb,
          h("span", {}, "Jeg tager vagten", h("span", { class: "skjult-tekst" }, `: ${v.titel}, ${fmtDag(v.dato)}`)));
      }
      tb.append(h("tr", { class: min ? "min" : "" },
        h("td", { class: "dato", "data-label": "Dato" }, fmtDag(v.dato)),
        h("td", { "data-label": "Tid" }, v.tid ? fmtTid(v.tid) : "–"),
        h("td", { class: "titelcelle" }, h("b", {}, v.titel), min ? h("span", { class: "maerke" }, "Din vagt") : null),
        h("td", { "data-label": "Sted" }, v.sted || "–"),
        h("td", { "data-label": "Tilmeldte" }, h("b", {}, `${v.tilmeldte.length} / ${v.pladser}`), admin && v.tilmeldte.length
          ? h("ul", { class: "tilmeldte" }, v.tilmeldte.map((t, i) => h("li", {}, navne[i], " ", sletKnap({
              tekst: "×", klasse: "fjern-knap", bekraeft: "Fjern?", label: `Fjern ${t.navn || "medlem"} fra vagten ${v.titel}`,
              vedSlet: async () => {
                try { await api(`/vagter/${v.id}/tilmeldte/${t.bruger_id}`, { metode: "DELETE" }); visStatus(status, `${t.navn} er fjernet fra vagten "${v.titel}".`, "ok"); hent(); }
                catch (e) { visStatus(status, fejlTekst(e), "fejl"); }
              } }))))
          : navne.length ? ": " + navne.join(", ") : ""),
        h("td", { class: "valgcelle" }, valg),
        admin ? h("td", { class: "handlinger" }, h("button", { class: "btn sm alt", type: "button", "aria-label": `Ret vagten ${v.titel} ${fmtDag(v.dato)}`, onclick: () => editor.ret(v) }, "Ret"), sletKnap({
          label: `Slet vagten ${v.titel} ${fmtDag(v.dato)}`,
          vedSlet: async () => {
            try { await api("/vagter/" + v.id, { metode: "DELETE" }); visStatus(status, `Vagten "${v.titel}" er slettet.`, "ok"); hent(); }
            catch (e) { visStatus(status, fejlTekst(e), "fejl"); }
          },
        })) : null));
    }
    tabel.append(tb);
  }
  const ramme = h("div", { class: "tabel-ramme", tabindex: "0", role: "region", "aria-label": "Vagter (kan rulles sidelæns)" }, tabel);
  liste.append(ramme, h("p", { class: "rul-hint" }, "Stryg sidelæns på tabellen for at se alle kolonner."));
  ramme.scrollLeft = rulX;
  if (fokusId) document.getElementById(fokusId)?.focus();
}

async function skift(v, cb) {
  cb.disabled = true;
  try {
    if (cb.checked) {
      await api(`/vagter/${v.id}/tilmeld`, { metode: "POST" });
      visStatus(status, `Tak! Du har taget vagten "${v.titel}" ${fmtDag(v.dato)}.`, "ok");
    } else {
      await api(`/vagter/${v.id}/tilmeld`, { metode: "DELETE" });
      visStatus(status, `Du er afmeldt vagten "${v.titel}" ${fmtDag(v.dato)}.`, "ok");
    }
  } catch (e) { visStatus(status, fejlTekst(e), "fejl"); }
  hent();
}

// ---------- Udskriv vagtliste ----------
// Et halvår pr. A4-side: januar–juni og juli–december. Man kan også udskrive ét halvår eller én måned.
const maanedNoegle = (iso) => iso.slice(0, 7);
const halvaarNoegle = (iso) => `H${iso.slice(0, 4)}-${Number(iso.slice(5, 7)) <= 6 ? 1 : 2}`;
const halvaarNavn = (n) => `${n.endsWith("1") ? "1. halvår" : "2. halvår"} ${n.slice(1, 5)}`;
const halvaarMaaneder = (n) => (n.endsWith("1") ? "januar–juni" : "juli–december");
function opdaterPerioder() {
  const valg = $("#u-periode");
  const nu = valg.value;
  const halvaar = [...new Set(senesteVagter.map((v) => halvaarNoegle(v.dato)))];
  const maaneder = [...new Set(senesteVagter.map((v) => maanedNoegle(v.dato)))];
  valg.textContent = "";
  valg.append(h("option", { value: "" }, "Alle kommende vagter (et halvår pr. side)"),
    h("optgroup", { label: "Halvår" }, halvaar.map((n) => h("option", { value: n }, `${halvaarNavn(n)} (${halvaarMaaneder(n)})`))),
    h("optgroup", { label: "Måned" }, maaneder.map((m) => h("option", { value: m }, new Date(m + "-15T12:00").toLocaleDateString("da-DK", { month: "long", year: "numeric" }).replace(/^./, (c) => c.toUpperCase())))));
  if ([...valg.options].some((o) => o.value === nu)) valg.value = nu;
  $("#udskriv-boks").hidden = !senesteVagter.length;
}

// Hver side skal passe på én A4. Det, der er fælles for alle vagter (fx tid og sted), står én gang øverst;
// hver vagt får én kort linje; måneder sættes i spalter; og skriften gøres så stor, som der er plads til.
const A4_BREDDE = 703;  // 186 mm (A4 minus margener) i CSS-pixels
const A4_HOEJDE = 1017; // 269 mm
const kortDag = (iso) => { const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("da-DK", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "").replace(/^./, (c) => c.toUpperCase()); };
// Det mest almindelige (fx tid og sted for lørdagsvagterne) står øverst; kun det, der afviger, står ved datoen.
const faelles = (vagter, felt) => {
  const antal = new Map();
  for (const x of vagter) antal.set(x[felt] || "", (antal.get(x[felt] || "") || 0) + 1);
  const [vaerdi, n] = [...antal].sort((a, b) => b[1] - a[1])[0] || [null, 0];
  return n * 2 > vagter.length ? vaerdi : null; // mindst halvdelen
};

function bygUdskrift() {
  const periode = $("#u-periode").value;
  const vagter = senesteVagter.filter((v) => !periode || (periode.startsWith("H") ? halvaarNoegle(v.dato) === periode : maanedNoegle(v.dato) === periode));
  const ark = $("#print-vagtliste");
  ark.textContent = "";
  const udskrevet = "Udskrevet " + new Date().toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" });
  const hoved = (overskrift, fakta = "") => h("header", { class: "print-hoved" },
    h("img", { src: "/assets/img/logo-192.png", alt: "" }),
    h("div", {}, h("p", { class: "eyebrow" }, "Haderslev Marineforening"), h("h1", {}, "Vagtliste " + overskrift),
      fakta ? h("p", { class: "fakta" }, fakta) : null, h("p", { class: "fakta lille-dato" }, udskrevet)));
  if (!vagter.length) { ark.append(h("section", { class: "print-side" }, hoved($("#u-periode").selectedOptions[0]?.textContent || ""), h("p", {}, "Ingen vagter i perioden."))); return; }
  // Én side pr. halvår (en enkelt måned bliver én side)
  const sider = new Map();
  for (const v of vagter) { const n = halvaarNoegle(v.dato); if (!sider.has(n)) sider.set(n, []); sider.get(n).push(v); }
  for (const [n, sideVagter] of sider) {
    const overskrift = periode && !periode.startsWith("H") ? $("#u-periode").selectedOptions[0].textContent : `${halvaarNavn(n)} (${halvaarMaaneder(n)})`;
    // Det fælles (fx tid og sted) findes for hvert halvår for sig
    const fTitel = faelles(sideVagter, "titel"), fTid = faelles(sideVagter, "tid"), fSted = faelles(sideVagter, "sted");
    const afviger = (v) => (fTitel !== null && v.titel !== fTitel) || (fTid !== null && (v.tid || "") !== fTid) || (fSted !== null && (v.sted || "") !== fSted);
    const fakta = [fTitel, fTid ? "kl. " + fmtTid(fTid) : null, fSted].filter(Boolean).join(" · ") + (sideVagter.some(afviger) ? " (andet står ved datoen)" : "");
    const spalter = h("div", { class: "print-maaneder" });
    for (const gruppe of grupperEfterMaaned(sideVagter)) {
      const tb = h("tbody");
      for (const v of gruppe.raekker) {
        // Navne på dem, der har taget vagten, og en tom streg for hver ledig plads, så man kan skrive sig på i hånden.
        const navne = v.tilmeldte.map((t) => h("span", { class: "navn" }, t.navn || "Medlem"));
        for (let i = v.tilmeldte.length; i < v.pladser; i++) navne.push(h("span", { class: "ledig" }, h("span", { class: "skjult-tekst" }, "Ledig plads")));
        const ekstra = [(v.tid || "") !== fTid && v.tid ? fmtTid(v.tid) : null, v.titel !== fTitel ? v.titel : null, (v.sted || "") !== fSted && v.sted ? v.sted : null].filter(Boolean).join(" · ");
        tb.append(h("tr", {},
          h("td", { class: "dato" }, kortDag(v.dato), ekstra ? h("div", { class: "ekstra" }, ekstra) : null),
          h("td", { class: "navne" }, navne)));
      }
      spalter.append(h("section", { class: "print-maaned" }, h("h2", {}, gruppe.maaned), h("table", { class: "vagtliste kompakt" }, tb)));
    }
    ark.append(h("section", { class: "print-side" }, hoved(overskrift, fakta), spalter,
      h("p", { class: "print-fod" }, "Skriv dig på en ledig streg, eller sæt flueben på haderslevmarineforening.dk/vagter. Spørgsmål: kontakt bestyrelsen.")));
  }
  tilpasSider(ark);
}

// For hver side for sig: find den største skrift, der får siden på én A4 (prøv 1, 2 og 3 spalter).
// Til sidst fordeles den plads, der er tilbage, som ekstra højde på linjerne, så hvert halvår fylder hele A4-siden.
function tilpasSider(ark) {
  ark.classList.add("maaler");
  ark.style.width = A4_BREDDE + "px";
  const maks = A4_HOEJDE * 0.93; // lidt luft, fordi printeren regner en anelse anderledes end skærmen
  const valg = [];
  for (const side of ark.querySelectorAll(".print-side")) {
    const boks = side.querySelector(".print-maaneder");
    const antal = side.querySelectorAll(".vagtliste.kompakt tr").length;
    const saet = (spalter, pt) => { if (boks) boks.className = "print-maaneder" + (spalter === 2 ? " to-spalter" : spalter === 3 ? " tre-spalter" : ""); side.style.fontSize = pt + "pt"; side.style.setProperty("--luft", "0px"); };
    const find = (spalter) => {
      for (let pt = 22; pt >= 6; pt -= 0.25) { saet(spalter, pt); if (side.scrollHeight <= maks) return { spalter, pt }; }
      return null;
    };
    let bedst;
    if (antal > 10) {
      // Et halvår: altid 2 spalter. 3 spalter kun som nødløsning, hvis skriften ellers bliver under 8 pt.
      bedst = find(2);
      if (!bedst || bedst.pt < 8) { const tre = find(3); if (tre && (!bedst || tre.pt > bedst.pt)) bedst = tre; }
    } else {
      // Få vagter (fx én måned): 1 spalte, medmindre 2 spalter giver en klart større skrift.
      bedst = find(1);
      const to = find(2);
      if (to && (!bedst || to.pt > bedst.pt + 2)) bedst = to;
    }
    valg.push({ side, saet, bedst: bedst || { spalter: 3, pt: 6 } });
  }
  for (const v of valg) {
    v.saet(v.bedst.spalter, v.bedst.pt);
    // Mest mulig ekstra luft pr. linje (højst 30 px), uden at siden bliver for høj
    let lav = 0, hoej = 30;
    for (let i = 0; i < 12; i++) {
      const midt = (lav + hoej) / 2;
      v.side.style.setProperty("--luft", midt + "px");
      if (v.side.scrollHeight <= maks) lav = midt; else hoej = midt;
    }
    v.side.style.setProperty("--luft", Math.floor(lav * 10) / 10 + "px");
  }
  ark.classList.remove("maaler");
  ark.style.width = "";
}

$("#u-print").addEventListener("click", () => {
  bygUdskrift();
  document.body.classList.add("udskriv-vagtliste");
  const ryd = () => { document.body.classList.remove("udskriv-vagtliste"); removeEventListener("afterprint", ryd); };
  addEventListener("afterprint", ryd);
  print();
  setTimeout(ryd, 1500);
});

(async () => {
  mig = await hentBruger();
  if (!mig) { liste.textContent = ""; liste.append(loginBoks("Vagtplanen")); return; }
  if (!kanSkrive(mig)) visStatus(status, "Du har kun læseadgang. Du kan se vagterne, men ikke tage dem.");
  if (erAdmin(mig)) {
    $("#admin-vagt").hidden = false;
    const form = $("#ny-vagt");
    form.addEventListener("nulstillet", () => { form.pladser.value = 2; });
    editor = redigerbarForm({
      form, boks: $("#admin-vagt"), overskrift: "Tilføj vagt", knaptekst: "Tilføj vagt",
      gem: async (data, id) => {
        try {
          if (id) await api("/vagter/" + id, { metode: "PATCH", data });
          else await api("/vagter", { metode: "POST", data });
          visStatus(status, id ? `Vagten "${data.titel.trim()}" er rettet.` : `Vagten "${data.titel.trim()}" er tilføjet.`, "ok");
          hent();
          return true;
        } catch (err) { visStatus(status, fejlTekst(err), "fejl"); return false; }
      },
    });
  }
  if (erAdmin(mig)) {
    const lf = $("#loerdage");
    const iAar = new Date().getFullYear();
    for (const a of [iAar, iAar + 1, iAar + 2]) lf.aar.append(new Option(String(a), String(a)));
    lf.aar.value = String(new Date().getMonth() >= 9 ? iAar + 1 : iAar); // fra oktober foreslås næste år
    $("#admin-loerdage").hidden = false;
    lf.addEventListener("submit", async (e) => {
      e.preventDefault();
      const knap = lf.querySelector("button[type=submit]");
      knap.disabled = true;
      try {
        const r = await api("/vagter/loerdage", { metode: "POST", data: Object.fromEntries(new FormData(lf)) });
        visStatus(status, r.antal ? `${r.antal} lørdage i ${lf.aar.value} er tilføjet.` : `Alle lørdage i ${lf.aar.value} havde allerede vagten.`, "ok");
        $("#admin-loerdage").open = false;
        hent();
      } catch (err) { visStatus(status, fejlTekst(err), "fejl"); }
      knap.disabled = false;
    });
  }
  await hent();
  opdaterJaevnligt(hent);
})();
