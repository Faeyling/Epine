// Lancer : node budget.test.js
const assert = require('assert'), B = require('./budget.js');
assert.equal(B.monday('2026-12-20'), '2026-12-14');
assert.equal(B.addD('2026-12-31', 1), '2027-01-01');
assert.equal(B.shiftM('2026-12', 1), '2027-01');
assert.equal(B.paid({ j: 5 }, '2026-12', '2026-12-05'), true);
assert.equal(B.paid({ j: 31 }, '2027-02', '2027-02-28'), true);
assert.equal(B.paid({ j: 5 }, '2027-01', '2026-12-27'), false);
assert.equal(B.paid({ j: 0 }, '2026-12', '2027-01-05'), false);
assert.equal(B.paid({ j: 5, pt: { '2026-12': 0 } }, '2026-12', '2026-12-27'), false);
console.log('budget : tous les tests passent');
