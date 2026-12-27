// Lancer : node budget.test.js
const assert = require('assert'), B = require('./budget.js');
const mk = () => ({ c: { rev: 200000, epa: 20000, rep: 1 }, ch: [
  { id: '1', t: 'Loyer', m: 70000, p: 'm', a: 1 },
  { id: '2', t: 'Assurance', m: 12000, p: 'a', a: 1 },   // annuelle : 120 € / 12 = 10 €
  { id: '3', t: 'Ancienne', m: 99999, p: 'm', a: 0 },    // inactive : ignorée
  { id: '4', t: 'Supprimée', m: 5000, p: 'm', a: 1, x: 1 } // supprimée : ignorée
], dp: [], wk: {} });

// lissage et disponible
{ const b = mk(); assert.equal(B.lisse(b.ch), 71000); assert.equal(B.dispo(b.c, b.ch), 109000) }
// trimestriel ÷3
assert.equal(B.lisse([{ m: 9000, p: 't', a: 1 }]), 3000);
// semaine complète dans un mois de 31 jours
{ const b = mk(); assert.equal(B.budget('2026-12-14', b.c, b.ch), 24613) }
// semaine à cheval sur novembre (30 j) et décembre (31 j)
{ const b = mk(); assert.equal(B.budget('2026-11-30', b.c, b.ch), Math.round(109000 / 30 + 6 * 109000 / 31)) }
// février : 28 jours, semaine du 22 au 28
{ const b = mk(); assert.equal(B.budget('2027-02-22', b.c, b.ch), 27250) }
// le lundi se déduit de n'importe quel jour
assert.equal(B.monday('2026-12-20'), '2026-12-14'); assert.equal(B.monday('2026-12-21'), '2026-12-21');
// config vide : budget nul, pas de NaN
assert.equal(B.budget('2026-12-14', { rev: 0, epa: 0 }, []), 0);
// achat + remboursement ; une saisie supprimée est ignorée
{ const b = mk(); b.dp.push({ id: 'a', w: '2026-12-14', ty: 'a', m: 10000 }, { id: 'b', w: '2026-12-14', ty: 'r', m: 4000 }, { id: 'c', w: '2026-12-14', ty: 'a', m: 999, x: 1 });
  const s = B.state(b, '2026-12-14', '2026-12-16'); assert.equal(s.on, 6000); assert.equal(s.retrait, 24613 - 6000) }
// dépassement : retrait 0 et report sur la semaine suivante
{ const b = mk(); B.snap(b, '2026-12-16'); b.dp.push({ id: 'a', w: '2026-12-14', ty: 'a', m: 30000 });
  const s1 = B.state(b, '2026-12-14', '2026-12-16'); assert.equal(s1.retrait, 0); assert.equal(s1.dep, 24613 - 30000);
  const s2 = B.state(b, '2026-12-21', '2026-12-22'); assert.equal(s2.rep, -5387); assert.equal(s2.retrait, 24613 - 5387);
  b.c.rep = 0; assert.equal(B.state(b, '2026-12-21', '2026-12-22').rep, 0) } // report désactivé
// des semaines sans activité effacent le report
{ const b = mk(); B.snap(b, '2026-12-16'); b.dp.push({ id: 'a', w: '2026-12-14', ty: 'a', m: 30000 }); assert.equal(B.state(b, '2026-12-28', '2026-12-29').rep, 0) }
// épargne supérieure aux revenus : budget négatif, retrait 0, aucun NaN
{ const s = B.state({ c: { rev: 1000, epa: 5000, rep: 1 }, ch: [], dp: [], wk: {} }, '2026-12-14', '2026-12-16'); assert.ok(s.b < 0); assert.equal(s.retrait, 0) }
// snapshot idempotent et semaine passée figée quand la config change
{ const b = mk(); assert.equal(B.snap(b, '2026-12-16'), 1); assert.equal(B.snap(b, '2026-12-17'), 0);
  b.c.rev = 300000;
  assert.equal(B.state(b, '2026-12-14', '2026-12-22').b, 24613);                 // semaine passée : figée
  assert.ok(B.state(b, '2026-12-21', '2026-12-22').b > 24613) }                  // semaine en cours : suit la config


// --- prélèvements à date fixe ---
{ const m = { p: 'm', a: 1, j: 5, m: 1000 };
  assert.ok(B.due(m, '2026-12') && B.due(m, '2027-01'));
  const an = { p: 'a', a: 1, j: 10, mo: 3, m: 12000 }; assert.ok(B.due(an, '2027-03')); assert.ok(!B.due(an, '2027-04'));
  const tr = { p: 't', a: 1, j: 1, mo: 1, m: 9000 }; assert.ok([1, 4, 7, 10].every(k => B.due(tr, '2026-' + String(k).padStart(2, '0')))); assert.ok(!B.due(tr, '2026-02'));
  assert.ok(!B.due({ p: 'm', a: 1, m: 1 }, '2026-12'));          // sans jour : non planifiée
  assert.ok(!B.due({ ...m, a: 0 }, '2026-12'));                  // inactive
  assert.ok(!B.due({ ...m, x: 1 }, '2026-12'));                  // supprimée
  assert.equal(B.dayOf({ j: 31 }, '2027-02'), 28);               // jour 31 en février
  // surlignage automatique et manuel
  assert.ok(B.paid({ j: 5 }, '2026-12', '2026-12-20'));
  assert.ok(!B.paid({ j: 25 }, '2026-12', '2026-12-20'));
  assert.ok(B.paid({ j: 25, pt: { '2026-12': 1 } }, '2026-12', '2026-12-20'));   // forcé prélevé
  assert.ok(!B.paid({ j: 5, pt: { '2026-12': 0 } }, '2026-12', '2026-12-20'));   // forcé non prélevé
  assert.ok(B.paid({ j: 28 }, '2026-11', '2026-12-02'));                          // mois passé
  assert.ok(!B.paid({ j: 1 }, '2027-01', '2026-12-20'));                          // mois futur
  const b = mk(); b.ch[0].j = 25; b.ch[1].j = 3; b.ch[1].mo = 12; b.ch[1].p = 'a';
  const s = B.sched(b, '2026-12', '2026-12-20'); assert.deepEqual(s.map(x => x.j), [3, 25]); assert.deepEqual(s.map(x => x.paid), [true, false]) }
// shiftM
assert.equal(B.shiftM('2026-12', 1), '2027-01'); assert.equal(B.shiftM('2026-01', -1), '2025-12');
// --- analyse ---
{ const b = mk(); b.dp.push({ id: '1', cat: '🛒 Achats', ty: 'a', m: 8000, d: '2026-12-03', w: '2026-11-30' }, { id: '2', cat: '🛒 Achats', ty: 'r', m: 3000, d: '2026-12-04', w: '2026-11-30' }, { id: '3', cat: '🍕 Repas', ty: 'a', m: 2000, d: '2026-12-05', w: '2026-11-30' }, { id: '4', cat: '🍕 Repas', ty: 'a', m: 9999, d: '2026-12-06', w: '2026-11-30', x: 1 }, { id: '5', cat: '🍕 Repas', ty: 'a', m: 500, d: '2027-01-02', w: '2026-12-28' });
  assert.deepEqual(B.online(b, '2026-12'), [{ l: '🛒 Achats', v: 5000 }, { l: '🍕 Repas', v: 2000 }]);
  assert.deepEqual(B.fixes(b), [{ l: 'Loyer', v: 70000 }, { l: 'Assurance', v: 1000 }]);
  const r = B.repart(b, '2026-12'); assert.equal(r.find(x => x.l.startsWith('Argent')).v, 200000 - 71000 - 20000 - 7000);
  assert.equal(r.reduce((s, x) => s + x.v, 0), 200000) }
// --- épargne cumulée et gamification ---
{ const b = mk(); b.mo = { '2026-10': { e: 20000 }, '2026-11': { e: 20000 } };
  b.wk['2026-11-30'] = { b: 24613 };                        // semaine passée, sans achat : sereine et sobre
  const sv = B.saved(b, '2026-12-16'); assert.equal(sv.months, 2); assert.equal(sv.cum, 40000 + Math.round(20000 * 16 / 31));
  const g = B.game(b, '2026-12-16'); assert.equal(g.ser, 1); assert.equal(g.sob, 1); assert.equal(g.ep, 10 + 5 + 40);
  assert.equal(g.lv.n, 'Hérisson économe'); assert.ok(g.tr.find(x => x.t == 'Premier pas').ok); assert.ok(g.tr.find(x => x.t == '100 € de côté').ok);
  assert.ok(!g.tr.find(x => x.t == '1 000 € de côté').ok);
  // un dépassement ne retire jamais de points ni de trophées déjà acquis
  b.dp.push({ id: 'z', w: '2026-12-07', ty: 'a', m: 99999, d: '2026-12-08' }); b.wk['2026-12-07'] = { b: 24613 };
  const g2 = B.game(b, '2026-12-16'); assert.ok(g2.ep >= g.ep - 0 && g2.tr.filter(x => x.ok).length >= g.tr.filter(x => x.ok).length) }
// sans aucune donnée : pas de NaN
{ const g = B.game({ c: { rev: 0, epa: 0, rep: 1 }, ch: [], dp: [], wk: {} }, '2026-12-16'); assert.equal(g.ep, 0); assert.equal(g.cum, 0) }


// --- projection de l'épargne ---
{ const b = mk(); b.mo = { '2026-10': { e: 20000 }, '2026-11': { e: 20000 } }; b.c.gm = 120000;
  const cum = 40000 + Math.round(20000 * 16 / 31), p = B.proj(b, '2026-12-16');
  assert.equal(p.rem, 120000 - cum); assert.equal(p.date, B.addD('2026-12-16', Math.ceil((120000 - cum) / 20000 * 30.4375)));
  b.c.gm = 30000; assert.ok(B.proj(b, '2026-12-16').done);           // déjà atteint
  b.c.gm = 0; assert.equal(B.proj(b, '2026-12-16'), null);          // pas d'objectif
  b.c.gm = 120000; b.c.epa = 0; assert.ok(B.proj(b, '2026-12-16').none) } // pas d'épargne mensuelle


// ============ Budget mensuel par enveloppes (revenus, comptes, tickets-restaurant, contrôle, épargne) ============
const mkB = () => ({ c: { rev: 153000, epa: 0, rep: 1 },
  rs: [{ id: 'a', t: 'Salaire net', m: 140000 }, { id: 'b', t: "Prime d'activité", m: 13000 }],
  ra: [{ id: 'r', mo: '2027-01', t: 'Avance sur salaire', m: -25000 }],
  ch: [{ id: 'loyer', t: 'Loyer', m: 52830, p: 'm', a: 1, ac: '' }, { id: 'tbm', t: 'TBM', m: 1040, p: 'm', a: 1, ac: '', gr: 1 }, { id: 'suzy', t: 'Suzy', m: 5200, p: 'm', a: 1, ac: 'ca', g: 'Danse', j: 5 }],
  en: [{ id: 'food', g: 'Alimentation', t: 'Courses alimentaires', tg: 13000, fd: 1 }, { id: 'hyg', g: 'Hygiène et entretien', t: 'Hygiène et entretien', tg: 1500, mx: 1, ac: 'rv' },
    { id: 'just', g: 'Danse', t: 'Justine', tg: 3600, ac: 'rv' }, { id: 'pole', g: 'Danse', t: 'Pôle dance', tg: 4800, ac: 'rv' }, { id: 'and', g: 'Danse', t: 'Andréa', tg: 0, ac: 'ca' },
    { id: 'epil', g: 'Loisirs et projets', t: 'Épilation', tg: 3000, a: 0 }, { id: 'prec', g: 'Épargne', t: 'Épargne de précaution', tg: 5000, sav: 1, ac: 'rv' }],
  ex: [{ id: 'mut', t: 'Dette mutuelle', m: 32800 }, { id: 'andex', t: 'Cours Andréa', m: 17000, mo: '2027-03', ac: 'ca' }, { id: 'ferme', t: 'Vacances à la ferme', m: 10000, mo: '2027-04' },
    { id: 'micro', t: 'Analyse du microbiote', m: 15000 }, { id: 'blanch', t: 'Blanchiment dentaire', m: 45000, df: 1 }],
  tx: [], tr: { credit: 12000 }, tf: {}, ct: {}, ir: {}, wk: {}, dp: [], mo: {} });
// revenus : habituels + ajustement ponctuel d'un seul mois, sans modifier le revenu habituel
{ const b = mkB(); assert.equal(B.incomePlanned(b, '2026-12'), 153000); assert.equal(B.incomePlanned(b, '2027-01'), 128000); assert.equal(B.incomePlanned(b, '2027-02'), 153000); assert.equal(b.c.rev, 153000) }
// répartition de janvier : charges à confirmer, prélèvements Crédit Agricole, enveloppes Revolut, épargne
{ const b = mkB(), d = B.dash(b, '2027-01', '2027-01-10');
  assert.equal(d.alloc.rv, 13000 + 1500 + 3600 + 4800 + 5000 + 2500);               // alimentation, hygiène, Justine, Pôle, épargne, provision ferme
  assert.equal(d.alloc.ca, 5200 + 5667);                                           // Suzy + provision Cours Andréa (réservée sur CA)
  assert.equal(d.alloc.conf, 52830 + 1040);                                        // loyer et TBM : compte à confirmer
  assert.equal(d.alloc.sav, 5000);
  assert.equal(d.dispo, 128000 - 30400 - 10867 - 53870);
  assert.equal(d.transfer.planned, 30400); assert.equal(d.transfer.keep, 0);        // le virement couvre exactement les affectations Revolut
  assert.ok(!d.rows.some(r => r.t == 'Épilation'));                                  // optionnelle, désactivée
  assert.ok(!d.rows.some(r => /microbiote|mutuelle|Blanchiment/i.test(r.t)));        // non datées ou différables : pas de ligne ni de provision inventée
  // Suzy et Andréa (Crédit Agricole) ne sont jamais dans la répartition Revolut
  assert.ok(d.rows.filter(r => r.fund && r.via == 'rv').every(r => !/Suzy|Andréa/.test(r.t))) }
// tickets-restaurant : jamais de l'argent bancaire, déduits uniquement des dépenses réellement payées avec la carte
{ const b = mkB(); b.tx.push({ id: '1', en: 'food', d: '2027-01-10', m: 4000, ac: 'tr' }, { id: '2', en: 'food', d: '2027-01-12', m: 3000, ac: 'rv' });
  const d = B.dash(b, '2027-01-20', '2027-01-20'), d1 = B.dash(b, '2027-01', '2027-01-20');
  const cp = d1.rows.find(r => r.t == 'Complément payé personnellement'), tr = d1.rows.find(r => r.t == 'Tickets-restaurant'), co = d1.rows.find(r => r.t == 'Courses alimentaires');
  assert.equal(cp.tg, 9000); assert.equal(cp.spent, 3000); assert.equal(cp.alloc - cp.spent, 6000);
  assert.equal(tr.spent, 4000); assert.equal(co.spent, 7000); assert.equal(co.tg, 13000);
  assert.equal(d1.alloc.rv, 9000 + 1500 + 3600 + 4800 + 5000 + 2500);                // les tickets ne sont pas comptés comme argent disponible
  assert.equal(d1.real.tr, 4000); assert.equal(d1.real.rv, 3000);
  b.tx.push({ id: '3', en: 'food', d: '2027-01-15', m: 15000, ac: 'tr' });             // tickets > budget : complément 0, jamais négatif
  assert.equal(B.dash(b, '2027-01', '2027-01-20').rows.find(r => r.t == 'Complément payé personnellement').tg, 0);
  b.tr.bal = 8000; b.tr.bd = '2027-01-20'; assert.equal(B.dash(b, '2027-01', '2027-01-20').rows.find(r => r.t == 'Tickets-restaurant').bal, 8000) }
// prélèvements : marqués prélevés quand la date est passée, modifiables à la main
{ const b = mkB(); assert.ok(B.dash(b, '2027-01', '2027-01-10').rows.find(r => r.t == 'Suzy').paid); assert.ok(!B.dash(b, '2027-01', '2027-01-03').rows.find(r => r.t == 'Suzy').paid);
  b.ch[2].pt = { '2027-01': 0 }; assert.ok(!B.dash(b, '2027-01', '2027-01-10').rows.find(r => r.t == 'Suzy').paid);
  const d = B.dash(b, '2027-01', '2027-01-10'); assert.equal(d.real.ca, 0); b.ch[2].pt = { '2027-01': 1 }; assert.equal(B.dash(b, '2027-01', '2027-01-03').real.ca, 5200) }
// dépenses exceptionnelles : provisions par mois restant, payée, reportée, différable activée
{ const b = mkB();
  assert.equal(B.provMonth(b.ex[1], '2026-12'), Math.ceil(17000 / 4)); assert.equal(B.provMonth(b.ex[2], '2026-12'), 2000);   // Andréa (mars) sur 4 mois, ferme (avril) sur 5
  assert.equal(B.provMonth(b.ex[0], '2026-12'), 0); assert.equal(B.provMonth(b.ex[3], '2026-12'), 0); assert.equal(B.provMonth(b.ex[4], '2026-12'), 0);
  b.ex[4].mo = '2027-06'; assert.equal(B.provMonth(b.ex[4], '2027-01'), 0); b.ex[4].on = 1; assert.ok(B.provMonth(b.ex[4], '2027-01') > 0);   // différable : seulement si activé
  b.ex[1].pm = { '2026-12': 4250 }; assert.equal(B.provMonth(b.ex[1], '2027-01'), Math.ceil((17000 - 4250) / 3));              // le déjà provisionné réduit le reste
  const due = B.dash(b, '2027-03', '2027-03-02').rows.find(r => r.t == 'Cours Andréa'); assert.equal(due.tg, 17000); assert.equal(due.alloc, 17000 - 4250);
  b.ex[1].st = 'paid'; b.ex[1].pd = '2027-03-05'; const pm = B.dash(b, '2027-03', '2027-03-10').rows.find(r => r.t == 'Cours Andréa'); assert.equal(pm.spent, 17000); assert.ok(!B.dash(b, '2027-04', '2027-04-10').rows.some(r => r.t == 'Cours Andréa'));
  b.ex[2].mo = '2027-05'; assert.equal(B.provMonth(b.ex[2], '2027-01'), Math.ceil(10000 / 5)) }
// solde insuffisant : budget prévu supérieur aux revenus, signalé sans rien supprimer
{ const b = mkB(); b.rs[0].m = 40000; const d = B.dash(b, '2027-02', '2027-02-05'); assert.ok(d.deficit); assert.ok(d.dispo < 0);
  const bl = B.bilan(b, '2027-02', '2027-03-02'); assert.ok(bl.sug.some(s => s.k == 'deficit' && s.v == -d.dispo)) }
// fin de la charge TBM : seulement après confirmation (fin posée), historique conservé
{ const b = mkB(); assert.ok(B.dash(b, '2027-10', '2027-10-05').rows.some(r => r.t == 'TBM'));
  b.ch[1].fin = '2027-09'; assert.ok(B.dash(b, '2027-09', '2027-09-05').rows.some(r => r.t == 'TBM')); assert.ok(!B.dash(b, '2027-10', '2027-10-05').rows.some(r => r.t == 'TBM'));
  assert.equal(B.lisse(b.ch, '2027-09'), 52830 + 1040 + 5200); assert.equal(B.lisse(b.ch, '2027-10'), 52830 + 5200) }
// budget hebdomadaire : avance de janvier et enveloppes déduites du « quotidien »
{ const b = { c: { rev: 153000, epa: 0, rep: 1 }, ch: [], dp: [], wk: {}, ra: [{ id: 'r', mo: '2027-01', m: -25000 }] };
  assert.equal(B.budget('2026-12-14', b.c, b.ch, B.adjMap(b)), Math.round(153000 * 7 / 31)); assert.equal(B.budget('2027-01-11', b.c, b.ch, B.adjMap(b)), Math.round(128000 * 7 / 31));
  assert.equal(B.budget('2026-12-28', b.c, b.ch, B.adjMap(b)), Math.round(4 * 153000 / 31 + 3 * 128000 / 31));      // semaine à cheval sur le mois de l'avance
  const e = mkB(); assert.equal(B.state(e, '2027-01-11', '2027-01-11').b, Math.round((128000 - 52830 - 1040 - 5200 - B.plannedExtra(e, '2027-01')) * 7 / 31)); // enveloppes déduites
  assert.equal(B.state({ ...b, en: [] }, '2027-01-11', '2027-01-11').b, Math.round(128000 * 7 / 31)) }                // sans enveloppe : comportement inchangé
// contrôle de la répartition : jamais « vérifiée » si toutes les étapes ne sont pas cochées
{ const b = mkB(), m = '2027-01', d = () => B.dash(b, m, '2027-01-20'), st = () => B.ctStatus(b, m, d());
  assert.equal(st(), 'À préparer');
  b.ct[m] = { s: [1] }; assert.equal(st(), 'Virement en attente'); b.ct[m].s = [1, 1, 1]; assert.equal(st(), 'Virement reçu'); b.ct[m].s = [1, 1, 1, 1]; assert.equal(st(), 'Répartition effectuée');
  b.ct[m].s = [1, 1, 1, 1, 1, 1, 0]; assert.equal(st(), 'Répartition effectuée'); assert.notEqual(st(), 'Répartition vérifiée');
  b.ct[m].s = [1, 1, 1, 1, 1, 1, 1]; assert.equal(st(), 'Répartition vérifiée');
  b.ct[m].rcv = 29000; assert.equal(st(), 'Anomalie à corriger'); assert.deepEqual(B.ctDiffs(b, m, d()).map(x => x.diff), [-1400]);      // montant reçu ≠ prévu
  b.ct[m].acc = 1; assert.equal(st(), 'Répartition vérifiée'); b.ct[m].acc = 0; b.ct[m].rcv = 30400; assert.equal(st(), 'Répartition vérifiée');
  b.ct[m].al = { hyg: 1200 }; assert.equal(st(), 'Anomalie à corriger'); assert.equal(B.ctDiffs(b, m, d())[0].label, 'Hygiène et entretien'); b.ct[m].al = { hyg: 1500 };
  b.ct[m].epa = 4000; assert.equal(B.ctDiffs(b, m, d())[0].diff, -1000); b.ct[m].epa = 5000;
  b.ct[m].an = 1; assert.equal(st(), 'Anomalie à corriger'); b.ct[m].an = 0; b.ct[m].s = [1, 1, 1, 1, 1, 1, 1]; assert.equal(st(), 'Répartition vérifiée');
  assert.equal(B.CTL.length, 7) }
// bilan : dépassements et soldes inutilisés, uniquement en fin de mois pour les soldes
{ const b = mkB(); b.tx.push({ id: '1', en: 'hyg', d: '2027-01-12', m: 2000, ac: 'rv' }, { id: '2', en: 'just', d: '2027-01-12', m: 500, ac: 'rv' });
  const bl = B.bilan(b, '2027-01', '2027-02-02'); assert.deepEqual(bl.sug.filter(s => s.k == 'over').map(s => [s.t, s.v]), [['Hygiène et entretien', 500]]); assert.ok(bl.sug.some(s => s.k == 'under' && s.t == 'Justine' && s.v == 3100));
  assert.ok(!B.bilan(b, '2027-01', '2027-01-20').sug.some(s => s.k == 'under')) }
// épargne Revolut : solde, versements, retraits, intérêts estimés distincts des intérêts réellement crédités
{ const b = { sv: { b0: 100000, d0: '2026-12-31', rates: [{ id: 'x', d: '2026-12-31', r: 3.65 }] }, sm: [{ id: '1', d: '2027-01-16', ty: 'dep', m: 100000 }, { id: '2', d: '2027-01-20', ty: 'ret', m: 50000 }, { id: '3', d: '2027-02-01', ty: 'int', m: 250, g: 360 }] };
  assert.equal(B.svBalance(b, '2027-01-15'), 100000); assert.equal(B.svBalance(b, '2027-01-16'), 200000); assert.equal(B.svBalance(b, '2027-01-31'), 150000); assert.equal(B.svBalance(b, '2027-02-01'), 150250);
  assert.equal(B.estInterest(b, '2027-01-01', '2027-01-17'), 160);                  // 16 jours à 10 c/jour
  assert.ok(B.estInterest(b, '2027-01-01', '2027-01-31') > 160);
  const ri = B.realInterest(b, '2027-02'); assert.deepEqual([ri.net, ri.gross, ri.hasGross], [250, 360, true]); assert.equal(B.realInterest(b, '2027-01').n, 0);
  assert.equal(B.estInterest({ sv: { b0: 100000, d0: '2026-12-31', rates: [] }, sm: [] }, '2027-01-01', '2027-01-31'), 0);   // sans taux : aucune estimation inventée
  b.sv.rates.push({ id: 'y', d: '2027-01-10', r: 7.3 }); assert.equal(B.rateAt(b, '2027-01-09'), 3.65); assert.equal(B.rateAt(b, '2027-01-10'), 7.3);
  assert.equal(B.svSeries(b, '2027-02', 2, '2027-02-15').map(x => x.bal).join(), '150000,150250') }


// jour de prélèvement inconnu : jamais présumé prélevé, mais modifiable à la main
assert.ok(!B.paid({ j: 0 }, '2026-12', '2026-12-24')); assert.ok(!B.paid({}, '2026-11', '2026-12-24')); assert.ok(B.paid({ pt: { '2026-12': 1 } }, '2026-12', '2026-12-24'));
{ const b = mkB(); assert.ok(!B.dash(b, '2026-12', '2026-12-24').rows.find(r => r.t == 'Loyer').paid); assert.equal(B.dash(b, '2026-12', '2026-12-24').real.conf, 0) }
console.log('budget : tous les tests passent');
