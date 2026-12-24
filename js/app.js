/*
 * Emergy Diagrammer - editor and user interface.
 * Copyright (c) 2026 William W. Braham. MIT License (see LICENSE).
 */
(function () {
  'use strict';

  var Sym = window.EmergySymbols, Eng = window.EmergyEngine, LIB = window.UEVLibrary || { items: [], baseline: 1.2e25 };
  var EXAMPLES = window.EmergyExamples || [];
  var esc = Sym.esc, fmt = Eng.fmt, Expr = window.EmergyExpr;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var STORE_KEY = 'emergy-diagrammer-model-v1';
  var BASELINE = 1.20e25;
  var OTHER_BASELINES = [
    { v: 1.20e25, name: '12.0E24 sej/yr (Brown et al. 2016) – current' },
    { v: 1.52e25, name: '15.2E24 sej/yr (2010)' },
    { v: 1.583e25, name: '15.83E24 sej/yr (Odum et al. 2000)' },
    { v: 9.44e24, name: '9.44E24 sej/yr (Odum 1996)' },
    { v: 9.26e24, name: '9.26E24 sej/yr (Campbell 1998)' }
  ];

  /* ------------------------------------------------------------------ state */
  var model = blankModel();
  var results = null, evaluation = null;
  var sel = { nodes: [], edge: null };
  var view = { x: 40, y: 20, k: 1 };
  var viewMode = 'emergy';
  var armed = null;          // palette item waiting to be placed, or {tool:'connect'}
  var connectFrom = null;    // node id for click-click connecting
  var drag = null;           // current pointer interaction
  var undoStack = [], redoStack = [];
  var pendingSnap = null;
  var activeTab = 'evaluation';

  var $ = function (id) { return document.getElementById(id); };
  var svg = $('canvas'), viewport = $('viewport');
  var layers = { grid: $('gridLayer'), frame: $('frameLayer'), edge: $('edgeLayer'), node: $('nodeLayer'), overlay: $('overlayLayer') };

  function blankModel() {
    return { format: 'emergy-diagram', version: 1, title: 'Untitled diagram', notes: '', timeUnit: 'yr', baseline: BASELINE, nodes: [], edges: [] };
  }
  function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
  function nodeById(id) { for (var i = 0; i < model.nodes.length; i++) if (model.nodes[i].id === id) return model.nodes[i]; return null; }
  function edgeById(id) { for (var i = 0; i < model.edges.length; i++) if (model.edges[i].id === id) return model.edges[i]; return null; }
  function isFrame(n) { return n.type === 'boundary'; }
  function num(v) { if (v === '' || v == null) return NaN; var x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : NaN; }
  function perTime() { return '/' + (model.timeUnit || 'yr'); }
  function hasEquationSlot(n) { return n && Eng.EQUATION_TYPES[n.type]; }
  function showsArms(n) { return n && (n.type === 'interaction' || n.type === 'switch' || (hasEquationSlot(n) && n.equation && String(n.equation).trim())); }
  function presetFor(n) {
    var list = Sym.FUNCTIONS[n.type] || [];
    for (var i = 0; i < list.length; i++) if (list[i].key === n.fn) return list[i];
    return null;
  }
  function inputName(e) { return (results && results.flows && results.flows.inputNames[e.id]) || e.var || ''; }
  function flowValue(e) {
    var r = results && results.flows;
    return r ? r.edges[e.id] : num(e.energy);
  }
  function edgeUnit(e) { return Eng.edgeUnit(model, e); }

  /* Time units: results are per model.timeUnit; a pathway or source may be entered and shown in its own. */
  var TIME_NAMES = { s: 'second', hr: 'hour', day: 'day', yr: 'year', time: 'time' };
  function ownTime(o) { return o.timeUnit && Eng.SECONDS[o.timeUnit] && Eng.SECONDS[model.timeUnit] ? o.timeUnit : model.timeUnit; }
  function shownFlow(o, v) { return v / Eng.timeFactor(model, o.timeUnit); }
  function perOwnTime(o) { return '/' + ownTime(o); }
  function timeSelect(o) {
    var own = o.timeUnit && o.timeUnit !== model.timeUnit ? o.timeUnit : '';
    return selectBox('timeUnit', own, [['', 'per ' + model.timeUnit]].concat(['s', 'hr', 'day', 'yr'].filter(function (u) { return u !== model.timeUnit; })
      .map(function (u) { return [u, 'per ' + u]; })));
  }
  /** "J/s" typed as a unit means unit J, per second. */
  function normalizeUnit(o) {
    var u = Eng.splitUnit(o && o.unit);
    if (!u) return false;
    o.unit = u.unit; o.timeUnit = u.timeUnit;
    return true;
  }
  function isBlank(v) { return v == null || String(v).trim() === ''; }
  function placeName(n) { return n ? (n.label || (n.type === 'junction' ? 'split' : Sym.TYPE_NAMES[n.type])) : '?'; }

  /* -------------------------------------------------------------- history */
  function snapshot() { return JSON.stringify(model); }
  function checkpoint() {
    undoStack.push(snapshot());
    if (undoStack.length > 200) undoStack.shift();
    redoStack = [];
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    model = JSON.parse(undoStack.pop());
    clearSelection(); update();
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    model = JSON.parse(redoStack.pop());
    clearSelection(); update();
  }

  /* -------------------------------------------------------- compute/render */
  function recompute() {
    try {
      results = Eng.compute(model);
      evaluation = Eng.evaluate(model, results);
    } catch (err) {
      console.error(err);
      results = { nodes: {}, edges: {}, tracks: {}, trackTotals: {}, perSource: {}, sourceInfo: {}, warnings: ['Calculation error: ' + err.message] };
      evaluation = { rows: [], totals: {}, exports: [] };
    }
  }
  var saveTimer = null;
  function autosave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { try { localStorage.setItem(STORE_KEY, snapshot()); } catch (e) { /* storage full or blocked */ } }, 300);
  }
  /** Full update: recompute, redraw canvas, inspector and tables. */
  function update(opts) {
    opts = opts || {};
    recompute();
    renderCanvas();
    if (!opts.keepInspector) renderInspector();
    else refreshInspectorResults();
    renderBottom();
    $('modelTitle').value = model.title || '';
    document.title = (model.title ? model.title + ' – ' : '') + 'Emergy Diagrammer';
    autosave();
  }

  /* ---------------------------------------------------------------- canvas */
  function applyView() {
    viewport.setAttribute('transform', 'translate(' + view.x + ',' + view.y + ') scale(' + view.k + ')');
    $('zoomInd').textContent = Math.round(view.k * 100) + '%';
  }

  function setupDefs() {
    var m = function (id, color) {
      return '<marker id="' + id + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">' +
        '<path d="M0,0.5 L10,5 L0,9.5 Z" fill="' + color + '"/></marker>';
    };
    $('defs').innerHTML = m('arr', '#333') + m('arr-money', '#2e7d32') + m('arr-sel', '#e8890c') + m('arr-sink', '#555') + m('arr-control', '#7a3d00') +
      '<pattern id="gridDots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" fill="#d5d8de"/></pattern>';
    layers.grid.innerHTML = '<rect x="-20000" y="-20000" width="40000" height="40000" fill="url(#gridDots)"/>';
  }

  function nodeValueLines(n) {
    var lines = [];
    var r = results && results.nodes[n.id];
    if (n.type === 'source') {
      var info = results && results.sourceInfo[n.id];
      if (viewMode === 'energy' && info && isFinite(info.amount)) lines.push({ t: fmt(shownFlow(n, info.amount)) + ' ' + (n.unit || 'J') + perOwnTime(n), c: 'sublabel' });
      if (viewMode === 'transformity' && isFinite(num(n.uev))) lines.push({ t: fmt(num(n.uev)) + ' ' + (n.uevUnit || 'sej/' + (n.unit || 'J')), c: 'val' });
      if (viewMode === 'emergy' && info && isFinite(info.emergy)) lines.push({ t: fmt(info.emergy) + ' sej' + perTime(), c: 'val' });
      if (viewMode === 'none' && isFinite(num(n.uev))) lines.push({ t: fmt(num(n.uev)) + ' ' + (n.uevUnit || 'sej/' + (n.unit || 'J')), c: 'sublabel' });
    } else if (viewMode === 'emergy' && r && r.empower > 0 && n.type !== 'sink' && n.type !== 'junction') {
      lines.push({ t: fmt(r.empower), c: 'val' });
    }
    return lines;
  }

  function renderNode(n) {
    var selected = sel.nodes.indexOf(n.id) >= 0;
    var shape = (Sym.SHAPES[n.type] || Sym.SHAPES.process)(n);
    var parts = [];
    var frame = isFrame(n);
    parts.push('<g class="node-body">' + shape + '</g>');
    if (n.type === 'interaction') {
      var pre = presetFor(n);
      var glyph = n.glyph != null && n.glyph !== '' ? n.glyph : (pre ? pre.glyph : (n.equation ? 'f' : ''));
      if (glyph) parts.push('<text class="glyph" x="' + (-n.w * 0.06) + '" y="' + (Math.min(n.h * 0.22, 6) + 1) + '" text-anchor="middle">' + esc(glyph) + '</text>');
    }
    if (frame) {
      // invisible wide stroke so the frame can be picked without blocking the inside
      var hit = n.shape === 'house'
        ? '<path class="frame-hit" d="' + housePath(n) + '"/>'
        : '<rect class="frame-hit" x="' + (-n.w / 2) + '" y="' + (-n.h / 2) + '" width="' + n.w + '" height="' + n.h + '"/>';
      parts.push(hit);
      if (n.label) parts.push('<text class="label" x="' + (-n.w / 2 + 12) + '" y="' + (n.h / 2 - 12) + '">' + esc(n.label) + '</text>');
    } else {
      var inside = { storage: 1, producer: 1, process: 1, consumer: !n.filled, label: 1, export: 1 };
      var y = n.h / 2 + 15;
      if (n.label) {
        if (inside[n.type]) {
          var dy = n.type === 'storage' ? 5 : 4;
          parts.push(textBlock(n.label, 0, dy, 'label', n.type === 'label' ? 14 : 12.5, n.w - 8));
        } else {
          parts.push(textBlock(n.label, 0, y, 'label', 12.5, 140));
          y += 15 * Math.max(1, String(n.label).split('\n').length);
        }
      }
      if (hasEquationSlot(n) && n.equation && String(n.equation).trim() && !n.hideEquation) {
        parts.push('<text class="eqtext" x="0" y="' + y + '" text-anchor="middle">' + (model.nodes.some(function (m) { return m.varName === 'J'; }) ? '= ' : 'J = ') + esc(Expr.pretty(n.equation)) + '</text>');
        y += 14;
      }
      nodeValueLines(n).forEach(function (l) {
        parts.push('<text class="' + l.c + '" x="0" y="' + y + '" text-anchor="middle">' + esc(l.t) + '</text>');
        y += 13;
      });
    }
    var pad = 4;
    parts.push('<rect class="sel-outline" x="' + (-n.w / 2 - pad) + '" y="' + (-n.h / 2 - pad) + '" width="' + (n.w + 2 * pad) + '" height="' + (n.h + 2 * pad) + '" rx="4"/>');
    if (!frame && n.type !== 'label') {
      var cx = n.type === 'export' ? 0 : (n.type === 'junction' ? 15 : n.w / 2 + 2);
      if (n.type !== 'export' && n.type !== 'sink') parts.push('<circle class="connector" data-connector="' + n.id + '" cx="' + cx + '" cy="0" r="6"><title>Drag to draw a pathway</title></circle>');
    }
    if (selected && sel.nodes.length === 1 && n.type !== 'junction') {
      parts.push('<rect class="handle" data-resize="' + n.id + '" x="' + (n.w / 2 + pad - 5) + '" y="' + (n.h / 2 + pad - 5) + '" width="10" height="10"/>');
    }
    return '<g class="node' + (frame ? ' frame' : '') + (selected ? ' selected' : '') + ' t-' + n.type + '" data-node="' + n.id + '" transform="translate(' + n.x + ',' + n.y + ')">' + parts.join('') + '</g>';
  }

  function housePath(n) {
    var w = n.w / 2, h = n.h / 2, eave = -h + Math.min(n.h * 0.32, n.w * 0.4);
    return 'M' + (-w) + ',' + eave + ' L0,' + (-h) + ' L' + w + ',' + eave + ' L' + w + ',' + h + ' L' + (-w) + ',' + h + ' Z';
  }

  function textBlock(text, x, y, cls, size, maxW) {
    var lines = String(text).split('\n');
    var out = [];
    // simple word wrap for long single-line labels
    var wrapped = [];
    var approx = size * 0.56;
    lines.forEach(function (ln) {
      if (ln.length * approx <= maxW || ln.indexOf(' ') < 0) { wrapped.push(ln); return; }
      var words = ln.split(' '), cur = '';
      words.forEach(function (w) {
        if ((cur + ' ' + w).trim().length * approx > maxW && cur) { wrapped.push(cur); cur = w; }
        else cur = (cur + ' ' + w).trim();
      });
      if (cur) wrapped.push(cur);
    });
    var y0 = y - (wrapped.length - 1) * size * 0.6;
    if (cls === 'label' && y > 0 && size < 14 && y > 10) y0 = y; // labels below a symbol grow downward
    wrapped.forEach(function (ln, i) {
      out.push('<text class="' + cls + '" x="' + x + '" y="' + (y0 + i * size * 1.2) + '" text-anchor="middle" style="font-size:' + size + 'px">' + esc(ln) + '</text>');
    });
    return out.join('');
  }

  /* Geometry of a pathway: straight, or a quadratic curve through its bend point. */
  function edgeGeom(e, autoOffset) {
    var a = nodeById(e.from), b = nodeById(e.to);
    if (!a || !b) return null;
    var through = e.bend;
    if (!through && autoOffset) {
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
      through = { x: mx - dy / L * autoOffset, y: my + dx / L * autoOffset };
    }
    if (b.type === 'sink' && !through) {
      // drop to the sink from the underside of the component
      var p0s = Sym.boundaryPoint(a, a.x + (b.x - a.x) * 0.15, a.y + Math.abs(b.y - a.y) + 1);
      var p2s = Sym.boundaryPoint(b, p0s.x, p0s.y);
      p2s = { x: b.x, y: b.y - b.h / 2 };
      var c = { x: p0s.x, y: (p0s.y + p2s.y) / 2 + 10 };
      return quad(p0s, { x: p0s.x, y: p2s.y - 10 }, p2s, e);
    }
    if (!through) {
      var p0 = Sym.boundaryPoint(a, b.x, b.y), p2 = endPoint(b, a.x, a.y);
      return { d: 'M' + p0.x + ',' + p0.y + ' L' + p2.x + ',' + p2.y, p0: p0, p2: p2,
               mid: { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 }, tan: { x: p2.x - p0.x, y: p2.y - p0.y } };
    }
    // control point so that the curve passes through "through" at t = 0.5
    var q0 = Sym.boundaryPoint(a, through.x, through.y), q2 = endPoint(b, through.x, through.y);
    var ctrl = { x: 2 * through.x - (q0.x + q2.x) / 2, y: 2 * through.y - (q0.y + q2.y) / 2 };
    q0 = Sym.boundaryPoint(a, ctrl.x, ctrl.y); q2 = endPoint(b, ctrl.x, ctrl.y);
    ctrl = { x: 2 * through.x - (q0.x + q2.x) / 2, y: 2 * through.y - (q0.y + q2.y) / 2 };
    return quad(q0, ctrl, q2, e);
  }
  function quad(p0, c, p2) {
    var mid = { x: 0.25 * p0.x + 0.5 * c.x + 0.25 * p2.x, y: 0.25 * p0.y + 0.5 * c.y + 0.25 * p2.y };
    return { d: 'M' + p0.x + ',' + p0.y + ' Q' + c.x + ',' + c.y + ' ' + p2.x + ',' + p2.y, p0: p0, p2: p2, mid: mid,
             tan: { x: p2.x - p0.x, y: p2.y - p0.y }, ctrl: c };
  }
  function endPoint(n, fx, fy) {
    if (n.type === 'export') return { x: n.x - n.w / 2, y: n.y };
    return Sym.boundaryPoint(n, fx, fy);
  }

  /** Value read by a control line: a quantity (no time unit) from a storage, else a flow. */
  function signalText(e) {
    var f = nodeById(e.from);
    return fmt(flowValue(e)) + ' ' + edgeUnit(e) + (f && f.type === 'storage' ? '' : perTime());
  }

  function edgeValue(e) {
    var r = results && results.edges[e.id];
    if (e.kind === 'control') return viewMode === 'energy' && isFinite(flowValue(e)) ? signalText(e) : '';
    if (viewMode === 'energy') {
      var en = flowValue(e);
      var own = ownTime(e) !== model.timeUnit;
      return isFinite(en) ? fmt(shownFlow(e, en)) + (own || edgeUnit(e) !== 'J' ? ' ' + edgeUnit(e) : '') + (own ? perOwnTime(e) : '') : '';
    }
    if (!r || !r.carries) return '';
    if (viewMode === 'emergy') return r.empower > 0 ? fmt(r.empower) : '';
    if (viewMode === 'transformity') return isFinite(r.transformity) ? fmt(r.transformity) : '';
    return '';
  }

  function renderCanvas() {
    applyView();
    var frames = [], nodes = [];
    model.nodes.forEach(function (n) { (isFrame(n) ? frames : nodes).push(renderNode(n)); });
    layers.frame.innerHTML = frames.join('');
    layers.node.innerHTML = nodes.join('');

    // parallel pathways between the same two components get spread apart
    var pairCount = {};
    var html = [];
    model.edges.forEach(function (e) {
      var key = [e.from, e.to].sort().join('|');
      var i = pairCount[key] = (pairCount[key] || 0) + 1;
      var off = i > 1 ? (i % 2 ? 1 : -1) * Math.ceil((i - 1) / 2) * 26 : 0;
      var g = edgeGeom(e, off);
      if (!g) return;
      var to = nodeById(e.to);
      var toSink = to && to.type === 'sink';
      var selected = sel.edge === e.id;
      var kind = e.kind || 'energy';
      var marker = selected ? 'arr-sel' : (kind === 'money' ? 'arr-money' : kind === 'control' ? 'arr-control' : (toSink ? 'arr-sink' : 'arr'));
      var parts = ['<path class="hit" d="' + g.d + '"/>',
                   '<path class="line" d="' + g.d + '"' + (to && to.type === 'junction' ? '' : ' marker-end="url(#' + marker + ')"') + '/>'];
      var val = edgeValue(e);
      var L = Math.hypot(g.tan.x, g.tan.y) || 1;
      var nx = -g.tan.y / L, ny = g.tan.x / L;
      if (ny > 0) { nx = -nx; ny = -ny; } // label above / left of the line
      if (val) {
        var vcls = viewMode === 'energy' ? 'v-energy' : (viewMode === 'emergy' ? 'v-emergy' : 'v-transformity');
        parts.push('<text class="elabel ' + vcls + '" x="' + (g.mid.x + nx * 10) + '" y="' + (g.mid.y + ny * 10 + 4) + '" text-anchor="middle">' + esc(val) + '</text>');
      }
      if (e.label) parts.push('<text class="ename" x="' + (g.mid.x - nx * 12) + '" y="' + (g.mid.y - ny * 12 + 4) + '" text-anchor="middle">' + esc(e.label) + '</text>');
      if (showsArms(to)) {
        var tx = g.p2.x - g.p0.x, ty = g.p2.y - g.p0.y;
        if (g.ctrl) { tx = g.p2.x - g.ctrl.x; ty = g.p2.y - g.ctrl.y; }
        var TL = Math.hypot(tx, ty) || 1;
        var ax = g.p2.x - tx / TL * 16 + (-ty / TL) * 9, ay = g.p2.y - ty / TL * 16 + (tx / TL) * 9 + 4;
        parts.push('<text class="arm" x="' + ax + '" y="' + ay + '" text-anchor="middle">' + esc(inputName(e)) + '</text>');
      }
      if (selected) {
        parts.push('<circle class="bend" data-bend="' + e.id + '" cx="' + g.mid.x + '" cy="' + g.mid.y + '" r="5.5"><title>Drag to curve; double-click to straighten</title></circle>');
      }
      html.push('<g class="edge k-' + kind + (toSink ? ' to-sink' : '') + (selected ? ' selected' : '') + '" data-edge="' + e.id + '">' + parts.join('') + '</g>');
    });
    html.push(splitTags());
    layers.edge.innerHTML = html.join('');
  }

  /* Small "split" notes where emergy divides by energy ratio, as in Odum's diagrams. */
  function splitTags() {
    var out = [];
    model.nodes.forEach(function (n) {
      if (isFrame(n) || n.type === 'label' || n.type === 'junction') return;
      var outs = model.edges.filter(function (e) {
        var t = nodeById(e.to); return e.from === n.id && e.kind !== 'money' && e.kind !== 'control' && t && t.type !== 'sink';
      });
      if (outs.length < 2 || n.outputMode === 'coproduct') return;
      var groups = {};
      outs.forEach(function (e) {
        var tag = n.outputMode === 'custom' ? (e.splitGroup || '').trim() : '_all';
        if (!tag) return;
        (groups[tag] = groups[tag] || []).push(e);
      });
      Object.keys(groups).forEach(function (k) {
        var g = groups[k];
        if (g.length < 2) return;
        var sx = 0, sy = 0;
        g.forEach(function (e) {
          var t = nodeById(e.to), p = e.bend || t;
          var dx = p.x - n.x, dy = p.y - n.y, L = Math.hypot(dx, dy) || 1;
          sx += dx / L; sy += dy / L;
        });
        var L = Math.hypot(sx, sy) || 1;
        var bp = Sym.boundaryPoint(n, n.x + sx / L * 100, n.y + sy / L * 100);
        out.push('<text class="split-tag" x="' + (bp.x + sx / L * 16) + '" y="' + (bp.y + sy / L * 16 + 12) + '" text-anchor="middle">split</text>');
      });
    });
    return out.join('');
  }

  /* ------------------------------------------------------------- palette */
  function renderPalette() {
    var groups = {};
    Sym.PALETTE.forEach(function (p, i) { (groups[p.group] = groups[p.group] || []).push({ p: p, i: i }); });
    var html = '<div class="pal-grid"><div class="pal-item pal-tool" data-tool="connect" title="Pathway tool: click a component, then the one it flows to (or drag from the blue dot on any component)">' +
      '<svg viewBox="-30 -10 60 20" style="width:34px;height:16px"><path d="M-26,0 L22,0" stroke="#333" stroke-width="2.5" marker-end="url(#arr)"/></svg><span>Pathway</span></div>' +
      '<div class="pal-item pal-tool" data-tool="control" title="Control line: click a storage, then the switch or interaction it controls. The switch reads the quantity stored; no energy or emergy flows along the line">' +
      '<svg viewBox="-30 -10 60 20" style="width:34px;height:16px"><path d="M-26,0 L22,0" stroke="#7a3d00" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="0.1 6" marker-end="url(#arr-control)"/></svg><span>Control</span></div></div>';
    Object.keys(groups).forEach(function (g) {
      html += '<h3>' + esc(g) + '</h3><div class="pal-grid">';
      groups[g].forEach(function (o) {
        var p = o.p;
        var n = { type: p.type, w: p.w, h: p.h, icon: p.icon, filled: p.filled, shape: p.shape, label: p.label };
        var s = Math.min(46 / n.w, 32 / n.h, 1);
        if (p.type === 'boundary') { n = { type: 'boundary', shape: p.shape, w: 70, h: 54 }; s = 0.62; }
        if (p.type === 'label') { n = { type: 'label', w: 60, h: 20 }; }
        var inner = (Sym.SHAPES[n.type])(n);
        if (p.type === 'junction') inner = '<path d="M-22,0 L18,0 M0,0 L16,14" fill="none" stroke="#333" stroke-width="1.8" marker-end="url(#arr)"/><circle r="4" fill="#111"/>';
        if (p.type === 'export') inner = '<path d="M-22,0 L14,0" stroke="#333" stroke-width="2" marker-end="url(#arr)"/>';
        if (p.type === 'label') inner = '<text y="5" text-anchor="middle" font-size="15" font-weight="600">Aa</text>';
        html += '<div class="pal-item" draggable="true" data-pal="' + o.i + '" title="' + esc(p.title || p.label) + '">' +
          '<svg viewBox="-26 -19 52 38"><g transform="scale(' + s + ')">' + inner + '</g></svg><span>' + esc(p.title || p.label) + '</span></div>';
      });
      html += '</div>';
    });
    $('palette').innerHTML = html;
  }

  function setArmed(a) {
    armed = a;
    connectFrom = null;
    document.querySelectorAll('.pal-item').forEach(function (el) {
      var on = a && ((a.tool && el.dataset.tool === a.tool) || (a.pal != null && el.dataset.pal == a.pal));
      el.classList.toggle('armed', !!on);
    });
    svg.classList.toggle('placing', !!a);
    if (!a) hint('');
    else if (a.tool === 'control') hint('Click the storage (or other component) to read, then the switch or interaction it controls. Esc to stop.');
    else if (a.tool === 'connect') hint('Click the component the flow comes from, then the one it goes to. Esc to stop.');
    else hint('Click on the canvas to place ' + (Sym.PALETTE[a.pal].title || Sym.PALETTE[a.pal].label) + '. Esc to cancel.');
  }

  var hintTimer = null;
  function hint(text, ms) {
    var el = $('hint');
    clearTimeout(hintTimer);
    if (!text) { el.classList.remove('show'); return; }
    el.textContent = text; el.classList.add('show');
    if (ms) hintTimer = setTimeout(function () { el.classList.remove('show'); }, ms);
  }

  function findUEV(name) {
    var it = LIB.items.filter(function (x) { return x.item === name; });
    return it[0] || null;
  }

  function addNodeFromPalette(i, x, y) {
    var p = Sym.PALETTE[i];
    checkpoint();
    var n = { id: uid('n'), type: p.type, x: snap(x), y: snap(y), w: p.w, h: p.h, label: p.label || '' };
    if (p.icon) n.icon = p.icon;
    if (p.filled) n.filled = true;
    if (p.shape) n.shape = p.shape;
    if (p.fn) applyPreset(n, p.fn);
    if (p.type === 'source') {
      n.unit = 'J'; n.category = 'R'; n.amount = '';
      var pr = p.preset || {};
      if (pr.unit) n.unit = pr.unit;
      if (pr.category) n.category = pr.category;
      if (pr.globalRenewable) n.globalRenewable = true;
      if (pr.uevKey) {
        var u = findUEV(pr.uevKey);
        if (u) applyUEV(n, u);
      }
    }
    if (p.type === 'boundary') { n.x = snap(x); n.y = snap(y); }
    model.nodes.push(n);
    sel = { nodes: [n.id], edge: null };
    update();
    return n;
  }

  function applyPreset(n, key) {
    var list = Sym.FUNCTIONS[n.type] || [];
    var pre = list.filter(function (x) { return x.key === key; })[0];
    n.fn = key;
    if (!pre) return;
    if (key !== 'custom' || !n.equation) n.equation = pre.equation;
    if (key !== 'custom' || !n.params) n.params = pre.params;
    delete n.glyph;
  }

  function applyUEV(n, u) {
    n.uev = u.uev;
    n.uevUnit = u.unit;
    n.uevRef = u.ref;
    n.uevItem = u.item;
    var m = /^sej\/(.+)$/.exec(u.unit || '');
    if (m) n.unit = m[1];
  }

  function snap(v) { return Math.round(v / 10) * 10; }

  /* -------------------------------------------------------- interactions */
  function toWorld(evt) {
    var r = svg.getBoundingClientRect();
    return { x: (evt.clientX - r.left - view.x) / view.k, y: (evt.clientY - r.top - view.y) / view.k };
  }

  function nodeAt(pt, exclude) {
    for (var i = model.nodes.length - 1; i >= 0; i--) {
      var n = model.nodes[i];
      if (isFrame(n) || n.type === 'label' || n.id === exclude) continue;
      var pad = 6;
      if (Math.abs(pt.x - n.x) <= n.w / 2 + pad && Math.abs(pt.y - n.y) <= n.h / 2 + pad) return n;
    }
    return null;
  }

  function addEdge(fromId, toId, kind) {
    if (fromId === toId) return null;
    var from = nodeById(fromId), to = nodeById(toId);
    if (!from || !to) return null;
    if (to.type === 'source') { hint('Pathways cannot flow into a source. Draw them from the source outward.', 3500); return null; }
    if (from.type === 'export' || from.type === 'sink') { hint('Outputs and heat sinks end pathways; draw from another component.', 3500); return null; }
    if (kind === 'control' && !hasEquationSlot(to)) { hint('A control line goes to a switch, interaction or other component with an equation.', 3500); return null; }
    checkpoint();
    var e = { id: uid('e'), from: fromId, to: toId, kind: kind || 'energy', energy: '', var: Eng.nextInputName(model, toId) };
    // a new branch of a split starts with half of what is left, so that the other blank branch keeps the rest
    if (from.type === 'junction' && kind !== 'control') {
      var sib = model.edges.filter(function (x) { return x.from === fromId && x.kind !== 'control'; });
      if (sib.length) { e.kind = sib[0].kind; if (sib[0].unit) e.unit = sib[0].unit; if (sib[0].timeUnit) e.timeUnit = sib[0].timeUnit; }
      var open = sib.filter(function (x) { return isBlank(x.energy); })[0];
      if (open) {
        var left = flowValue(open) / results.flows.nodes[fromId];
        e.energy = (left > 0 && left <= 1 ? +(50 * left).toPrecision(4) : 50) + '%';
      }
    }
    model.edges.push(e);
    sel = { nodes: [], edge: e.id };
    update();
    return e;
  }

  /** Put a split point on a pathway and start drawing the branch from it. */
  function splitPathway(e) {
    var a = nodeById(e.from), b = nodeById(e.to), g = edgeGeom(e, 0);
    if (!a || !b || !g) return;
    checkpoint();
    var n = { id: uid('n'), type: 'junction', x: snap(g.mid.x), y: snap(g.mid.y), w: 9, h: 9, label: '' };
    // keep level pathways level
    if (Math.abs(a.y - b.y) < 12 && !e.bend) n.y = Math.round(g.mid.y);
    model.nodes.push(n);
    var rest = { id: uid('e'), from: n.id, to: e.to, kind: e.kind, energy: '', var: e.var || inputName(e) };
    if (e.unit) rest.unit = e.unit;
    if (e.timeUnit) rest.timeUnit = e.timeUnit;
    e.to = n.id; delete e.bend; delete e.var;
    model.edges.splice(model.edges.indexOf(e) + 1, 0, rest); // keeps the order of input arms
    setArmed({ tool: 'connect' });
    connectFrom = n.id;
    sel = { nodes: [n.id], edge: null };
    update();
    hint('Split added. Click the component the new branch goes to, or press Esc and draw it later from the blue dot.');
  }

  function clearSelection() { sel = { nodes: [], edge: null }; }

  function deleteSelection() {
    if (!sel.nodes.length && !sel.edge) return;
    checkpoint();
    if (sel.edge) model.edges = model.edges.filter(function (e) { return e.id !== sel.edge; });
    if (sel.nodes.length) {
      var gone = {};
      sel.nodes.forEach(function (id) { gone[id] = 1; });
      model.nodes = model.nodes.filter(function (n) { return !gone[n.id]; });
      model.edges = model.edges.filter(function (e) { return !gone[e.from] && !gone[e.to]; });
    }
    clearSelection(); update();
  }

  function duplicateSelection() {
    if (!sel.nodes.length) return;
    checkpoint();
    var map = {}, added = [];
    sel.nodes.forEach(function (id) {
      var n = JSON.parse(JSON.stringify(nodeById(id)));
      map[id] = n.id = uid('n'); n.x += 30; n.y += 30;
      model.nodes.push(n); added.push(n.id);
    });
    model.edges.slice().forEach(function (e) {
      if (map[e.from] && map[e.to]) {
        var c = JSON.parse(JSON.stringify(e)); c.id = uid('e'); c.from = map[e.from]; c.to = map[e.to];
        if (c.bend) { c.bend.x += 30; c.bend.y += 30; }
        model.edges.push(c);
      }
    });
    sel = { nodes: added, edge: null }; update();
  }

  function onPointerDown(evt) {
    if (evt.button === 1 || (evt.button === 0 && evt.altKey)) { startPan(evt); return; }
    if (evt.button !== 0) return;
    var t = evt.target;
    var pt = toWorld(evt);
    var conn = t.closest('[data-connector]');
    var resize = t.closest('[data-resize]');
    var bend = t.closest('[data-bend]');
    var nodeEl = t.closest('[data-node]');
    var edgeEl = t.closest('[data-edge]');

    if (armed && armed.pal != null) {
      addNodeFromPalette(armed.pal, pt.x, pt.y);
      if (!evt.shiftKey) setArmed(null);
      return;
    }
    if (armed && armed.tool) {
      var target = nodeEl ? nodeById(nodeEl.dataset.node) : nodeAt(pt);
      if (target && isFrame(target)) target = null;
      if (!target) { setArmed(null); return; }
      if (!connectFrom) { connectFrom = target.id; sel = { nodes: [target.id], edge: null }; renderCanvas(); hint('Now click the component it flows to.'); }
      else { var e = addEdge(connectFrom, target.id, armed.tool === 'control' ? 'control' : null); connectFrom = null; if (e) hint((armed.tool === 'control' ? 'Control line' : 'Pathway') + ' added. Click another start component, or Esc.'); }
      return;
    }
    if (conn) {
      drag = { type: 'connect', from: conn.dataset.connector, start: pt };
      svg.setPointerCapture(evt.pointerId);
      return;
    }
    if (resize) {
      var rn = nodeById(resize.dataset.resize);
      drag = { type: 'resize', id: rn.id, start: pt, w0: rn.w, h0: rn.h, x0: rn.x, y0: rn.y, moved: false };
      svg.setPointerCapture(evt.pointerId);
      return;
    }
    if (bend) {
      drag = { type: 'bend', id: bend.dataset.bend, moved: false };
      svg.setPointerCapture(evt.pointerId);
      return;
    }
    if (nodeEl) {
      var id = nodeEl.dataset.node;
      if (evt.shiftKey || evt.ctrlKey || evt.metaKey) {
        var i = sel.nodes.indexOf(id);
        if (i >= 0) sel.nodes.splice(i, 1); else sel.nodes.push(id);
        sel.edge = null;
      } else if (sel.nodes.indexOf(id) < 0) {
        sel = { nodes: [id], edge: null };
      }
      var starts = {};
      sel.nodes.forEach(function (nid) { var n = nodeById(nid); if (n) starts[nid] = { x: n.x, y: n.y }; });
      // moving a boundary does not drag what is inside it; select those too if you want to move them together
      drag = { type: 'move', start: pt, starts: starts, moved: false, edgeBends: bendStarts() };
      svg.setPointerCapture(evt.pointerId);
      renderCanvas(); renderInspector(); renderBottom();
      return;
    }
    if (edgeEl) {
      sel = { nodes: [], edge: edgeEl.dataset.edge };
      renderCanvas(); renderInspector(); renderBottom();
      return;
    }
    // empty canvas
    if (evt.shiftKey) {
      drag = { type: 'rubber', start: pt, cur: pt };
      svg.setPointerCapture(evt.pointerId);
      return;
    }
    startPan(evt, true);
  }

  function bendStarts() {
    var moving = {}; sel.nodes.forEach(function (id) { moving[id] = 1; });
    var out = {};
    model.edges.forEach(function (e) { if (e.bend && moving[e.from] && moving[e.to]) out[e.id] = { x: e.bend.x, y: e.bend.y }; });
    return out;
  }

  function startPan(evt, deselectOnClick) {
    drag = { type: 'pan', sx: evt.clientX, sy: evt.clientY, vx: view.x, vy: view.y, moved: false, deselect: !!deselectOnClick };
    svg.classList.add('panning');
    svg.setPointerCapture(evt.pointerId);
  }

  function onPointerMove(evt) {
    if (!drag) return;
    var pt = toWorld(evt);
    if (drag.type === 'pan') {
      var dx = evt.clientX - drag.sx, dy = evt.clientY - drag.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      view.x = drag.vx + dx; view.y = drag.vy + dy; applyView();
    } else if (drag.type === 'move') {
      var mx = pt.x - drag.start.x, my = pt.y - drag.start.y;
      if (!drag.moved && Math.abs(mx) + Math.abs(my) < 2) return;
      if (!drag.moved) { checkpoint(); drag.moved = true; }
      var free = evt.altKey;
      Object.keys(drag.starts).forEach(function (id) {
        var n = nodeById(id), s = drag.starts[id];
        n.x = free ? s.x + mx : snap(s.x + mx); n.y = free ? s.y + my : snap(s.y + my);
      });
      var first = nodeById(Object.keys(drag.starts)[0]), s0 = drag.starts[first.id];
      var ddx = first.x - s0.x, ddy = first.y - s0.y;
      Object.keys(drag.edgeBends).forEach(function (eid) {
        var e = edgeById(eid), b = drag.edgeBends[eid];
        e.bend = { x: b.x + ddx, y: b.y + ddy };
      });
      renderCanvas();
    } else if (drag.type === 'resize') {
      if (!drag.moved) { checkpoint(); drag.moved = true; }
      var n = nodeById(drag.id);
      var w = Math.max(16, drag.w0 + (pt.x - drag.start.x) * 2), h = Math.max(12, drag.h0 + (pt.y - drag.start.y) * 2);
      if (n.type === 'source' && !evt.shiftKey) { w = h = Math.max(w, h); }
      n.w = Math.round(w); n.h = Math.round(h);
      renderCanvas();
    } else if (drag.type === 'bend') {
      if (!drag.moved) { checkpoint(); drag.moved = true; }
      var e = edgeById(drag.id);
      e.bend = { x: Math.round(pt.x), y: Math.round(pt.y) };
      renderCanvas();
    } else if (drag.type === 'connect') {
      var a = nodeById(drag.from);
      var target = nodeAt(pt, drag.from);
      var end = target ? endPoint(target, a.x, a.y) : pt;
      var p0 = Sym.boundaryPoint(a, end.x, end.y);
      layers.overlay.innerHTML = '<path class="ghost-edge" d="M' + p0.x + ',' + p0.y + ' L' + end.x + ',' + end.y + '" marker-end="url(#arr)"/>';
    } else if (drag.type === 'rubber') {
      drag.cur = pt;
      var x = Math.min(drag.start.x, pt.x), y = Math.min(drag.start.y, pt.y);
      layers.overlay.innerHTML = '<rect class="rubber" x="' + x + '" y="' + y + '" width="' + Math.abs(pt.x - drag.start.x) + '" height="' + Math.abs(pt.y - drag.start.y) + '"/>';
    }
  }

  function onPointerUp(evt) {
    if (!drag) return;
    var d = drag; drag = null;
    svg.classList.remove('panning');
    layers.overlay.innerHTML = '';
    var pt = toWorld(evt);
    if (d.type === 'pan') {
      if (!d.moved && d.deselect) { clearSelection(); renderCanvas(); renderInspector(); renderBottom(); }
    } else if (d.type === 'connect') {
      var target = nodeAt(pt, d.from);
      if (target) addEdge(d.from, target.id);
      else if (Math.hypot(pt.x - d.start.x, pt.y - d.start.y) > 30) hint('Release the pathway over another component to connect it.', 2500);
    } else if (d.type === 'rubber') {
      var x0 = Math.min(d.start.x, pt.x), x1 = Math.max(d.start.x, pt.x), y0 = Math.min(d.start.y, pt.y), y1 = Math.max(d.start.y, pt.y);
      sel = { nodes: model.nodes.filter(function (n) { return n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1; }).map(function (n) { return n.id; }), edge: null };
      renderCanvas(); renderInspector(); renderBottom();
    } else if (d.moved) {
      update();
    }
  }

  function onWheel(evt) {
    evt.preventDefault();
    var r = svg.getBoundingClientRect();
    var sx = evt.clientX - r.left, sy = evt.clientY - r.top;
    var k = Math.min(4, Math.max(0.2, view.k * Math.exp(-evt.deltaY * 0.0015)));
    view.x = sx - (sx - view.x) * k / view.k;
    view.y = sy - (sy - view.y) * k / view.k;
    view.k = k; applyView();
  }

  function fitView() {
    if (!model.nodes.length) { view = { x: 40, y: 20, k: 1 }; applyView(); return; }
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    model.nodes.forEach(function (n) {
      x0 = Math.min(x0, n.x - n.w / 2); x1 = Math.max(x1, n.x + n.w / 2 + 40);
      y0 = Math.min(y0, n.y - n.h / 2 - 10); y1 = Math.max(y1, n.y + n.h / 2 + 40);
    });
    model.edges.forEach(function (e) { if (e.bend) { x0 = Math.min(x0, e.bend.x); x1 = Math.max(x1, e.bend.x); y0 = Math.min(y0, e.bend.y); y1 = Math.max(y1, e.bend.y); } });
    var r = svg.getBoundingClientRect(), pad = 30;
    var k = Math.min((r.width - 2 * pad) / (x1 - x0), (r.height - 2 * pad) / (y1 - y0), 1.6);
    view.k = Math.max(0.2, k);
    view.x = (r.width - (x1 - x0) * view.k) / 2 - x0 * view.k;
    view.y = (r.height - (y1 - y0) * view.k) / 2 - y0 * view.k;
    applyView();
  }

  /* ------------------------------------------------------------ inspector */
  function field(label, control, help) {
    return '<div class="field"><label>' + label + '</label>' + control + (help ? '<div class="help">' + help + '</div>' : '') + '</div>';
  }
  function inp(prop, value, attrs) {
    return '<input data-prop="' + prop + '" value="' + esc(value == null ? '' : value) + '" ' + (attrs || '') + '>';
  }
  function selectBox(prop, value, options) {
    return '<select data-prop="' + prop + '">' + options.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(value) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('') + '</select>';
  }
  function check(prop, value, text) {
    return '<label class="check"><input type="checkbox" data-prop="' + prop + '"' + (value ? ' checked' : '') + '><span>' + text + '</span></label>';
  }

  function renderInspector() {
    var el = $('inspector');
    if (sel.edge) { el.innerHTML = edgeInspector(edgeById(sel.edge)); return; }
    if (sel.nodes.length === 1) { el.innerHTML = nodeInspector(nodeById(sel.nodes[0])); return; }
    if (sel.nodes.length > 1) {
      el.innerHTML = '<h2>' + sel.nodes.length + ' items selected</h2><p class="small muted">Drag any of them to move the group. ' +
        '<kbd>Ctrl</kbd>+<kbd>D</kbd> duplicates, <kbd>Delete</kbd> removes.</p><div class="btnrow"><button data-act="delete">Delete</button><button data-act="duplicate">Duplicate</button></div>';
      return;
    }
    el.innerHTML = modelInspector();
  }

  function modelInspector() {
    var nSrc = model.nodes.filter(function (n) { return n.type === 'source'; }).length;
    return '<h2>Diagram</h2>' +
      field('Title', '<input data-mprop="title" value="' + esc(model.title) + '">') +
      field('Time unit of flows', '<select data-mprop="timeUnit">' + ['yr', 'day', 'hr', 's', 'time'].map(function (u) {
        return '<option' + (model.timeUnit === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select>',
        'Results are in this unit (sej' + perTime() + '). Any pathway or source can be entered in another one, such as J/s, and is converted (1 yr = 365 days).' + (model.timeUnit === 'time' ? ' "time" is generic and is never converted.' : '')) +
      field('Constants and variables for the diagram', '<textarea data-mprop="params" placeholder="e.g. k = 0.002&#10;T = 20">' + esc(model.params || '') + '</textarea>',
        'Names you can use in any equation, one per line: name = value. A value can be a formula using the names of storages and sources, e.g. <code>R = J/(1 + k*Q)</code>; it then changes with them.') +
      '<h4>Baseline</h4><p class="small">UEVs in the library are relative to the <b>1.20E25 sej/yr</b> global emergy baseline (Brown et al. 2016). ' +
      'Convert values taken from older sources with the converter on each source.</p>' +
      '<h4>Getting started</h4><ol class="small" style="padding-left:18px;line-height:1.45">' +
      '<li>Drag symbols from the left onto the canvas.</li>' +
      '<li>Drag from the blue dot on a symbol to another symbol to draw a pathway.</li>' +
      '<li>Give each source an amount and a UEV (pick from the library).</li>' +
      '<li>Give pathways their energy flows; mark splits and co-products on components with more than one output.</li>' +
      '<li>Switch the view between Energy, Emergy and Transformity, and read the evaluation table below.</li></ol>' +
      '<p class="small muted">' + model.nodes.length + ' symbols, ' + model.edges.length + ' pathways, ' + nSrc + ' sources. ' +
      'Your work is kept in this browser automatically; use Save to keep a file.</p>';
  }

  function nodeInspector(n) {
    var h = '<h2>' + esc(Sym.TYPE_NAMES[n.type] || n.type) + '</h2>';
    h += field('Label', n.type === 'label'
      ? '<textarea data-prop="label">' + esc(n.label) + '</textarea>'
      : inp('label', n.label, 'placeholder="Name"'), n.type === 'label' ? '' : 'Use \\n in a label for a line break.');
    if (n.type === 'source') {
      h += field('Icon', selectBox('icon', n.icon || 'generic', Object.keys(Sym.ICONS).filter(function (k) { return k !== 'people'; }).map(function (k) { return [k, Sym.ICONS[k].name]; })));
      h += '<h4>Input</h4>';
      h += '<div class="row3">' + field(n.constantForce ? 'Force' : 'Amount', inp('amount', n.amount, 'inputmode="decimal" placeholder="e.g. 3.6E12"')) +
           field('Unit', inp('unit', n.unit || 'J', 'placeholder="J, kg, $"')) + (n.constantForce ? field('Name', inp('varName', n.varName, 'placeholder="e.g. E"')) : field('Time', timeSelect(n))) + '</div>' +
           '<div class="help" id="amountNote">' + amountNote(n) + '</div>' +
           (n.constantForce ? '' : field('Name in equations', inp('varName', n.varName, 'placeholder="optional, e.g. J"'))) +
           check('constantForce', n.constantForce, 'Constant force (unlimited): supplies whatever its pathways draw');
      h += field('UEV (sej per ' + esc(n.unit || 'unit') + ')', inp('uev', n.uev, 'inputmode="decimal" placeholder="e.g. 23460"'),
            n.uevItem ? 'From library: <b>' + esc(n.uevItem) + '</b> ' + esc(n.uevUnit || '') + (n.uevRef ? ' – ' + esc(n.uevRef) : '') : '');
      h += '<div class="btnrow"><button data-act="pick-uev">Pick UEV from library…</button><button data-act="convert-uev">Convert baseline…</button></div>';
      h += field('Reference', inp('uevRef', n.uevRef, 'placeholder="Source of the UEV"'));
      h += '<h4>Evaluation category</h4>';
      h += field('Category', selectBox('category', n.category || 'R', [['R', 'R – local renewable'], ['N', 'N – local nonrenewable'], ['M', 'M – purchased materials & energy'], ['S', 'S – purchased services & labor']]));
      h += field('Renewable fraction', inp('renewableFraction', n.renewableFraction, 'inputmode="decimal" placeholder="' + ((n.category || 'R') === 'R' ? '1' : '0') + '"'),
            'Share of this input that is renewable (0–1). Blank uses 1 for R and 0 otherwise.');
      h += check('globalRenewable', n.globalRenewable, 'Co-product of the global renewable flows (sun, wind, rain, tide…). Only the largest of these is counted.');
    }
    if (n.type === 'consumer') h += check('filled', n.filled, 'Show as people (filled hexagon)');
    if (hasEquationSlot(n)) h += equationSection(n);
    if (n.type === 'storage') {
      h += '<h4>Stock</h4><div class="row3">' + field('Quantity now', inp('quantity', n.quantity, 'inputmode="decimal" placeholder="5000"')) +
        field('Unit', inp('unit', n.unit, 'placeholder="' + esc(Eng.storageUnit(model, n)) + '"')) +
        field('Name', inp('varName', n.varName, 'placeholder="e.g. Q"')) + '</div>' +
        '<div class="help" style="margin-top:-4px">The starting quantity for a simulation. On pathways leaving this storage use Q, e.g. <code>=0.1*Q</code>; the name lets other equations use it too.</div>' +
        '<div id="stockBalance">' + balanceHtml(n) + '</div>';
    }
    if (n.type === 'boundary') h += field('Shape', selectBox('shape', n.shape || 'box', [['house', 'House'], ['box', 'Box']]));
    if (n.type === 'export') h += field('Unit of the output flow', inp('unit', n.unit || '', 'placeholder="from the pathway"'));
    if (n.type === 'junction') h += '<p class="small muted">A plain split or merge, with no transformation (Odum 1983, Figs. 8-1a, 8-6). Flows coming in add; the branches share them out, and emergy divides in the same proportion, so the transformity does not change. Select a branch to set its share.</p><div id="junctionTable">' + junctionHtml(n) + '</div>';
    h += outputsSection(n);
    if (n.type !== 'junction') h += '<h4>Size</h4><div class="row2">' + field('Width', inp('w', n.w, 'inputmode="numeric"')) + field('Height', inp('h', n.h, 'inputmode="numeric"')) + '</div>';
    h += '<div id="nodeResults">' + nodeResultsHtml(n) + '</div>';
    h += '<div class="btnrow" style="margin-top:14px"><button data-act="duplicate">Duplicate</button><button data-act="delete" class="danger">Delete</button></div>';
    return h;
  }

  function equationSection(n) {
    var primary = n.type === 'interaction' || n.type === 'switch';
    var pre = presetFor(n);
    var ins = model.edges.filter(function (e) { return e.to === n.id; });
    var h = '';
    if (primary) {
      h += '<h4>Function</h4>' + field('Type', selectBox('fn', n.fn || 'custom', (Sym.FUNCTIONS[n.type] || []).map(function (f) { return [f.key, f.name]; })),
        pre ? esc(pre.note) : '');
    }
    var body = field('Output equation  J =', inp('equation', n.equation, 'spellcheck="false" placeholder="e.g. k*A*B" class="mono"'),
      'Use the input names below, constants, + − * / ^, min, max, exp, ln, sqrt, and if(condition, a, b).') +
      field('Constants', '<textarea data-prop="params" spellcheck="false" class="mono" placeholder="k = 0.002&#10;T = 20" style="min-height:52px">' + esc(n.params || '') + '</textarea>', 'One per line: name = value.');
    body += '<div class="field"><label>Inputs</label>';
    if (!ins.length) body += '<div class="help">Draw pathways into this ' + esc(Sym.TYPE_NAMES[n.type].toLowerCase()) + '; each gets a name (A, B, …).</div>';
    else body += '<table class="small arms">' + ins.map(function (e) {
      var f = nodeById(e.from), v = flowValue(e);
      return '<tr><td style="width:52px"><input data-edgeprop="var" data-eid="' + e.id + '" value="' + esc(inputName(e)) + '" class="mono"></td>' +
        '<td>from ' + esc(f ? f.label || Sym.TYPE_NAMES[f.type] : '?') + '</td><td class="num">' + (isFinite(v) ? fmt(v) : '<span class="muted">no flow</span>') + '</td></tr>';
    }).join('') + '</table>';
    body += '</div>';
    if (n.type === 'interaction') body += field('Symbol text', inp('glyph', n.glyph, 'placeholder="' + esc(pre ? pre.glyph : 'f') + '" style="width:70px"'), 'Shown inside the interaction symbol, as in Odum\'s Fig. 8-1.');
    body += check('hideEquation', n.hideEquation, 'Hide the equation on the diagram');
    body += '<div id="eqResult">' + eqResultHtml(n) + '</div>';
    if (primary) return h + body;
    return '<details' + (n.equation ? ' open' : '') + ' class="eq-details"><summary>Output equation (optional)</summary>' + body + '</details>';
  }

  function eqResultHtml(n) {
    if (!n.equation || !String(n.equation).trim() || !results || !results.flows) return '';
    var J = results.flows.nodes[n.id], errs = results.flows.nodeErrors[n.id];
    if (errs && errs.length) return '<div class="eq-result bad">' + esc(errs.join('; ')) + '</div>';
    var out = emergyOuts(n);
    var unit = out.length ? edgeUnit(out[0]) : '';
    return '<div class="eq-result">J = <b>' + fmt(J) + '</b> ' + esc(unit) + perTime() +
      (out.length === 1 && String(out[0].energy == null ? '' : out[0].energy).trim() === '' ? ' <span class="muted">→ output pathway</span>' : '') + '</div>';
  }

  function emergyOuts(n) {
    return model.edges.filter(function (e) { var t = nodeById(e.to); return e.from === n.id && e.kind !== 'money' && e.kind !== 'control' && t && t.type !== 'sink'; });
  }

  function outputsSection(n) {
    var outs = emergyOuts(n);
    if (outs.length < 2 || n.type === 'junction') return '';
    var mode = n.outputMode || 'split';
    var h = '<h4>Outputs (' + outs.length + ' pathways)</h4>';
    h += field('How emergy leaves this component', selectBox('outputMode', mode, [
      ['split', 'Split – same kind of flow, emergy divides by energy'],
      ['coproduct', 'Co-products – each output carries all the emergy'],
      ['custom', 'Mixed – set a split group on each pathway']]),
      mode === 'custom' ? 'Pathways with the same split group divide that share of the emergy by energy; a pathway with no group is a co-product.' :
      (mode === 'coproduct' ? 'Different products made by one process (e.g. wood and leaf litter). Where co-products meet again, only the largest is counted.' :
      'Branches of one flow (e.g. water to two uses). Each branch gets emergy in proportion to its energy.'));
    if (mode === 'custom') {
      h += '<table class="small" style="width:100%">' + outs.map(function (e) {
        var t = nodeById(e.to);
        return '<tr><td>→ ' + esc(t.label || Sym.TYPE_NAMES[t.type]) + ' <span class="muted">(' + (isFinite(flowValue(e)) ? fmt(flowValue(e)) : 'no energy') + ')</span></td>' +
          '<td style="width:70px"><input data-edgeprop="splitGroup" data-eid="' + e.id + '" value="' + esc(e.splitGroup || '') + '" placeholder="co-prod."></td></tr>';
      }).join('') + '</table>';
    }
    return h;
  }

  function nodeResultsHtml(n) {
    if (!results || n.type === 'boundary' || n.type === 'label') return '';
    var r = results.nodes[n.id];
    if (!r) return '';
    var h = '<h4>Results</h4><div class="result-box">';
    if (n.type === 'source') {
      var info = results.sourceInfo[n.id] || {};
      h += '<div class="muted small">Emergy input = amount × UEV</div><div class="big">' + fmt(info.emergy) + ' sej' + perTime() + '</div>';
    } else {
      h += '<div class="muted small">Emergy to ' + esc(n.label || 'this component') + ' (empower)</div><div class="big">' + fmt(r.empower) + ' sej' + perTime() + '</div>';
      var by = Object.keys(r.bySource);
      if (by.length) {
        h += '<table>' + by.map(function (sid) { var s = nodeById(sid); return '<tr><td>from ' + esc(s ? s.label || s.id : sid) + '</td><td>' + fmt(r.bySource[sid]) + '</td></tr>'; }).join('') + '</table>';
      }
      h += '<div class="btnrow"><button data-act="show-tracks">Show tracks</button></div>';
    }
    return h + '</div>';
  }

  function amountNote(n) {
    var info = results && results.sourceInfo[n.id];
    if (n.constantForce) return 'A force, such as a concentration, used in equations by its name. The emergy comes from the flows drawn' + (info && isFinite(info.amount) ? ': <b>' + fmt(info.amount) + ' ' + esc(n.unit || 'J') + perTime() + '</b>.' : '; give each pathway a flow, e.g. <code>=k*' + esc(n.varName || 'E') + '*Q</code>.');
    if (!info || !isFinite(info.amount)) return 'Leave blank to use the sum of the pathways leaving this source.';
    if (!isFinite(num(n.amount))) return 'Sum of its pathways: <b>' + fmt(shownFlow(n, info.amount)) + ' ' + esc(n.unit || 'J') + perOwnTime(n) + '</b>.';
    return ownTime(n) !== model.timeUnit ? '= <b>' + fmt(info.amount) + ' ' + esc(n.unit || 'J') + perTime() + '</b>' : '';
  }

  function balanceHtml(n) {
    if (!results || !results.flows) return '';
    var b = Eng.storageBalances(model, results.flows.edges).filter(function (x) { return x.id === n.id; })[0];
    if (!b) return '';
    var u = ' ' + esc(b.unit) + perTime(), row = function (k, v) { return '<tr><td>' + k + '</td><td>' + v + '</td></tr>'; };
    return '<div class="result-box"><div class="muted small">At this quantity</div><table>' + row('Inflow', fmt(b.inflow) + u) + row('Outflow, with heat losses', fmt(b.outflow) + u) +
      row('<b>Net change</b>', '<b>' + (b.net > 0 ? '+' : '') + fmt(b.net) + u + '</b>') + (isFinite(b.turnover) ? row('Turnover time, Q ÷ outflow', fmt(b.turnover) + ' ' + model.timeUnit) : '') + '</table>' +
      (b.unknown.length ? '<div class="small muted">' + b.unknown.length + ' pathway' + (b.unknown.length > 1 ? 's have' : ' has') + ' no flow and ' + (b.unknown.length > 1 ? 'are' : 'is') + ' left out.</div>' : '') +
      (b.otherUnits.length ? '<div class="small muted">Pathways in ' + esc(b.otherUnits.join(', ')) + ' are left out.</div>' : '') +
      '<div class="btnrow"><button data-act="show-simulation">Show over time</button></div></div>';
  }

  function junctionHtml(n) {
    var line = function (e, other, sign) {
      var v = flowValue(e);
      return '<tr class="clickable" data-select-edge="' + e.id + '"><td>' + sign + ' ' + esc(placeName(nodeById(other))) + '</td><td>' + (isFinite(v) ? fmt(shownFlow(e, v)) + ' ' + esc(edgeUnit(e)) + perOwnTime(e) : '<span class="muted">no flow</span>') + '</td></tr>';
    };
    return '<div class="result-box"><table>' + model.edges.filter(function (e) { return e.to === n.id; }).map(function (e) { return line(e, e.from, 'from'); }).join('') +
      model.edges.filter(function (e) { return e.from === n.id; }).map(function (e) { return line(e, e.to, '→'); }).join('') + '</table></div>';
  }

  /** How a branch is set: remainder, share, fixed or formula. */
  function branchMode(e) {
    var t = isBlank(e.energy) ? '' : String(e.energy).trim();
    return !t ? 'rest' : /%$/.test(t) ? 'share' : /^=/.test(t) ? 'formula' : 'fixed';
  }

  function edgeInspector(e) {
    var a = nodeById(e.from), b = nodeById(e.to);
    var h = '<h2>Pathway</h2><p class="small">' + esc(placeName(a)) + ' → ' + esc(placeName(b)) + '</p>';
    h += field('Label', inp('label', e.label, 'placeholder="optional name"'));
    h += field('Kind', selectBox('kind', e.kind || 'energy', [['energy', 'Energy'], ['material', 'Material'], ['information', 'Information (dashed)'], ['control', 'Control (dotted; reads a value, no flow)'], ['money', 'Money (no emergy is tracked)']]));
    var fv = flowValue(e), isBranch = a && a.type === 'junction', mode = isBranch ? branchMode(e) : '';
    if (e.kind === 'control') isBranch = false;
    if (isBranch) h += field('This branch carries', '<select data-branch="1">' + [['rest', 'What is left (J1 − J2)'], ['share', 'A share of the flow (k·J0)'], ['fixed', 'A fixed flow'], ['formula', 'A formula']].map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === mode ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>');
    var flowInput = mode === 'share' ? field('Share, %', '<input data-share="1" inputmode="decimal" value="' + esc(parseFloat(e.energy)) + '">')
      : field('Flow', inp('energy', e.energy, 'placeholder="' + (isBlank(e.energy) && isFinite(fv) ? esc(fmt(shownFlow(e, fv))) : (isBranch ? '' : '1.2E10')) + '"' + (mode === 'rest' ? ' readonly title="Set by what is left; change the choice above to enter a flow"' : '')));
    var reads = e.kind === 'control' && a && (a.type === 'storage' || a.type === 'source' || a.type === 'junction' || a.equation);
    if (!reads) h += '<div class="row3">' + flowInput + field('Unit', inp('unit', e.unit || '', 'placeholder="' + esc(edgeUnit(e)) + '"')) + field('Time', timeSelect(e)) + '</div>';
    h += '<div class="help" id="flowNote" style="margin:-4px 0 8px">' + flowNote(e) + '</div>';
    if (b && b.type !== 'sink' && e.kind !== 'control') h += '<div class="btnrow" style="margin:0 0 10px"><button data-act="split" title="Put a split point on this pathway and draw a branch from it">Split this pathway</button></div>';
    if (showsArms(b) || hasEquationSlot(b)) {
      h += field('Name as an input to ' + esc(b.label || Sym.TYPE_NAMES[b.type]), inp('var', e.var || inputName(e), 'class="mono" style="width:80px"'),
        'Used in the equation of ' + esc(b.label || 'that component') + '. By Odum\'s convention B is the flow being worked on (from the left) and A the control (from above).');
    }
    var outs = a ? emergyOuts(a) : [];
    if (isBranch || e.kind === 'control') { /* always a split, or no flow at all */ }
    else if (a && outs.length > 1 && a.outputMode === 'custom') {
      h += field('Split group', inp('splitGroup', e.splitGroup, 'placeholder="blank = co-product"'), 'Pathways from ' + esc(a.label || 'this component') + ' with the same group split its emergy by energy.');
    } else if (a && outs.length > 1) {
      h += '<p class="small muted">' + esc(a.label || 'The start component') + ' has ' + outs.length + ' outputs treated as ' + ((a.outputMode || 'split') === 'split' ? 'a split' : 'co-products') + '. Change this on the component.</p>';
    }
    h += '<div id="nodeResults">' + edgeResultsHtml(e) + '</div>';
    h += '<div class="btnrow" style="margin-top:14px"><button data-act="reverse">Reverse direction</button><button data-act="straighten">Straighten</button><button data-act="delete" class="danger">Delete</button></div>';
    return h;
  }

  function flowNote(e) {
    var r = results && results.flows;
    if (!r) return '';
    var v = r.edges[e.id], err = r.edgeErrors[e.id];
    if (err) return '<span class="danger">' + esc(err) + '</span>';
    var from = nodeById(e.from) || {};
    if (e.kind === 'control') return isFinite(v) ? 'Reads ' + (from.type === 'storage' ? 'the quantity of ' : 'the flow of ') + esc(placeName(from)) + ': <b>' + esc(signalText(e)) + '</b>.' :
      from.type === 'storage' ? 'Give ' + esc(placeName(from)) + ' a quantity.' : 'Enter the value to send, or start the line at a storage.';
    var raw = isBlank(e.energy) ? '' : String(e.energy).trim(), own = ownTime(e) !== model.timeUnit;
    var val = '<b>' + fmt(shownFlow(e, v)) + ' ' + esc(edgeUnit(e)) + perOwnTime(e) + '</b>' + (own ? ' = <b>' + fmt(v) + ' ' + esc(edgeUnit(e)) + perTime() + '</b>' : '');
    if (!raw && !isFinite(v)) return 'A number, a share such as 25%, or a formula starting with = (e.g. =0.25*J).';
    if (!raw) return (from.type === 'source' ? 'From the amount of ' + esc(placeName(from)) : from.type === 'junction' ? 'What is left at the split' :
      from.equation ? 'From the equation of ' + esc(placeName(from)) : 'From the split it feeds') + ': ' + val + '.';
    if (/^=/.test(raw)) return 'Formula gives ' + val + '. It can use J and the inputs and constants of the component it leaves' + (from.type === 'storage' ? ', and Q' : '') + (own ? '; its result is per ' + TIME_NAMES[model.timeUnit] : '') + '.';
    if (/%$/.test(raw)) return 'Gives ' + val + '.';
    return own && isFinite(v) ? val : '';
  }

  function edgeResultsHtml(e) {
    var r = results && results.edges[e.id];
    if (!r) return '';
    if (!r.carries) return '<h4>Results</h4><p class="small muted">' + (e.kind === 'control' ? 'A control line only reads a value. It draws nothing from where it starts and carries no emergy.' : e.kind === 'money' ? 'Money flows carry no emergy in the accounting; the emergy of purchased inputs enters through their sources (sej/$).' : 'Flows to a heat sink are degraded energy and carry no emergy.') + '</p>';
    return '<h4>Results</h4><div class="result-box"><div class="muted small">Emergy flow (empower)</div><div class="big">' + fmt(r.empower) + ' sej' + perTime() + '</div>' +
      '<div class="muted small" style="margin-top:6px">Transformity / UEV = emergy ÷ flow</div><div class="big" style="color:var(--tr)">' +
      (isFinite(r.transformity) ? fmt(r.transformity) + ' sej/' + esc(edgeUnit(e)) : '<span class="small muted">enter the flow to compute</span>') + '</div>' +
      '<div class="btnrow"><button data-act="show-tracks">Show tracks</button></div></div>';
  }

  function refreshInspectorResults() {
    var eq = document.getElementById('eqResult');
    if (eq && sel.nodes.length === 1) eq.innerHTML = eqResultHtml(nodeById(sel.nodes[0]));
    var one = sel.nodes.length === 1 ? nodeById(sel.nodes[0]) : null;
    [['amountNote', amountNote], ['stockBalance', balanceHtml], ['junctionTable', junctionHtml]].forEach(function (p) {
      var box = document.getElementById(p[0]);
      if (box && one) box.innerHTML = p[1](one);
    });
    var fn = document.getElementById('flowNote');
    if (fn && sel.edge) fn.innerHTML = flowNote(edgeById(sel.edge));
    document.querySelectorAll('#inspector table.arms td.num').forEach(function (td, i) {
      var n = nodeById(sel.nodes[0]);
      if (!n) return;
      var ins = model.edges.filter(function (e) { return e.to === n.id; });
      if (ins[i]) { var v = flowValue(ins[i]); td.innerHTML = isFinite(v) ? fmt(v) : '<span class="muted">no flow</span>'; }
    });
    var box = document.getElementById('nodeResults');
    if (!box) return;
    if (sel.edge) box.innerHTML = edgeResultsHtml(edgeById(sel.edge));
    else if (sel.nodes.length === 1) box.innerHTML = nodeResultsHtml(nodeById(sel.nodes[0]));
  }

  function onInspectorInput(evt) {
    var t = evt.target;
    if (t.dataset.mprop) { model[t.dataset.mprop] = t.value; update({ keepInspector: true }); return; }
    if (t.dataset.edgeprop) {
      var ee = edgeById(t.dataset.eid);
      if (ee) ee[t.dataset.edgeprop] = t.dataset.edgeprop === 'var' ? t.value.replace(/[^A-Za-z0-9_]/g, '') : t.value;
      update({ keepInspector: true }); return;
    }
    if (t.dataset.branch || t.dataset.share) {
      var be = edgeById(sel.edge);
      if (!be) return;
      if (t.dataset.share) { be.energy = (isFinite(num(t.value)) ? Math.max(0, num(t.value)) : 0) + '%'; update({ keepInspector: true }); return; }
      var now = flowValue(be), whole = (results.flows.nodes || {})[be.from];
      if (t.value === 'share') be.energy = (isFinite(now) && whole > 0 && now < whole ? +(100 * now / whole).toPrecision(4) : 50) + '%';
      else if (t.value === 'fixed') be.energy = isFinite(now) ? +shownFlow(be, now).toPrecision(6) : 0;
      else if (t.value === 'formula') be.energy = '=0.5*J';
      else be.energy = '';
      update(); return;
    }
    var prop = t.dataset.prop;
    if (!prop) return;
    var obj = sel.edge ? edgeById(sel.edge) : nodeById(sel.nodes[0]);
    if (!obj) return;
    var v = t.type === 'checkbox' ? t.checked : t.value;
    if (prop === 'w' || prop === 'h') { v = Math.max(8, num(v) || obj[prop]); }
    if (prop === 'label') v = String(v).replace(/\\n/g, '\n');
    if (prop === 'uev') { delete obj.uevItem; }
    if (prop === 'fn') { applyPreset(obj, v); update(); return; }
    if (prop === 'equation' && obj.fn && obj.fn !== 'custom') {
      var pre = presetFor(obj);
      if (pre && String(v).replace(/\s/g, '') !== pre.equation.replace(/\s/g, '')) { obj.fn = 'custom'; obj.glyph = obj.glyph || pre.glyph; }
    }
    if (prop === 'var') v = String(v).replace(/[^A-Za-z0-9_]/g, '');
    obj[prop] = v;
    var structural = (t.tagName === 'SELECT' || t.type === 'checkbox');
    update({ keepInspector: !structural });
  }
  function onInspectorFocus(evt) { if (evt.target.matches('input,select,textarea')) pendingSnap = snapshot(); }
  function onInspectorChange(evt) {
    if (evt && evt.target.dataset && evt.target.dataset.prop === 'unit') {
      if (normalizeUnit(sel.edge ? edgeById(sel.edge) : nodeById(sel.nodes[0]))) update();
    }
    if (pendingSnap && pendingSnap !== snapshot()) { undoStack.push(pendingSnap); redoStack = []; }
    pendingSnap = snapshot();
  }

  /* --------------------------------------------------------- bottom tabs */
  function renderBottom() {
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === activeTab); });
    var w = (results && results.warnings) || [];
    var badge = $('warnBadge');
    badge.hidden = !w.length;
    badge.textContent = '⚠ ' + w.length + ' note' + (w.length > 1 ? 's' : '');
    var body = $('tabBody');
    if (activeTab === 'evaluation') body.innerHTML = evaluationHtml();
    else if (activeTab === 'pathways') body.innerHTML = pathwaysHtml();
    else if (activeTab === 'tracks') body.innerHTML = tracksHtml();
    else if (activeTab === 'matrix') body.innerHTML = matrixHtml();
    else if (activeTab === 'simulation') renderSimulation(body);
    else body.innerHTML = notesHtml();
  }

  function evaluationHtml() {
    var ev = evaluation || { rows: [], totals: {}, exports: [] };
    var t = ev.totals, pt = perTime();
    if (!ev.rows.length) return '<p class="muted">Add sources (circles) with an amount and a UEV to build the emergy evaluation table.</p>';
    var order = { R: 0, N: 1, M: 2, S: 3 };
    var rows = ev.rows.slice().sort(function (a, b) { return order[a.category] - order[b.category]; });
    var h = '<div class="eval-grid"><div><table class="data"><thead><tr><th>#</th><th>Item</th><th>Cat.</th><th class="num">Data' + pt + '</th><th>Unit</th>' +
      '<th class="num">UEV (sej/unit)</th><th class="num">Solar emergy (sej' + pt + ')</th><th class="num">%R</th><th>UEV reference</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      h += '<tr class="clickable' + (r.counted ? '' : ' excluded') + '" data-select-node="' + r.id + '"><td>' + (i + 1) + '</td><td>' + esc(r.label) +
        (r.counted ? '' : ' <span class="small">(co-product, not added)</span>') + '</td><td><span class="cat-tag cat-' + r.category + '">' + r.category + '</span></td>' +
        '<td class="num">' + fmt(r.amount) + '</td><td>' + esc(r.unit) + '</td><td class="num">' + fmt(r.uev) + '</td><td class="num">' + fmt(r.emergy) + '</td>' +
        '<td class="num">' + Math.round(r.renewableFraction * 100) + '</td><td class="small muted">' + esc(r.reference) + '</td></tr>';
    });
    var tot = function (label, v, cls) { return '<tr class="' + (cls || '') + '"><td></td><td colspan="5">' + label + '</td><td class="num">' + fmt(v) + '</td><td></td><td></td></tr>'; };
    h += tot('R  local renewable inputs', t.Rlocal) + tot('N  local nonrenewable inputs', t.N) + tot('M  purchased materials & energy', t.M) +
         tot('S  purchased services & labor', t.S) + tot('F = M + S  purchased inputs', t.F) + tot('U = R + N + F  total emergy used', t.U, 'total');
    h += '</tbody></table>';
    if (ev.exports.length) {
      h += '<h4 style="margin:14px 0 4px;font-size:12px;color:#555">Outputs</h4><table class="data"><thead><tr><th>Output</th><th class="num">Flow' + pt + '</th><th>Unit</th>' +
        '<th class="num">Emergy by track summing</th><th class="num">UEV of output</th><th class="num">U ÷ output</th></tr></thead><tbody>';
      ev.exports.forEach(function (x) {
        h += '<tr class="clickable" data-select-node="' + x.id + '"><td>' + esc(x.label) + '</td><td class="num">' + fmt(x.energy) + '</td><td>' + esc(x.unit) + '</td><td class="num">' + fmt(x.emergy) +
          '</td><td class="num">' + fmt(x.transformity) + '</td><td class="num">' + fmt(x.transformityOfTotal) + '</td></tr>';
      });
      h += '</tbody></table><p class="small muted">"UEV of output" uses the emergy that actually reaches that output; "U ÷ output" assigns all emergy used to it (appropriate when it is the main or only product).</p>';
    }
    h += '<p class="small muted">UEVs relative to the 1.20E25 sej/yr baseline. Sun, wind, rain and other inputs marked as global renewable co-products are not added together: only the largest counts.</p></div>';
    var idx = function (name, v, f, unit) { return '<tr><td><b>' + name + '</b><div class="f">' + f + '</div></td><td class="num">' + (isFinite(v) ? (unit === '%' ? v.toFixed(1) + '%' : (Math.abs(v) >= 1000 || Math.abs(v) < 0.01 ? fmt(v) : v.toFixed(2))) : '–') + '</td></tr>'; };
    h += '<div class="indices"><table>' +
      idx('U', t.U, 'Total emergy used, sej' + pt) +
      idx('%R', t.percentRenewable, 'Renewable share, R / U', '%') +
      idx('EYR', t.EYR, 'Emergy yield ratio, U / F') +
      idx('ELR', t.ELR, 'Environmental loading ratio, (N + F<sub>nr</sub>) / R') +
      idx('ESI', t.ESI, 'Emergy sustainability index, EYR / ELR') +
      idx('EIR', t.EIR, 'Emergy investment ratio, F / (R + N)') +
      '</table><p class="f" style="margin:8px 0 0">R here includes renewable fractions of purchased inputs (' + fmt(t.R) + ' sej' + pt + ').</p></div></div>';
    return h;
  }

  function pathwaysHtml() {
    if (!model.edges.length) return '<p class="muted">No pathways yet. Drag from the blue dot on a symbol to another symbol.</p>';
    var pt = perTime();
    var h = '<table class="data"><thead><tr><th>From</th><th>To</th><th>Kind</th><th>Branching</th><th class="num">Flow' + pt + '</th><th>Unit</th>' +
      '<th class="num">Emergy (sej' + pt + ')</th><th class="num">Transformity / UEV</th></tr></thead><tbody>';
    model.edges.forEach(function (e) {
      var a = nodeById(e.from), b = nodeById(e.to), r = results.edges[e.id] || {};
      var outs = a ? emergyOuts(a) : [], br = '';
      if (outs.length > 1 && r.carries) {
        var m = a.type === 'junction' ? 'split' : a.outputMode || 'split';
        br = m === 'split' ? 'split' : (m === 'coproduct' ? 'co-product' : (e.splitGroup ? 'split ' + e.splitGroup : 'co-product'));
      }
      h += '<tr class="clickable" data-select-edge="' + e.id + '"><td>' + esc(placeName(a)) + '</td><td>' + esc(placeName(b)) + '</td>' +
        '<td>' + esc(e.kind || 'energy') + (b && b.type === 'sink' ? ' (heat)' : '') + '</td><td>' + br + '</td><td class="num">' + fmt(flowValue(e)) +
        (e.kind === 'control' ? ' <span class="muted small">(value read)</span>' : Eng.isFormula(e.energy) ? ' <span class="muted small">(' + esc(String(e.energy).trim()) + ')</span>' : isBlank(e.energy) && isFinite(flowValue(e)) ? ' <span class="muted small">(' + (a && a.type === 'source' ? 'from source' : a && a.equation ? 'J' : 'remainder') + ')</span>' :
          ownTime(e) !== model.timeUnit && isFinite(flowValue(e)) ? ' <span class="muted small">(' + fmt(num(e.energy)) + ' ' + esc(edgeUnit(e)) + perOwnTime(e) + ')</span>' : '') +
        '</td><td>' + esc(edgeUnit(e)) + '</td>' +
        '<td class="num">' + (r.carries ? fmt(r.empower) : '–') + '</td><td class="num">' + (r.carries && isFinite(r.transformity) ? fmt(r.transformity) + ' sej/' + esc(edgeUnit(e)) : '–') + '</td></tr>';
    });
    return h + '</tbody></table>';
  }

  function tracksHtml() {
    var key = sel.edge ? 'e:' + sel.edge : (sel.nodes.length === 1 ? 'n:' + sel.nodes[0] : null);
    if (!key) return '<p class="muted">Select a component or pathway to see how its emergy was found by track summing: each source is followed along every pathway until it leaves the system or reaches a component it already passed through.</p>';
    var obj = sel.edge ? edgeById(sel.edge) : nodeById(sel.nodes[0]);
    if (!sel.edge && obj.type === 'source') return '<p class="muted">Sources start the tracks. Select a component or pathway downstream.</p>';
    var list = (results.tracks[key] || []);
    var total = sel.edge ? (results.edges[sel.edge] || {}).empower : (results.nodes[obj.id] || {}).empower;
    var name = sel.edge ? 'pathway ' + esc((nodeById(obj.from) || {}).label || '') + ' → ' + esc((nodeById(obj.to) || {}).label || '') : esc(obj.label || Sym.TYPE_NAMES[obj.type]);
    if (!list.length) return '<p>No emergy reaches ' + name + '.</p>';
    var sum = 0;
    var counted = list.filter(function (t) { return !t.ends || sel.edge; });
    var items = list.map(function (t) {
      if (!t.ends || sel.edge) sum += t.amount;
      return '<li class="' + (t.ends && !sel.edge ? 'ends' : '') + '">' + esc(Eng.describeTrack(t, model, results)) + ' — <b>' + fmt(t.amount) + '</b></li>';
    });
    var h = '<p><b>Emergy to ' + name + ' = ' + fmt(total) + ' sej' + perTime() + '</b> (' + counted.length + ' track' + (counted.length === 1 ? '' : 's') + ')</p><ol class="tracks">' + items.join('') + '</ol>';
    var more = (results.trackTotals[key] || 0) - list.length;
    if (more > 0) h += '<p class="small muted">…and ' + more + ' more tracks not listed.</p>';
    if (Math.abs(sum - total) > 1e-6 * Math.max(1, total) && more <= 0) {
      h += '<p class="small">The tracks add to ' + fmt(sum) + ', but co-products of one process (or several global renewable sources) are not added together: only the largest contribution counts, giving ' + fmt(total) + '.</p>';
    }
    return h;
  }

  function notesHtml() {
    var w = (results && results.warnings) || [];
    return '<div class="eval-grid"><div><label class="small muted">Notes about this diagram (saved with it)</label><textarea id="notesArea" style="min-height:150px">' + esc(model.notes || '') + '</textarea></div>' +
      '<div>' + (w.length ? '<b class="small">Checks</b><ul class="warnings small">' + w.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p class="small muted">No problems found in the accounting.</p>') +
      (results && results.trackCount ? '<p class="small muted">' + results.trackCount.toLocaleString() + ' track steps evaluated.</p>' : '') + '</div></div>';
  }

  /* --------------------------------------------------------------- matrix */
  function matrixHtml() {
    var M = Eng.matrix(model, results), units = M.marked.units.map(nodeById);
    if (!units.length || !Object.keys(M.marked.inputs).length) return '<p class="muted">Add sources with an amount and a UEV, and pathways from them, to solve the diagram as a set of equations.</p>';
    var pt = perTime(), diff = function (a, b) { return !isFinite(a) || Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b), 1e-300) ? '' : (b > 0 ? (a > b ? '+' : '−') + Math.abs(100 * (a - b) / b).toFixed(0) + '%' : 'differs'); };
    var cell = function (v, t) { return '<td class="num">' + (isFinite(v) ? fmt(v) : '–') + '</td><td class="num small ' + (diff(v, t) ? 'differs' : 'muted') + '">' + (isFinite(v) ? diff(v, t) || 'same' : '') + '</td>'; };
    var h = '<div class="eval-grid"><div>';
    if (!M.marked.ok) h += '<p class="matrix-bad"><b>The diagram as marked has no matrix solution.</b> Some loops return as much emergy as they take or more, because each co-product in them carries the full emergy. Track summing avoids this by stopping where a track meets its own path.</p>';
    h += '<table class="data"><thead><tr><th>Component</th><th class="num">Track summing (sej' + pt + ')</th><th class="num" colspan="2">Matrix, as marked</th><th class="num" colspan="2">Matrix, all outputs split</th><th class="num" title="Share of the emergy through a component that returns to it (all outputs split)">Returned</th></tr></thead><tbody>';
    units.forEach(function (n) {
      if (n.type === 'junction' && !n.label) return;
      var t = results.nodes[n.id].empower, a = M.marked.nodes[n.id], b = M.splits.nodes[n.id], back = M.splits.returned[n.id];
      h += '<tr class="clickable" data-select-node="' + n.id + '"><td>' + esc(placeName(n)) + '</td><td class="num">' + fmt(t) + '</td>' + cell(a, t) + cell(b, t) + '<td class="num">' + (back > 1e-9 ? Math.round(back * 100) + '%' : '–') + '</td></tr>';
    });
    h += '</tbody></table>';
    var rows = model.edges.filter(function (e) { return results.edges[e.id] && isFinite(results.edges[e.id].transformity); });
    if (rows.length) h += '<details><summary>Transformities of the pathways</summary><table class="data"><thead><tr><th>Pathway</th><th class="num">Track summing</th><th class="num" colspan="2">Matrix, as marked</th><th class="num" colspan="2">Matrix, all outputs split</th><th>Unit</th></tr></thead><tbody>' +
      rows.map(function (e) {
        var t = results.edges[e.id].transformity, tr = function (m) { return (m.edges[e.id] || {}).transformity; };
        return '<tr class="clickable" data-select-edge="' + e.id + '"><td>' + esc(placeName(nodeById(e.from)) + ' → ' + placeName(nodeById(e.to))) + '</td><td class="num">' + fmt(t) + '</td>' + cell(tr(M.marked), t) + cell(tr(M.splits), t) + '<td>sej/' + esc(edgeUnit(e)) + '</td></tr>';
      }).join('') + '</tbody></table></details>';
    h += '<details><summary>The equations</summary><p class="small muted">One for each component: the emergy into it (M) is what sources bring plus its share of the emergy of each component that feeds it. Splits and co-products as marked; the second column divides every output by flow.</p><table class="data"><thead><tr><th>As marked</th><th>All outputs split</th></tr></thead><tbody>' +
      units.map(function (n, i) { return '<tr><td class="mono">' + matrixEquation(M.marked, units, i) + '</td><td class="mono">' + matrixEquation(M.splits, units, i) + '</td></tr>'; }).join('') + '</tbody></table></details>';
    if (M.splits.notes.length) h += '<ul class="small muted">' + M.splits.notes.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    return h + '</div><div class="indices small"><b>Reading this</b><p>The matrix method solves all components at once: <span class="mono">M = (I − F)<sup>−1</sup> S</span>, Odum\'s ε = E(X − x)<sup>−1</sup> (1996, Fig. 14.5).</p>' +
      '<p><b>Same</b> results mean the diagram has no feedback and no co-products that meet again.</p>' +
      '<p><b>As marked</b> is higher where feedback goes round a loop or co-products recombine: the matrix counts them again.</p>' +
      '<p><b>All outputs split</b> is input–output analysis. It adds up over the outputs, but gives each co-product only part of the emergy.</p>' +
      '<p>Odum recommends track summing for diagrams with co-products and feedback (1996, pp. 272–274). The evaluation table uses it.</p></div></div>';
  }
  function matrixEquation(m, units, i) {
    var sub = function (n) { return 'M<sub>' + esc(placeName(n)) + '</sub>'; };
    var terms = (m.inputs[units[i].id] || []).map(function (x) { return fmt(x.emergy); });
    units.forEach(function (n, j) { var f = m.F[i][j]; if (f) terms.push((Math.abs(f - 1) < 1e-9 ? '' : +f.toPrecision(3) + '·') + sub(n)); });
    return sub(units[i]) + ' = ' + (terms.join(' + ') || '0');
  }

  /* ----------------------------------------------------------- simulation */
  // one fixed colour per storage, in drawing order; a ninth and later storage is grey but still labelled
  var SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
  var simResult = null;

  function renderSimulation(body) {
    var opts = model.sim || {};
    var stores = model.nodes.filter(function (n) { return n.type === 'storage'; });
    if (!stores.length) { simResult = null; body.innerHTML = '<p class="muted">Add a storage to see its quantity change over time. Each storage follows dQ/dt = inflows − outflows, starting from its quantity.</p>'; return; }
    var s = simResult = Eng.simulate(model, opts), flows = opts.show === 'flows';
    var tu = model.timeUnit;
    var h = '<div class="sim-bar"><label>Run for <input data-sim="duration" inputmode="decimal" value="' + esc(opts.duration == null ? '' : opts.duration) + '" placeholder="100"> ' + tu + '</label>' +
      '<label>Time step <input data-sim="dt" inputmode="decimal" value="' + esc(opts.dt == null ? '' : opts.dt) + '" placeholder="' + esc(+s.dt.toPrecision(3)) + '"> ' + tu + '</label>' +
      '<label>Method <select data-sim="method">' + [['rk4', 'Runge–Kutta (accurate)'], ['euler', 'Euler (as in spreadsheets)']].map(function (o) { return '<option value="' + o[0] + '"' + ((opts.method || 'rk4') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<label>Show <select data-sim="show"><option value="">Quantities</option><option value="flows"' + (flows ? ' selected' : '') + '>Flows</option></select></label>' +
      '<button data-act="sim-final" title="Set each storage to the quantity it has at the end of the run, so the evaluation uses those flows">Use final quantities</button>' +
      '<button data-act="sim-csv">Save as CSV</button></div>';
    if (s.notes.length) h += '<ul class="warnings small">' + s.notes.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    var groups = [], byUnit = {};
    var put = function (list, title, per) {
      list.forEach(function (x, i) {
        x.color = SERIES[i] || '#8a8f98';
        var k = title + x.unit;
        if (!byUnit[k]) groups.push(byUnit[k] = { title: title + (x.unit ? ' (' + x.unit + per + ')' : ''), unit: x.unit, series: [] });
        byUnit[k].series.push(x);
      });
    };
    if (flows) put(s.flows, 'Flows', perTime());
    else { put(s.series, 'Quantity stored', ''); put(s.variables, 'Variables', ''); }
    var shown = flows ? s.flows : s.series.concat(s.variables), unitText = function (x) { return x.unit ? ' (' + esc(x.unit) + (flows ? perTime() : '') + ')' : ''; };
    if (flows && s.flows.length > 8) h += '<p class="small muted">The first 8 flows are in colour and the rest in grey; point at the chart or open the table to read them.</p>';
    h += '<div class="sim-charts">' + groups.map(function (g, i) { return '<div class="chart" data-chart="' + i + '"></div>'; }).join('') + '</div>';
    var last = s.t.length - 1, rows = 20, picks = [];
    for (var k = 0; k <= rows; k++) { var at = Math.round(last * k / rows); if (picks.indexOf(at) < 0) picks.push(at); }
    h += '<details><summary>Table of values</summary><table class="data sim-table"><thead><tr><th class="num">Time (' + tu + ')</th>' + shown.map(function (x) { return '<th class="num">' + esc(x.label) + unitText(x) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      picks.map(function (p) { return '<tr><td class="num">' + fmt(s.t[p]) + '</td>' + shown.map(function (x) { return '<td class="num">' + fmt(x.values[p]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></details>' +
      '<p class="small muted">Each storage follows dQ/dt = inflows − outflows, with every equation re-evaluated as the quantities change. Rate constants are per ' + TIME_NAMES[tu] + '. The emergy evaluation is separate: it assumes steady state and uses the flows at the quantities entered on the diagram.</p>';
    body.innerHTML = h;
    groups.forEach(function (g, i) { drawChart(body.querySelector('[data-chart="' + i + '"]'), s.t, g); });
  }

  function niceTicks(max, count) {
    if (!(max > 0)) max = 1;
    var raw = max / count, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    var step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p, out = [];
    for (var i = 0; i * step <= max * 1.0001; i++) out.push(+(i * step).toPrecision(10));
    if (out[out.length - 1] < max * 0.9999) out.push(+(out.length * step).toPrecision(10));
    return out;
  }

  function drawChart(el, t, g) {
    var W = Math.max(320, el.clientWidth || 600), H = Math.max(150, Math.min(280, $('tabBody').clientHeight - 62)), m = { l: 62, r: 120, t: 26, b: 34 };
    var tMax = t[t.length - 1] || 1, top = 0, low = 0;
    g.series.forEach(function (s) { s.values.forEach(function (v) { if (v > top) top = v; if (v < low) low = v; }); });
    var yt = niceTicks(Math.max(top, -low), 4);
    if (low < 0) yt = yt.slice(1).map(function (v) { return -v; }).reverse().concat(top > 0 ? yt : [0]);
    var yMin = yt[0], yMax = yt[yt.length - 1], xt = niceTicks(tMax, 6).filter(function (v) { return v <= tMax * 1.0001; });
    var X = function (v) { return m.l + v / tMax * (W - m.l - m.r); }, Y = function (v) { return H - m.b - (v - yMin) / (yMax - yMin) * (H - m.t - m.b); };
    var h = '<svg width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(g.title) + ' over time">' +
      '<text class="c-title" x="0" y="14">' + esc(g.title) + '</text>';
    yt.forEach(function (v) { h += '<line class="c-grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="c-tick" x="' + (m.l - 7) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + fmt(v) + '</text>'; });
    xt.forEach(function (v) { h += '<text class="c-tick" x="' + X(v) + '" y="' + (H - m.b + 16) + '" text-anchor="middle">' + fmt(v) + '</text>'; });
    h += '<text class="c-tick" x="' + (W - m.r) + '" y="' + (H - 3) + '" text-anchor="end">Time (' + model.timeUnit + ')</text>';
    var ends = g.series.map(function (s) { return { s: s, y: Y(s.values[s.values.length - 1]) }; }).sort(function (a, b) { return a.y - b.y; });
    for (var i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 14);
    var over = ends.length ? ends[ends.length - 1].y - (H - m.b) : 0;
    if (over > 0) ends.forEach(function (e) { e.y -= over; });
    g.series.forEach(function (s) {
      h += '<path d="' + s.values.map(function (v, i) { return (i ? 'L' : 'M') + X(t[i]).toFixed(1) + ',' + Y(v).toFixed(1); }).join('') + '" fill="none" stroke="' + s.color + '" stroke-width="2" stroke-linejoin="round"/>';
    });
    ends.forEach(function (e) {
      var name = e.s.label.replace(/\n/g, ' ');
      h += '<line x1="' + (W - m.r + 5) + '" x2="' + (W - m.r + 15) + '" y1="' + e.y + '" y2="' + e.y + '" stroke="' + e.s.color + '" stroke-width="2"/><text class="c-name" x="' + (W - m.r + 19) + '" y="' + (e.y + 4) + '">' + esc(name.length > 16 ? name.slice(0, 15) + '…' : name) + '</text>';
    });
    h += '<g class="c-cross" visibility="hidden"><line y1="' + m.t + '" y2="' + (H - m.b) + '"/></g><rect x="' + m.l + '" y="' + m.t + '" width="' + (W - m.l - m.r) + '" height="' + (H - m.t - m.b) + '" fill="transparent" class="c-hit"/></svg><div class="c-tip" hidden></div>';
    el.innerHTML = h;
    var cross = el.querySelector('.c-cross'), tip = el.querySelector('.c-tip'), hit = el.querySelector('.c-hit');
    hit.addEventListener('pointermove', function (evt) {
      var x = evt.clientX - el.getBoundingClientRect().left;
      var k = Math.max(0, Math.min(t.length - 1, Math.round((x - m.l) / (W - m.l - m.r) * (t.length - 1))));
      cross.setAttribute('visibility', 'visible');
      cross.setAttribute('transform', 'translate(' + X(t[k]) + ',0)');
      tip.innerHTML = '<div class="muted">' + fmt(t[k]) + ' ' + esc(model.timeUnit) + '</div>' + g.series.map(function (s) { return '<div><i style="background:' + s.color + '"></i><b>' + fmt(s.values[k]) + '</b> ' + esc(s.label) + '</div>'; }).join('');
      tip.hidden = false;
      var left = X(t[k]) + 12;
      if (left + tip.offsetWidth > W) left = X(t[k]) - tip.offsetWidth - 12;
      tip.style.left = left + 'px'; tip.style.top = m.t + 'px';
    });
    hit.addEventListener('pointerleave', function () { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  }

  function simulationCSV() {
    var s = simResult, q = function (v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var all = s.series.concat(s.variables, s.flows.map(function (x) { return { label: x.label, unit: x.unit + perTime(), values: x.values }; }));
    return [['Time (' + model.timeUnit + ')'].concat(all.map(function (x) { return x.label + (x.unit ? ' (' + x.unit + ')' : ''); })).map(q).join(',')]
      .concat(s.t.map(function (t, i) { return [+t.toPrecision(8)].concat(all.map(function (x) { return x.values[i]; })).join(','); })).join('\r\n');
  }

  /* --------------------------------------------------------------- modals */
  function openModal(title, html) { $('modalTitle').textContent = title; $('modalBody').innerHTML = html; $('modal').hidden = false; }
  function closeModal() { $('modal').hidden = true; }

  function uevPicker() {
    var cats = [];
    LIB.items.forEach(function (x) { if (cats.indexOf(x.category) < 0) cats.push(x.category); });
    openModal('Unit emergy values – course library (baseline 1.20E25 sej/yr)',
      '<div class="uev-search"><input id="uevQ" placeholder="Search, e.g. concrete, rain, electricity" autofocus>' +
      '<select id="uevCat" style="max-width:260px"><option value="">All categories</option>' + cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select></div>' +
      '<div class="uev-table-wrap"><table class="data" id="uevTable"></table></div>' +
      '<p class="small muted">From ' + esc(LIB.source || 'the course UEV workbook') + '. Click a row to use it for the selected source.</p>');
    var draw = function () {
      var q = $('uevQ').value.toLowerCase().trim(), c = $('uevCat').value;
      var rows = LIB.items.map(function (x, i) { return { x: x, i: i }; }).filter(function (o) {
        return (!c || o.x.category === c) && (!q || (o.x.item + ' ' + o.x.category + ' ' + o.x.ref + ' ' + o.x.unit).toLowerCase().indexOf(q) >= 0);
      });
      $('uevTable').innerHTML = '<thead><tr><th>Item</th><th>Category</th><th class="num">UEV</th><th>Unit</th><th>Reference</th></tr></thead><tbody>' +
        rows.map(function (o) {
          return '<tr class="clickable" data-uev="' + o.i + '"><td>' + esc(o.x.item) + '</td><td class="small muted">' + esc(o.x.category) + '</td><td class="num">' + fmt(o.x.uev) +
            '</td><td>' + esc(o.x.unit) + '</td><td class="small muted">' + esc(o.x.ref) + '</td></tr>';
        }).join('') + '</tbody>';
    };
    $('uevQ').addEventListener('input', draw); $('uevCat').addEventListener('change', draw); draw();
    setTimeout(function () { $('uevQ').focus(); }, 30);
  }

  function baselineConverter() {
    var n = nodeById(sel.nodes[0]);
    openModal('Convert a UEV to the 1.20E25 sej/yr baseline',
      '<p class="small">UEVs published with an older global baseline are scaled by the ratio of baselines: UEV<sub>new</sub> = UEV<sub>old</sub> × 1.20E25 / baseline<sub>old</sub>.</p>' +
      '<div class="row2">' + field('UEV as published', '<input id="cvIn" inputmode="decimal" value="' + esc(n && n.uev != null ? n.uev : '') + '">') +
      field('Its baseline', '<select id="cvBase">' + OTHER_BASELINES.map(function (b) { return '<option value="' + b.v + '"' + (b.v === 9.44e24 ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('') + '</select>') + '</div>' +
      '<p>Converted: <b id="cvOut">–</b></p><div class="btnrow"><button data-act="apply-convert">Use this value</button></div>');
    var calc = function () {
      var v = num($('cvIn').value), b = parseFloat($('cvBase').value);
      var out = v * BASELINE / b;
      $('cvOut').textContent = isFinite(out) ? fmt(out) : '–';
      $('cvOut').dataset.v = isFinite(out) ? out : '';
    };
    $('cvIn').addEventListener('input', calc); $('cvBase').addEventListener('change', calc); calc();
  }

  function helpModal() {
    openModal('How to use the Emergy Diagrammer',
      '<h3>Drawing</h3><ul>' +
      '<li><b>Add symbols</b>: drag them from the left panel, or click one and then click the canvas (hold <kbd>Shift</kbd> to place several).</li>' +
      '<li><b>Draw pathways</b>: drag from the blue dot on a symbol to the symbol the flow goes to, or use the Pathway tool and click two symbols. Pathways go from sources toward the heat sink and outputs.</li>' +
      '<li><b>Curve a pathway</b>: select it and drag its round handle. Double-click the handle to straighten.</li>' +
      '<li><b>Move the view</b>: drag empty canvas to pan, scroll to zoom. <kbd>Shift</kbd>-drag on empty canvas selects a group. Hold <kbd>Alt</kbd> while dragging to move without the grid.</li>' +
      '<li><b>Keys</b>: <kbd>Delete</kbd> removes, <kbd>Ctrl</kbd>+<kbd>Z</kbd>/<kbd>Y</kbd> undo/redo, <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicates, <kbd>Esc</kbd> cancels, arrow keys nudge.</li></ul>' +
      '<h3>Accounting</h3><ul>' +
      '<li>Each <b>source</b> needs an amount per time and a UEV. Its emergy is amount × UEV. Pick UEVs from the course library (1.20E25 sej/yr baseline).</li>' +
      '<li>Give each <b>pathway</b> its energy (or mass, or money) flow. Flows are needed for splits and to compute transformities.</li>' +
      '<li>Where a component has two or more outputs, say whether they are a <b>split</b> (one kind of flow divided; emergy divides by energy) or <b>co-products</b> (different products of one process; each carries all of the emergy). Use <i>Mixed</i> for both, as at D and E in Odum\'s Figure 6.8.</li>' +
      '<li>Emergy is found by <b>track summing</b> (Odum 1996, ch. 6): each source is followed along every pathway until it leaves the system or reaches a component it already passed through (feedback is not counted twice). Where co-products of one process meet again, only the largest contribution is counted. Money pathways and flows to heat sinks carry no emergy.</li>' +
      '<li>Mark sun, wind, rain and similar inputs as <b>global renewable co-products</b>: they are driven by the same planetary processes, so only the largest is counted.</li>' +
      '<li>Switch the view between <b>Energy</b>, <b>Emergy</b> and <b>Transformity</b> to see the three diagrams of Odum\'s Fig. 6.8 (a, b, c). The <b>Tracks</b> tab explains each value.</li></ul>' +
      '<h3>Sources, units and splits</h3><ul>' +
      '<li>A <b>source</b> has an amount and a UEV; the <b>pathway</b> leaving it carries that amount. Leave the pathway flow blank and it takes the source amount. With several pathways, enter all but one and the blank one takes the remainder. If the source amount is blank, it is the sum of its pathways. If both are given and disagree, a note appears and the source amount sets the emergy.</li>' +
      '<li><b>Time units</b>: each flow can be per second, hour, day or year (or type a unit such as <code>J/s</code>). It is converted to the time unit of the diagram, which is used in all tables and results. Formula results are always in the diagram\'s unit.</li>' +
      '<li><b>Splits</b>: select a pathway and choose <i>Split this pathway</i>, or place the Split symbol. Set each branch to a share of the flow (k·J0), a fixed flow, a formula, or what is left (J1 − J2) (Odum 1983, Fig. 8-6). Pathways of one kind can also merge at the same symbol.</li></ul>' +
      '<h3>Storages over time</h3><ul>' +
      '<li>A storage changes by dQ/dt = inflows − outflows. Select it to see the net change at its present quantity, and open the <b>Simulation</b> tab to see it over time.</li>' +
      '<li>Make outflows depend on the quantity, e.g. <code>=0.1*Q</code>, and the storage finds its own steady level. A fixed outflow makes it grow or empty without end.</li>' +
      '<li>A line in the Diagram panel can be a variable, e.g. <code>R = J/(1 + k*Q)</code> for the part of a renewable flow not yet used. Give storages and sources names to use them there. A <b>constant force</b> source supplies whatever is drawn from it.</li>' +
      '<li>The <b>Euler</b> method repeats what a spreadsheet does; <b>Runge–Kutta</b> is far more accurate at the same step. Try both on the prey–predator example.</li>' +
      '<li>The emergy evaluation assumes steady state. Choose <i>Use final quantities</i> after a run that has levelled off, to evaluate the diagram there.</li></ul>' +
      '<h3>Interactions, switches and equations</h3><ul>' +
      '<li>Each pathway into an <b>interaction</b> or <b>switch</b> is an input arm with a name, shown on the diagram (A, B, …; rename them in the inspector). Its value is the flow on that pathway.</li>' +
      '<li>Choose a function from Odum\'s <i>Systems Ecology</i> ch. 8 (multiplier k·A·B, divisor, exponential, limiting factor, threshold switch …) or write your own. Give the constants (k, T …) values. The result J becomes the flow on the output pathway if that is left blank, so its transformity follows.</li>' +
      '<li>Any pathway flow can be a formula starting with <b>=</b>, e.g. <code>=0.25*J</code> for a share of the output, using the inputs, J and constants of the component it leaves.</li>' +
      '<li>Storages can have a quantity and a name (e.g. Q) for use in equations, such as <code>if(Q &gt;= T, k*B, 0)</code>. To show what controls a switch, use the <b>Control</b> tool: click the storage, then the switch. The dotted line is an input arm whose value is the quantity stored, e.g. <code>if(A &gt;= T, k*B, 0)</code> with A the control. It draws nothing from the storage and carries no emergy. Constants for the whole diagram go in the Diagram panel.</li>' +
      '<li>Syntax: + − * / ^, parentheses, comparisons &lt; &lt;= &gt; &gt;= == !=, and, or, not, min(), max(), exp(), ln(), log10(), sqrt(), abs(), pow(), if(condition, a, b). Write k*A*B (kAB is read as one name).</li>' +
      '<li>In emergy accounting all inputs to an interaction are required, so the output carries the emergy of all of them. A switched-off (zero) flow carries no emergy.</li></ul>' +
      '<h3>Matrix method</h3><p class="small">The <b>Matrix</b> tab solves the diagram as simultaneous equations and compares the result with track summing. The two agree unless there is feedback or co-products meet again.</p>' +
      '<h3>Indices</h3><p class="small">R renewable, N local nonrenewable, F = M + S purchased, U = R + N + F. EYR = U/F, ELR = (N + F)/R, ESI = EYR/ELR, %R = R/U, EIR = F/(R + N) (Brown &amp; Ulgiati 2004).</p>' +
      '<h3>Files</h3><p class="small">Work is kept in this browser automatically. In Chrome and Edge, <b>Save as…</b> lets you choose any folder, and <b>Save</b> (<kbd>Ctrl</kbd>+<kbd>S</kbd>) then writes to the same file. To save to Google Drive, install Google Drive for desktop and choose its folder. Brave, Firefox and Safari use the browser\'s download setting instead; <b>Save as…</b> explains how to be asked for the folder. <b>Export</b> makes an SVG or PNG of the diagram and a CSV of the evaluation table.</p>');
  }

  /* ---------------------------------------------------------------- files */
  function download(name, blob) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  /* Browsers with the File System Access API (Chrome, Edge) can save to any folder, including
     a Google Drive folder synced by Drive for desktop. Brave (which turns the API off), Firefox and
     Safari download instead; there the browser's own download setting decides whether to ask for a folder. */
  var fileHandle = null; // the file this diagram was opened from or saved to
  var FILE_TYPES = {
    json: { description: 'Emergy diagram', accept: { 'application/json': ['.json'] } },
    svg: { description: 'SVG image', accept: { 'image/svg+xml': ['.svg'] } },
    png: { description: 'PNG image', accept: { 'image/png': ['.png'] } },
    csv: { description: 'CSV table', accept: { 'text/csv': ['.csv'] } }
  };
  function writeFile(handle, data) {
    return handle.createWritable().then(function (w) { return Promise.resolve(data).then(function (d) { return w.write(d); }).then(function () { return w.close(); }); });
  }
  /** Ask where to save, then write. makeBlob may return a promise; the picker must come first, straight from the click. */
  function saveAs(name, type, makeBlob) {
    var fallback = function () { return Promise.resolve(makeBlob()).then(function (b) { download(name, b); hint('Downloaded ' + name + '. To choose the folder, see Save as…', 4500); return null; }); };
    if (!window.showSaveFilePicker) return fallback();
    return window.showSaveFilePicker({ id: 'emergy', suggestedName: name, types: [FILE_TYPES[type]] }).then(function (h) {
      return writeFile(h, makeBlob()).then(function () { hint('Saved ' + h.name, 3000); return h; });
    }, function (err) {
      if (err && err.name === 'AbortError') return null; // cancelled
      return fallback();
    }).catch(function (err) { alert('Could not save the file: ' + err.message); return null; });
  }
  function modelBlob() { return new Blob([JSON.stringify(model, null, 1)], { type: 'application/json' }); }
  /** Save as, in browsers that do not let a page open a folder dialog. */
  function saveAsHelp() {
    var brave = !!navigator.brave, firefox = /Firefox/.test(navigator.userAgent);
    var ask = brave ? 'Open <code>brave://settings/downloads</code> and turn on <b>Ask where to save each file before downloading</b>.'
      : firefox ? 'Open <b>Settings ▸ General ▸ Files and Applications</b> and choose <b>Always ask you where to save files</b>.'
      : 'In your browser\'s download settings, turn on asking where to save each file.';
    openModal('Save as',
      field('File name', '<input id="saveName" spellcheck="false" value="' + esc(safeName()) + '">', 'Saved as a .emergy.json file.') +
      '<div class="btnrow"><button data-act="save-named">Save</button></div>' +
      '<h3>Choosing the folder</h3><p class="small">' + (brave ? 'Brave does' : 'This browser does') + ' not let a web page open a folder dialog, so files go wherever your browser puts downloads. To be asked each time:</p>' +
      '<p class="small">' + ask + ' You can then pick any folder, including a Google Drive folder if Google Drive for desktop is installed.</p>' +
      '<p class="small muted">' + (brave ? 'Or, to let Save update the same file each time as in Chrome and Edge, enable <code>brave://flags/#file-system-access-api</code> and restart Brave.' : 'In Chrome and Edge the folder dialog opens directly, and Save updates the same file each time.') + '</p>');
    setTimeout(function () { var i = $('saveName'); if (i) { i.focus(); i.select(); } }, 30);
  }
  function saveNamed() {
    var name = $('saveName').value.replace(/\.emergy\.json$|\.json$/i, '').replace(/[\\/:*?"<>|]+/g, '').trim() || safeName();
    closeModal(); download(name + '.emergy.json', modelBlob()); hint('Saved ' + name + '.emergy.json', 3000);
  }
  function saveModelAs() {
    if (!window.showSaveFilePicker) { saveAsHelp(); return Promise.resolve(); }
    var m = model;
    return saveAs(safeName() + '.emergy.json', 'json', modelBlob).then(function (h) { if (h && model === m) fileHandle = h; });
  }
  function saveModel() {
    if (!fileHandle) return window.showSaveFilePicker ? saveModelAs() : saveAs(safeName() + '.emergy.json', 'json', modelBlob);
    var h = fileHandle;
    return writeFile(h, modelBlob()).then(function () { hint('Saved ' + h.name, 2500); }, function (err) {
      alert('Could not save to ' + h.name + ' (' + err.message + '). Use Save as… to choose a place.');
    });
  }
  function openModel() {
    if (!window.showOpenFilePicker) { $('fileInput').click(); return; }
    window.showOpenFilePicker({ id: 'emergy', types: [FILE_TYPES.json] }).then(function (hs) {
      return hs[0].getFile().then(function (f) { return f.text(); }).then(function (text) { loadModel(JSON.parse(text)); fileHandle = hs[0]; });
    }).catch(function (err) {
      if (err.name === 'AbortError') return;
      if (err.name === 'SecurityError') $('fileInput').click();
      else alert('Could not open this file: ' + err.message);
    });
  }
  function safeName() { return (model.title || 'diagram').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'diagram'; }

  function loadModel(m, keepView) {
    if (!m || !Array.isArray(m.nodes)) throw new Error('This file is not an Emergy Diagrammer diagram.');
    m.edges = m.edges || [];
    m.nodes.forEach(function (n) { n.w = n.w || 50; n.h = n.h || 40; n.x = +n.x || 0; n.y = +n.y || 0; });
    m.nodes.concat(m.edges).forEach(normalizeUnit);
    model = m; fileHandle = null;
    if (!model.timeUnit) model.timeUnit = 'yr';
    clearSelection(); undoStack = []; redoStack = [];
    update();
    if (!keepView) setTimeout(fitView, 0);
  }

  function exportSVG(forPng) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    var saved = sel; sel = { nodes: [], edge: null }; renderCanvas();
    ['frame', 'edge', 'node'].forEach(function (k) {
      var b = layers[k].getBBox();
      if (b.width || b.height) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); }
    });
    var pad = 20;
    if (!isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 100; }
    var w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad;
    var css = '.connector,.handle,.bend,.sel-outline,.hit,.frame-hit,.export-hit{display:none}' +
      'text{font-family:Helvetica,Arial,sans-serif}.label,.sublabel,.val{paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}'+
      '.label{font-size:12.5px;font-weight:600;fill:#1b1b1b}.sublabel{font-size:10.5px;fill:#6b6f76}' +
      '.val{font-size:11px;font-weight:600;fill:#1f5fbf}.line{fill:none;stroke:#333;stroke-width:1.6}.k-information .line{stroke-dasharray:5 4}' +
      '.k-control .line{stroke:#7a3d00;stroke-width:2;stroke-linecap:round;stroke-dasharray:.1 5}.k-money .line{stroke:#2e7d32;stroke-dasharray:7 4}.to-sink .line{stroke:#555;stroke-width:1.1;stroke-dasharray:3 3}' +
      '.elabel{font-size:11.5px;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}.v-energy{fill:#333}.v-emergy{fill:#1f5fbf;font-weight:600}' +
      '.glyph{font-size:15px;font-weight:700;font-family:Georgia,serif}.eqtext{font-size:11px;font-style:italic;font-family:Georgia,serif;paint-order:stroke;stroke:#fff;stroke-width:3px}' +
      '.arm{font-size:11.5px;font-weight:700;font-style:italic;fill:#7a3d00;font-family:Georgia,serif;paint-order:stroke;stroke:#fff;stroke-width:3px}' +
      '.v-transformity{fill:#8a3c9e;font-weight:600}.ename{font-size:11px;fill:#444;font-style:italic;paint-order:stroke;stroke:#fff;stroke-width:4px}.split-tag{font-size:10.5px;font-style:italic;fill:#555}';
    var out = '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.ceil(w) + '" height="' + Math.ceil(h) + '" viewBox="' + (x0 - pad) + ' ' + (y0 - pad) + ' ' + w + ' ' + h + '">' +
      '<style>' + css + '</style><defs>' + $('defs').innerHTML.replace(/<pattern[\s\S]*<\/pattern>/, '') + '</defs>' +
      '<rect x="' + (x0 - pad) + '" y="' + (y0 - pad) + '" width="' + w + '" height="' + h + '" fill="#fff"/>' +
      layers.frame.innerHTML + layers.edge.innerHTML + layers.node.innerHTML + '</svg>';
    sel = saved; renderCanvas();
    return { svg: out, w: w, h: h };
  }

  function pngBlob() {
    var s = exportSVG(true), scale = 2;
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = Math.ceil(s.w * scale); c.height = Math.ceil(s.h * scale);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(resolve);
      };
      img.onerror = function () { reject(new Error('the image could not be drawn')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.svg);
    });
  }

  function exportCSV() {
    var ev = evaluation, pt = perTime();
    var q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [['Note', 'Item', 'Category', 'Data' + pt, 'Unit', 'UEV (sej/unit)', 'Solar emergy (sej' + pt + ')', 'Renewable fraction', 'Counted', 'UEV reference'].join(',')];
    ev.rows.forEach(function (r, i) {
      lines.push([i + 1, r.label, r.category, r.amount, r.unit, r.uev, r.emergy, r.renewableFraction, r.counted ? 'yes' : 'no (global renewable co-product)', r.reference].map(q).join(','));
    });
    var t = ev.totals;
    lines.push('');
    [['R (renewable incl. fractions)', t.R], ['R local', t.Rlocal], ['N', t.N], ['M', t.M], ['S', t.S], ['F = M + S', t.F], ['U = total emergy', t.U],
     ['EYR = U/F', t.EYR], ['ELR = (U-R)/R', t.ELR], ['ESI = EYR/ELR', t.ESI], ['%R', t.percentRenewable], ['EIR = F/(R+N)', t.EIR]].forEach(function (r) { lines.push(q(r[0]) + ',' + (isFinite(r[1]) ? r[1] : '')); });
    if (ev.exports.length) {
      lines.push('', 'Output,Flow' + pt + ',Unit,Emergy (track summing),UEV of output,U / output');
      ev.exports.forEach(function (x) { lines.push([x.label, x.energy, x.unit, x.emergy, x.transformity, x.transformityOfTotal].map(q).join(',')); });
    }
    lines.push('', 'Baseline,1.20E25 sej/yr (Brown et al. 2016)');
    saveAs(safeName() + '_evaluation.csv', 'csv', function () { return new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv' }); });
  }

  /* --------------------------------------------------------------- wiring */
  function onAction(act, btn) {
    switch (act) {
      case 'new':
        if (model.nodes.length && !confirm('Start a new diagram? Unsaved changes to this one will be lost (use Save first to keep a copy).')) return;
        checkpoint(); model = blankModel(); fileHandle = null; clearSelection(); update(); view = { x: 40, y: 20, k: 1 }; applyView(); break;
      case 'open': openModel(); break;
      case 'save': saveModel(); break;
      case 'save-as': saveModelAs(); break;
      case 'save-named': saveNamed(); break;
      case 'split': { var se = edgeById(sel.edge); if (se) splitPathway(se); break; }
      case 'export-svg': saveAs(safeName() + '.svg', 'svg', function () { return new Blob([exportSVG().svg], { type: 'image/svg+xml' }); }); break;
      case 'export-png': saveAs(safeName() + '.png', 'png', pngBlob); break;
      case 'export-csv': exportCSV(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'fit': fitView(); break;
      case 'help': helpModal(); break;
      case 'close-modal': closeModal(); break;
      case 'delete': deleteSelection(); break;
      case 'duplicate': duplicateSelection(); break;
      case 'pick-uev': uevPicker(); break;
      case 'convert-uev': baselineConverter(); break;
      case 'apply-convert': {
        var v = parseFloat($('cvOut').dataset.v);
        var n = nodeById(sel.nodes[0]);
        if (n && isFinite(v)) { checkpoint(); n.uev = +v.toPrecision(4); delete n.uevItem; n.uevRef = (n.uevRef ? n.uevRef + '; ' : '') + 'converted to 1.20E25 baseline'; closeModal(); update(); }
        break;
      }
      case 'reverse': {
        var e = edgeById(sel.edge);
        var to = nodeById(e.from);
        if (to && to.type === 'source') { hint('A pathway cannot flow into a source.', 3000); break; }
        checkpoint(); var f = e.from; e.from = e.to; e.to = f; update(); break;
      }
      case 'straighten': { var e2 = edgeById(sel.edge); if (e2 && e2.bend) { checkpoint(); delete e2.bend; update(); } break; }
      case 'show-simulation': activeTab = 'simulation'; $('bottom').classList.remove('collapsed'); renderBottom(); break;
      case 'sim-csv': if (simResult) saveAs(safeName() + '_simulation.csv', 'csv', function () { return new Blob(['\ufeff' + simulationCSV()], { type: 'text/csv' }); }); break;
      case 'sim-final':
        if (simResult && simResult.t.length) {
          checkpoint();
          simResult.series.forEach(function (x) { nodeById(x.id).quantity = +x.values[x.values.length - 1].toPrecision(6); });
          update(); hint('Storages set to their final quantities. Undo to go back.', 3500);
        }
        break;
      case 'show-tracks': activeTab = 'tracks'; $('bottom').classList.remove('collapsed'); renderBottom(); break;
    }
  }

  function init() {
    setupDefs();
    renderPalette();
    $('exampleMenu').innerHTML = EXAMPLES.map(function (x, i) { return (x.group && x.group !== (EXAMPLES[i - 1] || {}).group ? '<div class="menu-head">' + esc(x.group) + '</div>' : '') + '<button data-example="' + i + '">' + esc(x.title) + '</button>'; }).join('');

    document.addEventListener('click', function (evt) {
      var mb = evt.target.closest('.menu-btn');
      document.querySelectorAll('.menu.open').forEach(function (m) { if (!mb || m !== mb.parentNode) m.classList.remove('open'); });
      if (mb) { mb.parentNode.classList.toggle('open'); return; }
      var ex = evt.target.closest('[data-example]');
      if (ex) {
        if (model.nodes.length && !confirm('Replace the current diagram with this example? (Save first to keep your work.)')) return;
        loadModel(JSON.parse(JSON.stringify(EXAMPLES[+ex.dataset.example].model)));
        return;
      }
      var a = evt.target.closest('[data-act]');
      if (a) { onAction(a.dataset.act, a); return; }
      var v = evt.target.closest('[data-view]');
      if (v) { viewMode = v.dataset.view; document.querySelectorAll('#viewMode button').forEach(function (b) { b.classList.toggle('on', b.dataset.view === viewMode); }); renderCanvas(); return; }
      var tab = evt.target.closest('[data-tab]');
      if (tab) { activeTab = tab.dataset.tab; $('bottom').classList.remove('collapsed'); renderBottom(); return; }
      var sn = evt.target.closest('[data-select-node]');
      if (sn) { sel = { nodes: [sn.dataset.selectNode], edge: null }; renderCanvas(); renderInspector(); return; }
      var se = evt.target.closest('[data-select-edge]');
      if (se) { sel = { nodes: [], edge: se.dataset.selectEdge }; renderCanvas(); renderInspector(); return; }
      var u = evt.target.closest('[data-uev]');
      if (u) {
        var n = nodeById(sel.nodes[0]);
        if (n && n.type === 'source') { checkpoint(); applyUEV(n, LIB.items[+u.dataset.uev]); closeModal(); update(); }
        return;
      }
      var pi = evt.target.closest('[data-pal]');
      if (pi) { setArmed(armed && armed.pal == pi.dataset.pal ? null : { pal: +pi.dataset.pal }); return; }
      var tool = evt.target.closest('[data-tool]');
      if (tool) { setArmed(armed && armed.tool === tool.dataset.tool ? null : { tool: tool.dataset.tool }); return; }
      if (evt.target === $('modal')) closeModal();
    });
    $('warnBadge').addEventListener('click', function () { activeTab = 'notes'; renderBottom(); });
    $('collapseBottom').addEventListener('click', function (evt) { evt.stopPropagation(); $('bottom').classList.toggle('collapsed'); });

    // palette drag and drop
    $('palette').addEventListener('dragstart', function (evt) {
      var pi = evt.target.closest('[data-pal]');
      if (!pi) return;
      evt.dataTransfer.setData('text/x-emergy-pal', pi.dataset.pal);
      evt.dataTransfer.effectAllowed = 'copy';
    });
    var wrap = $('canvasWrap');
    wrap.addEventListener('dragover', function (evt) { evt.preventDefault(); evt.dataTransfer.dropEffect = 'copy'; });
    wrap.addEventListener('drop', function (evt) {
      evt.preventDefault();
      var i = evt.dataTransfer.getData('text/x-emergy-pal');
      if (i !== '') { setArmed(null); var pt = toWorld(evt); addNodeFromPalette(+i, pt.x, pt.y); }
    });

    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('pointercancel', onPointerUp);
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('dblclick', function (evt) {
      var b = evt.target.closest('[data-bend]');
      if (b) { var e = edgeById(b.dataset.bend); if (e) { checkpoint(); delete e.bend; update(); } return; }
      var ne = evt.target.closest('[data-node]');
      if (ne) { var f = document.querySelector('#inspector [data-prop="label"]'); if (f) { f.focus(); f.select && f.select(); } }
    });

    var insp = $('inspector');
    insp.addEventListener('input', onInspectorInput);
    insp.addEventListener('focusin', onInspectorFocus);
    insp.addEventListener('change', onInspectorChange);
    $('modelTitle').addEventListener('focus', function () { pendingSnap = snapshot(); });
    $('modelTitle').addEventListener('input', function (e) { model.title = e.target.value; document.title = model.title + ' – Emergy Diagrammer'; autosave(); });
    $('modelTitle').addEventListener('change', onInspectorChange);
    $('tabBody').addEventListener('input', function (e) { if (e.target.id === 'notesArea') { model.notes = e.target.value; autosave(); } });
    $('tabBody').addEventListener('focusin', function (e) { if (e.target.id === 'notesArea') pendingSnap = snapshot(); });
    $('tabBody').addEventListener('change', function (e) {
      var k = e.target.dataset.sim;
      if (!k) { onInspectorChange(); return; }
      checkpoint(); model.sim = model.sim || {};
      if (e.target.tagName === 'SELECT') { if (e.target.value && e.target.value !== 'rk4') model.sim[k] = e.target.value; else delete model.sim[k]; }
      else if (num(e.target.value) > 0) model.sim[k] = num(e.target.value); else delete model.sim[k];
      update({ keepInspector: true });
    });

    $('fileInput').addEventListener('change', function (evt) {
      var f = evt.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try { loadModel(JSON.parse(r.result)); } catch (err) { alert('Could not open this file: ' + err.message); }
      };
      r.readAsText(f);
      evt.target.value = '';
    });

    document.addEventListener('keydown', function (evt) {
      var typing = evt.target.matches('input, textarea, select');
      if (evt.key === 'Escape') { if (!$('modal').hidden) closeModal(); setArmed(null); layers.overlay.innerHTML = ''; drag = null; return; }
      if (evt.key === 'Enter' && evt.target.id === 'saveName') { evt.preventDefault(); saveNamed(); return; }
      var ctrl = evt.ctrlKey || evt.metaKey;
      if (typing && !(ctrl && evt.key.toLowerCase() === 's')) return;
      if (ctrl && evt.key.toLowerCase() === 'z') { evt.preventDefault(); evt.shiftKey ? redo() : undo(); }
      else if (ctrl && evt.key.toLowerCase() === 'y') { evt.preventDefault(); redo(); }
      else if (ctrl && evt.key.toLowerCase() === 'd') { evt.preventDefault(); duplicateSelection(); }
      else if (ctrl && evt.key.toLowerCase() === 's') { evt.preventDefault(); onAction(evt.shiftKey ? 'save-as' : 'save'); }
      else if (evt.key === 'Delete' || evt.key === 'Backspace') { evt.preventDefault(); deleteSelection(); }
      else if (evt.key.indexOf('Arrow') === 0 && sel.nodes.length) {
        evt.preventDefault();
        var step = evt.shiftKey ? 10 : 1;
        var dx = evt.key === 'ArrowLeft' ? -step : evt.key === 'ArrowRight' ? step : 0;
        var dy = evt.key === 'ArrowUp' ? -step : evt.key === 'ArrowDown' ? step : 0;
        checkpoint();
        sel.nodes.forEach(function (id) { var n = nodeById(id); n.x += dx; n.y += dy; });
        update({ keepInspector: true });
      }
    });
    window.addEventListener('resize', function () { applyView(); if (activeTab === 'simulation') renderBottom(); });

    document.querySelectorAll('#viewMode button').forEach(function (b) { b.classList.toggle('on', b.dataset.view === viewMode); });

    var stored = null;
    try { stored = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { stored = null; }
    if (stored && stored.nodes && stored.nodes.length) loadModel(stored);
    else if (EXAMPLES.length) loadModel(JSON.parse(JSON.stringify(EXAMPLES[0].model)));
    else update();
  }

  init();
})();
