'use strict';

/**
 * A pragmatic Rust source parser used for completion indexing and semantic
 * highlighting. It recovers items, impl blocks, fields, enum variants, module
 * paths and doc comments without requiring a full compiler front-end.
 */

const {
  maskRust,
  splitTopLevel,
  findMatchingForward,
  normalizeType,
  parseParams,
  topLevelIndexOf,
  lineColAt
} = require('./text');
const { PRIMITIVES } = require('./keywords');

const DOC_LINE = /^\s*(?:\/\/\/|\/\/!|#\[|#!\[)/;

const ITEM_PATTERNS = [
  {
    kind: 'function',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?(?:default\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?(?:extern\s+"[^"\n]*"\s+)?fn\s+([A-Za-z_]\w*)/gm
  },
  {
    kind: 'struct',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?struct\s+([A-Za-z_]\w*)/gm
  },
  {
    kind: 'enum',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?enum\s+([A-Za-z_]\w*)/gm
  },
  {
    kind: 'trait',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?(?:unsafe\s+)?(?:auto\s+)?trait\s+([A-Za-z_]\w*)/gm
  },
  {
    kind: 'union',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?union\s+([A-Za-z_]\w*)/gm
  },
  {
    kind: 'impl',
    re: /^[ \t]*(?:unsafe\s+)?impl\b/gm
  },
  {
    kind: 'module',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?mod\s+([A-Za-z_]\w*)/gm
  },
  {
    kind: 'type',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?type\s+([A-Za-z_]\w*)/gm
  },
  {
    kind: 'constant',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?const\s+([A-Za-z_]\w*)\s*:/gm
  },
  {
    kind: 'static',
    re: /^[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?static\s+(?:mut\s+)?([A-Za-z_]\w*)\s*:/gm
  },
  {
    kind: 'macro',
    re: /^[ \t]*macro_rules!\s*([A-Za-z_]\w*)/gm
  },
  {
    kind: 'external_crate',
    re: /^[ \t]*extern\s+crate\s+([A-Za-z_]\w*)/gm
  },
  {
    // Fallback for `impl Foo { fn new(...) {} }` written on a single line.
    kind: 'function',
    offset: (m) => (/^[;{}]/.test(m[0]) ? 1 : 0),
    re: /(?:^|[;{}])[ \t]*(?:pub(?:\s*\([^)\n]*\))?\s+)?(?:default\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?(?:extern\s+"[^"\n]*"\s+)?fn\s+([A-Za-z_]\w*)/gm
  }
];

function parseRustFile(filePath, text, options = {}) {
  const source = String(text || '');
  const masked = maskRust(source);
  const lines = source.split('\n');
  const lineStarts = computeLineStarts(masked);
  const modulePath = options.modulePath || modulePathForFile(filePath);
  const raw = [];
  const seen = new Set();

  for (const pattern of ITEM_PATTERNS) {
    pattern.re.lastIndex = 0;
    let match;
    while ((match = pattern.re.exec(masked))) {
      const start = match.index + (pattern.offset ? pattern.offset(match) : 0);
      const name = pattern.kind === 'impl' ? '' : match[1];
      const key = `${pattern.kind}:${start}:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const afterName = pattern.kind === 'impl' ? start + match[0].length : match.index + match[0].length;
      const item = buildItem({
        source,
        masked,
        kind: pattern.kind,
        name,
        start,
        afterName,
        lineStarts,
        modulePath
      });
      if (item) raw.push(item);
    }
  }

  raw.sort((a, b) => a.start - b.start);

  // Establish containment. Items inside functions, macros or const initializers
  // are local and must not pollute workspace completion.
  for (const item of raw) {
    item.parent = null;
    for (const other of raw) {
      if (other === item) continue;
      if (other.bodyStart == null || other.bodyEnd == null) continue;
      if (item.start > other.bodyStart && item.start < other.bodyEnd) {
        if (!item.parent || other.bodyStart > item.parent.bodyStart) item.parent = other;
      }
    }
  }

  const kept = raw.filter((item) => {
    let p = item.parent;
    while (p) {
      if (p.kind === 'function' || p.kind === 'macro' || p.kind === 'constant' || p.kind === 'static') {
        return false;
      }
      p = p.parent;
    }
    return true;
  });

  for (const item of kept) {
    item.filePath = filePath;
    item.fileModulePath = modulePath;
  }
  linkChildren(kept);

  const types = new Map();
  const impls = [];
  const modules = new Set();
  const items = [];

  const ensureType = (name, kind, file, line, docs) => {
    if (!name || !/^[A-Za-z_]\w*$/.test(name)) return null;
    if (!types.has(name)) {
      types.set(name, {
        name,
        kind: kind || 'struct',
        generics: [],
        fields: [],
        variants: [],
        methods: [],
        assoc: [],
        traits: [],
        docs: docs || '',
        filePath: file,
        line: line || 1,
        modulePath
      });
    }
    return types.get(name);
  };

  for (const item of kept) {
    if (item.kind === 'impl') {
      impls.push(item);
      continue;
    }
    if (item.kind === 'module') {
      if (item.bodyStart != null) modules.add(item.name);
      items.push(item);
      continue;
    }
    if (item.kind === 'external_crate') {
      items.push(item);
      continue;
    }
    items.push(item);

    if (['struct', 'enum', 'union', 'trait'].includes(item.kind)) {
      const type = ensureType(item.name, item.kind, filePath, item.line, item.docs);
      if (!type) continue;
      type.modulePath = item.modulePath;
      if (item.kind === 'struct' || item.kind === 'union') {
        type.fields = item.fields || [];
        type.generics = item.generics || [];
      } else if (item.kind === 'enum') {
        type.variants = item.variants || [];
        type.generics = item.generics || [];
      } else if (item.kind === 'trait') {
        type.generics = item.generics || [];
        type.isTrait = true;
      }
      type.line = item.line;
      type.filePath = item.filePath || filePath;
      type.kind = item.kind;
    }
  }

  // Attach methods and associated items from impl blocks.
  for (const impl of impls) {
    impl.filePath = filePath;
    impl.fileModulePath = modulePath;
    const parsed = parseImplHeader(impl.header || '', impl.maskedHeader || '');
    if (!parsed || !parsed.typeName) continue;
    const type = ensureType(parsed.typeName, 'struct', filePath, impl.line, '');
    if (!type) continue;
    type.modulePath = type.modulePath || impl.modulePath;
    if (parsed.traitName && !type.traits.includes(parsed.traitName)) type.traits.push(parsed.traitName);
    impl.implInfo = parsed;

    for (const child of impl.children || []) {
      if (child.kind === 'function') {
        child.filePath = filePath;
        const method = methodFromItem(child, parsed);
        if (!method) continue;
        if (method.isSelf) {
          if (!type.methods.some((x) => x.name === method.name && x.traitName === method.traitName)) type.methods.push(method);
        } else {
          if (!type.assoc.some((x) => x.name === method.name && x.traitName === method.traitName)) type.assoc.push(method);
        }
      } else if (child.kind === 'constant' || child.kind === 'static') {
        type.assoc.push({
          name: child.name,
          kind: 'constant',
          type: child.type || '',
          signature: child.signature,
          docs: child.docs,
          traitName: parsed.traitName,
          isSelf: false
        });
      } else if (child.kind === 'type') {
        type.assoc.push({
          name: child.name,
          kind: 'type',
          signature: child.signature,
          docs: child.docs,
          traitName: parsed.traitName,
          isSelf: false
        });
      }
    }
  }

  // Trait methods/associated items.
  for (const item of items) {
    if (item.kind !== 'trait') continue;
    const type = types.get(item.name);
    if (!type) continue;
    for (const child of item.children || []) {
      if (child.kind === 'function') {
        child.filePath = filePath;
        const method = methodFromItem(child, { typeName: item.name, traitName: item.name });
        if (!method) continue;
        type.methods.push(method);
      } else if (child.kind === 'constant' || child.kind === 'static' || child.kind === 'type') {
        type.assoc.push({ name: child.name, kind: child.kind === 'type' ? 'type' : 'constant', type: child.type || '', signature: child.signature, docs: child.docs });
      }
    }
  }

  // Derive traits from attributes.
  for (const item of items) {
    if (!['struct', 'enum', 'union'].includes(item.kind)) continue;
    const type = types.get(item.name);
    if (!type) continue;
    for (const derive of item.derives || []) {
      if (!type.traits.includes(derive)) type.traits.push(derive);
    }
  }

  // Stable order for deterministic completion.
  for (const type of types.values()) {
    type.methods.sort((a, b) => a.name.localeCompare(b.name));
    type.assoc.sort((a, b) => a.name.localeCompare(b.name));
  }

  return {
    filePath,
    modulePath,
    text: source,
    masked,
    lineStarts,
    items,
    impls,
    types,
    modules: Array.from(modules)
  };
}

function computeLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

function buildItem(ctx) {
  const { source, masked, kind, name, start, afterName, lineStarts } = ctx;
  const line = lineIndexAt(lineStarts, start);
  const lineEnd = lineStarts[line + 1] != null ? lineStarts[line + 1] - 1 : source.length;
  const endInfo = findItemEnd(masked, afterName, kind);
  const end = endInfo.end;
  const bodyStart = endInfo.bodyStart;
  const bodyEnd = endInfo.bodyEnd;
  const headerRangeEnd = bodyStart != null ? bodyStart : end;
  const header = collapse(source.slice(start, headerRangeEnd)).trim();
  const maskedHeader = collapse(masked.slice(start, headerRangeEnd)).trim();
  const docsInfo = collectDocs(source.split('\n'), line, start);
  const doc = docsInfo.doc;
  const attrs = docsInfo.attrs;
  const derives = parseDerives(attrs);

  const item = {
    kind,
    name,
    start,
    end: bodyEnd != null ? bodyEnd + 1 : end,
    line: line + 1,
    column: start - lineStarts[line] + 1,
    endLine: lineIndexAt(lineStarts, bodyEnd != null ? bodyEnd : end) + 1,
    header,
    maskedHeader,
    signature: header,
    params: [],
    generics: [],
    type: '',
    returnType: '',
    docs: doc,
    attrs,
    derives,
    filePath: null,
    bodyStart,
    bodyEnd,
    bodyText: bodyStart != null ? source.slice(bodyStart + 1, bodyEnd) : '',
    maskedBody: bodyStart != null ? masked.slice(bodyStart + 1, bodyEnd) : '',
    parent: null,
    children: [],
    modulePath: null,
    visibility: visibilityOf(header),
    isAsync: /\basync\s+fn\b/.test(maskedHeader),
    isUnsafe: /\bunsafe\s+fn\b/.test(maskedHeader),
    isConstFn: /\bconst\s+fn\b/.test(maskedHeader)
  };

  if (kind === 'function') {
    const sig = parseFnSignature(header, maskedHeader);
    Object.assign(item, sig);
  } else if (kind === 'struct' || kind === 'union') {
    item.generics = parseGenerics(header);
    item.fields = parseStructFields(item, header, masked);
  } else if (kind === 'enum') {
    item.generics = parseGenerics(header);
    item.variants = parseEnumVariants(item);
  } else if (kind === 'trait') {
    item.generics = parseGenerics(header);
  } else if (kind === 'impl') {
    item.header = header;
    item.maskedHeader = maskedHeader;
  } else if (kind === 'module') {
    // `mod foo;` vs `mod foo { ... }`.
    item.isInline = bodyStart != null;
  } else if (kind === 'type' || kind === 'constant' || kind === 'static') {
    const eq = topLevelIndexOf(header, '=');
    const colon = topLevelIndexOf(header, ':');
    if (colon !== -1) item.type = header.slice(colon + 1, eq !== -1 ? eq : header.length).trim();
    item.signature = header.replace(/\s*=\s*[\s\S]*$/, '').trim();
  } else if (kind === 'macro') {
    item.signature = header;
  }

  return item;
}

function findItemEnd(masked, from, kind) {
  const startsWithBody = ['function', 'impl', 'struct', 'enum', 'trait', 'union', 'module', 'macro'].includes(kind);
  let round = 0;
  let square = 0;
  let angle = 0;
  let curly = 0;

  for (let i = from; i < masked.length; i++) {
    const c = masked[i];
    if (c === '(') round++;
    else if (c === ')') round = Math.max(0, round - 1);
    else if (c === '[') square++;
    else if (c === ']') square = Math.max(0, square - 1);
    else if (c === '<') {
      const prev = masked[i - 1];
      const next = masked[i + 1];
      if (prev !== '-' && prev !== '=' && next !== '=') angle++;
    } else if (c === '>') {
      const prev = masked[i - 1];
      if (prev !== '-' && prev !== '=') angle = Math.max(0, angle - 1);
    } else if (c === '{' && round === 0 && square === 0 && angle === 0) {
      if (startsWithBody) {
        const bodyEnd = findMatchingForward(masked, masked, i);
        if (bodyEnd === -1) return { end: i + 1, bodyStart: i, bodyEnd: null };
        return { end: bodyEnd + 1, bodyStart: i, bodyEnd };
      }
      curly++;
    } else if (c === '}') {
      curly = Math.max(0, curly - 1);
    } else if (c === ';' && round === 0 && square === 0 && angle === 0 && curly === 0) {
      return { end: i + 1, bodyStart: null, bodyEnd: null };
    }
  }

  // No terminator: consume the rest of the line.
  const lineEnd = masked.indexOf('\n', from);
  return { end: lineEnd === -1 ? masked.length : lineEnd, bodyStart: null, bodyEnd: null };
}

function parseFnSignature(header, maskedHeader) {
  const nameMatch = /\bfn\s+([A-Za-z_]\w*)/.exec(maskedHeader || header);
  const name = nameMatch ? nameMatch[1] : '';
  const generics = parseGenerics(header);
  const paren = findParamGroup(header, nameMatch ? nameMatch.index + nameMatch[0].length : 0);
  const params = paren ? parseParams(paren.content) : [];
  let returnType = '';
  if (paren) {
    let rest = header.slice(paren.end + 1).trim();
    const whereIdx = findTopLevelWord(rest, 'where');
    if (whereIdx !== -1) rest = rest.slice(0, whereIdx).trim();
    const arrow = rest.indexOf('->');
    if (arrow !== -1) returnType = rest.slice(arrow + 2).trim().replace(/[;{]\s*$/, '').trim();
  }
  const signature = buildSignatureText(header, params, returnType);
  return {
    name,
    generics,
    params,
    returnType,
    signature,
    isAsync: /\basync\s+fn\b/.test(maskedHeader || header),
    isUnsafe: /\bunsafe\s+fn\b/.test(maskedHeader || header),
    isConstFn: /\bconst\s+fn\b/.test(maskedHeader || header)
  };
}

function findParamGroup(text, from) {
  for (let i = from; i < text.length; i++) {
    if (text[i] === '(') {
      const end = findMatchingForward(text, text, i);
      if (end !== -1) return { start: i, end, content: text.slice(i + 1, end) };
      return null;
    }
    if (text[i] === ';' || text[i] === '{') return null;
  }
  return null;
}

function findTopLevelWord(text, word) {
  let round = 0;
  let square = 0;
  let angle = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') round++;
    else if (c === ')') round--;
    else if (c === '[') square++;
    else if (c === ']') square--;
    else if (c === '<') angle++;
    else if (c === '>') angle--;
    else if (c === 'w' && round === 0 && square === 0 && angle === 0) {
      if (text.startsWith(word, i) && !/[A-Za-z0-9_]/.test(text[i - 1] || '') && !/[A-Za-z0-9_]/.test(text[i + word.length] || '')) return i;
    }
  }
  return -1;
}

function buildSignatureText(header, params, returnType) {
  const nameMatch = /\bfn\s+([A-Za-z_]\w*)/.exec(header);
  const name = nameMatch ? nameMatch[1] : '';
  const pre = [];
  if (/\basync\s+fn\b/.test(header)) pre.push('async');
  if (/\bunsafe\s+fn\b/.test(header)) pre.push('unsafe');
  if (/\bconst\s+fn\b/.test(header)) pre.push('const');
  const paramText = params.map((p) => p.raw).join(', ');
  const ret = returnType && returnType !== '()' ? ` -> ${returnType}` : '';
  return `${pre.length ? pre.join(' ') + ' ' : ''}fn ${name}(${paramText})${ret}`;
}

function parseGenerics(header) {
  const fn = /\bfn\s+[A-Za-z_]\w*\s*<([^>{};]*)>/.exec(header);
  if (fn) return splitTopLevel(fn[1]);
  const impl = /^\s*(?:unsafe\s+)?impl\s*<([^>{};]*)>/.exec(header);
  if (impl) return splitTopLevel(impl[1]);
  const named = /\b(?:struct|enum|union|trait)\s+[A-Za-z_]\w*\s*<([^>{};]*)>/.exec(header);
  if (named) return splitTopLevel(named[1]);
  return [];
}

function parseStructFields(item, header, masked) {
  if (!item.maskedBody) {
    // Tuple struct: struct Foo(T1, T2);
    const nameMatch = /\bstruct\s+[A-Za-z_]\w*\s*<[^>]*>?/.exec(header);
    const from = nameMatch ? nameMatch.index + nameMatch[0].length : 0;
    const paren = findParamGroup(header, from);
    if (!paren) return [];
    return splitTopLevel(paren.content).map((raw, index) => {
      const p = raw.trim();
      const nameMatch2 = /(?:pub(?:\([^)]*\))?\s+)?([A-Za-z_]\w*)\s*:\s*(.+)$/s.exec(p);
      if (nameMatch2) return { name: nameMatch2[1], type: nameMatch2[2].trim(), tuple: false, index };
      return { name: String(index), type: p.replace(/^pub(?:\([^)]*\))?\s+/, '').trim(), tuple: true, index };
    });
  }

  const fields = [];
  let tuples = 0;
  for (const part of splitTopLevel(item.maskedBody)) {
    const raw = part.replace(/^[\s\S]*?(?=(?:pub\b|#\[|r#|[A-Za-z_]))/, '').trim();
    if (!raw) continue;
    // Skip nested items accidentally captured (rare).
    if (/^(?:fn|impl|struct|enum|trait|type|const|static|use|mod)\b/.test(raw)) continue;
    const cleaned = raw.replace(/^(?:#\[[^\]]*\]\s*)*/, '').replace(/^pub(?:\s*\([^)]*\))?\s+/, '').trim();
    const colon = topLevelIndexOf(cleaned, ':');
    if (colon === -1) continue;
    const name = cleaned.slice(0, colon).replace(/^r#/, '').trim();
    const type = cleaned.slice(colon + 1).replace(/,?\s*$/, '').trim();
    if (!/^[A-Za-z_]\w*$/.test(name)) {
      // Tuple-struct style field inside a named struct body: ignore.
      continue;
    }
    fields.push({ name, type, tuple: false, index: tuples++ });
  }
  return fields;
}

function parseEnumVariants(item) {
  if (!item.maskedBody) return [];
  const variants = [];
  for (const part of splitTopLevel(item.maskedBody)) {
    const raw = part.replace(/^(?:#\[[^\]]*\]\s*)*/, '').trim();
    if (!raw) continue;
    const m = /^([A-Za-z_]\w*)\s*(?:\(([\s\S]*)\)|\{([\s\S]*)\})?/.exec(raw);
    if (!m) continue;
    const variant = { name: m[1], fields: [], tuple: false, docs: '' };
    if (m[2] != null) {
      variant.tuple = true;
      variant.fields = splitTopLevel(m[2]).map((t, index) => ({ name: String(index), type: t.trim(), tuple: true, index }));
    } else if (m[3] != null) {
      variant.fields = splitTopLevel(m[3])
        .map((t, index) => {
          const cleaned = t.replace(/^(?:#\[[^\]]*\]\s*)*/, '').replace(/^pub(?:\s*\([^)]*\))?\s+/, '').trim();
          const colon = topLevelIndexOf(cleaned, ':');
          if (colon === -1) return null;
          return { name: cleaned.slice(0, colon).trim(), type: cleaned.slice(colon + 1).trim(), tuple: false, index };
        })
        .filter(Boolean);
    }
    variants.push(variant);
  }
  return variants;
}

function methodFromItem(item, implInfo) {
  if (!item || item.kind !== 'function' || !item.name) return null;
  const selfParam = (item.params || []).find((p) => p.isSelf);
  const isSelf = !!selfParam;
  return {
    name: item.name,
    kind: 'method',
    params: item.params || [],
    returnType: item.returnType || '',
    signature: item.signature,
    docs: item.docs,
    generics: item.generics || [],
    isSelf,
    isAsync: !!item.isAsync,
    isUnsafe: !!item.isUnsafe,
    traitName: implInfo && implInfo.traitName ? implInfo.traitName : null,
    ownerType: implInfo ? implInfo.typeName : null,
    filePath: item.filePath,
    line: item.line,
    visibility: item.visibility
  };
}

function parseImplHeader(header, maskedHeader) {
  const text = (maskedHeader || header || '').replace(/^\s*(?:unsafe\s+)?impl\b/, '').trim();
  if (!text) return null;
  // Drop leading generic parameters.
  let rest = text;
  if (rest.startsWith('<')) {
    const end = findMatchingAngle(rest, 0);
    if (end !== -1) rest = rest.slice(end + 1).trim();
  }
  const whereIdx = findTopLevelWord(rest, 'where');
  if (whereIdx !== -1) rest = rest.slice(0, whereIdx).trim();
  const forIdx = findTopLevelWord(rest, 'for');
  let traitName = '';
  let typeText = rest;
  if (forIdx !== -1) {
    traitName = rest.slice(0, forIdx).trim();
    typeText = rest.slice(forIdx + 3).trim();
  }
  if (!typeText || typeText.startsWith('!')) return null;
  const normalized = normalizeType(typeText);
  let typeName = normalized.base;
  if (!typeName || !/^[A-Za-z_]\w*$/.test(typeName)) typeName = normalized.base || '';
  // `impl Trait for &T` / `Box<T>`: use the inner named type when possible.
  if (!/^[A-Za-z_]\w*$/.test(typeName) && normalized.args.length) {
    const inner = normalizeType(normalized.args[0]);
    if (/^[A-Za-z_]\w*$/.test(inner.base)) typeName = inner.base;
  }
  if (PRIMITIVES[typeName]) {
    // Primitive impls are valid (e.g. impl Foo for i32), keep them.
  }
  const traitBase = traitName ? normalizeType(traitName).base : '';
  return {
    typeName,
    traitName: traitBase || '',
    rawType: typeText,
    generics: parseGenerics(text)
  };
}

function findMatchingAngle(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '<') depth++;
    else if (text[i] === '>') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function collectDocs(lines, lineIndex, startOffset) {
  let doc = '';
  const attrs = [];
  let i = lineIndex - 1;
  const collected = [];
  while (i >= 0) {
    const line = lines[i];
    if (/^\s*\/\/\//.test(line) || /^\s*\/\/!/.test(line)) {
      collected.push(line.replace(/^\s*\/\/[\/!]\s?/, ''));
      i--;
      continue;
    }
    if (/^\s*#!?\[/.test(line)) {
      attrs.unshift(line.trim());
      i--;
      continue;
    }
    if (/^\s*$/.test(line) && collected.length === 0 && attrs.length === 0) {
      i--;
      continue;
    }
    break;
  }
  if (collected.length) doc = collected.reverse().join('\n').trim();
  // Gather the item's own inline attributes (first line) if any.
  return { doc, attrs };
}

function parseDerives(attrs) {
  const out = [];
  for (const attr of attrs || []) {
    const m = /^#!?\[derive\(([\s\S]*)\)\]$/.exec(attr);
    if (!m) continue;
    for (const part of splitTopLevel(m[1])) {
      const name = part.split('::').pop().trim();
      if (name) out.push(name);
    }
  }
  return out;
}

function visibilityOf(header) {
  const m = /^\s*pub(?:\s*\(([^)]*)\))?\s+/.exec(header || '');
  if (!m) return 'private';
  return m[1] ? `pub(${m[1]})` : 'pub';
}

function collapse(text) {
  return String(text || '').replace(/\s+/g, ' ');
}

function lineIndexAt(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(0, hi);
}

function modulePathForFile(filePath) {
  const p = String(filePath || '').replace(/\\/g, '/');
  const srcMatch = /(?:^|\/)src\/(.+)\.rs$/.exec(p);
  if (srcMatch) {
    let mid = srcMatch[1];
    if (mid === 'lib' || mid === 'main') return 'crate';
    if (mid.endsWith('/mod')) mid = mid.slice(0, -4);
    return 'crate::' + mid.split('/').join('::');
  }
  const testsMatch = /\/(?:tests|benches|examples)\/(.+)\.rs$/.exec(p);
  if (testsMatch) {
    return 'crate::' + testsMatch[0].split('/').filter(Boolean).join('::').replace(/\.rs$/, '');
  }
  const stem = p.split('/').pop().replace(/\.rs$/, '');
  return stem === 'lib' || stem === 'main' ? 'crate' : `crate::${stem}`;
}

/**
 * Attach parent/child relations after containment, so impl methods and trait
 * items can be associated with their container.
 */
function linkChildren(items) {
  for (const item of items) item.children = [];
  for (const item of items) {
    if (!item.parent) continue;
    if (!item.parent.children) item.parent.children = [];
    item.parent.children.push(item);
  }
  for (const item of items) {
    const mods = [];
    let p = item.parent;
    while (p) {
      if (p.kind === 'module') mods.unshift(p.name);
      p = p.parent;
    }
    item.modulePath = mods.length ? `${item.fileModulePath || 'crate'}::${mods.join('::')}` : item.fileModulePath || 'crate';
  }
}

// Expose for tests.
module.exports = {
  parseRustFile,
  modulePathForFile,
  parseImplHeader,
  parseFnSignature,
  parseStructFields,
  parseEnumVariants,
  parseDerives,
  linkChildren,
  lineIndexAt
};
