/*
 * Built-in example diagrams. Copyright (C) 2026, GNU GPL v3 or later.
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
               'at or above the threshold T (Fig. 8-1i). Try changing the quantity of Q below 4000, or k, and watch the flows, ' +
               'emergy and transformities change.',
        timeUnit: 'day',
        nodes: [
          { id: 'bd', type: 'boundary', shape: 'box', x: 430, y: 260, w: 560, h: 300, label: '' },
          { id: 'sun', type: 'source', icon: 'sun', x: 250, y: 40, w: 56, h: 56, label: 'Sun', amount: 1e6, unit: 'J', uev: 1, uevUnit: 'sej/J', uevRef: 'Odum, 1996', category: 'R', globalRenewable: true },
          { id: 'nut', type: 'source', icon: 'generic', x: 70, y: 260, w: 56, h: 56, label: 'Nutrients', amount: 50, unit: 'g', uev: 2.797e10, uevUnit: 'sej/g', uevRef: 'Campbell & Ohrt, 2009 (phosphorus)', category: 'N' },
          { id: 'x', type: 'interaction', x: 250, y: 260, w: 64, h: 30, label: '', fn: 'multiplier', equation: 'k*A*B', params: 'k = 4E-5' },
          { id: 'q', type: 'storage', x: 420, y: 250, w: 64, h: 64, label: 'Biomass', quantity: 5000, varName: 'Q' },
          { id: 'sw', type: 'switch', x: 580, y: 260, w: 44, h: 44, label: 'Harvest', fn: 'on-above', equation: 'if(Q >= T, h*A, 0)', params: 'T = 4000\nh = 1' },
          { id: 'y', type: 'export', x: 770, y: 260, w: 40, h: 28, label: 'Yield' },
          { id: 'hs', type: 'sink', x: 420, y: 440, w: 34, h: 28, label: '' }
        ],
        edges: [
          { id: 'a', from: 'sun', to: 'x', kind: 'energy', energy: 1e6, var: 'A' },
          { id: 'b', from: 'nut', to: 'x', kind: 'material', energy: 50, unit: 'g', var: 'B' },
          { id: 'p', from: 'x', to: 'q', kind: 'energy', energy: '', var: 'A' },
          { id: 'r', from: 'q', to: 'sw', kind: 'energy', energy: 1500, var: 'A' },
          { id: 'o', from: 'sw', to: 'y', kind: 'energy', energy: '' },
          { id: 'h1', from: 'x', to: 'hs', kind: 'energy', energy: '' },
          { id: 'h2', from: 'q', to: 'hs', kind: 'energy', energy: '=2000 - 1500' }
        ]
      }
    }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = examples;
  else root.EmergyExamples = examples;
})(typeof window !== 'undefined' ? window : this);
