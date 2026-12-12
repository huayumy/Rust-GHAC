'use strict';

/**
 * Conservative semantic highlighting for workspace-defined symbols.
 *
 * TextMate grammars cannot tell a user-defined struct from a random identifier;
 * this provider fills that gap (and helps when rust-analyzer is still indexing).
 * It deliberately only colors symbols that actually exist in the index.
 */

const { maskRust } = require('./text');
const { KEYWORDS, MACROS } = require('./keywords');

const TOKEN_TYPES = [
  'namespace',
  'class',
  'enum',
  'interface',
  'struct',
  'typeParameter',
  'parameter',
  'variable',
  'property',
  'enumMember',
  'event',
  'function',
  'method',
  'macro',
  'keyword',
  'modifier',
  'comment',
  'string',
  'number',
  'regexp',
  'operator',
  'decorator'
];

const TOKEN_MODIFIERS = [
  'declaration',
  'definition',
  'readonly',
  'static',
  'deprecated',
  'abstract',
  'async',
  'modification',
  'documentation',
  'defaultLibrary'
];

const TYPE_INDEX = Object.fromEntries(TOKEN_TYPES.map((t, i) => [t, i]));
const MODIFIER_INDEX = Object.fromEntries(TOKEN_MODIFIERS.map((m, i) => [m, i]));

const KEYWORD_SET = new Set(KEYWORDS.map(([k]) => k));

function computeSemanticTokens(text, index) {
  if (!index || !text) return [];
  const masked = maskRust(text);
  const lineStarts = buildLineStarts(text);
  const tokens = [];
  const re = /\br#[A-Za-z_]\w*|[A-Za-z_]\w*/g;
  let match;

  const typeByName = index.types;
  const itemsByName = index.itemsByName;

  while ((match = re.exec(masked))) {
    const raw = match[0];
    const name = raw.replace(/^r#/, '');
    if (KEYWORD_SET.has(name)) continue;
    const start = match.index;
    const end = start + raw.length;
    const line = lineAt(lineStarts, start);
    const startChar = start - lineStarts[line];
    const prev = masked[start - 1] || '';
    const next = masked[end] || '';
    const prev2 = masked.slice(Math.max(0, start - 2), start);
    const token = classify(name, { prev, prev2, next, line: line + 1, index, typeByName, itemsByName, text, start });
    if (!token) continue;
    tokens.push({
      line,
      startChar,
      length: raw.length,
      type: token.type,
      modifiers: token.modifiers,
      declaration: token.declaration
    });
  }

  return encode(tokens);
}

function classify(name, ctx) {
  const { prev, prev2, next, line, index, typeByName, itemsByName } = ctx;
  const items = itemsByName.get(name) || [];
  const type = typeByName.get(name);
  const isDecl = items.some((i) => i.line === line) || (type && type.line === line);

  if (next === '!') {
    if (items.some((i) => i.kind === 'macro') || MACROS[name]) {
      return makeToken('macro', isDecl ? ['declaration'] : []);
    }
  }

  if (type) {
    const typeToken =
      type.kind === 'enum'
        ? 'enum'
        : type.kind === 'trait'
          ? 'interface'
          : type.kind === 'union'
            ? 'struct'
            : type.kind === 'type'
              ? 'typeParameter'
              : 'struct';
    return makeToken(typeToken, isDecl ? ['declaration'] : []);
  }

  if (items.length) {
    const item = items[0];
    if (item.kind === 'function') {
      const mods = isDecl ? ['declaration'] : [];
      if (item.isAsync) mods.push('async');
      return makeToken('function', mods);
    }
    if (item.kind === 'macro') return makeToken('macro', isDecl ? ['declaration'] : []);
    if (item.kind === 'constant') return makeToken('variable', isDecl ? ['declaration', 'readonly'] : ['readonly']);
    if (item.kind === 'static') return makeToken('variable', isDecl ? ['declaration', 'static'] : ['static']);
    if (item.kind === 'module' || item.kind === 'external_crate') return makeToken('namespace', isDecl ? ['declaration'] : []);
    if (item.kind === 'type') return makeToken('typeParameter', isDecl ? ['declaration'] : []);
    if (item.kind === 'struct' || item.kind === 'enum' || item.kind === 'trait') {
      return makeToken(item.kind === 'trait' ? 'interface' : item.kind, isDecl ? ['declaration'] : []);
    }
  }

  // Enum variant at `Enum::Variant`.
  if (prev2 === '::') {
    const typeName = pathBefore(ctx.start, ctx.text);
    const owner = typeName && (typeByName.get(typeName) || (ctx.index.getType && ctx.index.getType(typeName)));
    if (owner && (owner.variants || []).some((v) => (typeof v === 'string' ? v : v.name) === name)) {
      return makeToken('enumMember', []);
    }
  }

  return null;
}

function pathBefore(start, text) {
  const before = text.slice(0, start).replace(/::$/, '');
  const m = /([A-Za-z_]\w*)\s*::$/.exec(before);
  return m ? m[1] : '';
}

function makeToken(type, modifiers) {
  return { type, modifiers, declaration: modifiers.includes('declaration') };
}

function encode(tokens) {
  tokens.sort((a, b) => (a.line - b.line) || (a.startChar - b.startChar));
  const data = [];
  let prevLine = 0;
  let prevChar = 0;
  let lastEnd = -1;
  for (const token of tokens) {
    if (!token.length) continue;
    if (token.line === prevLine && token.startChar < lastEnd) continue;
    let mask = 0;
    for (const mod of token.modifiers || []) {
      const bit = MODIFIER_INDEX[mod];
      if (bit != null) mask |= 1 << bit;
    }
    const deltaLine = token.line - prevLine;
    const deltaStart = deltaLine === 0 ? token.startChar - prevChar : token.startChar;
    data.push(deltaLine, deltaStart, token.length, TYPE_INDEX[token.type] || 0, mask);
    prevLine = token.line;
    prevChar = token.startChar;
    lastEnd = token.startChar + token.length;
  }
  return data;
}

function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

function lineAt(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(0, hi);
}

module.exports = {
  computeSemanticTokens,
  SEMANTIC_LEGEND: { tokenTypes: TOKEN_TYPES, tokenModifiers: TOKEN_MODIFIERS }
};
