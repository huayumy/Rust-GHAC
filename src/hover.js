'use strict';

/**
 * Hover provider (pure): standard library knowledge + workspace symbols.
 */

const {
  wordAt,
  normalizeType,
  formatSignature
} = require('./text');
const { getContext } = require('./context');
const { collectScope, inferType } = require('./inference');
const {
  TYPES,
  TRAITS,
  getType,
  getTrait,
  methodsFor
} = require('./stdlib');
const { MACROS, KEYWORDS } = require('./keywords');

function provideHover(input) {
  const text = String(input.text || '');
  const offset = Math.max(0, Math.min(input.offset || 0, text.length));
  const index = input.index || null;
  const filePath = input.filePath || '';
  const word = wordAt(text, offset);
  if (!word.word) return null;

  const ctx = getContext(text, offset, index, filePath);
  const range = { start: word.start, end: word.end };

  if (ctx.kind === 'member') {
    const hover = hoverMember(text, offset, ctx, word.word, index, filePath);
    if (hover) return { ...hover, range };
  }
  if (ctx.kind === 'path') {
    const hover = hoverPath(ctx, word.word, index);
    if (hover) return { ...hover, range };
  }

  const name = word.word;
  const scope = collectScope(text, offset, index, filePath);

  // Local / parameter.
  if (scope.locals.has(name)) {
    const local = scope.locals.get(name);
    return {
      contents: codeBlock(local.type ? `${local.kind === 'parameter' ? 'parameter' : 'variable'} ${name}: ${local.type}` : name) + (local.type ? `\n\n推断类型：\`${local.type}\`` : ''),
      range
    };
  }
  if (name === 'self' && scope.selfType) {
    return { contents: codeBlock(`self: ${scope.selfType}`) + `\n\n当前 impl 的类型是 \`${scope.selfType}\`。`, range };
  }

  // Workspace symbol.
  if (index) {
    const items = index.getItems(name);
    if (items.length) {
      const item = items[0];
      const parts = [codeBlock(item.signature || `${item.kind} ${name}`)];
      if (item.docs) parts.push(item.docs);
      if (items.length > 1) parts.push(`*同名符号共 ${items.length} 个，显示第一个。*`);
      if (item.filePath) parts.push(`*来源：${sourceLabel(item.filePath, item.line, input.workspaceRoot)}*`);
      return { contents: parts.join('\n\n'), range };
    }
    const type = index.getType(name);
    if (type) {
      return { contents: typeHover(type, input.workspaceRoot), range };
    }
    // Methods and associated functions are not global index items.
    for (const candidate of index.types.values()) {
      const method = (candidate.methods || []).find((m) => m.name === name);
      if (method) {
        const parts = [codeBlock(method.signature || formatSignature(method.name, method.params, method.returnType))];
        if (method.docs) parts.push(method.docs);
        parts.push(`*来自 \`${candidate.name}\`*`);
        if (method.filePath) parts.push(`*来源：${sourceLabel(method.filePath, method.line, input.workspaceRoot)}*`);
        return { contents: parts.join('\n\n'), range };
      }
      const assoc = (candidate.assoc || []).find((a) => a.name === name);
      if (assoc) {
        const parts = [codeBlock(assoc.signature || formatSignature(assoc.name, assoc.params, assoc.ret || assoc.returnType))];
        if (assoc.docs) parts.push(assoc.docs);
        parts.push(`*来自 \`${candidate.name}\`*`);
        return { contents: parts.join('\n\n'), range };
      }
      const field = (candidate.fields || []).find((f) => f.name === name);
      if (field) {
        return {
          contents: [codeBlock(`${candidate.name}.${field.name}: ${field.type}`), field.doc || ''].filter(Boolean).join('\n\n'),
          range
        };
      }
    }
  }

  // Macro?
  if (text[word.end] === '!' && MACROS[name]) {
    return { contents: macroHover(name, MACROS[name]), range };
  }

  // Built-in type/trait.
  const type = getType(name);
  if (type) return { contents: typeHover(type, ''), range };
  const trait = getTrait(name);
  if (trait) return { contents: typeHover(trait, ''), range };

  // Keyword.
  const keyword = KEYWORDS.find(([k]) => k === name);
  if (keyword) return { contents: `**\`${name}\`** — Rust 关键字\n\n${keyword[1]}`, range };

  return null;
}

function hoverMember(text, offset, ctx, memberName, index, filePath) {
  const scope = collectScope(text, offset, index, filePath);
  let type = ctx.receiver === 'self' && scope.selfType ? scope.selfType : null;
  if (!type) {
    type = inferType(ctx.receiver, {
      text,
      masked: ctx.masked,
      offset,
      locals: scope.locals,
      index,
      selfType: scope.selfType,
      modulePath: scope.modulePath,
      filePath
    });
  }
  if (!type) return null;
  const norm = normalizeType(type);
  const projectType = index ? index.getType(norm.base) : null;
  if (projectType) {
    const field = (projectType.fields || []).find((f) => f.name === memberName);
    if (field) {
      return {
        contents: `${codeBlock(`${projectType.name}.${field.name}: ${field.type}`)}\n\n${field.doc || ''}`.trim()
      };
    }
  }
  const method = methodsFor(type, index).find((m) => m.name === memberName);
  if (method) {
    const signature = method.signature || formatSignature(method.name, method.params, method.ret || method.returnType);
    const owner = method.owner || '';
    const parts = [codeBlock(signature)];
    if (method.doc || method.docs) parts.push(method.doc || method.docs);
    if (owner) parts.push(`*来自 ${method.source === 'trait' ? `Trait \`${owner}\`` : `\`${owner}\``}*`);
    if (method.filePath) parts.push(`*来源：${sourceLabel(method.filePath, method.line, '')}*`);
    return { contents: parts.join('\n\n') };
  }
  return null;
}

function hoverPath(ctx, name, index) {
  const segments = ctx.pathSegments || [];
  if (!segments.length) return null;
  const root = segments[0];

  // Associated item: `Type::name` (built-in or workspace).
  const typeName = segments[segments.length - 1];
  const ownerType = getType(typeName) || (index && index.getType(typeName));
  if (ownerType) {
    const assoc = require('./stdlib').assocFor(ownerType.name, index).find((a) => a.name === name);
    if (assoc) {
      const sig = assoc.signature || formatSignature(assoc.name, assoc.params, assoc.ret || assoc.returnType);
      return { contents: [codeBlock(sig), assoc.doc || assoc.docs || ''].filter(Boolean).join('\n\n') };
    }
  }
  let resolved = null;
  if (root === 'std' || root === 'core' || root === 'alloc') {
    // Prefer a type in the penultimate segment.
    const parent = getStdModuleForHover(segments);
    if (parent) {
      const item = (parent.items || []).find((i) => i.name === name);
      if (item) return { contents: itemHover(item) };
    }
  }
  if (index) {
    const path = segments.join('::');
    const type = index.getType(name);
    if (type && (path.endsWith(name) || segments.length === 1)) return { contents: typeHover(type, '') };
    const items = index.getItems(name);
    if (items.length) return { contents: itemHover(items[0]) };
  }
  const type = getType(name);
  if (type) return { contents: typeHover(type, '') };
  return null;
}

function getStdModuleForHover(segments) {
  const { stdModule } = require('./stdlib');
  return stdModule(segments.join('::')) || stdModule(segments.slice(0, -1).join('::'));
}

function typeHover(type, workspaceRoot) {
  const kind = type.kind || 'struct';
  const parts = [codeBlock(`${kind} ${type.name}`)];
  if (type.doc || type.docs) parts.push(type.doc || type.docs);
  if (type.fields && type.fields.length) {
    const fields = type.fields.slice(0, 20).map((f) => `${f.name}: ${f.type}`);
    parts.push('**字段**\n\n```rust\n' + fields.join(',\n') + '\n```');
  }
  if (type.variants && type.variants.length) {
    parts.push('**变体**\n\n' + type.variants.map((v) => `- \`${v.name}\``).join('\n'));
  }
  if (type.methods && type.methods.length) {
    parts.push(`*共 ${type.methods.length} 个方法*`);
  }
  if (type.filePath) parts.push(`*来源：${sourceLabel(type.filePath, type.line, workspaceRoot)}*`);
  return parts.join('\n\n');
}

function macroHover(name, macro) {
  return [codeBlock(macro.sig || `${name}!`), macro.doc || ''].filter(Boolean).join('\n\n');
}

function itemHover(item) {
  const parts = [codeBlock(item.signature || `${item.kind} ${item.name}`)];
  if (item.docs || item.doc) parts.push(item.docs || item.doc);
  if (item.filePath) parts.push(`*来源：${sourceLabel(item.filePath, item.line, '')}*`);
  return parts.join('\n\n');
}

function codeBlock(code) {
  return '```rust\n' + String(code || '').trim() + '\n```';
}

function sourceLabel(filePath, line, workspaceRoot) {
  if (!filePath) return '';
  let rel = filePath;
  if (workspaceRoot) {
    const path = require('path');
    const candidate = path.relative(workspaceRoot, filePath);
    if (candidate && !candidate.startsWith('..')) rel = candidate;
  }
  rel = rel.replace(/\\/g, '/');
  return line ? `${rel}:${line}` : rel;
}

module.exports = { provideHover };
