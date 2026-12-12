'use strict';

/**
 * Cursor-context detection: "am I after a dot, inside a use path, in an
 * attribute, ...?". Kept pure for testability.
 */

const {
  maskRust,
  isInCommentOrString,
  wordAt,
  lineStartAt,
  findMatchingBackward,
  splitTopLevel
} = require('./text');

function getContext(text, offset, index, filePath) {
  const source = String(text || '');
  const masked = maskRust(source);
  const pos = Math.max(0, Math.min(offset, source.length));
  const base = {
    kind: 'none',
    offset: pos,
    masked,
    prefix: '',
    wordStart: pos,
    wordEnd: pos,
    lineStart: lineStartAt(source, pos),
    filePath
  };

  if (isInCommentOrString(source, masked, pos) || isInCommentOrString(source, masked, Math.max(0, pos - 1))) {
    return base;
  }

  const before = source.slice(0, pos);
  const maskedBefore = masked.slice(0, pos);
  const lineStart = base.lineStart;
  const lineBefore = maskedBefore.slice(lineStart);
  const word = wordAt(source, pos);
  base.prefix = word.word;
  base.wordStart = word.start;
  base.wordEnd = word.end;
  base.maskedBefore = maskedBefore;

  // `#[derive(Cl|` and `#[cfg(te|`
  const derive = /derive\s*\(([^)]*)$/.exec(lineBefore);
  if (derive) {
    const inner = derive[1];
    const last = inner.split(',').pop().trim();
    base.kind = 'derive';
    base.prefix = last;
    return base;
  }
  const cfg = /\bcfg\s*\(([^)]*)$/.exec(lineBefore);
  if (cfg) {
    const inner = cfg[1];
    const last = inner.split(',').pop().trim();
    base.kind = 'cfg';
    base.prefix = last;
    return base;
  }
  // Incomplete attribute: the last `#[` is not closed.
  const attrOpen = maskedBefore.lastIndexOf('#[');
  const attrOpenInner = maskedBefore.lastIndexOf('#![');
  const open = Math.max(attrOpen, attrOpenInner);
  if (open !== -1 && maskedBefore.indexOf(']', open) === -1 && !maskedBefore.slice(open, pos).includes('\n')) {
    base.kind = 'attribute';
    base.prefix = (maskedBefore.slice(open + (maskedBefore[open + 1] === '!' ? 3 : 2)) || '').trim();
    return base;
  }

  // `use ...` statement.
  const useCtx = detectUseContext(maskedBefore, source, pos);
  if (useCtx) {
    Object.assign(base, useCtx);
    return base;
  }

  // Path completion `foo::bar::|`.
  const pathCtx = detectPathContext(maskedBefore, source, pos);
  if (pathCtx) {
    Object.assign(base, pathCtx);
    return base;
  }

  // Field access `expr.` — avoid ranges (`..`), floats (`1.`) and `?` false hits.
  const dotCtx = detectDotContext(maskedBefore, source, pos);
  if (dotCtx) {
    Object.assign(base, dotCtx);
    return base;
  }

  // Struct literal field completion: `Foo { |` / `Foo { a: 1, |`
  const fieldCtx = detectFieldContext(maskedBefore, pos);
  if (fieldCtx) {
    Object.assign(base, fieldCtx);
    return base;
  }

  base.kind = 'normal';
  return base;
}

function detectUseContext(maskedBefore, source, pos) {
  const start = statementStart(maskedBefore, pos);
  const segment = maskedBefore.slice(start);
  const m = /^\s*(?:pub(?:\s*\([^)]*\))?\s+)?use\s+([\s\S]*)$/.exec(segment);
  if (!m) return null;
  const body = m[1];
  if (body.includes(';')) return null;
  const brace = body.lastIndexOf('{');
  const close = body.lastIndexOf('}');
  if (brace !== -1 && brace > close) {
    const basePath = body.slice(0, brace).replace(/::$/, '').trim();
    const inside = body.slice(brace + 1);
    const current = inside.split(',').pop().trim();
    const currentSegments = parsePathSegments(current.includes('::') ? current.slice(0, current.lastIndexOf('::')) : '');
    const prefix = current.includes('::') ? current.split('::').pop().trim() : current;
    return {
      kind: 'use',
      useBase: [...parsePathSegments(basePath), ...currentSegments],
      useBraces: true,
      prefix,
      useBody: body
    };
  }
  const cleaned = body.trim().replace(/\s+as\s+\w*$/, '').trim();
  const trailingColons = /::\s*$/.test(cleaned);
  const prefix = (cleaned.match(/[A-Za-z_]\w*$/) || [''])[0];
  const withoutPrefix = prefix ? cleaned.slice(0, cleaned.length - prefix.length) : cleaned;
  const path = parsePathSegments(withoutPrefix.replace(/::\s*$/, ''));
  return {
    kind: 'use',
    useBase: path,
    useBraces: false,
    prefix: trailingColons ? '' : prefix,
    useBody: body,
    useTrailingColons: trailingColons
  };
}

function detectPathContext(maskedBefore, source, pos) {
  const m = /((?:[A-Za-z_]\w*|crate|self|super)(?:::[A-Za-z_]\w*)*)\s*::\s*([A-Za-z_]\w*)?$/.exec(maskedBefore);
  if (!m) return null;
  const segments = m[1].split('::').filter(Boolean);
  return {
    kind: 'path',
    pathSegments: segments,
    prefix: m[2] || '',
    pathRaw: m[1]
  };
}

function detectDotContext(maskedBefore, source, pos) {
  const m = /\.\s*([A-Za-z_]\w*)?$/.exec(maskedBefore);
  if (!m) return null;
  const dotIndex = maskedBefore.length - m[0].length;
  if (dotIndex > 0 && maskedBefore[dotIndex - 1] === '.') return null;
  if (dotIndex > 0 && /\d/.test(maskedBefore[dotIndex - 1]) && /^\d*$/.test(m[1] || '')) return null;
  const receiver = extractReceiver(maskedBefore, dotIndex);
  if (!receiver) return null;
  return {
    kind: 'member',
    receiver,
    prefix: m[1] || ''
  };
}

/** Walk left from the dot and recover the receiver expression. */
function extractReceiver(masked, dotIndex) {
  let i = dotIndex - 1;
  let start = i + 1;
  const isIdent = (c) => /[A-Za-z0-9_]/.test(c || '');

  while (i >= 0) {
    const c = masked[i];
    if (c === ')' || c === ']' || c === '}') {
      const open = findMatchingBackward(masked, masked, i);
      if (open === -1) break;
      start = open;
      i = open - 1;
      // Include a function/method name before the group.
      while (i >= 0 && /[A-Za-z0-9_]/.test(masked[i])) i--;
      if (i >= 0 && masked[i] === '!' && /[A-Za-z0-9_]/.test(masked[i - 1] || '')) i--;
      continue;
    }
    if (c === '>') {
      // Turbofish / generic argument list.
      let depth = 0;
      let j = i;
      for (; j >= 0; j--) {
        if (masked[j] === '>') depth++;
        else if (masked[j] === '<') {
          depth--;
          if (depth === 0) break;
        }
      }
      if (j < 0) break;
      i = j - 1;
      start = j;
      continue;
    }
    if (isIdent(c) || c === '.' || c === ':' || c === '#' || c === '_') {
      start = i;
      i--;
      continue;
    }
    if (c === '?' || c === "'") {
      start = i;
      i--;
      continue;
    }
    if (c === '&' || c === '*') {
      const prev = masked[i - 1];
      if (i === 0 || /[\s=,;({[!+\-*/%<>|]/.test(prev || '')) {
        start = i;
        i--;
        continue;
      }
    }
    if (/\s/.test(c)) {
      // Allow whitespace only in `& mut x` style prefixes.
      let j = i;
      while (j >= 0 && /\s/.test(masked[j])) j--;
      if (j >= 0 && (masked[j] === '&' || masked[j] === '*')) {
        i = j;
        continue;
      }
      break;
    }
    break;
  }

  start = Math.max(0, start);
  if (start >= 2 && masked[start - 1] === '#' && masked[start - 2] === 'r') start -= 2;
  let receiver = masked.slice(start, dotIndex).trim();
  // Remove a leading keyword that may precede an expression.
  receiver = receiver.replace(/^return\s+/, '').replace(/^move\s+/, '');
  if (!receiver) return null;
  return receiver;
}

function detectFieldContext(maskedBefore, pos) {
  // Find the innermost unclosed `{` and see whether it is a struct literal.
  let depth = 0;
  let open = -1;
  for (let i = maskedBefore.length - 1; i >= 0; i--) {
    const c = maskedBefore[i];
    if (c === '}') depth++;
    else if (c === '{') {
      if (depth === 0) {
        open = i;
        break;
      }
      depth--;
    }
  }
  if (open === -1) return null;
  const beforeBrace = maskedBefore.slice(0, open);
  if (/\b(?:impl|struct|enum|union|trait|fn|mod)\b[^{};]*$/.test(beforeBrace)) return null;
  if (/->\s*[^;{}]*$/.test(beforeBrace)) return null;
  const m = /((?:[A-Z][A-Za-z0-9_]*)(?:::[A-Za-z_]\w*)*)\s*$/.exec(beforeBrace);
  if (!m) return null;
  const inside = maskedBefore.slice(open + 1);
  const lastComma = inside.lastIndexOf(',');
  const prefix = inside.slice(lastComma + 1).trim();
  if (prefix && !/^[A-Za-z_]\w*$/.test(prefix)) return null;
  return {
    kind: 'field',
    structName: m[1].split('::').pop(),
    prefix
  };
}

function statementStart(masked, pos) {
  for (let i = pos - 1; i >= 0; i--) {
    const c = masked[i];
    if (c === ';' || c === '{' || c === '}') return i + 1;
  }
  return 0;
}

function parsePathSegments(path) {
  return String(path || '')
    .split('::')
    .map((s) => s.trim().replace(/<.*$/, ''))
    .filter((s) => /^[A-Za-z_]\w*$/.test(s));
}

/** Extract the active parameter index of a call at `offset`, for signature help. */
function callContext(text, offset) {
  const masked = maskRust(text);
  const pos = Math.min(offset, text.length);
  let depth = 0;
  let open = -1;
  for (let i = pos - 1; i >= 0; i--) {
    const c = masked[i];
    if (c === ')') depth++;
    else if (c === '(') {
      if (depth === 0) {
        open = i;
        break;
      }
      depth--;
    } else if (c === ';' || c === '{' || c === '}') {
      break;
    }
  }
  if (open === -1) return null;
  let activeParameter = 0;
  let round = 0;
  let square = 0;
  let curly = 0;
  for (let i = open + 1; i < pos; i++) {
    const c = masked[i];
    if (c === '(') round++;
    else if (c === ')') round--;
    else if (c === '[') square++;
    else if (c === ']') square--;
    else if (c === '{') curly++;
    else if (c === '}') curly--;
    else if (c === ',' && round === 0 && square === 0 && curly === 0) activeParameter++;
  }
  const before = masked.slice(0, open);
  const m = /((?:[A-Za-z_]\w*)(?:::[A-Za-z_]\w*)*)\s*$/.exec(before);
  const callee = m ? m[1] : '';
  const calleeStart = m ? m.index : -1;
  return { open, activeParameter, callee, calleeStart };
}

module.exports = {
  getContext,
  extractReceiver,
  detectUseContext,
  detectPathContext,
  detectDotContext,
  callContext,
  parsePathSegments
};
