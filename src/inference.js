'use strict';

/**
 * Lightweight expression/type inference and scope collection.
 *
 * The goal is not perfect type inference — rust-analyzer already does that.
 * It is to give Rust-GHAC enough context to offer the right member list even
 * when the language server is absent, still indexing, or looking at a file
 * outside a Cargo project.
 */

const {
  maskRust,
  normalizeType,
  substituteType,
  splitTopLevel,
  findMatchingForward,
  parseParams,
  topLevelIndexOf,
  lastPathSegment
} = require('./text');
const { parseImplHeader } = require('./parser');
const {
  getType,
  getTrait,
  methodsFor,
  assocFor,
  stdModule
} = require('./stdlib');

const NUMBER_SUFFIXES = new Set(['u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'i8', 'i16', 'i32', 'i64', 'i128', 'isize', 'f32', 'f64']);

const WRAPPER_CONSTRUCTORS = new Set(['Box', 'Rc', 'Arc', 'Cell', 'RefCell', 'Mutex', 'RwLock', 'BufReader', 'BufWriter']);

function collectScope(text, offset, index, filePath) {
  const masked = maskRust(text);
  const fn = findEnclosing(text, masked, offset, 'fn');
  const impl = findEnclosing(text, masked, offset, 'impl');
  const modulePath = moduleAtOffset(masked, offset, filePath, index);
  const selfType = impl ? impl.typeName : fn && fn.parentTrait ? fn.parentTrait : null;
  const locals = new Map();
  const params = [];

  if (fn) {
    for (const p of parseParams(fn.paramText)) {
      if (p.isSelf) continue;
      const clean = normalizeType(p.type).raw;
      if (p.name && p.name !== '_') {
        params.push({ name: p.name, type: clean, kind: 'parameter' });
        locals.set(p.name, { name: p.name, type: clean, isMut: false, kind: 'parameter', offset: fn.start });
      }
    }
  }

  const start = fn && fn.bodyStart != null ? fn.bodyStart : 0;
  const end = Math.min(offset, text.length);
  const letRe = /^[ \t]*let\s+(?:mut\s+)?([A-Za-z_]\w*)\s*(?::\s*([^=\n;]+))?\s*=/gm;
  letRe.lastIndex = start;
  let match;
  while ((match = letRe.exec(masked)) && match.index < end) {
    const name = match[1];
    if (!name || name === '_') continue;
    const eq = letRe.lastIndex - 1;
    const stmtEnd = findStatementEnd(masked, eq + 1);
    const rhsStart = eq + 1;
    const rhsEnd = Math.min(stmtEnd === -1 ? end : stmtEnd, end);
    const rhs = text.slice(rhsStart, rhsEnd).trim();
    let type = match[2] ? cleanTypeAnnotation(match[2]) : '';
    if (!type && rhs) {
      type = inferType(rhs, { text, masked, offset: rhsEnd, locals, index, selfType, modulePath, filePath }) || '';
    }
    const isMut = /^\s*let\s+mut\b/.test(match[0]);
    locals.set(name, { name, type: type || '', isMut, kind: 'variable', offset: match.index });
  }

  // `for x in iter {}` bindings.
  const forRe = /^[ \t]*for\s+([A-Za-z_]\w*)\s+in\s+([^{\n]+)\{/gm;
  forRe.lastIndex = start;
  while ((match = forRe.exec(masked)) && match.index < end) {
    const name = match[1];
    if (!name || name === '_') continue;
    const iterExpr = match[2].trim();
    let type = '';
    const norm = normalizeType(iterExpr);
    if (/\.(?:iter|iter_mut|into_iter)\s*\(\s*\)$/.test(iterExpr)) {
      const receiver = iterExpr.replace(/\.(?:iter|iter_mut|into_iter)\s*\(\s*\)$/, '').trim();
      const rt = inferType(receiver, { text, masked, offset: match.index, locals, index, selfType, modulePath, filePath });
      const rn = normalizeType(rt || '');
      if (rn.base === 'Iterator') type = iteratorItemType(rn.raw) || '';
      else if (['Vec', 'slice', 'array', 'VecDeque', 'HashSet', 'BTreeSet'].includes(rn.base)) type = rn.args[0] || '';
      else if (rn.base === 'HashMap' || rn.base === 'BTreeMap') type = rn.args[0] ? `(${rn.args[0]}, ${rn.args[1] || '_'})` : '';
    } else if (/^\d+\s*\.\./.test(norm.raw) || /^\.\./.test(norm.raw)) {
      type = 'i32';
    }
    if (type) locals.set(name, { name, type, isMut: false, kind: 'variable', offset: match.index });
  }

  // `if let PATTERN = expr` / `while let` bindings (simple identifier patterns).
  const ifLetRe = /^[ \t]*(?:if|while)\s+let\s+(?:Some\s*\(\s*)?([A-Za-z_]\w*)\s*\)?\s*=\s*([^{\n]+)\{/gm;
  ifLetRe.lastIndex = start;
  while ((match = ifLetRe.exec(masked)) && match.index < end) {
    const name = match[1];
    if (!name || name === '_') continue;
    const rhs = match[2].trim();
    let type = '';
    const norm = normalizeType(rhs);
    const inner = inferType(rhs, { text, masked, offset: match.index, locals, index, selfType, modulePath, filePath });
    const n = normalizeType(inner || '');
    if (n.base === 'Option' || n.base === 'Result') type = n.args[0] || '';
    else type = n.raw || '';
    if (type) locals.set(name, { name, type, isMut: false, kind: 'variable', offset: match.index });
  }

  const selfFields = selfType && index ? (index.getType(selfType)?.fields || []) : [];

  return {
    masked,
    fn,
    impl,
    selfType,
    selfFields,
    locals,
    params,
    modulePath,
    start,
    offset
  };
}

function findEnclosing(text, masked, offset, kind) {
  const results = [];
  if (kind === 'fn') {
    const re = /\bfn\s+([A-Za-z_]\w*)\s*(?:<[^>{};]*>)?\s*\(/g;
    let match;
    while ((match = re.exec(masked))) {
      const parenStart = match.index + match[0].length - 1;
      const parenEnd = findMatchingForward(masked, masked, parenStart);
      if (parenEnd === -1) continue;
      const body = findBodyStart(masked, parenEnd + 1);
      if (!body) continue;
      const bodyEnd = findMatchingForward(masked, masked, body.start);
      if (bodyEnd === -1) continue;
      if (offset > body.start && offset <= bodyEnd) {
        results.push({
          name: match[1],
          start: match.index,
          bodyStart: body.start,
          bodyEnd,
          paramText: text.slice(parenStart + 1, parenEnd)
        });
      }
    }
    if (!results.length) return null;
    results.sort((a, b) => b.bodyStart - a.bodyStart);
    const best = results[0];
    // Find enclosing trait for `self` resolution in default methods.
    const trait = findEnclosingTrait(masked, offset);
    best.parentTrait = trait ? trait.name : null;
    return best;
  }

  if (kind === 'impl') {
    const re = /^[ \t]*(?:unsafe\s+)?impl\b/gm;
    let match;
    while ((match = re.exec(masked))) {
      const body = findBodyStart(masked, match.index + match[0].length);
      if (!body) continue;
      const bodyEnd = findMatchingForward(masked, masked, body.start);
      if (bodyEnd === -1) continue;
      if (offset > body.start && offset <= bodyEnd) {
        const header = text.slice(match.index, body.start);
        const info = parseImplHeader(header, maskRust(header));
        if (!info) continue;
        results.push({ start: match.index, bodyStart: body.start, bodyEnd, header, typeName: info.typeName, traitName: info.traitName });
      }
    }
    if (!results.length) return null;
    results.sort((a, b) => b.bodyStart - a.bodyStart);
    return results[0];
  }
  return null;
}

function findBodyStart(masked, from) {
  for (let i = from; i < masked.length; i++) {
    const c = masked[i];
    if (c === '{') return { start: i };
    if (c === ';') return null;
    if (c === '\n' && i > from + 400) return null;
  }
  return null;
}

function findEnclosingTrait(masked, offset) {
  const re = /^[ \t]*(?:pub(?:\s*\([^)]*\))?\s+)?trait\s+([A-Za-z_]\w*)/gm;
  let match;
  let best = null;
  while ((match = re.exec(masked))) {
    const body = findBodyStart(masked, match.index + match[0].length);
    if (!body) continue;
    const bodyEnd = findMatchingForward(masked, masked, body.start);
    if (bodyEnd !== -1 && offset > body.start && offset <= bodyEnd) best = { name: match[1] };
  }
  return best;
}

function moduleAtOffset(masked, offset, filePath, index) {
  let base = 'crate';
  if (index && filePath && index.moduleOf) base = index.moduleOf(filePath) || 'crate';
  const re = /^[ \t]*(?:pub(?:\s*\([^)]*\))?\s+)?mod\s+([A-Za-z_]\w*)\s*\{/gm;
  const mods = [];
  let match;
  while ((match = re.exec(masked))) {
    const bodyStart = match.index + match[0].length - 1;
    const bodyEnd = findMatchingForward(masked, masked, bodyStart);
    if (bodyEnd !== -1 && offset > bodyStart && offset <= bodyEnd) mods.push({ name: match[1], start: bodyStart });
  }
  mods.sort((a, b) => a.start - b.start);
  return mods.length ? `${base}::${mods.map((m) => m.name).join('::')}` : base;
}

function findStatementEnd(masked, from) {
  let round = 0;
  let square = 0;
  let curly = 0;
  let angle = 0;
  for (let i = from; i < masked.length; i++) {
    const c = masked[i];
    if (c === '(') round++;
    else if (c === ')') round = Math.max(0, round - 1);
    else if (c === '[') square++;
    else if (c === ']') square = Math.max(0, square - 1);
    else if (c === '{') curly++;
    else if (c === '}') {
      if (curly === 0) return i;
      curly--;
    } else if (c === '<') angle++;
    else if (c === '>') angle = Math.max(0, angle - 1);
    else if (c === ';' && round === 0 && square === 0 && curly === 0 && angle === 0) return i;
  }
  return -1;
}

function cleanTypeAnnotation(type) {
  let t = String(type || '').trim();
  t = t.replace(/\s+where\s+.*$/, '').trim();
  return t;
}

// ---------------------------------------------------------------------------
// Expression inference
// ---------------------------------------------------------------------------

function inferType(expr, ctx = {}) {
  const text = String(expr || '').trim();
  if (!text) return null;
  try {
    const parser = new ExprParser(text, ctx);
    const type = parser.parse();
    return type || null;
  } catch {
    return null;
  }
}

class ExprParser {
  constructor(text, ctx) {
    this.text = text;
    this.pos = 0;
    this.ctx = ctx || {};
  }

  parse() {
    let type = this.parseUnary();
    while (this.pos < this.text.length) {
      this.skipWs();
      const c = this.text[this.pos];
      if (c === '.' && this.text[this.pos + 1] !== '.') {
        this.pos++;
        type = this.parseMember(type);
      } else if (c === '?') {
        this.pos++;
        type = unwrapType(type);
      } else if (c === '[') {
        const end = this.skipBalanced(this.pos);
        type = elementType(type);
        this.pos = end;
      } else if (this.startsWith('as ')) {
        this.pos += 3;
        this.skipWs();
        const start = this.pos;
        while (this.pos < this.text.length && !/[;,)}\]]/.test(this.text[this.pos])) this.pos++;
        const asType = this.text.slice(start, this.pos).trim();
        type = asType || type;
      } else if (this.startsWith('.await')) {
        this.pos += 6;
        type = unwrapAwait(type);
      } else {
        break;
      }
    }
    return type;
  }

  parseUnary() {
    this.skipWs();
    const c = this.text[this.pos];
    if (c === '&') {
      this.pos++;
      this.skipWs();
      if (this.startsWith('mut ')) this.pos += 4;
      return this.parseUnary();
    }
    if (c === '*') {
      this.pos++;
      const inner = this.parseUnary();
      return derefType(inner);
    }
    if (c === '!') {
      this.pos++;
      this.parseUnary();
      return 'bool';
    }
    if (c === '-') {
      this.pos++;
      const inner = this.parseUnary();
      return inner && /^[iuf]/.test(inner) ? inner : 'i32';
    }
    return this.parsePrimary();
  }

  parsePrimary() {
    this.skipWs();
    const text = this.text;
    const c = text[this.pos];

    if (c === '(') {
      const end = this.skipBalanced(this.pos);
      const inner = text.slice(this.pos + 1, end - 1);
      this.pos = end;
      if (splitTopLevel(inner).length > 1) {
        return `(${splitTopLevel(inner).map((x) => inferType(x, this.ctx) || '_').join(', ')})`;
      }
      return inferType(inner, this.ctx);
    }

    if (c === '"' || (c === 'b' && text[this.pos + 1] === '"') || (c === 'r' && /^r#*"/.test(text.slice(this.pos)))) {
      this.skipString();
      return 'str';
    }
    if (c === 'b' && text[this.pos + 1] === "'") {
      this.skipChar();
      return 'u8';
    }
    if (c === "'") {
      this.skipChar();
      return 'char';
    }
    if (c === 'b' && text[this.pos + 1] === 'r') {
      this.skipString();
      return '&[u8]';
    }

    if (/[0-9]/.test(c || '')) {
      return this.parseNumber();
    }

    if (/[A-Za-z_]/.test(c || '')) {
      return this.parsePathExpression();
    }

    return null;
  }

  parsePathExpression() {
    const text = this.text;
    const start = this.pos;
    const segments = [];
    let typeArgs = null;

    if (text.startsWith('::')) this.pos += 2;
    while (this.pos < text.length) {
      this.skipWs();
      const m = /^r#[A-Za-z_]\w*|^[A-Za-z_]\w*/.exec(text.slice(this.pos));
      if (!m) break;
      segments.push(m[0].replace(/^r#/, ''));
      this.pos += m[0].length;
      this.skipWs();
      if (text.startsWith('::', this.pos)) {
        // Turbofish: `Type::<T>` / `function::<T>`, or a normal path separator.
        this.pos += 2;
        this.skipWs();
        if (text[this.pos] === '<') {
          const end = this.skipAngle(this.pos);
          typeArgs = splitTopLevel(text.slice(this.pos + 1, end - 1));
          this.pos = end;
          this.skipWs();
        }
        if (text.startsWith('::', this.pos)) {
          this.pos += 2;
          continue;
        }
        if (/^r#[A-Za-z_]|^[A-Za-z_]/.test(text.slice(this.pos))) continue;
        break;
      }
      if (text[this.pos] === '<' && this.looksLikeTypeArgs()) {
        const end = this.skipAngle(this.pos);
        typeArgs = splitTopLevel(text.slice(this.pos + 1, end - 1));
        this.pos = end;
        this.skipWs();
      }
      break;
    }

    if (!segments.length) return null;
    const name = segments[segments.length - 1];

    // Macro invocation.
    this.skipWs();
    if (text[this.pos] === '!') {
      this.pos++;
      this.skipWs();
      if (['(', '[', '{'].includes(text[this.pos])) {
        const open = this.pos;
        const end = this.skipBalanced(open);
        const args = text.slice(open + 1, end - 1);
        this.pos = end;
        return inferMacro(name, args, this.ctx);
      }
      return null;
    }

    // Struct literal.
    this.skipWs();
    if (text[this.pos] === '{') {
      const end = this.skipBalanced(this.pos);
      this.pos = end;
      return this.buildNamedType(name, typeArgs);
    }

    // Function / constructor call.
    this.skipWs();
    if (text[this.pos] === '(') {
      const open = this.pos;
      const end = this.skipBalanced(open);
      const args = text.slice(open + 1, end - 1);
      this.pos = end;
      return this.inferCall(segments, typeArgs, args);
    }

    // Bare identifier / path. `this.pos` already points past the path.
    return this.resolveValue(segments, typeArgs);
  }

  looksLikeTypeArgs() {
    // Avoid treating comparison operators as generic arguments.
    const after = this.text.slice(this.pos, this.pos + 80);
    return /^<[A-Za-z_&'\[]/.test(after) || /^<\s*>/.test(after);
  }

  buildNamedType(name, typeArgs) {
    if (typeArgs && typeArgs.length) return `${name}<${typeArgs.join(', ')}>`;
    return name;
  }

  resolveValue(segments, typeArgs) {
    const name = segments[segments.length - 1];
    const ctx = this.ctx;
    if (segments.length === 1) {
      if (name === 'self' && ctx.selfType) return ctx.selfType;
      if (name === 'Self' && ctx.selfType) return ctx.selfType;
      if (name === 'true' || name === 'false') return 'bool';
      if (name === 'None') return 'Option<unknown>';
      if (name === 'Some') return 'Option<unknown>';
      if (name === 'Ok') return 'Result<unknown, unknown>';
      if (name === 'Err') return 'Result<unknown, unknown>';
      if (ctx.locals && ctx.locals.has(name)) {
        const local = ctx.locals.get(name);
        return local.type || null;
      }
      if (ctx.index) {
        const constItem = ctx.index.getItems(name).find((i) => i.kind === 'constant' || i.kind === 'static');
        if (constItem && constItem.type) return constItem.type;
        const type = ctx.index.getType(name);
        if (type) return type.name;
      }
      if (getType(name)) return name;
    }
    // Associated value path such as E::Variant.
    if (segments.length >= 2) {
      const typeName = segments[segments.length - 2];
      const type = getType(typeName) || (ctx.index && ctx.index.getType(typeName));
      if (type) {
        if ((type.variants || []).includes(name)) return typeName;
        if (type.variants && type.variants.some((v) => v.name === name)) return typeName;
      }
    }
    return null;
  }

  inferCall(segments, typeArgs, args) {
    const name = segments[segments.length - 1];
    const ctx = this.ctx;

    // Tuple struct / unit constructor.
    if (segments.length === 1) {
      if (name === 'Some') {
        const inner = inferType(splitTopLevel(args)[0] || '', ctx);
        return `Option<${inner || 'unknown'}>`;
      }
      if (name === 'Ok') {
        const parts = splitTopLevel(args);
        const ok = inferType(parts[0] || '', ctx);
        const err = inferType(parts[1] || '', ctx);
        return `Result<${ok || 'unknown'}, ${err || 'unknown'}>`;
      }
      if (name === 'Err') {
        const parts = splitTopLevel(args);
        const err = inferType(parts[0] || '', ctx);
        return `Result<unknown, ${err || 'unknown'}>`;
      }
      const projectType = ctx.index && ctx.index.getType(name);
      if (projectType && !(ctx.index.getItems(name) || []).some((i) => i.kind === 'function')) return name;
      if (getType(name)) return name;
    }

    // Type::function(...) — associated function.
    if (segments.length >= 2) {
      const typeName = segments[segments.length - 2];

      // Smart constructors: Box::new(x) -> Box<typeof x>.
      if (name === 'new' && WRAPPER_CONSTRUCTORS.has(typeName)) {
        const inner = inferType(splitTopLevel(args)[0] || '', ctx);
        if (inner) return `${typeName}<${inner}>`;
      }

      const typeInfo = getType(typeName) || (ctx.index && ctx.index.getType(typeName));
      if (typeInfo) {
        const assoc = (typeInfo.assoc || []).find((a) => a.name === name);
        if (assoc) {
          const ret = assoc.ret || assoc.returnType || assoc.type || '';
          if (/^(?:Self|self)$/.test(ret || '')) return this.buildNamedType(typeName, typeArgs);
          if (!ret) return typeName;
          return substituteReceiver(ret, typeName, typeArgs);
        }
        if (name === 'default') return this.buildNamedType(typeName, typeArgs);
      }
    }

    // std module function, e.g. std::fs::read_to_string(...).
    if (segments.length >= 2) {
      const module = stdModule(segments.slice(0, -1).join('::'));
      if (module) {
        const fn = (module.items || []).find((i) => i.name === name && (i.kind === 'function' || i.kind === 'method'));
        if (fn) return fn.ret || null;
      }
    }

    // Project free function.
    if (ctx.index) {
      const fn = ctx.index.getItems(name).find((i) => i.kind === 'function');
      if (fn) return fn.returnType || null;
    }

    return null;
  }

  parseMember(receiverType) {
    const text = this.text;
    this.skipWs();
    const m = /^r#[A-Za-z_]\w*|^[A-Za-z_]\w*|^\d+/.exec(text.slice(this.pos));
    if (!m) return null;
    const name = m[0].replace(/^r#/, '');
    this.pos += m[0].length;
    this.skipWs();

    let typeArgs = null;
    if (text[this.pos] === '<' && this.looksLikeTypeArgs()) {
      const end = this.skipAngle(this.pos);
      typeArgs = splitTopLevel(text.slice(this.pos + 1, end - 1));
      this.pos = end;
      this.skipWs();
    }

    if (text[this.pos] === '(') {
      const open = this.pos;
      const end = this.skipBalanced(open);
      const args = text.slice(open + 1, end - 1);
      this.pos = end;
      return this.applyMethod(receiverType, name, typeArgs, args);
    }

    // Field access.
    return this.fieldType(receiverType, name);
  }

  fieldType(receiverType, name) {
    if (!receiverType) return null;
    if (name === 'await') return unwrapAwait(receiverType);
    const norm = normalizeType(receiverType);
    if (norm.base === 'tuple' || norm.tuple) {
      const idx = parseInt(name, 10);
      if (!Number.isNaN(idx)) return norm.args[idx] || null;
    }
    const type = this.ctx.index && this.ctx.index.getType(norm.base);
    if (type) {
      const field = (type.fields || []).find((f) => f.name === name);
      if (field) return field.type || null;
      const variantField = (type.variants || []).find((v) => v.name === name);
      if (variantField) return type.name;
    }
    return null;
  }

  applyMethod(receiverType, name, typeArgs, args) {
    if (!receiverType) return null;
    const ctx = this.ctx;

    if (name === 'await') return unwrapAwait(receiverType);
    if (name === 'collect') {
      if (typeArgs && typeArgs[0] && typeArgs[0] !== '_') return typeArgs[0];
      return null;
    }
    if (name === 'sum' || name === 'product') {
      return typeArgs && typeArgs[0] ? typeArgs[0] : null;
    }
    if (name === 'parse') {
      if (typeArgs && typeArgs[0]) return `Result<${typeArgs[0]}, ParseIntError>`;
      const base = normalizeType(receiverType).base;
      if (base === 'str') return 'Result<unknown, ParseIntError>';
      return null;
    }
    if (name === 'try_into') {
      return typeArgs && typeArgs[0] ? `Result<${typeArgs[0]}, unknown>` : null;
    }
    if (name === 'into') {
      return typeArgs && typeArgs[0] ? typeArgs[0] : null;
    }
    if (name === 'to_owned') {
      const n = normalizeType(receiverType);
      if (n.base === 'str') return 'String';
      if (n.base === 'slice') return `Vec<${n.args[0] || 'unknown'}>`;
      return receiverType;
    }

    const methods = methodsFor(receiverType, ctx.index);
    const method = methods.find((m) => m.name === name);
    if (!method) return null;
    const ret = method.ret || method.returnType || '';
    if (!ret) return '()';

    const norm = normalizeType(receiverType);
    const kb = getType(norm.base) || getTrait(norm.base);
    const generics = (kb && kb.generics) || [];
    const map = {};
    generics.forEach((g, i) => {
      if (norm.args[i]) map[g] = norm.args[i];
    });
    if (typeArgs && generics.length && typeArgs.length) {
      // Turbofish on a method usually binds method generics, not the type's.
    }
    let result = substituteType(ret, map);
    result = result.replace(/\bSelf\b/g, norm.base);
    if (result === '()') return '()';
    return result;
  }

  parseNumber() {
    const text = this.text;
    const start = this.pos;
    while (this.pos < text.length && /[0-9A-Za-z_.]/.test(text[this.pos])) {
      if (text[this.pos] === '.' && text[this.pos + 1] === '.') break;
      this.pos++;
    }
    const raw = text.slice(start, this.pos).replace(/_/g, '');
    const suffixMatch = /([iu](?:8|16|32|64|128|size)|f(?:32|64))$/.exec(raw);
    if (suffixMatch && NUMBER_SUFFIXES.has(suffixMatch[1])) return suffixMatch[1];
    if (/[.eE]/.test(raw)) return 'f64';
    return 'i32';
  }

  skipString() {
    const text = this.text;
    let i = this.pos;
    if (text[i] === 'b' || text[i] === 'c') i++;
    if (text[i] === 'r') {
      i++;
      let hashes = 0;
      while (text[i] === '#') {
        hashes++;
        i++;
      }
      if (text[i] === '"') {
        i++;
        const needle = '"' + '#'.repeat(hashes);
        const end = text.indexOf(needle, i);
        this.pos = end === -1 ? text.length : end + needle.length;
        return;
      }
    }
    if (text[i] !== '"') {
      this.pos = i + 1;
      return;
    }
    i++;
    while (i < text.length) {
      if (text[i] === '\\') i += 2;
      else if (text[i] === '"') {
        i++;
        break;
      } else i++;
    }
    this.pos = i;
  }

  skipChar() {
    const text = this.text;
    let i = this.pos + 1;
    while (i < text.length && i < this.pos + 12) {
      if (text[i] === '\\') i += 2;
      else if (text[i] === "'") {
        i++;
        break;
      } else i++;
    }
    this.pos = i;
  }

  skipBalanced(openIndex) {
    const open = this.text[openIndex];
    const close = { '(': ')', '[': ']', '{': '}' }[open];
    let depth = 0;
    let i = openIndex;
    while (i < this.text.length) {
      const c = this.text[i];
      if (c === '"') {
        this.skipStringAt(i);
        i = this._stringEnd || i + 1;
        continue;
      }
      if (c === "'") {
        this.skipCharAt(i);
        i = this._charEnd || i + 1;
        continue;
      }
      if (c === open) depth++;
      else if (c === close) {
        depth--;
        if (depth === 0) return i + 1;
      }
      i++;
    }
    return this.text.length;
  }

  skipStringAt(index) {
    const text = this.text;
    let i = index;
    if (text[i] === 'b' || text[i] === 'c') i++;
    if (text[i] === 'r') {
      i++;
      let hashes = 0;
      while (text[i] === '#') {
        hashes++;
        i++;
      }
      if (text[i] === '"') {
        i++;
        const needle = '"' + '#'.repeat(hashes);
        const end = text.indexOf(needle, i);
        this._stringEnd = end === -1 ? text.length : end + needle.length;
        return;
      }
    }
    i++;
    while (i < text.length) {
      if (text[i] === '\\') i += 2;
      else if (text[i] === '"') {
        i++;
        this._stringEnd = i;
        return;
      } else i++;
    }
    this._stringEnd = text.length;
  }

  skipCharAt(index) {
    const text = this.text;
    let i = index + 1;
    while (i < text.length && i < index + 12) {
      if (text[i] === '\\') i += 2;
      else if (text[i] === "'") {
        this._charEnd = i + 1;
        return;
      } else i++;
    }
    this._charEnd = i;
  }

  skipAngle(openIndex) {
    let depth = 0;
    for (let i = openIndex; i < this.text.length; i++) {
      if (this.text[i] === '<') depth++;
      else if (this.text[i] === '>') {
        depth--;
        if (depth === 0) return i + 1;
      }
    }
    return this.text.length;
  }

  skipWs() {
    while (this.pos < this.text.length && /\s/.test(this.text[this.pos])) this.pos++;
  }

  startsWith(str) {
    return this.text.startsWith(str, this.pos);
  }
}

function inferMacro(name, args, ctx) {
  const first = splitTopLevel(args)[0] || '';
  switch (name) {
    case 'vec':
      return `Vec<${inferType(first, ctx) || 'unknown'}>`;
    case 'format':
    case 'format_args':
      return name === 'format' ? 'String' : 'Arguments';
    case 'dbg':
      return inferType(first, ctx);
    case 'matches':
    case 'cfg':
      return 'bool';
    case 'include_str':
    case 'stringify':
    case 'file':
    case 'module_path':
    case 'env':
      return 'str';
    case 'option_env':
      return 'Option<str>';
    case 'include_bytes':
      return '&[u8]';
    case 'println':
    case 'print':
    case 'eprintln':
    case 'eprint':
    case 'assert':
    case 'assert_eq':
    case 'assert_ne':
    case 'debug_assert':
    case 'debug_assert_eq':
    case 'debug_assert_ne':
    case 'write':
    case 'writeln':
      return '()';
    case 'panic':
    case 'todo':
    case 'unimplemented':
    case 'unreachable':
    case 'compile_error':
      return '!';
    case 'thread_local':
      return null;
    default:
      return null;
  }
}

function substituteReceiver(ret, typeName, typeArgs) {
  if (!ret) return null;
  let result = ret;
  if (/^(?:Self|self)$/.test(result)) return typeName;
  result = result.replace(/\bSelf\b/g, typeName);
  if (typeArgs && typeArgs.length) {
    const kb = getType(typeName);
    const generics = (kb && kb.generics) || [];
    const map = {};
    generics.forEach((g, i) => {
      if (typeArgs[i]) map[g] = typeArgs[i];
    });
    result = substituteType(result, map);
  }
  return result;
}

function unwrapType(type) {
  const norm = normalizeType(type || '');
  if (norm.base === 'Option' || norm.base === 'Result') return norm.args[0] || null;
  return type;
}

function unwrapAwait(type) {
  const norm = normalizeType(type || '');
  if (norm.base === 'JoinHandle') return norm.args[0] || null;
  if (norm.base === 'Future') return norm.args[0] || null;
  return null;
}

function derefType(type) {
  const norm = normalizeType(type || '');
  if (['Box', 'Rc', 'Arc', 'Cell', 'RefCell', 'Mutex', 'RwLock', 'Ref', 'RefMut', 'MutexGuard', 'RwLockReadGuard', 'RwLockWriteGuard', 'Pin', 'Cow'].includes(norm.base)) {
    return norm.args.find((a) => !/^'/.test(a)) || null;
  }
  return type;
}

function elementType(type) {
  const norm = normalizeType(type || '');
  if (['Vec', 'slice', 'array', 'VecDeque', 'HashSet', 'BTreeSet'].includes(norm.base)) return norm.args[0] || null;
  if (['HashMap', 'BTreeMap'].includes(norm.base)) return norm.args[1] || null;
  if (norm.base === 'Iterator') return iteratorItemType(norm.raw);
  return null;
}

function iteratorItemType(raw) {
  const m = /Item\s*=\s*([^>]+)/.exec(String(raw || ''));
  return m ? m[1].trim() : null;
}

module.exports = {
  collectScope,
  inferType,
  unwrapType,
  unwrapAwait,
  derefType,
  elementType,
  iteratorItemType
};
