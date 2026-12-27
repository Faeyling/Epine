// Dates et prélèvements du budget.
(function (g) {
  const P = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c) };
  const F = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const addD = (s, n) => { const d = P(s); d.setDate(d.getDate() + n); return F(d) };
  const monday = s => addD(s, -((P(s).getDay() + 6) % 7));
  const dim = (y, m) => new Date(y, m, 0).getDate();
  const shiftM = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return F(d).slice(0, 7) };
  const dayOf = (c, m) => Math.min(c.j, dim(+m.slice(0, 4), +m.slice(5)));
  // prélevée = date passée (surlignage automatique) sauf si l'utilisateur a forcé l'état pour ce mois
  const paid = (c, m, today) => {
    const o = c.pt && c.pt[m];
    if (o !== undefined) return !!o;
    if (!c.j) return false; // jour de prélèvement inconnu : jamais présumé prélevé
    const cm = today.slice(0, 7);
    return cm > m || (cm == m && dayOf(c, m) <= +today.slice(8));
  };
  const API = { F, addD, monday, shiftM, paid };
  g.BUD = API;
  if (typeof module !== 'undefined') module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
