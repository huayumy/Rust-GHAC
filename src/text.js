'use strict';

/**
 * Low-level text utilities shared by the indexer, the inference engine and the
 * completion provider. Everything in this module is pure (no VS Code imports)
 * so it can be unit-tested with plain Node.js.
 */

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;

/** Replace comments and string/char literals with spaces, preserving offsets. */
function maskRust(source) {
  const src = String(source);
  const n = src.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = src[i];

  const blank = (from, to) => {
    for (let k = from; k < to && k < n; k++) {
      if (src[k] !== '\n' && src[k] !== '\r') out[k] = ' ';
    }
  };

  let i = 0;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];

    // Line comments (including doc comments and shebangs).
    if (c === '/' && d === '/') {
      let j = i + 2;
      while (j < n && src[j] !== '\n') j++;
      blank(i, j);
      i = j;
      continue;
    }

    // Nested block comments.
    if (c === '/' && d === '*') {
      let depth = 1;
      let j = i + 2;
      while (j < n && depth > 0) {
        if (src[j] === '/' && src[j + 1] === '*') {
          depth++;
          j += 2;
        } else if (src[j] === '*' && src[j + 1] === '/') {
          depth--;
          j += 2;
        } else {
          j++;
        }
      }
      blank(i, j);
      i = j;
      continue;
    }

    // Raw strings: r"..", r#".."#, br#".."#, cr#".."#.
    const raw = rawStringStart(src, i);
    if (raw) {
      let j = raw.contentStart;
      const needle = '"' + '#'.repeat(raw.hashes);
      const end = src.indexOf(needle, j);
      j = end === -1 ? n : end + needle.length;
      blank(i, j);
      i = j;
      continue;
    }

    // Normal strings, byte strings and C strings.
    if (c === '"' || (c === 'b' && d === '"') || (c === 'c' && d === '"')) {
      const startQuote = c === '"' ? i : i + 1;
      let j = startQuote + 1;
      while (j < n) {
        if (src[j] === '\\') {
          j += 2;
          continue;
        }
        if (src[j] === '"') {
          j++;
          break;
        }
        if (src[j] === '\n') break; // unterminated; don't eat the file
        j++;
      }
      blank(i, j);
      i = j;
      continue;
    }

    // Char literal vs. lifetime / loop label.
    if (c === "'") {
      const end = charLiteralEnd(src, i);
      if (end !== -1) {
        blank(i, end);
        i = end;
        continue;
      }
      i++;
      continue;
    }

    i++;
  }

  return out.join('');
}

function rawStringStart(src, i) {
  let p = i;
  if (src[p] === 'b' || src[p] === 'c') p++;
  if (src[p] !== 'r') return null;
  // An identifier ending in r (e.g. "bar r") must not be treated as a raw string.
  if (i > 0 && IDENT_PART.test(src[i - 1])) return null;
  let q = p + 1;
  let hashes = 0;
  while (src[q] === '#') {
    hashes++;
    q++;
  }
  if (src[q] !== '"') return null;
  return { hashes, contentStart: q + 1 };
}

function charLiteralEnd(src, i) {
  const n = src.length;
  if (i + 2 >= n) return -1;
  let j = i + 1;
  if (src[j] === '\\') {
    j++;
    // \xNN, \u{...}, \n, \', \\ ... — a bounded scan is enough.
    let guard = 0;
    while (j < n && src[j] !== "'" && src[j] !== '\n' && guard++ < 16) j++;
    if (src[j] === "'") return j + 1;
    return -1;
  }
  // Handle a single Unicode code point (possibly a surrogate pair).
  const cp = src.codePointAt(j);
  if (cp === undefined) return -1;
  j += cp > 0xffff ? 2 : 1;
  if (src[j] === "'") return j + 1;
  return -1;
}

/** True when `offset` sits inside a comment or string literal. */
function isInCommentOrString(original, masked, offset) {
  const check = (idx) => {
    if (idx < 0 || idx >= masked.length) return false;
    return masked[idx] === ' ' && !/\s/.test(original[idx]);
  };
  return check(offset) || check(offset - 1);
}

function isIdentStart(ch) {
  return !!ch && IDENT_START.test(ch);
}

function isIdentPart(ch) {
  return !!ch && IDENT_PART.test(ch);
}

/** Returns the identifier (or raw identifier) around `offset`. */
function wordAt(text, offset) {
  const n = text.length;
  let start = Math.min(offset, n);
  let end = start;

  // If the cursor is right after a word, include that word.
  if (start > 0 && !isIdentPart(text[start]) && isIdentPart(text[start - 1])) {
    start--;
    end = start + 1;
  }
  while (start > 0 && isIdentPart(text[start - 1])) start--;
  while (end < n && isIdentPart(text[end])) end++;
  if (start >= 2 && text[start - 1] === '#' && text[start - 2] === 'r') start -= 2;
  return { word: text.slice(start, end), start, end };
}

function wordRange(text, offset) {
  const w = wordAt(text, offset);
  return { start: w.start, end: w.end, word: w.word };
}

function lineStartAt(text, offset) {
  let i = Math.min(offset, text.length);
  while (i > 0 && text[i - 1] !== '\n') i--;
  return i;
}

function lineEndAt(text, offset) {
  let i = Math.min(offset, text.length);
  while (i < text.length && text[i] !== '\n') i++;
  return i;
}

/** Find matching close bracket, skipping strings/comments using a mask. */
function findMatchingForward(text, masked, openIndex) {
  const open = text[openIndex];
  const close = { '(': ')', '[': ']', '{': '}' }[open];
  if (!close) return -1;
  let depth = 0;
  for (let i = openIndex; i < masked.length; i++) {
    if (masked[i] === open) depth++;
    else if (masked[i] === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Find the matching opener for a closer at `closeIndex` (masked aware). */
function findMatchingBackward(text, masked, closeIndex) {
  const close = text[closeIndex];
  const open = { ')': '(', ']': '[', '}': '{' }[close];
  if (!open) return -1;
  let depth = 0;
  for (let i = closeIndex; i >= 0; i--) {
    if (masked[i] === close) depth++;
    else if (masked[i] === open) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Split on a separator at bracket depth zero. Angle brackets are tracked only
 * when they look like generics (not `->`, `<=`, `>=`).
 */
function splitTopLevel(text, sep = ',') {
  const parts = [];
  let start = 0;
  let round = 0;
  let square = 0;
  let curly = 0;
  let angle = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') round++;
    else if (c === ')') round = Math.max(0, round - 1);
    else if (c === '[') square++;
    else if (c === ']') square = Math.max(0, square - 1);
    else if (c === '{') curly++;
    else if (c === '}') curly = Math.max(0, curly - 1);
    else if (c === '<') {
      const prev = text[i - 1];
      const next = text[i + 1];
      if (prev !== '-' && next !== '=' && prev !== '=') angle++;
    } else if (c === '>') {
      const prev = text[i - 1];
      if (prev !== '-' && prev !== '=') angle = Math.max(0, angle - 1);
    } else if (c === sep && round === 0 && square === 0 && curly === 0 && angle === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = text.slice(start).trim();
  if (tail || parts.length) parts.push(tail);
  return parts.filter((p) => p.length > 0);
}

function stripGenerics(name) {
  return name.replace(/<.*$/s, '').trim();
}

function lastPathSegment(path) {
  const parts = path.split('::').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : path;
}

const TYPE_ALIASES = new Map([
  ['std::string::String', 'String'],
  ['alloc::string::String', 'String'],
  ['std::vec::Vec', 'Vec'],
  ['alloc::vec::Vec', 'Vec'],
  ['std::collections::HashMap', 'HashMap'],
  ['std::collections::HashSet', 'HashSet'],
  ['std::collections::BTreeMap', 'BTreeMap'],
  ['std::collections::BTreeSet', 'BTreeSet'],
  ['std::collections::VecDeque', 'VecDeque'],
  ['std::collections::BinaryHeap', 'BinaryHeap'],
  ['std::collections::LinkedList', 'LinkedList'],
  ['std::option::Option', 'Option'],
  ['core::option::Option', 'Option'],
  ['std::result::Result', 'Result'],
  ['core::result::Result', 'Result'],
  ['std::boxed::Box', 'Box'],
  ['alloc::boxed::Box', 'Box'],
  ['std::rc::Rc', 'Rc'],
  ['alloc::rc::Rc', 'Rc'],
  ['std::sync::Arc', 'Arc'],
  ['alloc::sync::Arc', 'Arc'],
  ['std::path::Path', 'Path'],
  ['std::path::PathBuf', 'PathBuf'],
  ['std::string::ToString', 'ToString'],
  ['std::borrow::Cow', 'Cow'],
  ['std::borrow::ToOwned', 'ToOwned'],
  ['std::io::Result', 'io::Result'],
  ['std::fmt::Result', 'fmt::Result'],
  ['std::sync::MutexGuard', 'MutexGuard'],
  ['std::sync::RwLockReadGuard', 'RwLockReadGuard'],
  ['std::sync::RwLockWriteGuard', 'RwLockWriteGuard'],
  ['std::cell::Ref', 'Ref'],
  ['std::cell::RefMut', 'RefMut']
]);

/**
 * Normalize a Rust type expression into { raw, base, args, refDepth }.
 * This is intentionally pragmatic: it handles the shapes that matter for
 * member completion, not every corner of the type grammar.
 */
function normalizeType(input) {
  let raw = String(input || '').replace(/\s+/g, ' ').trim();
  let s = raw;
  let refDepth = 0;

  // Strip `for<'a>` binders and surrounding parentheses.
  s = s.replace(/^for\s*<[^>]*>\s*/, '');
  for (let guard = 0; guard < 8; guard++) {
    s = s.trim();
    if (s.startsWith('(') && s.endsWith(')') && matchingOuterPair(s, '(', ')') === s.length - 1) {
      const inner = s.slice(1, -1).trim();
      if (!splitTopLevel(inner).some((x) => x.includes(':'))) {
        s = inner;
        continue;
      }
    }
    break;
  }

  while (s.startsWith('&')) {
    refDepth++;
    s = s.slice(1).trim();
    s = s.replace(/^'[A-Za-z_]\w*\s*/, '');
    if (s.startsWith('mut ')) s = s.slice(4).trim();
  }
  while (s.startsWith('*')) {
    s = s.slice(1).trim();
    s = s.replace(/^(const|mut)\s+/, '');
  }
  s = s.replace(/^dyn\s+/, '').replace(/^impl\s+/, '').trim();

  // Trailing `where` clauses / `as` casts should not be part of the type.
  s = s.replace(/\s+where\s+.*$/s, '').trim();

  let base = s;
  let args = [];
  let tuple = false;
  let array = false;

  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    const semi = topLevelIndexOf(inner, ';');
    if (semi !== -1) {
      array = true;
      base = 'array';
      args = splitTopLevel(inner.slice(0, semi));
    } else {
      base = 'slice';
      args = [inner];
    }
  } else if (s.startsWith('(') && s.endsWith(')') && matchingOuterPair(s, '(', ')') === s.length - 1) {
    tuple = true;
    base = 'tuple';
    args = splitTopLevel(s.slice(1, -1));
  } else {
    const g = splitOuterGenerics(s);
    if (g) {
      base = g.base;
      args = splitTopLevel(g.args);
    }
  }

  base = base.trim();
  const pathBase = lastPathSegment(base);
  base = TYPE_ALIASES.get(base) || TYPE_ALIASES.get(pathBase) || pathBase;
  base = base.replace(/^r#/, '');

  // Common aliases and reference types.
  if (base === '&str' || base === 'str') base = 'str';
  if (base === 'String' || base === 'str') {
    // Keep as-is.
  }
  if (base === 'Box' && args.length === 1) {
    const inner = normalizeType(args[0]);
    if (inner.base === 'str') {
      base = 'str';
      args = [];
    }
  }

  return { raw, base, args, refDepth, tuple, array };
}

function matchingOuterPair(s, open, close) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === open) depth++;
    else if (s[i] === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitOuterGenerics(s) {
  const lt = s.indexOf('<');
  if (lt === -1) return null;
  let depth = 0;
  for (let i = lt; i < s.length; i++) {
    const c = s[i];
    if (c === '<') {
      const prev = s[i - 1];
      if (prev === '-' || prev === '=') continue;
      depth++;
    } else if (c === '>') {
      const prev = s[i - 1];
      if (prev === '=') continue;
      depth--;
      if (depth === 0) {
        return { base: s.slice(0, lt), args: s.slice(lt + 1, i) };
      }
    }
  }
  // Unclosed generic list (often while the user is typing).
  return { base: s.slice(0, lt), args: s.slice(lt + 1).replace(/>\s*$/, '') };
}

function topLevelIndexOf(text, needle) {
  let round = 0;
  let square = 0;
  let curly = 0;
  let angle = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') round++;
    else if (c === ')') round--;
    else if (c === '[') square++;
    else if (c === ']') square--;
    else if (c === '{') curly++;
    else if (c === '}') curly--;
    else if (c === '<') angle++;
    else if (c === '>') angle--;
    else if (c === needle && round <= 0 && square <= 0 && curly <= 0 && angle <= 0) return i;
  }
  return -1;
}

/** Replace generic parameters ({T: 'String'}) in a type string. */
function substituteType(type, map) {
  if (!type || !map) return type;
  let out = String(type);
  for (const [key, value] of Object.entries(map)) {
    if (!value) continue;
    out = out.replace(new RegExp(`(^|[^A-Za-z0-9_])${escapeRegExp(key)}(?=$|[^A-Za-z0-9_])`, 'g'), (m, p) => p + value);
  }
  return out;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Extract a function's parameter list from its header, if present. */
function extractParenGroup(text, startIndex = 0) {
  for (let i = startIndex; i < text.length; i++) {
    if (text[i] === '(') {
      const end = findMatchingForward(text, text, i);
      if (end === -1) return null;
      return { start: i, end, content: text.slice(i + 1, end) };
    }
    if (text[i] === ';' || text[i] === '{') return null;
  }
  return null;
}

/**
 * Parse `name: Type` parameters, ignoring `self`.
 * Returns [{name, type, isSelf, raw}].
 */
function parseParams(paramText) {
  const parts = splitTopLevel(paramText || '');
  const out = [];
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    if (/^(?:&(?:\s*'[A-Za-z_]\w*)?\s*)?(?:mut\s+)?self\b/.test(p)) {
      out.push({ name: 'self', type: 'Self', isSelf: true, raw: p });
      continue;
    }
    const colon = topLevelIndexOf(p, ':');
    if (colon === -1) {
      // Pattern-only parameter (destructuring), best effort.
      const name = (p.match(/[A-Za-z_]\w*/) || [p])[0];
      out.push({ name, type: '', isSelf: false, raw: p });
      continue;
    }
    const left = p.slice(0, colon).trim();
    const type = p.slice(colon + 1).trim();
    const nameMatch = left.match(/([A-Za-z_]\w*)\s*$/);
    const name = nameMatch ? nameMatch[1] : left;
    out.push({ name, type, isSelf: false, raw: p });
  }
  return out;
}

/** Build a readable signature from parsed pieces. */
function formatSignature(name, params, ret, opts = {}) {
  const pre = [opts.async ? 'async ' : '', opts.unsafe ? 'unsafe ' : '', opts.const ? 'const ' : ''].join('');
  const paramText = (params || []).map((p) => (typeof p === 'string' ? p : p.raw || `${p.name}: ${p.type}`)).join(', ');
  const retText = ret && ret !== '()' ? ` -> ${ret}` : '';
  return `${pre}fn ${name}(${paramText})${retText}`;
}

function lineColAt(text, offset) {
  const before = text.slice(0, offset);
  const lines = before.split('\n');
  return { line: lines.length - 1, character: lines[lines.length - 1].length };
}

module.exports = {
  maskRust,
  isInCommentOrString,
  isIdentStart,
  isIdentPart,
  wordAt,
  wordRange,
  lineStartAt,
  lineEndAt,
  findMatchingForward,
  findMatchingBackward,
  splitTopLevel,
  topLevelIndexOf,
  stripGenerics,
  lastPathSegment,
  normalizeType,
  substituteType,
  escapeRegExp,
  extractParenGroup,
  parseParams,
  formatSignature,
  lineColAt
};
