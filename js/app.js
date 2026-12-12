// FootMatch — logique de l'application
{
  const $ = s => document.querySelector(s);
  const view = $("#view");
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const CATS = ["Seniors", "Vétérans", "Féminines", "U19", "U17", "U15", "U13", "U11", "U9"];
  const cat = c => String(c || "").startsWith("Vétérans") ? "Vétérans" : (c || "");
  const FORMATS = ["Foot à 11", "Foot à 8", "Foot à 5", "Futsal"];
  // U9 et U11 : foot à 5, à 8 ou futsal, pas de foot à 11 (foot à 8 par défaut en U11)
  const fmtsFor = c => c === "U9" ? ["Foot à 5", "Foot à 8", "Futsal"] : c === "U11" ? ["Foot à 8", "Foot à 5", "Futsal"] : FORMATS;
  const NIVEAUX = ["Loisir", "D5", "D4", "D3", "D2", "D1", "R3", "R2", "R1"];
  const LIEUX = { dom: "Chez eux", ext: "Chez toi", ind: "Domicile ou extérieur" };
  const LIEUX_MOI = { dom: "À domicile", ext: "À l'extérieur", ind: "Les deux" };
  const fmtOf = a => a.format || (a.team ? a.team.format : "");
  const gym = a => a.gymnase ? `<span class="chip wrap">Gymnase : ${esc(a.gymnase)}</span>` : (a.stade && a.lieu !== "ext" ? `<span class="chip wrap">Stade : ${esc(a.stade)}</span>` : "");
  const withStade = (a, t) => Object.assign({}, a, { stade: (fmtOf(a) !== "Futsal" && t && t.terrain) || "" });
  const ROUTES = ["trouver", "publier", "annonces", "matchs", "equipe", "admin", "mentions", "confidentialite", "cgu"];
  const LEGAL = ["mentions", "confidentialite", "cgu"];

  let api = null, user = null, team = null, unsub = null;
  const ui = { rayon: 40, memeCat: true, memeFormat: true, open: null, communes: [], commune: null, authMode: "login" };
  try { Object.assign(ui, JSON.parse(localStorage.getItem("fm-filtres") || "{}"), { open: null }); } catch (e) {}
  const saveFiltres = () => { try { localStorage.setItem("fm-filtres", JSON.stringify({ rayon: ui.rayon, memeCat: ui.memeCat, memeFormat: ui.memeFormat, periode: ui.periode })); } catch (e) {} };

  // --- utilitaires
  function km(a, b) {
    if (!a || !b || a.lat == null || b.lat == null) return null;
    const R = 6371, r = x => x * Math.PI / 180;
    const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const todayISO = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const parseD = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const dateBox = (s, h) => { const d = parseD(s); return `<div class="date"><span>${esc(d.toLocaleDateString("fr-FR", { weekday: "short" }))}</span><b>${d.getDate()}</b><span>${esc(d.toLocaleDateString("fr-FR", { month: "short" }))}</span><span>${esc(h || "")}</span></div>`; };
  const longDate = s => parseD(s).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const niv = n => NIVEAUX[n] ?? "?";
  const LOGO_OK = u => typeof u === "string" && (u.startsWith(((window.FM_CONFIG || {}).SUPABASE_URL || "~") + "/storage/v1/object/public/logos/") || u.startsWith("data:image/"));
  const av = (t, cls = "") => {
    if (t && LOGO_OK(t.logo_url)) return `<img class="av ${cls}" src="${esc(t.logo_url)}" alt="" loading="lazy">`;
    const ini = String((t && t.club) || "?").replace(/[^A-Za-zÀ-ÿ0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
    return `<span class="av ini ${cls}" aria-hidden="true">${esc(ini)}</span>`;
  };
  const catsOf = a => (a.categories && a.categories.length ? a.categories : [a.team ? a.team.categorie : ""]).map(cat);
  const ouvert = a => {
    const cs = catsOf(a), own = cat(a.team ? a.team.categorie : "");
    let h = cs.length > 1 || cs[0] !== own ? `<span class="chip">Ouvert : ${esc(cs.join(", "))}</span>` : "";
    if (a.niveau_min != null || a.niveau_max != null) h += `<span class="chip">Niveau ${esc(niv(a.niveau_min ?? 0))} à ${esc(niv(a.niveau_max ?? NIVEAUX.length - 1))}</span>`;
    return h;
  };
  // Jeunes : une équipe peut jouer contre la catégorie juste au-dessus (surclassement, U19 vers Seniors). Pas pour Seniors, Vétérans, Féminines.
  const JEUNES = ["U9", "U11", "U13", "U15", "U17", "U19", "Seniors"];
  const catAuDessus = c => { const i = JEUNES.indexOf(c); return i >= 0 && i < JEUNES.length - 1 ? JEUNES[i + 1] : null; };
  const surclasse = a => { const up = catAuDessus(cat(team.categorie)); const cs = catsOf(a); return !!up && !cs.includes(cat(team.categorie)) && cs.includes(up); };
  const compatible = a => { const l = team.niveau ?? 0; return (catsOf(a).includes(cat(team.categorie)) || surclasse(a)) && (a.niveau_min == null || l >= a.niveau_min) && (a.niveau_max == null || l <= a.niveau_max); };
  const opts = (arr, cur, useIndex) => arr.map((v, i) => `<option value="${useIndex ? i : esc(v)}"${(useIndex ? i === Number(cur) : v === cur) ? " selected" : ""}>${esc(v)}</option>`).join("");
  let tt;
  function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 3200); }
  FM.onDemoEvent = m => toast(m);
  const route = () => { const r = location.hash.slice(1); return ROUTES.includes(r) ? r : "trouver"; };
  const go = r => { if (location.hash !== "#" + r) location.hash = r; else render(); };
  const busy = (btn, on) => { if (btn) { btn.disabled = on; } };
  const emptyBox = (title, text, cta) => `<div class="empty"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3"><rect x="6" y="14" width="52" height="36" rx="3"/><line x1="32" y1="14" x2="32" y2="50"/><circle cx="32" cy="32" r="7"/></svg><h3>${title}</h3><p class="muted" style="margin-top:6px">${text}</p>${cta || ""}</div>`;

  // --- en-tête
  function header() {
    const w = $("#who");
    const bits = [];
    if (api && api.mode === "demo") bits.push(`<span class="mode">Démo</span>`);
    if (team) {
      const mes = api.teams || [];
      bits.push(`<button type="button" class="team-btn" data-act="team-menu" aria-haspopup="true" aria-expanded="${ui.teamMenu ? "true" : "false"}">${av(team, "sm")}<span>${mes.length > 1 ? `${esc(cat(team.categorie))} · ` : ""}${esc(team.club)}</span><i aria-hidden="true">▾</i></button>`);
      if (ui.teamMenu) bits.push(`<div class="team-menu" role="menu">${mes.map(x => `<button type="button" role="menuitem" data-act="team-pick" data-id="${esc(x.id)}" class="${x.id === team.id ? "on" : ""}">${av(x, "sm")}<span>${esc(x.club)}<small>${esc(cat(x.categorie))} · ${esc(x.format)}</small></span>${x.id === team.id ? "✓" : ""}</button>`).join("")}<button type="button" role="menuitem" data-act="team-add"><span class="plus">+</span><span>Ajouter une équipe</span></button></div>`);
    }
    if (api && api.mode === "live" && user) bits.push(`<button data-act="logout">Déconnexion</button>`);
    w.innerHTML = bits.join("");
    document.querySelectorAll(".tabs a").forEach(a => a.classList.toggle("on", a.dataset.r === route()));
    $("#tabs").hidden = !team;
  }
  async function badge() {
    const b = $("#badge");
    if (!team) { b.hidden = true; return; }
    const mine = await api.myAnnonces();
    const n = mine.reduce((s, a) => s + (a.statut === "ouverte" ? (a.propositions || []).filter(p => p.statut === "en_attente").length : 0), 0);
    b.hidden = !n; b.textContent = n;
    const bm = $("#badge-m");
    if (bm) { const [recus, sent] = await Promise.all([api.myDefisRecus ? api.myDefisRecus() : [], api.myPropositions()]); const k = recus.filter(a => !sent.some(p => p.annonce_id === a.id)).length; bm.hidden = !k; bm.textContent = k; }
  }

  function frErr(e) {
    const m = String((e && e.message) || e || "");
    if (/JWT|jwt|session|not authenticated/i.test(m)) return "Ta session a expiré : déconnecte-toi puis reconnecte-toi.";
    if (/row-level security|violates row-level/i.test(m)) return "Action refusée par la base (droits). Déconnecte-toi, reconnecte-toi et réessaie.";
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Connexion impossible : vérifie ton réseau et réessaie.";
    if (/Invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
    if (/Email not confirmed/i.test(m)) return "Confirme d'abord ton e-mail avec le lien reçu.";
    if (/already registered/i.test(m)) return "Un compte existe déjà avec cet e-mail : connecte-toi.";
    if (/same password|different from the old/i.test(m)) return "Choisis un mot de passe différent de l'ancien.";
    if (/rate limit|security purposes|seconds/i.test(m)) return "Trop de demandes d'un coup : patiente une minute puis réessaie.";
    if (/Password should be at least/i.test(m)) return "Le mot de passe doit faire au moins 6 caractères.";
    if (/expired|invalid.*token|token.*invalid|otp/i.test(m)) return "Ce lien a expiré ou a déjà été utilisé : redemande-en un nouveau.";
    if (/check constraint/i.test(m)) return "Une information n'est pas valide (nom du club : 2 à 60 caractères).";
    return m || "Erreur inconnue";
  }

  // --- écrans
  const V = {};

  V.auth = () => {
    const le = api.takeAuthError ? api.takeAuthError() : null;
    if (le) ui.authNote = /expired|invalid|access_denied/i.test(le) ? "Ce lien a expiré ou a déjà été utilisé (certaines messageries l'ouvrent automatiquement pour l'analyser). Redemande un nouveau lien ci-dessous, puis clique dessus une seule fois." : "Le lien n'a pas pu être validé. Redemande un nouveau lien.";
    if (le) ui.authMode = "forgot";
    const note = ui.authNote ? `<p class="ferr" role="alert" style="margin-top:16px">${esc(ui.authNote)}</p>` : "";
    ui.authNote = null;
    const hero = `<div class="hero"><h1>Trouve ton prochain match amical</h1><p>Les clubs amateurs publient leurs dates libres. FootMatch te montre ceux qui sont proches de chez toi et de ton niveau.</p></div>`
      + (ui.focusAnnonce ? `<p class="focus-lbl" style="margin-top:16px">📩 Un club t'a partagé une date libre. Connecte-toi, ou inscris ton club en 2 minutes, pour la voir et répondre.</p>` : "");
    if (ui.authMode === "forgot") return `<div class="auth">${hero}${note}
    <form data-form="forgot" class="section">
      <h2>Mot de passe oublié</h2>
      <p class="muted" style="margin-top:6px">Indique l'e-mail de ton compte : tu recevras un lien pour choisir un nouveau mot de passe.</p>
      <label for="em">E-mail</label><input id="em" name="email" type="email" autocomplete="email" required>
      <button class="btn full" type="submit">Recevoir le lien</button>
      <button class="btn ghost full" type="button" data-act="auth-login" style="margin-top:10px">Retour à la connexion</button>
    </form></div>`;
    return `<div class="auth">${hero}
    <form data-form="auth" class="section">
      <label for="em">E-mail</label><input id="em" name="email" type="email" autocomplete="email" required>
      <label for="pw">Mot de passe</label><input id="pw" name="password" type="password" minlength="6" autocomplete="${ui.authMode === "login" ? "current-password" : "new-password"}" required>
      ${ui.authMode === "signup" ? `<label class="cgu"><input type="checkbox" name="cgu" required> <span>J'accepte les <a href="#cgu">conditions d'utilisation</a> et la <a href="#confidentialite">politique de confidentialité</a>.</span></label>` : ""}
      <button class="btn full" type="submit">${ui.authMode === "login" ? "Se connecter" : "Créer mon compte"}</button>
      ${ui.authMode === "login" ? `<button class="btn ghost full" type="button" data-act="auth-forgot" style="margin-top:10px">Mot de passe oublié ?</button>` : ""}
      <button class="btn ghost full" type="button" data-act="auth-switch" style="margin-top:10px">${ui.authMode === "login" ? "Pas encore de compte ? Inscris ton club" : "Déjà un compte ? Connecte-toi"}</button>
    </form>
    <section class="section about">
      <h2>Comment ça marche ?</h2>
      <ol>
        <li><strong>Inscris ton équipe</strong> : club, catégorie, niveau, stade ou gymnase.</li>
        <li><strong>Publie tes dates libres</strong> : match amical, tournoi ou futsal, à domicile ou à l'extérieur.</li>
        <li><strong>Reçois des propositions</strong> des clubs proches de chez toi et valide le match en un clic.</li>
      </ol>
      <p class="muted small" style="margin-top:12px">FootMatch est gratuit et ouvert à tous les clubs de foot amateurs : seniors, vétérans, féminines et jeunes (U9 à U19), du loisir au niveau régional. Fini les heures passées sur les groupes Facebook pour trouver un adversaire.</p>
    </section></div>`;
  };

  V.legal = r => `<div class="section legal">${FM.legal[r]}<p style="margin-top:24px"><button class="btn ghost" type="button" data-act="back">← Retour</button></p></div>`;

  V.consent = () => `<div class="auth"><div class="section">
      <h1>Mise à jour de FootMatch</h1>
      <p style="margin-top:10px">Pour continuer, merci de prendre connaissance et d'accepter nos <a href="#cgu">conditions d'utilisation</a> et notre <a href="#confidentialite">politique de confidentialité</a>.</p>
      <p class="muted small" style="margin-top:8px">En résumé : tes données servent uniquement à faire fonctionner FootMatch, ton contact n'est visible que par les clubs avec qui tu valides un match, et tu peux tout supprimer à tout moment.</p>
      <button class="btn full" type="button" data-act="accept-cgu">J'accepte et je continue</button>
    </div></div>`;

  V.confirm = () => `<div class="auth"><div class="section">
      <h1>Bienvenue sur FootMatch</h1>
      <p style="margin-top:10px">Dernière étape : confirme ton adresse e-mail pour activer ton compte.</p>
      <button class="btn full" type="button" data-act="confirm-email">Confirmer mon inscription</button>
    </div></div>`;

  V.newpass = () => `<div class="auth">
    <form data-form="newpass" class="section">
      <h1>Nouveau mot de passe</h1>
      <p class="muted" style="margin-top:8px">Choisis ton nouveau mot de passe (6 caractères minimum).</p>
      <label for="np1">Nouveau mot de passe</label><input id="np1" name="p1" type="password" minlength="6" autocomplete="new-password" required>
      <label for="np2">Confirme-le</label><input id="np2" name="p2" type="password" minlength="6" autocomplete="new-password" required>
      <button class="btn full" type="submit">Enregistrer</button>
    </form></div>`;

  V.equipe = async () => {
    const nouv = !!(team && ui.newTeam);
    const [c0, admin, push] = await Promise.all([api.myContact(), team ? api.isAdmin().catch(() => false) : false, team ? pushState() : "off"]);
    const c = c0 || {};
    // Nouvelle équipe : on reprend le club, le terrain et le contact de l'équipe active, la catégorie est à choisir
    const t = nouv ? { club: team.club, commune: team.commune, lat: team.lat, lng: team.lng, terrain: team.terrain, gymnase: team.gymnase, niveau: team.niveau, alertes: team.alertes, alertes_rayon: team.alertes_rayon } : (team || {});
    if (!ui.commune && t.commune) ui.commune = { nom: t.commune, lat: t.lat, lng: t.lng };
    const first = !team, simple = first || nouv;
    const mes = api.teams || [];
    const liste = !first && !nouv ? `<div class="teams-list">${mes.map(x => `<button type="button" class="team-chip${x.id === team.id ? " on" : ""}" data-act="team-switch" data-id="${esc(x.id)}">${av(x, "sm")}<span><b>${esc(x.club)}</b><small>${esc(cat(x.categorie))} · ${esc(x.format)}</small></span></button>`).join("")}
        <button type="button" class="team-chip add" data-act="team-new"><span class="plus">+</span><span><b>Ajouter une équipe</b><small>autre catégorie, équipe B…</small></span></button></div>` : "";
    return `<div class="section">
      <div class="head"><h1>${first ? "Présente ton équipe" : nouv ? "Nouvelle équipe" : mes.length > 1 ? "Mes équipes" : "Mon équipe"}</h1></div>
      ${first ? `<p class="muted">Ces infos servent à te proposer des adversaires proches et de niveau comparable. Ton contact n'est montré qu'au club avec qui tu valides un match.</p>` : ""}
      ${nouv ? `<p class="muted">Ajoute une autre équipe à ton compte (autre catégorie, équipe B…). Tu passeras de l'une à l'autre d'un clic, en haut de l'écran.</p>` : ""}
      ${liste}
      ${liste && mes.length > 1 ? `<h2 style="margin-top:26px">${esc(team.club)} · ${esc(cat(team.categorie))}</h2>` : ""}
      <form data-form="team"${nouv ? ' data-new="1"' : ""}>
        <label for="club">Nom du club</label><input id="club" name="club" required maxlength="60" value="${esc(t.club)}" placeholder="ex. ES Sains-Saint-Fuscien">
        <div class="row">
          <div><label for="cat">Catégorie</label><select id="cat" name="categorie">${opts(CATS, cat(t.categorie) || "Seniors")}</select></div>
          <div><label for="fmt">Format</label><select id="fmt" name="format">${(() => { const l = fmtsFor(cat(t.categorie) || "Seniors"); return opts(l, l.includes(t.format) ? t.format : l[0]); })()}</select></div>
        </div>
        <label for="niv">Niveau</label><select id="niv" name="niveau">${opts(NIVEAUX, t.niveau ?? 0, true)}</select>
        <label for="commune">Commune du terrain</label>
        <input id="commune" autocomplete="off" placeholder="Tape les premières lettres" value="${esc(ui.commune ? ui.commune.nom : "")}">
        <div class="sugg" id="sugg"></div>
        <div class="picked" id="picked">${ui.commune ? "✓ " + esc(ui.commune.nom) : ""}</div>
        <label for="terrain">Terrain (adresse ou nom du stade)</label><input id="terrain" name="terrain" maxlength="120" value="${esc(t.terrain)}" placeholder="ex. Stade municipal, rue du Stade, Sains-en-Amiénois">
        <label for="tgym">Gymnase pour le futsal (facultatif)</label><input id="tgym" name="tgymnase" maxlength="150" value="${esc(t.gymnase)}" placeholder="ex. Gymnase Vallerey, Amiens">
        <h2 style="margin-top:26px">Alertes nouvelles dates</h2>
        <label class="chk" style="margin-top:10px"><input type="checkbox" name="alertes"${t.alertes === false ? "" : " checked"}> Être prévenu quand un club publie une date près de chez moi : notification immédiate (si activée sur ton téléphone) et e-mail récapitulatif, 1 par jour maximum</label>
        <label for="arayon">Dans un rayon de</label><select id="arayon" name="alertes_rayon">${[10, 20, 30, 40, 50, 75, 100, 150].map(v => `<option value="${v}"${v === (t.alertes_rayon || 40) ? " selected" : ""}>${v} km</option>`).join("")}</select>
        <h2 style="margin-top:26px">Contact du responsable</h2>
        <label for="cn">Nom</label><input id="cn" name="nom" required maxlength="60" value="${esc(c.nom)}" autocomplete="name">
        <div class="row">
          <div><label for="ct">Téléphone</label><input id="ct" name="tel" type="tel" maxlength="20" value="${esc(c.tel)}" autocomplete="tel"></div>
          <div><label for="ce">E-mail</label><input id="ce" name="email" type="email" maxlength="80" value="${esc(c.email)}" autocomplete="email"></div>
        </div>
        <button class="btn full" type="submit">${first ? "Créer mon équipe" : nouv ? "Créer cette équipe" : "Enregistrer"}</button>
        ${nouv ? `<button class="btn ghost full" type="button" data-act="team-new-cancel" style="margin-top:10px">Annuler</button>` : ""}
      </form>
      ${simple ? "" : `
      <h2 style="margin-top:32px">Logo du club</h2>
      <div class="logo-row">${av(t, "lg")}<div class="logo-act">
        <label class="btn ghost" for="logo-in" style="margin:0">${LOGO_OK(t.logo_url) ? "Changer le logo" : "Ajouter un logo"}</label>
        <input id="logo-in" type="file" accept="image/png,image/jpeg,image/webp" hidden>
        ${LOGO_OK(t.logo_url) ? `<button class="btn ghost" type="button" data-act="logo-del">Retirer</button>` : ""}
      </div></div>
      <p class="muted small" style="margin-top:8px">JPG, PNG ou WebP. L'image est recadrée en carré et réduite automatiquement.</p>
      <h2 style="margin-top:32px">Mes données</h2>
      <p class="muted small" style="margin-top:6px">Consulte notre <a href="#confidentialite">politique de confidentialité</a>, nos <a href="#cgu">conditions d'utilisation</a> et les <a href="#mentions">mentions légales</a>.</p>
      <div class="act" style="margin-top:12px"><button class="btn ghost" type="button" data-act="export">Télécharger mes données</button></div>
      <h2 style="margin-top:32px">Faire connaître FootMatch</h2>
      <p class="muted small" style="margin-top:6px">Plus il y a de clubs, plus il y a de matchs.</p>
      <div class="act" style="margin-top:12px"><button class="btn acc" type="button" data-share="open">Partager FootMatch 😉</button></div>
      <h2 style="margin-top:32px">Notifications sur ce téléphone</h2>
      ${pushBlock(push)}
      ${admin ? `<h2 style="margin-top:32px">Administration</h2><div class="act" style="margin-top:12px"><a class="btn" href="#admin">Tableau de bord FootMatch</a></div>` : ""}
      ${mes.length > 1 ? `<div class="danger-zone">
        <h3>Supprimer l'équipe ${esc(team.club)} · ${esc(cat(team.categorie))}</h3>
        <p class="small" style="margin:6px 0 10px">Cette équipe, ses annonces et ses propositions seront effacées. Tes autres équipes et ton compte sont conservés.</p>
        <button class="btn danger full" type="button" data-act="team-del">${ui.confirmTeamDel ? "Confirmer la suppression de cette équipe" : "Supprimer cette équipe"}</button>
      </div>` : ""}
      <div class="danger-zone">
        <h3>Supprimer mon compte</h3>
        <p class="small" style="margin:6px 0 10px">Ton compte, ${mes.length > 1 ? "toutes tes équipes" : "ton équipe"}, ton contact, ton logo, tes annonces et tes propositions seront définitivement effacés. Les clubs avec qui tu avais validé un match n'auront plus accès à tes coordonnées.</p>
        <form data-form="delete"><label for="delc">Pour confirmer, tape SUPPRIMER</label><input id="delc" name="confirm" autocomplete="off" required>
        <button class="btn danger full" type="submit">Supprimer définitivement mon compte</button></form>
      </div>`}
      ${api.mode === "demo" ? `<div class="note">Mode démo : les données restent dans ce navigateur. Les autres clubs sont fictifs. <button class="btn ghost" data-act="reset" style="margin-top:8px;width:100%">Réinitialiser la démo</button></div>` : ""}
    </div>`;
  };

  const plusJours = (iso, n) => { const x = parseD(iso); x.setDate(x.getDate() + n); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
  function periodeBornes(p) {
    const t = todayISO(), w = parseD(t).getDay();
    if (p === "we") { const sam = w === 0 ? plusJours(t, -1) : plusJours(t, 6 - w); return [t, plusJours(sam, 1)]; }
    if (p === "7") return [t, plusJours(t, 7)];
    if (p === "30") return [t, plusJours(t, 30)];
    return ["0000-00-00", "9999-12-31"];
  }
  // Partager une annonce : lien direct footmatch.fr/?a=… (ouvre l'annonce en tête de la recherche)
  async function shareAnnonce(a, mienne) {
    const org = mienne ? team : a.team || {}, url = "https://footmatch.fr/?a=" + a.id;
    const quand = longDate(a.date) + (a.heure ? " à " + a.heure : "");
    const lieu = { dom: mienne ? "à domicile" : "chez eux", ext: "à l'extérieur", ind: "lieu à définir" }[a.lieu] || "";
    const txt = a.type === "tournoi"
      ? `🏆 ${org.club} (${cat(org.categorie)}) organise un tournoi le ${quand} et cherche ${a.places} équipes (${fmtOf(Object.assign({ team: org }, a))}). Inscris ton équipe sur FootMatch 👉 ${url}`
      : `⚽ ${org.club} (${cat(org.categorie)}) cherche un adversaire le ${quand}, ${fmtOf(Object.assign({ team: org }, a))}, ${lieu}. Dispo ? Réponds sur FootMatch 👉 ${url}`;
    if (navigator.share) { try { await navigator.share({ title: "FootMatch", text: txt }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(txt); toast("Message copié : colle-le dans ton groupe WhatsApp 😉"); }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {} ta.remove();
      toast(ok ? "Message copié : colle-le dans ton groupe WhatsApp 😉" : "Copie impossible. Lien : " + url);
    }
  }

  const modes = () => api.defis ? `<div class="modes" role="tablist"><button type="button" role="tab" data-act="mode-annonces" class="${ui.trouverMode !== "equipes" ? "on" : ""}">📅 Dates libres</button><button type="button" role="tab" data-act="mode-equipes" class="${ui.trouverMode === "equipes" ? "on" : ""}">👥 Équipes</button></div>` : "";

  // Équipes autour de moi : on peut leur proposer un match directement, même sans annonce de leur part
  V.equipesProches = async () => {
    const all = await api.listTeams();
    const mc = cat(team.categorie);
    const proche = c => c === mc || catAuDessus(mc) === c || catAuDessus(c) === mc;
    const list = all.map(t => Object.assign(t, { km: km(team, t) }))
      .filter(t => t.km != null && t.km <= ui.rayon && (!ui.memeCat || proche(cat(t.categorie))))
      .sort((x, y) => x.km - y.km);
    ui.teamsList = list;
    const cards = list.map(t => `<article class="card team-card">${av(t)}
        <h3><span>${esc(t.club)}</span><span class="km">${Math.round(t.km)} km</span></h3>
        <div class="chips"><span class="chip">${esc(cat(t.categorie))}</span>${catAuDessus(mc) === cat(t.categorie) ? `<span class="chip y">Surclassement</span>` : ""}<span class="chip">${esc(t.format)}</span><span class="chip">${esc(niv(t.niveau))}</span><span class="chip">${esc(t.commune)}</span></div>
        <div class="act"><button class="btn acc" type="button" data-act="defier" data-id="${esc(t.id)}">⚽ Proposer un match</button></div></article>`).join("");
    return `<div class="section">
      <h1>Équipes autour de toi</h1>
      ${modes()}
      <p class="muted" style="margin-top:10px">Propose directement une date à une équipe, même si elle n'a rien publié. Elle reçoit une notification et peut accepter ou décliner.</p>
      <label for="rayon" style="margin-top:14px">Rayon : <span id="rv">${ui.rayon}</span> km</label><input id="rayon" type="range" min="10" max="150" step="5" value="${ui.rayon}">
      <div class="filters"><label class="chk"><input type="checkbox" id="fcat"${ui.memeCat ? " checked" : ""}> Ma catégorie et les catégories voisines</label></div>
      <div class="list">${cards || emptyBox("Aucune équipe dans ce rayon", "Élargis le rayon ou décoche le filtre de catégorie. Et fais connaître FootMatch autour de toi 😉", `<button class="btn" type="button" data-share="open" style="margin-top:14px">Partager FootMatch</button>`)}</div>
    </div>`;
  };

  V.trouver = async () => {
    if (!api.defis && api.recheckDefis) await api.recheckDefis().catch(() => {});
    if (ui.trouverMode === "equipes" && api.defis) return V.equipesProches();
    const [all, mine] = await Promise.all([api.listOpenAnnonces(), api.myPropositions()]);
    const sent = {}; mine.forEach(p => { sent[p.annonce_id] = p; });
    const [d0, d1] = periodeBornes(ui.periode);
    all.forEach(a => { a.km = km(team, a.team); });
    // Annonce reçue par un lien partagé : affichée en tête, quels que soient les filtres
    let focus = null;
    if (ui.focusAnnonce) {
      focus = all.find(a => a.id === ui.focusAnnonce && a.team) || null;
      if (!focus) setTimeout(() => toast("L'annonce partagée n'est plus disponible (déjà pourvue ou passée)."), 300);
      ui.focusAnnonce = null; try { localStorage.removeItem("fm-annonce"); } catch (e) {}
    }
    const list = all
      .filter(a => a !== focus && a.team && a.km != null && a.km <= ui.rayon && (!ui.memeCat || compatible(a)) && (!ui.memeFormat || fmtOf(a) === team.format) && a.date >= d0 && a.date <= d1)
      .sort((x, y) => x.date.localeCompare(y.date) || x.km - y.km);
    ui.list = focus ? [focus].concat(list) : list;
    const carte = a => {
      const p = sent[a.id], close = Math.abs((a.team.niveau ?? 0) - (team.niveau ?? 0)) <= 1;
      let act;
      if (p) act = `<span class="status ${p.statut === "acceptee" ? "ok" : p.statut === "refusee" || p.statut === "annulee" ? "no" : "wait"}">${p.statut === "acceptee" ? "✓ Match validé" : p.statut === "refusee" ? "Déclinée" : p.statut === "annulee" ? "Match annulé" : "Proposition envoyée, en attente"}</span>`;
      else if (ui.open === a.id) act = `<form data-form="propose" data-id="${esc(a.id)}"><label for="pm-${esc(a.id)}">Un mot pour le club (facultatif)</label><textarea id="pm-${esc(a.id)}" name="message" maxlength="300" placeholder="ex. Partants, on peut recevoir sur synthétique."></textarea><div class="act"><button class="btn acc" type="submit">Envoyer ma proposition</button><button class="btn ghost" type="button" data-act="close">Annuler</button></div></form>`;
      else act = `<button class="btn acc" data-act="open" data-id="${esc(a.id)}">${a.type === "tournoi" ? "Inscrire mon équipe" : "Je suis partant"}</button>`;
      return `<article class="card" id="c-${esc(a.id)}">${dateBox(a.date, a.heure)}
        <h3><span class="who-c">${av(a.team)}${esc(a.team.club)}</span><span class="km">${Math.round(a.km)} km</span></h3>
        <div class="chips">${a.type === "tournoi" ? `<span class="chip y">Tournoi · ${esc(a.places)} équipes</span>` : ""}<span class="chip">${esc(cat(a.team.categorie))}</span>${surclasse(a) ? `<span class="chip y">Surclassement</span>` : ""}${ouvert(a)}<span class="chip">${esc(fmtOf(a))}</span><span class="chip${close ? " y" : ""}">${esc(niv(a.team.niveau))}${close ? " · niveau proche" : ""}</span><span class="chip">${esc(LIEUX[a.lieu] || "")} · ${esc(a.team.commune)}</span>${gym(withStade(a, a.team))}</div>
        <p class="msg">${esc(a.message)}</p>
        <div class="act">${act}<button class="btn ghost icon" type="button" data-act="share-annonce" data-id="${esc(a.id)}" aria-label="Partager cette annonce" title="Partager">🔗</button></div></article>`;
    };
    const cards = list.map(carte).join("");
    const focusCard = focus ? `<p class="focus-lbl">📩 Annonce partagée avec toi</p><div class="list focus">${carte(focus)}</div>` : "";
    const per = [["tout", "Toutes"], ["we", "Ce week-end"], ["7", "7 jours"], ["30", "30 jours"]];
    return `<div class="section">
      <h1>Matchs dispo autour de toi</h1>
      ${modes()}
      ${focusCard}
      <div class="radar">
        <div class="fig"><svg id="radar" role="img" aria-label="Carte des adversaires autour de ton terrain"></svg></div>
        <div><div class="big">${list.length}</div><p>${list.length > 1 ? "dates libres" : "date libre"} à moins de ${ui.rayon} km de ${esc(team.commune)}${{ we: " ce week-end", "7": " dans les 7 jours", "30": " dans les 30 jours" }[ui.periode] || ""}</p>
          <label for="rayon">Rayon : <span id="rv">${ui.rayon}</span> km</label><input id="rayon" type="range" min="10" max="150" step="5" value="${ui.rayon}"></div>
      </div>
      <div class="periodes" role="group" aria-label="Période">${per.map(([k, l]) => `<button type="button" data-act="periode" data-id="${k}" class="${(ui.periode || "tout") === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="filters">
        <label class="chk"><input type="checkbox" id="fcat"${ui.memeCat ? " checked" : ""}> Ouvertes à ma catégorie et mon niveau</label>
        <label class="chk"><input type="checkbox" id="ffmt"${ui.memeFormat ? " checked" : ""}> Mon format uniquement (${esc(team.format)})</label>
      </div>
      ${api.mode === "demo" ? `<p class="muted small">Clubs et annonces fictifs de démonstration.</p>` : ""}
      <div class="list">${cards || emptyBox("Aucune date libre dans ce rayon", "Élargis le rayon, retire un filtre, ou publie ta propre date pour que les clubs te trouvent.", `<a class="btn" href="#publier" style="margin-top:14px">Publier une date</a>`)}</div>
    </div>`;
  };

  V.publier = () => {
    const e = ui.edit, tn = e ? e.type === "tournoi" : false;
    const defi = ui.defi || (e && e.cible_team ? (e.cible || { id: e.cible_team, club: "l'équipe invitée" }) : null);
    const fl = fmtsFor(cat(team.categorie)), f0 = e && e.format ? e.format : (fl.includes(team.format) ? team.format : fl[0]);
    const fs = fl.includes(f0) ? fl : fl.concat([f0]);
    const cs = e ? catsOf(Object.assign({ team }, e)) : [cat(team.categorie)];
    const lieu0 = e ? e.lieu : "dom";
    const typeField = defi ? `<input type="hidden" name="type" value="match"><p style="margin-top:6px"><span class="chip">Match amical</span></p>` : e
      ? `<input type="hidden" name="type" value="${tn ? "tournoi" : "match"}"><p style="margin-top:6px"><span class="chip">${tn ? "Tournoi" : "Match amical"}</span></p>`
      : `<div class="seg"><input type="radio" name="type" id="t-match" value="match" checked><label for="t-match">Match amical</label><input type="radio" name="type" id="t-tournoi" value="tournoi"><label for="t-tournoi">Tournoi</label></div>`;
    const nPend = e ? (e.propositions || []).filter(p => p.statut === "en_attente").length : 0;
    return `<div class="section">
    <h1>${e ? (defi ? "Modifier mon défi" : "Modifier mon annonce") : defi ? `Proposer un match à ${esc(defi.club)}` : "Publier une date libre"}</h1>
    ${defi && !e ? `<div class="defi-head">${av(defi)}<div><b>${esc(defi.club)}</b><small>${esc(cat(defi.categorie || ""))}${defi.commune ? " · " + esc(defi.commune) : ""}${defi.km != null ? " · " + Math.round(defi.km) + " km" : ""}</small></div></div>` : ""}
    <p class="muted" style="margin-top:8px">${defi && !e ? `${esc(defi.club)} recevra ta proposition par notification et par e-mail, et pourra l'accepter ou la décliner. Elle n'est pas visible des autres clubs.` : e ? (nPend ? `${nPend} club(s) se sont déjà proposés : ils verront ta nouvelle date ou ton nouvel horaire dans l'appli.` : "Change ce que tu veux, puis enregistre.") : `Les clubs proches de ${esc(team.commune)} la verront et pourront se proposer. Tu choisis ensuite ton adversaire, ou les équipes de ton tournoi.`}</p>
    <form data-form="annonce"${e ? ` data-id="${esc(e.id)}"` : ""}${defi ? ` data-defi="${esc(defi.id)}"` : ""}>
      <label>Type</label>
      ${typeField}
      <label>Format</label>
      <div class="seg">${fs.map((f, i) => `<input type="radio" name="format" id="f-${i}" value="${esc(f)}"${f === f0 ? " checked" : ""}><label for="f-${i}">${esc(f)}</label>`).join("")}</div>
      <div id="b-gym"${f0 === "Futsal" ? "" : " hidden"}><label for="gy">Gymnase (nom et adresse)</label><input id="gy" name="gymnase" maxlength="150" value="${esc(e ? (e.gymnase || "") : (team.gymnase || ""))}" placeholder="ex. Gymnase Jules Verne, rue des Sports, Amiens"><p class="muted small" style="margin-top:6px">Obligatoire si tu reçois. Laisse vide si tu joues uniquement à l'extérieur.</p></div>
      <div class="row">
        <div><label for="d">Date</label><input id="d" name="date" type="date" min="${todayISO()}" value="${esc(e ? e.date : "")}" required></div>
        <div><label for="h">Heure</label><input id="h" name="heure" type="time" value="${esc(e ? (e.heure || "") : (team.format === "Foot à 8" || team.categorie.startsWith("Vét") ? "20:30" : "15:00"))}" required></div>
      </div>
      ${!e && !defi ? `<div id="extra-dates"></div><button type="button" class="btn-link" data-act="add-date" style="padding-top:8px">+ Ajouter une autre date (même heure, mêmes réglages)</button>` : ""}
      <div id="b-places"${tn ? "" : " hidden"}><label for="pl">Nombre d'équipes recherchées</label><input id="pl" name="places" type="number" min="2" max="32" value="${esc(e && tn ? e.places : 4)}"><p class="muted small" style="margin-top:6px">Le tournoi se joue chez toi. Tu valides les équipes une par une ; l'annonce se ferme quand c'est complet.</p></div>
      <div id="b-lieu"${tn ? " hidden" : ""}><label>Où jouer ?</label>
      <div class="seg">${Object.entries(LIEUX_MOI).map(([k, v]) => `<input type="radio" name="lieu" id="l-${k}" value="${k}"${k === lieu0 ? " checked" : ""}><label for="l-${k}">${v}</label>`).join("")}</div></div>
      ${defi ? "" : `<label>Catégories acceptées</label>
      <div class="seg">${CATS.map((c, i) => `<input type="checkbox" name="cats" id="c-${i}" value="${esc(c)}"${cs.includes(c) ? " checked" : ""}><label for="c-${i}">${esc(c)}</label>`).join("")}</div>
      <label>Niveau accepté</label>
      <div class="row"><div><select name="nmin" aria-label="Niveau minimum">${opts(NIVEAUX, e && e.niveau_min != null ? e.niveau_min : 0, true)}</select></div><div><select name="nmax" aria-label="Niveau maximum">${opts(NIVEAUX, e && e.niveau_max != null ? e.niveau_max : NIVEAUX.length - 1, true)}</select></div></div>
      <p class="muted small" style="margin-top:6px">De… à… Laisse Loisir à R1 pour accepter tous les niveaux.</p>`}
      <label for="m">Message (facultatif)</label><textarea id="m" name="message" maxlength="300" placeholder="ex. Terrain synthétique éclairé, 3e mi-temps offerte.">${esc(e ? (e.message || "") : "")}</textarea>
      <button class="btn full" type="submit">${e ? "Enregistrer les modifications" : defi ? "Envoyer la proposition" : "Publier"}</button>
      ${defi && !e ? `<button class="btn ghost full" type="button" data-act="defi-cancel" style="margin-top:10px">Annuler</button>` : ""}
      ${e ? `<button class="btn ghost full" type="button" data-act="edit-cancel" style="margin-top:10px">Annuler</button>` : ""}
    </form></div>`;
  };

  // --- tableau de bord admin (protégé côté serveur par fm_admin_stats)
  V.admin = async () => {
    let s;
    try { s = await api.adminStats(); }
    catch (e) { return `<div class="section">${emptyBox("Accès réservé", "Cette page est réservée à l'administrateur de FootMatch.", `<a class="btn" href="#trouver" style="margin-top:14px">Retour</a>`)}</div>`; }
    ui.adminData = s;
    const d = v => v ? new Date(v).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—";
    const tile = (n, l) => `<div class="kpi"><b>${esc(n)}</b><span>${esc(l)}</span></div>`;
    const max = Math.max(1, ...s.par_categorie.map(x => x.n));
    const bars = arr => arr.map(x => `<div class="bar-row"><span>${esc(x.cat || x.commune || "—")}</span><div class="bar-track"><i style="width:${Math.round(x.n / max * 100)}%"></i></div><b>${esc(x.n)}</b></div>`).join("");
    const recent = v => v && Date.now() - new Date(v).getTime() < 7 * 864e5;
    const srcIco = { mail: "✉️", diffusion: "📣", push: "🔔", lien: "🔗", relance: "⏰" };
    const vu = u => u.derniere_visite !== undefined
      ? (u.derniere_visite ? d(u.derniere_visite) + (u.derniere_source && recent(u.derniere_source_at) ? " " + srcIco[u.derniere_source] : "") : "—")
      : d(u.last_sign_in_at);
    const rows = s.inscrits.map(u => `<tr${recent(u.derniere_visite) ? ' class="actif"' : ""}><td>${esc(u.club || "— pas d'équipe —")}<br><span class="muted small">${esc(u.email)}</span></td><td>${esc(u.categorie || "")}</td><td>${esc(u.commune || "")}</td><td>${d(u.created_at)}</td><td>${vu(u)}</td><td>${esc(u.nb_visites ?? "")}</td><td>${esc(u.annonces)}</td></tr>`).join("");
    return `<div class="section">
      <div class="head"><h1>Tableau de bord</h1><button class="btn ghost" type="button" data-act="admin-csv">Export CSV</button></div>
      <div class="kpis">${tile(s.comptes, "comptes")}${tile("+" + s.comptes_7j, "sur 7 jours")}${tile(s.equipes, "équipes")}${tile(s.annonces_ouvertes, "annonces ouvertes")}${tile(s.annonces, "annonces au total")}${tile(s.propositions, "propositions")}${tile(s.matchs_valides, "matchs validés")}${s.actifs_7j != null ? tile(s.actifs_7j, "actifs sur 7 jours") + tile(s.revenus_7j, "revenus via un message (7 j)") : ""}</div>
      ${s.matchs ? (() => {
        const lbl = { acceptee: ["ok", "✓ Validé"], en_attente: ["wait", "En attente"], refusee: ["no", "Décliné"], annulee: ["no", "Annulé"] };
        const val = s.matchs.filter(m => m.statut === "acceptee");
        const rowsM = s.matchs.map(m => `<tr><td><b>${esc(m.club_annonce)}</b> <span class="muted small">${esc(m.cat_annonce)}</span><br>vs <b>${esc(m.club_adverse)}</b> <span class="muted small">${esc(m.cat_adverse)}</span>${m.defi ? ` <span class="chip y">Défi</span>` : m.type === "tournoi" ? ` <span class="chip y">Tournoi</span>` : ""}</td><td>${d(m.date_match)}${m.heure ? "<br>" + esc(m.heure) : ""}</td><td><span class="status ${lbl[m.statut] ? lbl[m.statut][0] : ""}">${lbl[m.statut] ? lbl[m.statut][1] : esc(m.statut)}</span></td><td>${d(m.propose_le)}</td></tr>`).join("");
        const rowsA = (s.annonces_recentes || []).map(a => `<tr><td><b>${esc(a.club)}</b> <span class="muted small">${esc(a.categorie)} · ${esc(a.commune)}</span>${a.defi ? ` <span class="chip y">Défi</span>` : a.type === "tournoi" ? ` <span class="chip y">Tournoi</span>` : ""}</td><td>${d(a.date_match)}</td><td>${a.statut === "pourvue" ? "✓ Pourvue" : a.date_match < todayISO() ? "Passée" : "Ouverte"}</td><td>${esc(a.propositions)}</td><td>${d(a.publiee_le)}</td></tr>`).join("");
        return `<h2 style="margin-top:28px">Matchs calés (${val.length} validé${val.length > 1 ? "s" : ""})</h2>
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Match</th><th>Date</th><th>Statut</th><th>Proposé le</th></tr></thead><tbody>${rowsM || `<tr><td colspan="4" class="muted">Aucune proposition pour l'instant.</td></tr>`}</tbody></table></div>
          <h2 style="margin-top:28px">Dernières annonces</h2>
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Club</th><th>Date</th><th>État</th><th>Prop.</th><th>Publiée</th></tr></thead><tbody>${rowsA}</tbody></table></div>`;
      })() : ""}
      <h2 style="margin-top:28px">Équipes par catégorie</h2><div class="bars">${bars(s.par_categorie)}</div>
      <h2 style="margin-top:28px">Communes (top 15)</h2><div class="bars">${(() => { const m = Math.max(1, ...s.par_commune.map(x => x.n)); return s.par_commune.map(x => `<div class="bar-row"><span>${esc(x.commune)}</span><div class="bar-track"><i style="width:${Math.round(x.n / m * 100)}%"></i></div><b>${esc(x.n)}</b></div>`).join(""); })()}</div>
      <h2 style="margin-top:28px">Inscrits (${esc(s.inscrits.length)})</h2>
      <p class="muted small" style="margin-top:6px">Classés du plus récemment venu au plus ancien. En vert : venus dans les 7 derniers jours. Revenu grâce à : ✉️ un e-mail · 📣 le message à tous · 🔔 une notification · 🔗 un lien d'annonce partagé · ⏰ la relance des comptes sans équipe.</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Club / e-mail</th><th>Cat.</th><th>Commune</th><th>Inscrit</th><th>Dernière visite</th><th>Visites</th><th>Ann.</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  };

  V.annonces = async () => {
    const list = (await api.myAnnonces()).sort((x, y) => x.date.localeCompare(y.date));
    ui.mesAnnonces = list;
    const cards = list.map(a => {
      const ps = (a.propositions || []).slice().sort((x, y) => (x.statut === "en_attente" ? 0 : 1) - (y.statut === "en_attente" ? 0 : 1));
      const tn = a.type === "tournoi", nAcc = ps.filter(p => p.statut === "acceptee").length;
      const cib = a.cible_team ? (a.cible || { club: "l'équipe invitée" }) : null, decline = cib && ps.some(p => p.team_id === a.cible_team && p.statut === "refusee");
      const st = cib && a.statut === "ouverte" && a.date >= todayISO() ? (decline ? `<span class="status no">Défi décliné par ${esc(cib.club)}</span>` : `<span class="status wait">Défi envoyé · en attente de ${esc(cib.club)}</span>`) : tn && a.statut === "ouverte" && a.date >= todayISO() ? `<span class="status wait">Tournoi · ${nAcc}/${esc(a.places)} équipes · ${ps.filter(p => p.statut === "en_attente").length} en attente</span>` : a.statut === "pourvue" ? `<span class="status ok">✓ ${tn ? "Tournoi complet" : "Adversaire trouvé"}</span>` : a.date < todayISO() ? `<span class="status no">Date passée</span>` : `<span class="status wait">Ouverte · ${ps.filter(p => p.statut === "en_attente").length} proposition(s)</span>`;
      const props = ps.map(p => {
        const d = km(team, p.team);
        const btns = p.statut === "en_attente" && a.statut === "ouverte"
          ? `<div class="act"><button class="btn" data-act="accept" data-id="${esc(p.id)}">${tn ? "Valider cette équipe" : "Valider ce match"}</button><button class="btn ghost" data-act="refuse" data-id="${esc(p.id)}">Décliner</button></div>`
          : `<span class="status ${p.statut === "acceptee" ? "ok" : "no"}">${p.statut === "acceptee" ? "✓ Validé — contact dans Matchs" : p.statut === "annulee" ? "Match annulé" : "Déclinée"}</span>`;
        return `<div class="prop"><b class="who-c">${av(p.team)}${esc(p.team ? p.team.club : "Club")}</b><div class="chips">${p.team ? `<span class="chip">${esc(cat(p.team.categorie))}</span><span class="chip">${esc(niv(p.team.niveau))}</span><span class="chip">${esc(p.team.commune)}${d != null ? " · " + Math.round(d) + " km" : ""}</span>` : ""}</div>${p.message ? `<p class="msg">« ${esc(p.message)} »</p>` : ""}${btns}</div>`;
      }).join("");
      return `<article class="card">${dateBox(a.date, a.heure)}
        <h3><span>${cib ? "Défi → " + esc(cib.club) : tn ? "Tournoi à domicile" : esc(LIEUX_MOI[a.lieu] || "")}</span></h3><div>${st}</div><div class="chips"><span class="chip">${esc(fmtOf(Object.assign({ team }, a)))}</span>${ouvert(Object.assign({ team }, a))}${gym(withStade(Object.assign({ team }, a), team))}</div><p class="msg">${esc(a.message)}</p>
        ${props ? `<div class="props">${props}</div>` : ""}
        ${a.statut === "ouverte" && a.date >= todayISO() ? `<div class="act">${decline ? `<button class="btn acc" data-act="open-all" data-id="${esc(a.id)}">Ouvrir à tous les clubs</button>` : ""}${cib ? "" : `<button class="btn ghost" data-act="share-mine" data-id="${esc(a.id)}">🔗 Partager</button>`}<button class="btn ghost" data-act="edit" data-id="${esc(a.id)}">Modifier</button>${!nAcc ? `<button class="btn danger" data-act="del" data-id="${esc(a.id)}">${ui.confirmDel === a.id ? "Confirmer la suppression" : "Supprimer"}</button>` : ""}</div>` : ""}</article>`;
    }).join("");
    return `<div class="section"><div class="head"><h1>Mes annonces</h1><a class="btn acc" href="#publier">+ Date</a></div>
      <div class="list">${cards || emptyBox("Aucune annonce", "Publie une date libre : les clubs du coin pourront se proposer.", `<a class="btn" href="#publier" style="margin-top:14px">Publier une date</a>`)}</div></div>`;
  };

  V.matchs = async () => {
    const [mine, sent, recus] = await Promise.all([api.myAnnonces(), api.myPropositions(), api.myDefisRecus ? api.myDefisRecus() : []]);
    const defisRecus = recus.filter(a => !sent.some(p => p.annonce_id === a.id));
    const defiCards = defisRecus.map(a => { const d = km(team, a.team);
      return `<article class="card defi">${dateBox(a.date, a.heure)}<h3><span class="who-c">${av(a.team)}${esc(a.team ? a.team.club : "Un club")}</span>${d != null ? `<span class="km">${Math.round(d)} km</span>` : ""}</h3>
        <div class="chips"><span class="chip y">${esc({ dom: "Chez eux", ext: "Chez toi", ind: "Lieu à définir" }[a.lieu] || "")}</span>${a.team ? `<span class="chip">${esc(cat(a.team.categorie))}</span><span class="chip">${esc(niv(a.team.niveau))}</span>` : ""}<span class="chip">${esc(fmtOf(a))}</span>${gym(withStade(a, a.lieu === "ext" ? team : a.team))}</div>
        <p class="msg">${esc(longDate(a.date))}${a.heure ? " à " + esc(a.heure) : ""}${a.message ? `<br>« ${esc(a.message)} »` : ""}</p>
        <div class="act"><button class="btn acc" data-act="defi-oui" data-id="${esc(a.id)}">✅ Accepter</button><button class="btn ghost" data-act="defi-non" data-id="${esc(a.id)}">Décliner</button></div></article>`; }).join("");
    const ms = [], today = todayISO();
    const garde = p => p.statut === "acceptee" || (p.statut === "annulee");
    mine.forEach(a => (a.propositions || []).filter(garde).forEach(p => ms.push({ id: p.id, statut: p.statut, annulePar: p.annulee_par, motif: p.motif_annulation, tn: a.type === "tournoi", fmt: fmtOf(Object.assign({ team }, a)), gymnase: a.gymnase, stade: fmtOf(Object.assign({ team }, a)) === "Futsal" ? "" : (a.lieu === "ext" ? (p.team && p.team.terrain) : team.terrain) || "", titre: a.type === "tournoi" ? "Tournoi · " + (p.team ? p.team.club : "") + " inscrit" : "vs " + (p.team ? p.team.club : "?"), date: a.date, heure: a.heure, adv: p.team, lieu: LIEUX_MOI[a.lieu], chez: a.lieu === "ext" ? (p.team && p.team.commune) : team.commune })));
    sent.filter(p => garde(p) && p.annonce).forEach(p => ms.push({ id: p.id, statut: p.statut, annulePar: p.annulee_par, motif: p.motif_annulation, tn: p.annonce.type === "tournoi", fmt: fmtOf(p.annonce), gymnase: p.annonce.gymnase, stade: fmtOf(p.annonce) === "Futsal" ? "" : (p.annonce.lieu === "ext" ? team.terrain : p.annonce.team && p.annonce.team.terrain) || "", titre: (p.annonce.type === "tournoi" ? "Tournoi chez " : "vs ") + (p.annonce.team ? p.annonce.team.club : "?"), date: p.annonce.date, heure: p.annonce.heure, adv: p.annonce.team, lieu: { dom: "À l'extérieur", ext: "À domicile", ind: "Lieu à définir" }[p.annonce.lieu], chez: p.annonce.lieu === "dom" ? p.annonce.team.commune : p.annonce.lieu === "ext" ? team.commune : "" }));
    // On garde les matchs validés, et les annulés seulement s'ils sont à venir (pour en garder la trace)
    const list = ms.filter(m => m.statut === "acceptee" || m.date >= today).sort((x, y) => x.date.localeCompare(y.date));
    const contacts = await Promise.all(list.map(m => m.adv && m.statut === "acceptee" ? api.contactOf(m.adv.id).catch(() => null) : null));
    ui.matchs = list.map((m, i) => Object.assign({}, m, { contact: contacts[i] }));
    const wait = sent.filter(p => p.statut === "en_attente" && p.annonce);
    const cards = ui.matchs.map(m => {
      const c = m.contact, futur = m.date >= today, lieuTxt = [m.gymnase || m.stade, m.chez].filter(Boolean).join(", ");
      if (m.statut === "annulee") return `<article class="card annule">${dateBox(m.date, m.heure)}<h3><span>${esc(m.titre)}</span></h3>
        <span class="status no">Annulé ${m.annulePar === team.id ? "par toi" : "par " + esc(m.adv ? m.adv.club : "l'autre club")}</span>${m.motif ? `<p class="msg">« ${esc(m.motif)} »</p>` : ""}</article>`;
      const tel = c && c.tel ? String(c.tel).replace(/[^+0-9]/g, "") : "";
      const wa = tel ? (tel.startsWith("+") ? tel.slice(1) : tel.startsWith("0") && tel.length === 10 ? "33" + tel.slice(1) : tel) : "";
      const waTxt = encodeURIComponent(`Bonjour, c'est ${team.club} (${cat(team.categorie)}) via FootMatch, pour notre match du ${longDate(m.date)}${m.heure ? " à " + m.heure : ""} ⚽`);
      const annul = ui.cancelMatch === m.id ? `<form data-form="annuler-match" data-id="${esc(m.id)}" class="cancel-box">
          <label for="mo-${esc(m.id)}">Motif (facultatif, envoyé à ${esc(m.adv ? m.adv.club : "l'autre club")})</label>
          <textarea id="mo-${esc(m.id)}" name="motif" maxlength="200" placeholder="ex. Gymnase indisponible, pas assez de joueurs…"></textarea>
          <div class="act"><button class="btn danger" type="submit">Confirmer l'annulation</button><button class="btn ghost" type="button" data-act="cancel-match-no">Garder le match</button></div></form>`
        : (futur ? `<button class="btn-link danger-link" type="button" data-act="cancel-match" data-id="${esc(m.id)}">Annuler ${m.tn ? "cette participation" : "ce match"}</button>` : "");
      return `<article class="card">${dateBox(m.date, m.heure)}<h3><span>${esc(m.titre)}</span></h3>
        <div class="chips"><span class="chip y">${esc(m.lieu)}</span>${m.chez ? `<span class="chip">${esc(m.chez)}</span>` : ""}${gym(m)}</div>
        <p class="msg">${esc(longDate(m.date))}${m.heure ? " à " + esc(m.heure) : ""}</p>
        ${c ? `<div class="contact"><b>${esc(c.nom)}</b>${c.tel ? `<span>${esc(c.tel)}</span>` : ""}${c.email ? `<span>${esc(c.email)}</span>` : ""}</div>` : ""}
        <div class="quick">
          ${tel ? `<a class="btn ghost" href="tel:${esc(tel)}">📞 Appeler</a>` : ""}
          ${wa ? `<a class="btn wa" href="https://wa.me/${esc(wa)}?text=${waTxt}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
          ${futur ? `<button class="btn ghost" type="button" data-act="ics" data-id="${esc(m.id)}">📅 Agenda</button>` : ""}
          ${lieuTxt ? `<a class="btn ghost" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lieuTxt)}" target="_blank" rel="noopener">🧭 Itinéraire</a>` : ""}
        </div>
        ${annul}</article>`; }).join("");
    const waits = wait.map(p => `<article class="card">${dateBox(p.annonce.date, p.annonce.heure)}<h3><span>${esc(p.annonce.team ? p.annonce.team.club : "")}</span></h3><span class="status wait">En attente de leur réponse</span><div class="act"><button class="btn ghost" data-act="cancel" data-id="${esc(p.id)}">Retirer ma proposition</button></div></article>`).join("");
    return `<div class="section">${defiCards ? `<h1>On te défie ⚽</h1><div class="list" style="margin-bottom:28px">${defiCards}</div>` : ""}<h1>Mes matchs</h1>
      <div class="list">${cards || emptyBox("Pas encore de match validé", "Propose ton équipe sur une date libre, ou valide une proposition reçue sur tes annonces.", `<a class="btn" href="#trouver" style="margin-top:14px">Trouver un match</a>`)}</div>
      ${waits ? `<h2 style="margin-top:28px">Mes propositions en attente</h2><div class="list">${waits}</div>` : ""}</div>`;
  };

  // Fichier agenda (.ics) : s'ouvre dans le calendrier du téléphone ou de l'ordinateur
  function icsMatch(m) {
    const e = v => String(v || "").replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
    const d = m.date.replace(/-/g, ""), now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    let start, end;
    if (m.heure && /^\d{1,2}:\d{2}/.test(m.heure)) {
      const [h, mi] = m.heure.split(":").map(Number), fin = new Date(2000, 0, 1, h + 2, mi);
      start = "DTSTART:" + d + "T" + String(h).padStart(2, "0") + String(mi).padStart(2, "0") + "00";
      const nd = fin.getDate() > 1 ? (() => { const x = parseD(m.date); x.setDate(x.getDate() + 1); return x.getFullYear() + String(x.getMonth() + 1).padStart(2, "0") + String(x.getDate()).padStart(2, "0"); })() : d;
      end = "DTEND:" + nd + "T" + String(fin.getHours()).padStart(2, "0") + String(fin.getMinutes()).padStart(2, "0") + "00";
    } else {
      const x = parseD(m.date); x.setDate(x.getDate() + 1);
      start = "DTSTART;VALUE=DATE:" + d; end = "DTEND;VALUE=DATE:" + x.getFullYear() + String(x.getMonth() + 1).padStart(2, "0") + String(x.getDate()).padStart(2, "0");
    }
    const c = m.contact, lieu = [m.gymnase || m.stade, m.chez].filter(Boolean).join(", ");
    const desc = [m.fmt, m.lieu, c ? "Contact : " + [c.nom, c.tel, c.email].filter(Boolean).join(" · ") : "", "Organisé via footmatch.fr"].filter(Boolean).join("\n");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FootMatch//FR", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      "UID:" + m.id + "@footmatch.fr", "DTSTAMP:" + now, start, end,
      "SUMMARY:" + e("⚽ " + team.club + " " + m.titre), lieu ? "LOCATION:" + e(lieu) : "", "DESCRIPTION:" + e(desc),
      "BEGIN:VALARM", "TRIGGER:-PT3H", "ACTION:DISPLAY", "DESCRIPTION:" + e("Match " + m.titre), "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
  }

  // --- radar
  let ro;
  function drawRadar() {
    const s = $("#radar"); if (!s || !team) return;
    const draw = () => {
      const W = s.clientWidth, H = s.clientHeight; if (!W) return;
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 10;
      const k = Math.cos(team.lat * Math.PI / 180);
      const pts = (ui.list || []).map(a => {
        const dx = (a.team.lng - team.lng) * 111.32 * k, dy = (a.team.lat - team.lat) * 110.57;
        return { id: a.id, x: cx + dx / ui.rayon * R, y: cy - dy / ui.rayon * R, club: a.team.club };
      });
      const rings = [1, 2 / 3, 1 / 3].map(f => `<circle cx="${cx}" cy="${cy}" r="${R * f}" fill="none" stroke="rgba(255,255,255,${f === 1 ? .9 : .35})" stroke-width="${f === 1 ? 2 : 1.2}"/>`).join("");
      const lbl = W > 200 ? [1, 2 / 3, 1 / 3].map(f => `<text x="${cx + 4}" y="${cy - R * f + 14}" fill="rgba(255,255,255,.75)" font-size="11" font-family="Inter">${Math.round(ui.rayon * f)} km</text>`).join("") : "";
      s.innerHTML = `<line x1="${cx - R}" y1="${cy}" x2="${cx + R}" y2="${cy}" stroke="rgba(255,255,255,.35)" stroke-width="1.2"/>${rings}${lbl}
        ${pts.map(p => `<g data-act="jump" data-id="${esc(p.id)}" style="cursor:pointer"><circle cx="${p.x}" cy="${p.y}" r="12" fill="transparent"/><circle cx="${p.x}" cy="${p.y}" r="6.5" fill="#d6ee2a" stroke="#0a5227" stroke-width="2"><title>${esc(p.club)}</title></circle></g>`).join("")}
        <circle cx="${cx}" cy="${cy}" r="9" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="4" fill="#0f6b34"/>`;
    };
    if (ro) ro.disconnect();
    ro = new ResizeObserver(draw); ro.observe(s);
  }

  // --- rendu principal
  let renderSeq = 0;
  async function render() {
    const seq = ++renderSeq;
    header();
    let html;
    try {
      if (!api) html = `<p class="pad muted">Chargement…</p>`;
      else if (LEGAL.includes(route())) html = V.legal(route());
      else if (api.pendingConfirm) html = V.confirm();
      else if (api.recovery) html = V.newpass();
      else if (api.mode === "live" && user && !(user.user_metadata && user.user_metadata.cgu_acceptees)) html = V.consent();
      else if (api.mode === "live" && !user) html = V.auth();
      else if (!team) html = await V.equipe();
      else html = await V[route()]();
    } catch (e) {
      html = `<div class="section">${emptyBox("Oups, ça n'a pas chargé", esc(e.message || "Erreur inconnue"), `<button class="btn" data-act="retry" style="margin-top:14px">Réessayer</button>`)}</div>`;
    }
    if (seq !== renderSeq) return;
    view.innerHTML = html;
    header();
    if (team && route() === "trouver") drawRadar();
    badge().catch(() => {});
    updateInstall();
  }

  // --- événements
  view.addEventListener("click", async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const id = b.dataset.id, act = b.dataset.act;
    try {
      if (act === "open") { ui.open = id; await render(); const f = document.querySelector(`#c-${CSS.escape(id)} textarea`); f && f.focus(); }
      else if (act === "close") { ui.open = null; render(); }
      else if (act === "jump") { const c = document.getElementById("c-" + id); if (c) { c.scrollIntoView({ behavior: "smooth", block: "center" }); c.classList.add("hl"); setTimeout(() => c.classList.remove("hl"), 1500); } }
      else if (act === "accept") { busy(b, true); await api.accept(id); toast("Validé ! Le contact du club est dans Matchs."); render(); }
      else if (act === "refuse") { busy(b, true); await api.refuse(id); toast("Proposition déclinée."); render(); }
      else if (act === "cancel") { busy(b, true); await api.cancelProposition(id); toast("Proposition retirée."); render(); }
      else if (act === "edit") { const a = (ui.mesAnnonces || []).find(x => x.id === id); if (a) { ui.edit = a; go("publier"); } }
      else if (act === "admin-csv" && ui.adminData) {
        const q = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
        const lines = [["Club", "E-mail", "Catégorie", "Commune", "Inscrit le", "Dernière visite", "Visites", "Revenu via", "Annonces"].map(q).join(";")]
          .concat(ui.adminData.inscrits.map(u => [u.club, u.email, u.categorie, u.commune, u.created_at ? u.created_at.slice(0, 10) : "", (u.derniere_visite || u.last_sign_in_at || "").slice(0, 10), u.nb_visites ?? "", u.derniere_source || "", u.annonces].map(q).join(";")));
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" }));
        a.download = "footmatch-inscrits-" + todayISO() + ".csv"; document.body.appendChild(a); a.click(); a.remove();
      }
      else if (act === "push-on") { busy(b, true); try { await pushOn(); toast("Notifications activées 🔔"); } catch (err) { toast(frErr(err)); } render(); }
      else if (act === "push-off") { busy(b, true); try { await pushOff(); toast("Notifications désactivées sur ce téléphone."); } catch (err) { toast(frErr(err)); } render(); }
      else if (act === "team-switch") { await switchTeam(id); }
      else if (act === "team-new") { ui.newTeam = true; ui.commune = null; render(); window.scrollTo(0, 0); }
      else if (act === "team-new-cancel") { ui.newTeam = false; ui.commune = null; render(); }
      else if (act === "team-del") {
        if (!ui.confirmTeamDel) { ui.confirmTeamDel = true; render(); return; }
        busy(b, true); const nom = team.club + " · " + cat(team.categorie);
        team = await api.deleteTeam(); resetTeamUi(); toast(`Équipe ${nom} supprimée.`); go("equipe");
      }
      else if (act === "periode") { ui.periode = id; saveFiltres(); render(); }
      else if (act === "share-annonce") { const a = (ui.list || []).find(x => x.id === id); if (a) await shareAnnonce(a, false); }
      else if (act === "share-mine") { const a = (ui.mesAnnonces || []).find(x => x.id === id); if (a) await shareAnnonce(a, true); }
      else if (act === "add-date") {
        const box = $("#extra-dates"); if (!box) return;
        if (box.children.length >= 7) { toast("8 dates maximum par publication."); return; }
        const row = document.createElement("div"); row.className = "extra-date";
        const last = [...document.querySelectorAll('#d, #extra-dates input')].map(i => i.value).filter(Boolean).sort().pop();
        row.innerHTML = `<input type="date" name="dates_extra" min="${todayISO()}" value="${last ? plusJours(last, 7) : ""}" aria-label="Autre date"><button type="button" class="btn ghost" data-act="del-date" aria-label="Retirer cette date">✕</button>`;
        box.appendChild(row);
      }
      else if (act === "del-date") { const r = b.closest(".extra-date"); if (r) r.remove(); }
      else if (act === "mode-annonces" || act === "mode-equipes") { ui.trouverMode = act === "mode-equipes" ? "equipes" : "annonces"; render(); }
      else if (act === "defier") { const t = (ui.teamsList || []).find(x => x.id === id); if (t) { ui.defi = t; ui.edit = null; go("publier"); } }
      else if (act === "defi-cancel") { ui.defi = null; go("trouver"); }
      else if (act === "defi-oui") { busy(b, true); await api.repondreDefi(id, true); toast("Match validé ! Le contact du club est juste en dessous."); render(); }
      else if (act === "defi-non") { busy(b, true); await api.repondreDefi(id, false); toast("Défi décliné. Le club est prévenu."); render(); }
      else if (act === "open-all") { busy(b, true); await api.ouvrirATous(id); toast("Ta date est maintenant visible par tous les clubs."); render(); }
      else if (act === "cancel-match") { ui.cancelMatch = id; render(); }
      else if (act === "cancel-match-no") { ui.cancelMatch = null; render(); }
      else if (act === "ics") {
        const m = (ui.matchs || []).find(x => x.id === id); if (!m) return;
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([icsMatch(m)], { type: "text/calendar;charset=utf-8" }));
        a.download = "match-" + m.date + ".ics"; document.body.appendChild(a); a.click(); a.remove();
        toast("Ouvre le fichier pour l'ajouter à ton agenda.");
      }
      else if (act === "edit-cancel") { ui.edit = null; go("annonces"); }
      else if (act === "del") {
        if (ui.confirmDel !== id) { ui.confirmDel = id; render(); return; }
        ui.confirmDel = null; await api.deleteAnnonce(id); toast("Annonce supprimée."); render();
      }
      else if (act === "pick-commune") { ui.commune = ui.communes[Number(b.dataset.i)]; $("#commune").value = ui.commune.nom; $("#sugg").innerHTML = ""; $("#picked").textContent = "✓ " + ui.commune.nom + (ui.commune.dep ? " (" + ui.commune.dep + ")" : ""); }
      else if (act === "auth-forgot") { ui.authMode = "forgot"; render(); }
      else if (act === "auth-login") { ui.authMode = "login"; render(); }
      else if (act === "auth-switch") { ui.authMode = ui.authMode === "login" ? "signup" : "login"; render(); }
      else if (act === "reset") { api.reset(); team = null; ui.commune = null; toast("Démo réinitialisée."); go("equipe"); }
      else if (act === "retry") render();
      else if (act === "back") { if (history.length > 1) history.back(); else go("trouver"); }
      else if (act === "confirm-email") { busy(b, true); user = await api.confirmEmail(); team = await api.myTeam(); toast("Adresse confirmée, bienvenue !"); go("trouver"); }
      else if (act === "accept-cgu") { busy(b, true); user = await api.acceptCgu(); render(); }
      else if (act === "export") {
        const data = await api.exportData();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "footmatch-mes-donnees.json";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast("Fichier téléchargé.");
      }
      else if (act === "logo-del") { busy(b, true); team = await api.removeLogo(); toast("Logo retiré."); render(); }
    } catch (err) { busy(b, false); toast(err.message || "Erreur"); }
  });

  $("#who").addEventListener("click", async e => {
    if (e.target.closest("[data-act=logout]")) { ui.teamMenu = false; await api.signOut(); user = null; team = null; resetTeamUi(); render(); return; }
    if (e.target.closest("[data-act=team-menu]")) { e.stopPropagation(); ui.teamMenu = !ui.teamMenu; header(); return; }
    const pick = e.target.closest("[data-act=team-pick]");
    if (pick) { ui.teamMenu = false; header(); try { await switchTeam(pick.dataset.id); } catch (err) { toast(frErr(err)); } return; }
    if (e.target.closest("[data-act=team-add]")) { ui.teamMenu = false; ui.newTeam = true; ui.commune = null; if (route() === "equipe") render(); else go("equipe"); window.scrollTo(0, 0); }
  });
  document.addEventListener("click", e => { if (ui.teamMenu && !e.composedPath().some(n => n && n.id === "who")) { ui.teamMenu = false; header(); } });

  let deb;
  view.addEventListener("input", e => {
    const t = e.target;
    if (t.id === "commune") {
      ui.commune = null; $("#picked").textContent = "";
      clearTimeout(deb);
      deb = setTimeout(async () => {
        ui.communes = await FM.searchCommunes(t.value);
        const sg = $("#sugg"); if (!sg) return;
        sg.innerHTML = ui.communes.map((c, i) => `<button type="button" data-act="pick-commune" data-i="${i}">${esc(c.nom)}${c.dep ? ` <span class="muted">(${esc(c.dep)})</span>` : ""}</button>`).join("");
      }, 250);
    } else if (t.id === "rayon") {
      $("#rv").textContent = t.value;
    }
  });
  view.addEventListener("change", e => {
    const t = e.target;
    if (t.id === "rayon") { ui.rayon = Number(t.value); saveFiltres(); render(); }
    if (t.id === "fcat") { ui.memeCat = t.checked; saveFiltres(); render(); }
    if (t.id === "logo-in" && t.files && t.files[0]) {
      const f = t.files[0]; t.value = "";
      if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast("Format non pris en charge : JPG, PNG ou WebP."); return; }
      if (f.size > 15 * 1024 * 1024) { toast("Image trop lourde (15 Mo maximum)."); return; }
      toast("Envoi du logo…");
      resizeLogo(f).then(blob => api.uploadLogo(blob)).then(tm => { team = tm; toast("Logo enregistré."); render(); }).catch(err => toast(frErr(err)));
      return;
    }
    if (t.id === "ffmt") { ui.memeFormat = t.checked; saveFiltres(); render(); }
    if (t.id === "cat" && $("#fmt")) {
      const l = fmtsFor(t.value), cur = $("#fmt").value;
      $("#fmt").innerHTML = opts(l, l.includes(cur) ? cur : l[0]);
      $("#fmt").dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (t.name === "format" && $("#b-gym")) { $("#b-gym").hidden = t.value !== "Futsal"; }
    if (t.name === "type") { const tn = t.value === "tournoi"; $("#b-places").hidden = !tn; $("#b-lieu").hidden = tn; }
  });

  view.addEventListener("submit", async e => {
    const f = e.target; const kind = f.dataset.form; if (!kind) return;
    e.preventDefault();
    const fd = new FormData(f), d = Object.fromEntries(fd);
    const btn = f.querySelector("button[type=submit]"); busy(btn, true);
    try {
      if (kind === "delete") {
        if ((d.confirm || "").trim().toUpperCase() !== "SUPPRIMER") throw new Error("Tape SUPPRIMER en majuscules pour confirmer.");
        await api.deleteAccount();
        user = null; team = null; ui.commune = null; ui.authMode = "login";
        toast("Ton compte et toutes tes données ont été supprimés.");
        go("trouver"); return;
      } else if (kind === "forgot") {
        await api.resetPassword(d.email.trim());
        ui.authMode = "login"; render();
        toast("Si un compte existe avec cet e-mail, un lien vient de partir. Vérifie aussi tes spams.");
        return;
      } else if (kind === "newpass") {
        if (d.p1 !== d.p2) throw new Error("Les deux mots de passe ne sont pas identiques.");
        user = await api.updatePassword(d.p1); team = await api.myTeam();
        toast("Mot de passe modifié. Tu es connecté."); go("trouver"); return;
      } else if (kind === "auth") {
        if (ui.authMode === "login") { user = await api.signIn(d.email.trim(), d.password); team = await api.myTeam(); visite(); render(); }
        else {
          const r = await api.signUp(d.email.trim(), d.password, { cgu_acceptees: new Date().toISOString() });
          if (r.needsConfirm) { toast("Compte créé : clique sur le lien reçu par e-mail, puis connecte-toi."); ui.authMode = "login"; render(); }
          else { user = r.user; team = null; render(); }
        }
      } else if (kind === "team") {
        if (!ui.commune) {
          const typed = ($("#commune").value || "").trim();
          const res = typed.length >= 2 ? (ui.communes.length ? ui.communes : await FM.searchCommunes(typed)) : [];
          if (res.length) ui.commune = res[0];
          else { $("#commune").focus(); throw new Error("Commune introuvable : tape les premières lettres et choisis-la dans la liste."); }
        }
        const first = !team;
        const isNew = f.dataset.new === "1";
        team = await api[isNew ? "createTeam" : "saveTeam"]({ club: d.club.trim(), categorie: d.categorie, format: d.format, niveau: Number(d.niveau), commune: ui.commune.nom, lat: ui.commune.lat, lng: ui.commune.lng, terrain: d.terrain.trim(), gymnase: (d.tgymnase || "").trim() || null, alertes: d.alertes === "on", alertes_rayon: Number(d.alertes_rayon) || 40 },
          { nom: d.nom.trim(), tel: d.tel.trim(), email: d.email.trim() });
        if (isNew) {
          ui.newTeam = false; resetTeamUi(); pushResync();
          toast(`Équipe ${team.club} · ${cat(team.categorie)} créée. Tu es maintenant sur cette équipe.`); go("trouver"); return;
        }
        toast(first ? "Équipe créée. Voici les matchs dispo autour de toi." : "Équipe enregistrée.");
        go(first ? "trouver" : route());
      } else if (kind === "annonce") {
        const tn = d.type === "tournoi";
        let nmin = Number(d.nmin), nmax = Number(d.nmax); if (nmin > nmax) [nmin, nmax] = [nmax, nmin];
        const defiId = f.dataset.defi || null;
        const cats = fd.getAll("cats"); if (!cats.length && !defiId) throw new Error("Coche au moins une catégorie.");
        if (defiId) { nmin = 0; nmax = NIVEAUX.length - 1; }
        const ouv = { categories: defiId ? null : cats, niveau_min: nmin === 0 && nmax === NIVEAUX.length - 1 ? null : nmin, niveau_max: nmin === 0 && nmax === NIVEAUX.length - 1 ? null : nmax };
        const lieu = tn ? "dom" : d.lieu, gy = d.format === "Futsal" ? (d.gymnase || "").trim() : "";
        if (d.format === "Futsal" && lieu !== "ext" && !gy) { $("#gy").focus(); throw new Error("Indique le gymnase où tu reçois."); }
        const row = { ...ouv, format: d.format, gymnase: gy || null, type: tn ? "tournoi" : "match", places: tn ? Math.min(32, Math.max(2, Number(d.places) || 4)) : 1, date: d.date, heure: d.heure, lieu, message: d.message.trim() };
        if (f.dataset.id) {
          if (tn) { const nAcc = ((ui.edit && ui.edit.propositions) || []).filter(p => p.statut === "acceptee").length; if (row.places < nAcc) throw new Error(`Tu as déjà validé ${nAcc} équipes : il faut au moins ${nAcc} places.`); }
          await api.updateAnnonce(f.dataset.id, row); ui.edit = null; toast("Annonce modifiée."); go("annonces"); return;
        }
        const extras = [...new Set(fd.getAll("dates_extra").filter(x => x && x !== d.date))];
        if (extras.some(x => x < todayISO())) throw new Error("Une des dates ajoutées est déjà passée.");
        if (defiId && ui.defi) {
          const nom = ui.defi.club;
          await api.createAnnonce(Object.assign(row, { cible_team: defiId }));
          ui.defi = null; toast(`Proposition envoyée à ${nom}. Tu seras prévenu de sa réponse.`); go("annonces"); return;
        }
        await api.createAnnonce(row);
        for (const x of extras) await api.createAnnonce(Object.assign({}, row, { date: x }));
        if (extras.length) { toast(`${extras.length + 1} dates publiées.`); go("annonces"); return; }
        toast(api.mode === "demo" ? "Annonce publiée. Un club fictif va répondre dans quelques secondes." : "Annonce publiée.");
        if (!shareState().done) setTimeout(() => openShare("Ton annonce est en ligne ! Pour recevoir un maximum de propositions, partage FootMatch aux clubs et coachs autour de toi 😉"), 1200);
        go("annonces");
      } else if (kind === "annuler-match") {
        await api.cancelMatch(f.dataset.id, (d.motif || "").trim());
        ui.cancelMatch = null; toast("Match annulé. L'autre club est prévenu."); render();
      } else if (kind === "propose") {
        await api.propose(f.dataset.id, d.message.trim());
        ui.open = null; toast("Proposition envoyée au club."); render();
      }
    } catch (err) {
      const msg = frErr(err);
      toast(msg); busy(btn, false);
      let box = f.querySelector(".ferr");
      if (!box) { box = document.createElement("p"); box.className = "ferr"; box.setAttribute("role", "alert"); btn.insertAdjacentElement("afterend", box); }
      box.textContent = msg;
    }
  });

  window.addEventListener("hashchange", () => { ui.open = null; ui.confirmDel = null; if (route() !== "publier") { ui.edit = null; ui.defi = null; } ui.cancelMatch = null; if (route() !== "equipe") ui.newTeam = false; ui.teamMenu = false; window.scrollTo(0, 0); render(); });

  // --- logo : recadrage carré 256 px
  function resizeLogo(file) {
    return new Promise((ok, ko) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const S = 256, c = document.createElement("canvas"); c.width = c.height = S;
        const x = c.getContext("2d"), m = Math.min(img.naturalWidth, img.naturalHeight);
        x.fillStyle = "#fff"; x.fillRect(0, 0, S, S);
        x.drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, S, S);
        URL.revokeObjectURL(url);
        c.toBlob(b => b ? ok(b) : ko(new Error("Image illisible")), "image/jpeg", 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); ko(new Error("Image illisible : essaie un autre fichier.")); };
      img.src = url;
    });
  }

  // --- plusieurs équipes par compte
  function resetTeamUi() { ui.commune = null; ui.edit = null; ui.open = null; ui.confirmDel = null; ui.confirmTeamDel = false; ui.list = null; ui.mesAnnonces = null; }
  async function switchTeam(id) {
    if (team && team.id === id) return;
    team = await api.setTeam(id); resetTeamUi(); ui.newTeam = false; ui.teamMenu = false;
    toast(`Équipe : ${team.club} · ${cat(team.categorie)}`);
    if (route() === "publier" || route() === "admin") go("trouver"); else render();
  }
  // Si les notifications sont actives sur ce téléphone, on les branche aussi sur la nouvelle équipe
  async function pushResync() {
    try {
      if (api.mode !== "live" || !pushSupported() || Notification.permission !== "granted") return;
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) await api.savePush(sub.toJSON());
    } catch (e) {}
  }

  // --- notifications push
  const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  async function pushState() {
    if (api.mode !== "live") return "demo";
    if (!pushSupported()) return isIOS && !isStandalone() ? "ios-install" : "unsupported";
    if (Notification.permission === "denied") return "denied";
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      return sub ? "on" : "off";
    } catch (e) { return "off"; }
  }
  function pushBlock(st) {
    const p = t => `<p class="muted small" style="margin-top:6px">${t}</p>`;
    if (st === "on") return p("✅ Activées : tu es prévenu dès qu'un club publie une date près de chez toi, se propose, valide un match ou modifie une annonce.") + `<div class="act" style="margin-top:12px"><button class="btn ghost" type="button" data-act="push-off">Désactiver sur ce téléphone</button></div>`;
    if (st === "off") return p("Sois prévenu tout de suite quand un club publie une date près de chez toi, se propose, valide un match ou modifie une annonce. Les e-mails continuent en parallèle.") + `<div class="act" style="margin-top:12px"><button class="btn acc" type="button" data-act="push-on">🔔 Activer les notifications</button></div>`;
    if (st === "ios-install") return p("Sur iPhone, les notifications ne marchent que si FootMatch est installé : touche le bouton Partager (carré avec une flèche), puis « Sur l'écran d'accueil ». Ouvre ensuite FootMatch depuis l'icône et reviens ici.");
    if (st === "denied") return p("Les notifications sont bloquées pour footmatch.fr. Autorise-les dans les réglages de ton navigateur (icône à gauche de l'adresse, ou Réglages du téléphone), puis recharge la page.");
    if (st === "demo") return p("Disponible sur footmatch.fr, avec ton compte.");
    return p("Ton navigateur ne gère pas les notifications. Essaie avec Chrome (Android) ou Safari (iPhone, appli installée).");
  }
  const b64u = s => { const p = "=".repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  async function pushOn() {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw new Error("Notifications non autorisées. Tu peux les autoriser dans les réglages de ton navigateur.");
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(window.FM_CONFIG.VAPID_PUBLIC_KEY) });
    try { await api.savePush(sub.toJSON()); }
    catch (e) { await sub.unsubscribe().catch(() => {}); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(window.FM_CONFIG.VAPID_PUBLIC_KEY) }); await api.savePush(sub.toJSON()); }
  }
  async function pushOff() {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) { await api.deletePush(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
  }

  // --- appli installable
  let installEvt = null;
  const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installDismissed = () => { try { return localStorage.getItem("fm-install-x") === "1"; } catch (e) { return false; } };
  function updateInstall() {
    const box = $("#install"); if (!box) return;
    const show = team && !isStandalone() && !installDismissed() && (installEvt || isIOS);
    box.hidden = !show;
    if (!show) return;
    $("#install-go").hidden = !installEvt;
    $("#install-how").textContent = installEvt ? "Accès direct depuis ton écran d'accueil, en plein écran." : "Touche le bouton Partager (carré avec une flèche), puis « Sur l'écran d'accueil ».";
  }
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; updateInstall(); });
  window.addEventListener("appinstalled", () => { installEvt = null; updateInstall(); toast("FootMatch est installé sur ton écran d'accueil."); });
  $("#install-go").addEventListener("click", async () => {
    if (!installEvt) return;
    installEvt.prompt();
    try { await installEvt.userChoice; } catch (e) {}
    installEvt = null; updateInstall();
  });
  $("#install-x").addEventListener("click", () => { try { localStorage.setItem("fm-install-x", "1"); } catch (e) {} updateInstall(); });
  if ("serviceWorker" in navigator) { try { navigator.serviceWorker.register("/sw.js").catch(() => {}); } catch (e) {} }

  // --- popup « Partage autour de toi »
  const SHARE_URL = "https://footmatch.fr";
  const SHARE_MSG = "⚽ Je t'invite sur FootMatch, l'appli gratuite pour trouver des matchs amicaux et des tournois près de chez toi. Inscris ton club en 2 minutes : " + SHARE_URL;
  const shareState = () => { try { return JSON.parse(localStorage.getItem("fm-share") || "{}"); } catch (e) { return {}; } };
  const shareSave = st => { try { localStorage.setItem("fm-share", JSON.stringify(st)); } catch (e) {} };
  function openShare(texte) {
    const m = $("#share"); if (!m) return;
    if (texte) $("#share-txt").textContent = texte;
    $("#share-native").hidden = !navigator.share;
    $("#share-wa").href = "https://wa.me/?text=" + encodeURIComponent(SHARE_MSG);
    $("#share-fb").href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(SHARE_URL);
    m.hidden = false;
    const st = shareState(); st.n = (st.n || 0) + 1; st.last = Date.now(); shareSave(st);
  }
  function closeShare(done) {
    $("#share").hidden = true;
    if (done) { const st = shareState(); st.done = true; shareSave(st); }
  }
  // Affichage automatique : une fois connecté avec une équipe, au plus 3 fois, espacées d'au moins 4 jours, jamais après un partage
  function maybeShare() {
    if (!team || isStandaloneShareBlocked()) return;
    const st = shareState();
    if (st.done || (st.n || 0) >= 3 || (st.last && Date.now() - st.last < 4 * 864e5)) return;
    setTimeout(() => { if (team && $("#share").hidden && !document.querySelector("form input:focus, form textarea:focus")) openShare(); }, 12000);
  }
  const isStandaloneShareBlocked = () => LEGAL.includes(route());
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-share]"); if (!b) return;
    const k = b.dataset.share;
    if (k === "open") openShare();
    else if (k === "close" || k === "later") closeShare(false);
    else if (k === "wa" || k === "fb") setTimeout(() => closeShare(true), 300);
    else if (k === "native") {
      try { await navigator.share({ title: "FootMatch", text: SHARE_MSG, url: SHARE_URL }); closeShare(true); toast("Merci pour le partage ! 🙌"); } catch (err) {}
    } else if (k === "copy") {
      try { await navigator.clipboard.writeText(SHARE_MSG); toast("Message copié : colle-le où tu veux 😉"); closeShare(true); }
      catch (err) {
        const ta = document.createElement("textarea"); ta.value = SHARE_MSG; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {} ta.remove();
        if (ok) { toast("Message copié : colle-le où tu veux 😉"); closeShare(true); } else toast("Copie impossible : partage le lien footmatch.fr");
      }
    }
  });
  $("#share").addEventListener("click", e => { if (e.target.id === "share") closeShare(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#share").hidden) closeShare(false); });

  // --- « Qui est revenu ? » : on note chaque ouverture de l'appli (et si elle vient d'un e-mail ou d'une notification)
  let derniereVisite = 0;
  function visite() {
    if (!api || !api.visite || !user) return;
    const now = Date.now(); if (!ui.src && now - derniereVisite < 30 * 60 * 1000) return;
    derniereVisite = now; const s = ui.src || null; ui.src = null;
    api.visite(s).catch(() => {});
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") visite(); });

  // --- démarrage
  (async () => {
    const cfg = window.FM_CONFIG || {};
    // Lien d'annonce partagée : footmatch.fr/?a=<annonce> (gardé jusqu'à la connexion si besoin)
    try {
      const qa = new URLSearchParams(location.search).get("a");
      if (qa && /^[0-9a-z-]{1,40}$/i.test(qa)) {
        localStorage.setItem("fm-annonce", qa);
        const q = new URLSearchParams(location.search); q.delete("a");
        history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + "#trouver");
      }
      ui.focusAnnonce = localStorage.getItem("fm-annonce");
      const src = new URLSearchParams(location.search).get("src");
      if (src) {
        ui.src = src;
        const q = new URLSearchParams(location.search); q.delete("src");
        history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
      } else if (qa) ui.src = "lien";
      if (ui.focusAnnonce) ui.trouverMode = "annonces";
    } catch (e) {}
    try {
      api = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY ? await FM.createSupabaseApi(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : FM.createLocalApi();
      user = await api.init();
      team = user ? await api.myTeam() : null;
      if (user) visite();
      api.onChange(() => { if (!document.querySelector("form textarea:focus, form input:focus")) render(); else badge().catch(() => {}); });
    } catch (e) {
      view.innerHTML = `<div class="section">${emptyBox("Impossible de démarrer", esc(e.message), "")}</div>`;
      return;
    }
    render();
    maybeShare();
  })();
}
