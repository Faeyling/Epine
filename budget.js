// Dates et prélèvements du budget.
(function (g) {
  const P = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c) };
  const F = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const addD = (s, n) => { const d = P(s); d.setDate(d.getDate() + n); return F(d) };
  const monday = s => addD(s, -((P(s).getDay() + 6) % 7));
  const dim = (y, m) => new Date(y, m, 0).getDate();
  const shiftM = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return F(d).slice(0, 7) };
  // Budget du 28 au 27 : « janvier » va du 28 décembre au 27 janvier (on commence le jour du salaire)
  // paie le 28 du mois précédent, avancée au vendredi si le 28 tombe un samedi ou un dimanche
  const debut = m => { if (shiftM(m, -1) === '2027-03') return '2027-03-29'; const d = shiftM(m, -1) + '-28', w = new Date(d + 'T12:00').getDay(); return w === 6 ? addD(d, -1) : w === 0 ? addD(d, -2) : d; };
  const mois = d => { const n = shiftM(d.slice(0, 7), 1); return d >= debut(n) ? n : d.slice(0, 7); };
  const date = (c, m) => { const p = c.j >= +debut(m).slice(8) ? shiftM(m, -1) : m; return p + '-' + String(Math.min(c.j, dim(+p.slice(0, 4), +p.slice(5)))).padStart(2, '0'); };
  const paid = (c, m, today) => { const o = (c.pt || {})[m]; return o !== undefined ? !!o : !!c.j && date(c, m) <= today; };
  const API = { F, addD, monday, shiftM, paid, mois, debut, date };
  g.BUD = API;
  if (typeof module !== 'undefined') module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
