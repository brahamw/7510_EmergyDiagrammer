/*
 * Emergy Diagrammer - writes a small .xlsx workbook without any library.
 * Copyright (c) 2027 William W. Braham. MIT License.
 *
 * xlsx.build([{ name, widths: [..], rows: [[cell, ...], ...] }]) returns a Uint8Array.
 * cell: null, text, number, or { v: value, f: 'formula without =', s: 'style name' }.
 */
(function (root) {
  'use strict';
  /* styles: [number format, bold, border, wrap/centre] ; order gives the style index */
  var NAMES = ['text', 'bold', 'head', 'sci', 'int', 'intTotal', 'yr', 'pct', 'num', 'group', 'right'];
  var XFS = [[0, 0, 0], [0, 1, 0], [0, 0, 1, 1], [164, 0, 0], [3, 0, 0], [3, 1, 2], [165, 0, 0], [166, 0, 0], [167, 0, 0], [0, 1, 2], [0, 1, 0, 2]];

  function esc(s) { return String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function col(i) { var s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }

  function sheet(sh) {
    var out = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>' +
      sh.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>';
    sh.rows.forEach(function (r, i) {
      out += '<row r="' + (i + 1) + '">';
      (r || []).forEach(function (c, j) {
        if (c == null) return;
        if (typeof c !== 'object') c = { v: c };
        var at = ' r="' + col(j) + (i + 1) + '" s="' + Math.max(0, NAMES.indexOf(c.s || 'text')) + '"', isNum = typeof c.v === 'number' && isFinite(c.v);
        if (c.f) out += '<c' + at + '><f>' + esc(c.f) + '</f>' + (isNum ? '<v>' + c.v + '</v>' : '') + '</c>';
        else if (isNum) out += '<c' + at + '><v>' + c.v + '</v></c>';
        else if (c.v == null || c.v === '') out += '<c' + at + '/>';
        else out += '<c' + at + ' t="inlineStr"><is><t xml:space="preserve">' + esc(c.v) + '</t></is></c>';
      });
      out += '</row>';
    });
    return out + '</sheetData><pageSetup orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }

  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="4"><numFmt numFmtId="164" formatCode="0.00E+00"/><numFmt numFmtId="165" formatCode="0.0&quot; yr&quot;"/><numFmt numFmtId="166" formatCode="0.0%"/><numFmt numFmtId="167" formatCode="#,##0.###"/></numFmts>' +
    '<fonts count="2"><font><sz val="10"/><name val="Arial Narrow"/></font><font><b/><sz val="10"/><name val="Arial Narrow"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="medium"/><bottom style="medium"/><diagonal/></border><border><left/><right/><top/><bottom style="thin"/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + XFS.length + '">' +
    XFS.map(function (x) { return '<xf numFmtId="' + x[0] + '" fontId="' + x[1] + '" fillId="0" borderId="' + x[2] + '" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"' + (x[3] === 1 ? ' applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>' : x[3] === 2 ? ' applyAlignment="1"><alignment horizontal="right"/></xf>' : '/>'); }).join('') +
    '</cellXfs></styleSheet>';

  var TABLE = (function () { var t = [], n, c, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  function zip(files) { // stored, not compressed
    var te = new TextEncoder(), parts = [], dir = [], at = 0;
    function le(n, bytes) { var a = []; for (var i = 0; i < bytes; i++) a.push(Math.floor(n / Math.pow(256, i)) & 255); return a; }
    files.forEach(function (f) {
      var name = te.encode(f[0]), data = te.encode(f[1]);
      var h = [].concat(le(20, 2), le(0x800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc(data), 4), le(data.length, 4), le(data.length, 4), le(name.length, 2), le(0, 2));
      var local = [].concat(le(0x04034b50, 4), h);
      parts.push(local, name, data);
      dir.push([].concat(le(0x02014b50, 4), le(20, 2), h, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(at, 4)), name);
      at += local.length + name.length + data.length;
    });
    var size = dir.reduce(function (s, p) { return s + p.length; }, 0);
    var end = [].concat(le(0x06054b50, 4), le(0, 4), le(files.length, 2), le(files.length, 2), le(size, 4), le(at, 4), le(0, 2));
    var all = parts.concat(dir, [end]), out = new Uint8Array(at + size + end.length), p = 0;
    all.forEach(function (a) { out.set(a, p); p += a.length; });
    return out;
  }

  function build(sheets) {
    var R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', PK = 'http://schemas.openxmlformats.org/package/2006/';
    return zip([
      ['[Content_Types].xml', H + '<Types xmlns="' + PK + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>'],
      ['_rels/.rels', H + '<Relationships xmlns="' + PK + 'relationships"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', H + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + R + '"><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>'],
      ['xl/_rels/workbook.xml.rels', H + '<Relationships xmlns="' + PK + 'relationships">' + sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + R + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + R + '/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', STYLES]
    ].concat(sheets.map(function (s, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', sheet(s)]; })));
  }

  var api = { build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.XlsxMin = api;
})(typeof window !== 'undefined' ? window : this);
