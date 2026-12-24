/*
 * Energy Systems Language symbols, following the ARCH 751 course symbol set
 * (EmergySymbols_26). Copyright (c) 2026 William W. Braham. MIT License.
 * Every function returns SVG markup for a symbol centred on (0, 0).
 */
(function (root) {
  'use strict';

  var INK = '#111';

  /* White icons drawn inside a black source circle, in a -50..50 box. */
  var ICONS = {
    generic: { name: 'Plain source', svg: '' },
    sun: { name: 'Sun', svg:
      '<circle r="15" fill="#fff"/>' +
      [0, 45, 90, 135, 180, 225, 270, 315].map(function (a) {
        return '<path d="M-6,-22 L0,-40 L6,-22 Z" fill="#fff" transform="rotate(' + a + ')"/>';
      }).join('') },
    electric: { name: 'Electricity', svg:
      '<g fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round">' +
      '<path d="M-14,38 L-5,-30 L5,-30 L14,38"/><path d="M-26,-18 L26,-18 M-20,-4 L20,-4"/>' +
      '<path d="M-11,14 L9,0 M-9,0 L11,14 M-12,24 L12,24 M-13,30 L10,14 M-10,14 L13,30"/>' +
      '<path d="M-26,-18 L-26,-10 M26,-18 L26,-10 M-20,-4 L-20,3 M20,-4 L20,3 M0,-30 L0,-38"/></g>' },
    rain: { name: 'Rain', svg:
      '<g fill="#fff"><path d="M-14,-30 C-14,-30 -26,-8 -26,0 A12,12 0 0 0 -2,0 C-2,-8 -14,-30 -14,-30 Z"/>' +
      '<path d="M14,-34 C14,-34 2,-12 2,-4 A12,12 0 0 0 26,-4 C26,-12 14,-34 14,-34 Z"/>' +
      '<path d="M-2,6 C-2,6 -12,24 -12,30 A10,10 0 0 0 8,30 C8,24 -2,6 -2,6 Z"/></g>' },
    water: { name: 'Tap water', svg:
      '<g fill="#fff"><rect x="-26" y="-22" width="34" height="14" rx="3"/><rect x="-14" y="-32" width="10" height="12"/>' +
      '<rect x="-24" y="-36" width="30" height="7" rx="3"/><path d="M8,-22 L20,-22 Q28,-22 28,-12 L28,0 L16,0 L16,-8 L8,-8 Z"/>' +
      '<path d="M22,8 C22,8 15,20 15,25 A7,7 0 0 0 29,25 C29,20 22,8 22,8 Z"/></g>' },
    goods: { name: 'Purchased goods', svg:
      '<g fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">' +
      '<path d="M-32,-24 L-22,-24 L-12,16 L22,16 L30,-14 L-18,-14"/><path d="M-14,-4 L24,-4 M-11,6 L21,6"/></g>' +
      '<circle cx="-8" cy="27" r="5" fill="#fff"/><circle cx="18" cy="27" r="5" fill="#fff"/>' },
    services: { name: 'Goods & services', svg:
      '<g transform="translate(0,-16) scale(0.55)" fill="#fff"><rect x="-6" y="-38" width="12" height="76" rx="3" transform="rotate(45)"/>' +
      '<rect x="-6" y="-38" width="12" height="76" rx="3" transform="rotate(-45)"/><rect x="-26" y="-34" width="26" height="16" rx="3" transform="rotate(45)"/></g>' +
      '<g transform="translate(0,18) scale(0.6)" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">' +
      '<path d="M-32,-24 L-22,-24 L-12,16 L22,16 L30,-14 L-18,-14"/></g>' +
      '<circle cx="-5" cy="33" r="3.5" fill="#fff"/><circle cx="11" cy="33" r="3.5" fill="#fff"/>' },
    wind: { name: 'Wind', svg:
      '<g fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round">' +
      [-18, 0, 18].map(function (y) { return '<path d="M-32,' + y + ' q8,-10 16,0 t16,0 t16,0 t16,0"/>'; }).join('') + '</g>' },
    gas: { name: 'Natural gas / oil', svg:
      '<g fill="#fff"><rect x="-6" y="-8" width="8" height="40"/><rect x="-18" y="30" width="32" height="6"/>' +
      '<path d="M-30,-14 L28,-26 L30,-20 L-28,-6 Z"/><path d="M-36,-22 L-26,-20 L-30,2 L-40,0 Z"/><circle cx="-2" cy="-14" r="7"/></g>' +
      '<path d="M30,-22 L30,30" stroke="#fff" stroke-width="3"/>' },
    food: { name: 'Food', svg:
      '<g fill="#fff"><path d="M-20,-32 L-18,-32 L-18,-12 L-14,-12 L-14,-32 L-12,-32 L-12,-12 L-8,-12 L-8,-32 L-6,-32 L-6,-6 Q-6,0 -11,2 L-11,34 L-15,34 L-15,2 Q-20,0 -20,-6 Z"/>' +
      '<path d="M8,34 L8,-6 Q8,-30 18,-34 L18,34 Z"/></g>' },
    money: { name: 'Money ($)', svg: '<text y="17" text-anchor="middle" font-size="50" font-weight="700" fill="#fff" font-family="Georgia,serif">$</text>' },
    people: { name: 'People', svg:
      '<g fill="#fff"><circle cx="-11" cy="-12" r="8"/><circle cx="11" cy="-12" r="8"/>' +
      '<path d="M-24,22 Q-24,0 -11,0 Q2,0 2,22 Z"/><path d="M-2,22 Q-2,0 11,0 Q24,0 24,22 Z"/></g>' }
  };

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function icon(key, size) {
    var ic = ICONS[key];
    if (!ic || !ic.svg) return '';
    return '<g transform="scale(' + (size / 100) + ')">' + ic.svg + '</g>';
  }

  var stroke = 'stroke="' + INK + '" stroke-width="1.6"';

  var SHAPES = {
    source: function (n) {
      var r = Math.min(n.w, n.h) / 2;
      var filled = (n.icon && n.icon !== 'generic');
      return '<circle r="' + r + '" fill="' + (filled ? INK : '#fff') + '" ' + stroke + '/>' + (filled ? icon(n.icon, r * 2) : '');
    },
    storage: function (n) {
      var w = n.w / 2, h = n.h / 2, rr = w, top = -h, shoulder = -h + n.h * 0.26, bottomStart = h - rr;
      if (bottomStart < shoulder) bottomStart = shoulder;
      return '<path d="M0,' + top + ' L' + w + ',' + shoulder + ' L' + w + ',' + bottomStart +
        ' A' + w + ',' + rr + ' 0 0 1 ' + (-w) + ',' + bottomStart + ' L' + (-w) + ',' + shoulder + ' Z" fill="' + (n.fill || '#fff') + '" ' + stroke + '/>';
    },
    consumer: function (n) {
      var w = n.w / 2, h = n.h / 2;
      var d = 'M0,' + (-h) + ' L' + w + ',' + (-h / 2) + ' L' + w + ',' + (h / 2) + ' L0,' + h + ' L' + (-w) + ',' + (h / 2) + ' L' + (-w) + ',' + (-h / 2) + ' Z';
      return '<path d="' + d + '" fill="' + (n.filled ? INK : '#fff') + '" ' + stroke + '/>' + (n.filled ? icon('people', Math.min(n.w, n.h) * 0.95) : '');
    },
    producer: function (n) {
      var w = n.w / 2, h = n.h / 2, r = Math.min(h, w);
      return '<path d="M' + (-w) + ',' + (-h) + ' L' + (w - r) + ',' + (-h) + ' A' + r + ',' + h + ' 0 0 1 ' + (w - r) + ',' + h +
        ' L' + (-w) + ',' + h + ' Z" fill="#fff" ' + stroke + '/>';
    },
    process: function (n) {
      return '<rect x="' + (-n.w / 2) + '" y="' + (-n.h / 2) + '" width="' + n.w + '" height="' + n.h + '" rx="9" fill="#fff" ' + stroke + '/>';
    },
    transaction: function (n) {
      var w = n.w / 2, h = n.h / 2;
      return '<path d="M' + (-w) + ',0 L0,' + (-h) + ' L' + w + ',0 L0,' + h + ' Z" fill="#fff" ' + stroke + '/>';
    },
    interaction: function (n) {
      var w = n.w / 2, h = n.h / 2, tip = Math.min(h, n.w * 0.3);
      return '<path d="M' + (-w) + ',' + (-h) + ' L' + (w - tip) + ',' + (-h) + ' L' + w + ',0 L' + (w - tip) + ',' + h +
        ' L' + (-w) + ',' + h + ' L' + (-w + tip * 0.8) + ',0 Z" fill="#fff" ' + stroke + '/>';
    },
    switch: function (n) {
      var w = n.w / 2, h = n.h / 2, k = 0.45;
      return '<path d="M' + (-w) + ',' + (-h) + ' Q0,' + (-h * k) + ' ' + w + ',' + (-h) + ' Q' + (w * k) + ',0 ' + w + ',' + h +
        ' Q0,' + (h * k) + ' ' + (-w) + ',' + h + ' Q' + (-w * k) + ',0 ' + (-w) + ',' + (-h) + ' Z" fill="#fff" ' + stroke + '/>';
    },
    sink: function (n) {
      var w = n.w / 2, h = n.h / 2;
      return '<g ' + stroke + ' fill="none"><path d="M0,' + (-h) + ' L0,' + (-h + n.h * 0.35) + '"/>' +
        '<path d="M' + (-w) + ',' + (-h + n.h * 0.35) + ' L' + w + ',' + (-h + n.h * 0.35) + '"/>' +
        '<path d="M' + (-w * 0.62) + ',' + (-h + n.h * 0.62) + ' L' + (w * 0.62) + ',' + (-h + n.h * 0.62) + '"/>' +
        '<path d="M' + (-w * 0.28) + ',' + (-h + n.h * 0.88) + ' L' + (w * 0.28) + ',' + (-h + n.h * 0.88) + '"/></g>';
    },
    junction: function (n) {
      return '<circle r="14" fill="transparent" stroke="none"/><circle r="' + (n.w / 2) + '" fill="' + INK + '" stroke="none"/>';
    },
    export: function (n) {
      return '<rect class="export-hit" x="' + (-n.w / 2) + '" y="' + (-n.h / 2) + '" width="' + n.w + '" height="' + n.h + '" fill="transparent" stroke="none"/>';
    },
    boundary: function (n) {
      var w = n.w / 2, h = n.h / 2;
      if (n.shape === 'house') {
        var eave = -h + Math.min(n.h * 0.32, n.w * 0.4);
        return '<path d="M' + (-w) + ',' + eave + ' L0,' + (-h) + ' L' + w + ',' + eave + ' L' + w + ',' + h + ' L' + (-w) + ',' + h + ' Z" ' +
          'fill="none" stroke="#1f1d4f" stroke-width="7" stroke-linejoin="miter"/>';
      }
      return '<rect x="' + (-w) + '" y="' + (-h) + '" width="' + n.w + '" height="' + n.h + '" rx="4" fill="none" stroke="#333" stroke-width="1.6"/>';
    },
    label: function (n) {
      return '<rect x="' + (-n.w / 2) + '" y="' + (-n.h / 2) + '" width="' + n.w + '" height="' + n.h + '" fill="transparent"/>';
    }
  };

  /* Palette definition: type, default size, label, and extra properties. */
  var PALETTE = [
    { group: 'Sources', type: 'source', icon: 'generic', w: 56, h: 56, label: 'Source' },
    { group: 'Sources', type: 'source', icon: 'sun', w: 56, h: 56, label: 'Sun', preset: { amount: '', unit: 'J', uevKey: 'Sunlight', category: 'R', globalRenewable: true } },
    { group: 'Sources', type: 'source', icon: 'wind', w: 56, h: 56, label: 'Wind', preset: { unit: 'J', uevKey: 'Wind-kinetic', category: 'R', globalRenewable: true } },
    { group: 'Sources', type: 'source', icon: 'rain', w: 56, h: 56, label: 'Rain', preset: { unit: 'J', uevKey: 'Rain-chemical', category: 'R', globalRenewable: true } },
    { group: 'Sources', type: 'source', icon: 'water', w: 56, h: 56, label: 'Water', preset: { unit: 'm3', category: 'M' } },
    { group: 'Sources', type: 'source', icon: 'electric', w: 56, h: 56, label: 'Electricity', preset: { unit: 'J', uevKey: 'US electricity, grid mix (2010 EIA)', category: 'M' } },
    { group: 'Sources', type: 'source', icon: 'gas', w: 56, h: 56, label: 'Gas', preset: { unit: 'J', uevKey: 'Natural Gas', category: 'M' } },
    { group: 'Sources', type: 'source', icon: 'food', w: 56, h: 56, label: 'Food', preset: { unit: 'J', uevKey: 'Food, Consumed', category: 'M' } },
    { group: 'Sources', type: 'source', icon: 'goods', w: 56, h: 56, label: 'Goods', preset: { unit: 'kg', category: 'M' } },
    { group: 'Sources', type: 'source', icon: 'services', w: 56, h: 56, label: 'Services', preset: { unit: '$', uevKey: 'Money, USD ($)', category: 'S' } },
    { group: 'Sources', type: 'source', icon: 'money', w: 56, h: 56, label: 'Money', preset: { unit: '$', uevKey: 'Money, USD ($)', category: 'S' } },
    { group: 'Components', type: 'storage', w: 64, h: 64, label: 'Storage' },
    { group: 'Components', type: 'producer', w: 96, h: 44, label: 'Producer' },
    { group: 'Components', type: 'consumer', w: 58, h: 62, label: 'Consumer' },
    { group: 'Components', type: 'consumer', w: 58, h: 62, label: 'People', filled: true },
    { group: 'Components', type: 'process', w: 100, h: 44, label: 'Process' },
    { group: 'Components', type: 'junction', w: 9, h: 9, label: '', title: 'Split' },
    { group: 'Components', type: 'interaction', w: 64, h: 30, label: '' , title: 'Interaction', fn: 'multiplier' },
    { group: 'Components', type: 'switch', w: 44, h: 44, label: '', title: 'Switch', fn: 'on-above' },
    { group: 'Components', type: 'transaction', w: 36, h: 22, label: '', title: 'Transaction' },
    { group: 'Components', type: 'sink', w: 34, h: 28, label: '', title: 'Heat sink' },
    { group: 'Frame', type: 'export', w: 40, h: 28, label: 'Output', title: 'Output (export)' },
    { group: 'Frame', type: 'boundary', shape: 'house', w: 520, h: 420, label: '', title: 'Boundary (house)' },
    { group: 'Frame', type: 'boundary', shape: 'box', w: 520, h: 360, label: '', title: 'Boundary (box)' },
    { group: 'Frame', type: 'label', w: 120, h: 26, label: 'Text', title: 'Text label' }
  ];

  /* Output functions for interactions and switches (Odum, Systems Ecology, 1983, ch. 8, Fig. 8-1).
     A and B are the input arms: by Odum's convention B is the flow from the left that is
     being worked on and A the controlling input from above. */
  var FUNCTIONS = {
    interaction: [
      { key: 'multiplier', name: 'Multiplier  J = k·A·B', glyph: 'X', equation: 'k*A*B', params: 'k = 1',
        note: 'Fig. 8-1e. Both inputs are required; output is proportional to their product and stops if either is zero.' },
      { key: 'additive', name: 'Additive  J = A + B', glyph: '+', equation: 'A + B', params: '',
        note: 'Fig. 8-1a. Flows of the same kind that can substitute for each other simply add.' },
      { key: 'amplifier', name: 'Constant-gain amplifier  J = g·B', glyph: 'g', equation: 'g*B', params: 'g = 1',
        note: 'Fig. 8-1c. Output in proportion to the control B; energy is drawn from A as needed.' },
      { key: 'divisor', name: 'Divisor  J = k·B/A', glyph: '÷', equation: 'k*B/A', params: 'k = 1',
        note: 'Fig. 8-1f. B is diluted by A (e.g. a substance dissolved in a volume of water).' },
      { key: 'exponential', name: 'Exponential  J = B·e^(−k·A)', glyph: 'e', equation: 'B*exp(-k*A)', params: 'k = 1',
        note: 'Fig. 8-1g. Exponential attenuation, e.g. light passing through turbid water.' },
      { key: 'drag', name: 'Negative multiplier (drag)  J = k1·B·(1 − k2·A)', glyph: '−', equation: 'k1*B*(1 - k2*A)', params: 'k1 = 1\nk2 = 0.01',
        note: 'Fig. 8-1h. A retards the flow of B (e.g. plants blocking a channel).' },
      { key: 'quadratic', name: 'Quadratic  J = k·A²', glyph: 'X', equation: 'k*A^2', params: 'k = 1',
        note: 'Fig. 8-1k. Self-interaction, e.g. crowding in a dense population.' },
      { key: 'monod', name: 'Limiting factor  J = Vmax·A/(K + A)', glyph: 'L', equation: 'Vmax*A/(K + A)', params: 'Vmax = 1\nK = 1',
        note: 'Figs. 8-10, 8-11. Michaelis–Menten / Monod hyperbola: output rises with A and levels off at Vmax; K is the value of A at half of Vmax.' },
      { key: 'resistance', name: 'Two limiting factors  J = k·A·B/(A + B)', glyph: 'R', equation: 'k*A*B/(A + B)', params: 'k = 1',
        note: 'Fig. 8-16. Resistance model: two factors each add conductivity to part of the pathway.' },
      { key: 'custom', name: 'Custom equation', glyph: 'f', equation: '', params: '',
        note: 'Write your own output equation using the input names and constants.' }
    ],
    switch: [
      { key: 'on-above', name: 'On when control ≥ threshold  J = k·B if A ≥ T', glyph: '', equation: 'if(A >= T, k*B, 0)', params: 'k = 1\nT = 0',
        note: 'Fig. 8-1i. The flow B passes (times k) while the control A is at or above the threshold T, otherwise it is off.' },
      { key: 'on-below', name: 'On when control ≤ threshold  J = k·B if A ≤ T', glyph: '', equation: 'if(A <= T, k*B, 0)', params: 'k = 1\nT = 0',
        note: 'The flow passes while the control A is at or below T (e.g. a heater on below a set temperature).' },
      { key: 'fraction', name: 'On part of the time  J = f·B', glyph: '', equation: 'f*B', params: 'f = 0.5',
        note: 'Steady-state average of a switch that is on a fraction f of the time.' },
      { key: 'custom', name: 'Custom equation', glyph: '', equation: '', params: '',
        note: 'Write your own condition with if(condition, value when true, value when false).' }
    ]
  };

  var TYPE_NAMES = { source: 'Source', storage: 'Storage', producer: 'Producer', consumer: 'Consumer', process: 'Process',
    interaction: 'Interaction', switch: 'Switch', transaction: 'Transaction', junction: 'Split / merge point', sink: 'Heat sink', export: 'Output (export)',
    boundary: 'System boundary', label: 'Text label' };

  /* Point on the outline of node n in the direction of (tx, ty); used to attach pathways. */
  function boundaryPoint(n, tx, ty) {
    var dx = tx - n.x, dy = ty - n.y;
    var len = Math.hypot(dx, dy) || 1;
    var ux = dx / len, uy = dy / len;
    var a = n.w / 2, b = n.h / 2, t;
    switch (n.type) {
      case 'source':
        t = Math.min(a, b); break;
      case 'junction':
        t = 0; break; // pathways run through the point
      case 'transaction':
        t = 1 / (Math.abs(ux) / a + Math.abs(uy) / b); break;
      case 'export': case 'sink':
        t = Math.min(a / Math.max(Math.abs(ux), 1e-9), b / Math.max(Math.abs(uy), 1e-9)) * 0.55; break;
      default:
        t = Math.min(a / Math.max(Math.abs(ux), 1e-9), b / Math.max(Math.abs(uy), 1e-9));
    }
    return { x: n.x + ux * t, y: n.y + uy * t };
  }

  root.EmergySymbols = { ICONS: ICONS, SHAPES: SHAPES, PALETTE: PALETTE, TYPE_NAMES: TYPE_NAMES, FUNCTIONS: FUNCTIONS,
                         boundaryPoint: boundaryPoint, esc: esc, INK: INK };
})(typeof window !== 'undefined' ? window : this);
