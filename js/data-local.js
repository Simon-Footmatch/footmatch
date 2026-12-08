// Mode démo : toutes les données restent dans ce navigateur (clubs fictifs pré-remplis)
window.FM = window.FM || {};
FM.createLocalApi = function () {
  const KEY = "footmatch-demo-v4";
  const ME = "moi";
  const listeners = new Set();
  const uid = () => Math.random().toString(36).slice(2, 10);
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const today = () => iso(0);
  const clone = o => JSON.parse(JSON.stringify(o));

  function seed() {
    const teams = [
      ["t1", "FC Hortillons", "Vétérans", "Foot à 8", 1, "Camon", 49.889, 2.343],
      ["t2", "US Selle-et-Noye", "Vétérans", "Foot à 8", 2, "Ailly-sur-Noye", 49.756, 2.365],
      ["t3", "Entente du Santerre", "Vétérans", "Foot à 11", 3, "Moreuil", 49.775, 2.483],
      ["t4", "AS Vallée de l'Avre", "Seniors", "Foot à 11", 4, "Boves", 49.846, 2.392],
      ["t5", "Olympique Baie", "Vétérans", "Foot à 8", 0, "Abbeville", 50.105, 1.835],
      ["t6", "Racing Haute-Somme", "Seniors", "Foot à 11", 3, "Péronne", 49.932, 2.936],
      ["t7", "Stade Picard Nord", "Vétérans", "Foot à 8", 2, "Villers-Bocage", 49.997, 2.325],
      ["t8", "FC Trois Vallées", "Vétérans", "Futsal", 0, "Poix-de-Picardie", 49.779, 1.976]
    ].map(([id, club, categorie, format, niveau, commune, lat, lng]) => ({ id, owner: "demo-" + id, club, categorie, format, niveau, commune, lat, lng, terrain: "Stade municipal de " + commune }));
    const annonces = [
      ["a1", "t1", 4, "20:30", "dom", "Amical en semaine, synthétique éclairé. 3e mi-temps offerte."],
      ["a2", "t2", 9, "10:00", "ext", "On se déplace volontiers, rayon 40 km."],
      ["a3", "t5", 6, "09:30", "dom", "Dimanche matin, on cherche une équipe de niveau loisir."],
      ["a4", "t7", 13, "20:00", "ind", "Match de préparation, peu importe le lieu."],
      ["a5", "t3", 11, "10:00", "dom", "Foot à 11, effectif complet."],
      ["a6", "t4", 7, "15:00", "dom", "Amical seniors, arbitre officiel prévu."],
      ["a7", "t8", 18, "09:30", "ext", "Futsal en salle, créneau du samedi matin."],
      ["a8", "t1", 20, "10:00", "dom", "Tournoi vétérans foot à 8, 4 équipes, repas offert le midi.", "tournoi", 4]
    ].map(([id, team_id, d, heure, lieu, message, type = "match", places = 1]) => ({ id, team_id, type, places, date: iso(d), heure, lieu, message, statut: "ouverte", created_at: Date.now() - d * 1000 }));
    annonces.find(a => a.id === "a6").categories = ["Seniors", "Vétérans"];
    annonces.find(a => a.id === "a1").niveau_min = 0; annonces.find(a => a.id === "a1").niveau_max = 3;
    Object.assign(annonces.find(a => a.id === "a7"), { format: "Futsal", gymnase: "Gymnase municipal, Poix-de-Picardie" });
    const contacts = {};
    teams.forEach((t, i) => { contacts[t.id] = { team_id: t.id, nom: "Responsable " + t.club, tel: "06 00 00 00 " + String(11 + i * 7), email: "contact@" + t.id + ".exemple" }; });
    return { teams, annonces, propositions: [], contacts };
  }

  let mem;
  try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (e) { mem = null; }
  if (!mem || !mem.teams) mem = seed();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} listeners.forEach(f => f()); };

  const mine = () => mem.teams.filter(t => t.owner === ME);
  const myTeam = () => mine().find(t => t.id === mem.active) || mine()[0] || null;
  const teamById = id => mem.teams.find(t => t.id === id) || null;

  function simulateReply(annonce) {
    // Simulation démo : un club fictif proche répond à ta nouvelle annonce
    if (annonce.cible_team) {
      // Démo : le club défié accepte au bout de quelques secondes
      setTimeout(() => {
        const a = mem.annonces.find(x => x.id === annonce.id); if (!a || a.statut !== "ouverte") return;
        mem.propositions.push({ id: uid(), annonce_id: a.id, team_id: a.cible_team, statut: "acceptee", created_at: Date.now() });
        a.statut = "pourvue"; save();
        FM.onDemoEvent && FM.onDemoEvent((teamById(a.cible_team) || {}).club + " a accepté ton défi (simulation démo)");
      }, 5000);
      return;
    }
    setTimeout(() => {
      const me = myTeam(); if (!me) return;
      const a = mem.annonces.find(x => x.id === annonce.id);
      if (!a || a.statut !== "ouverte") return;
      const cand = mem.teams.filter(t => t.owner !== ME && !mem.propositions.some(p => p.annonce_id === a.id && p.team_id === t.id));
      cand.sort((x, y) => (x.categorie === me.categorie ? 0 : 1) - (y.categorie === me.categorie ? 0 : 1));
      const t = cand[0]; if (!t) return;
      mem.propositions.push({ id: uid(), annonce_id: a.id, team_id: t.id, message: "Partants ! On peut aussi recevoir si besoin.", statut: "en_attente", created_at: Date.now(), simu: true });
      save();
      FM.onDemoEvent && FM.onDemoEvent("Nouvelle proposition de " + t.club + " (simulation démo)");
    }, 5000);
  }

  return {
    mode: "demo",
    async init() { return { id: ME, email: "demo", user_metadata: { cgu_acceptees: true } }; },
    async signOut() {},
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    reset() { mem = seed(); save(); },

    async myTeam() { return clone(myTeam()); },
    get teams() { return clone(mine()); },
    async setTeam(id) { if (mine().some(t => t.id === id)) { mem.active = id; save(); } return clone(myTeam()); },
    async createTeam(t, contact) {
      const me = Object.assign({}, t, { id: uid(), owner: ME });
      mem.teams.push(me); mem.contacts[me.id] = Object.assign({ team_id: me.id }, contact); mem.active = me.id; save(); return clone(me);
    },
    async deleteTeam() {
      const me = myTeam(); if (!me) return null;
      const ids = mem.annonces.filter(a => a.team_id === me.id).map(a => a.id);
      mem.propositions = mem.propositions.filter(p => p.team_id !== me.id && !ids.includes(p.annonce_id));
      mem.annonces = mem.annonces.filter(a => a.team_id !== me.id);
      mem.teams = mem.teams.filter(t => t.id !== me.id); delete mem.contacts[me.id]; mem.active = null; save();
      return clone(myTeam());
    },
    async acceptCgu() { return { id: ME, user_metadata: { cgu_acceptees: true } }; },
    async uploadLogo(blob) {
      const me = myTeam();
      me.logo_url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      save(); return clone(me);
    },
    async removeLogo() { const me = myTeam(); me.logo_url = null; save(); return clone(me); },
    async isAdmin() { return false; },
    async cancelMatch(id, motif) {
      const p = mem.propositions.find(x => x.id === id && x.statut === "acceptee"); if (!p) throw new Error("Match introuvable ou déjà annulé");
      const me = myTeam(); p.statut = "annulee"; p.annulee_par = me ? me.id : null; p.motif_annulation = motif || null;
      const a = mem.annonces.find(x => x.id === p.annonce_id); if (a && a.statut === "pourvue" && a.date >= today()) a.statut = "ouverte";
      save();
    },
    async savePush() {}, async deletePush() {},
    async adminStats() { throw new Error("Indisponible en démo."); },
    async exportData() { const me = myTeam(); return { mode: "démo", equipe: me, contact: me ? mem.contacts[me.id] : null, annonces: await this.myAnnonces(), propositions_envoyees: await this.myPropositions() }; },
    async deleteAccount() { mem = seed(); save(); },
    async saveTeam(t, contact) {
      let me = myTeam();
      if (!me) { me = { id: uid(), owner: ME }; mem.teams.push(me); }
      Object.assign(me, t, { id: me.id, owner: ME });
      mem.contacts[me.id] = Object.assign({ team_id: me.id }, contact);
      save();
      return clone(me);
    },
    async myContact() { const me = myTeam(); return me ? clone(mem.contacts[me.id] || null) : null; },

    get defis() { return true; },
    async listTeams() { return clone(mem.teams.filter(t => t.owner !== ME)); },
    async myDefisRecus() {
      const me = myTeam(); if (!me) return [];
      return clone(mem.annonces.filter(a => a.cible_team === me.id && a.statut === "ouverte" && a.date >= today()).map(a => Object.assign({}, a, { team: teamById(a.team_id) })));
    },
    async repondreDefi(id, accepte) {
      const me = myTeam(), a = mem.annonces.find(x => x.id === id && x.cible_team === me.id && x.statut === "ouverte");
      if (!a) throw new Error("Défi introuvable ou déjà traité");
      mem.propositions.push({ id: uid(), annonce_id: a.id, team_id: me.id, statut: accepte ? "acceptee" : "refusee", created_at: Date.now() });
      if (accepte) a.statut = "pourvue"; save();
    },
    async ouvrirATous(id) { const a = mem.annonces.find(x => x.id === id); if (a) { a.cible_team = null; save(); } },
    async listOpenAnnonces() {
      const me = myTeam(); const d = today();
      return clone(mem.annonces.filter(a => a.statut === "ouverte" && a.date >= d && !a.cible_team && (!me || a.team_id !== me.id))
        .map(a => Object.assign({}, a, { team: teamById(a.team_id) })));
    },
    async myAnnonces() {
      const me = myTeam(); if (!me) return [];
      return clone(mem.annonces.filter(a => a.team_id === me.id).map(a => Object.assign({}, a, {
        propositions: mem.propositions.filter(p => p.annonce_id === a.id).map(p => Object.assign({}, p, { team: teamById(p.team_id) })),
        cible: a.cible_team ? teamById(a.cible_team) : null
      })));
    },
    async myPropositions() {
      const me = myTeam(); if (!me) return [];
      return clone(mem.propositions.filter(p => p.team_id === me.id).map(p => {
        const a = mem.annonces.find(x => x.id === p.annonce_id);
        return Object.assign({}, p, { annonce: a ? Object.assign({}, a, { team: teamById(a.team_id) }) : null });
      }));
    },
    async createAnnonce(a) {
      const me = myTeam(); if (!me) throw new Error("Crée d'abord ton équipe.");
      const n = Object.assign({ id: uid(), team_id: me.id, statut: "ouverte", created_at: Date.now() }, a);
      mem.annonces.push(n); save(); simulateReply(n); return clone(n);
    },
    async updateAnnonce(id, a) {
      const x = mem.annonces.find(y => y.id === id); if (!x) throw new Error("Annonce introuvable.");
      Object.assign(x, a); save(); return clone(x);
    },
    async deleteAnnonce(id) {
      mem.annonces = mem.annonces.filter(a => a.id !== id);
      mem.propositions = mem.propositions.filter(p => p.annonce_id !== id); save();
    },
    async propose(annonceId, message) {
      const me = myTeam(); if (!me) throw new Error("Crée d'abord ton équipe.");
      if (mem.propositions.some(p => p.annonce_id === annonceId && p.team_id === me.id)) throw new Error("Tu as déjà proposé ton équipe sur cette annonce.");
      mem.propositions.push({ id: uid(), annonce_id: annonceId, team_id: me.id, message, statut: "en_attente", created_at: Date.now() });
      save();
    },
    async cancelProposition(id) { mem.propositions = mem.propositions.filter(p => !(p.id === id && p.statut === "en_attente")); save(); },
    async accept(propId) {
      const p = mem.propositions.find(x => x.id === propId); if (!p) return;
      const a = mem.annonces.find(x => x.id === p.annonce_id); if (!a) return;
      p.statut = "acceptee";
      const nb = mem.propositions.filter(x => x.annonce_id === a.id && x.statut === "acceptee").length;
      if (a.type !== "tournoi" || nb >= (a.places || 1)) {
        mem.propositions.forEach(x => { if (x.annonce_id === a.id && x.statut === "en_attente") x.statut = "refusee"; });
        a.statut = "pourvue";
      }
      save();
    },
    async refuse(propId) { const p = mem.propositions.find(x => x.id === propId); if (p) { p.statut = "refusee"; save(); } },
    async contactOf(teamId) { return clone(mem.contacts[teamId] || null); }
  };
};
