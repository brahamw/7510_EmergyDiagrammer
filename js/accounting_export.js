/*
 * Emergy Diagrammer - accounting: the summary tables as an Excel workbook, with live formulas.
 * Copyright (c) 2027 William W. Braham. MIT License.
 */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var E = node ? require('./accounting_engine.js') : root.AccountingEngine;
  var XL = node ? require('./xlsx_min.js') : root.XlsxMin;
  function c(v, s, f) { return { v: v, s: s, f: f }; }
  function perYr(t, cat) { return t.asset || !/^(J|L|kg|g|\$)$/.test(t.unit) ? t.unit : t.unit + '/yr'; }

  function head(title, last) {
    return [[null, c('Summary: ' + title, 'bold'), null, c('Emergy Synthesis')],
      [null].concat(['Note', 'Item', 'Data (units/yr)', 'Unit', 'Unit Solar Emergy (sej/unit)', 'Solar Emergy (E12 sej/yr)'].concat(last || []).map(function (x) { return c(x, 'head'); }))];
  }
  function line(rows, t, cat) {
    var n = rows.length + 1;
    rows.push([null, t.note, t.item, c(t.data, 'sci'), perYr(t, cat), c(t.factor, t.asset ? 'yr' : 'sci'),
      c(t.sej / 1e12, 'int', t.asset ? 'IF(F' + n + '=0,0,D' + n + '/F' + n + '/1E12)' : 'D' + n + '*F' + n + '/1E12')]);
    return n;
  }

  function baseSheet(m, r) {
    var rows = head('Categories'), sub = {}, by = {};
    r.base.forEach(function (x) { by[x.id] = x; });
    function block(id, label) {
      var b = by[id], first, last;
      rows.push([null, c(b.name, 'bold')]);
      b.rows.forEach(function (t) { last = line(rows, t, id); first = first || last; });
      rows.push([null, null, null, null, null, c(label || 'Subtotal', 'right'), c(b.total / 1e12, 'intTotal', first ? 'SUM(G' + first + ':G' + last + ')' : '0')]);
      sub[id] = 'G' + rows.length;
    }
    function sum(label, v, f) { rows.push([null, null, null, null, null, c(label, 'right'), c(v / 1e12, 'intTotal', f)]); return 'G' + rows.length; }
    block('R'); rows.push([], [null, c('PURCHASED INPUTS (F)', 'group')]);
    ['asset', 'material', 'power', 'location', 'labor'].forEach(function (k) { block(k); });
    var F = sum('Subtotal Purchased Inputs, F', r.F, ['asset', 'material', 'power', 'location', 'labor'].map(function (k) { return sub[k]; }).join('+'));
    rows.push([]); var U = sum('Total Emergy, U', r.U, F + '+' + sub.R); rows.push([]);
    block('export', 'Subtotal Exports'); rows.push([]); block('import', 'Subtotal Imports');
    rows.push([], [null, c('Calculation of emergy-based sustainability indices', 'bold')], [null, c('Note', 'head'), c('Name of Index', 'head'), c('Expression', 'head'), c('', 'head'), c('Quantity', 'head'), c('Unit', 'head')]);
    var area = r.site, f = [U + '*1E12/' + area, F + '*1E12/' + area, U + '/' + F, F + '/' + sub.R];
    r.indices.forEach(function (x, i) { rows.push([null, null, x.name, x.expr, null, x.value == null ? 'n/a' : c(x.value, i < 2 ? 'sci' : 'num', f[i]), x.unit]); });
    return { name: 'Sum. Base', widths: [3, 6, 36, 11, 7, 16, 16], rows: rows };
  }

  function hierSheet(m, r) {
    var rows = head('Site, Shelter, Setting', ['Subtotals (E12 sej/yr)', '% of total']), tiers = [], pct = [];
    function sub(label, v, f, style) { rows.push([null, null, null, null, null, null, c(label, 'right'), c(v / 1e12, style, f)]); pct.push(rows.length); return 'H' + rows.length; }
    function block(s) {
      var first, last; rows.push([null, c(s.name, 'bold')]);
      s.rows.forEach(function (t) { last = line(rows, t); first = first || last; });
      return sub('Subtotal', s.total, first ? 'SUM(G' + first + ':G' + last + ')' : '0', 'int');
    }
    r.tiers.forEach(function (t) {
      rows.push([null, c(t.name, 'group')]);
      var cells = t.sections.map(block);
      tiers.push(sub('Subtotal, Building as ' + t.name, t.total, cells.join('+') || '0', 'intTotal')); rows.push([]);
    });
    if (r.none.rows.length) tiers.push(block(r.none));
    rows.push([null, null, null, null, null, null, c('Total Emergy', 'right'), c(r.Uhier / 1e12, 'intTotal', tiers.join('+'))]);
    var T = 'H' + rows.length;
    pct.forEach(function (n) { rows[n - 1][8] = c(r.Uhier ? rows[n - 1][7].v / (r.Uhier / 1e12) : 0, 'pct', 'IF(' + T + '=0,0,H' + n + '/' + T + ')'); });
    return { name: 'Sum.Hierarch.', widths: [3, 6, 38, 11, 7, 16, 26, 16, 10], rows: rows };
  }

  function notesSheet(m, r) {
    var rows = [[c('Notes to the emergy tables: ' + m.title, 'bold')], []];
    m.flows.filter(function (f) { return !f.off; }).slice().sort(function (a, b) { return a.note - b.note; }).forEach(function (f) {
      rows.push([c(f.note, 'bold'), c(f.name, 'bold')]);
      E.flowNote(m, f, r).forEach(function (t) { rows.push([null, t]); });
      rows.push([]);
    });
    rows.push([c('5', 'bold'), c('Building construction', 'bold')], [null, c('Item', 'head'), c('Mass (kg)', 'head'), c('UEV (sej/kg)', 'head'), c('Life (yr)', 'head'), c('Emergy (sej/yr)', 'head')]);
    m.groups.forEach(function (g) {
      rows.push([null, c(g.name, 'bold')]);
      g.rows.concat(g.contents && m.contents ? E.contentsRows(m) : []).forEach(function (x) { var e = r.rows[x.id]; if (e.kg) { var n = rows.length + 1; rows.push([null, x.name + (x.spec ? ', ' + x.spec : ''), c(e.kg, 'num'), c(e.uev, 'sci'), c(+x.life, 'num'), c(e.annual, 'sci', 'C' + n + '*D' + n + '/E' + n)]); } });
    });
    rows.push([], [c('12', 'bold'), c('Energy by end use, share of each source', 'bold')], [null, c('End use', 'head')].concat(m.energy.sources.map(function (s) { return c(s.name, 'head'); })));
    m.energy.uses.forEach(function (u) { rows.push([null, u.name].concat(m.energy.sources.map(function (s) { return E.blank(u.shares[s.id]) ? null : c(+u.shares[s.id], 'pct'); }))); });
    return { name: 'Notes', widths: [6, 60, 14, 14, 14, 16], rows: rows };
  }

  function uevSheet(m) {
    var rows = [[c('Unit emergy values, 1.20E25 sej/yr baseline', 'bold')], [c('Item', 'head'), c('UEV', 'head'), c('Unit', 'head'), c('Source', 'head'), c('Reference', 'head')]];
    Object.keys(m.uevs).forEach(function (k) { var u = m.uevs[k], v = E.uevValue(m, k); rows.push([u.name, c(isFinite(v.value) ? v.value : null, 'sci'), u.unit, { lib: 'UEV library', value: 'Own value', mix: 'Weighted mix' }[u.use], v.ref]); });
    return { name: 'UEVs', widths: [44, 12, 10, 14, 60], rows: rows };
  }

  function workbook(m) { var r = E.compute(m); return XL.build([baseSheet(m, r), hierSheet(m, r), notesSheet(m, r), uevSheet(m)]); }
  var api = { workbook: workbook, perYr: perYr };
  if (node) module.exports = api; else root.AccountingExport = api;
})(typeof window !== 'undefined' ? window : this);
