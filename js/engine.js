/*
 * Emergy Diagrammer - accounting engine
 * Copyright (C) 2026  Licensed under the GNU GPL v3 or later (see LICENSE).
 *
 * Steady-state emergy accounting by track summing (Odum 1996, ch. 6;
 * Tennenbaum 1988), with the co-product rule described by Valyi & Ortega
 * (2004): emergy that left a process as co-products is not added again
 * where those co-products recombine; only the largest contribution counts.
 *
 * Rules applied while tracking each source separately:
 *   1. All of a source's emergy goes to the pathways it supports.
 *   2. At a SPLIT (branches of the same kind of flow) emergy divides in
 *      the same ratio as the energy (or mass) on the branches.
 *   3. Each CO-PRODUCT branch carries the full emergy of the process.
 *   4. A track ends where it reaches a component it already passed through
 *      ("crosses its own tail"): feedback is not counted twice.
 *   5. Where co-product branches from the same process meet again, only the
 *      largest contribution is kept.
 *   6. Sources marked as co-products of one global process (sun, wind, rain
 *      ...) are combined by taking the largest, not the sum.
 * Money flows and flows to heat sinks carry no emergy.
 *
 * Works in the browser (window.EmergyEngine) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  var Expr = (typeof module !== 'undefined' && module.exports) ? require('./expr.js') : root.EmergyExpr;
  var NON_FLOW_TYPES = { boundary: 1, label: 1 };
  // components that may have an output equation (Odum, Systems Ecology, ch. 8)
  var EQUATION_TYPES = { interaction: 1, switch: 1, producer: 1, consumer: 1, process: 1, storage: 1, transaction: 1 };
  var flowsNow = null;           // resolved pathway flows during a computation
  var MAX_TRACKS = 400000;       // safety cap on enumerated tracks
  var MAX_STORED_TRACKS = 300;   // tracks kept per target for explanations

  function num(v) {
    if (v === null || v === undefined || v === '') return NaN;
    var x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
    return isFinite(x) ? x : NaN;
  }

  /** Flow on a pathway: resolved from equations when available, else the number entered. */
  function flowOf(e) {
    if (flowsNow && Object.prototype.hasOwnProperty.call(flowsNow, e.id)) return flowsNow[e.id];
    return num(e.energy);
  }
  function isFormula(v) { return typeof v === 'string' && /^\s*=/.test(v); }

  /** Emergy carried by a pathway? */
  function carriesEmergy(edge, nodesById) {
    if (edge.kind === 'money') return false;
    if (flowOf(edge) === 0) return false; // a switched-off or zero flow carries nothing
    var t = nodesById[edge.to];
    if (!t || t.type === 'sink') return false;
    if (NON_FLOW_TYPES[t.type]) return false;
    var f = nodesById[edge.from];
    if (!f || NON_FLOW_TYPES[f.type]) return false;
    return true;
  }

  /** Source emergy (sej per time) = amount x UEV. */
  function sourceEmergy(node, outs) {
    var amount = num(node.amount);
    if (isNaN(amount)) {
      // fall back on the energy of the pathways leaving the source
      amount = 0;
      var any = false;
      outs.forEach(function (e) { var x = flowOf(e); if (!isNaN(x)) { amount += x; any = true; } });
      if (!any) amount = NaN;
    }
    var uev = num(node.uev);
    if (isNaN(uev)) uev = NaN;
    return { amount: amount, uev: uev, emergy: amount * uev };
  }

  /**
   * Group the emergy-carrying outputs of a node into "items".
   * Items combine with max (co-products); edges inside one item add (split).
   */
  function outputItems(node, outs, warnings) {
    if (!outs.length) return [];
    var mode = node.outputMode || 'split';
    var groups = [];
    if (outs.length === 1) {
      groups = [[outs[0]]];
    } else if (mode === 'coproduct') {
      groups = outs.map(function (e) { return [e]; });
    } else if (mode === 'custom') {
      var byTag = {};
      outs.forEach(function (e) {
        var tag = (e.splitGroup || '').trim();
        if (!tag) { groups.push([e]); return; }
        if (!byTag[tag]) { byTag[tag] = []; groups.push(byTag[tag]); }
        byTag[tag].push(e);
      });
    } else {
      groups = [outs.slice()];
    }
    return groups.map(function (g) {
      if (g.length === 1) return [{ edge: g[0], frac: 1 }];
      var energies = g.map(function (e) { return flowOf(e); });
      var missing = energies.some(function (x) { return isNaN(x) || x < 0; });
      var total = energies.reduce(function (a, b) { return a + (isNaN(b) ? 0 : b); }, 0);
      if (missing || total <= 0) {
        warnings.push('Split at "' + (node.label || node.id) + '": some branches have no energy value, so the emergy was divided equally.');
        return g.map(function (e) { return { edge: e, frac: 1 / g.length }; });
      }
      return g.map(function (e, i) { return { edge: e, frac: energies[i] / total }; });
    });
  }

  function addInto(dst, src) {
    for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) dst[k] = (dst[k] || 0) + src[k];
    return dst;
  }
  function maxInto(dst, src) {
    for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) dst[k] = Math.max(dst[k] || 0, src[k]);
    return dst;
  }

  /* ------------------------------------------------------------------
   * Equations. Each component of EQUATION_TYPES may carry
   *   node.equation  – its output J as a function of its inputs, e.g. "k*A*B"
   *   node.params    – constants, e.g. "k = 4E-5; T = 4000"
   * Each pathway into a component is an input arm with a name (edge.var,
   * default A, B, C ... in drawing order) whose value is the flow on it.
   * Pathway flows may be numbers, formulas starting with "=" (e.g. "=0.25*J",
   * evaluated in the scope of the component the pathway leaves), or blank:
   * a blank single output of a component with an equation takes J.
   * Storages may have a quantity (node.quantity) with a name (node.varName);
   * model.params holds constants for the whole diagram.
   * ------------------------------------------------------------------ */

  var LETTERS = 'ABCDEFGHIJKLMNOPRSUVWXYZ'.split(''); // Q and T left for storages and thresholds

  /** Name of each pathway as an input arm of the component it enters. */
  function inputNames(model) {
    var used = {}, names = {};
    (model.edges || []).forEach(function (e) {
      if (e.var) { (used[e.to] = used[e.to] || {})[e.var] = 1; names[e.id] = e.var; }
    });
    (model.edges || []).forEach(function (e) {
      if (e.var) return;
      var u = used[e.to] = used[e.to] || {};
      for (var i = 0; i < LETTERS.length; i++) if (!u[LETTERS[i]]) { u[LETTERS[i]] = 1; names[e.id] = LETTERS[i]; return; }
      names[e.id] = 'X' + e.id;
    });
    return names;
  }
  function nextInputName(model, nodeId) {
    var used = {};
    var names = inputNames(model);
    (model.edges || []).forEach(function (e) { if (e.to === nodeId) used[names[e.id]] = 1; });
    for (var i = 0; i < LETTERS.length; i++) if (!used[LETTERS[i]]) return LETTERS[i];
    return 'X' + (Object.keys(used).length + 1);
  }

  function Pending(name) { this.pending = name; }

  /** Resolve every pathway flow, evaluating equations in dependency order. */
  function resolveFlows(model, warnings) {
    var nodes = model.nodes || [], edges = model.edges || [];
    var byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; });
    var inNames = inputNames(model);
    var flows = {}, nodeJ = {}, nodeErr = {}, edgeErr = {}, paramVals = {};
    var hasEq = function (n) { return n && EQUATION_TYPES[n.type] && n.equation && String(n.equation).trim(); };

    // constants for the whole diagram and storage quantities
    var globals = Expr.parseParams(model.params || '', function () { return undefined; });
    globals.errors.forEach(function (m) { warnings.push('Diagram constants – ' + m); });
    var stocks = {};
    nodes.forEach(function (n) {
      if (n.varName && String(n.varName).trim()) {
        var q = num(n.quantity);
        stocks[String(n.varName).trim()] = isNaN(q) ? NaN : q;
      }
    });
    var outerLookup = function (name) {
      if (Object.prototype.hasOwnProperty.call(globals.values, name)) return globals.values[name];
      if (Object.prototype.hasOwnProperty.call(stocks, name)) {
        if (isNaN(stocks[name])) throw new Pending(name);
        return stocks[name];
      }
      return undefined;
    };
    // constants of each component
    nodes.forEach(function (n) {
      if (!EQUATION_TYPES[n.type] || !n.params) return;
      var r = Expr.parseParams(n.params, function (name) { try { return outerLookup(name); } catch (e) { return NaN; } });
      paramVals[n.id] = r.values;
      r.errors.forEach(function (m) { (nodeErr[n.id] = nodeErr[n.id] || []).push('Constants – ' + m); });
    });

    function scopeFor(nodeId, allowJ) {
      return function (name) {
        var pv = paramVals[nodeId];
        if (pv && Object.prototype.hasOwnProperty.call(pv, name)) return pv[name];
        for (var i = 0; i < edges.length; i++) {
          var e = edges[i];
          if (e.to === nodeId && inNames[e.id] === name) {
            var v = flows[e.id];
            if (v === undefined || isNaN(v)) throw new Pending(name);
            return v;
          }
        }
        if (allowJ && name === 'J') {
          if (nodeJ[nodeId] === undefined || isNaN(nodeJ[nodeId])) throw new Pending('J');
          return nodeJ[nodeId];
        }
        return outerLookup(name);
      };
    }

    var parsed = {};
    function ast(key, src) {
      if (!parsed[key] || parsed[key].src !== src) {
        try { parsed[key] = { src: src, ast: Expr.parse(src) }; }
        catch (e) { parsed[key] = { src: src, err: e.message }; }
      }
      return parsed[key];
    }

    edges.forEach(function (e) { if (!isFormula(e.energy)) { var x = num(e.energy); if (!isNaN(x)) flows[e.id] = x; } });

    // single emergy-carrying output (other than heat) of each component
    function productOuts(nid) {
      return edges.filter(function (e) {
        var t = byId[e.to];
        return e.from === nid && e.kind !== 'money' && t && t.type !== 'sink' && !NON_FLOW_TYPES[t.type];
      });
    }

    var pendingWhy = {};
    var maxPass = nodes.length + edges.length + 3;
    for (var pass = 0; pass < maxPass; pass++) {
      var changed = false;
      nodes.forEach(function (n) {
        if (!hasEq(n) || nodeJ[n.id] !== undefined) return;
        var a = ast('n:' + n.id, String(n.equation));
        if (a.err) { nodeJ[n.id] = NaN; (nodeErr[n.id] = nodeErr[n.id] || []).push(a.err); changed = true; return; }
        try { nodeJ[n.id] = Expr.evaluate(a.ast, scopeFor(n.id, false)); changed = true; delete pendingWhy['n:' + n.id]; }
        catch (err) {
          if (err instanceof Pending) { pendingWhy['n:' + n.id] = err.pending; return; }
          nodeJ[n.id] = NaN; (nodeErr[n.id] = nodeErr[n.id] || []).push(err.message); changed = true;
        }
      });
      edges.forEach(function (e) {
        if (flows[e.id] !== undefined) return;
        if (isFormula(e.energy)) {
          var a = ast('e:' + e.id, String(e.energy).replace(/^\s*=/, ''));
          if (a.err) { flows[e.id] = NaN; edgeErr[e.id] = a.err; changed = true; return; }
          try { flows[e.id] = Expr.evaluate(a.ast, scopeFor(e.from, true)); changed = true; delete pendingWhy['e:' + e.id]; }
          catch (err) {
            if (err instanceof Pending) { pendingWhy['e:' + e.id] = err.pending; return; }
            flows[e.id] = NaN; edgeErr[e.id] = err.message; changed = true;
          }
          return;
        }
        var from = byId[e.from];
        if (hasEq(from) && nodeJ[from.id] !== undefined && !isNaN(nodeJ[from.id]) && String(e.energy == null ? '' : e.energy).trim() === '') {
          var outs = productOuts(from.id).filter(function (o) { return !isFormula(o.energy) && isNaN(num(o.energy)); });
          if (outs.length === 1 && outs[0].id === e.id) { flows[e.id] = nodeJ[from.id]; changed = true; }
        }
      });
      if (!changed) break;
    }

    // report what could not be computed and check equations against entered flows
    var label = function (n) { return '"' + (n.label || n.type) + '"'; };
    nodes.forEach(function (n) {
      if (!hasEq(n)) return;
      if (nodeErr[n.id]) nodeErr[n.id].forEach(function (m) { warnings.push('Equation at ' + label(n) + ': ' + m); });
      else if (nodeJ[n.id] === undefined) {
        var why = pendingWhy['n:' + n.id];
        (nodeErr[n.id] = nodeErr[n.id] || []).push('needs a value for ' + why);
        warnings.push('Equation at ' + label(n) + ' needs a value for ' + why + ' (give that pathway a flow, or that storage a quantity).');
      } else {
        var outs = productOuts(n.id);
        var blanks = outs.filter(function (o) { return !isFormula(o.energy) && isNaN(num(o.energy)); });
        if (blanks.length > 1) warnings.push(label(n) + ' has an equation and ' + blanks.length + ' outputs without flows: give each a flow, or a formula such as =0.5*J.');
        if (outs.length === 1 && !isFormula(outs[0].energy) && !isNaN(num(outs[0].energy))) {
          var entered = num(outs[0].energy), J = nodeJ[n.id];
          if (Math.abs(entered - J) > 0.01 * Math.max(Math.abs(J), Math.abs(entered), 1e-300))
            warnings.push('At ' + label(n) + ' the equation gives J = ' + fmt(J) + ' but the output pathway says ' + fmt(entered) + '. Clear the pathway flow to use the equation.');
        }
      }
    });
    edges.forEach(function (e) {
      if (edgeErr[e.id]) warnings.push('Formula on pathway from ' + label(byId[e.from] || {}) + ': ' + edgeErr[e.id]);
      else if (isFormula(e.energy) && flows[e.id] === undefined) {
        edgeErr[e.id] = 'needs a value for ' + pendingWhy['e:' + e.id];
        warnings.push('Formula on pathway from ' + label(byId[e.from] || {}) + ' needs a value for ' + pendingWhy['e:' + e.id] + '.');
      }
    });
    edges.forEach(function (e) { if (flows[e.id] === undefined) flows[e.id] = NaN; });
    nodes.forEach(function (n) { if (hasEq(n) && nodeJ[n.id] === undefined) nodeJ[n.id] = NaN; });
    return { edges: flows, nodes: nodeJ, nodeErrors: nodeErr, edgeErrors: edgeErr, inputNames: inNames, params: paramVals, globals: globals.values };
  }

  /**
   * Run track summing on a model {nodes:[], edges:[]}.
   * Returns empower (sej/time) for every node and pathway, transformities,
   * per-source contributions and the individual tracks for explanations.
   */
  function compute(model) {
    var warnings = [];
    var resolved = resolveFlows(model, warnings);
    flowsNow = resolved.edges;
    try { return computeTracks(model, warnings, resolved); } finally { flowsNow = null; }
  }

  function computeTracks(model, warnings, resolved) {
    var nodes = (model.nodes || []).filter(function (n) { return !NON_FLOW_TYPES[n.type]; });
    var nodesById = {};
    nodes.forEach(function (n) { nodesById[n.id] = n; });
    var edges = (model.edges || []).filter(function (e) { return nodesById[e.from] && nodesById[e.to]; });

    var outsByNode = {};
    nodes.forEach(function (n) { outsByNode[n.id] = []; });
    edges.forEach(function (e) { if (carriesEmergy(e, nodesById)) outsByNode[e.from].push(e); });

    var itemsByNode = {};
    nodes.forEach(function (n) { itemsByNode[n.id] = outputItems(n, outsByNode[n.id], warnings); });

    var sources = nodes.filter(function (n) { return n.type === 'source'; });
    var trackCount = 0;
    var aborted = false;
    var tracks = {};   // key -> [{source, nodes:[ids], fracs:[], amount, ends}]
    var trackTotals = {}; // key -> number of tracks (including ones not stored)

    function storeTrack(key, rec) {
      trackTotals[key] = (trackTotals[key] || 0) + 1;
      var list = tracks[key] || (tracks[key] = []);
      if (list.length < MAX_STORED_TRACKS) list.push(rec);
    }

    var perSource = {}; // sourceId -> {key: value}
    var sourceInfo = {};

    sources.forEach(function (s) {
      var info = sourceEmergy(s, outsByNode[s.id]);
      sourceInfo[s.id] = info;
      if (isNaN(info.emergy)) {
        warnings.push('Source "' + (s.label || s.id) + '" needs an amount and a UEV to contribute emergy.');
        perSource[s.id] = {};
        return;
      }
      var pathNodes = [s.id];
      var pathFracs = [];
      var onPath = {}; onPath[s.id] = true;

      function rec(v, a) {
        var items = itemsByNode[v];
        if (!items.length) return {};
        var combined = null;
        for (var i = 0; i < items.length; i++) {
          var d = {};
          var item = items[i];
          for (var j = 0; j < item.length; j++) {
            if (aborted) return d;
            var e = item[j].edge, f = item[j].frac, b = a * f, w = e.to;
            if (++trackCount > MAX_TRACKS) { aborted = true; return d; }
            d['e:' + e.id] = (d['e:' + e.id] || 0) + b;
            var ends = !!onPath[w];
            storeTrack('e:' + e.id, { source: s.id, nodes: pathNodes.concat([w]), fracs: pathFracs.concat([f]), amount: b, ends: ends });
            if (ends) continue; // crosses its own tail
            d['n:' + w] = (d['n:' + w] || 0) + b;
            storeTrack('n:' + w, { source: s.id, nodes: pathNodes.concat([w]), fracs: pathFracs.concat([f]), amount: b, ends: false });
            onPath[w] = true; pathNodes.push(w); pathFracs.push(f);
            addInto(d, rec(w, b));
            onPath[w] = false; pathNodes.pop(); pathFracs.pop();
          }
          combined = combined ? maxInto(combined, d) : d; // co-products: keep largest
        }
        return combined || {};
      }

      var res = rec(s.id, info.emergy);
      res['n:' + s.id] = info.emergy;
      perSource[s.id] = res;
    });

    if (aborted) warnings.push('The network has too many tracks to enumerate (more than ' + MAX_TRACKS.toLocaleString() + '); results are incomplete. Simplify loops or aggregate components.');

    // Combine sources: independent sources add; sources in one co-product group (e.g. sun, wind, rain) take the max.
    var groups = {};
    var order = [];
    sources.forEach(function (s) {
      var g = s.globalRenewable ? '__global_renewable__' : (s.coproductGroup ? 'g:' + s.coproductGroup : 's:' + s.id);
      if (!groups[g]) { groups[g] = {}; order.push(g); }
      maxInto(groups[g], perSource[s.id] || {});
    });
    var total = {};
    order.forEach(function (g) { addInto(total, groups[g]); });

    var out = { nodes: {}, edges: {}, tracks: tracks, trackTotals: trackTotals, perSource: perSource, flows: resolved,
                sourceInfo: sourceInfo, warnings: dedupe(warnings), trackCount: trackCount, aborted: aborted };
    nodes.forEach(function (n) {
      var by = {};
      sources.forEach(function (s) { var v = (perSource[s.id] || {})['n:' + n.id]; if (v) by[s.id] = v; });
      out.nodes[n.id] = { empower: total['n:' + n.id] || 0, bySource: by };
    });
    edges.forEach(function (e) {
      var carries = carriesEmergy(e, nodesById);
      var by = {};
      sources.forEach(function (s) { var v = (perSource[s.id] || {})['e:' + e.id]; if (v) by[s.id] = v; });
      var em = carries ? (total['e:' + e.id] || 0) : 0;
      var en = flowOf(e);
      out.edges[e.id] = { empower: em, carries: carries, bySource: by, flow: en,
                          transformity: (carries && en > 0) ? em / en : NaN };
    });
    return out;
  }

  function dedupe(a) { var seen = {}; return a.filter(function (x) { if (seen[x]) return false; seen[x] = 1; return true; }); }

  /* ---------------- Emergy evaluation table and indices ---------------- */

  var CATEGORY_NAMES = { R: 'Local renewable (R)', N: 'Local nonrenewable (N)', M: 'Purchased materials & energy (M)', S: 'Purchased services & labor (S)' };

  function defaultRenewableFraction(cat) { return cat === 'R' ? 1 : 0; }

  /**
   * Emergy evaluation table (Odum 1996, ch. 5; Brown & Ulgiati 2004).
   *   R = renewable emergy (local R plus any renewable fraction of N, M, S)
   *   N = local nonrenewable, F = purchased (M + S), U = total emergy used.
   *   EYR = U / F, ELR = (U - R) / R, ESI = EYR / ELR, %R = R / U,
   *   EIR = F / (R_local + N).
   */
  function evaluate(model, results) {
    results = results || compute(model);
    var nodes = (model.nodes || []);
    var sources = nodes.filter(function (n) { return n.type === 'source'; });
    var rows = sources.map(function (s) {
      var info = results.sourceInfo[s.id] || {};
      var cat = s.category || 'R';
      var rf = num(s.renewableFraction);
      if (isNaN(rf)) rf = defaultRenewableFraction(cat);
      rf = Math.max(0, Math.min(1, rf > 1 ? rf / 100 : rf));
      return { id: s.id, label: s.label || s.id, category: cat, amount: info.amount, unit: s.unit || 'J',
               uev: info.uev, uevUnit: s.uevUnit || ('sej/' + (s.unit || 'J')), reference: s.uevRef || '',
               emergy: info.emergy, renewableFraction: rf, globalRenewable: !!s.globalRenewable, counted: true };
    });
    // Only the largest of the global renewable co-products (sun, wind, rain...) is counted.
    var gr = rows.filter(function (r) { return r.globalRenewable && isFinite(r.emergy); });
    if (gr.length > 1) {
      var best = gr.reduce(function (a, b) { return b.emergy > a.emergy ? b : a; });
      gr.forEach(function (r) { if (r !== best) r.counted = false; });
    }
    var t = { R: 0, N: 0, M: 0, S: 0, renewable: 0, U: 0 };
    rows.forEach(function (r) {
      if (!r.counted || !isFinite(r.emergy)) return;
      t[r.category] = (t[r.category] || 0) + r.emergy;
      t.renewable += r.emergy * r.renewableFraction;
      t.U += r.emergy;
    });
    var F = t.M + t.S;
    var R = t.renewable;
    var idx = {
      U: t.U, R: R, Rlocal: t.R, N: t.N, M: t.M, S: t.S, F: F,
      EYR: F > 0 ? t.U / F : NaN,
      ELR: R > 0 ? (t.U - R) / R : NaN,
      EIR: (t.R + t.N) > 0 ? F / (t.R + t.N) : NaN,
      percentRenewable: t.U > 0 ? 100 * R / t.U : NaN
    };
    idx.ESI = (isFinite(idx.EYR) && idx.ELR > 0) ? idx.EYR / idx.ELR : NaN;

    var exports = nodes.filter(function (n) { return n.type === 'export'; }).map(function (n) {
      var energy = 0, any = false;
      (model.edges || []).forEach(function (e) {
        if (e.to === n.id && e.kind !== 'money') { var x = results.flows ? results.flows.edges[e.id] : num(e.energy); if (!isNaN(x)) { energy += x; any = true; } }
      });
      var em = (results.nodes[n.id] || {}).empower || 0;
      var unit = n.unit || 'J';
      return { id: n.id, label: n.label || n.id, emergy: em, energy: any ? energy : NaN, unit: unit,
               transformity: any && energy > 0 ? em / energy : NaN,
               transformityOfTotal: any && energy > 0 ? t.U / energy : NaN };
    });
    return { rows: rows, totals: idx, exports: exports };
  }

  /* ---------------- explanations ---------------- */

  function fmt(x) {
    if (!isFinite(x)) return '-';
    var a = Math.abs(x);
    if (a !== 0 && (a >= 1e7 || a < 1e-2)) {
      var s = x.toExponential(2).replace('e+', 'E').replace('e', 'E');
      return s;
    }
    return (Math.round(x * 100) / 100).toLocaleString('en-US');
  }

  /** Human-readable description of a track, in the style of Odum's Fig. 6.8 legend. */
  function describeTrack(track, model, results) {
    var byId = {};
    (model.nodes || []).forEach(function (n) { byId[n.id] = n; });
    var name = function (id) { var n = byId[id]; return n ? (n.label || n.id) : id; };
    var src = results.sourceInfo[track.source] || {};
    var parts = [name(track.nodes[0])];
    var amt = src.emergy;
    for (var i = 1; i < track.nodes.length; i++) {
      var f = track.fracs[i - 1];
      amt *= f;
      if (f < 0.999999) parts.push('splits to ' + fmt(amt) + ' → ' + name(track.nodes[i]));
      else parts.push(name(track.nodes[i]));
    }
    var text = fmt(src.emergy) + ' from ' + parts.join(' → ').replace(/→ splits/g, 'splits');
    if (track.ends) text += ' (crosses its own path here: not added again)';
    return text;
  }

  var api = { compute: compute, evaluate: evaluate, describeTrack: describeTrack, fmt: fmt, resolveFlows: resolveFlows,
              inputNames: inputNames, nextInputName: nextInputName, EQUATION_TYPES: EQUATION_TYPES,
              CATEGORY_NAMES: CATEGORY_NAMES, carriesEmergy: carriesEmergy };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EmergyEngine = api;
})(typeof window !== 'undefined' ? window : this);
