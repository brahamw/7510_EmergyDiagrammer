/*
 * Built-in example diagrams. Copyright (c) 2026 William W. Braham. MIT License.
 * Kept as JavaScript (not .json) so the app also works when index.html is
 * opened straight from disk.
 */
(function (root) {
  'use strict';
  var examples = [
    {
      key: 'odum-fig-6-8',
      title: 'Odum (1996) Fig. 6.8 – track summing with splits and co-products',
      model: {
        format: 'emergy-diagram', version: 1,
        title: 'Odum (1996) Figure 6.8',
        notes: 'Example of evaluating emergy fluxes and transformities on a network by track-summing each input ' +
               '(Odum, Environmental Accounting, 1996, pp. 100-101). Energy flows are in J per unit time at steady state. ' +
               'Expected emergy (sej/time): A 28,250; B 18,500; C 27,500; D 30,000; E 15,000; export Y 7,500; export Z 30,000.\n' +
               'D: the 10 J export to Z is a co-product; the other 20 J splits equally to C and E. ' +
               'E: the 5 J flow back to B is a co-product; the other 2 J splits equally to C and Y. ' +
               'The UEVs here are Odum\'s illustrative values, not baseline-specific.',
        timeUnit: 'time',
        nodes: [
          { id: 'boundary', type: 'boundary', shape: 'box', x: 465, y: 330, w: 620, h: 420, label: 'Steady state' },
          { id: 'S', type: 'source', icon: 'generic', x: 70, y: 340, w: 56, h: 56, label: 'S', amount: 10000, unit: 'J', uev: 1, category: 'R', outputMode: 'split' },
          { id: 'F', type: 'source', icon: 'generic', x: 420, y: 60, w: 56, h: 56, label: 'F', amount: 200, unit: 'J', uev: 100, category: 'M' },
          { id: 'A', type: 'producer', x: 270, y: 300, w: 70, h: 40, label: 'A' },
          { id: 'B', type: 'producer', x: 270, y: 430, w: 70, h: 40, label: 'B' },
          { id: 'C', type: 'consumer', x: 420, y: 210, w: 56, h: 52, label: 'C' },
          { id: 'D', type: 'consumer', x: 460, y: 420, w: 56, h: 52, label: 'D', outputMode: 'custom' },
          { id: 'E', type: 'consumer', x: 640, y: 290, w: 56, h: 52, label: 'E', outputMode: 'custom' },
          { id: 'Y', type: 'export', x: 840, y: 250, w: 40, h: 30, label: 'Y' },
          { id: 'Z', type: 'export', x: 840, y: 470, w: 40, h: 30, label: 'Z' },
          { id: 'sink', type: 'sink', x: 465, y: 580, w: 40, h: 30, label: '' }
        ],
        edges: [
          { id: 'e1', from: 'S', to: 'A', kind: 'energy', energy: 3000 },
          { id: 'e2', from: 'S', to: 'B', kind: 'energy', energy: 7000 },
          { id: 'e3', from: 'F', to: 'C', kind: 'energy', energy: 200 },
          { id: 'e4', from: 'C', to: 'A', kind: 'energy', energy: 10, bend: { x: 330, y: 220 } },
          { id: 'e5', from: 'A', to: 'D', kind: 'energy', energy: 50 },
          { id: 'e6', from: 'B', to: 'D', kind: 'energy', energy: 100 },
          { id: 'e7', from: 'D', to: 'Z', kind: 'energy', energy: 10 },
          { id: 'e8', from: 'D', to: 'C', kind: 'energy', energy: 10, splitGroup: 'a', bend: { x: 470, y: 300 } },
          { id: 'e9', from: 'D', to: 'E', kind: 'energy', energy: 10, splitGroup: 'a' },
          { id: 'e10', from: 'E', to: 'B', kind: 'energy', energy: 5, bend: { x: 520, y: 520 } },
          { id: 'e11', from: 'E', to: 'C', kind: 'energy', energy: 1, splitGroup: 'a', bend: { x: 560, y: 150 } },
          { id: 'e12', from: 'E', to: 'Y', kind: 'energy', energy: 1, splitGroup: 'a' },
          { id: 'h1', from: 'A', to: 'sink', kind: 'energy' },
          { id: 'h2', from: 'B', to: 'sink', kind: 'energy' },
          { id: 'h3', from: 'C', to: 'sink', kind: 'energy' },
          { id: 'h4', from: 'D', to: 'sink', kind: 'energy' },
          { id: 'h5', from: 'E', to: 'sink', kind: 'energy' }
        ]
      }
    }
    ,
    {
      key: 'interaction-switch',
      title: 'Interaction and switch – production with a harvest threshold',
      model: {
        format: 'emergy-diagram', version: 1,
        title: 'Interaction and switch',
        notes: 'Illustrative numbers (per m2 per day). Sunlight (A) and nutrients (B) interact in a multiplier, J = k*A*B ' +
               '(Odum, Systems Ecology, Fig. 8-1e), building a stock of biomass Q. A switch harvests the stock only while Q is ' +
               'at or above the threshold T (Fig. 8-1i). The dotted control line shows the switch reading Q (its input A); ' +
               'it draws no energy and carries no emergy. Try changing the quantity of Q below 4000, or k, and watch the flows, ' +
               'emergy and transformities change. With Q = 1000, the Simulation tab shows the stock growing until harvest begins.',
        timeUnit: 'day', params: 'T = 4000',
        nodes: [
          { id: 'bd', type: 'boundary', shape: 'box', x: 430, y: 260, w: 560, h: 300, label: '' },
          { id: 'sun', type: 'source', icon: 'sun', x: 250, y: 40, w: 56, h: 56, label: 'Sun', amount: 1e6, unit: 'J', uev: 1, uevUnit: 'sej/J', uevRef: 'Odum, 1996', category: 'R', globalRenewable: true },
          { id: 'nut', type: 'source', icon: 'generic', x: 70, y: 260, w: 56, h: 56, label: 'Nutrients', amount: 50, unit: 'g', uev: 2.797e10, uevUnit: 'sej/g', uevRef: 'Campbell & Ohrt, 2009 (phosphorus)', category: 'N' },
          { id: 'x', type: 'interaction', x: 250, y: 260, w: 64, h: 30, label: '', fn: 'multiplier', equation: 'k*A*B', params: 'k = 4E-5' },
          { id: 'q', type: 'storage', x: 420, y: 250, w: 64, h: 64, label: 'Biomass', quantity: 5000, varName: 'Q' },
          { id: 'sw', type: 'switch', x: 580, y: 260, w: 44, h: 44, label: 'Harvest', fn: 'on-above', equation: 'if(A >= T, k*B, 0)', params: 'k = 1' },
          { id: 'y', type: 'export', x: 770, y: 260, w: 40, h: 28, label: 'Yield' },
          { id: 'hs', type: 'sink', x: 420, y: 440, w: 34, h: 28, label: '' }
        ],
        edges: [
          { id: 'a', from: 'sun', to: 'x', kind: 'energy', energy: 1e6, var: 'A' },
          { id: 'b', from: 'nut', to: 'x', kind: 'material', energy: 50, unit: 'g', var: 'B' },
          { id: 'p', from: 'x', to: 'q', kind: 'energy', energy: '', var: 'A' },
          { id: 'r', from: 'q', to: 'sw', kind: 'energy', energy: '=if(Q >= T, 0.3*Q, 0)', var: 'B' },
          { id: 'c', from: 'q', to: 'sw', kind: 'control', energy: '', var: 'A', label: 'Q', bend: { x: 525, y: 185 } },
          { id: 'o', from: 'sw', to: 'y', kind: 'energy', energy: '' },
          { id: 'h1', from: 'x', to: 'hs', kind: 'energy', energy: '' },
          { id: 'h2', from: 'q', to: 'hs', kind: 'energy', energy: '=0.1*Q' }
        ]
      }
    },
    {
      key: 'cistern',
      title: 'Rainwater cistern – split pathway, time units and a storage over time',
      model: {
        format: 'emergy-diagram', version: 1,
        title: 'Rainwater cistern',
        notes: 'Illustrative numbers. Rain on a roof is entered per year (365 m3/yr) and the diagram works per day (1 m3/day). ' +
               'The pathway splits: 80% goes to the cistern and the rest runs off (Odum, Systems Ecology, Fig. 8-6). ' +
               'Use and leakage depend on the quantity stored, so the cistern fills until outflow equals inflow, at 0.8/0.1 = 8 m3. ' +
               'Open the Simulation tab to see it, then choose "Use final quantities" to evaluate emergy at steady state. ' +
               'UEV of rain: 1.16E11 sej/m3 = 23,460 sej/J (chemical potential) x 4.94E6 J/m3.',
        timeUnit: 'day', sim: { duration: 60 },
        nodes: [
          { id: 'bd', type: 'boundary', shape: 'box', x: 440, y: 230, w: 540, h: 330, label: 'Roof and cistern' },
          { id: 'rain', type: 'source', icon: 'rain', x: 80, y: 200, w: 56, h: 56, label: 'Rain', amount: 365, timeUnit: 'yr', unit: 'm3', uev: 1.16e+11, uevUnit: 'sej/m3', uevRef: 'Odum 1996, Campbell 2003a, Campbell 2009 (rain, chemical), x 4.94E6 J/m3', category: 'R', globalRenewable: true },
          { id: 'j', type: 'junction', x: 280, y: 200, w: 9, h: 9, label: '' },
          { id: 'q', type: 'storage', x: 440, y: 200, w: 76, h: 76, label: 'Cistern', quantity: 2, varName: 'Q' },
          { id: 'use', type: 'export', x: 790, y: 200, w: 40, h: 28, label: 'Water use' },
          { id: 'run', type: 'export', x: 790, y: 330, w: 40, h: 28, label: 'Runoff' },
          { id: 'hs', type: 'sink', x: 440, y: 440, w: 34, h: 28, label: 'Leakage' }
        ],
        edges: [
          { id: 'a', from: 'rain', to: 'j', kind: 'material', energy: '' },
          { id: 'b', from: 'j', to: 'q', kind: 'material', energy: '80%' },
          { id: 'c', from: 'j', to: 'run', kind: 'material', energy: '', bend: { x: 470, y: 325 } },
          { id: 'd', from: 'q', to: 'use', kind: 'material', energy: '=0.08*Q' },
          { id: 'e', from: 'q', to: 'hs', kind: 'material', energy: '=0.02*Q' }
        ]
      }
    }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = examples;
  else root.EmergyExamples = examples;
})(typeof window !== 'undefined' ? window : this);
