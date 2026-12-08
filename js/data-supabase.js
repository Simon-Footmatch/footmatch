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
  if (resetToken) recovery = true;
  if (authError || resetToken || confirmToken) { try { history.replaceState(null, "", location.pathname); } catch (e) {} }
  const sb = window.supabase.createClient(url, key, { auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true } });
  const listeners = new Set();
  let user = null, team = null;
  const iso = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const chk = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const notify = () => listeners.forEach(f => f());
  sb.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") { recovery = true; notify(); } });

  async function loadTeam() {
    if (!user) { team = null; return null; }
    team = chk(await sb.from("teams").select("*").eq("owner", user.id).maybeSingle());
    return team;
  }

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
    async init() { const { data } = await sb.auth.getUser(); user = data.user || null; await loadTeam(); return user; },
    async signIn(email, password) { const d = chk(await sb.auth.signInWithPassword({ email, password })); user = d.user; await loadTeam(); return user; },
    async signUp(email, password, meta) {
      const d = chk(await sb.auth.signUp({ email, password, options: { data: meta || {}, emailRedirectTo: location.origin + "/" } }));
      user = d.session ? d.user : null;
      return { user, needsConfirm: !d.session };
    },
    async signOut() { await sb.auth.signOut(); user = null; team = null; },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },

    async myTeam() { return loadTeam(); },
    async acceptCgu() {
      const d = chk(await sb.auth.updateUser({ data: { cgu_acceptees: new Date().toISOString() } }));
      user = d.user || user; return user;
    },
    async uploadLogo(blob) {
      const path = user.id + "/logo.jpg";
      chk(await sb.storage.from("logos").upload(path, blob, { upsert: true, contentType: "image/jpeg", cacheControl: "3600" }));
      const url = sb.storage.from("logos").getPublicUrl(path).data.publicUrl + "?v=" + Date.now();
      team = chk(await sb.from("teams").update({ logo_url: url }).eq("id", team.id).select().single());
      return team;
    },
    async removeLogo() {
      await sb.storage.from("logos").remove([user.id + "/logo.jpg"]);
      team = chk(await sb.from("teams").update({ logo_url: null }).eq("id", team.id).select().single());
      return team;
    },
    async exportData() {
      const [contact, annonces, propositions] = await Promise.all([this.myContact(), this.myAnnonces(), this.myPropositions()]);
      return { exporte_le: new Date().toISOString(), compte: { email: user.email, cree_le: user.created_at, cgu_acceptees: user.user_metadata && user.user_metadata.cgu_acceptees }, equipe: team, contact, annonces, propositions_envoyees: propositions };
    },
    async deleteAccount() {
      try { await sb.storage.from("logos").remove([user.id + "/logo.jpg"]); } catch (e) {}
      chk(await sb.rpc("supprimer_mon_compte"));
      try { await sb.auth.signOut(); } catch (e) {}
      user = null; team = null;
    },
    async saveTeam(t, contact) {
      const row = Object.assign({}, t, { owner: user.id });
      if (team) row.id = team.id;
      team = chk(await sb.from("teams").upsert(row, { onConflict: "owner" }).select().single());
      chk(await sb.from("team_contacts").upsert(Object.assign({ team_id: team.id }, contact)));
      return team;
    },
    async myContact() { if (!team) return null; return chk(await sb.from("team_contacts").select("*").eq("team_id", team.id).maybeSingle()); },

    async listOpenAnnonces() {
      let q = sb.from("annonces").select("*, team:teams(*)").eq("statut", "ouverte").gte("date", iso()).order("date");
      if (team) q = q.neq("team_id", team.id);
      return chk(await q);
    },
    async myAnnonces() {
      if (!team) return [];
      return chk(await sb.from("annonces").select("*, propositions(*, team:teams(*))").eq("team_id", team.id).order("date"));
    },
    async myPropositions() {
      if (!team) return [];
      return chk(await sb.from("propositions").select("*, annonce:annonces(*, team:teams(*))").eq("team_id", team.id));
    },
    async createAnnonce(a) { const r = chk(await sb.from("annonces").insert(Object.assign({ team_id: team.id }, a)).select().single()); notify(); return r; },
    async updateAnnonce(id, a) { const r = chk(await sb.from("annonces").update(a).eq("id", id).select().single()); notify(); return r; },
    async deleteAnnonce(id) { chk(await sb.from("annonces").delete().eq("id", id)); notify(); },
    async propose(annonceId, message) {
      const { error } = await sb.from("propositions").insert({ annonce_id: annonceId, team_id: team.id, message });
      if (error) throw new Error(error.code === "23505" ? "Tu as déjà proposé ton équipe sur cette annonce." : error.message);
      notify();
    },
    async cancelProposition(id) { chk(await sb.from("propositions").delete().eq("id", id)); notify(); },
    async savePush(j) {
      if (!team) throw new Error("Crée d'abord ton équipe.");
      chk(await sb.from("push_subs").upsert({ team_id: team.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: "endpoint" }));
    },
    async deletePush(endpoint) { chk(await sb.from("push_subs").delete().eq("endpoint", endpoint)); },
    async isAdmin() { const { data, error } = await sb.rpc("fm_est_admin"); return !error && data === true; },
    async adminStats() { return chk(await sb.rpc("fm_admin_stats")); },
    async accept(propId) { chk(await sb.rpc("accepter_proposition", { p_id: propId })); notify(); },
    async refuse(propId) { chk(await sb.from("propositions").update({ statut: "refusee" }).eq("id", propId)); notify(); },
    async contactOf(teamId) { return chk(await sb.from("team_contacts").select("*").eq("team_id", teamId).maybeSingle()); }
  };
};
