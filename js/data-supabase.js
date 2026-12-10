// Mode réel : comptes et données partagées via Supabase (voir supabase/schema.sql)
window.FM = window.FM || {};
FM.createSupabaseApi = async function (url, key) {
  if (!window.supabase) {
    await new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js";
      s.onload = ok; s.onerror = () => ko(new Error("Impossible de charger Supabase"));
      document.head.appendChild(s);
    });
  }
  let recovery = /type=recovery/.test(location.hash);
  // Lien d'e-mail expiré ou déjà utilisé : Supabase renvoie #error=...&error_code=...
  const hp = new URLSearchParams(location.hash.slice(1) + "&" + location.search.slice(1));
  let authError = hp.get("error_code") || hp.get("error") || null;
  // Liens d'e-mail « protégés » : ?reset=… ou ?confirm=… (le jeton n'est consommé qu'au clic sur le bouton,
  // pas quand une messagerie ouvre le lien automatiquement pour l'analyser)
  const qp = new URLSearchParams(location.search);
  let resetToken = qp.get("reset"), confirmToken = qp.get("confirm");
  // ?t=<équipe> : lien d'e-mail ou de notification qui ouvre directement la bonne équipe
  const askedTeam = qp.get("t");
  if (askedTeam) { try { localStorage.setItem("fm-team", askedTeam); } catch (e) {} }
  if (resetToken) recovery = true;
  if (authError || resetToken || confirmToken || askedTeam) { try { history.replaceState(null, "", location.pathname); } catch (e) {} }
  const sb = window.supabase.createClient(url, key, { auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true } });
  const listeners = new Set();
  let user = null, team = null, teams = [];
  const iso = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const chk = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const notify = () => listeners.forEach(f => f());
  sb.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") { recovery = true; notify(); } });

  // Un compte peut gérer plusieurs équipes : « team » est l'équipe active (mémorisée sur l'appareil)
  const savedTeam = () => { try { return localStorage.getItem("fm-team"); } catch (e) { return null; } };
  const rememberTeam = id => { try { id ? localStorage.setItem("fm-team", id) : localStorage.removeItem("fm-team"); } catch (e) {} };
  // Les défis n'existent qu'une fois le script SQL lancé : on vérifie que la colonne est là
  let defis = false;
  async function probeDefis() { const { error } = await sb.from("annonces").select("cible_team").limit(1); defis = !error; }
  async function loadTeam() {
    if (!user) { team = null; teams = []; return null; }
    teams = chk(await sb.from("teams").select("*").eq("owner", user.id).order("created_at"));
    const want = (team && team.id) || savedTeam();
    team = teams.find(t => t.id === want) || teams[0] || null;
    rememberTeam(team && team.id);
    return team;
  }
  const logoPath = () => user.id + "/" + team.id + ".jpg";

  // Temps réel : on rafraîchit l'écran quand une annonce ou une proposition change
  sb.channel("fm").on("postgres_changes", { event: "*", schema: "public", table: "propositions" }, notify)
    .on("postgres_changes", { event: "*", schema: "public", table: "annonces" }, notify).subscribe();

  return {
    mode: "live",
    get recovery() { return recovery; },
    takeAuthError() { const e = authError; authError = null; return e; },
    async resetPassword(email) { chk(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/" })); },
    get pendingConfirm() { return !!confirmToken; },
    async confirmEmail() {
      const d = chk(await sb.auth.verifyOtp({ token_hash: confirmToken, type: "email" }));
      confirmToken = null; user = d.user || null; await loadTeam(); return user;
    },
    async updatePassword(password) {
      if (resetToken) { chk(await sb.auth.verifyOtp({ token_hash: resetToken, type: "recovery" })); resetToken = null; }
      chk(await sb.auth.updateUser({ password }));
      recovery = false;
      const { data } = await sb.auth.getUser(); user = data.user || null; await loadTeam(); return user;
    },
    async init() { const { data } = await sb.auth.getUser(); user = data.user || null; await Promise.all([loadTeam(), user ? probeDefis() : null]); return user; },
    get defis() { return defis; },
    async recheckDefis() { if (!defis && user) await probeDefis(); return defis; },
    async signIn(email, password) { const d = chk(await sb.auth.signInWithPassword({ email, password })); user = d.user; await Promise.all([loadTeam(), probeDefis()]); return user; },
    async signUp(email, password, meta) {
      const d = chk(await sb.auth.signUp({ email, password, options: { data: meta || {}, emailRedirectTo: location.origin + "/" } }));
      user = d.session ? d.user : null;
      return { user, needsConfirm: !d.session };
    },
    async signOut() { await sb.auth.signOut(); user = null; team = null; teams = []; },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },

    async myTeam() { return loadTeam(); },
    get teams() { return teams.slice(); },
    async setTeam(id) { const t = teams.find(x => x.id === id); if (t) { team = t; rememberTeam(id); } return team; },
    async createTeam(t, contact) {
      const created = chk(await sb.from("teams").insert(Object.assign({}, t, { owner: user.id })).select().single());
      chk(await sb.from("team_contacts").upsert(Object.assign({ team_id: created.id }, contact)));
      team = created; rememberTeam(created.id); await loadTeam(); return team;
    },
    async deleteTeam() {
      if (!team) return null;
      try { await sb.storage.from("logos").remove([logoPath()]); } catch (e) {}
      chk(await sb.from("teams").delete().eq("id", team.id));
      team = null; rememberTeam(null); await loadTeam(); notify(); return team;
    },
    async acceptCgu() {
      const d = chk(await sb.auth.updateUser({ data: { cgu_acceptees: new Date().toISOString() } }));
      user = d.user || user; return user;
    },
    async uploadLogo(blob) {
      const path = logoPath();
      chk(await sb.storage.from("logos").upload(path, blob, { upsert: true, contentType: "image/jpeg", cacheControl: "3600" }));
      const url = sb.storage.from("logos").getPublicUrl(path).data.publicUrl + "?v=" + Date.now();
      team = chk(await sb.from("teams").update({ logo_url: url }).eq("id", team.id).select().single());
      return team;
    },
    async removeLogo() {
      await sb.storage.from("logos").remove([logoPath()]);
      team = chk(await sb.from("teams").update({ logo_url: null }).eq("id", team.id).select().single());
      return team;
    },
    async exportData() {
      const equipes = [];
      for (const t of teams) {
        const [c, an, pr] = await Promise.all([
          sb.from("team_contacts").select("*").eq("team_id", t.id).maybeSingle().then(chk),
          sb.from("annonces").select("*, propositions(*)").eq("team_id", t.id).then(chk),
          sb.from("propositions").select("*").eq("team_id", t.id).then(chk)]);
        equipes.push({ equipe: t, contact: c, annonces: an, propositions_envoyees: pr });
      }
      return { exporte_le: new Date().toISOString(), compte: { email: user.email, cree_le: user.created_at, cgu_acceptees: user.user_metadata && user.user_metadata.cgu_acceptees }, equipes };
    },
    async deleteAccount() {
      try {
        const { data: files } = await sb.storage.from("logos").list(user.id);
        if (files && files.length) await sb.storage.from("logos").remove(files.map(f => user.id + "/" + f.name));
      } catch (e) {}
      chk(await sb.rpc("supprimer_mon_compte"));
      try { await sb.auth.signOut(); } catch (e) {}
      user = null; team = null; teams = [];
    },
    async saveTeam(t, contact) {
      if (!team) return this.createTeam(t, contact);
      team = chk(await sb.from("teams").update(t).eq("id", team.id).select().single());
      chk(await sb.from("team_contacts").upsert(Object.assign({ team_id: team.id }, contact)));
      teams = teams.map(x => x.id === team.id ? team : x);
      return team;
    },
    async myContact() { if (!team) return null; return chk(await sb.from("team_contacts").select("*").eq("team_id", team.id).maybeSingle()); },

    async listOpenAnnonces() {
      let q = sb.from("annonces").select("*, team:teams!annonces_team_id_fkey(*)").eq("statut", "ouverte").gte("date", iso()).order("date");
      if (defis) q = q.is("cible_team", null);
      if (team) q = q.neq("team_id", team.id);
      return chk(await q);
    },
    async myAnnonces() {
      if (!team) return [];
      return chk(await sb.from("annonces").select("*, propositions(*, team:teams!propositions_team_id_fkey(*))" + (defis ? ", cible:teams!annonces_cible_team_fkey(*)" : "")).eq("team_id", team.id).order("date"));
    },
    async myPropositions() {
      if (!team) return [];
      return chk(await sb.from("propositions").select("*, annonce:annonces(*, team:teams!annonces_team_id_fkey(*))").eq("team_id", team.id));
    },
    async listTeams() { return chk(await sb.from("teams").select("*").neq("owner", user.id)); },
    async myDefisRecus() {
      if (!defis || !team) return [];
      return chk(await sb.from("annonces").select("*, team:teams!annonces_team_id_fkey(*)").eq("cible_team", team.id).eq("statut", "ouverte").gte("date", iso()).order("date"));
    },
    async repondreDefi(id, accepte) { chk(await sb.rpc("repondre_defi", { p_annonce: id, p_accepte: accepte })); notify(); },
    async ouvrirATous(id) { chk(await sb.from("annonces").update({ cible_team: null }).eq("id", id)); notify(); },
    async createAnnonce(a) { const r = chk(await sb.from("annonces").insert(Object.assign({ team_id: team.id }, a)).select().single()); notify(); return r; },
    async updateAnnonce(id, a) { const r = chk(await sb.from("annonces").update(a).eq("id", id).select().single()); notify(); return r; },
    async deleteAnnonce(id) { chk(await sb.from("annonces").delete().eq("id", id)); notify(); },
    async propose(annonceId, message) {
      const { error } = await sb.from("propositions").insert({ annonce_id: annonceId, team_id: team.id, message });
      if (error) throw new Error(error.code === "23505" ? "Tu as déjà proposé ton équipe sur cette annonce." : error.message);
      notify();
    },
    async cancelProposition(id) { chk(await sb.from("propositions").delete().eq("id", id)); notify(); },
    // Un téléphone reçoit les notifications de toutes les équipes du compte
    async savePush(j) {
      if (!teams.length) throw new Error("Crée d'abord ton équipe.");
      chk(await sb.from("push_subs").upsert(teams.map(t => ({ team_id: t.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth })), { onConflict: "team_id,endpoint" }));
    },
    async deletePush(endpoint) { chk(await sb.from("push_subs").delete().eq("endpoint", endpoint)); },
    async visite(src) { const { error } = await sb.rpc("fm_visite", { p_source: src || null }); if (error) throw error; },
    async isAdmin() { const { data, error } = await sb.rpc("fm_est_admin"); return !error && data === true; },
    async adminStats() { return chk(await sb.rpc("fm_admin_stats")); },
    async cancelMatch(propId, motif) { chk(await sb.rpc("annuler_match", { p_id: propId, p_motif: motif || null })); notify(); },
    async accept(propId) { chk(await sb.rpc("accepter_proposition", { p_id: propId })); notify(); },
    async refuse(propId) { chk(await sb.from("propositions").update({ statut: "refusee" }).eq("id", propId)); notify(); },
    async contactOf(teamId) { return chk(await sb.from("team_contacts").select("*").eq("team_id", teamId).maybeSingle()); }
  };
};
