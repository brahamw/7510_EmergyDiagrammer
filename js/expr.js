/*
 * Emergy Diagrammer - small, safe expression language for pathway equations.
 * Copyright (c) 2026 William W. Braham. MIT License.
 *
 * Syntax:  numbers (1.5, 3.6E12), names (A, B, k, Q1, T_min), + - * / ^,
 *          comparisons < <= > >= == !=, and && or ||, not !, parentheses,
 *          functions min, max, exp, ln, log10, sqrt, abs, pow, if(cond, a, b).
 * No JavaScript is ever evaluated, so diagrams shared between students are safe.
 */
(function (root) {
  'use strict';

  var FUNCS = {
    min: { n: [1, 99], f: function (a) { return Math.min.apply(null, a); } },
    max: { n: [1, 99], f: function (a) { return Math.max.apply(null, a); } },
    exp: { n: [1, 1], f: function (a) { return Math.exp(a[0]); } },
    ln: { n: [1, 1], f: function (a) { return Math.log(a[0]); } },
    log: { n: [1, 1], f: function (a) { return Math.log(a[0]); } },
    log10: { n: [1, 1], f: function (a) { return Math.log10(a[0]); } },
    sqrt: { n: [1, 1], f: function (a) { return Math.sqrt(a[0]); } },
    abs: { n: [1, 1], f: function (a) { return Math.abs(a[0]); } },
    pow: { n: [2, 2], f: function (a) { return Math.pow(a[0], a[1]); } },
    if: { n: [3, 3], f: null } // evaluated lazily
  };
  var CONSTS = { pi: Math.PI };

  function ExprError(msg, pos) { this.message = msg; this.pos = pos; }
  ExprError.prototype = Object.create(Error.prototype);
  ExprError.prototype.name = 'ExprError';

  function tokenize(src) {
    var toks = [], i = 0, s = String(src);
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      var m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
      if (m) { toks.push({ t: 'num', v: parseFloat(m[0]), p: i }); i += m[0].length; continue; }
      m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
      if (m) { toks.push({ t: 'id', v: m[0], p: i }); i += m[0].length; continue; }
      var two = s.substr(i, 2);
      if (['<=', '>=', '==', '!=', '&&', '||', '**'].indexOf(two) >= 0) { toks.push({ t: 'op', v: two === '**' ? '^' : two, p: i }); i += 2; continue; }
      if ('+-*/^()<>!,·×'.indexOf(c) >= 0) {
        toks.push({ t: 'op', v: (c === '·' || c === '×') ? '*' : c, p: i }); i++; continue;
      }
      if (c === '=') throw new ExprError('Use == to compare (an equation is written without "J =")', i);
      throw new ExprError('Unexpected character "' + c + '"', i);
    }
    toks.push({ t: 'end', p: s.length });
    return toks;
  }

  /** Parse source text into an AST. Throws ExprError. */
  function parse(src) {
    if (src == null || !String(src).trim()) throw new ExprError('Empty equation', 0);
    var toks = tokenize(src), k = 0;
    function peek() { return toks[k]; }
    function isOp(v) { return toks[k].t === 'op' && toks[k].v === v; }
    function expect(v) {
      if (!isOp(v)) throw new ExprError('Expected "' + v + '"', toks[k].p);
      k++;
    }
    function or() {
      var a = and();
      while (isOp('||') || (peek().t === 'id' && peek().v === 'or')) { k++; a = { op: '||', a: a, b: and() }; }
      return a;
    }
    function and() {
      var a = cmp();
      while (isOp('&&') || (peek().t === 'id' && peek().v === 'and')) { k++; a = { op: '&&', a: a, b: cmp() }; }
      return a;
    }
    function cmp() {
      var a = add();
      var t = peek();
      if (t.t === 'op' && ['<', '<=', '>', '>=', '==', '!='].indexOf(t.v) >= 0) { k++; return { op: t.v, a: a, b: add() }; }
      return a;
    }
    function add() {
      var a = mul();
      while (isOp('+') || isOp('-')) { var o = toks[k++].v; a = { op: o, a: a, b: mul() }; }
      return a;
    }
    function mul() {
      var a = unary();
      while (isOp('*') || isOp('/')) { var o = toks[k++].v; a = { op: o, a: a, b: unary() }; }
      // implicit multiplication such as "2A", "k(A+B)" or "(A)(B)"
      while (peek().t === 'id' && peek().v !== 'and' && peek().v !== 'or' || isOp('(') || peek().t === 'num') {
        a = { op: '*', a: a, b: unary() };
      }
      return a;
    }
    function unary() {
      if (isOp('-')) { k++; return { op: 'neg', a: unary() }; }
      if (isOp('+')) { k++; return unary(); }
      if (isOp('!') || (peek().t === 'id' && peek().v === 'not')) { k++; return { op: '!', a: unary() }; }
      return power();
    }
    function power() {
      var a = primary();
      if (isOp('^')) { k++; return { op: '^', a: a, b: unary() }; }
      return a;
    }
    function primary() {
      var t = peek();
      if (t.t === 'num') { k++; return { num: t.v }; }
      if (t.t === 'id') {
        k++;
        if (isOp('(') && FUNCS[t.v.toLowerCase()]) {
          k++;
          var args = [];
          if (!isOp(')')) { args.push(or()); while (isOp(',')) { k++; args.push(or()); } }
          expect(')');
          var fd = FUNCS[t.v.toLowerCase()];
          if (args.length < fd.n[0] || args.length > fd.n[1]) throw new ExprError(t.v + '() takes ' + (fd.n[0] === fd.n[1] ? fd.n[0] : fd.n[0] + ' or more') + ' value' + (fd.n[1] > 1 ? 's' : ''), t.p);
          return { fn: t.v.toLowerCase(), args: args };
        }
        return { id: t.v, p: t.p };
      }
      if (isOp('(')) { k++; var e = or(); expect(')'); return e; }
      if (t.t === 'end') throw new ExprError('The equation ends too early', t.p);
      throw new ExprError('Unexpected "' + t.v + '"', t.p);
    }
    var ast = or();
    if (peek().t !== 'end') throw new ExprError('Unexpected "' + peek().v + '"', peek().p);
    return ast;
  }

  /** Names used by an AST. */
  function names(ast, out) {
    out = out || [];
    if (!ast) return out;
    if (ast.id) { if (out.indexOf(ast.id) < 0) out.push(ast.id); }
    if (ast.a) names(ast.a, out);
    if (ast.b) names(ast.b, out);
    if (ast.args) ast.args.forEach(function (x) { names(x, out); });
    return out;
  }

  /**
   * Evaluate an AST. lookup(name) returns a number, or undefined if unknown.
   * Throws ExprError for unknown names; a NaN value propagates.
   */
  function evaluate(ast, lookup) {
    function ev(n) {
      if (n.num !== undefined) return n.num;
      if (n.id !== undefined) {
        var v = lookup(n.id);
        if (v === undefined) {
          if (Object.prototype.hasOwnProperty.call(CONSTS, n.id)) return CONSTS[n.id];
          throw new ExprError('Unknown name "' + n.id + '"' + suggest(n.id, lookup), n.p);
        }
        return v;
      }
      if (n.fn) {
        if (n.fn === 'if') return ev(n.args[0]) ? ev(n.args[1]) : ev(n.args[2]);
        return FUNCS[n.fn].f(n.args.map(ev));
      }
      switch (n.op) {
        case 'neg': return -ev(n.a);
        case '!': return ev(n.a) ? 0 : 1;
        case '+': return ev(n.a) + ev(n.b);
        case '-': return ev(n.a) - ev(n.b);
        case '*': return ev(n.a) * ev(n.b);
        case '/': return ev(n.a) / ev(n.b);
        case '^': return Math.pow(ev(n.a), ev(n.b));
        case '<': return ev(n.a) < ev(n.b) ? 1 : 0;
        case '<=': return ev(n.a) <= ev(n.b) ? 1 : 0;
        case '>': return ev(n.a) > ev(n.b) ? 1 : 0;
        case '>=': return ev(n.a) >= ev(n.b) ? 1 : 0;
        case '==': return ev(n.a) === ev(n.b) ? 1 : 0;
        case '!=': return ev(n.a) !== ev(n.b) ? 1 : 0;
        case '&&': return (ev(n.a) && ev(n.b)) ? 1 : 0;
        case '||': return (ev(n.a) || ev(n.b)) ? 1 : 0;
      }
      throw new ExprError('Bad expression', 0);
    }
    return ev(ast);
  }

  /* "kAB" → did you mean k*A*B ? */
  function suggest(name, lookup) {
    var parts = [], rest = name;
    while (rest.length) {
      var found = null;
      for (var L = rest.length; L > 0; L--) {
        var cand = rest.slice(0, L);
        if (lookup(cand) !== undefined) { found = cand; break; }
      }
      if (!found) return '';
      parts.push(found); rest = rest.slice(found.length);
    }
    return parts.length > 1 ? ' – did you mean ' + parts.join('*') + '?' : '';
  }

  /**
   * Parse a parameter list such as "k = 0.002; T = 50" (one per line or separated by ;).
   * Values may be expressions using earlier parameters and the outer lookup.
   * Returns {values: {name: number}, errors: [text]}.
   */
  function parseParams(text, outerLookup) {
    var values = {}, errors = [];
    String(text || '').split(/[;\n]+/).forEach(function (line) {
      line = line.replace(/#.*$/, '').trim();
      if (!line) return;
      var m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(line);
      if (!m) { errors.push('Write constants as name = value: "' + line + '"'); return; }
      try {
        var v = evaluate(parse(m[2]), function (n) {
          if (Object.prototype.hasOwnProperty.call(values, n)) return values[n];
          return outerLookup ? outerLookup(n) : undefined;
        });
        values[m[1]] = v;
      } catch (e) { errors.push(m[1] + ': ' + e.message); }
    });
    return { values: values, errors: errors };
  }

  /** Pretty text for showing an equation on the diagram: k*A*B → k·A·B */
  function pretty(src) {
    return String(src || '').replace(/\s*\*\s*/g, '·').replace(/\s*\/\s*/g, '/').replace(/\s*([+\-<>]=?|==|!=)\s*/g, ' $1 ').replace(/\s+/g, ' ').trim();
  }

  var api = { parse: parse, evaluate: evaluate, names: names, parseParams: parseParams, pretty: pretty, ExprError: ExprError, FUNCS: FUNCS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EmergyExpr = api;
})(typeof window !== 'undefined' ? window : this);
