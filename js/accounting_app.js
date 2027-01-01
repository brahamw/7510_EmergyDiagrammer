/*
 * Emergy Diagrammer - accounting page. Copyright (c) 2027 William W. Braham. MIT License.
 * Pages are drawn as HTML from the model and merged into the document, so the field being edited keeps its focus.
 * A field with data-path="flows.sun.formula" edits that value of the model.
 */
(function () {
  'use strict';
  var E = window.AccountingEngine, M = window.AccountingModels, XP = window.AccountingExport;
  var KEY = 'emergy-accounting:v1', $ = function (id) { return document.getElementById(id); };
  var model, res, undo = [], redo = [], last, page = 'inputs', table = 'base', open = {}, handle = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sci(v) { return v == null || !isFinite(v) ? '–' : v === 0 ? '0.00E+00' : (+v).toExponential(2).replace(/e([+-])(\d+)/, function (_, s, d) { return 'E' + s + (d.length < 2 ? '0' + d : d); }); }
  function int(v) { return Math.round(v || 0).toLocaleString('en-US'); }
  function e12(v) { var a = Math.abs(v / 1e12); return a && a < 10 ? (v / 1e12).toFixed(a < 1 ? 2 : 1) : int(v / 1e12); }
  function pct(v) { return (100 * v).toFixed(1) + '%'; }
  function shown(v) { if (E.blank(v)) return ''; if (typeof v !== 'number') return String(v); var a = Math.abs(v); return a >= 1e7 || (a && a < 1e-4) ? String(E.fmt(v)) : String(+v.toPrecision(7)); }
  function uid(p) { return p + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }

  /* ------------------------------------------------------------ fields */
  function num(path, label, o) {
    o = o || {}; var v = E.get(model, path), k = o.pct && !E.blank(v) ? +(v * 100).toPrecision(8) : v;
    return '<input class="num' + (E.blank(v) && !o.opt ? ' empty' : '') + '" inputmode="decimal" autocomplete="off" data-path="' + esc(path) + '" data-t="' + (o.pct ? 'pct' : 'num') + '" aria-label="' + esc(label) + '" value="' + esc(shown(k)) + '"' + (o.list ? ' list="' + o.list + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + '>';
  }
  function text(path, label, cls) { return '<input class="' + (cls || '') + '" data-path="' + esc(path) + '" data-t="text" aria-label="' + esc(label) + '" value="' + esc(E.get(model, path)) + '">'; }
  function check(path, label, invert) { var v = !!E.get(model, path); return '<input type="checkbox" style="width:auto" data-path="' + esc(path) + '" data-t="' + (invert ? 'not' : 'bool') + '" aria-label="' + esc(label) + '"' + ((invert ? !v : v) ? ' checked' : '') + '>'; }
  function select(path, label, opts) { var v = E.get(model, path); return '<select data-path="' + esc(path) + '" data-t="text" aria-label="' + esc(label) + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }
  function field(label, html, unit) { return '<div class="f"><span class="lab">' + esc(label) + '</span><div class="u">' + html + (unit ? '<span>' + esc(unit) + '</span>' : '') + '</div></div>'; }
  function uevBtn(path, unit) {
    var k = E.get(model, path), u = model.uevs[k], v = u ? E.uevValue(model, k) : null;
    return '<button class="uev" data-act="uev" data-p="' + esc(path) + '" data-unit="' + esc(unit) + '" title="' + esc(u ? u.name + ', ' + u.unit : 'Choose a UEV') + '">' + (u ? '<em>' + sci(v.value) + '</em> ' + esc(u.name) : 'Choose a UEV') + '</button>';
  }
  function short(n) { return n.replace(/, Material Services.*$/, ''); }
  function secOpts() { return model.sections.map(function (s) { return [s.id, s.tier + ': ' + short(s.name)]; }); }
  function places(path) {
    var p = E.get(model, path) || [];
    return p.map(function (q, i) { return '<div class="rowline">' + select(path + '.' + i + '.0', 'Section', secOpts()) + num(path + '.' + i + '.1', 'Share in this section', { pct: true }) + '<span>%</span><button class="x" data-act="del" data-p="' + path + '" data-i="' + i + '" aria-label="Remove this section">×</button></div>'; }).join('') +
      '<button data-act="addplace" data-p="' + path + '">Add a section</button>';
  }

  /* ------------------------------------------------------------ inputs page */
  function flowCard(f) {
    var p = 'flows.' + f.id, r = res.flows[f.id], water = f.kind === 'water', o = open[f.id], direct = !E.blank(f.direct);
    var h = '<div class="flow' + (f.off ? ' off' : '') + '" id="in-' + f.id + '"><div class="top">' + check(p + '.off', 'Include ' + f.name, true) +
      '<div class="nm">' + esc(f.name) + '</div><div class="amt">' + (r.error ? '–' : sci(r.amount)) + ' <span class="muted small">' + esc(f.unit + (f.cat === 'asset' ? '' : '/yr')) + '</span></div>' + uevBtn(p + '.uev', 'sej/' + f.unit) +
      '<div class="em">' + e12(r.sej) + '</div><button class="ed" data-act="edit" data-id="' + f.id + '" aria-expanded="' + !!o + '">' + (o ? 'Done' : 'Edit') + '</button></div>';
    if (f.off) return h + '</div>';
    h += '<div class="err"' + (r.error ? '' : ' hidden') + '>' + esc(r.error || '') + '</div>'; // always there, so the field below keeps its focus
    var ins = direct ? [field('Amount entered directly', num(p + '.direct', f.name + ' amount'), f.unit + (f.cat === 'asset' ? '' : '/yr'))] :
      f.inputs.filter(function (i) { return !i.fixed || o; }).map(function (i) { return field(i.label, num(p + '.inputs.' + i.id + '.value', i.label), i.unit); });
    if (f.cat === 'asset') ins.push(field('Life', num(p + '.life', 'Life', { list: 'lives' }), 'yr'));
    if (ins.length) h += '<div class="in">' + ins.join('') + '</div>';
    if (water) h += waterBox(f, p);
    if (o) h += editBox(f, p, water, direct);
    return h + '</div>';
  }
  function waterBox(f, p) {
    var w = res.flows.water || res.flows[f.id], sum = f.uses.reduce(function (s, u) { return s + (+u.weight || 0); }, 0);
    return '<div class="in">' + field('Used indoors', num(p + '.indoor', 'Percent used indoors', { pct: true }), '%') + '<div class="f" style="width:300px"><span class="lab">Wastewater UEV (all indoor water)</span>' + uevBtn(p + '.wasteUev', 'sej/L') + '</div></div>' +
      '<div class="in"><div class="scroll"><table class="work"><thead><tr><th>Indoor use</th><th class="r">Weight</th><th class="r">Share</th><th>Section</th><th>Hot water</th><th></th></tr></thead><tbody>' +
      f.uses.map(function (u, i) { var q = p + '.uses.' + i; return '<tr><td>' + text(q + '.name', 'Water use', 'nm') + '</td><td>' + num(q + '.weight', 'Weight') + '</td><td class="r">' + (sum ? pct((+u.weight || 0) / sum) : '–') + '</td><td>' + select(q + '.section', 'Section', secOpts()) + '</td><td>' + check(q + '.hot', u.name + ' uses hot water') + '</td><td><button class="x" data-act="del" data-p="' + p + '.uses" data-i="' + i + '" aria-label="Remove ' + esc(u.name) + '">×</button></td></tr>'; }).join('') +
      '</tbody></table></div></div><div class="in"><button data-act="adduse" data-p="' + p + '.uses">Add a water use</button><span class="muted small">Weights are relative; any units. Water heating energy follows the uses marked hot.</span></div>';
  }
  function editBox(f, p, water, direct) {
    var ex = f.cat === 'export' || f.cat === 'import';
    return '<div class="edit"><div class="g">' + field('Name', text(p + '.name', 'Name')) + (water || ex ? '' : field('Name in Site, Shelter, Setting table', text(p + '.hierName', 'Name in second table'))) +
      field('Note no.', num(p + '.note', 'Note number')) + field('Category', water ? 'Material Services' : select(p + '.cat', 'Category', E.CATS.filter(function (c) { return c.id !== 'power'; }).map(function (c) { return [c.id, c.name]; }))) + (water ? '' : field('Unit of amount', text(p + '.unit', 'Unit'))) + '</div>' +
      (direct ? '<div><button data-act="calc" data-id="' + f.id + '">Calculate it instead</button></div>' :
        '<div>' + field('Calculation', text(p + '.formula', 'Calculation', 'mono')) + '<p class="small muted">Uses the names below and the building values: ' + model.vars.map(function (v) { return '<code>' + esc(v.id) + '</code>'; }).join(' ') + '</p>' +
        f.inputs.map(function (i, n) { var q = p + '.inputs.' + n; return '<div class="rowline"><code>' + esc(i.id) + '</code>' + text(q + '.label', 'Label', 'w2') + text(q + '.unit', 'Unit', 'w1') + '<label class="small">' + check(q + '.fixed', 'Constant') + ' constant (shown only here)</label><button class="x" data-act="del" data-p="' + p + '.inputs" data-i="' + n + '" aria-label="Remove ' + esc(i.label) + '">×</button></div>'; }).join('') +
        '<div class="rowline"><input class="w3" id="new-' + f.id + '" placeholder="new_name" aria-label="Name of new value"><button data-act="addinput" data-id="' + f.id + '">Add a value</button><button data-act="direct" data-id="' + f.id + '">Enter the amount directly</button></div></div>') +
      (water || ex ? '' : '<div><span class="lab small">Sections in the Site, Shelter, Setting table</span>' + places(p + '.place') + '</div>') +
      '<div>' + field('Note and sources', text(p + '.info', 'Note and sources')) + '</div><div>' + (water ? '' : '<button class="danger" data-act="delflow" data-id="' + f.id + '">Delete this input</button>') + '</div></div>';
  }
  function inputsPage() {
    var used = {}, h = '<h2>Building</h2><div class="vars">' + model.vars.map(function (v) { return field(v.label, num('vars.' + v.id + '.value', v.label), v.unit); }).join('') + '</div>';
    var head = '<div class="flow colhead" style="border:0"><div class="top"><span></span><span>Input</span><span class="amt">Annual amount</span><span>UEV (sej/unit)</span><span class="em" style="color:inherit;font-weight:400">E12 sej/yr</span><span></span></div></div>';
    function group(title, list, id, extra) { h += '<h2>' + esc(title) + '</h2>' + (list.length ? head + list.map(flowCard).join('') : '') + (extra || '') + '<p><button data-act="addflow" data-id="' + id + '">Add an input</button></p>'; }
    function link(t, pg, v) { return '<div class="linkrow"><span>' + esc(t) + '</span><span><b>' + e12(v) + '</b> E12 sej/yr <button data-act="go" data-id="' + pg + '">Open</button></span></div>'; }
    var ann = Object.keys(res.groups).reduce(function (s, k) { return s + res.groups[k].annual; }, 0), pow = res.base.filter(function (c) { return c.id === 'power'; })[0].total;
    h += '<h2>From other pages</h2>' + link('Energy by source and end use', 'energy', pow) + link('Building construction, systems and contents', 'construction', ann);
    E.TIERS.forEach(function (t) {
      var ids = model.sections.filter(function (s) { return s.tier === t; }).map(function (s) { return s.id; });
      var list = model.flows.filter(function (f) { if (f.cat === 'export' || f.cat === 'import') return false; var s = f.kind === 'water' ? (t === 'Setting' ? ids[0] : null) : f.place && f.place[0] && f.place[0][0]; return ids.indexOf(s) >= 0; });
      list.forEach(function (f) { used[f.id] = 1; });
      group(t, list, ids[0] || '');
    });
    var rest = model.flows.filter(function (f) { return !used[f.id] && f.cat !== 'export' && f.cat !== 'import'; });
    if (rest.length) group('Not assigned to a section', rest, '');
    group('Imports and exports', model.flows.filter(function (f) { return f.cat === 'export' || f.cat === 'import'; }), 'export');
    return h + '<h2>Sections of the Site, Shelter, Setting table</h2><p class="lead">Rename, add or remove sections to suit the building.</p>' + model.sections.map(function (s, i) {
      return '<div class="rowline">' + select('sections.' + s.id + '.tier', 'Part', E.TIERS.map(function (t) { return [t, t]; })) + '<span style="flex:1;max-width:520px">' + text('sections.' + s.id + '.name', 'Section name') + '</span><button class="x" data-act="move" data-i="' + i + '" aria-label="Move ' + esc(s.name) + ' up"' + (i ? '' : ' disabled') + '>↑</button><button class="x" data-act="delsec" data-i="' + i + '" aria-label="Remove ' + esc(s.name) + '">×</button></div>';
    }).join('') + '<p><button data-act="addsec">Add a section</button></p>';
  }

  /* ------------------------------------------------------------ energy page */
  function energyPage() {
    var S = model.energy.sources, en = res.energy, units = Object.keys(E.TO_J).map(function (u) { return [u, u]; });
    var h = '<h2>Annual energy by source</h2><div class="scroll"><table class="work"><thead><tr><th>Source</th><th class="r">Annual use</th><th>Unit</th><th class="r">J/yr</th><th class="r">kWh/yr</th><th class="r">kBtu/yr</th><th>UEV</th><th class="r">E12 sej/yr</th><th></th></tr></thead><tbody>';
    var U = 0;
    S.forEach(function (s, i) { var p = 'energy.sources.' + s.id, r = en.sources[s.id]; U += r.sej; h += '<tr><td>' + text(p + '.name', 'Source', 'nm') + '</td><td>' + num(p + '.amount', s.name + ' annual use') + '</td><td>' + select(p + '.unit', 'Unit', units) + '</td><td class="r">' + sci(r.J) + '</td><td class="r">' + int(r.J / 3.6e6) + '</td><td class="r">' + int(r.J / 1055056) + '</td><td>' + uevBtn(p + '.uev', 'sej/J') + '</td><td class="r">' + e12(r.sej) + '</td><td><button class="x" data-act="delsource" data-id="' + s.id + '" aria-label="Remove ' + esc(s.name) + '">×</button></td></tr>'; });
    h += '<tr class="tot"><td>Total</td><td></td><td></td><td class="r">' + sci(en.total) + '</td><td class="r">' + int(en.total / 3.6e6) + '</td><td class="r">' + int(en.total / 1055056) + '</td><td></td><td class="r">' + e12(U) + '</td><td></td></tr></tbody></table></div><p><button data-act="addsource">Add a source</button></p>';
    h += '<p class="lead">Energy use intensity: ' + (res.floor ? '<b>' + (en.total / 3.6e6 / res.floor).toFixed(1) + ' kWh/m2</b> per year, or <b>' + (en.total / 1055056 / (res.floor * 10.7639)).toFixed(1) + ' kBtu/ft2</b>.' : 'enter the floor area on the Inputs page.') + '</p>';
    h += '<h2>Where each source goes</h2><p class="lead">Divide each source among the end uses. Each column adds up to 100%, so the two summary tables always agree.</p><div class="scroll"><table class="work"><thead><tr><th>End use</th>' + S.map(function (s) { return '<th class="r">' + esc(s.name) + ' (%)</th>'; }).join('') + '<th class="r">J/yr</th><th>Section</th><th>Row in the table</th><th></th></tr></thead><tbody>';
    model.energy.uses.forEach(function (u, i) {
      var p = 'energy.uses.' + u.id, multi = u.place !== 'hotwater' && u.place.length !== 1;
      h += '<tr><td>' + text(p + '.name', 'End use', 'nm') + '</td>' + S.map(function (s) { return '<td class="r">' + num(p + '.shares.' + s.id, u.name + ', percent of ' + s.name, { pct: true, opt: true }) + '</td>'; }).join('') + '<td class="r">' + sci(en.uses[u.id] || 0) + '</td><td>' +
        (multi ? places(p + '.place') : '<select data-act="useplace" data-id="' + u.id + '" aria-label="Section for ' + esc(u.name) + '"><option value="hotwater"' + (u.place === 'hotwater' ? ' selected' : '') + '>Follows hot water use</option>' + secOpts().map(function (o) { return '<option value="' + o[0] + '"' + (u.place !== 'hotwater' && u.place[0][0] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '<option value="split">Divide among sections…</option></select>') +
        '</td><td>' + text(p + '.row', 'Row name', 'nm') + '</td><td><button class="x" data-act="del" data-p="energy.uses" data-i="' + i + '" aria-label="Remove ' + esc(u.name) + '">×</button></td></tr>';
    });
    return h + '<tr class="tot"><td>Total</td>' + S.map(function (s) { var r = en.sources[s.id], ok = Math.abs(r.sum - 1) < 1e-4; return '<td class="r ' + (r.J && !ok ? 'over' : '') + '">' + pct(r.sum) + '</td>'; }).join('') + '<td></td><td></td><td></td><td></td></tr></tbody></table></div><p><button data-act="adduseE">Add an end use</button> <span class="small muted">End uses with the same row name and section are added together in the table.</span></p>';
  }

  /* ------------------------------------------------------------ construction page */
  function constructionPage() {
    var h = '<p class="lead">Mass = quantity × density. Emergy per year = mass × UEV ÷ life. Use kg with a density of 1 when the mass is known.</p>', tot = { kg: 0, sej: 0, annual: 0 };
    var units = ['m3', 'm2', 'm', 'units', 'kg'].map(function (u) { return [u, u]; });
    model.groups.forEach(function (g, gi) {
      var G = res.groups[g.id], p = 'groups.' + g.id; tot.kg += G.kg; tot.sej += G.sej; tot.annual += G.annual;
      h += '<h2>' + esc(g.name) + '</h2><div class="scroll"><table class="work"><thead><tr><th>Item</th><th>Specification</th><th class="r">Quantity</th><th>Unit</th><th class="r">Density<br>(kg/unit)</th><th class="r">Mass (kg)</th><th>UEV</th><th class="r">Life (yr)</th><th class="r">E12 sej/yr</th><th></th></tr></thead><tbody>';
      g.rows.forEach(function (r, i) {
        var q = p + '.rows.' + r.id, e = res.rows[r.id];
        h += '<tr id="in-' + r.id + '"><td>' + text(q + '.name', 'Item', 'nm') + '</td><td>' + text(q + '.spec', 'Specification', 'nm') + '</td><td>' + num(q + '.qty', r.name + ' quantity') + '</td><td>' + select(q + '.unit', 'Unit', units) + '</td><td>' + num(q + '.density', r.name + ' density') + '</td><td class="r">' + int(e.kg) + '</td><td>' + uevBtn(q + '.uev', 'sej/kg') + '</td><td>' + num(q + '.life', r.name + ' life', { list: 'lives' }) + '</td><td class="r">' + (e.error ? '<span class="err">' + esc(e.error) + '</span>' : e12(e.annual)) + '</td><td><button class="x" data-act="del" data-p="' + p + '.rows" data-i="' + i + '" aria-label="Remove ' + esc(r.name) + '">×</button></td></tr>';
      });
      if (g.contents) { var c = E.contentsRows(model), a = c.reduce(function (s, r) { return s + res.rows[r.id].annual; }, 0), k = c.reduce(function (s, r) { return s + res.rows[r.id].kg; }, 0); h += '<tr><td colspan="5">Building contents <button data-act="contents">Edit list</button></td><td class="r">' + int(k) + '</td><td colspan="2"></td><td class="r">' + e12(a) + '</td><td></td></tr>'; }
      h += '<tr class="tot"><td colspan="5">Total</td><td class="r">' + int(G.kg) + '</td><td></td><td class="r">' + (G.life ? G.life.toFixed(1) : '–') + '</td><td class="r">' + e12(G.annual) + '</td><td></td></tr></tbody></table></div><div class="rowline"><button data-act="addrow" data-id="' + g.id + '">Add a material</button><button data-act="edit" data-id="' + g.id + '" aria-expanded="' + !!open[g.id] + '">' + (open[g.id] ? 'Done' : 'Group settings') + '</button></div>';
      if (open[g.id]) h += '<div class="edit" style="margin-left:0"><div class="g">' + field('Group name', text(p + '.name', 'Group name')) + field('Row in the Site, Shelter, Setting table', text(p + '.row', 'Row name')) + '</div><div><span class="lab small">Sections</span>' + places(p + '.place') + '</div><div><button class="danger" data-act="del" data-p="groups" data-i="' + gi + '">Delete this group</button></div></div>';
    });
    h += '<p style="margin-top:18px"><button data-act="addgroup">Add a group</button></p><h2>All construction</h2><p class="lead"><b>' + int(tot.kg) + ' kg</b>, ' + sci(tot.sej) + ' sej, average life ' + (tot.annual ? (tot.sej / tot.annual).toFixed(1) : '–') + ' years, <b>' + e12(tot.annual) + ' E12 sej/yr</b>.</p>';
    if (open.contents && model.contents) h += contentsBox();
    return h + '<details class="ref"><summary>Component lives from the literature</summary><div class="scroll"><table class="work"><thead><tr><th>Component</th><th class="r">Mean (yr)</th>' + M.LIFE_REFS.map(function (_, i) { return '<th class="r">(' + (i + 1) + ')</th>'; }).join('') + '</tr></thead><tbody>' + M.LIFE.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td class="r"><b>' + r[1] + '</b></td>' + r[2].map(function (v) { return '<td class="r">' + (v == null ? '' : v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div><ol class="small">' + M.LIFE_REFS.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ol></details>';
  }
  function contentsBox() {
    var c = model.contents, mats = c.materials.map(function (m) { return [m.id, m.name]; }).concat([['f', 'Mixed']]), kg = 0;
    var h = '<h2 id="contents">Building contents</h2><p class="lead">Mixed items are divided among the materials by the shares below.</p><div class="scroll"><table class="work"><thead><tr><th>Material</th><th class="r">Share of mixed (%)</th><th class="r">Mass (kg)</th><th>UEV</th><th class="r">Life (yr)</th><th class="r">E12 sej/yr</th></tr></thead><tbody>' +
      E.contentsRows(model).map(function (r, i) { var p = 'contents.materials.' + i, e = res.rows[r.id]; return '<tr><td>' + esc(r.spec) + '</td><td class="r">' + num(p + '.mixed', r.spec + ' share of mixed', { pct: true }) + '</td><td class="r">' + int(r.qty) + '</td><td>' + uevBtn(p + '.uev', 'sej/kg') + '</td><td>' + num(p + '.life', r.spec + ' life', { list: 'lives' }) + '</td><td class="r">' + e12(e.annual) + '</td></tr>'; }).join('') + '</tbody></table></div><div class="scroll" style="margin-top:14px"><table class="work"><thead><tr><th>Room</th><th>Item</th><th class="r">Number</th><th class="r">kg each</th><th>Material</th><th class="r">kg</th><th></th></tr></thead><tbody>';
    c.items.forEach(function (r, i) { var p = 'contents.items.' + i, k = (+r[2] || 0) * (+r[3] || 0); kg += k; h += '<tr><td>' + text(p + '.0', 'Room') + '</td><td>' + text(p + '.1', 'Item', 'nm') + '</td><td>' + num(p + '.2', r[1] + ' number') + '</td><td>' + num(p + '.3', r[1] + ' kg each') + '</td><td>' + select(p + '.4', 'Material', mats) + '</td><td class="r">' + int(k) + '</td><td><button class="x" data-act="del" data-p="contents.items" data-i="' + i + '" aria-label="Remove ' + esc(r[1]) + '">×</button></td></tr>'; });
    return h + '<tr class="tot"><td colspan="5">Total</td><td class="r">' + int(kg) + '</td><td></td></tr></tbody></table></div><p><button data-act="additem">Add an item</button></p>';
  }

  /* ------------------------------------------------------------ summary tables */
  function item(t, cat) {
    var u = t.uevKey && model.uevs[t.uevKey], own = u && u.use === 'value';
    return '<tr class="item" tabindex="0" data-act="show" data-src="' + esc(t.srcs.map(function (s) { return s.page + ':' + s.id; }).join(',')) + '" data-item="' + esc(t.item) + '"><td>' + esc(t.note) + '</td><td>' + esc(t.item) + '</td><td class="r">' + sci(t.data) + '</td><td>' + esc(XP.perYr(t)) + '</td><td class="r' + (own ? ' own' : '') + '">' + (t.asset ? t.factor.toFixed(1) + ' yr' : sci(t.factor)) + '</td><td class="r">' + e12(t.sej) + '</td>';
  }
  var HEAD = '<th>Note</th><th>Item</th><th class="r">Data<br>(units/yr)</th><th>Unit</th><th class="r">Unit Solar Emergy<br>(sej/unit)</th><th class="r">Solar Emergy<br>(E12 sej/yr)</th>';
  function baseTable() {
    var by = {}; res.base.forEach(function (c) { by[c.id] = c; });
    function block(id, label) { var c = by[id]; return '<tr class="cat"><td colspan="6">' + esc(c.name) + '</td></tr>' + c.rows.map(function (t) { return item(t) + '</tr>'; }).join('') + sub(label || 'Subtotal', c.total); }
    function sub(l, v, cls) { return '<tr class="' + (cls || 'sub') + '"><td colspan="5" class="r">' + l + '</td><td class="r v">' + e12(v) + '</td></tr>'; }
    return '<table class="em-table"><caption>Emergy Synthesis of ' + esc(model.title) + '</caption><thead><tr>' + HEAD + '</tr></thead><tbody>' + block('R') + '<tr class="tier"><td colspan="6">PURCHASED INPUTS (F)</td></tr>' + ['asset', 'material', 'power', 'location', 'labor'].map(function (k) { return block(k); }).join('') +
      sub('Subtotal Purchased Inputs, F', res.F) + sub('Total Emergy, U', res.U, 'total') + block('export', 'Subtotal Exports') + block('import', 'Subtotal Imports') + '</tbody></table>';
  }
  function hierTable() {
    var T = res.Uhier || 1;
    function sub(l, v, cls) { return '<tr class="' + (cls || 'sub') + '"><td colspan="6" class="r">' + esc(l) + '</td><td class="r v">' + e12(v) + '</td><td class="r">' + pct(v / T) + '</td></tr>'; }
    function block(s) { return '<tr class="cat"><td colspan="8">' + esc(s.name) + '</td></tr>' + s.rows.map(function (t) { return item(t) + '<td></td><td></td></tr>'; }).join('') + sub('Subtotal', s.total); }
    return '<table class="em-table"><caption>Emergy Synthesis of ' + esc(model.title) + ': Site, Shelter, Setting</caption><thead><tr>' + HEAD + '<th class="r">Solar Emergy<br>(E12 sej/yr)</th><th class="r">% of<br>total</th></tr></thead><tbody>' +
      res.tiers.map(function (t) { return '<tr class="tier"><td colspan="8">' + t.name + '</td></tr>' + t.sections.map(block).join('') + sub('Subtotal, Building as ' + t.name, t.total); }).join('') +
      (res.none.rows.length ? block(res.none).replace('class="cat"', 'class="cat none"') : '') + sub('Total Emergy', res.Uhier, 'total') + '</tbody></table>';
  }
  function summaryPage() {
    var own = Object.keys(model.uevs).filter(function (k) { return model.uevs[k].use === 'value' && res.atoms.some(function (a) { return a.uevKey === k; }); });
    return '<div class="sumbar"><div class="seg" role="group" aria-label="Table"><button data-act="table" data-id="base" class="' + (table === 'base' ? 'on' : '') + '" aria-pressed="' + (table === 'base') + '">Categories</button><button data-act="table" data-id="hier" class="' + (table === 'hier' ? 'on' : '') + '" aria-pressed="' + (table === 'hier') + '">Site, Shelter, Setting</button></div><button data-act="copy">Copy table</button><button data-act="print">Print</button><span class="small muted">Click a row to see its calculation.</span></div>' +
      '<div class="scroll">' + (table === 'base' ? baseTable() : hierTable()) + '</div><p class="foot">UEVs are relative to the 1.20E+25 sej/yr baseline. Sun, rain and wind are added together, as is usual for a building.' + (own.length ? ' * UEV entered for this project, not taken from the library.' : '') + '</p>' +
      '<h2>Emergy-based sustainability indices</h2><div class="scroll"><table class="em-table"><thead><tr><th>Name of Index</th><th>Expression</th><th class="r">Quantity</th><th>Unit</th></tr></thead><tbody>' + res.indices.map(function (x, i) { return '<tr><td>' + x.name + '</td><td>' + x.expr + '</td><td class="r">' + (x.value == null ? 'n/a' : i < 2 ? sci(x.value) : x.value.toLocaleString('en-US', { maximumSignificantDigits: 5 })) + '</td><td>' + x.unit + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function showRow(src, title) {
    var html = src.split(',').map(function (s) {
      var i = s.indexOf(':'), pg = s.slice(0, i), id = s.slice(i + 1), lines, name = '';
      if (pg === 'inputs') {
        var f = E.find(model.flows, id); name = f.name; lines = E.flowNote(model, f, res);
        if (f.kind === 'water') { var w = res.flows[id].waste; lines = lines.slice(0, -2).concat(['Indoor share = ' + pct(+f.indoor || 0) + '; indoor water becomes wastewater, ' + E.fmt(w.amount) + ' L/yr', 'Wastewater UEV = ' + E.fmt(w.uev) + ' sej/L'], lines.slice(-2)); }
        if (f.place && f.place.length > 1) lines.push('Divided: ' + f.place.map(function (p) { var q = E.find(model.sections, p[0]); return (q ? short(q.name) : '?') + ' ' + pct(+p[1] || 0); }).join(', '));
      } else if (pg === 'energy') {
        var s0 = E.find(model.energy.sources, id), r = res.energy.sources[id]; name = s0.name;
        lines = ['Annual use = ' + E.fmt(+s0.amount || 0) + ' ' + s0.unit + ' = ' + E.fmt(r.J) + ' J', 'UEV = ' + E.fmt(r.uev) + ' sej/J, ' + (model.uevs[s0.uev] || {}).name + ' (' + E.uevValue(model, s0.uev).ref + ')', 'End uses: ' + model.energy.uses.filter(function (u) { return +u.shares[id]; }).map(function (u) { return u.name + ' ' + pct(u.shares[id]); }).join(', ')];
      } else {
        var g = E.find(model.groups, id), G = res.groups[id]; name = g.name;
        lines = ['Mass = ' + int(G.kg) + ' kg', 'Emergy = ' + sci(G.sej) + ' sej', 'Average life = ' + G.life.toFixed(1) + ' yr', 'Annual emergy = ' + sci(G.annual) + ' sej/yr, the sum of each material\'s emergy ÷ its life'];
      }
      return '<h3>' + esc(name) + '</h3><ul class="calc">' + lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul><button data-act="goto" data-pg="' + pg + '" data-id="' + esc(id) + '">Go to this input</button>';
    }).join('');
    modal(title, html);
  }

  /* ------------------------------------------------------------ UEV page */
  function uses() {
    var n = {}; function add(k) { n[k] = (n[k] || 0) + 1; }
    model.flows.forEach(function (f) { add(f.uev); if (f.wasteUev) add(f.wasteUev); });
    model.energy.sources.forEach(function (s) { add(s.uev); });
    model.groups.forEach(function (g) { g.rows.forEach(function (r) { add(r.uev); }); }); if (model.contents) model.contents.materials.forEach(function (r) { add(r.uev); });
    Object.keys(model.uevs).forEach(function (k) { (model.uevs[k].mix || []).forEach(function (p) { add(p[0]); }); });
    return n;
  }
  function uevPage() {
    var n = uses(), keys = Object.keys(model.uevs);
    var h = '<p class="lead">"Library" values come from the UEV library the Diagrammer uses, so both tools change together. "Own value" and "Mix" apply to this file only.</p><div class="scroll"><table class="work"><thead><tr><th>Item</th><th>Source</th><th class="r">UEV</th><th>Unit</th><th class="r">Library value</th><th>Reference</th><th></th></tr></thead><tbody>';
    keys.forEach(function (k) {
      var u = model.uevs[k], v = E.uevValue(model, k), L = E.libValue(u), p = 'uevs.' + k, diff = L != null && u.use !== 'lib' && Math.abs(L / v.value - 1) > 2e-3;
      var opts = [['lib', 'Library'], ['value', 'Own value']]; if (u.mix) opts.push(['mix', 'Mix']);
      h += '<tr id="in-' + k + '"><td>' + text(p + '.name', 'Name', 'nm') + '</td><td>' + select(p + '.use', 'Source', opts) + '</td><td class="r">' + (u.use === 'value' ? num(p + '.value', u.name + ' UEV') : sci(v.value)) + '</td><td>' + esc(u.unit) + '</td><td class="r' + (diff ? ' over' : '') + '">' + (L == null ? '–' : sci(L)) + '</td><td>' + (u.use === 'value' ? text(p + '.ref', 'Reference', 'nm') : '<span class="small">' + esc(v.ref || v.error) + '</span>') + '</td><td style="white-space:nowrap"><button data-act="lib" data-id="' + k + '">Find in library</button>' + (u.mix ? ' <button data-act="edit" data-id="mix-' + k + '" aria-expanded="' + !!open['mix-' + k] + '">' + (open['mix-' + k] ? 'Done' : 'Edit mix') + '</button>' : '') + (n[k] ? '' : ' <button class="x" data-act="deluev" data-id="' + k + '" aria-label="Remove ' + esc(u.name) + '">×</button>') + '</td></tr>';
      if (open['mix-' + k] && u.mix) { var s = u.mix.reduce(function (a, m) { return a + (+m[1] || 0); }, 0); h += '<tr><td colspan="7"><div class="edit" style="margin-left:0"><div>' + u.mix.map(function (m, i) { return '<div class="rowline">' + num(p + '.mix.' + i + '.1', 'Percent of mix', { pct: true }) + '<span>%</span><span style="width:330px">' + uevBtn(p + '.mix.' + i + '.0', u.unit) + '</span><button class="x" data-act="del" data-p="' + p + '.mix" data-i="' + i + '" aria-label="Remove from mix">×</button></div>'; }).join('') + '<div class="rowline"><button data-act="addmix" data-id="' + k + '">Add to the mix</button><span class="' + (Math.abs(s - 1) > .005 ? 'over' : 'muted') + '">Total ' + pct(s) + '</span></div></div></div></td></tr>'; }
    });
    return h + '</tbody></table></div><p><button data-act="newmix">New mix</button> <span class="small muted">For example, a regional electricity grid.</span></p>';
  }

  /* pick a UEV for data-p: one already in the project, or a new one from the library */
  function pickUev(path, unit, onlyLib, key) {
    modal(onlyLib ? 'Find in library: ' + model.uevs[key].name : 'Choose a UEV (' + unit + ')', '<div class="uev-search"><input id="uq" placeholder="Search, e.g. concrete, water, electricity" aria-label="Search UEVs"></div><div class="uev-table-wrap"><table class="data" id="ut"></table></div>' + (onlyLib ? '' : '<p><button data-act="ownuev" data-p="' + esc(path) + '" data-unit="' + esc(unit) + '">Enter your own value</button></p>'));
    function draw() {
      var q = $('uq').value.toLowerCase().trim(), ok = function (s) { return !q || s.toLowerCase().indexOf(q) >= 0; }, rows = '';
      if (!onlyLib) Object.keys(model.uevs).forEach(function (k) { var u = model.uevs[k]; if (E.convert(u.unit, unit) === 1 && ok(u.name)) rows += '<tr class="clickable" tabindex="0" data-act="takeuev" data-p="' + esc(path) + '" data-id="' + esc(k) + '"><td>' + esc(u.name) + '</td><td class="small muted">In this file</td><td class="num">' + sci(E.uevValue(model, k).value) + '</td><td>' + esc(u.unit) + '</td><td class="small muted">' + esc(E.uevValue(model, k).ref) + '</td></tr>'; });
      E.LIB.items.forEach(function (x, i) { var f = E.convert(x.unit, unit); if (f == null || !ok([x.item, x.category, x.ref].join(' '))) return; rows += '<tr class="clickable" tabindex="0" data-act="takelib" data-p="' + esc(path || '') + '" data-key="' + esc(key || '') + '" data-unit="' + esc(unit) + '" data-i="' + i + '"><td>' + esc(x.item) + '</td><td class="small muted">' + esc(x.category) + '</td><td class="num">' + sci(x.uev * f) + '</td><td>' + esc(unit) + '</td><td class="small muted">' + esc(x.ref) + '</td></tr>'; });
      $('ut').innerHTML = '<thead><tr><th>Item</th><th>Category</th><th class="num">UEV</th><th>Unit</th><th>Reference</th></tr></thead><tbody>' + (rows || '<tr><td colspan="5">Nothing in ' + esc(unit) + ' matches.</td></tr>') + '</tbody>';
    }
    $('uq').oninput = draw; draw(); $('uq').focus();
  }

  /* ------------------------------------------------------------ review page (Ellis House) */
  function applied(v) { return v.to.every(function (p) { return E.get(model, p[0]) === p[1]; }); }
  function reviewPage() {
    return '<p class="lead">The Ellis House starts with the values and formulas of the workbook. These are the places where they look inconsistent. Apply any you agree with; each can be switched back.</p>' + model.review.map(function (v) {
      var on = applied(v), c = JSON.parse(JSON.stringify(model)); (on ? v.from : v.to).forEach(function (p) { E.set(c, p[0], p[1]); });
      var d = (E.compute(c).U - res.U) * (on ? -1 : 1);
      return '<div class="rev"><div><h3>' + esc(v.title) + '</h3><p>' + esc(v.text) + '</p></div><div class="d"><b>' + (Math.abs(d) < 5e10 ? 'No change' : (d > 0 ? '+' : '−') + e12(Math.abs(d))) + '</b><br><span class="small muted">' + (Math.abs(d) < 5e10 ? 'in the total' : 'E12 sej/yr, ' + (100 * d / (on ? res.U - d : res.U)).toFixed(2) + '% of total') + '</span></div><button data-act="review" data-id="' + v.id + '" aria-pressed="' + on + '">' + (on ? 'Applied. Use workbook value' : 'Apply') + '</button></div>';
    }).join('') + '<p class="foot">Also to be confirmed: the workbook marks the UEVs for excavated ground and oak "TBC", and the library has neither. The make-up of cars by weight has no source. Two other workbook errors cannot occur here: the empower density indices that showed #REF!, and the energy per m2 that was 10.8 times too high.</p>';
  }

  /* ------------------------------------------------------------ drawing */
  function pages() { var p = [['inputs', 'Inputs'], ['energy', 'Energy'], ['construction', 'Construction'], ['summary', 'Summary tables'], ['uevs', 'UEVs']]; if (model.review) p.push(['review', 'Review']); return p; }
  function draw() {
    res = E.compute(model);
    if (!pages().some(function (p) { return p[0] === page; })) page = 'inputs';
    if (document.activeElement !== $('title')) $('title').value = model.title;
    document.title = model.title + ' - Emergy Accounting';
    morphInto($('tabs'), pages().map(function (p) { var n = res.warnings.filter(function (w) { return w.page === p[0]; }).length; return '<button role="tab" data-act="go" data-id="' + p[0] + '" aria-selected="' + (p[0] === page) + '" class="' + (p[0] === page ? 'active' : '') + '">' + p[1] + (n ? ' <span class="n">(' + n + ')</span>' : '') + '</button>'; }).join(''));
    morphInto($('strip'), '<span class="tot">Total emergy <b>' + e12(res.U) + '</b> E12 sej/yr</span>' + res.tiers.map(function (t) { return '<span>' + t.name + ' <b>' + (res.U ? pct(t.total / res.U) : '–') + '</b></span>'; }).join('') + '<span>Renewable <b>' + (res.U ? (100 * res.R / res.U).toFixed(2) + '%' : '–') + '</b></span>' + (res.warnings.length ? '<button class="warn" data-act="warnings">' + res.warnings.length + ' to check</button>' : ''));
    morphInto($('page'), { inputs: inputsPage, energy: energyPage, construction: constructionPage, summary: summaryPage, uevs: uevPage, review: reviewPage }[page]());
  }
  /* Merge new HTML into the page, keeping elements that are still there. */
  function morphInto(el, html) { var t = document.createElement(el.tagName); t.innerHTML = html; morph(el, t); }
  function morph(a, b) {
    var x = a.firstChild, y = b.firstChild, nx, ny;
    while (y) {
      ny = y.nextSibling;
      if (!x) a.appendChild(y);
      else {
        nx = x.nextSibling;
        if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || (x.nodeType === 1 && x.getAttribute('data-path') !== y.getAttribute('data-path'))) a.replaceChild(y, x);
        else if (x.nodeType === 3) { if (x.data !== y.data) x.data = y.data; }
        else if (x.nodeType === 1) {
          Array.prototype.slice.call(x.attributes).forEach(function (t) { if (!y.hasAttribute(t.name) && !(t.name === 'open' && x.nodeName === 'DETAILS')) x.removeAttribute(t.name); });
          Array.prototype.forEach.call(y.attributes, function (t) { if (x.getAttribute(t.name) !== t.value) x.setAttribute(t.name, t.value); });
          if (x.nodeName !== 'INPUT') morph(x, y);
          if (x.nodeName === 'INPUT') { if (x.type === 'checkbox') x.checked = y.checked; else if (x !== document.activeElement || x.dataset.path) x.value = y.value; }
          if (x.nodeName === 'SELECT') x.value = y.value;
        }
        x = nx;
      }
      y = ny;
    }
    while (x) { nx = x.nextSibling; a.removeChild(x); x = nx; }
  }

  /* ------------------------------------------------------------ changes, undo, autosave */
  function commit() {
    var s = JSON.stringify(E.stamp(model)); if (s === last) return draw();
    undo.push(last); if (undo.length > 100) undo.shift(); redo = []; last = s; store(); draw();
  }
  function store() { try { localStorage.setItem(KEY, last); } catch (e) { /* storage blocked or full */ } }
  function back(from, to) { if (!from.length) return toast('Nothing to ' + (from === undo ? 'undo' : 'redo')); to.push(last); last = from.pop(); model = JSON.parse(last); store(); draw(); }
  function check1(m) {
    if (!m || m.format !== 'emergy-accounting' || !Array.isArray(m.flows) || !Array.isArray(m.sections) || !Array.isArray(m.vars) || !m.energy || !m.uevs) throw new Error(m && m.format === 'emergy-diagram' ? 'This is a diagram. Open it in the Diagrammer.' : 'This is not an emergy accounting file.');
    m.groups = m.groups || [];
    E.compute(m); // fails here rather than while drawing
    return m;
  }
  function load(m, h) { var ch = E.changed(m); model = E.stamp(m); last = JSON.stringify(model); undo = []; redo = []; open = {}; handle = h || null; store(); draw(); if (ch.length) modal('Library values have changed', '<p>These UEVs are different from when the file was saved. The new values are used.</p><table class="data"><thead><tr><th>Item</th><th class="num">Was</th><th class="num">Now</th></tr></thead><tbody>' + ch.map(function (c) { return '<tr><td>' + esc(c.name) + '</td><td class="num">' + sci(c.was) + '</td><td class="num">' + sci(c.now) + '</td></tr>'; }).join('') + '</tbody></table>'); }
  var tt; function toast(t) { $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(tt); tt = setTimeout(function () { $('toast').classList.remove('show'); }, 3200); }
  var from; function modal(t, h) { if ($('modal').hidden) from = document.activeElement; $('modalTitle').textContent = t; $('modalBody').innerHTML = h; $('modal').hidden = false; var b = $('modalBody').querySelector('button, input') || document.querySelector('.modal-x'); b.focus(); }
  function close() { $('modal').hidden = true; if (from && document.contains(from)) from.focus(); }
  function parse(s) { s = String(s).trim().replace(/,/g, '').replace(/\s/g, ''); if (!s) return null; return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? parseFloat(s) : NaN; }
  function goTo(pg, id) { close(); page = pg; draw(); var el = document.getElementById('in-' + id); if (el) { el.scrollIntoView({ block: 'center' }); var i = el.querySelector('input.num, button'); if (i) i.focus({ preventScroll: true }); } else $('page').scrollTop = 0; }

  document.addEventListener('change', function (ev) {
    var t = ev.target, p = t.dataset && t.dataset.path, k = t.dataset && t.dataset.t;
    if (t.id === 'title') { model.title = t.value.trim() || 'Untitled'; return commit(); }
    if (t.dataset.act === 'useplace') { var u = E.find(model.energy.uses, t.dataset.id); u.place = t.value === 'hotwater' ? 'hotwater' : t.value === 'split' ? [[model.sections[0].id, .5], [model.sections[1 % model.sections.length].id, .5]] : [[t.value, 1]]; return commit(); }
    if (!p) return;
    var v;
    if (k === 'num' || k === 'pct') {
      v = parse(t.value);
      if (v !== v) { t.classList.add('bad'); return toast('"' + t.value + '" is not a number. Use 1200 or 1.2E3.'); }
      if (k === 'pct' && v != null) v = +(v / 100).toPrecision(12);
      if (t.value === shown(k === 'pct' ? E.get(model, p) * 100 : E.get(model, p))) return; // not really changed
    } else v = k === 'bool' ? t.checked : k === 'not' ? !t.checked : t.value;
    if (/^uevs\.[^.]+\.use$/.test(p)) {
      var key = p.split('.')[1], uv = model.uevs[key];
      if (v === 'lib' && E.libValue(uv) == null) { draw(); return pickUev('', uv.unit, true, key); }
      if (v === 'value' && E.blank(uv.value)) { var cur = E.uevValue(model, key); uv.value = isFinite(cur.value) ? cur.value : null; uv.ref = uv.ref || cur.ref; }
    }
    if (k === 'text' && /\.hierName$/.test(p) && !v) v = undefined;
    E.set(model, p, v); commit();
  });

  var ACT = {
    close: close,
    go: function (d) { page = d.id; draw(); $('page').scrollTop = 0; },
    'goto': function (d) { goTo(d.pg, d.id); },
    edit: function (d) { open[d.id] = !open[d.id]; draw(); },
    undo: function () { back(undo, redo); }, redo: function () { back(redo, undo); },
    del: function (d) { E.get(model, d.p).splice(+d.i, 1); commit(); toast('Removed. Undo brings it back.'); },
    addplace: function (d) { var p = E.get(model, d.p), left = 1 - p.reduce(function (s, q) { return s + (+q[1] || 0); }, 0); p.push([model.sections[0].id, Math.max(0, +left.toPrecision(10))]); commit(); },
    adduse: function (d) { E.get(model, d.p).push({ name: 'New use', weight: null, section: model.sections[model.sections.length - 1].id, hot: false }); commit(); },
    addinput: function (d) {
      var box = $('new-' + d.id), n = box.value.trim(), f = E.find(model.flows, d.id);
      if (!/^[A-Za-z_]\w*$/.test(n)) return toast('Use letters, numbers and _ for the name, e.g. flow_rate');
      if (E.find(f.inputs, n) || E.find(model.vars, n)) return toast(n + ' is already used');
      box.value = ''; f.inputs.push({ id: n, label: n.replace(/_/g, ' '), value: null, unit: '' }); commit();
    },
    direct: function (d) { var f = E.find(model.flows, d.id); f.direct = isFinite(res.flows[d.id].amount) ? res.flows[d.id].amount : 0; commit(); },
    calc: function (d) { delete E.find(model.flows, d.id).direct; commit(); },
    addflow: function (d) {
      var id = uid('f'), ex = d.id === 'export', note = Math.max.apply(null, [18].concat(model.flows.map(function (f) { return +f.note || 0; }))) + 1;
      model.flows.push({ id: id, name: 'New input', cat: ex ? 'export' : 'material', note: note, unit: 'kg', uev: '', place: d.id && !ex ? [[d.id, 1]] : [], formula: 'amount', inputs: [{ id: 'amount', label: 'Annual amount', value: null, unit: 'kg/yr' }], info: '' });
      open[id] = true; commit(); goTo('inputs', id);
    },
    delflow: function (d) { model.flows = model.flows.filter(function (f) { return f.id !== d.id; }); commit(); toast('Deleted. Undo brings it back.'); },
    addsec: function () { model.sections.push({ id: uid('s'), tier: 'Setting', name: 'New section' }); commit(); },
    delsec: function (d) { var s = model.sections.splice(+d.i, 1)[0]; commit(); toast('Removed ' + short(s.name) + '. Its inputs are now under "Not assigned".'); },
    move: function (d) { var i = +d.i; model.sections.splice(i - 1, 0, model.sections.splice(i, 1)[0]); commit(); },
    addsource: function () { model.energy.sources.push({ id: uid('e'), name: 'New source', uev: '', amount: null, unit: 'kWh' }); commit(); },
    delsource: function (d) { model.energy.sources = model.energy.sources.filter(function (s) { return s.id !== d.id; }); commit(); toast('Removed. Undo brings it back.'); },
    adduseE: function () { model.energy.uses.push({ id: uid('u'), name: 'New end use', row: 'New end use', place: [[model.sections[0].id, 1]], order: 45, shares: {} }); commit(); },
    addrow: function (d) { var id = uid('r'); E.find(model.groups, d.id).rows.push({ id: id, name: 'New material', spec: '', qty: null, unit: 'kg', density: 1, uev: '', life: null }); commit(); goTo('construction', id); },
    addgroup: function () { var id = uid('g'); model.groups.push({ id: id, name: 'New group', row: 'New group (deprec.)', place: [[model.sections[0].id, 1]], rows: [] }); open[id] = true; commit(); },
    contents: function () { open.contents = true; draw(); $('contents').scrollIntoView(); },
    additem: function () { model.contents.items.push(['', 'New item', null, null, 'f']); commit(); },
    uev: function (d) { pickUev(d.p, d.unit); }, lib: function (d) { pickUev('', model.uevs[d.id].unit, true, d.id); },
    takeuev: function (d) { E.set(model, d.p, d.id); close(); commit(); },
    takelib: function (d) {
      var x = E.LIB.items[+d.i], id = E.libId(x), key = d.key;
      if (key) { model.uevs[key].lib = id; model.uevs[key].use = 'lib'; }
      else {
        key = Object.keys(model.uevs).filter(function (k) { var u = model.uevs[k]; return u.use === 'lib' && u.lib === id && u.unit === d.unit; })[0];
        if (!key) { key = uid('v'); model.uevs[key] = { name: x.item, unit: d.unit, use: 'lib', lib: id }; }
        E.set(model, d.p, key);
      }
      close(); commit();
    },
    ownuev: function (d) { var k = uid('v'); model.uevs[k] = { name: 'New UEV', unit: d.unit, use: 'value', value: null, ref: '' }; E.set(model, d.p, k); commit(); goTo('uevs', k); toast('Enter the value and its reference here.'); },
    deluev: function (d) { delete model.uevs[d.id]; commit(); },
    addmix: function (d) { model.uevs[d.id].mix.push(['', 0]); commit(); pickUev('uevs.' + d.id + '.mix.' + (model.uevs[d.id].mix.length - 1) + '.0', model.uevs[d.id].unit); },
    newmix: function () { var k = uid('v'), e = model.uevs.electricity; model.uevs[k] = { name: 'Electricity, regional mix', unit: 'sej/J', use: 'mix', ref: '', mix: e && e.mix ? JSON.parse(JSON.stringify(e.mix)) : [] }; open['mix-' + k] = true; commit(); goTo('uevs', k); },
    review: function (d) { var v = E.find(model.review, d.id); (applied(v) ? v.from : v.to).forEach(function (p) { E.set(model, p[0], p[1]); }); commit(); },
    table: function (d) { table = d.id; draw(); }, show: function (d) { showRow(d.src, d.item); },
    print: function () { window.print(); },
    copy: function () {
      var t = $('page').querySelector('.em-table').cloneNode(true); // borders and type travel with the cells into Word
      t.setAttribute('style', 'border-collapse:collapse;font-family:"Arial Narrow",Arial,sans-serif;font-size:10pt');
      t.querySelectorAll('th').forEach(function (c) { c.style.cssText = 'border-top:1.5pt solid #000;border-bottom:1.5pt solid #000;font-weight:normal;padding:2pt 4pt'; });
      t.querySelectorAll('.r').forEach(function (c) { c.style.textAlign = 'right'; });
      t.querySelectorAll('.cat td,.tier td,.sub td,.total td').forEach(function (c) { c.style.fontWeight = 'bold'; });
      var plain = Array.prototype.map.call(t.rows, function (r) { return Array.prototype.map.call(r.cells, function (c) { return c.textContent + new Array(c.colSpan).join('\t'); }).join('\t'); }).join('\n');
      var done = function () { toast('Table copied. Paste it into Word or Excel.'); }, no = function () { toast('The browser did not allow copying. Use Export to Excel.'); };
      try { navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([t.outerHTML], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]).then(done, no); } catch (e) { no(); }
    },
    warnings: function () { modal('To check', '<ul class="calc">' + res.warnings.map(function (w) { return '<li><button data-act="goto" data-pg="' + w.page + '" data-id="' + esc(w.id) + '">Go</button> ' + esc(w.text) + '</li>'; }).join('') + '</ul>'); },
    'new': function () { modal('New building', '<p>Work in progress is replaced. Save it first if you need it.</p><div class="types">' + Object.keys(M.TYPES).map(function (k) { return '<button data-act="start" data-id="' + k + '"><b>' + M.TYPES[k].name + '</b><span>' + M.TYPES[k].text + '</span></button>'; }).join('') + '<button data-act="start" data-id="ellis"><b>Ellis House (example)</b><span>Complete, with the workbook values</span></button></div>'); },
    start: function (d) { close(); var m = d.id === 'ellis' ? M.ellis() : M.starter(d.id); page = 'inputs'; var prev = last; load(m); undo = [prev]; $('page').scrollTop = 0; },
    save: save, open: openFile,
    excel: function () { saveAs(name() + '_emergy_tables.xlsx', 'xlsx', function () { return new Blob([XP.workbook(model)], { type: TYPES.xlsx.mime }); }); },
    help: function () {
      modal('How to use', '<h3>Steps</h3><ol><li>Start from the Ellis House or a blank building (<b>New</b>).</li><li>Fill in <b>Inputs</b>, <b>Energy</b> and <b>Construction</b>. Yellow fields are blank and count as zero.</li><li>Read the results in <b>Summary tables</b>. Click a row to see how it was calculated.</li><li><b>Export to Excel</b> gives both tables with formulas, the numbered notes and the UEVs.</li></ol>' +
        '<h3>Different buildings</h3><p>Untick an input the building does not have. <b>Edit</b> opens its calculation, where you can rename it, change the formula, enter the amount directly, or divide it among sections. Sections can be renamed and added at the end of the Inputs page.</p>' +
        '<h3>The two tables</h3><p>Both are added up from the same inputs, so their totals agree. Anything not placed in a section appears under "Not assigned" in the second table.</p><h3>Files</h3><p>Work is kept in this browser. <b>Save</b> makes an <code>.accounting.json</code> file to hand in or open on another computer.</p>');
    }
  };
  document.addEventListener('click', function (ev) { var b = ev.target.closest('[data-act]'); if (ev.target === $('modal')) return close(); if (!b || b.tagName === 'SELECT' || !ACT[b.dataset.act]) return; ACT[b.dataset.act](b.dataset); });
  document.addEventListener('keydown', function (ev) {
    var c = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
    if (!$('modal').hidden) {
      if (k === 'escape') return close();
      if (k === 'tab') { var f = $('modal').querySelectorAll('button, input, [tabindex="0"]'), a = f[0], z = f[f.length - 1]; if (ev.shiftKey && document.activeElement === a) { z.focus(); ev.preventDefault(); } else if (!ev.shiftKey && document.activeElement === z) { a.focus(); ev.preventDefault(); } }
    }
    if (k === 'enter' && ev.target.matches('tr[data-act]')) return ACT[ev.target.dataset.act](ev.target.dataset);
    if (c && k === 's') { ev.preventDefault(); if (document.activeElement) document.activeElement.blur(); save(); }
    else if (c && /^(z|y)$/.test(k) && !/^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) { ev.preventDefault(); if (k === 'y' || ev.shiftKey) ACT.redo(); else ACT.undo(); }
  });

  /* ------------------------------------------------------------ files */
  var TYPES = { json: { mime: 'application/json', d: 'Emergy accounting', x: '.json' }, xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', d: 'Excel workbook', x: '.xlsx' } };
  function picker(t) { var a = {}; a[TYPES[t].mime] = [TYPES[t].x]; return [{ description: TYPES[t].d, accept: a }]; }
  function name() { return model.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'building'; }
  function download(n, b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = n; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); toast('Downloaded ' + n); return null; }
  function write(h, b) { return h.createWritable().then(function (w) { return w.write(b).then(function () { return w.close(); }); }).then(function () { toast('Saved ' + h.name); return h; }); }
  function saveAs(n, t, make) {
    if (!window.showSaveFilePicker) return Promise.resolve(download(n, make()));
    return window.showSaveFilePicker({ id: 'emergy', suggestedName: n, types: picker(t) }).then(function (h) { return write(h, make()); }).catch(function (e) { return e.name === 'AbortError' ? null : download(n, make()); });
  }
  function blob() { return new Blob([JSON.stringify(E.stamp(model), null, 1)], { type: 'application/json' }); }
  function save() {
    if (handle) return write(handle, blob()).catch(function (e) { toast('Could not save: ' + e.message); });
    return saveAs(name() + '.accounting.json', 'json', blob).then(function (h) { handle = h; });
  }
  function read(file, h) { return file.text().then(function (t) { load(check1(JSON.parse(t)), h); }).catch(function (e) { modal('Could not open this file', '<p>' + esc(e instanceof SyntaxError ? 'It is not a JSON file.' : e.message) + '</p>'); }); }
  function openFile() {
    if (!window.showOpenFilePicker) return $('file').click();
    window.showOpenFilePicker({ id: 'emergy', types: picker('json') }).then(function (h) { return h[0].getFile().then(function (f) { return read(f, h[0]); }); }).catch(function (e) { if (e.name !== 'AbortError') $('file').click(); });
  }
  $('file').onchange = function () { if (this.files[0]) read(this.files[0]); this.value = ''; };

  /* ------------------------------------------------------------ start */
  $('lives').innerHTML = M.LIFE.map(function (r) { return '<option value="' + r[1] + '" label="' + esc(r[0]) + '">'; }).join('');
  var saved = null; try { saved = check1(JSON.parse(localStorage.getItem(KEY))); } catch (e) { saved = null; }
  load(saved || M.ellis());
})();
