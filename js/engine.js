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

  var NON_FLOW_TYPES = { boundary: 1, label: 1 };
  var MAX_TRACKS = 400000;       // safety cap on enumerated tracks
  var MAX_STORED_TRACKS = 300;   // tracks kept per target for explanations

  function num(v) {
    if (v === null || v === undefined || v === '') return NaN;
    var x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
    return isFinite(x) ? x : NaN;
  }

  /** Emergy carried by a pathway? */
  function carriesEmergy(edge, nodesById) {
    if (edge.kind === 'money') return false;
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
      outs.forEach(function (e) { var x = num(e.energy); if (!isNaN(x)) { amount += x; any = true; } });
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
      var energies = g.map(function (e) { return num(e.energy); });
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

  /**
   * Run track summing on a model {nodes:[], edges:[]}.
   * Returns empower (sej/time) for every node and pathway, transformities,
   * per-source contributions and the individual tracks for explanations.
   */
  function compute(model) {
    var warnings = [];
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

    var out = { nodes: {}, edges: {}, tracks: tracks, trackTotals: trackTotals, perSource: perSource,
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
      var en = num(e.energy);
      out.edges[e.id] = { empower: em, carries: carries, bySource: by,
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
        if (e.to === n.id && e.kind !== 'money') { var x = num(e.energy); if (!isNaN(x)) { energy += x; any = true; } }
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

  var api = { compute: compute, evaluate: evaluate, describeTrack: describeTrack, fmt: fmt,
              CATEGORY_NAMES: CATEGORY_NAMES, carriesEmergy: carriesEmergy };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EmergyEngine = api;
})(typeof window !== 'undefined' ? window : this);
