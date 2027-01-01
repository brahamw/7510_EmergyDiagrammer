/* Accounting engine tests: node tests/test_accounting.js
 * The expected rows are the results of the Ellis House workbook (7510_26_Ellis_Setting.xlsx), E12 sej/yr. */
'use strict';
const assert = require('assert');
const E = require('../js/accounting_engine.js'), M = require('../js/accounting_models.js'), X = require('../js/accounting_export.js');
let failures = 0;
function check(name, fn) { try { fn(); console.log('  ok   ' + name); } catch (e) { failures++; console.log('  FAIL ' + name + '\n       ' + e.message); } }
function near(a, b, tol, what) { assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), what + ': ' + a + ' should be ' + b); }
const BASE = [["Sunlight", 6.695], ["Rain (chemical potential)", 59.922], ["Rain (geo potential)", 0.048], ["Wind (kinetic energy)", 62.693], ["Building Construction", 14386.007], ["Cars", 1365.348], ["Water", 864.033], ["Wastewater", 374.916], ["Food", 14570.228], ["Non-durable Supplies", 36662.583], ["Solid Waste", 3727.119], ["Fertilizer, P", 122.294], ["Fertilizer, N", 355.938], ["Natural Gas", 18043.437], ["Electricity", 14888.312], ["Oil, Heat", 0], ["Solar Thermal", 0], ["Photovoltaic Electricity", 0], ["Location (annual property tax)", 17763.3], ["Commuting, Car (fuel)", 4545.446], ["Commuting, Train (electricity)", 751.215], ["Household Labor, Homeowner", 62251.23], ["Federal Tax", 64987.783], ["State Tax", 7195.076], ["Household Income", 232099.225]];
const HIER = [["Sunlight", 6.695], ["Rain (chemical potential)", 59.922], ["Rain (geo potential)", 0.048], ["Wind (kinetic energy)", 62.693], ["Sitework (depreciated)", 2889.221], ["Water, Outdoor", 270.01], ["Fertilizer, P", 122.294], ["Fertilizer, N", 355.938], ["Labor, Homeowner", 6797.816], ["Location (annual property tax)", 17763.3], ["Commuting, Car (fuel)", 4545.446], ["Commuting, Train (electricity)", 751.215], ["Cars (depreciated)", 1365.348], ["Structure, Envelope, Partitions (deprec.)", 9399.354], ["Systems (prorated, deprec.)", 257.118], ["Labor, Homeowner", 4236.995], ["Heating", 12811.543], ["Cooling", 4109.533], ["Ventilation", 0], ["Illumination", 2624.231], ["Furniture, Fixt., Equip. (deprec.)", 1583.196], ["Systems (prorated, deprec.)", 257.118], ["Water", 65.413], ["Wastewater", 41.285], ["Water - Heating", 518.288], ["Food", 14570.228], ["Food - Refrigeration", 1731.702], ["Food - Cooking, Gas", 525.281], ["Food - Cooking, Elec.", 816.74], ["Solid Waste", 1863.559], ["Labor, Homeowner", 51216.419], ["Water", 375.154], ["Wastewater", 236.777], ["Water - Heating", 2972.45], ["Water", 153.456], ["Wastewater", 96.853], ["Water - Heating", 1215.875], ["Elec - Wet Cleaning", 1452.266], ["Non-durable Supplies", 36662.583], ["Solid Waste", 1863.559], ["Elec. - Electronics", 4153.841]];
const copy = o => JSON.parse(JSON.stringify(o));
const agree = r => near(r.Uhier, r.U, 1e-9, 'both tables');

console.log('Ellis House against the workbook');
const m = M.ellis(), r = E.compute(m);
// library UEVs are rounded to four figures, and rain is 23,460 there and 23,500 in the workbook, so rows agree within 0.2%
function rows(got, want) { assert.strictEqual(got.length, want.length); want.forEach((w, i) => { assert.strictEqual(got[i].item, w[0]); near(got[i].sej / 1e12, w[1], 2e-3, w[0]); }); }
check('Categories: same rows, order and values', () => rows(r.base.flatMap(c => c.rows), BASE));
check('Site, Shelter, Setting: same rows, order and values', () => rows(r.tiers.flatMap(t => t.sections.flatMap(s => s.rows)), HIER));
check('total 190,801 within 0.01%', () => near(r.U / 1e12, 190800.763, 1e-4, 'U'));
check('the two tables agree, nothing to check', () => { agree(r); assert.deepStrictEqual(r.warnings, []); });
check('empower density uses the site area', () => near(r.indices[0].value, r.U / 1265.99, 1e-9, 'density'));

console.log('The tables agree when inputs change');
check('all electric', () => { const c = copy(m), s = c.energy.sources; s[1].amount += s[0].amount; s[0].amount = 0; const q = E.compute(c); agree(q); near(q.base.find(b => b.id === 'power').total, 1.96538e11 * E.uevValue(c, 'electricity').value, 1e-5, 'power'); });
check('solar panels replace part of the grid', () => { const c = copy(m), s = c.energy.sources; s[1].amount -= 3e10; s[4].amount = 3e10; const q = E.compute(c); agree(q); assert.ok(q.none.total > 0); assert.strictEqual(q.warnings.length, 1);
  c.energy.uses.find(u => u.id === 'cooling').shares.pv = 1; const z = E.compute(c); agree(z); assert.strictEqual(z.none.rows.length, 0); });
check('a removed section leaves its inputs as "Not assigned"', () => { const c = copy(m); c.sections = c.sections.filter(s => s.id !== 'kitchen'); const q = E.compute(c); agree(q); near(q.U, r.U, 1e-9, 'U'); assert.ok(q.none.total > 0); });
check('each review item can be applied and taken back', () => m.review.forEach(v => { const c = copy(m); v.from.forEach(p => assert.deepStrictEqual(E.get(c, p[0]), p[1], v.id)); v.to.forEach(p => E.set(c, p[0], p[1])); const q = E.compute(c); agree(q); assert.strictEqual(q.warnings.length, 0); v.from.forEach(p => E.set(c, p[0], p[1])); near(E.compute(c).U, r.U, 1e-12, v.id); }));

console.log('UEVs and formulas');
check('units convert: sej/m3 to sej/L, sej/g to sej/kg', () => { assert.strictEqual(E.convert('sej/m3', 'sej/L'), 1e-3); assert.strictEqual(E.convert('sej/g', 'sej/kg'), 1e3); assert.strictEqual(E.convert('sej/J', 'sej/kg'), null); });
check('every library link works', () => Object.values(m.uevs).forEach(u => { if (u.lib) assert.ok(E.libValue(u) > 0, u.name); }));
check('a UEV no longer in the library uses the saved value', () => { const c = E.stamp(copy(m)); c.uevs.natGas.lib = 'gone'; near(E.compute(c).U, r.U, 1e-12, 'U'); });
check('a mix that refers to itself is an error, not a loop', () => { const c = copy(m); c.uevs.electricity.mix.push(['electricity', 0.1]); assert.ok(E.compute(c).warnings.length > 0); });
check('a wrong formula is reported and left out', () => { const c = copy(m); c.flows[5].formula = 'nope*2'; const q = E.compute(c); assert.ok(/nope/.test(q.warnings[0].text)); agree(q); });

console.log('Blank buildings');
Object.keys(M.TYPES).forEach(t => check(t + ': starts at zero with no warnings; placements exist', () => { const c = M.starter(t), q = E.compute(c); assert.strictEqual(q.U, 0); assert.deepStrictEqual(q.warnings, []);
  const ids = c.sections.map(s => s.id), ok = p => p.forEach(x => assert.ok(ids.includes(x[0]), x[0])); c.flows.forEach(f => f.place && ok(f.place)); c.flows.forEach(f => f.uses && f.uses.forEach(u => ok([[u.section]]))); c.energy.uses.forEach(u => u.place !== 'hotwater' && ok(u.place)); c.groups.forEach(g => ok(g.place)); }));
check('Excel export is a zip for Ellis and for a blank building', () => [m, M.starter('office')].forEach(c => { const b = X.workbook(c); assert.strictEqual(b[0], 0x50); assert.ok(b.length > 10000); }));

console.log(failures ? `\n${failures} test(s) FAILED` : '\nAll tests passed');
process.exit(failures ? 1 : 0);
