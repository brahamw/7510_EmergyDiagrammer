// Run with:  node tests/test_engine.js
'use strict';
const assert = require('assert');
const E = require('../js/engine.js');
const examples = require('../js/examples.js');

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ok   ' + name); }
  catch (err) { failures++; console.log('  FAIL ' + name + '\n       ' + err.message); }
}
function near(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected)),
    `${label}: expected ${expected}, got ${actual}`);
}

console.log('Odum (1996) Figure 6.8, pp. 100-101');
const fig = examples.find(x => x.key === 'odum-fig-6-8').model;
const r = E.compute(fig);

// Node empower, from the figure legend on p. 101
const nodeExpected = { S: 10000, F: 20000, A: 28250, B: 18500, C: 27500, D: 30000, E: 15000, Y: 7500, Z: 30000 };
for (const [id, v] of Object.entries(nodeExpected)) check(`emergy to ${id} = ${v}`, () => near(r.nodes[id].empower, v, id));

// Pathway empower, Fig. 6.8b
const edgeExpected = { e1: 3000, e2: 7000, e3: 20000, e4: 27500, e5: 28250, e6: 18500, e7: 30000,
                       e8: 15000, e9: 15000, e10: 15000, e11: 7500, e12: 7500, h1: 0 };
for (const [id, v] of Object.entries(edgeExpected)) check(`pathway ${id} empower = ${v}`, () => near(r.edges[id].empower, v, id));

// Transformities, Fig. 6.8c
const trExpected = { e3: 100, e4: 2750, e5: 565, e6: 185, e7: 3000, e8: 1500, e10: 3000, e11: 7500, e12: 7500 };
for (const [id, v] of Object.entries(trExpected)) check(`pathway ${id} transformity = ${v}`, () => near(r.edges[id].transformity, v, id));

// Contributions by source to A (legend: 3000 + 3500 + 1750 from S, 20000 from F)
check('A: 8,250 from S and 20,000 from F', () => { near(r.nodes.A.bySource.S, 8250, 'S'); near(r.nodes.A.bySource.F, 20000, 'F'); });
check('no warnings', () => assert.deepStrictEqual(r.warnings, []));

console.log('Co-product recombination is not double counted');
const co = {
  nodes: [
    { id: 's', type: 'source', amount: 100, uev: 1 },
    { id: 'p', type: 'process', outputMode: 'coproduct' },
    { id: 'q', type: 'process' }
  ],
  edges: [
    { id: 'a', from: 's', to: 'p', energy: 100 },
    { id: 'b', from: 'p', to: 'q', energy: 10 },
    { id: 'c', from: 'p', to: 'q', energy: 20 }
  ]
};
const rc = E.compute(co);
check('co-products meeting again count once', () => near(rc.nodes.q.empower, 100, 'q'));
check('each co-product pathway carries full emergy', () => { near(rc.edges.b.empower, 100, 'b'); near(rc.edges.c.empower, 100, 'c'); });
co.nodes[1].outputMode = 'split';
const rs = E.compute(co);
check('splits meeting again add back to the whole', () => { near(rs.nodes.q.empower, 100, 'q'); near(rs.edges.b.empower, 100 / 3, 'b'); });

console.log('Global renewable co-products and indices');
const ev = {
  nodes: [
    { id: 'sun', type: 'source', amount: 1e12, uev: 1, category: 'R', globalRenewable: true },
    { id: 'rain', type: 'source', amount: 1e8, uev: 23456, category: 'R', globalRenewable: true },
    { id: 'fuel', type: 'source', amount: 1e7, uev: 1e5, category: 'M' },
    { id: 'lab', type: 'source', amount: 1e4, uev: 2e8, category: 'S', renewableFraction: 0.1 },
    { id: 'p', type: 'producer' },
    { id: 'y', type: 'export' }
  ],
  edges: [
    { id: '1', from: 'sun', to: 'p' }, { id: '2', from: 'rain', to: 'p' },
    { id: '3', from: 'fuel', to: 'p' }, { id: '4', from: 'lab', to: 'p' },
    { id: '5', from: 'p', to: 'y', energy: 1e9 }
  ]
};
const evr = E.compute(ev);
const t = E.evaluate(ev, evr);
const U = 2.3456e12 + 1e12 + 2e12;
check('sun not added to rain (largest counted)', () => near(t.totals.U, U, 'U'));
check('track summing agrees with table total', () => near(evr.nodes.p.empower, U, 'p'));
check('EYR = U/F', () => near(t.totals.EYR, U / 3e12, 'EYR'));
check('ELR = (U-R)/R', () => { const R = 2.3456e12 + 0.2e12; near(t.totals.ELR, (U - R) / R, 'ELR'); });
check('output transformity', () => near(t.exports[0].transformity, U / 1e9, 'Tr'));

console.log(failures ? `\n${failures} test(s) FAILED` : '\nAll tests passed');
process.exit(failures ? 1 : 0);
