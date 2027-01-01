/*
 * Emergy Diagrammer - accounting engine. Copyright (c) 2027 William W. Braham. MIT License.
 *
 * Every input is broken into "atoms": one amount, with one UEV, in one category and one section.
 * Both summary tables are made by adding up the same atoms, so their totals always agree.
 * No browser dependencies; runs in Node for the tests.
 */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var X = node ? require('./expr.js') : root.EmergyExpr;
  var LIB = node ? require('./uev_library.js') : root.UEVLibrary;

  var CATS = [
    { id: 'R', name: 'RENEWABLE INPUTS (R)' },
    { id: 'asset', name: 'Depreciated Assets' },
    { id: 'material', name: 'Material Services' },
    { id: 'power', name: 'Concentrated Power - Utilities' },
    { id: 'location', name: 'Location & Transportation' },
    { id: 'labor', name: 'Labor' },
    { id: 'export', name: 'EXPORTS' },
    { id: 'import', name: 'IMPORTS' }
  ];
  var TIERS = ['Site', 'Shelter', 'Setting'];
  var TO_J = { J: 1, MJ: 1e6, GJ: 1e9, kWh: 3.6e6, kBtu: 1055056, MMBtu: 1055056e3, therm: 1055056e2 };
  var NONE = '_none';

  /* ---------------------------------------------------------------- UEVs */
  function libId(x) { return [x.category, x.item, x.ref, x.unit].join('|'); }
  var libIndex = {};
  LIB.items.forEach(function (x) { libIndex[libId(x)] = x; });

  function norm(u) { return String(u || '').replace(/\/l$/, '/L').replace(/\/j$/, '/J').trim(); }
  /** Factor that turns a value in unit `from` into unit `to`; null if they cannot be compared. */
  function convert(from, to) {
    from = norm(from); to = norm(to);
    if (from === to || from === 'sej/unit') return 1;
    var mass = { 'sej/g': 1e3, 'sej/kg': 1, 'sej/t': 1e-3 }, vol = { 'sej/L': 1e3, 'sej/m3': 1 }, en = { 'sej/J': 1, 'sej/MJ': 1e-6, 'sej/kWh': 1 / 3.6e6 };
    var sets = [mass, vol, en];
    for (var i = 0; i < sets.length; i++) if (sets[i][from] && sets[i][to]) return sets[i][from] / sets[i][to];
    return null;
  }
  function libValue(u) {
    var x = u && u.lib && libIndex[u.lib], f = x ? convert(x.unit, u.unit) : null;
    return f == null ? null : x.uev * f;
  }
  /** {value, ref, error, missing} for a UEV of the model. */
  function uevValue(m, key, trail) {
    var u = m.uevs[key]; trail = trail || [];
    if (!u) return { value: NaN, ref: '', error: 'No UEV chosen' };
    if (trail.indexOf(key) >= 0) return { value: NaN, ref: '', error: 'The mix for ' + u.name + ' refers to itself' };
    if (u.use === 'lib') {
      var v = libValue(u);
      if (v != null) return { value: v, ref: libIndex[u.lib].ref };
      // the library entry was removed or renamed: use the value saved with the file
      if (isFinite(u.saved) && u.saved != null) return { value: +u.saved, ref: (u.savedRef || '') + ' (saved with this file; no longer in the library)', missing: true };
      return { value: NaN, ref: '', error: u.name + ' is not in the UEV library' };
    }
    if (u.use === 'mix') {
      var s = 0, err = null;
      (u.mix || []).forEach(function (p) { var q = uevValue(m, p[0], trail.concat(key)); if (!p[1]) return; if (q.error) err = q.error; s += q.value * p[1]; });
      return { value: s, ref: u.ref || 'Weighted average', error: err };
    }
    if (u.value == null || !isFinite(u.value)) return { value: NaN, ref: u.ref || '', error: u.name + ' has no value' };
    return { value: +u.value, ref: u.ref || '' };
  }

  /* ---------------------------------------------------------------- amounts */
  function num(v) { return v == null || v === '' || !isFinite(v) ? 0 : +v; }
  function blank(v) { return v == null || v === ''; }

  function evalFlow(m, f) {
    if (!blank(f.direct)) return { amount: +f.direct, blanks: [] };
    var ast, blanks = [];
    try {
      ast = X.parse(f.formula);
      var used = X.names(ast), v = X.evaluate(ast, function (n) {
        var i = find(f.inputs, n) || find(m.vars, n);
        return i ? num(i.value) : undefined;
      });
      used.forEach(function (n) { var i = find(f.inputs, n) || find(m.vars, n); if (i && blank(i.value)) blanks.push(i.label); });
      if (!isFinite(v)) return blanks.length ? { amount: 0, blanks: blanks } : { amount: NaN, blanks: blanks, error: 'The formula does not give a number (division by zero?)' };
      return { amount: v, blanks: blanks };
    } catch (e) { return { amount: NaN, blanks: [], error: e.message }; }
  }
  function find(list, id) { for (var i = 0; list && i < list.length; i++) if (list[i].id === id) return list[i]; return null; }

  /** Kilograms of each material in the contents list; "f" items are divided by the mixed shares. */
  function contentsRows(m) {
    var c = m.contents, mix = 0, by = {};
    c.items.forEach(function (r) { var kg = num(r[2]) * num(r[3]); if (r[4] === 'f') mix += kg; else by[r[4]] = (by[r[4]] || 0) + kg; });
    return c.materials.map(function (t) { return { id: 'contents_' + t.id, name: 'Contents', spec: t.name, qty: (by[t.id] || 0) + mix * num(t.mixed), unit: 'kg', density: 1, uev: t.uev, life: t.life }; });
  }

  function evalRow(m, r) {
    var kg = num(r.qty) * num(r.density), u = uevValue(m, r.uev), o = { kg: kg, uev: u.value, sej: 0, annual: 0 };
    if (!kg) return o;
    if (u.error) { o.error = u.error; return o; }
    if (!(num(r.life) > 0)) { o.error = 'needs a life in years'; return o; }
    o.sej = kg * u.value; o.annual = o.sej / r.life;
    return o;
  }

  /* ---------------------------------------------------------------- the accounts */
  function compute(m) {
    var atoms = [], warnings = [], flows = {}, groups = {}, rows = {}, sections = {};
    m.sections.forEach(function (s) { sections[s.id] = s; });
    function warn(text, page, id) { warnings.push({ text: text, page: page, id: id }); }

    /* Put an amount in its sections. Whatever is not placed is shown as "Not assigned". */
    function place(a, where, page) {
      var left = 1;
      (where || []).forEach(function (p) {
        if (!sections[p[0]]) return;
        left -= num(p[1]);
        push(a, p[0], num(p[1]));
      });
      if (Math.abs(left) > 1e-6) {
        push(a, NONE, left);
        if (a.sej) warn(a.hItem + ': ' + Math.round(left * 1000) / 10 + '% is ' + (left > 0 ? 'not assigned to a section' : 'assigned more than once'), page, a.src.id);
      }
    }
    function push(a, sec, share) {
      var o = {}; for (var k in a) o[k] = a[k];
      o.section = sec; o.data = a.data * share; o.sej = a.sej * share;
      atoms.push(o);
    }

    /* construction */
    (m.groups || []).forEach(function (g) {
      var t = { kg: 0, sej: 0, annual: 0 };
      g.rows.concat(g.contents && m.contents ? contentsRows(m) : []).forEach(function (r) {
        var e = evalRow(m, r); rows[r.id] = e;
        if (e.error) warn(g.name + ', ' + r.name + ': ' + e.error, 'construction', r.id);
        t.kg += e.kg; t.sej += e.sej; t.annual += e.annual;
      });
      t.life = t.annual ? t.sej / t.annual : 0;
      groups[g.id] = t;
      place({ cat: 'asset', bItem: 'Building Construction', hItem: g.row || g.name, note: 5, hNote: 5, bOrder: 0, hOrder: g.order || 10, data: t.sej, unit: 'sej', asset: true, sej: t.annual, src: { page: 'construction', id: g.id } }, g.place, 'construction');
    });

    /* flows */
    var hot = [], waterSum = 0;
    (m.flows || []).forEach(function (f, i) {
      var e = evalFlow(m, f), u = uevValue(m, f.uev), r = flows[f.id] = { amount: e.amount, blanks: e.blanks, error: e.error, uev: u.value, ref: u.ref };
      if (f.off) { r.off = true; r.sej = 0; return; }
      if (!r.error && u.error && e.amount) r.error = u.error;
      if (!r.error && f.cat === 'asset' && e.amount && !(num(f.life) > 0)) r.error = 'needs a life in years';
      if (r.error) { r.sej = 0; warn(f.name + ': ' + r.error, 'inputs', f.id); return; }
      var ex = f.cat === 'export' || f.cat === 'import';
      var a = { cat: f.cat, bItem: f.baseName || f.name, hItem: f.hierName || f.name, note: f.note, hNote: f.note, bOrder: 20 + i, hOrder: f.order || 45, unit: f.unit, data: e.amount, factor: u.value, sej: e.amount ? e.amount * u.value : 0, uevKey: f.uev, src: { page: 'inputs', id: f.id } };
      if (f.cat === 'asset') { a.asset = true; a.unit = 'sej'; a.data = a.sej; a.sej = a.data ? a.data / f.life : 0; a.factor = null; }
      r.sej = a.sej;
      if (f.kind === 'water') {
        var sum = f.uses.reduce(function (s, x) { return s + num(x.weight); }, 0), indoor = num(f.indoor), w = uevValue(m, f.wasteUev);
        var per = {};
        f.uses.forEach(function (x) { if (!sum || !x.weight) return; var p = per[x.section] = per[x.section] || { all: 0, hot: 0 }; p.all += x.weight / sum; if (x.hot) { p.hot += x.weight / sum; waterSum += x.weight / sum; } });
        var inP = Object.keys(per).map(function (k) { if (per[k].hot) hot.push([k, per[k].hot]); return [k, per[k].all]; });
        var W = function (o) { var b = {}; for (var k in a) b[k] = a[k]; for (k in o) b[k] = o[k]; b.sej = b.data ? b.data * b.factor : 0; return b; };
        if (indoor < 1) place(W({ data: e.amount * (1 - indoor), hItem: f.name + ', Outdoor', hOrder: 20 }), [[f.outdoor, 1]], 'inputs');
        place(W({ data: e.amount * indoor, hItem: f.name, hOrder: 20 }), inP, 'inputs');
        if (w.error && e.amount) warn('Wastewater: ' + w.error, 'inputs', f.id);
        var waste = W({ data: e.amount * indoor, bItem: 'Wastewater', hItem: 'Wastewater', note: f.wasteNote, hNote: f.wasteNote, bOrder: a.bOrder + .5, hOrder: 21, factor: w.error ? 0 : w.value, uevKey: f.wasteUev });
        place(waste, inP, 'inputs');
        r.waste = { amount: waste.data, sej: waste.sej, uev: w.value };
      } else if (ex) push(a, null, 1);
      else place(a, f.place, 'inputs');
    });
    hot = hot.map(function (p) { return [p[0], p[1] / waterSum]; });

    /* energy: each source is divided among the end uses */
    var en = { sources: {}, uses: {}, total: 0 };
    (m.energy.sources || []).forEach(function (s, i) {
      var J = num(s.amount) * (TO_J[s.unit] || 1), u = uevValue(m, s.uev), sum = 0;
      if (u.error && J) { warn(s.name + ': ' + u.error, 'energy', s.id); }
      var f = u.error ? 0 : u.value;
      en.total += J;
      var base = { cat: 'power', bItem: s.name, note: 12, hNote: 12, bOrder: i, unit: 'J', factor: f, uevKey: s.uev, src: { page: 'energy', id: s.id } };
      function part(name, share, where, order) {
        var b = {}; for (var k in base) b[k] = base[k];
        b.hItem = name; b.hOrder = order; b.data = J * share; b.sej = b.data * f;
        if (where === NONE) push(b, NONE, 1); else place(b, where, 'energy');
      }
      m.energy.uses.forEach(function (x) {
        var sh = x.shares[s.id]; if (blank(sh)) return;
        sum += +sh; en.uses[x.id] = (en.uses[x.id] || 0) + J * sh;
        if (!J && +sh) return; // a source the building does not use needs no rows
        var many = m.energy.sources.filter(function (q) { return num(q.amount) && !blank(x.shares[q.id]); }).length > 1;
        part((x.row || x.name) + (many ? ', ' + (s.short || s.name) : ''), +sh, x.place === 'hotwater' ? hot : x.place, x.order || 40);
      });
      if (J && Math.abs(1 - sum) > 1e-6) {
        part(s.name + ' (end use not assigned)', 1 - sum, NONE, 90);
        warn(s.name + ': end uses add up to ' + Math.round(sum * 1000) / 10 + '%, not 100%', 'energy', s.id);
      }
      if (!J) { var z = {}; for (var k in base) z[k] = base[k]; z.data = 0; z.sej = 0; z.section = null; atoms.push(z); }
      en.sources[s.id] = { J: J, sej: J * f, uev: u.value, sum: sum };
    });

    /* add up */
    function table(pick, key) {
      var map = {}, out = [];
      atoms.forEach(function (a) {
        if (!pick(a)) return;
        var k = key(a), t = map[k];
        if (!t) { t = map[k] = { item: null, data: 0, sej: 0, unit: a.unit, asset: !!a.asset, factor: a.factor, uevKey: a.uevKey, srcs: [] }; out.push(t); t.atom = a; }
        t.data += a.data; t.sej += a.sej;
        if (!t.srcs.some(function (s) { return s.id === a.src.id; })) t.srcs.push(a.src);
      });
      out.forEach(function (t) { if (t.asset) t.factor = t.sej ? t.data / t.sej : 0; });
      return out;
    }
    function total(list) { return list.reduce(function (s, t) { return s + t.sej; }, 0); }
    var base = CATS.map(function (c) {
      var list = table(function (a) { return a.cat === c.id; }, function (a) { return [a.bItem, a.unit, a.asset ? '' : a.uevKey].join('|'); });
      list.forEach(function (t) { t.item = t.atom.bItem; t.note = t.atom.note; t.order = t.atom.bOrder; });
      list.sort(function (a, b) { return a.order - b.order; });
      return { id: c.id, name: c.name, rows: list, total: total(list) };
    });
    function section(s) {
      var list = table(function (a) { return a.section === s.id; }, function (a) { return [a.hItem, a.unit, a.asset ? '' : a.uevKey].join('|'); });
      list.forEach(function (t) { t.item = t.atom.hItem; t.note = t.atom.hNote; t.order = t.atom.hOrder; });
      list = list.map(function (t, i) { t.i = i; return t; }).sort(function (a, b) { return a.order - b.order || a.i - b.i; });
      return { id: s.id, name: s.name, rows: list, total: total(list) };
    }
    var tiers = TIERS.map(function (t) {
      var ss = m.sections.filter(function (s) { return s.tier === t; }).map(section);
      return { name: t, sections: ss, total: ss.reduce(function (a, s) { return a + s.total; }, 0) };
    });
    var none = section({ id: NONE, name: 'Not assigned' });
    var C = {}; base.forEach(function (c) { C[c.id] = c.total; });
    var R = C.R, F = C.asset + C.material + C.power + C.location + C.labor, U = R + F;
    var site = num((find(m.vars, 'site_area') || {}).value), floor = num((find(m.vars, 'floor_area') || {}).value);
    return {
      atoms: atoms, flows: flows, groups: groups, rows: rows, energy: en, hot: hot, warnings: warnings,
      base: base, tiers: tiers, none: none, R: R, F: F, U: U, Uhier: tiers.reduce(function (a, t) { return a + t.total; }, 0) + none.total,
      exports: C.export, imports: C.import,
      indices: [
        { name: 'Empower Density, Site', expr: 'U/Area', value: site ? U / site : null, unit: 'sej/m2 yr' },
        { name: 'Non-Renewable Empower Density, Site', expr: 'F/Area', value: site ? F / site : null, unit: 'sej/m2 yr' },
        { name: 'EYR, Emergy yield ratio', expr: 'U/F', value: F ? U / F : null, unit: '' },
        { name: 'ELR, Environmental loading ratio', expr: 'F/R', value: R ? F / R : null, unit: '' }
      ],
      floor: floor, site: site
    };
  }

  /* ---------------------------------------------------------------- notes */
  function fmt(v) {
    if (v == null || !isFinite(v)) return '?';
    if (v === 0) return '0';
    var a = Math.abs(v);
    if (a >= 1e6 || a < 1e-3) return (+v).toPrecision(4).replace(/\.?0+e/, 'e').replace('e+', 'E').replace('e-', 'E-');
    return String(+(+v).toPrecision(6));
  }
  /** The calculation behind a flow as lines of text, in the style of the numbered notes to an emergy table. */
  function flowNote(m, f, res) {
    var r = res.flows[f.id], out = [], u = m.uevs[f.uev];
    if (!blank(f.direct)) out.push('Entered directly: ' + fmt(f.direct) + ' ' + f.unit + '/yr');
    else {
      var used = []; try { used = X.names(X.parse(f.formula)); } catch (e) { /* shown as an error */ }
      used.forEach(function (n) { var i = find(f.inputs, n) || find(m.vars, n); if (i) out.push(i.label + ' = ' + (blank(i.value) ? '(blank)' : fmt(i.value)) + ' ' + (i.unit || '')); });
      out.push((f.cat === 'asset' ? 'Quantity' : 'Annual amount') + ' = ' + X.pretty(f.formula) + ' = ' + fmt(r.amount) + ' ' + f.unit + (f.cat === 'asset' ? '' : '/yr'));
    }
    if (u) out.push('UEV = ' + fmt(r.uev) + ' ' + u.unit + ', ' + u.name + (r.ref ? ' (' + r.ref + ')' : ''));
    if (f.cat === 'asset') out.push('Life = ' + fmt(f.life) + ' yr');
    out.push('Emergy = ' + fmt(r.sej) + ' sej/yr');
    if (f.info) out.push(f.info);
    return out;
  }

  /** Values of library UEVs are saved too, so a file still works if the library changes. */
  function stamp(m) {
    Object.keys(m.uevs).forEach(function (k) { var u = m.uevs[k]; if (u.use === 'lib') { var v = libValue(u); if (v != null) { u.saved = v; u.savedRef = libIndex[u.lib].ref; } } });
    return m;
  }
  /** Library UEVs whose value has changed since the file was saved. */
  function changed(m) {
    return Object.keys(m.uevs).map(function (k) { return m.uevs[k]; }).filter(function (u) { var v = u.use === 'lib' ? libValue(u) : null; return v != null && u.saved != null && Math.abs(u.saved / v - 1) > 1e-9; })
      .map(function (u) { return { name: u.name, was: u.saved, now: libValue(u) }; });
  }

  /* ---------------------------------------------------------------- editing by path, e.g. "flows.water.indoor" */
  function step(o, k) { if (!Array.isArray(o)) return o[k]; if (/^\d+$/.test(k)) return o[+k]; return find(o, k); }
  function get(o, path) { return path.split('.').reduce(function (a, k) { return a == null ? a : step(a, k); }, o); }
  function set(o, path, v) {
    var p = path.split('.'), last = p.pop(), t = p.reduce(step, o);
    if (v === undefined) delete t[last]; else t[last] = v;
  }

  var api = { compute: compute, uevValue: uevValue, libValue: libValue, libId: libId, libIndex: libIndex, convert: convert, evalFlow: evalFlow, evalRow: evalRow, contentsRows: contentsRows,
    flowNote: flowNote, stamp: stamp, changed: changed, get: get, set: set, find: find, fmt: fmt, blank: blank, CATS: CATS, TIERS: TIERS, TO_J: TO_J, LIB: LIB };
  if (node) module.exports = api; else root.AccountingEngine = api;
})(typeof window !== 'undefined' ? window : this);
