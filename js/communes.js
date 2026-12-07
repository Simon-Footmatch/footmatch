// Recherche de communes : API officielle geo.api.gouv.fr, avec une liste locale de secours
window.FM = window.FM || {};
(function () {
  const LOCAL = [
    ["Amiens", 49.894, 2.302, "80"], ["Abbeville", 50.105, 1.835, "80"], ["Albert", 50.002, 2.652, "80"],
    ["Doullens", 50.157, 2.340, "80"], ["Péronne", 49.932, 2.936, "80"], ["Montdidier", 49.648, 2.570, "80"],
    ["Corbie", 49.909, 2.509, "80"], ["Longueau", 49.872, 2.357, "80"], ["Camon", 49.889, 2.343, "80"],
    ["Rivery", 49.904, 2.322, "80"], ["Salouël", 49.870, 2.246, "80"], ["Saleux", 49.857, 2.235, "80"],
    ["Dury", 49.858, 2.270, "80"], ["Saint-Fuscien", 49.837, 2.312, "80"], ["Sains-en-Amiénois", 49.816, 2.319, "80"],
    ["Boves", 49.846, 2.392, "80"], ["Villers-Bocage", 49.997, 2.325, "80"], ["Poix-de-Picardie", 49.779, 1.976, "80"],
    ["Ailly-sur-Somme", 49.928, 2.199, "80"], ["Flixecourt", 50.012, 2.083, "80"], ["Moreuil", 49.775, 2.483, "80"],
    ["Ham", 49.747, 3.073, "80"], ["Roye", 49.700, 2.790, "80"], ["Friville-Escarbotin", 50.086, 1.546, "80"],
    ["Rue", 50.271, 1.669, "80"], ["Conty", 49.741, 2.152, "80"], ["Ailly-sur-Noye", 49.756, 2.365, "80"],
    ["Bray-sur-Somme", 49.941, 2.718, "80"], ["Pont-de-Metz", 49.878, 2.244, "80"], ["Glisy", 49.874, 2.390, "80"],
    ["Cagny", 49.858, 2.343, "80"], ["Querrieu", 49.940, 2.430, "80"], ["Poulainville", 49.946, 2.311, "80"],
    ["Breteuil", 49.634, 2.296, "60"], ["Beauvais", 49.430, 2.081, "60"], ["Clermont", 49.379, 2.413, "60"],
    ["Compiègne", 49.418, 2.826, "60"], ["Arras", 50.291, 2.777, "62"], ["Saint-Quentin", 49.848, 3.287, "02"],
    ["Lille", 50.629, 3.057, "59"], ["Rouen", 49.443, 1.099, "76"], ["Paris", 48.857, 2.352, "75"]
  ].map(([nom, lat, lng, dep]) => ({ nom, lat, lng, dep }));

  const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

  function localSearch(q) {
    const n = norm(q);
    return LOCAL.filter(c => norm(c.nom).startsWith(n)).concat(LOCAL.filter(c => !norm(c.nom).startsWith(n) && norm(c.nom).includes(n))).slice(0, 8);
  }

  FM.searchCommunes = async function (q) {
    q = (q || "").trim();
    if (q.length < 2) return [];
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const url = "https://geo.api.gouv.fr/communes?nom=" + encodeURIComponent(q) + "&fields=nom,centre,codeDepartement&boost=population&limit=8";
      const r = await fetch(url, { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error("geo " + r.status);
      const data = await r.json();
      const out = data.filter(c => c.centre && c.centre.coordinates).map(c => ({
        nom: c.nom, dep: c.codeDepartement || "", lat: c.centre.coordinates[1], lng: c.centre.coordinates[0]
      }));
      return out.length ? out : localSearch(q);
    } catch (e) {
      return localSearch(q);
    }
  };
})();
