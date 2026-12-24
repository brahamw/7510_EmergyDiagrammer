/*
 * Emergy Diagrammer - accounting engine
 * Copyright (c) 2026 William W. Braham. MIT License (see LICENSE).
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

  /* Pathway kinds: energy, material, information and money are flows. A "control" pathway is a
   * sensor (Odum 1983, ch. 8): the component it enters reads the quantity of the storage (or the
   * flow J) it comes from, but nothing is drawn from it and it carries no emergy. */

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
  /** A flow may be a formula ("=0.25*J") or a share of J ("25%"). */
  var SHARE = /^\s*([0-9.]+(?:[eE][-+]?\d+)?)\s*%\s*$/;
  function isFormula(v) { return typeof v === 'string' && (/^\s*=/.test(v) || SHARE.test(v)); }
  function formulaSource(v) {
    var m = SHARE.exec(v);
    return m ? '(' + m[1] + '/100)*J' : String(v).replace(/^\s*=/, '');
  }
  function isBlank(v) { return v === null || v === undefined || String(v).trim() === ''; }

  /* ------------------------------------------------------------------
   * Time units. Everything is calculated per model.timeUnit. A number
   * entered on a pathway or source may carry its own timeUnit (s, hr, day,
   * yr), and is converted here. Equation results are per model.timeUnit.
   * The generic unit "time" (Odum's textbook examples) is not converted.
   * ------------------------------------------------------------------ */
  var SECONDS = { s: 1, hr: 3600, day: 86400, yr: 365 * 86400 };
  /** Multiply a rate per `unit` by this to get a rate per model.timeUnit. */
  function timeFactor(model, unit) {
    var to = SECONDS[model.timeUnit || 'yr'], from = SECONDS[unit];
    return to && from ? to / from : 1;
  }
  function enteredFlow(model, e) { return isFormula(e.energy) ? NaN : num(e.energy) * timeFactor(model, e.timeUnit); }
  function sourceAmount(model, n) { return num(n.amount) * timeFactor(model, n.timeUnit); }

  var TIME_ALIASES = { s: 's', sec: 's', second: 's', h: 'hr', hr: 'hr', hour: 'hr', d: 'day', day: 'day', y: 'yr', yr: 'yr', year: 'yr', a: 'yr' };
  /** "J/s" -> { unit: 'J', timeUnit: 's' }; null when the text has no time unit. */
  function splitUnit(text) {
    var m = /^\s*(.*\S)\s*\/\s*([A-Za-z]+)\s*$/.exec(text || '');
    var t = m && TIME_ALIASES[m[2].toLowerCase()];
    return t ? { unit: m[1], timeUnit: t } : null;
  }

  /** Unit of the flow on a pathway: its own, else that of what it leaves. */
  function edgeUnit(model, e, seen) {
    if (e.unit) return e.unit;
    if (e.kind === 'money') return '$';
    var f = (model.nodes || []).filter(function (n) { return n.id === e.from; })[0];
    if (!f) return 'J';
    if (f.type === 'source') return f.unit || 'J';
    if (f.type !== 'storage' && f.type !== 'junction') return 'J';
    if (f.type === 'storage' && f.unit) return f.unit;
    seen = seen || {};
    if (seen[f.id]) return 'J';
    seen[f.id] = 1;
    var into = (model.edges || []).filter(function (x) { return x.to === f.id && x.kind !== 'control'; })[0];
    return into ? edgeUnit(model, into, seen) : 'J';
  }
  function storageUnit(model, n) {
    if (n.unit) return n.unit;
    var edges = model.edges || [];
    var into = edges.filter(function (e) { return e.to === n.id && e.kind !== 'control'; })[0];
    if (into) return edgeUnit(model, into, {});
    var out = edges.filter(function (e) { return e.from === n.id && e.unit && e.kind !== 'control'; })[0];
    return out ? out.unit : 'J';
  }

  /** Emergy carried by a pathway? */
  function carriesEmergy(edge, nodesById) {
    if (edge.kind === 'money' || edge.kind === 'control') return false;
    if (flowOf(edge) === 0) return false; // a switched-off or zero flow carries nothing
    var t = nodesById[edge.to];
    if (!t || t.type === 'sink') return false;
    if (NON_FLOW_TYPES[t.type]) return false;
    var f = nodesById[edge.from];
    if (!f || NON_FLOW_TYPES[f.type]) return false;
    return true;
  }

  /** Source emergy (sej per time) = amount x UEV. */
  function sourceEmergy(node, outs, model) {
    // a constant-force source supplies whatever its pathways draw; its amount is a force, not a flow
    var amount = node.constantForce ? NaN : sourceAmount(model, node);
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
    var mode = node.type === 'junction' ? 'split' : (node.outputMode || 'split');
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
   * a blank output takes what is left of J after the other branches. J is the
   * equation's result; for a source, its amount; and for a junction (a plain
   * split or merge of a pathway, Odum 1983, Fig. 8-6a, b), the sum of its inflows.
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
  function resolveFlows(model, warnings, opts) {
    var levels = (opts && opts.stocks) || {}; // storage id -> quantity, during a simulation
    var nodes = model.nodes || [], edges = model.edges || [];
    var byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; });
    var inNames = inputNames(model);
    var flows = {}, nodeJ = {}, nodeErr = {}, edgeErr = {}, paramVals = {};
    var hasEq = function (n) { return n && EQUATION_TYPES[n.type] && n.equation && String(n.equation).trim(); };

    // constants for the whole diagram and storage quantities
    var stocks = {}; // names of storages (quantity) and sources (amount)
    function quantityOf(n) { return Object.prototype.hasOwnProperty.call(levels, n.id) ? levels[n.id] : num(n.quantity); }
    nodes.forEach(function (n) {
      if (n.varName && String(n.varName).trim()) {
        stocks[String(n.varName).trim()] = n.type === 'source' ? (n.constantForce ? num(n.amount) : sourceAmount(model, n)) : quantityOf(n);
      }
    });
    // a line such as R = J/(1 + k*Q) is a variable: it is worked out again whenever Q changes
    var globals = Expr.parseParams(model.params || '', function (name) { return Object.prototype.hasOwnProperty.call(stocks, name) ? stocks[name] : undefined; });
    globals.errors.forEach(function (m) { warnings.push('Diagram constants – ' + m); });
    var outerLookup = function (name) {
      if (Object.prototype.hasOwnProperty.call(globals.values, name)) {
        if (isNaN(globals.values[name])) throw new Pending(name);
        return globals.values[name];
      }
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
        if (allowJ && (name === 'J' || (name === 'J0' && byId[nodeId] && byId[nodeId].type === 'junction'))) {
          if (nodeJ[nodeId] === undefined || isNaN(nodeJ[nodeId])) throw new Pending('J');
          return nodeJ[nodeId];
        }
        var outer = outerLookup(name);
        // Q on its own means the quantity of the storage a pathway leaves
        if (outer === undefined && name === 'Q' && byId[nodeId] && byId[nodeId].type === 'storage') {
          var own = quantityOf(byId[nodeId]);
          if (isNaN(own)) throw new Pending('Q');
          return own;
        }
        return outer;
      };
    }

    // a control line reads a value where it starts: a storage's quantity, or the J of a source, equation or split
    var reads = function (e) { var f = byId[e.from]; return e.kind === 'control' && f && (f.type === 'storage' || f.type === 'source' || f.type === 'junction' || hasEq(f)); };
    edges.forEach(function (e) {
      if (reads(e)) { var f = byId[e.from], q = f.type === 'storage' ? quantityOf(f) : f.type === 'source' && f.constantForce ? num(f.amount) : NaN; if (!isNaN(q)) flows[e.id] = q; return; }
      var x = enteredFlow(model, e); if (!isNaN(x)) flows[e.id] = x;
    });
    nodes.forEach(function (n) { if (n.type === 'source' && !n.constantForce) { var x = sourceAmount(model, n); if (!isNaN(x)) nodeJ[n.id] = x; } });
    if (!SECONDS[model.timeUnit || 'yr'] && nodes.concat(edges).some(function (o) { return SECONDS[o.timeUnit]; }))
      warnings.push('Some flows have their own time unit, but the diagram uses the generic unit "time", so they were not converted. Choose s, hr, day or yr for the diagram.');

    // outputs (other than heat and money) of each component
    function productOuts(nid) {
      return edges.filter(function (e) {
        var t = byId[e.to];
        return e.from === nid && e.kind !== 'money' && e.kind !== 'control' && t && t.type !== 'sink' && !NON_FLOW_TYPES[t.type];
      });
    }

    function known(e) { return flows[e.id] !== undefined && !isNaN(flows[e.id]); }
    function insOf(nid) { return edges.filter(function (e) { return e.to === nid && e.kind !== 'control' && byId[e.from]; }); }
    /** Pathways that share out J, when they are branches of one flow; null when they are not. */
    function branches(n) {
      var mode = n.type === 'junction' ? 'split' : (n.outputMode || 'split');
      if (n.type === 'junction') return edges.filter(function (e) { return e.from === n.id && e.kind !== 'control' && byId[e.to]; });
      var outs = edges.filter(function (e) { return e.from === n.id && e.kind !== 'money' && e.kind !== 'control' && byId[e.to] && !NON_FLOW_TYPES[byId[e.to].type]; });
      // heat losses count only for a source; an equation gives useful output, after losses
      if (n.type !== 'source') outs = outs.filter(function (e) { return byId[e.to].type !== 'sink'; });
      if (outs.length > 1 && mode !== 'split') return null;
      var u = n.type === 'source' ? (n.unit || 'J') : null;
      return u && outs.some(function (e) { return e.unit && e.unit !== u; }) ? null : outs;
    }
    /** What a blank pathway carries: J less the other branches. undefined if not known (yet). */
    function remainder(n, e) {
      var J = nodeJ[n.id];
      if (J === undefined || isNaN(J)) return undefined;
      var br = branches(n);
      if (!br) {
        if (n.type === 'source') return undefined;
        var blanks = productOuts(n.id).filter(function (o) { return isBlank(o.energy); });
        return blanks.length === 1 && blanks[0].id === e.id ? J : undefined;
      }
      if (br.indexOf(e) < 0) return undefined;
      var left = J;
      for (var i = 0; i < br.length; i++) {
        if (br[i] === e) continue;
        if (isBlank(br[i].energy) && byId[br[i].to].type === 'sink') continue; // an unmeasured heat loss
        if (!known(br[i])) return undefined;
        left -= flows[br[i].id];
      }
      return left < -1e-9 * Math.abs(J) ? 0 : Math.max(0, left);
    }
    var hasJ = function (n) { return n && (hasEq(n) || n.type === 'source' || n.type === 'junction'); };

    var pendingWhy = {};
    var maxPass = nodes.length + edges.length + 3;
    for (var pass = 0; pass < maxPass; pass++) {
      var changed = false;
      nodes.forEach(function (n) {
        if (nodeJ[n.id] !== undefined) return;
        if (n.type === 'junction') {
          var ins = insOf(n.id);
          if (ins.length && ins.every(known)) {
            nodeJ[n.id] = ins.reduce(function (a, e) { return a + flows[e.id]; }, 0); changed = true;
          }
          return;
        }
        if (!hasEq(n)) return;
        var a = ast(String(n.equation));
        if (a.err) { nodeJ[n.id] = NaN; (nodeErr[n.id] = nodeErr[n.id] || []).push(a.err); changed = true; return; }
        try { nodeJ[n.id] = Expr.evaluate(a.ast, scopeFor(n.id, false)); changed = true; delete pendingWhy['n:' + n.id]; }
        catch (err) {
          if (err instanceof Pending) { pendingWhy['n:' + n.id] = err.pending; return; }
          nodeJ[n.id] = NaN; (nodeErr[n.id] = nodeErr[n.id] || []).push(err.message); changed = true;
        }
      });
      edges.forEach(function (e) {
        if (flows[e.id] !== undefined) return;
        if (reads(e)) {
          if (byId[e.from].type !== 'storage' && nodeJ[e.from] !== undefined && !isNaN(nodeJ[e.from])) { flows[e.id] = nodeJ[e.from]; changed = true; }
          return;
        }
        if (isFormula(e.energy)) {
          var a = ast(formulaSource(e.energy));
          if (a.err) { flows[e.id] = NaN; edgeErr[e.id] = a.err; changed = true; return; }
          try { flows[e.id] = Expr.evaluate(a.ast, scopeFor(e.from, true)); changed = true; delete pendingWhy['e:' + e.id]; }
          catch (err) {
            if (err instanceof Pending) { pendingWhy['e:' + e.id] = err.pending; return; }
            flows[e.id] = NaN; edgeErr[e.id] = err.message; changed = true;
          }
          return;
        }
        var from = byId[e.from];
        if (hasJ(from) && isBlank(e.energy) && byId[e.to] && !(byId[e.to].type === 'sink' && from.type !== 'junction')) {
          var rest = remainder(from, e);
          if (rest !== undefined) { flows[e.id] = rest; changed = true; }
        }
      });
      // a junction whose branches are all given sets the blank pathway into it
      if (!changed) nodes.forEach(function (n) {
        if (changed || n.type !== 'junction' || nodeJ[n.id] !== undefined) return;
        var outs = branches(n), ins = insOf(n.id), open = ins.filter(function (e) { return !known(e); });
        if (!outs.length || !outs.every(known) || open.length !== 1 || !isBlank(open[0].energy) || flows[open[0].id] !== undefined) return;
        var total = outs.reduce(function (a, e) { return a + flows[e.id]; }, 0);
        ins.forEach(function (e) { if (e !== open[0]) total -= flows[e.id]; });
        flows[open[0].id] = Math.max(0, total); changed = true;
      });
      if (!changed) break;
    }

    // report what could not be computed and check equations against entered flows
    var label = function (n) { return '"' + (n.label || n.type) + '"'; };
    var close = function (a, b) { return Math.abs(a - b) <= 0.01 * Math.max(Math.abs(a), Math.abs(b), 1e-300); };
    nodes.forEach(function (n) {
      if (n.type !== 'source' && n.type !== 'junction') return;
      var br = branches(n), J = nodeJ[n.id], what = n.type === 'source' ? 'Source ' + label(n) : 'Split ' + (n.label ? label(n) : 'point');
      if (n.type === 'junction' && br.length && J === undefined) { warnings.push(what + ': the flow coming in is not known. Give that pathway a flow.'); return; }
      if (!br || !br.length || J === undefined) return;
      var open = br.filter(function (e) { return !known(e) && byId[e.to].type !== 'sink'; });
      if (open.length) { if (n.type === 'junction' && open.length > 1) warnings.push(what + ' has ' + open.length + ' blank branches. Leave at most one blank; it takes the remainder.'); return; }
      var sum = br.reduce(function (a, e) { return a + (known(e) ? flows[e.id] : 0); }, 0);
      if (close(sum, J)) return;
      if (n.type === 'source') warnings.push(what + ' supplies ' + fmt(J) + ' but the pathways leaving it carry ' + fmt(sum) + '. The source amount sets the emergy. Leave a pathway blank to give it the amount that is left.');
      else if (sum > J) warnings.push(what + ': the branches carry ' + fmt(sum) + ', more than the ' + fmt(J) + ' coming in.');
      else warnings.push(what + ': ' + fmt(J - sum) + ' of the ' + fmt(J) + ' coming in goes nowhere. Leave one branch blank to take the remainder.');
    });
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
        var parts = branches(n);
        if (parts && parts.length > 1 && parts.every(known)) {
          var given = parts.reduce(function (a, e) { return a + flows[e.id]; }, 0);
          if (given > nodeJ[n.id] && !close(given, nodeJ[n.id])) warnings.push(label(n) + ': the split outputs carry ' + fmt(given) + ', more than J = ' + fmt(nodeJ[n.id]) + '. If they are different products, mark them as co-products.');
        }
        if (blanks.length > 1) warnings.push(label(n) + ' has an equation and ' + blanks.length + ' outputs without flows: give each a flow, or a formula such as =0.5*J.');
        if (outs.length === 1 && !isFormula(outs[0].energy) && !isNaN(num(outs[0].energy))) {
          var entered = enteredFlow(model, outs[0]), J = nodeJ[n.id];
          if (Math.abs(entered - J) > 0.01 * Math.max(Math.abs(J), Math.abs(entered), 1e-300))
            warnings.push('At ' + label(n) + ' the equation gives J = ' + fmt(J) + ' but the output pathway says ' + fmt(entered) + '. Clear the pathway flow to use the equation.');
        }
      }
    });
    edges.forEach(function (e) {
      if (edgeErr[e.id]) warnings.push('Formula on pathway from ' + label(byId[e.from] || {}) + ': ' + edgeErr[e.id]);
      else if (isFormula(e.energy) && !reads(e) && flows[e.id] === undefined) {
        if (pendingWhy['e:' + e.id] === 'J') pendingWhy['e:' + e.id] = 'J (the component it leaves needs an equation, or a source its amount)';
        edgeErr[e.id] = 'needs a value for ' + pendingWhy['e:' + e.id];
        warnings.push('Formula on pathway from ' + label(byId[e.from] || {}) + ' needs a value for ' + pendingWhy['e:' + e.id] + '.');
      }
    });
    edges.forEach(function (e) { if (flows[e.id] === undefined) flows[e.id] = NaN; });
    nodes.forEach(function (n) { if (hasEq(n) && nodeJ[n.id] === undefined) nodeJ[n.id] = NaN; });
    return { edges: flows, nodes: nodeJ, nodeErrors: nodeErr, edgeErrors: edgeErr, inputNames: inNames, params: paramVals, globals: globals.values };
  }

  var astCache = {}, astCount = 0;
  function ast(src) {
    if (!Object.prototype.hasOwnProperty.call(astCache, src)) {
      if (++astCount > 2000) { astCache = {}; astCount = 0; }
      try { astCache[src] = { ast: Expr.parse(src) }; } catch (e) { astCache[src] = { err: e.message }; }
    }
    return astCache[src];
  }

  /* ------------------------------------------------------------------
   * Storages: dQ/dt = inflows - outflows (heat losses included).
   * ------------------------------------------------------------------ */

  /** Inflow, outflow and net change of every storage, per model.timeUnit. */
  function storageBalances(model, flows) {
    return (model.nodes || []).filter(function (n) { return n.type === 'storage'; }).map(function (n) {
      var unit = storageUnit(model, n);
      var b = { id: n.id, label: n.label || n.varName || 'Storage', unit: unit, quantity: num(n.quantity), inflow: 0, outflow: 0, unknown: [], otherUnits: [] };
      (model.edges || []).forEach(function (e) {
        if ((e.to !== n.id && e.from !== n.id) || e.kind === 'control') return;
        var u = edgeUnit(model, e);
        if (u !== unit) { if (e.kind !== 'money') b.otherUnits.push(u); return; }
        var v = flows[e.id];
        if (v === undefined || isNaN(v)) { b.unknown.push(e.id); return; }
        if (e.to === n.id) b.inflow += v; else b.outflow += v;
      });
      b.net = b.inflow - b.outflow;
      b.complete = !b.unknown.length && !b.otherUnits.length;
      b.turnover = b.outflow > 0 ? b.quantity / b.outflow : NaN;
      return b;
    });
  }

  /**
   * All storages over time. opts: duration and dt in model.timeUnit (dt defaults to duration/400);
   * method 'rk4' (4th-order Runge-Kutta, default) or 'euler' (Q + dQ/dt*dt, as in spreadsheet models).
   * Returns { t:[], dt, notes:[], series: storages, variables: defined names that vary,
   *           flows: pathways } where each item is {id, label, unit, values:[]}.
   */
  var MAX_STEPS = 5000;
  function simulate(model, opts) {
    opts = opts || {};
    var duration = num(opts.duration), dt = num(opts.dt), euler = opts.method === 'euler', notes = [];
    if (!(duration > 0)) duration = 100;
    if (!(dt > 0)) dt = duration / 400;
    if (duration / dt > MAX_STEPS) { dt = duration / MAX_STEPS; notes.push('The time step was raised to ' + fmtSig(dt) + ' to keep the run to ' + MAX_STEPS.toLocaleString('en-US') + ' steps.'); }
    var steps = Math.max(1, Math.round(duration / dt));
    dt = duration / steps;
    var stores = (model.nodes || []).filter(function (n) { return n.type === 'storage'; });
    var start = {};
    stores.forEach(function (n) {
      var q = num(n.quantity);
      if (isNaN(q)) { q = 0; notes.push('"' + (n.label || 'Storage') + '" has no starting quantity, so it starts at 0.'); }
      start[n.id] = q;
    });
    function state(q) {
      var f = resolveFlows(model, [], { stocks: q }), out = { net: {}, flows: f.edges, globals: f.globals };
      out.balances = storageBalances(model, f.edges);
      out.balances.forEach(function (b) { out.net[b.id] = b.net; });
      return out;
    }
    state(start).balances.forEach(function (b) {
      if (b.unknown.length) notes.push('"' + b.label + '" has ' + b.unknown.length + ' pathway' + (b.unknown.length > 1 ? 's' : '') + ' without a flow (counted as zero).');
      if (b.otherUnits.length) notes.push('"' + b.label + '" is counted in ' + b.unit + '; pathways in ' + dedupe(b.otherUnits).join(', ') + ' are left out of its balance.');
    });
    /** rows[i] is the state at time i*h*every */
    function run(h, count, every, full) {
      var q = Object.assign({}, start), rows = [], empty = {};
      var shift = function (k, f) { var o = {}; stores.forEach(function (n) { o[n.id] = Math.max(0, q[n.id] + f * k[n.id]); }); return o; };
      for (var i = 0; i <= count; i++) {
        var at = (i < count || full) ? state(q) : null;
        if (i % every === 0) rows.push(full ? { q: q, flows: at.flows, globals: at.globals } : { q: q });
        if (i === count) break;
        var k1 = at.net, k2, k3, k4, next = {}, ok = true;
        if (!euler) { k2 = state(shift(k1, h / 2)).net; k3 = state(shift(k2, h / 2)).net; k4 = state(shift(k3, h)).net; }
        stores.forEach(function (n) {
          var id = n.id, v = q[id] + (euler ? h * k1[id] : h / 6 * (k1[id] + 2 * k2[id] + 2 * k3[id] + k4[id]));
          if (!isFinite(v)) ok = false;
          if (v < 0) { if (empty[id] === undefined && v < -1e-9 * Math.max(1, start[id])) empty[id] = (i + 1) * h; v = 0; }
          next[id] = v;
        });
        if (!ok) return { failed: (i + 1) * h, rows: rows, empty: empty };
        q = next;
      }
      return { rows: rows, empty: empty };
    }
    var main = run(dt, steps, 1, true);
    if (main.failed) notes.push('The quantities grew without limit and the run stopped at ' + fmtSig(main.failed) + '. Check the equations or use a smaller time step.');
    else if (stores.length && steps <= 1500) {
      // compare with half the step; a large difference means the step is too coarse
      var fine = run(dt / 2, steps * 2, 2, false), off = 0;
      stores.forEach(function (n) {
        var top = 1e-300, d = 0;
        main.rows.forEach(function (row, i) {
          top = Math.max(top, Math.abs(row.q[n.id]));
          d = fine.rows[i] ? Math.max(d, Math.abs(fine.rows[i].q[n.id] - row.q[n.id])) : Infinity;
        });
        off = Math.max(off, d / top);
      });
      if (off > 0.01) notes.push('Halving the time step changes the result by ' + (isFinite(off) ? Math.round(off * 100) + '% of the peak' : 'a large amount') + '. Use a smaller step' + (euler ? ', or the Runge–Kutta method.' : '.'));
    }
    stores.forEach(function (n) {
      if (main.empty[n.id] !== undefined) notes.push('"' + (n.label || 'Storage') + '" ran empty at ' + fmtSig(main.empty[n.id]) + ' and is held at 0, though its outflow is still drawn. Make the outflow depend on the quantity, e.g. =k*Q.');
    });
    var byId = {};
    (model.nodes || []).forEach(function (n) { byId[n.id] = n; });
    var col = function (get) { return main.rows.map(get); };
    var name = function (id) { var n = byId[id] || {}; return String(n.label || n.varName || n.type || '?').replace(/\n/g, ' '); };
    var varies = function (x) {
      var lo = Infinity, hi = -Infinity;
      x.values.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; });
      return hi - lo > 1e-9 * Math.max(Math.abs(hi), Math.abs(lo));
    };
    return {
      t: main.rows.map(function (_, i) { return i * dt; }), dt: dt, duration: duration, notes: dedupe(notes),
      series: stores.map(function (n) { return { id: n.id, label: n.label || n.varName || 'Storage', unit: storageUnit(model, n), values: col(function (w) { return w.q[n.id]; }) }; }),
      variables: Object.keys((main.rows[0] || {}).globals || {}).map(function (k) { return { id: k, label: k, unit: '', values: col(function (w) { return w.globals[k]; }) }; }).filter(varies),
      flows: (model.edges || []).filter(function (e) { return e.kind !== 'control' && byId[e.from] && byId[e.to] && main.rows[0] && isFinite(main.rows[0].flows[e.id]); })
        .map(function (e) { return { id: e.id, label: e.label || name(e.from) + ' → ' + name(e.to), unit: edgeUnit(model, e), values: col(function (w) { return w.flows[e.id]; }) }; })
    };
  }
  function fmtSig(x) { return String(+x.toPrecision(3)); }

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
      var info = sourceEmergy(s, outsByNode[s.id], model);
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

    storageBalances(model, resolved.edges).forEach(function (b) {
      if (b.complete && b.inflow > 0 && b.outflow > 0 && Math.abs(b.net) > 0.01 * Math.max(b.inflow, b.outflow))
        warnings.push('Storage "' + (b.label) + '" is not at steady state: ' + fmt(b.inflow) + ' in, ' + fmt(b.outflow) + ' out. The emergy accounting assumes steady state; see the Simulation tab for how the quantity changes.');
    });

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

  /* ------------------------------------------------------------------
   * Matrix method. One linear equation per component: its emergy is what
   * sources bring plus the share f of the emergy of every component that
   * feeds it,  M = S + F.M,  so  M = (I - F)^-1 . S . This is Odum's
   * input-output form e = E (X - x)^-1 (1996, Fig. 14.5) written in empower.
   * Two versions: "marked" uses the splits and co-products of the diagram
   * (a co-product has f = 1); "splits" divides every branch by its flow, as
   * input-output analysis does. Feedback goes round until it dies away, and
   * co-products that meet again add, so both can differ from track summing.
   * ------------------------------------------------------------------ */

  /** Inverse of a square matrix by Gauss-Jordan with partial pivoting; null if singular. */
  function invert(A) {
    var n = A.length, M = A.map(function (row, i) { return row.concat(row.map(function (_, j) { return i === j ? 1 : 0; })); });
    for (var c = 0; c < n; c++) {
      var p = c;
      for (var i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      var tmp = M[p]; M[p] = M[c]; M[c] = tmp;
      var d = M[c][c];
      for (var j = c; j < 2 * n; j++) M[c][j] /= d;
      for (i = 0; i < n; i++) if (i !== c && M[i][c]) { var f = M[i][c]; for (j = c; j < 2 * n; j++) M[i][j] -= f * M[c][j]; }
    }
    return M.map(function (row) { return row.slice(n); });
  }

  function matrix(model, results) {
    results = results || compute(model);
    var before = flowsNow;
    flowsNow = results.flows.edges;
    try {
      return { marked: solveMatrix(model, results, false), splits: solveMatrix(model, results, true) };
    } finally { flowsNow = before; }
  }

  function solveMatrix(model, results, allSplits) {
    var nodes = (model.nodes || []).filter(function (n) { return !NON_FLOW_TYPES[n.type]; }), byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; });
    var edges = (model.edges || []).filter(function (e) { return byId[e.from] && byId[e.to] && carriesEmergy(e, byId); });
    var units = nodes.filter(function (n) { return n.type !== 'source' && n.type !== 'sink'; }), at = {};
    units.forEach(function (n, i) { at[n.id] = i; });
    var N = units.length, F = units.map(function () { return units.map(function () { return 0; }); }), frac = {}, notes = [];
    nodes.forEach(function (n) {
      var outs = edges.filter(function (e) { return e.from === n.id; });
      if (allSplits && outs.length > 1 && dedupe(outs.map(function (e) { return edgeUnit(model, e); })).length > 1)
        notes.push('The outputs of "' + (n.label || n.id) + '" are in different units, so dividing by flow has little meaning there.');
      outputItems(allSplits ? { id: n.id, label: n.label, type: n.type, outputMode: 'split' } : n, outs, notes)
        .forEach(function (g) { g.forEach(function (it) { frac[it.edge.id] = it.frac; }); });
    });
    edges.forEach(function (e) { if (at[e.from] !== undefined && at[e.to] !== undefined) F[at[e.to]][at[e.from]] += frac[e.id]; });
    var out = { units: units.map(function (n) { return n.id; }), F: F, frac: frac, ok: false, nodes: {}, edges: {}, returned: {}, inputs: {}, notes: dedupe(notes) };
    var inv = invert(F.map(function (row, i) { return row.map(function (f, j) { return (i === j ? 1 : 0) - f; }); }));
    // a loop that returns all of its emergy or more has no steady solution: the inverse is missing or has negatives
    out.ok = !!inv && inv.every(function (row) { return row.every(function (v) { return v > -1e-9; }); });

    // solve each source on its own, then combine sources as in track summing (sun, wind, rain: the largest)
    var groups = {};
    nodes.filter(function (n) { return n.type === 'source'; }).forEach(function (s) {
      var em = (results.sourceInfo[s.id] || {}).emergy;
      if (!isFinite(em)) return;
      var S = units.map(function () { return 0; }), key = {};
      edges.forEach(function (e) {
        if (e.from !== s.id || at[e.to] === undefined) return;
        S[at[e.to]] += em * frac[e.id];
        key['e:' + e.id] = em * frac[e.id];
        (out.inputs[e.to] = out.inputs[e.to] || []).push({ source: s.id, emergy: em * frac[e.id] });
      });
      key['n:' + s.id] = em;
      if (out.ok) {
        var M = inv.map(function (row) { return row.reduce(function (a, v, j) { return a + v * S[j]; }, 0); });
        units.forEach(function (n, i) { key['n:' + n.id] = M[i]; });
        edges.forEach(function (e) { if (at[e.from] !== undefined) key['e:' + e.id] = M[at[e.from]] * frac[e.id]; });
      }
      var g = s.globalRenewable ? '__global_renewable__' : (s.coproductGroup ? 'g:' + s.coproductGroup : 's:' + s.id);
      maxInto(groups[g] = groups[g] || {}, key);
    });
    if (!out.ok) return out;
    var total = {};
    Object.keys(groups).forEach(function (g) { addInto(total, groups[g]); });
    nodes.forEach(function (n) { out.nodes[n.id] = total['n:' + n.id] || 0; });
    edges.forEach(function (e) { var em = total['e:' + e.id] || 0, x = flowOf(e); out.edges[e.id] = { empower: em, transformity: x > 0 ? em / x : NaN }; });
    // share of what passes a component that comes back to it: 1 - 1/N_ii
    units.forEach(function (n, i) { out.returned[n.id] = Math.max(0, 1 - 1 / inv[i][i]); });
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
        if (e.to === n.id && e.kind !== 'money' && e.kind !== 'control') { var x = results.flows ? results.flows.edges[e.id] : num(e.energy); if (!isNaN(x)) { energy += x; any = true; } }
      });
      var em = (results.nodes[n.id] || {}).empower || 0;
      var inn = (model.edges || []).filter(function (e) { return e.to === n.id && e.kind !== 'money' && e.kind !== 'control'; })[0];
      var unit = n.unit || (inn ? edgeUnit(model, inn) : 'J');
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
    var name = function (id) { var n = byId[id]; return n ? (n.label || (n.type === 'junction' ? 'split point' : n.id)) : id; };
    var src = results.sourceInfo[track.source] || {};
    var parts = [name(track.nodes[0])];
    var amt = src.emergy;
    for (var i = 1; i < track.nodes.length; i++) {
      var f = track.fracs[i - 1];
      amt *= f;
      var via = byId[track.nodes[i]];
      if (via && via.type === 'junction' && !via.label && i < track.nodes.length - 1) { // a plain split point needs no mention
        if (f < 0.999999) parts.push('splits to ' + fmt(amt));
        continue;
      }
      if (f < 0.999999) parts.push('splits to ' + fmt(amt) + ' → ' + name(track.nodes[i]));
      else parts.push(name(track.nodes[i]));
    }
    var text = fmt(src.emergy) + ' from ' + parts.join(' → ').replace(/→ splits/g, 'splits');
    if (track.ends) text += ' (crosses its own path here: not added again)';
    return text;
  }

  var api = { simulate: simulate, matrix: matrix, storageBalances: storageBalances, edgeUnit: edgeUnit, storageUnit: storageUnit,
              timeFactor: timeFactor, splitUnit: splitUnit, isFormula: isFormula, SECONDS: SECONDS,
              compute: compute, evaluate: evaluate, describeTrack: describeTrack, fmt: fmt, resolveFlows: resolveFlows,
              inputNames: inputNames, nextInputName: nextInputName, EQUATION_TYPES: EQUATION_TYPES,
              CATEGORY_NAMES: CATEGORY_NAMES, carriesEmergy: carriesEmergy };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EmergyEngine = api;
})(typeof window !== 'undefined' ? window : this);
