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
console.log('budget : tous les tests passent');
