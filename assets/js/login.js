// Log ind, login-link (ét tryk = logget ind), "Glemt adgangskode?" og "Min profil".
import { api, $, visStatus, fejlTekst, hentBruger, logUd } from "./app.js";

const status = $("#status");
const params = new URLSearchParams(location.search);
const linkToken = params.get("link");
let foersteVisning = true;
const vis = (id) => {
  for (const s of document.querySelectorAll("[data-trin]")) s.hidden = s.id !== id;
  const o = document.querySelector(`#${id} h1`);
  // Flyt kun fokus, når trinnet skifter efter en handling – ikke ved sidens start.
  if (o && !foersteVisning) { o.setAttribute("tabindex", "-1"); o.focus(); }
  foersteVisning = false;
};
// Send kun videre til en side på denne hjemmeside (ingen omdirigering til fremmede sider).
const tilbageTil = () => {
  try {
    const u = new URL(params.get("tilbage") || "/", location.origin);
    return u.origin === location.origin ? u.pathname + u.search + u.hash : "/";
  } catch { return "/"; }
};
(async () => {
  if (linkToken) {
    // Login-link: ét tryk på linket, så er man logget ind. Ingen knapper, ingen adgangskode.
    history.replaceState(null, "", "/log-ind/"); // fjern koden fra adresselinjen
    vis("trin-venter");
    try {
      // Tjek først, om linket virker (svarer pænt uden fejl i browseren, hvis det er for gammelt).
      if (!(await api("/link", { metode: "POST", data: { token: linkToken } })).gyldig) throw new Error("ugyldigt");
      await api("/link/log-ind", { metode: "POST", data: { token: linkToken } });
      const til = tilbageTil();
      location.replace(til === "/" ? "/?logget-ind" : til); // hel sideindlæsning, så menuen viser navnet
    } catch (e) {
      const b = await hentBruger();
      // Netværksfejl o.l. er ikke et dårligt link: vis den almindelige fejltekst.
      const daarligtLink = e.message === "ugyldigt" || e.status === 404;
      visStatus(status, daarligtLink
        ? "Linket er for gammelt eller virker ikke længere." + (b ? ` Du er logget ind som ${b.navn}.` : " Bed bestyrelsen om et nyt, eller tryk \"Glemt adgangskode?\" herunder.")
        : fejlTekst(e) + " Prøv at trykke på linket igen om lidt.", "fejl");
      if (b) visProfil(b); else vis("trin-login");
    }
    return;
  }
  const b = await hentBruger();
  if (b) visProfil(b); else vis("trin-login");
})();

$("#glemt-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const email = f.email.value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { visStatus(status, "Skriv din e-mail.", "fejl"); f.email.focus(); return; }
  const knap = f.querySelector("button[type=submit]");
  knap.disabled = true;
  try {
    await api("/glemt", { metode: "POST", data: { email } });
    f.hidden = true;
    $("#glemt-tak").hidden = false;
    visStatus(status, "");
  } catch (err) { visStatus(status, fejlTekst(err), "fejl"); knap.disabled = false; }
});
// Udfyld e-mail i "glemt"-feltet med det, man har skrevet i login-feltet
$("#login-email").addEventListener("input", (e) => { if (!$("#glemt-email").dataset.rettet) $("#glemt-email").value = e.target.value; });
$("#glemt-email").addEventListener("input", (e) => { e.target.dataset.rettet = "1"; });

function visProfil(b) {
  $("#profil-navn").value = b.navn;
  $("#profil-telefon").value = b.telefon || "";
  $("#profil-telefon").dataset.foer = b.telefon || "";
  $("#profil-email").textContent = b.email;
  $("#profil-rolle").textContent = { admin: "Administrator", medlem: "Medlem", laeser: "Skrivebeskyttet (kan kun læse)" }[b.rolle] || b.rolle;
  vis("trin-profil");
}

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const knap = f.querySelector("button[type=submit]");
  knap.disabled = true;
  try {
    await api("/log-ind", { metode: "POST", data: { email: f.email.value, kode: f.kode.value } });
    location.href = tilbageTil();
  } catch (err) {
    visStatus(status, fejlTekst(err) + (err.status === 401 ? " Har du glemt den? Brug \"Glemt adgangskode?\" herunder." : ""), "fejl");
    knap.disabled = false;
  }
});

$("#ny-kode-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.kode1.value.length < 8) { visStatus(status, "Adgangskoden skal være mindst 8 tegn.", "fejl"); return; }
  if (f.kode1.value !== f.kode2.value) { visStatus(status, "De to adgangskoder er ikke ens.", "fejl"); return; }
  if (!$("#nuv-felt").hidden && !f.nuvaerende.value) { visStatus(status, "Skriv din nuværende adgangskode.", "fejl"); f.nuvaerende.focus(); return; }
  try {
    await api("/mig/kode", { metode: "POST", data: { nuvaerende: f.nuvaerende.value, kode: f.kode1.value } });
    visStatus(status, "Din nye adgangskode er gemt. Fremover logger du ind med din e-mail og adgangskode – dit gamle login-link virker ikke længere.", "ok");
    f.reset();
    visProfil((await api("/mig")).bruger);
  } catch (err) { visStatus(status, fejlTekst(err), "fejl"); }
});

$("#profil-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const data = { navn: e.target.navn.value };
    // Send kun telefonnummeret, hvis det er ændret (så det ikke overskriver bestyrelsens rettelse).
    if (e.target.telefon.value.trim() !== e.target.telefon.dataset.foer) data.telefon = e.target.telefon.value;
    await api("/mig", { metode: "PATCH", data });
    e.target.telefon.dataset.foer = e.target.telefon.value.trim();
    visStatus(status, "Dine oplysninger er gemt.", "ok");
    const n = document.querySelector("#bruger .navn"); if (n) n.textContent = e.target.navn.value.trim();
  }
  catch (err) { visStatus(status, fejlTekst(err), "fejl"); }
});
$("#skift-kode").addEventListener("click", async () => {
  // Logget ind via login-link for nylig? Så skal man ikke kende den gamle adgangskode.
  const mig = (await api("/mig").catch(() => null))?.bruger;
  const fraLink = !!mig && (mig.fra_link || !mig.har_kode); // ingen gammel kode at skrive
  $("#ny-kode-titel").textContent = "Skift adgangskode";
  $("#ny-kode-intro").textContent = "Skriv din nye adgangskode to gange.";
  $("#nuv-felt").hidden = fraLink;
  $("#k-nuvaerende").required = !fraLink;
  vis("trin-ny-kode");
});
$("#log-ud").addEventListener("click", logUd);
