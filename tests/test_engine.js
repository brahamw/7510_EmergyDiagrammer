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


console.log('Expressions');
const X = require('../js/expr.js');
const evx = (src, vars) => X.evaluate(X.parse(src), n => vars[n]);
check('precedence and powers', () => near(evx('2+3*4^2', {}), 50, 'v'));
check('implicit multiplication', () => near(evx('2k(A+B)', { k: 3, A: 1, B: 2 }), 18, 'v'));
check('Odum forms', () => {
  near(evx('B*exp(-k*A)', { A: 2, B: 10, k: 0.5 }), 10 * Math.exp(-1), 'exp');
  near(evx('k1*B*(1-k2*A)', { A: 2, B: 10, k1: 1, k2: 0.1 }), 8, 'drag');
  near(evx('Vmax*C/(K+C)', { Vmax: 10, C: 5, K: 5 }), 5, 'monod');
  near(evx('if(A>=T, k*B, 0)', { A: 3, T: 2, k: 2, B: 4 }), 8, 'switch on');
  near(evx('if(A>=T, k*B, 0)', { A: 1, T: 2, k: 2, B: 4 }), 0, 'switch off');
});
check('helpful unknown-name message', () => {
  try { evx('kAB', { k: 1, A: 1, B: 1 }); assert.fail('no error'); }
  catch (e) { assert.ok(/k\*A\*B/.test(e.message), e.message); }
});
check('scientific notation', () => near(evx('3.6E12*2e-3', {}), 7.2e9, 'v'));

console.log('Interaction and switch equations');
const mk = () => ({
  params: 'kg = 1',
  nodes: [
    { id: 'sun', type: 'source', amount: 1e6, uev: 1, category: 'R' },
    { id: 'nut', type: 'source', amount: 50, uev: 1e9, unit: 'g', category: 'N' },
    { id: 'x', type: 'interaction', equation: 'k*A*B', params: 'k = 4E-5' },
    { id: 'q', type: 'storage', quantity: 5000, varName: 'Q' },
    { id: 'sw', type: 'switch', equation: 'if(Q >= T, h*A, 0)', params: 'T = 4000; h = 1' },
    { id: 'out', type: 'export' },
    { id: 'hs', type: 'sink' }
  ],
  edges: [
    { id: 'a', from: 'sun', to: 'x', var: 'A', energy: 1e6 },
    { id: 'b', from: 'nut', to: 'x', var: 'B', energy: 50 },
    { id: 'p', from: 'x', to: 'q', energy: '' },
    { id: 'h', from: 'x', to: 'hs', energy: '' },
    { id: 'r', from: 'q', to: 'sw', energy: 1500 },
    { id: 'y', from: 'sw', to: 'out', energy: '' },
    { id: 'z', from: 'q', to: 'hs', energy: '=0.25*2000' }
  ]
});
let m = mk(), rr = E.compute(m);
check('multiplier output J = k*A*B fills the blank output', () => near(rr.flows.edges.p, 2000, 'p'));
check('heat sink stays blank', () => assert.ok(isNaN(rr.flows.edges.h)));
check('formula pathway', () => near(rr.flows.edges.z, 500, 'z'));
check('switch on (Q >= T) passes flow', () => near(rr.flows.edges.y, 1500, 'y'));
check('interaction output carries both inputs\' emergy', () => near(rr.edges.p.empower, 1e6 + 5e10, 'p'));
check('transformity of interaction output', () => near(rr.edges.p.transformity, (1e6 + 5e10) / 2000, 'tr'));
check('no warnings for a complete model', () => assert.deepStrictEqual(rr.warnings, []));
m.nodes[3].quantity = 3000; rr = E.compute(m);
check('switch off (Q < T): zero flow, no emergy downstream', () => { near(rr.flows.edges.y, 0, 'y'); near(rr.nodes.out.empower, 0, 'out'); });
m = mk(); m.edges[0].energy = ''; rr = E.compute(m);
check('missing input is reported, not guessed', () => assert.ok(rr.warnings.some(w => /needs a value for A/.test(w)), rr.warnings.join('|')));
m = mk(); m.edges[2].energy = 1000; rr = E.compute(m);
check('entered flow that disagrees with the equation is flagged', () => assert.ok(rr.warnings.some(w => /equation gives J/.test(w)), rr.warnings.join('|')));
m = mk(); m.nodes[2].equation = 'kAB'; rr = E.compute(m);
check('equation typo is reported with a suggestion', () => assert.ok(rr.warnings.some(w => /did you mean k\*A\*B/.test(w)), rr.warnings.join('|')));
m = mk(); delete m.edges[0].var; delete m.edges[1].var; rr = E.compute(m);
check('default input names A, B in drawing order', () => near(rr.flows.edges.p, 2000, 'p'));

console.log(failures ? `\n${failures} test(s) FAILED` : '\nAll tests passed');
process.exit(failures ? 1 : 0);
