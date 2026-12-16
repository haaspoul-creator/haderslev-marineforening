// Om os: referater af bestyrelsesmøder og admiralsforsamlinger.
// Alle kan se dem; bestyrelsen lægger nye op direkte her på siden.
import { api, $, h, visStatus, fejlTekst, hentBruger, erAdmin, sletKnap, idagISO } from "./app.js";

const status = $("#ref-status");
let admin = false;

const mb = (bytes) => bytes < 1024 * 1024
  ? Math.max(1, Math.round(bytes / 1024)) + " KB"
  : (bytes / 1024 / 1024).toLocaleString("da-DK", { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + " MB";

async function hentReferater() {
  const boks = $("#referater");
  let data;
  try { data = await api("/referater"); } catch (e) { boks.textContent = ""; boks.append(h("p", { class: "muted" }, fejlTekst(e))); return; }
  boks.textContent = "";
  if (!data.length) { boks.append(h("div", { class: "kort" }, h("p", { class: "muted" }, "Ingen referater endnu."))); return; }
  // Ét kort pr. år, nyeste først
  const aar = new Map();
  for (const r of data) { const a = r.dato.slice(0, 4); if (!aar.has(a)) aar.set(a, []); aar.get(a).push(r); }
  for (const [a, liste] of aar) {
    const ul = h("ul", { class: "ren" });
    for (const r of liste) {
      const info = r.stoerrelse ? `(PDF, ${mb(r.stoerrelse)})` : r.er_pdf ? "(PDF)" : "";
      const indhold = r.url
        ? [h("a", { class: r.er_pdf ? "pdf-link" : "", href: r.url }, r.titel), " ", h("span", { class: "muted lille" }, info + (r.kun_medlemmer ? " · kun for medlemmer" : ""))]
        : [h("span", {}, r.titel), " ", h("a", { class: "lille", href: "/log-ind/?tilbage=/om-os/%23t-referater" }, "Log ind for at læse")];
      const slet = admin ? sletKnap({ tekst: "Slet", klasse: "linkknap lille", bekraeft: "Sikker? Tryk igen", label: `Slet ${r.titel}`,
        vedSlet: async () => {
          try { await api("/referater/" + r.id, { metode: "DELETE" }); visStatus(status, `"${r.titel}" er slettet.`, "ok"); hentReferater(); }
          catch (e) { visStatus(status, fejlTekst(e), "fejl"); }
        } }) : null;
      ul.append(h("li", {}, ...indhold, slet ? [" · ", slet] : null));
    }
    boks.append(h("div", { class: "kort" }, h("h3", {}, a), ul));
  }
}

const tilBase64 = (fil) => new Promise((ok, fejl) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1]);
  r.onerror = fejl;
  r.readAsDataURL(fil);
});

$("#ref-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const fil = f.pdf.files[0];
  if (!f.dato.value) { visStatus(status, "Vælg datoen for mødet.", "fejl"); f.dato.focus(); return; }
  if (!fil) { visStatus(status, "Vælg PDF-filen med referatet.", "fejl"); f.pdf.focus(); return; }
  if (fil.size > 3 * 1024 * 1024) { visStatus(status, "PDF'en er for stor. Den må højst fylde 3 MB.", "fejl"); return; }
  const knap = f.querySelector("button[type=submit]");
  knap.disabled = true;
  knap.textContent = "Lægger op …";
  try {
    const r = await api("/referater", { metode: "POST", data: {
      type: f.type.value, dato: f.dato.value, pdf: await tilBase64(fil), pdf_navn: fil.name, kun_medlemmer: f.kun_medlemmer.checked } });
    visStatus(status, `✓ "${r.titel}" er lagt op.`, "ok");
    f.reset(); f.dato.value = idagISO();
    $("#ref-admin").open = false;
    hentReferater();
  } catch (err) { visStatus(status, fejlTekst(err), "fejl"); }
  knap.disabled = false;
  knap.textContent = "Læg referatet op";
});

(async () => {
  admin = erAdmin(await hentBruger());
  if (admin) {
    $("#ref-admin").hidden = false;
    $("#ref-form").dato.value = idagISO();
    $("#ref-form").dato.max = idagISO();
  }
  hentReferater();
})();
