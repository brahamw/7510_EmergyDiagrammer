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
m = mk(); m.edges[0].energy = ''; m.nodes[0].amount = ''; rr = E.compute(m);
check('missing input is reported, not guessed', () => assert.ok(rr.warnings.some(w => /needs a value for A/.test(w)), rr.warnings.join('|')));
m = mk(); m.edges[2].energy = 1000; rr = E.compute(m);
check('entered flow that disagrees with the equation is flagged', () => assert.ok(rr.warnings.some(w => /equation gives J/.test(w)), rr.warnings.join('|')));
m = mk(); m.nodes[2].equation = 'kAB'; rr = E.compute(m);
check('equation typo is reported with a suggestion', () => assert.ok(rr.warnings.some(w => /did you mean k\*A\*B/.test(w)), rr.warnings.join('|')));
m = mk(); delete m.edges[0].var; delete m.edges[1].var; rr = E.compute(m);
check('default input names A, B in drawing order', () => near(rr.flows.edges.p, 2000, 'p'));

console.log('Sources and their pathways');
const src = (amount, flows, extra) => ({
  timeUnit: 'yr',
  nodes: [Object.assign({ id: 's', type: 'source', amount, uev: 2, unit: 'J' }, extra)].concat(flows.map((f, i) => ({ id: 'p' + i, type: 'process' }))),
  edges: flows.map((f, i) => ({ id: 'e' + i, from: 's', to: 'p' + i, energy: f }))
});
let q = E.compute(src(100, ['']));
check('a blank pathway takes the source amount', () => { near(q.flows.edges.e0, 100, 'e0'); near(q.edges.e0.transformity, 2, 'tr'); });
q = E.compute(src(100, [30, '', '20%']));
check('one blank branch takes the remainder, % is a share', () => { near(q.flows.edges.e1, 50, 'e1'); near(q.edges.e2.empower, 40, 'e2'); assert.deepStrictEqual(q.warnings, []); });
q = E.compute(src('', [30, 20]));
check('a blank amount is the sum of the pathways', () => near(q.sourceInfo.s.emergy, 100, 's'));
q = E.compute(src(100, [30, 20]));
check('disagreement is flagged', () => assert.ok(q.warnings.some(w => /supplies 100/.test(w)), q.warnings.join('|')));
q = E.compute(src(100, ['', ''], { outputMode: 'coproduct' }));
check('blank co-products of a source are not guessed', () => assert.ok(isNaN(q.flows.edges.e0)));

console.log('Time units');
let tu = src(5, [''], { timeUnit: 's' });
q = E.compute(tu);
check('5 J/s = 5 x 31,536,000 J/yr', () => { near(q.flows.edges.e0, 5 * 31536000, 'e0'); near(q.sourceInfo.s.emergy, 10 * 31536000, 'em'); });
tu = src(365, [1, '=J/365*0 + 100'], {}); tu.edges[0].timeUnit = 'day';
q = E.compute(tu);
check('pathway in J/day, formulas in the diagram unit', () => { near(q.flows.edges.e0, 365, 'e0'); near(q.flows.edges.e1, 100, 'e1'); });
tu = src(1, [1]); tu.edges[0].timeUnit = 'hr'; tu.timeUnit = 'day';
check('hour to day', () => near(E.compute(tu).flows.edges.e0, 24, 'e0'));
tu.timeUnit = 'time';
check('generic time is not converted, with a note', () => { const z = E.compute(tu); near(z.flows.edges.e0, 1, 'e0'); assert.ok(z.warnings.some(w => /generic/.test(w))); });
check('typed units', () => {
  assert.deepStrictEqual(E.splitUnit('J/s'), { unit: 'J', timeUnit: 's' });
  assert.deepStrictEqual(E.splitUnit('kWh/yr'), { unit: 'kWh', timeUnit: 'yr' });
  assert.strictEqual(E.splitUnit('J'), null); assert.strictEqual(E.splitUnit('g/m2'), null);
});

console.log('Splits (Odum 1983, Figs. 8-1a, 8-6a, 8-6b)');
const sp = (a, b, inflow) => ({
  nodes: [{ id: 's', type: 'source', amount: 1000, uev: 3 }, { id: 'p', type: 'process', equation: 'A/10' }, { id: 'j', type: 'junction' },
          { id: 'x', type: 'process' }, { id: 'y', type: 'process' }],
  edges: [{ id: 'i', from: 's', to: 'p' }, { id: 'in', from: 'p', to: 'j', energy: inflow }, { id: 'a', from: 'j', to: 'x', energy: a }, { id: 'b', from: 'j', to: 'y', energy: b }]
});
q = E.compute(sp(30, '', ''));
check('8-6a: J3 = J1 - J2', () => { near(q.flows.edges.b, 70, 'b'); near(q.edges.a.empower, 900, 'a'); near(q.edges.b.empower, 2100, 'b'); });
check('a split leaves the transformity unchanged', () => { near(q.edges.a.transformity, 30, 'a'); near(q.edges.b.transformity, 30, 'b'); near(q.edges.in.transformity, 30, 'in'); });
q = E.compute(sp('25%', '', ''));
check('8-6b: branch = k J0', () => { near(q.flows.edges.a, 25, 'a'); near(q.flows.edges.b, 75, 'b'); assert.deepStrictEqual(q.warnings, []); });
check('J0 in a formula', () => near(E.compute(sp('=0.4*J0', '', '')).flows.edges.b, 60, 'b'));
check('branches larger than the inflow are flagged', () => assert.ok(E.compute(sp(80, 70, '')).warnings.some(w => /more than the 100/.test(w))));
check('two blank branches are flagged', () => assert.ok(E.compute(sp('', '', '')).warnings.some(w => /2 blank branches/.test(w))));
q = sp(30, 50, ''); delete q.nodes[1].equation;
check('known branches set a blank inflow', () => near(E.compute(q).flows.edges.in, 80, 'in'));
q = E.compute({ nodes: [{ id: 's', type: 'source', amount: 10, uev: 1 }, { id: 't', type: 'source', amount: 5, uev: 4 }, { id: 'j', type: 'junction' }, { id: 'x', type: 'process' }],
  edges: [{ id: 'a', from: 's', to: 'j' }, { id: 'b', from: 't', to: 'j' }, { id: 'c', from: 'j', to: 'x' }] });
check('8-1a: merging flows add', () => { near(q.flows.edges.c, 15, 'c'); near(q.edges.c.empower, 30, 'c'); });

console.log('Storages over time');
const tank = (J, k, Q0) => ({ timeUnit: 'day', params: 'k = ' + k,
  nodes: [{ id: 's', type: 'source', amount: J, uev: 1 }, { id: 'q', type: 'storage', quantity: Q0, label: 'Tank' }, { id: 'x', type: 'export' }],
  edges: [{ id: 'a', from: 's', to: 'q' }, { id: 'b', from: 'q', to: 'x', energy: '=k*Q' }] });
let bal = tank(10, 0.1, 40), sb = E.storageBalances(bal, E.compute(bal).flows.edges)[0];
check('balance: in, out, net, turnover', () => { near(sb.inflow, 10, 'in'); near(sb.outflow, 4, 'out'); near(sb.net, 6, 'net'); near(sb.turnover, 10, 'turnover'); });
check('not at steady state is noted', () => assert.ok(E.compute(bal).warnings.some(w => /not at steady state/.test(w))));
let sim = E.simulate(bal, { duration: 30 });
check('dQ/dt = J - kQ follows the exact solution', () => sim.t.forEach((t, i) => near(sim.series[0].values[i], 100 - 60 * Math.exp(-0.1 * t), 't=' + t)));
check('no notes for a clean run', () => assert.deepStrictEqual(sim.notes, []));
bal = tank(10, 0.1, 40); bal.edges[1].energy = 15; sim = E.simulate(bal, { duration: 20 });
check('a fixed outflow empties the tank and stops at 0', () => { near(sim.series[0].values.slice(-1)[0], 0, 'Q'); assert.ok(sim.notes.some(w => /ran empty at 8/.test(w)), sim.notes.join('|')); });
sim = E.simulate(tank(10, 5, 1), { duration: 100, dt: 1 });
check('a step that is too large is reported', () => assert.ok(sim.notes.some(w => /smaller/.test(w)), sim.notes.join('|')));
sim = E.simulate({ timeUnit: 'day', nodes: [{ id: 'q', type: 'storage', quantity: 100, label: 'a' }, { id: 'r', type: 'storage', quantity: 0, label: 'b' }],
  edges: [{ id: 'e', from: 'q', to: 'r', energy: '=0.05*Q' }] }, { duration: 50 });
check('transfer between storages conserves the total', () => sim.t.forEach((t, i) => near(sim.series[0].values[i] + sim.series[1].values[i], 100, 'sum')));
{ const t0 = process.hrtime.bigint(); E.simulate(examples[1].model, { duration: 100 }); console.log('       400-step run: ' + Number(process.hrtime.bigint() - t0) / 1e6 + ' ms'); }

console.log('Control lines');
const ctl = Q0 => { const c = JSON.parse(JSON.stringify(examples[1].model)); c.nodes.find(n => n.id === 'q').quantity = Q0; return c; };
q = E.compute(ctl(5000));
check('the switch reads Q and passes the flow', () => { near(q.flows.edges.c, 5000, 'c'); near(q.flows.edges.o, 1500, 'o'); assert.deepStrictEqual(q.warnings, []); });
check('no emergy on the control, all of it on the flow', () => { near(q.edges.c.empower, 0, 'c'); near(q.edges.r.empower, q.nodes.q.empower, 'r'); near(q.nodes.sw.empower, q.nodes.q.empower, 'sw'); });
check('the control draws nothing from the storage', () => near(E.storageBalances(ctl(5000), q.flows.edges)[0].outflow, 2000, 'out'));
check('below the threshold the switch is off', () => near(E.compute(ctl(3000)).flows.edges.o, 0, 'o'));
check('the control follows Q during a simulation', () => near(E.simulate(ctl(1000), { duration: 100 }).series[0].values.slice(-1)[0], 5000, 'Q'));
{ // control alone decides the switch, with an unchanging flow
  const c = ctl(5000); c.edges.find(e => e.id === 'r').energy = 1500; c.edges.find(e => e.id === 'c').energy = 77;
  check('a number left on a control line does not replace Q', () => near(E.compute(c).flows.edges.c, 5000, 'c'));
}
q = sp(30, '', ''); q.nodes.push({ id: 'w', type: 'interaction', equation: '2*A' }, { id: 'o', type: 'export' });
q.edges.push({ id: 'k', from: 'j', to: 'w', kind: 'control', var: 'A' }, { id: 'wo', from: 'w', to: 'o' });
q = E.compute(q);
check('8-6e: a control from a split reads J0 without drawing from it', () => { near(q.flows.edges.k, 100, 'k'); near(q.flows.edges.wo, 200, 'wo'); near(q.flows.edges.b, 70, 'b'); near(q.edges.b.empower, 2100, 'b'); });

console.log('Classic minimodels, against the Excel versions (H.T. & E.C. Odum 2000)');
const ex = k => examples.find(x => x.key === k).model;
const peak = v => { const m = Math.max(...v); return [m, v.indexOf(m)]; };
const get = (s, id) => s.series.find(x => x.id === id).values;
{ // PREYPRED.xls: plain Euler, 1000 steps of 0.05; every row matches
  const s = E.simulate(ex('preypred'), { duration: 50, dt: 0.05, method: 'euler' }), H = get(s, 'hq'), C = get(s, 'cq');
  check('PREYPRED: first steps', () => { near(H[1], 10.225, 'H1'); near(C[1], 4.975, 'C1'); });
  check('PREYPRED: prey peak 48.939 at step 849', () => { assert.ok(Math.abs(peak(H)[0] - 48.939) < 1e-3); assert.strictEqual(peak(H)[1], 849); });
  check('PREYPRED: last row H = 3.01623, C = 5.50371', () => { assert.ok(Math.abs(H[1000] - 3.01623) < 1e-5); assert.ok(Math.abs(C[1000] - 5.50371) < 1e-5); });
  check('Euler error is reported', () => assert.ok(s.notes.some(w => /Runge/.test(w))));
  const rk = E.simulate(ex('preypred'), { duration: 50, dt: 0.05 }), h = get(rk, 'hq'), c = get(rk, 'cq');
  // Lotka-Volterra conserves V = k4 H - k5 ln H + k3 C - (k1 E - k2) ln C
  const V = i => 0.02 * h[i] - 0.3 * Math.log(h[i]) + 0.1 * c[i] - 0.95 * Math.log(c[i]);
  check('PREYPRED: Runge-Kutta keeps the cycle closed', () => assert.ok(Math.abs(V(1000) - V(0)) < 1e-6));
}
{ // The other sheets hold Q for the first step (and RENEW, 2SOURCE use R from the step before), so they run about one step late
  const s = E.simulate(ex('nonrenew'), { duration: 357, dt: 1, method: 'euler' });
  check('NONRENEW: sheet peak 81.336, last N 0.6843', () => { assert.ok(Math.abs(peak(get(s, 'q'))[0] / 81.336 - 1) < 0.001); assert.ok(Math.abs(get(s, 'n')[357] - 0.6843) < 0.001); });
  const w = E.simulate(ex('renew'), { duration: 357, dt: 1, method: 'euler' });
  check('RENEW: sheet end 83.327', () => assert.ok(Math.abs(get(w, 'q')[357] / 83.327 - 1) < 0.0002));
  check('RENEW: R = J/(1 + k0 Q) varies and ends near 3.75', () => { assert.deepStrictEqual(w.variables.map(v => v.label), ['R']); assert.ok(Math.abs(w.variables[0].values[357] - 3.75) < 0.001); });
  check('RENEW: steady state, Q = (J (k1-k2)/k3 - 1)/k0', () => near(get(E.simulate(ex('renew'), { duration: 3000, dt: 1 }), 'q').slice(-1)[0], (35 * 0.008 / 0.03 - 1) / 0.1, 'Q'));
  const t2 = E.simulate(ex('two-source'), { duration: 357, dt: 1, method: 'euler' });
  check('2SOURCE: sheet end Q = 40.0015', () => assert.ok(Math.abs(get(t2, 'q')[357] - 40.0015) < 0.001));
}
{ const c = E.compute(ex('preypred'));
  check('constant-force source: emergy from the flow drawn, not the force', () => { near(c.sourceInfo.e.emergy, 10, 'e'); near(c.flows.edges.a, 10, 'a'); }); }

console.log('Matrix method');
{ const M = E.matrix(fig, r);
  check('Fig. 6.8 as marked has no matrix solution', () => assert.strictEqual(M.marked.ok, false));
  check('Fig. 6.8, all splits: outputs add up to the inputs', () => near(M.splits.nodes.Y + M.splits.nodes.Z, 30000, 'Y+Z'));
  check('Fig. 6.8, all splits: each equation balances', () => near(M.splits.nodes.D, M.splits.nodes.A + M.splits.nodes.B, 'D')); }
for (const k of ['interaction-switch', 'cistern']) check('no feedback or recombination (' + k + '): matrix = track summing', () => {
  const c = E.compute(ex(k)), M = E.matrix(ex(k), c);
  Object.keys(M.marked.nodes).forEach(id => { near(M.marked.nodes[id], c.nodes[id].empower, id); near(M.splits.nodes[id], c.nodes[id].empower, id); }); });
{ const g = { nodes: [{ id: 's', type: 'source', amount: 100, uev: 1 }, { id: 'p', type: 'process' }, { id: 'r', type: 'process' }, { id: 'y', type: 'export' }],
    edges: [{ id: 'a', from: 's', to: 'p', energy: 100 }, { id: 'b', from: 'p', to: 'y', energy: 80 }, { id: 'c', from: 'p', to: 'r', energy: 20 }, { id: 'd', from: 'r', to: 'p', energy: 20 }] };
  const c = E.compute(g), M = E.matrix(g, c).marked;
  check('recycling 20%: matrix 125 through, 100 out; tracks 100 through, 80 out', () => { near(M.nodes.p, 125, 'p'); near(M.nodes.y, 100, 'y'); near(M.returned.p, 0.2, 'back'); near(c.nodes.p.empower, 100, 'tp'); near(c.nodes.y.empower, 80, 'ty'); }); }
{ co.nodes[1].outputMode = 'coproduct'; const M = E.matrix(co, E.compute(co));
  check('recombined co-products count twice in the matrix', () => { near(M.marked.nodes.q, 200, 'q'); near(M.splits.nodes.q, 100, 'q'); }); }
{ const M = E.matrix(ev, evr); check('sun and rain: only the larger counts, as in track summing', () => near(M.marked.nodes.p, U, 'p')); }

console.log(failures ? `\n${failures} test(s) FAILED` : '\nAll tests passed');
process.exit(failures ? 1 : 0);
