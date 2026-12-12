// A small interpreter for HScript, the Haxe-like scripting language that Codename Engine mods use.
// It parses the mod's .hx files into a syntax tree and runs them against JavaScript objects.
'use strict';

const HScript = (() => {
  // ------------------------------------------------------------ tokenizer
  const PUNCT = ['>>>=', '...', '<<=', '>>=', '>>>', '??=', '===', '!==', '=>', '->', '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '??', '?.',
    '+', '-', '*', '/', '%', '=', '<', '>', '!', '~', '&', '|', '^', '?', ':', '.', ',', ';', '(', ')', '[', ']', '{', '}', '@', '#'];
  const KEYWORDS = new Set(['var', 'final', 'function', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'return', 'break', 'continue', 'new', 'true', 'false', 'null', 'this',
    'try', 'catch', 'throw', 'import', 'static', 'public', 'private', 'override', 'inline', 'cast', 'untyped', 'class', 'extends', 'implements', 'in', 'is', 'package', 'using', 'dynamic', 'macro', 'abstract', 'typedef', 'enum', 'interface']);

  function tokenize(src) {
    const toks = []; let i = 0, line = 1;
    const n = src.length;
    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r' || c === '﻿') { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } i += 2; continue; }
      // Preprocessor lines (#if, #else, #end...) are skipped; both branches run, which is fine for these mods.
      if (c === '#' && /[a-z]/.test(src[i + 1] || '')) { const m = /^#(if|elseif|else|end|error)\b[^\n]*/.exec(src.slice(i, i + 200)); if (m) { i += m[0].length; continue; } }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || '') && src[i - 1] !== '.')) {
        let m = /^0x[0-9a-fA-F_]+/.exec(src.slice(i, i + 40));
        if (m) { toks.push({ t: 'num', v: Number(m[0].replace(/_/g, '')), line }); i += m[0].length; continue; }
        m = /^(\d[\d_]*)?(\.\d+(?!\.))?([eE][+-]?\d+)?/.exec(src.slice(i, i + 60));
        let s = m[0];
        if (!s) { s = c; }
        // "1." followed by non-digit and not ".." -> float like 1.
        if (src[i + s.length] === '.' && src[i + s.length + 1] !== '.' && !/[a-zA-Z_]/.test(src[i + s.length + 1] || '')) s += '.';
        toks.push({ t: 'num', v: parseFloat(s.replace(/_/g, '')), line }); i += s.length; continue;
      }
      if (/[A-Za-z_$]/.test(c)) {
        let j = i + 1; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
        const w = src.slice(i, j);
        toks.push({ t: KEYWORDS.has(w) ? 'kw' : 'id', v: w, line }); i = j; continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1, s = '';
        while (j < n && src[j] !== c) {
          if (src[j] === '\\') {
            const e = src[j + 1]; j += 2;
            if (e === 'n') s += '\n'; else if (e === 't') s += '\t'; else if (e === 'r') s += '\r'; else if (e === '0') s += '\0';
            else if (e === 'u') { const h = /^\{?([0-9a-fA-F]+)\}?/.exec(src.slice(j, j + 8)); s += String.fromCodePoint(parseInt(h[1], 16)); j += h[0].length; }
            else if (e === 'x') { s += String.fromCharCode(parseInt(src.slice(j, j + 2), 16)); j += 2; }
            else s += e;
          } else { if (src[j] === '\n') line++; s += src[j++]; }
        }
        toks.push({ t: 'str', v: s, interp: c === "'", line }); i = j + 1; continue;
      }
      if (c === '~' && src[i + 1] === '/') { // regex literal ~/.../flags
        let j = i + 2, s = ''; while (j < n && src[j] !== '/') { if (src[j] === '\\') { s += src[j] + src[j + 1]; j += 2; } else s += src[j++]; }
        j++; let f = ''; while (/[gimsu]/.test(src[j] || '')) f += src[j++];
        toks.push({ t: 'regex', v: s, f, line }); i = j; continue;
      }
      const p = PUNCT.find((q) => src.startsWith(q, i));
      if (!p) { i++; continue; }
      toks.push({ t: 'p', v: p, line }); i += p.length;
    }
    toks.push({ t: 'eof', v: '<eof>', line });
    return toks;
  }

  // ------------------------------------------------------------ parser
  const BIN = [ // lowest to highest precedence
    ['??'], ['||'], ['&&'], ['...'], ['==', '!=', '<', '>', '<=', '>=', 'is'], ['|', '^', '&'], ['<<', '>>', '>>>'], ['+', '-'], ['*', '/', '%'],
  ];
  const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=', '??=']);

  function parse(src, file) {
    const T = tokenize(src); let p = 0;
    const peek = (o = 0) => T[p + o];
    const is = (v, o = 0) => { const t = T[p + o]; return (t.t === 'p' || t.t === 'kw') && t.v === v; };
    const next = () => T[p++];
    const fail = (msg) => { const t = peek(); throw new Error(`${file || 'script'}:${t.line}: ${msg} (near "${t.v}")`); };
    const eat = (v) => { if (is(v)) { p++; return true; } return false; };
    const expect = (v) => { if (!eat(v)) fail(`expected "${v}"`); };
    const ident = () => { const t = next(); if (t.t !== 'id' && t.t !== 'kw') { p--; fail('expected a name'); } return t.v; };

    // Type annotations are skipped: Int, Array<Map<String, Int>>, Float->Void, {a:Int}
    function skipType() {
      if (eat('(')) { let d = 1; while (d && peek().t !== 'eof') { if (is('(')) d++; else if (is(')')) d--; p++; } }
      else if (is('{')) { let d = 0; do { if (is('{')) d++; else if (is('}')) d--; p++; } while (d && peek().t !== 'eof'); }
      else {
        if (is('?')) p++;
        ident(); while (eat('.')) ident();
        if (is('<')) { let d = 0; do { if (is('<')) d++; else if (is('>')) d--; else if (is('>>')) d -= 2; else if (is('->')) { /* ok */ } p++; } while (d > 0 && peek().t !== 'eof'); }
      }
      if (eat('->')) skipType();
    }
    const maybeType = () => { if (eat(':')) skipType(); };

    function program() {
      const body = [];
      while (peek().t !== 'eof') { const s = statement(true); if (s) body.push(s); }
      return { k: 'block', body };
    }
    let realStatic = false;
    function modifiers() { let st = false; realStatic = false; while (peek().t === 'kw' && ['static', 'public', 'private', 'override', 'inline', 'dynamic', 'macro'].includes(peek().v)) { { const m = next().v; if (m === 'static') realStatic = true; if (m === 'static' || m === 'public') st = true; } } return st; }
    function block() {
      expect('{'); const body = [];
      while (!is('}')) { if (peek().t === 'eof') fail('missing "}"'); const s = statement(); if (s) body.push(s); }
      p++; return { k: 'block', body };
    }
    function statement(top) {
      while (is('@')) { p++; if (is(':')) p++; ident(); if (is('(')) { exprCall(); } } // metadata like @:privateAccess
      const isStatic = modifiers();
      const t = peek();
      if (t.t === 'p' && t.v === ';') { p++; return null; }
      if (t.t === 'kw') {
        switch (t.v) {
          case 'import': case 'using': case 'package': {
            p++; const parts = []; while (!is(';') && peek().t !== 'eof') { const x = next(); if (x.t === 'id' || x.t === 'kw') parts.push(x.v); else if (x.v === '*') parts.push('*'); }
            eat(';'); let alias = null; const ai = parts.indexOf('as'); if (ai > 0) { alias = parts[ai + 1]; parts.length = ai; }
            return t.v === 'import' ? { k: 'import', path: parts, alias } : null;
          }
          case 'class': case 'typedef': case 'enum': case 'interface': case 'abstract': return classDecl();
          case 'var': case 'final': {
            p++; const decls = [];
            do {
              const name = ident(); if (is('(')) { let d = 0; do { if (is('(')) d++; else if (is(')')) d--; p++; } while (d); } // property accessors
              let isMap = false; if (eat(':')) { const t = peek(); isMap = (t.t === 'id' && /^(Map|IntMap|StringMap|ObjectMap)$/.test(t.v)); skipType(); }
              let init = eat('=') ? expr() : null;
              if (isMap && init && init.k === 'arr' && init.items.length === 0) init = { k: 'map', items: [] }; // "var m:Map<..> = []" is an empty map
              decls.push({ name, init });
            } while (eat(','));
            eat(';'); return { k: 'var', decls, isStatic, realStatic };
          }
          case 'function': if (peek(1).t === 'id' || peek(1).t === 'kw') { p++; const name = ident(); const rs = realStatic; const fn = funcRest(name); eat(';'); return { k: 'fdecl', name, fn, isStatic, realStatic: rs }; } break;
          case 'if': { p++; expect('('); const c = expr(); expect(')'); const a = statement(); eat(';'); let b = null; if (eat('else')) b = statement(); return { k: 'if', c, a, b }; }
          case 'for': {
            p++; expect('(');
            const v = ident(); let kv = null; if (eat('=>')) kv = ident();
            expect('in'); const it = expr(); expect(')'); const body = statement();
            return kv ? { k: 'forkv', key: v, val: kv, it, body } : { k: 'for', v, it, body };
          }
          case 'switch': { p++; const sw = switchRest(); eat(';'); return sw; }
          case 'while': { p++; expect('('); const c = expr(); expect(')'); return { k: 'while', c, body: statement() }; }
          case 'do': { p++; const body = statement(); expect('while'); expect('('); const c = expr(); expect(')'); eat(';'); return { k: 'dowhile', c, body }; }
          case 'return': { p++; let v = null; if (!is(';') && !is('}')) v = expr(); eat(';'); return { k: 'return', v }; }
          case 'break': p++; eat(';'); return { k: 'break' };
          case 'continue': p++; eat(';'); return { k: 'continue' };
          case 'throw': { p++; const v = expr(); eat(';'); return { k: 'throw', v }; }
          case 'try': {
            p++; const body = statement(); const catches = [];
            while (eat('catch')) { expect('('); const name = ident(); maybeType(); expect(')'); catches.push({ name, body: statement() }); }
            return { k: 'try', body, catches };
          }
          default: break;
        }
      }
      if (is('{') && !looksLikeObject()) return block();
      const e = expr(); eat(';'); return { k: 'expr', e };
    }
    function switchRest() {
      const v = is('(') ? (p++, (() => { const e = expr(); expect(')'); return e; })()) : expr();
      expect('{'); const cases = [];
      while (!is('}')) {
        let vals = [], def = false;
        if (eat('default')) { def = true; expect(':'); }
        else {
          expect('case');
          do { vals.push(ternaryNoColon()); } while (eat(',') || eat('|'));
          if (eat('if')) { expect('('); expr(); expect(')'); } // guards are ignored
          expect(':');
        }
        const body = [];
        while (!is('case') && !is('default') && !is('}')) { if (peek().t === 'eof') fail('missing "}" in switch'); const st = statement(); if (st) body.push(st); }
        cases.push({ vals, def, body: { k: 'block', body } });
      }
      expect('}');
      return { k: 'switch', v, cases };
    }
    // A case value: an expression that stops before the ":".
    function ternaryNoColon() { return binary(0); }
    function classDecl() {
      const kind = next().v;
      if (kind !== 'class') { // typedef / enum / interface / abstract: skip
        while (!is('{') && !is(';') && peek().t !== 'eof') p++;
        if (is('{')) { let d = 0; do { if (is('{')) d++; else if (is('}')) d--; p++; } while (d && peek().t !== 'eof'); } else eat(';');
        return null;
      }
      const name = ident();
      if (is('<')) { let d = 0; do { if (is('<')) d++; else if (is('>')) d--; p++; } while (d); }
      let ext = null;
      while (!is('{') && peek().t !== 'eof') { const x = next(); if (x.v === 'extends') ext = ident(); }
      expect('{'); const members = [];
      while (!is('}')) {
        if (peek().t === 'eof') fail('missing "}"');
        const m = statement();
        if (m && (m.k === 'var' || m.k === 'fdecl')) members.push(m);
      }
      p++;
      return { k: 'class', name, ext, members };
    }
    function funcRest(name) {
      if (is('<')) skipType && (function () { let d = 0; do { if (is('<')) d++; else if (is('>')) d--; p++; } while (d); })();
      expect('('); const params = [];
      while (!is(')')) {
        const opt = eat('?'); const pn = ident(); maybeType(); const def = eat('=') ? expr() : null;
        params.push({ name: pn, def, opt }); if (!eat(',')) break;
      }
      expect(')'); maybeType();
      // "function f() for (...) {...}" is a loop body, not an array comprehension.
      const body = is('{') ? block() : (is('for') || is('while') || is('do')) ? { k: 'block', body: [statement()] } : { k: 'return', v: expr() };
      return { k: 'fn', name, params, body };
    }
    function looksLikeObject() {
      // "{}" or "{ name: " or "{ 'name': " is an object literal
      if (!is('{')) return false;
      const a = peek(1), b = peek(2);
      if (a.t === 'p' && a.v === '}') return true;
      return (a.t === 'id' || a.t === 'str' || a.t === 'kw') && b.t === 'p' && b.v === ':';
    }

    function expr() { return assign(); }
    function assign() {
      const left = ternary();
      if (peek().t === 'p' && ASSIGN.has(peek().v)) { const op = next().v; const right = assign(); return { k: 'assign', op, l: left, r: right }; }
      return left;
    }
    function ternary() {
      const c = binary(0);
      if (eat('?')) { const a = expr(); expect(':'); const b = expr(); return { k: 'tern', c, a, b }; }
      return c;
    }
    function binary(level) {
      if (level >= BIN.length) return unary();
      let l = binary(level + 1);
      for (;;) {
        const t = peek();
        if ((t.t === 'p' || t.t === 'kw') && BIN[level].includes(t.v)) {
          p++;
          if (t.v === 'is') { const ty = []; ty.push(ident()); while (eat('.')) ty.push(ident()); l = { k: 'is', e: l, type: ty.join('.') }; continue; }
          const r = binary(level + 1); l = { k: 'bin', op: t.v, l, r };
        } else break;
      }
      return l;
    }
    function unary() {
      const t = peek();
      if (t.t === 'p' && ['-', '!', '~', '++', '--'].includes(t.v)) { p++; const e = unary(); return t.v === '++' || t.v === '--' ? { k: 'preinc', op: t.v, e } : { k: 'unop', op: t.v, e }; }
      if (t.t === 'kw' && t.v === 'cast') {
        p++; if (eat('(')) { const e = expr(); if (eat(',')) skipType(); expect(')'); return postfix(e); }
        return unary();
      }
      if (t.t === 'kw' && t.v === 'untyped') { p++; return unary(); }
      return postfix(primary());
    }
    function exprCall() { expect('('); const args = []; while (!is(')')) { args.push(expr()); if (!eat(',')) break; } expect(')'); return args; }
    function postfix(e) {
      for (;;) {
        if (is('.') || is('?.')) { const safe = next().v === '?.'; const name = ident(); e = { k: 'field', o: e, name, safe }; }
        else if (is('(')) { e = { k: 'call', f: e, args: exprCall() }; }
        else if (is('[')) { p++; const i = expr(); expect(']'); e = { k: 'index', o: e, i }; }
        else if (is('++') || is('--')) { e = { k: 'postinc', op: next().v, e }; }
        else if (is('->')) { // single-arg arrow: a -> expr
          if (e.k !== 'id') break; p++; const body = { k: 'return', v: expr() }; e = { k: 'fn', params: [{ name: e.name }], body };
        }
        else break;
      }
      return e;
    }
    function primary() {
      const t = next();
      switch (t.t) {
        case 'num': return { k: 'lit', v: t.v };
        case 'str': return t.interp && t.v.includes('$') ? interpString(t.v) : { k: 'lit', v: t.v };
        case 'regex': return { k: 'lit', v: new RegExp(t.v, t.f) };
        case 'id': return { k: 'id', name: t.v };
        case 'kw':
          switch (t.v) {
            case 'true': return { k: 'lit', v: true };
            case 'false': return { k: 'lit', v: false };
            case 'null': return { k: 'lit', v: null };
            case 'this': return { k: 'this' };
            case 'new': {
              const path = [ident()]; while (eat('.')) path.push(ident());
              if (is('<')) { let d = 0; do { if (is('<')) d++; else if (is('>')) d--; else if (is('>>')) d -= 2; p++; } while (d > 0); }
              return { k: 'new', path, args: is('(') ? exprCall() : [] };
            }
            case 'function': return funcRest(peek().t === 'id' ? next().v : null);
            case 'switch': return switchRest();
            case 'if': { expect('('); const c = expr(); expect(')'); const a2 = statement(); let b2 = null; if (eat('else')) b2 = statement(); return { k: 'if', c, a: a2, b: b2 }; }
            case 'for': { p--; return { k: 'comp', s: statement() }; }
            case 'var': case 'final': { p--; return statement(); }
            default: return { k: 'id', name: t.v };
          }
        case 'p':
          if (t.v === '(') {
            // Arrow function: (a, b) -> expr   or   () -> expr
            const save = p; let d = 1, q = p; while (d && T[q].t !== 'eof') { if (T[q].v === '(' && T[q].t === 'p') d++; else if (T[q].v === ')' && T[q].t === 'p') d--; q++; }
            if (T[q] && T[q].t === 'p' && T[q].v === '->') {
              const params = []; while (!is(')')) { eat('?'); params.push({ name: ident() }); maybeType(); if (!eat(',')) break; }
              expect(')'); expect('->'); const body = is('{') ? block() : { k: 'return', v: expr() };
              return { k: 'fn', params, body };
            }
            p = save; const e = expr(); if (eat(':')) skipType(); expect(')'); return { k: 'paren', e };
          }
          if (t.v === '[') {
            const items = []; let isMap = false;
            while (!is(']')) {
              if (is('for') || is('while')) { const s = statement(); items.push({ comp: s }); break; } // array comprehension
              const a = expr(); if (eat('=>')) { isMap = true; items.push({ key: a, val: expr() }); } else items.push(a);
              if (!eat(',')) break;
            }
            expect(']');
            if (items.length === 1 && items[0] && items[0].comp) return { k: 'comp', s: items[0].comp };
            return isMap ? { k: 'map', items } : { k: 'arr', items };
          }
          if (t.v === '{') {
            p--; if (looksLikeObject()) {
              p++; const fields = [];
              while (!is('}')) { const kt = next(); const key = kt.v; expect(':'); fields.push({ key, v: expr() }); if (!eat(',')) break; }
              expect('}'); return { k: 'obj', fields };
            }
            return block();
          }
          if (t.v === '@') { if (is(':')) p++; ident(); if (is('(')) exprCall(); return primary(); }
          break;
        default: break;
      }
      p--; fail('unexpected');
    }
    function interpString(s) {
      // 'Hello $name and ${a + b}'
      const parts = []; let i = 0, buf = '';
      while (i < s.length) {
        if (s[i] === '$' && s[i + 1] === '$') { buf += '$'; i += 2; continue; }
        if (s[i] === '$' && s[i + 1] === '{') {
          let d = 1, j = i + 2; while (j < s.length && d) { if (s[j] === '{') d++; else if (s[j] === '}') d--; j++; }
          if (buf) parts.push({ k: 'lit', v: buf }); buf = '';
          parts.push(parse(s.slice(i + 2, j - 1), file).body[0].e); i = j; continue;
        }
        if (s[i] === '$' && /[A-Za-z_]/.test(s[i + 1] || '')) {
          let j = i + 1; while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++;
          if (buf) parts.push({ k: 'lit', v: buf }); buf = '';
          parts.push({ k: 'id', name: s.slice(i + 1, j) }); i = j; continue;
        }
        buf += s[i++];
      }
      if (buf) parts.push({ k: 'lit', v: buf });
      return { k: 'interp', parts };
    }
    return program();
  }

  // ------------------------------------------------------------ runtime
  const BREAK = { brk: 1 }, CONTINUE = { cont: 1 };
  class Return { constructor(v) { this.v = v; } }

  class Scope {
    constructor(parent, vars) { this.parent = parent; this.vars = vars || new Map(); }
    find(name) { let s = this; while (s) { if (s.vars.has(name)) return s; s = s.parent; } return null; }
  }

  // Haxe methods that JavaScript arrays, strings and maps don't have.
  const ARRAY_EXTRA = {
    remove(a, v) { const i = a.indexOf(v); if (i < 0) return false; a.splice(i, 1); return true; },
    contains(a, v) { return a.includes(v); },
    insert(a, i, v) { a.splice(i, 0, v); },
    copy(a) { return a.slice(); },
    iterator(a) { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; },
    resize(a, n) { a.length = n; },
  };
  const STRING_EXTRA = {
    substr(s, a, b) { return b == null ? s.substr(a) : s.substr(a, b); },
    charCodeAt(s, i) { const c = s.charCodeAt(i); return isNaN(c) ? null : c; },
  };
  const MAP_EXTRA = {
    exists(m, k) { return m.has(k); }, remove(m, k) { return m.delete(k); }, keys(m) { return [...m.keys()]; },
    iterator(m) { return [...m.values()]; }, keyValueIterator(m) { return [...m.entries()]; }, copy(m) { return new Map(m); },
    get(m, k) { return m.has(k) ? m.get(k) : null; },
  };

  function getField(o, name, safe) {
    if (o == null) { if (safe) return null; throw new Error(`can't read "${name}" of null`); }
    if (typeof o === 'string') {
      if (name === 'length') return o.length;
      if (STRING_EXTRA[name]) return (...a) => STRING_EXTRA[name](o, ...a);
      const f = o[name]; return typeof f === 'function' ? f.bind(o) : f;
    }
    if (Array.isArray(o)) {
      if (name in ARRAY_EXTRA) return (...a) => ARRAY_EXTRA[name](o, ...a);
      if (name === 'members') return o;
    }
    if (o instanceof Map) {
      if (name in MAP_EXTRA) return (...a) => MAP_EXTRA[name](o, ...a);
      if (name === 'set') return (k, v) => { o.set(k, v); };
    }
    if (o.__get) { const v = o.__get(name); if (v !== undefined) return v; }
    let v = o[name];
    if (v === undefined && o.__fallback) return o.__fallback(name);
    if (typeof v === 'function' && !v.__hs && !o.__noBind) v = v.bind(o);
    return v === undefined ? null : v;
  }
  function setField(o, name, v) {
    if (o == null) throw new Error(`can't set "${name}" of null`);
    if (o.__set && o.__set(name, v)) return v;
    o[name] = v; return v;
  }
  function iter(v) {
    if (v == null) return [];
    if (Array.isArray(v)) return v.slice();
    if (v instanceof Map) return [...v.values()];
    if (v.__range) { const out = []; for (let i = v.a; i < v.b; i++) out.push(i); return out; }
    if (typeof v === 'string') return [...v];
    if (typeof v.hasNext === 'function') { const out = []; while (v.hasNext()) out.push(v.next()); return out; }
    if (typeof v.iterator === 'function') return iter(v.iterator());
    if (v.members) return v.members.slice();
    if (typeof v[Symbol.iterator] === 'function') return [...v];
    return [];
  }
  const truthy = (v) => !!v;

  function binop(op, a, b) {
    switch (op) {
      case '+': if (typeof a === 'string' || typeof b === 'string') return str(a) + str(b); return a + b;
      case '-': return a - b; case '*': return a * b; case '/': return a / b; case '%': return a % b;
      case '==': return a === b || (a == null && b == null) || (typeof a === 'number' && typeof b === 'number' && a === b);
      case '!=': return !binop('==', a, b);
      case '<': return a < b; case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b;
      case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
      case '<<': return a << b; case '>>': return a >> b; case '>>>': return a >>> b;
      case '...': return { __range: true, a, b };
      default: throw new Error('unknown operator ' + op);
    }
  }
  function str(v) {
    if (v == null) return 'null';
    if (Array.isArray(v)) return '[' + v.map(str).join(',') + ']';
    if (typeof v === 'number' && Number.isInteger(v)) return String(v);
    if (typeof v === 'object' && !(v.toString !== Object.prototype.toString)) {
      try { return '{' + Object.keys(v).map((k) => k + ': ' + str(v[k])).join(', ') + '}'; } catch (e) { return '[object]'; }
    }
    return String(v);
  }

  // A scope backed by an object's fields (class statics, or an instance's fields inside its methods).
  class ObjScope extends Scope {
    constructor(parent, obj) {
      super(parent);
      this.vars = { has: (k) => k === '__this' || (obj != null && Object.prototype.hasOwnProperty.call(obj, k)), get: (k) => (k === '__this' ? obj : obj[k]), set: (k, v) => { obj[k] = v; } };
    }
  }
  class Interp {
    constructor(globals, resolveClass) {
      this.globals = globals;       // Map shared lookups (game API)
      this.resolveClass = resolveClass;
      this.scope = new Scope(null, new Map()); // the script's own top-level variables
      this.thisObj = null;
      this.imports = new Map();
    }
    lookup(name, scope) {
      const s = scope.find(name); if (s) return s.vars.get(name);
      if (this.imports.has(name)) return this.imports.get(name);
      const g = this.globals(name);
      if (g !== undefined) return g;
      return undefined;
    }
    run(ast) { return this.exec(ast, this.scope, true); }
    call(name, args) {
      const f = this.scope.vars.get(name);
      if (typeof f !== 'function') return undefined;
      return f(...(args || []));
    }
    has(name) { return typeof this.scope.vars.get(name) === 'function'; }
    exec(s, sc, top) {
      switch (s.k) {
        case 'block': {
          const inner = top ? sc : new Scope(sc);
          // Hoist function declarations so they can be called before they appear.
          for (const x of s.body) if (x.k === 'fdecl') inner.vars.set(x.name, this.makeFn(x.fn, inner));
          for (const x of s.body) {
            if (x.k === 'fdecl') continue;
            const r = this.exec(x, inner);
            if (r !== undefined) return r;
          }
          return undefined;
        }
        case 'import': {
          const name = s.path[s.path.length - 1];
          if (name !== '*') { const c = this.resolveClass(s.path.join('.'), name); if (c !== undefined) this.imports.set(s.alias || name, c); }
          return undefined;
        }
        case 'var': for (const d of s.decls) sc.vars.set(d.name, d.init ? this.eval(d.init, sc) : null); return undefined;
        case 'fdecl': sc.vars.set(s.name, this.makeFn(s.fn, sc)); return undefined;
        case 'class': { const C = this.makeClass(s, sc); sc.vars.set(s.name, C); if (this.onClass) this.onClass(s.name, C); return undefined; }
        case 'expr': this.eval(s.e, sc); return undefined;
        case 'if': if (truthy(this.eval(s.c, sc))) return this.exec(s.a, sc); if (s.b) return this.exec(s.b, sc); return undefined;
        case 'for': {
          const list = iter(this.eval(s.it, sc));
          for (const v of list) {
            const inner = new Scope(sc); inner.vars.set(s.v, v);
            const r = this.exec(s.body, inner);
            if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r;
          }
          return undefined;
        }
        case 'forkv': {
          const m = this.eval(s.it, sc);
          const entries = m instanceof Map ? [...m.entries()] : Array.isArray(m) ? m.map((v, i) => [i, v]) : Object.entries(m || {});
          for (const [k, v] of entries) {
            const inner = new Scope(sc); inner.vars.set(s.key, k); inner.vars.set(s.val, v);
            const r = this.exec(s.body, inner);
            if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r;
          }
          return undefined;
        }
        case 'while': {
          let guard = 0;
          while (truthy(this.eval(s.c, sc))) {
            if (++guard > 1e6) throw new Error('loop ran too long');
            const r = this.exec(s.body, sc); if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r;
          }
          return undefined;
        }
        case 'dowhile': {
          let guard = 0;
          do {
            if (++guard > 1e6) throw new Error('loop ran too long');
            const r = this.exec(s.body, sc); if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r;
          } while (truthy(this.eval(s.c, sc)));
          return undefined;
        }
        case 'return': return new Return(s.v ? this.eval(s.v, sc) : null);
        case 'break': return BREAK;
        case 'continue': return CONTINUE;
        case 'throw': throw new Error(str(this.eval(s.v, sc)));
        case 'try':
          try { return this.exec(s.body, sc); } catch (e) {
            if (!s.catches.length) return undefined;
            const c = s.catches[0]; const inner = new Scope(sc); inner.vars.set(c.name, e && e.message || e);
            return this.exec(c.body, inner);
          }
        case 'switch': return this.evalSwitch(s, sc, true);
        default: this.eval(s, sc); return undefined;
      }
    }
    makeClass(s, sc) {
      const self = this;
      const C = { __className: s.name };
      const statics = new ObjScope(sc, C);
      const parent = s.ext ? (this.lookup(s.ext, sc) || this.resolveClass(s.ext, s.ext)) : null;
      for (const m of s.members) {
        if (!m.realStatic) continue;
        if (m.k === 'fdecl') C[m.name] = this.makeFn(m.fn, statics);
        else for (const d of m.decls) C[d.name] = d.init ? this.eval(d.init, statics) : null;
      }
      C.__new = (...args) => {
        const inst = (parent && parent.__new) ? parent.__new() : {};
        inst.__class = C;
        const isc = new ObjScope(statics, inst);
        for (const m of s.members) {
          if (m.realStatic) continue;
          if (m.k === 'var') { for (const d of m.decls) inst[d.name] = d.init ? self.eval(d.init, isc) : null; }
          else if (m.name !== 'new') inst[m.name] = self.makeFn(m.fn, isc);
        }
        const ctor = s.members.find((m) => m.k === 'fdecl' && m.name === 'new' && !m.realStatic);
        if (ctor) self.makeFn(ctor.fn, isc)(...args);
        return inst;
      };
      return C;
    }
    makeFn(fn, closure) {
      const self = this;
      const f = function (...args) {
        const sc = new Scope(closure);
        fn.params.forEach((pr, i) => sc.vars.set(pr.name, args[i] !== undefined ? args[i] : (pr.def ? self.eval(pr.def, sc) : null)));
        const r = fn.body.k === 'return' ? new Return(self.eval(fn.body.v, sc)) : self.exec(fn.body, sc);
        return r instanceof Return ? r.v : null;
      };
      f.__hs = true;
      return f;
    }
    evalSwitch(s, sc, _stmt, asValue) {
      const v = this.eval(s.v, sc);
      for (const c of s.cases) {
        const hit = c.def || c.vals.some((x) => {
          if (x.k === 'id' && x.name === '_') return true;
          return binop('==', v, this.eval(x, sc));
        });
        if (hit) {
          if (asValue && c.body && c.body.k === 'block') {
            // switch used as an expression: the value is the last expression of the case.
            const inner = new Scope(sc), b = c.body.body;
            for (let i = 0; i < b.length; i++) {
              if (i === b.length - 1) return this.evalStmtValue(b[i], inner);
              const r = this.exec(b[i], inner);
              if (r !== undefined) return r === BREAK ? undefined : r;
            }
            return undefined;
          }
          const r = this.exec(c.body, sc);
          return r === BREAK ? undefined : r;
        }
      }
      return undefined;
    }
    lvalue(e, sc) {
      if (e.k === 'id') {
        const s = sc.find(e.name);
        if (s) return { get: () => s.vars.get(e.name), set: (v) => s.vars.set(e.name, v) };
        const self = this;
        // Unknown names fall through to the game object (like PlayState fields).
        return { get: () => self.lookup(e.name, sc), set: (v) => { if (self.globalSet && self.globalSet(e.name, v)) return; self.scope.vars.set(e.name, v); } };
      }
      if (e.k === 'field') { const o = this.eval(e.o, sc); return { get: () => getField(o, e.name, e.safe), set: (v) => { if (o == null && e.safe) return; setField(o, e.name, v); } }; }
      if (e.k === 'index') {
        const o = this.eval(e.o, sc), i = this.eval(e.i, sc);
        if (o instanceof Map) return { get: () => (o.has(i) ? o.get(i) : null), set: (v) => o.set(i, v) };
        return { get: () => (o[i] === undefined ? null : o[i]), set: (v) => { o[i] = v; } };
      }
      if (e.k === 'paren') return this.lvalue(e.e, sc);
      throw new Error('can\'t assign to that');
    }
    eval(e, sc) {
      switch (e.k) {
        case 'lit': return e.v;
        case 'interp': return e.parts.map((x) => str(this.eval(x, sc))).join('');
        case 'id': {
          const s = sc.find(e.name); if (s) return s.vars.get(e.name);
          const v = this.lookup(e.name, sc);
          return v === undefined ? null : v;
        }
        case 'this': { const t = sc.find('__this'); return t ? t.vars.get('__this') : this.thisObj; }
        case 'paren': return this.eval(e.e, sc);
        case 'field': {
          // Package paths like flixel.util.FlxColor.RED resolve to classes.
          if (e.o.k === 'id' && sc.find(e.o.name) == null && this.lookup(e.o.name, sc) == null) {
            const path = fieldPath(e); if (path) { const c = this.resolveClass(path, e.name); if (c !== undefined) return c; }
          }
          const o = this.eval(e.o, sc);
          return getField(o, e.name, e.safe);
        }
        case 'index': {
          const o = this.eval(e.o, sc), i = this.eval(e.i, sc);
          if (o == null) throw new Error('can\'t index null');
          if (o instanceof Map) return o.has(i) ? o.get(i) : null;
          const v = o[i]; return v === undefined ? null : v;
        }
        case 'call': {
          let f, self = null;
          if (e.f.k === 'field') {
            const fe = e.f;
            let o;
            if (fe.o.k === 'id' && sc.find(fe.o.name) == null && this.lookup(fe.o.name, sc) == null) {
              const path = fieldPath(fe.o); o = path ? this.resolveClass(path, fe.o.name) : null;
              if (o === undefined) o = null;
            } else o = this.eval(fe.o, sc);
            if (o == null && fe.safe) return null;
            f = getField(o, fe.name, fe.safe); self = o;
            if (typeof f !== 'function') throw new Error(`"${fe.name}" is not a function`);
          } else {
            f = this.eval(e.f, sc);
            if (typeof f !== 'function') throw new Error(`"${e.f.name || 'value'}" is not a function`);
          }
          const args = e.args.map((a) => this.eval(a, sc));
          return f.apply(self, args);
        }
        case 'new': {
          const name = e.path[e.path.length - 1];
          const C = this.lookup(name, sc) || this.resolveClass(e.path.join('.'), name);
          const args = e.args.map((a) => this.eval(a, sc));
          if (!C) throw new Error(`unknown class ${name}`);
          return C.__new ? C.__new(...args) : new C(...args);
        }
        case 'fn': {
          const f = this.makeFn(e, sc);
          if (e.name) sc.vars.set(e.name, f);
          return f;
        }
        case 'arr': return e.items.map((x) => this.eval(x, sc));
        case 'map': { const m = new Map(); for (const it of e.items) m.set(this.eval(it.key, sc), this.eval(it.val, sc)); return m; }
        case 'comp': { const out = []; this.compExec(e.s, sc, out); return out; }
        case 'obj': { const o = {}; for (const f of e.fields) o[f.key] = this.eval(f.v, sc); return o; }
        case 'tern': return truthy(this.eval(e.c, sc)) ? this.eval(e.a, sc) : this.eval(e.b, sc);
        case 'unop': {
          const v = this.eval(e.e, sc);
          return e.op === '-' ? -v : e.op === '!' ? !truthy(v) : ~v;
        }
        case 'preinc': case 'postinc': {
          const lv = this.lvalue(e.e, sc); const old = lv.get() || 0; const nv = e.op === '++' ? old + 1 : old - 1;
          lv.set(nv); return e.k === 'preinc' ? nv : old;
        }
        case 'bin': {
          if (e.op === '&&') return truthy(this.eval(e.l, sc)) && truthy(this.eval(e.r, sc));
          if (e.op === '||') return truthy(this.eval(e.l, sc)) || truthy(this.eval(e.r, sc));
          if (e.op === '??') { const l = this.eval(e.l, sc); return l != null ? l : this.eval(e.r, sc); }
          return binop(e.op, this.eval(e.l, sc), this.eval(e.r, sc));
        }
        case 'is': {
          const v = this.eval(e.e, sc), t = e.type.split('.').pop();
          if (t === 'String') return typeof v === 'string'; if (t === 'Int') return Number.isInteger(v); if (t === 'Float') return typeof v === 'number';
          if (t === 'Bool') return typeof v === 'boolean'; if (t === 'Array') return Array.isArray(v);
          const C = this.lookup(t, sc); return !!(C && typeof C === 'function' && v instanceof C);
        }
        case 'assign': {
          const lv = this.lvalue(e.l, sc);
          if (e.op === '=') { const v = this.eval(e.r, sc); lv.set(v); return v; }
          if (e.op === '??=') { const cur = lv.get(); if (cur != null) return cur; const v = this.eval(e.r, sc); lv.set(v); return v; }
          const v = binop(e.op.slice(0, -1), lv.get(), this.eval(e.r, sc)); lv.set(v); return v;
        }
        case 'block': { const r = this.exec(e, sc); return r instanceof Return ? r.v : null; }
        case 'switch': { const r = this.evalSwitch(e, sc, false, true); return r instanceof Return ? r.v : r; }
        case 'if': { // if used as an expression
          if (truthy(this.eval(e.c, sc))) return this.evalStmtValue(e.a, sc);
          return e.b ? this.evalStmtValue(e.b, sc) : null;
        }
        case 'var': this.exec(e, sc); return null;
        default: return this.exec(e, sc);
      }
    }
    evalStmtValue(s, sc) { if (s.k === 'expr') return this.eval(s.e, sc); const r = this.exec(s, sc); return r instanceof Return ? r.v : r; }
    compExec(s, sc, out) {
      if (s.k === 'for') { for (const v of iter(this.eval(s.it, sc))) { const inner = new Scope(sc); inner.vars.set(s.v, v); this.compExec(s.body, inner, out); } }
      else if (s.k === 'if') { if (truthy(this.eval(s.c, sc))) this.compExec(s.a, sc, out); else if (s.b) this.compExec(s.b, sc, out); }
      else if (s.k === 'expr') out.push(this.eval(s.e, sc));
      else if (s.k === 'block') { const inner = new Scope(sc); s.body.forEach((x, i) => { if (i === s.body.length - 1 || x.k === 'for' || x.k === 'if') this.compExec(x, inner, out); else this.exec(x, inner); }); }
      else this.exec(s, sc);
    }
  }
  function fieldPath(e) { const parts = []; let x = e; while (x.k === 'field') { parts.unshift(x.name); x = x.o; } if (x.k !== 'id') return null; parts.unshift(x.name); return parts.join('.'); }

  // Patch the parser: switch needs its own statement and expression form.
  const baseParse = parse;
  function parseWithSwitch(src, file) { return baseParse(src.replace(/\r/g, ''), file); }

  return { parse: parseWithSwitch, Interp, str, iter, getField, setField };
})();
