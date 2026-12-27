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
  const A = x => x || [];
  // une charge compte tant qu'elle n'est pas terminée (fin = dernier mois payé, posé seulement après confirmation)
  const activeIn = (c, m) => c.a && !c.x && (!m || !c.fin || m <= c.fin);
  const lisse = (ch, m) => Math.round(ch.filter(c => activeIn(c, m)).reduce((s, c) => s + c.m / DIV[c.p], 0));
  // ajustements ponctuels de revenus par mois (ex. avance sur salaire) : n'altèrent jamais le revenu habituel
  const adjMap = B => { const o = {}; A(B.ra).filter(x => !x.x).forEach(x => { o[x.mo] = (o[x.mo] || 0) + x.m }); return o };
  const incomePlanned = (B, m) => { const rs = A(B.rs).filter(x => !x.x); return (rs.length ? rs.reduce((s, x) => s + x.m, 0) : B.c.rev) + (adjMap(B)[m] || 0) };
  const dispo = (c, ch, m, adj, extra) => c.rev + ((adj && m && adj[m]) || 0) - lisse(ch, m) - c.epa - ((extra && m) ? extra(m) : 0);
  // budget d'une semaine = somme des 7 taux journaliers (disponible du mois ÷ jours du mois)
  const budget = (w, c, ch, adj, extra) => {
    let t = 0;
    for (let i = 0; i < 7; i++) { const d = P(addD(w, i)); t += dispo(c, ch, F(d).slice(0, 7), adj, extra) / dim(d.getFullYear(), d.getMonth() + 1) }
    return Math.round(t);
  };
  // achats en ligne nets de la semaine (les remboursements/avoirs sont soustraits)
  const net = (dp, w) => dp.filter(x => !x.x && x.w == w).reduce((s, x) => s + (x.ty == 'r' ? -x.m : x.m), 0);
  // état d'une semaine ; le budget des semaines passées est figé (snapshot), celui de la semaine en cours est vivant
  function state(B, w, today) {
    const cur = monday(today);
    const bud = k => (k >= cur || !B.wk[k]) ? budget(k, B.c, B.ch, adjMap(B), extraFn(B)) : B.wk[k].b;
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
    const w = monday(today), b = budget(w, B.c, B.ch, adjMap(B), extraFn(B)), m = today.slice(0, 7); let ch = 0;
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
    if (!c.j) return false; // jour de prélèvement inconnu : jamais présumé prélevé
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

  // ======= Budget mensuel par enveloppes et par compte =======
  const txIn = (B, m, en) => A(B.tx).filter(x => !x.x && x.d.slice(0, 7) == m && (!en || x.en == en));
  const mBetween = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5) - +a.slice(5));
  const pvBefore = (x, m) => Object.keys(x.pm || {}).filter(k => k < m).reduce((s, k) => s + x.pm[k], 0);
  // provision mensuelle d'une dépense exceptionnelle : reste à provisionner ÷ mois restants (échéance comprise) ; 0 si non datée
  function provMonth(x, m) {
    if (x.pm && x.pm[m] != null) return x.pm[m];
    if (!x.mo || x.mo <= m || x.st == 'paid') return 0;
    if (x.df && !x.on) return 0;
    const rest = x.m - pvBefore(x, m); if (rest <= 0) return 0;
    return Math.ceil(rest / (mBetween(m, x.mo) + 1));
  }
  // lignes du mois (charges fixes + enveloppes + exceptionnelles + provisions). fund = argent réellement à financer ; gt = compte dans les totaux de groupe
  function rowsOf(B, m, today) {
    const T = today || '', rows = [];
    A(B.ch).forEach(c => {
      if (c.x || !c.a || (c.fin && m > c.fin)) return;
      const plan = c.p == 'm' ? c.m : (due(c, m) ? c.m : (c.mo ? 0 : Math.round(c.m / DIV[c.p])));
      const pd = T ? paid(c, m, T) : false;
      rows.push({ id: c.id, src: 'ch', g: c.g || 'Charges fixes', t: c.t, tg: plan, alloc: plan, spent: pd ? plan : 0, via: c.ac || '', tbd: !c.m, paid: pd, gt: 1, fund: 1, fin: c.fin || '', gr: c.gr || 0 });
    });
    A(B.en).forEach(e => {
      if (e.x || e.a === 0) return;
      const tx = txIn(B, m, e.id), sp = tx.reduce((s, x) => s + x.m, 0);
      if (e.fd) {
        // alimentation : les tickets-restaurant ne sont jamais de l'argent bancaire ; déduits uniquement à hauteur de ce qui est payé avec la carte
        const trp = tx.filter(x => x.ac == 'tr').reduce((s, x) => s + x.m, 0), tg = e.tg || 0, comp = Math.max(0, tg - trp);
        rows.push({ id: e.id, src: 'en', g: e.g, t: e.t, tg, alloc: 0, spent: sp, via: '', gt: 1, fund: 0, info: 1, fd: 1 });
        rows.push({ id: e.id + '_tr', src: 'tr', g: e.g, t: 'Tickets-restaurant', tg: (B.tr && B.tr.credit) || 0, alloc: 0, spent: trp, via: 'tr', gt: 0, fund: 0, info: 1, bal: B.tr && B.tr.bal != null ? B.tr.bal : null, bd: (B.tr && B.tr.bd) || '' });
        rows.push({ id: e.id + '_cp', src: 'cp', g: e.g, t: 'Complément payé personnellement', tg: comp, alloc: comp, spent: sp - trp, via: 'rv', gt: 0, fund: 1 });
        return;
      }
      rows.push({ id: e.id, src: 'en', g: e.g, t: e.t, tg: e.tg || 0, alloc: e.tg || 0, spent: e.sav ? 0 : sp, via: e.ac || 'rv', tbd: !e.tg, gt: 1, fund: 1, sav: e.sav ? 1 : 0, mx: e.mx ? 1 : 0, opt: e.op ? 1 : 0 });
    });
    A(B.ex).forEach(x => {
      if (x.x) return;
      if (x.st == 'paid') {
        if (x.pd && x.pd.slice(0, 7) == m) rows.push({ id: x.id, src: 'ex', g: 'Dépenses exceptionnelles', t: x.t, tg: x.m, alloc: x.m, spent: x.m, via: x.ac || '', gt: 1, fund: 1, paid: 1 });
        return;
      }
      if (!x.mo || (x.df && !x.on)) return;
      if (x.mo <= m) rows.push({ id: x.id, src: 'ex', g: 'Dépenses exceptionnelles', t: x.t, tg: x.m, alloc: Math.max(0, x.m - pvBefore(x, m)), spent: 0, via: x.ac || '', gt: 1, fund: 1, late: x.mo < m ? 1 : 0 });
      else { const pm = provMonth(x, m); if (pm > 0) rows.push({ id: x.id + '_pv', src: 'pv', g: 'Provisions', t: 'Provision : ' + x.t, tg: pm, alloc: pm, spent: 0, via: x.ac == 'ca' ? 'ca' : 'rv', prov: 1, gt: 1, fund: 1, ex: x.id }) }
    });
    return rows;
  }
  // montant des enveloppes hors charges fixes et hors épargne : retiré du budget « quotidien » hebdomadaire quand des enveloppes existent
  const plannedExtra = (B, m) => rowsOf(B, m).filter(r => r.src != 'ch' && !r.sav && r.fund).reduce((s, r) => s + r.alloc, 0);
  const extraFn = B => (A(B.en).some(e => !e.x) ? (m => plannedExtra(B, m)) : null);
  const GROUPS = ['Charges fixes', 'Alimentation', 'Santé', 'Hygiène et entretien', 'Danse', 'Loisirs et projets', 'Imprévus', 'Dépenses exceptionnelles', 'Provisions', 'Épargne'];
  const sumBy = (rows, f, k) => rows.filter(f).reduce((s, r) => s + (r[k] || 0), 0);
  function dash(B, m, today) {
    const rows = rowsOf(B, m, today), rev = incomePlanned(B, m), rcv = B.ir && B.ir[m] ? B.ir[m].v : null;
    const fx = (v) => rows.filter(r => r.fund && r.via == v).reduce((s, r) => s + r.alloc, 0);
    const rv = fx('rv'), ca = fx('ca'), conf = fx(''), sav = sumBy(rows, r => r.fund && r.sav, 'alloc');
    const gs = [...new Set([...GROUPS, ...rows.map(r => r.g)])].map(g => { const it = rows.filter(r => r.g == g); const gt = it.filter(r => r.gt); return { g, items: it, tg: sumBy(gt, r => 1, 'tg'), alloc: sumBy(gt, r => 1, 'alloc'), spent: sumBy(gt, r => 1, 'spent') } }).filter(x => x.items.length);
    const grp = n => gs.find(x => x.g == n) || { tg: 0, alloc: 0, spent: 0 };
    const variable = ['Alimentation', 'Hygiène et entretien', 'Imprévus'].map(grp);
    const tx = txIn(B, m), real = v => tx.filter(x => x.ac == v).reduce((s, x) => s + x.m, 0) + rows.filter(r => (r.src == 'ch' || r.src == 'ex') && r.paid && r.via == v).reduce((s, r) => s + r.spent, 0);
    const tfp = B.tf && B.tf.m != null ? B.tf.m : rv;
    return { m, rev, rcv, rows, groups: gs,
      cat: { fixes: grp('Charges fixes'), variable: { tg: variable.reduce((s, x) => s + x.tg, 0), spent: variable.reduce((s, x) => s + x.spent, 0) }, sante: grp('Santé'), danse: grp('Danse'), loisirs: grp('Loisirs et projets'), exc: grp('Dépenses exceptionnelles'), prov: grp('Provisions') },
      alloc: { rv, ca, conf, sav }, transfer: { planned: tfp, keep: tfp - rv },
      real: { ca: real('ca'), rv: real('rv'), tr: real('tr'), conf: rows.filter(r => (r.src == 'ch' || r.src == 'ex') && r.paid && !r.via).reduce((s, r) => s + r.spent, 0) },
      dispo: rev - rv - ca - conf, deficit: rev - rv - ca - conf < 0 };
  }
  // --- contrôle de la répartition mensuelle ---
  const CTL = ['Le budget mensuel est validé.', 'Le virement Crédit Agricole vers Revolut a été exécuté.', 'Le montant est bien arrivé sur Revolut.', 'La répartition automatique Revolut a été exécutée.', 'Les enveloppes ont reçu les montants prévus.', 'Le compte épargne a reçu le montant prévu.', 'Le solde restant est cohérent avec le budget.'];
  function ctDiffs(B, m, d) {
    const c = (B.ct && B.ct[m]) || {}, out = [];
    const cmp = (k, label, planned, actual) => { if (actual != null && actual !== planned) out.push({ k, label, planned, actual, diff: actual - planned }) };
    cmp('rcv', 'Montant reçu sur Revolut', d.transfer.planned, c.rcv);
    cmp('epa', 'Montant reçu sur le compte épargne', d.alloc.sav, c.epa);
    cmp('solde', 'Solde conservé sur le compte principal', d.transfer.keep, c.solde);
    d.rows.filter(r => r.fund && r.via == 'rv' && !r.sav && !r.prov).forEach(r => cmp(r.id, r.t, r.alloc, c.al && c.al[r.id]));
    return out;
  }
  function ctStatus(B, m, d) {
    const c = (B.ct && B.ct[m]) || {}, s = c.s || [], all = CTL.every((_, i) => s[i]);
    if (c.an || (!c.acc && ctDiffs(B, m, d).length)) return 'Anomalie à corriger';
    if (all) return 'Répartition vérifiée';
    if (s[3]) return 'Répartition effectuée';
    if (s[2]) return 'Virement reçu';
    if (s[0] || s[1]) return 'Virement en attente';
    return 'À préparer';
  }
  // --- bilan de fin de mois et ajustements proposés (sans rien décider à ta place) ---
  function bilan(B, m, today) {
    const d = dash(B, m, today), end = F(new Date(+m.slice(0, 4), +m.slice(5), 0)), over = [], under = [], sug = [];
    d.rows.filter(r => r.gt && r.tg > 0 && !r.sav && !r.prov && r.src != 'ex').forEach(r => { if (r.spent > r.tg) over.push(r); else if (today > end && r.spent < r.tg / 2) under.push(r) });
    over.forEach(r => sug.push({ k: 'over', t: r.t, v: r.spent - r.tg, tg: r.tg }));
    under.forEach(r => sug.push({ k: 'under', t: r.t, v: r.tg - r.spent, tg: r.tg }));
    if (d.deficit) sug.push({ k: 'deficit', v: -d.dispo });
    return { m, d, over, under, sug, ended: today > end };
  }
  // --- épargne Revolut ---
  const SVE = { dep: 1, ret: -1, int: 1 };
  const svBalance = (B, date) => { const s = B.sv; if (!s) return 0; return A(B.sm).filter(x => !x.x && x.d > s.d0 && x.d <= date).reduce((t, x) => t + SVE[x.ty] * x.m, s.b0 || 0) };
  const rateAt = (B, d) => { const r = A(B.sv && B.sv.rates).filter(x => !x.x && x.d <= d).sort((a, b) => a.d.localeCompare(b.d)).pop(); return r ? r.r : null };
  // estimation brute (jamais un intérêt perçu) : solde de la veille × taux ÷ 365, jour par jour
  function estInterest(B, from, to) { let t = 0; for (let d = from; d < to; d = addD(d, 1)) { const r = rateAt(B, d); if (r != null) t += svBalance(B, addD(d, -1)) * r / 100 / 365 } return Math.round(t) }
  function realInterest(B, m) { const l = A(B.sm).filter(x => !x.x && x.ty == 'int' && x.d.slice(0, 7) == m); return { n: l.length, net: l.reduce((s, x) => s + x.m, 0), gross: l.reduce((s, x) => s + (x.g != null ? x.g : x.m), 0), hasGross: l.some(x => x.g != null) } }
  function svSeries(B, m, n, today) { const out = []; for (let k = n - 1; k >= 0; k--) { const mm = shiftM(m, -k), end = F(new Date(+mm.slice(0, 4), +mm.slice(5), 0)); out.push({ m: mm, bal: svBalance(B, end > today ? today : end) }) } return out }
  const API = { A, activeIn, adjMap, incomePlanned, txIn, mBetween, provMonth, rowsOf, plannedExtra, extraFn, dash, CTL, ctDiffs, ctStatus, bilan, svBalance, rateAt, estInterest, realInterest, svSeries, proj, F, addD, monday, shiftM, lisse, dispo, budget, net, state, snap, due, dayOf, paid, sched, online, fixes, repart, saved, game };
  g.BUD = API;
  if (typeof module !== 'undefined') module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
