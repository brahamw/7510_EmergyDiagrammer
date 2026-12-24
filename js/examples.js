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
    },
    {
      key: 'renew', group: 'Simulation models (Odum & Odum 2000)',
      title: 'RENEW – growth on a renewable source',
      model: {
        format: 'emergy-diagram', version: 1, title: 'RENEW',
        notes: 'Growth on a steady renewable source, after the minimodel RENEW (H.T. and E.C. Odum, Modeling for All Scales, 2000). ' +
               'The source supplies J per time whatever is used. R is the part not yet used: R = J - k0*R*Q, so R = J/(1 + k0*Q). ' +
               'dQ/dt = k1*R*Q - k2*R*Q - k3*Q. Assets grow until production only replaces losses. ' +
               'Units are generic and the UEV of 1 is a placeholder.',
        timeUnit: 'time', params: 'k0 = 0.1\nk1 = 0.01\nk2 = 0.002\nk3 = 0.03\nR = J/(1 + k0*Q)', sim: { duration: 300, dt: 1 },
        nodes: [
          { id: 'bd', type: 'boundary', shape: 'box', x: 470, y: 240, w: 580, h: 360, label: 'RENEW' },
          { id: 's', type: 'source', icon: 'generic', x: 80, y: 260, w: 64, h: 64, label: 'Energy source', amount: 35, unit: 'J', uev: 1, category: 'R', varName: 'J' },
          { id: 'j', type: 'junction', x: 240, y: 260, w: 9, h: 9, label: '' },
          { id: 'x', type: 'interaction', x: 400, y: 260, w: 64, h: 34, label: '', fn: 'custom', glyph: 'X', equation: 'k1*R*Q', params: '' },
          { id: 'q', type: 'storage', x: 590, y: 170, w: 84, h: 84, label: 'Assets', quantity: 0.1, varName: 'Q' },
          { id: 'y', type: 'export', x: 830, y: 260, w: 40, h: 28, label: 'Losses' },
          { id: 'u', type: 'export', x: 830, y: 370, w: 40, h: 28, label: 'Unused' },
          { id: 'hs', type: 'sink', x: 400, y: 460, w: 34, h: 28, label: '' }
        ],
        edges: [
          { id: 'a', from: 's', to: 'j', kind: 'energy', energy: '', label: 'J' },
          { id: 'b', from: 'j', to: 'x', kind: 'energy', energy: '=k0*R*Q', var: 'B', label: 'Use' },
          { id: 'r', from: 'j', to: 'u', kind: 'energy', energy: '', label: 'R', bend: { x: 420, y: 368 } },
          { id: 'p', from: 'x', to: 'q', kind: 'energy', energy: '', label: 'Production', bend: { x: 510, y: 245 } },
          { id: 'f', from: 'q', to: 'x', kind: 'energy', energy: '=k2*R*Q', var: 'A', label: 'Feedback', bend: { x: 440, y: 150 } },
          { id: 'l', from: 'q', to: 'y', kind: 'energy', energy: '=k3*Q', label: 'Depreciation', bend: { x: 695, y: 245 } },
          { id: 'h', from: 'x', to: 'hs', kind: 'energy', energy: '' }
        ]
      }
    },
    {
      key: 'nonrenew', group: 'Simulation models (Odum & Odum 2000)',
      title: 'NONRENEW – growth on a nonrenewable reserve',
      model: {
        format: 'emergy-diagram', version: 1, title: 'NONRENEW',
        notes: 'Growth on a limited reserve that is used up, after the minimodel NONRENEW (H.T. and E.C. Odum, Modeling for All Scales, 2000): ' +
               'beetles on a dead log, or a mining town. dN/dt = -k0*N*Q; dQ/dt = k1*N*Q - k2*N*Q - k3*Q. ' +
               'Growth turns to decline when (k1 - k2)*N falls below k3, here at N = 30, well before the reserve is gone. Units are generic.',
        timeUnit: 'time', params: 'k0 = 0.001\nk1 = 0.003\nk2 = 0.002\nk3 = 0.03', sim: { duration: 300, dt: 1 },
        nodes: [
          { id: 'bd', type: 'boundary', shape: 'box', x: 470, y: 240, w: 580, h: 340, label: 'NONRENEW' },
          { id: 'n', type: 'storage', x: 80, y: 250, w: 84, h: 84, label: 'Energy reserve', quantity: 160, varName: 'N' },
          { id: 'x', type: 'interaction', x: 380, y: 260, w: 64, h: 34, label: '', fn: 'custom', glyph: 'X', equation: 'k1*N*Q', params: '' },
          { id: 'q', type: 'storage', x: 590, y: 170, w: 84, h: 84, label: 'Assets', quantity: 0.1, varName: 'Q' },
          { id: 'y', type: 'export', x: 830, y: 260, w: 40, h: 28, label: 'Losses' },
          { id: 'hs', type: 'sink', x: 380, y: 450, w: 34, h: 28, label: '' }
        ],
        edges: [
          { id: 'b', from: 'n', to: 'x', kind: 'energy', energy: '=k0*N*Q', var: 'B', label: 'Energy use' },
          { id: 'p', from: 'x', to: 'q', kind: 'energy', energy: '', label: 'Production', bend: { x: 505, y: 245 } },
          { id: 'f', from: 'q', to: 'x', kind: 'energy', energy: '=k2*N*Q', var: 'A', label: 'Feedback', bend: { x: 430, y: 150 } },
          { id: 'l', from: 'q', to: 'y', kind: 'energy', energy: '=k3*Q', label: 'Depreciation', bend: { x: 695, y: 245 } },
          { id: 'h', from: 'x', to: 'hs', kind: 'energy', energy: '' }
        ]
      }
    },
    {
      key: 'two-source', group: 'Simulation models (Odum & Odum 2000)',
      title: '2SOURCE – renewable and nonrenewable sources together',
      model: {
        format: 'emergy-diagram', version: 1, title: '2SOURCE',
        notes: 'RENEW and NONRENEW combined, after the minimodel 2SOURCE (H.T. and E.C. Odum, Modeling for All Scales, 2000), which they called "the future model": ' +
               'a surge of growth on both sources, then decline to the level the renewable source can support. ' +
               'dN/dt = -k0*N*Q; R = J/(1 + k*Q); dQ/dt = k1*N*Q - k2*N*Q - k3*Q + k4*R*Q. ' +
               'k4 is production net of the feedback from Q, so that feedback is drawn as a control line. Units are generic and the UEV of 1 is a placeholder.',
        timeUnit: 'time', params: 'k = 0.1\nk0 = 0.0007\nk1 = 0.001\nk2 = 0.0002\nk3 = 0.08\nk4 = 0.002\nR = J/(1 + k*Q)', sim: { duration: 300, dt: 1 },
        nodes: [
          { id: 'bd', type: 'boundary', shape: 'box', x: 510, y: 280, w: 640, h: 470, label: '2SOURCE' },
          { id: 'n', type: 'storage', x: 80, y: 140, w: 84, h: 84, label: 'Energy reserve', quantity: 150, varName: 'N' },
          { id: 's', type: 'source', icon: 'generic', x: 80, y: 330, w: 64, h: 64, label: 'Renewable energy', amount: 200, unit: 'J', uev: 1, category: 'R', varName: 'J' },
          { id: 'j', type: 'junction', x: 250, y: 330, w: 9, h: 9, label: '' },
          { id: 'x1', type: 'interaction', x: 370, y: 190, w: 64, h: 34, label: '', fn: 'custom', glyph: 'X', equation: 'k1*N*Q', params: '' },
          { id: 'x2', type: 'interaction', x: 490, y: 330, w: 64, h: 34, label: '', fn: 'custom', glyph: 'X', equation: 'k4*R*Q', params: '' },
          { id: 'q', type: 'storage', x: 690, y: 170, w: 84, h: 84, label: 'Assets', quantity: 1, varName: 'Q' },
          { id: 'y', type: 'export', x: 910, y: 290, w: 40, h: 28, label: 'Losses' },
          { id: 'u', type: 'export', x: 910, y: 440, w: 40, h: 28, label: 'Unused' },
          { id: 'hs', type: 'sink', x: 430, y: 570, w: 34, h: 28, label: '' }
        ],
        edges: [
          { id: 'b', from: 'n', to: 'x1', kind: 'energy', energy: '=k0*N*Q', var: 'B', label: 'Use of N' },
          { id: 'p1', from: 'x1', to: 'q', kind: 'energy', energy: '', label: 'Production on N' },
          { id: 'f1', from: 'q', to: 'x1', kind: 'energy', energy: '=k2*N*Q', var: 'A', label: 'Feedback', bend: { x: 500, y: 85 } },
          { id: 'a', from: 's', to: 'j', kind: 'energy', energy: '', label: 'J' },
          { id: 'b2', from: 'j', to: 'x2', kind: 'energy', energy: '=k*R*Q', var: 'B', label: 'Use of R' },
          { id: 'r', from: 'j', to: 'u', kind: 'energy', energy: '', label: 'R', bend: { x: 500, y: 445 } },
          { id: 'p2', from: 'x2', to: 'q', kind: 'energy', energy: '', label: 'Production on R', bend: { x: 640, y: 305 } },
          { id: 'f2', from: 'q', to: 'x2', kind: 'control', energy: '', var: 'A', bend: { x: 545, y: 245 } },
          { id: 'l', from: 'q', to: 'y', kind: 'energy', energy: '=k3*Q', label: 'Depreciation', bend: { x: 775, y: 260 } },
          { id: 'h1', from: 'x1', to: 'hs', kind: 'energy', energy: '' },
          { id: 'h2', from: 'x2', to: 'hs', kind: 'energy', energy: '' }
        ]
      }
    },
    {
      key: 'preypred', group: 'Simulation models (Odum & Odum 2000)',
      title: 'PREYPRED – prey and predator oscillation',
      model: {
        format: 'emergy-diagram', version: 1, title: 'PREYPRED',
        notes: 'Prey and predator, after the minimodel PREYPRED (H.T. and E.C. Odum, Modeling for All Scales, 2000). E is a constant force: an unlimited source that supplies whatever is drawn. ' +
               'dH/dt = k1*E*H - k2*H - k3*C*H; dC/dt = k4*C*H - k5*C. The exact solution repeats the same cycle for ever. ' +
               'With the Euler method (as in the spreadsheet, 1000 steps of 0.05) the swings slowly widen: that is an error of the method, not of the model. ' +
               'Compare the two methods in the Simulation tab. k1 and k4 are net of feedback, so the feedbacks are drawn as control lines. Units are generic and the UEV of 1 is a placeholder.',
        timeUnit: 'time', params: 'k1 = 0.001\nk2 = 0.05\nk3 = 0.1\nk4 = 0.02\nk5 = 0.3', sim: { duration: 50, dt: 0.05 },
        nodes: [
          { id: 'bd', type: 'boundary', shape: 'box', x: 520, y: 240, w: 700, h: 340, label: 'PREYPRED' },
          { id: 'e', type: 'source', icon: 'generic', x: 80, y: 260, w: 64, h: 64, label: 'Energy source', amount: 1000, constantForce: true, unit: 'J', uev: 1, category: 'R', varName: 'E' },
          { id: 'x1', type: 'interaction', x: 260, y: 260, w: 64, h: 34, label: '', fn: 'custom', glyph: 'X', equation: 'k1*E*H', params: '' },
          { id: 'hq', type: 'storage', x: 410, y: 160, w: 76, h: 76, label: 'Prey', quantity: 10, varName: 'H' },
          { id: 'x2', type: 'interaction', x: 580, y: 260, w: 64, h: 34, label: '', fn: 'custom', glyph: 'X', equation: 'k4*C*H', params: '' },
          { id: 'cq', type: 'storage', x: 740, y: 160, w: 76, h: 76, label: 'Predator', quantity: 5, varName: 'C' },
          { id: 'y', type: 'export', x: 960, y: 260, w: 40, h: 28, label: 'Deaths' },
          { id: 'hs', type: 'sink', x: 410, y: 460, w: 34, h: 28, label: '' }
        ],
        edges: [
          { id: 'a', from: 'e', to: 'x1', kind: 'energy', energy: '=k1*E*H', var: 'B', label: 'Food' },
          { id: 'p1', from: 'x1', to: 'hq', kind: 'energy', energy: '', label: 'Births' },
          { id: 'f1', from: 'hq', to: 'x1', kind: 'control', energy: '', var: 'A', bend: { x: 300, y: 165 } },
          { id: 'g', from: 'hq', to: 'x2', kind: 'energy', energy: '=k3*C*H', var: 'B', label: 'Prey eaten' },
          { id: 'p2', from: 'x2', to: 'cq', kind: 'energy', energy: '', label: 'Growth of C' },
          { id: 'f2', from: 'cq', to: 'x2', kind: 'control', energy: '', var: 'A', bend: { x: 625, y: 165 } },
          { id: 'd1', from: 'hq', to: 'hs', kind: 'energy', energy: '=k2*H', label: 'Prey deaths' },
          { id: 'l', from: 'cq', to: 'y', kind: 'energy', energy: '=k5*C', label: 'Predator deaths' },
          { id: 'h1', from: 'x1', to: 'hs', kind: 'energy', energy: '' },
          { id: 'h2', from: 'x2', to: 'hs', kind: 'energy', energy: '' }
        ]
      }
    }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = examples;
  else root.EmergyExamples = examples;
})(typeof window !== 'undefined' ? window : this);
