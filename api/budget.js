// Calculs du budget : montants en centimes (entiers), semaines lundi→dimanche d'après le calendrier réel.
(function (g) {
  const P = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c) };
  const F = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const addD = (s, n) => { const d = P(s); d.setDate(d.getDate() + n); return F(d) };
  const monday = s => addD(s, -((P(s).getDay() + 6) % 7));
  const dim = (y, m) => new Date(y, m, 0).getDate();
  const shiftM = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return F(d).slice(0, 7) };
  const DIV = { m: 1, t: 3, a: 12 };
  // charges fixes lissées par mois (mensuel ÷1, trimestriel ÷3, annuel ÷12), actives et non supprimées
  const lisse = ch => Math.round(ch.filter(c => c.a && !c.x).reduce((s, c) => s + c.m / DIV[c.p], 0));
  const dispo = (c, ch) => c.rev - lisse(ch) - c.epa;
  // budget d'une semaine = somme des 7 taux journaliers (disponible du mois ÷ jours du mois)
  const budget = (w, c, ch) => {
    const D = dispo(c, ch); let t = 0;
    for (let i = 0; i < 7; i++) { const d = P(addD(w, i)); t += D / dim(d.getFullYear(), d.getMonth() + 1) }
    return Math.round(t);
  };
  // achats en ligne nets de la semaine (les remboursements/avoirs sont soustraits)
  const net = (dp, w) => dp.filter(x => !x.x && x.w == w).reduce((s, x) => s + (x.ty == 'r' ? -x.m : x.m), 0);
  // état d'une semaine ; le budget des semaines passées est figé (snapshot), celui de la semaine en cours est vivant
  function state(B, w, today) {
    const cur = monday(today);
    const bud = k => (k >= cur || !B.wk[k]) ? budget(k, B.c, B.ch) : B.wk[k].b;
    const ks = new Set([...Object.keys(B.wk), ...B.dp.filter(x => !x.x).map(x => x.w)]);
    const first = [...ks].filter(k => k < w && k >= addD(w, -84)).sort()[0];
    let carry = 0;
    if (first) for (let k = first; k < w; k = addD(k, 7)) {
      if (!ks.has(k)) { carry = 0; continue }
      const brut = bud(k) - net(B.dp, k) + carry;
      carry = B.c.rep ? Math.min(0, brut) : 0; // seul un dépassement est reporté
    }
    const b = bud(w), on = net(B.dp, w), brut = b - on + carry;
    return { w, b, on, rep: carry, brut, retrait: Math.max(0, brut), dep: Math.min(0, brut) };
  }
  // fige/rafraîchit le budget de la semaine et l'épargne du mois en cours ; idempotent (1 seulement si quelque chose change)
  function snap(B, today) {
    const w = monday(today), b = budget(w, B.c, B.ch), m = today.slice(0, 7); let ch = 0;
    if (!B.wk[w] || B.wk[w].b !== b) { B.wk[w] = { b, u: Date.now() }; ch = 1 }
    B.mo = B.mo || {};
    if (!B.mo[m] || B.mo[m].e !== B.c.epa) { B.mo[m] = { e: B.c.epa, u: Date.now() }; ch = 1 }
    return ch;
  }
  // --- prélèvements à date fixe ---
  // une charge est-elle prélevée le mois m ? mensuelle : chaque mois ; trimestrielle/annuelle : selon son mois de départ
  const due = (c, m) => {
    if (c.x || !c.a || !c.j) return false;
    const mo = +m.slice(5);
    if (c.p == 'm') return true;
    if (!c.mo) return false;
    return c.p == 't' ? (((mo - c.mo) % 3) + 3) % 3 == 0 : mo == c.mo;
  };
  const dayOf = (c, m) => Math.min(c.j, dim(+m.slice(0, 4), +m.slice(5)));
  // prélevée = date passée (surlignage automatique) sauf si l'utilisateur a forcé l'état pour ce mois
  const paid = (c, m, today) => {
    const o = c.pt && c.pt[m];
    if (o !== undefined) return !!o;
    const cm = today.slice(0, 7);
    return cm > m || (cm == m && dayOf(c, m) <= +today.slice(8));
  };
  const sched = (B, m, today) => B.ch.filter(c => due(c, m)).map(c => ({ id: c.id, t: c.t, m: c.m, j: dayOf(c, m), paid: paid(c, m, today) })).sort((a, b) => a.j - b.j);
  // --- analyse par catégories ---
  const online = (B, m) => {
    const o = {};
    B.dp.filter(x => !x.x && x.d.slice(0, 7) == m).forEach(x => { o[x.cat] = (o[x.cat] || 0) + (x.ty == 'r' ? -x.m : x.m) });
    return Object.entries(o).map(([l, v]) => ({ l, v })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  };
  const fixes = B => B.ch.filter(c => c.a && !c.x).map(c => ({ l: c.t || 'Sans nom', v: Math.round(c.m / DIV[c.p]) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  const repart = (B, m) => {
    const on = online(B, m).reduce((s, x) => s + x.v, 0), f = lisse(B.ch), e = B.c.epa;
    return [{ l: 'Charges fixes', v: f }, { l: 'Épargne', v: e }, { l: 'Achats en ligne', v: on }, { l: 'Argent du quotidien (espèces)', v: Math.max(0, B.c.rev - f - e - on) }].filter(x => x.v > 0);
  };
  // --- gamification (uniquement positive : rien ne baisse, aucune pénalité) ---
  const nextM = m => shiftM(m, 1);
  function saved(B, today) {
    const mo = B.mo || {}, ks = Object.keys(mo).sort();
    if (!ks.length) return { cum: 0, months: 0 };
    const cm = today.slice(0, 7); let last = mo[ks[0]].e, cum = 0, months = 0;
    for (let m = ks[0]; m < cm; m = nextM(m)) { if (mo[m]) last = mo[m].e; cum += last; if (last > 0) months++ }
    const cur = mo[cm] ? mo[cm].e : B.c.epa;
    return { cum: cum + Math.round(cur * (+today.slice(8)) / dim(+cm.slice(0, 4), +cm.slice(5))), months };
  }
  const LV = [[0, '🌰', 'Hérisson curieux'], [20, '🍂', 'Hérisson malin'], [50, '🍄', 'Hérisson économe'], [100, '🌟', 'Hérisson stratège'], [200, '🏅', 'Hérisson sage'], [400, '👑', 'Hérisson légendaire']];
  function game(B, today) {
    const cur = monday(today); let ser = 0, sob = 0;
    Object.keys(B.wk).filter(k => k < cur).forEach(k => { const s = state(B, k, today); if (s.brut >= 0) ser++; if (s.on == 0) sob++ });
    const sv = saved(B, today), ep = ser * 10 + sob * 5 + sv.months * 20; let i = 0;
    LV.forEach((l, j) => { if (ep >= l[0]) i = j });
    const L = LV[i], X = LV[i + 1], gm = B.c.gm || 0;
    const lv = { e: L[1], n: L[2], p: X ? Math.round((ep - L[0]) / (X[0] - L[0]) * 100) : 100, next: X ? X[0] : 0, nn: X ? X[2] : '' };
    const tr = [['🌱', 'Premier pas', 'Renseigner tes revenus', B.c.rev > 0], ['📅', 'Semaine sereine', '1 semaine sans dépassement', ser >= 1], ['🍀', 'Mois serein', '4 semaines sereines', ser >= 4], ['🛡️', 'Semaine sobre', '1 semaine sans achat en ligne', sob >= 1], ['🌙', 'Mois d’épargne', '1 mois d’épargne tenu', sv.months >= 1], ['🐷', '100 € de côté', 'Épargne cumulée de 100 €', sv.cum >= 10000], ['💰', '500 € de côté', 'Épargne cumulée de 500 €', sv.cum >= 50000], ['🏆', '1 000 € de côté', 'Épargne cumulée de 1 000 €', sv.cum >= 100000], ['🎯', 'Objectif atteint', 'Atteindre ton objectif', gm > 0 && sv.cum >= gm]].map(([e, t, d, ok]) => ({ e, t, d, ok }));
    return { ser, sob, ep, cum: sv.cum, months: sv.months, lv, tr };
  }
  // date prévue d'atteinte de l'objectif d'épargne (au rythme de l'épargne mensuelle)
  function proj(B, today) {
    const gm = B.c.gm || 0; if (gm <= 0) return null;
    const rem = gm - saved(B, today).cum;
    if (rem <= 0) return { done: 1 };
    if (!(B.c.epa > 0)) return { none: 1 };
    return { date: addD(today, Math.ceil(rem / B.c.epa * 30.4375)), rem };
  }
  const API = { proj, F, addD, monday, shiftM, lisse, dispo, budget, net, state, snap, due, dayOf, paid, sched, online, fixes, repart, saved, game };
  g.BUD = API;
  if (typeof module !== 'undefined') module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
