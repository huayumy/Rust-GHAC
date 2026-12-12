'use strict';

/**
 * Completion engine. Returns plain item objects; the VS Code adapter converts
 * them to CompletionItem instances.
 */

const nodePath = require('path');
const {
  maskRust,
  normalizeType,
  formatSignature,
  substituteType,
  splitTopLevel,
  lastPathSegment
} = require('./text');
const { getContext } = require('./context');
const { collectScope, inferType, elementType } = require('./inference');
const {
  TYPES,
  TRAITS,
  getType,
  methodsFor,
  assocFor,
  stdModule
} = require('./stdlib');
const {
  KEYWORDS,
  MACROS,
  ATTRIBUTES,
  DERIVES,
  PRIMITIVES,
  PRELUDE_TYPES,
  PRELUDE_VALUES,
  CFG_VALUES
} = require('./keywords');
const { SNIPPETS } = require('./snippets');

const DEFAULT_CONFIG = {
  stdlib: true,
  snippets: true,
  projectSymbols: true,
  autoParentheses: true,
  maxItems: 300,
  workspaceRoot: ''
};

const PROJECT_KIND_ORDER = {
  function: 0,
  struct: 1,
  enum: 1,
  trait: 1,
  union: 1,
  type: 1,
  constant: 2,
  static: 2,
  macro: 3,
  module: 4,
  external_crate: 4
};

function provideCompletions(input) {
  const text = String(input.text || '');
  const offset = Math.max(0, Math.min(input.offset || 0, text.length));
  const index = input.index || null;
  const filePath = input.filePath || '';
  const config = { ...DEFAULT_CONFIG, ...(input.config || {}) };
  const masked = maskRust(text);
  const ctx = getContext(text, offset, index, filePath);
  if (!ctx || ctx.kind === 'none') return [];
  const scopeLazy = lazy(() => collectScope(text, offset, index, filePath));
  let items = [];

  switch (ctx.kind) {
    case 'derive':
      items = deriveItems(ctx);
      break;
    case 'cfg':
      items = cfgItems(ctx);
      break;
    case 'attribute':
      items = attributeItems(ctx);
      break;
    case 'use':
      items = useItems(ctx, scopeLazy(), index, input.cargo, config);
      break;
    case 'path':
      items = pathItems(ctx, scopeLazy(), index, input.cargo, config);
      break;
    case 'member':
      items = memberItems(ctx, scopeLazy(), text, offset, index, config, filePath);
      break;
    case 'field':
      items = fieldItems(ctx, index, config);
      break;
    case 'normal':
    default:
      items = normalItems(ctx, scopeLazy(), index, input.cargo, config, filePath);
      break;
  }

  return finalize(items, ctx.prefix, config);
}

function lazy(fn) {
  let value;
  let done = false;
  return () => {
    if (!done) {
      value = fn();
      done = true;
    }
    return value;
  };
}

// ---------------------------------------------------------------------------
// Item builders
// ---------------------------------------------------------------------------

function makeItem(opts) {
  const name = opts.name || opts.label || '';
  const item = {
    label: opts.label || name,
    kind: opts.kind || 'text',
    detail: opts.detail || '',
    documentation: opts.documentation || '',
    insertText: opts.insertText != null ? opts.insertText : name,
    insertTextFormat: opts.insertTextFormat || 'plaintext',
    filterText: opts.filterText || name,
    sortText: opts.sortText || `${opts.group != null ? opts.group : 5}${name.toLowerCase()}`,
    preselect: !!opts.preselect
  };
  if (opts.commitCharacters) item.commitCharacters = opts.commitCharacters;
  return item;
}

function makeCallItem(opts) {
  const params = opts.params || [];
  const auto = opts.autoParentheses !== false;
  const call = auto ? callSnippet(opts.name, params) : opts.name;
  return makeItem({
    ...opts,
    insertText: opts.insertText != null ? opts.insertText : call,
    insertTextFormat: opts.insertText != null ? opts.insertTextFormat || 'plaintext' : auto ? 'snippet' : 'plaintext',
    filterText: opts.filterText || opts.name
  });
}

function callSnippet(name, params) {
  const list = (params || []).filter((p) => !isSelfParam(p));
  if (!list.length) return `${name}()`;
  const placeholders = list.map((p, index) => {
    let text = '';
    if (typeof p === 'string') {
      const raw = p.trim();
      const named = /^([A-Za-z_]\w*)\s*:/.exec(raw) || /^&?(?:mut\s+)?([A-Za-z_]\w*)$/.exec(raw);
      text = named ? named[1] : '';
    } else if (p && p.name) {
      text = p.name;
    }
    if (!text || text === 'self' || text === '_' || !/^[A-Za-z_]\w*$/.test(text)) text = `arg${index + 1}`;
    return `\${${index + 1}:${text}}`;
  });
  return `${name}(${placeholders.join(', ')})$0`;
}

function isSelfParam(p) {
  if (typeof p === 'string') return /\bself\b/.test(p);
  return !!(p && (p.isSelf || p.name === 'self'));
}

function signatureOfMethod(method) {
  if (method.signature) return method.signature;
  const name = method.name;
  const params = method.params || [];
  const ret = method.ret || method.returnType || '';
  return formatSignature(name, params, ret);
}

function docsMarkdown(signature, doc, source) {
  const parts = [];
  if (signature) parts.push('```rust\n' + signature + '\n```');
  if (doc) parts.push(String(doc).trim());
  if (source) parts.push(`*来源：${source}*`);
  return parts.join('\n\n');
}

function sourceLabel(filePath, line, workspaceRoot) {
  if (!filePath) return '';
  let rel = filePath;
  if (workspaceRoot) {
    const candidate = nodePath.relative(workspaceRoot, filePath);
    if (candidate && !candidate.startsWith('..')) rel = candidate;
  }
  rel = rel.replace(/\\/g, '/');
  return line ? `${rel}:${line}` : rel;
}

function kindToGroup(kind) {
  if (kind === 'variable' || kind === 'field') return 0;
  if (kind === 'method') return 1;
  if (kind === 'snippet') return 4;
  if (kind === 'keyword') return 5;
  return 3;
}

function finalize(items, prefix, config) {
  const seen = new Set();
  const unique = [];
  for (const item of items) {
    if (!item || !item.label) continue;
    const key = `${item.kind}|${item.label}|${item.insertText}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  const p = String(prefix || '').toLowerCase();
  let filtered = unique;
  if (p) {
    filtered = unique.filter((item) => {
      const f = String(item.filterText || item.label).toLowerCase();
      return f.startsWith(p) || f.includes(p) || item.kind === 'keyword' && p.length <= 2 && f.startsWith(p);
    });
    if (!filtered.length) filtered = unique;
  }
  filtered.sort((a, b) => {
    const sa = a.sortText || '';
    const sb = b.sortText || '';
    if (sa !== sb) return sa < sb ? -1 : 1;
    return String(a.label).localeCompare(String(b.label));
  });
  const max = Math.max(20, Number(config.maxItems) || 300);
  return filtered.slice(0, max);
}

// ---------------------------------------------------------------------------
// Normal completion
// ---------------------------------------------------------------------------

function normalItems(ctx, scope, index, cargo, config, filePath) {
  const items = [];

  // Locals and parameters.
  for (const local of scope.locals.values()) {
    items.push(
      makeItem({
        name: local.name,
        kind: local.kind === 'parameter' ? 'variable' : 'variable',
        detail: local.type ? `${local.kind === 'parameter' ? '参数' : '变量'}: ${local.type}` : local.kind === 'parameter' ? '参数' : '变量',
        documentation: local.type ? `推断类型：\`${local.type}\`` : '局部绑定',
        insertText: local.name,
        group: 0,
        sortText: `0${local.name.toLowerCase()}`
      })
    );
  }

  // `self` fields inside impl blocks.
  for (const field of scope.selfFields || []) {
    items.push(
      makeItem({
        name: field.name,
        kind: 'field',
        detail: `字段: ${field.type}`,
        documentation: `\`${scope.selfType}.${field.name}\` 的字段，类型为 \`${field.type}\`。`,
        insertText: field.name,
        group: 1,
        sortText: `1${field.name.toLowerCase()}`
      })
    );
  }

  // Workspace symbols.
  if (config.projectSymbols && index) {
    for (const item of index.items) {
      if (item.kind === 'module' || item.kind === 'external_crate') {
        items.push(
          makeItem({
            name: item.name,
            kind: item.kind === 'module' ? 'module' : 'module',
            detail: item.kind === 'module' ? '模块' : '外部 crate',
            documentation: docsMarkdown('', item.docs, sourceLabel(item.filePath, item.line, config.workspaceRoot)),
            insertText: item.name,
            group: 2
          })
        );
        continue;
      }
      const built = projectItemToCompletion(item, config, index);
      if (built) items.push(built);
    }
  }

  // Standard library types, traits and prelude.
  if (config.stdlib) {
    const added = new Set();
    const internalTypes = new Set(['slice', 'array', 'tuple', 'unit']);
    const addType = (name, kind, doc, detail) => {
      if (!name || added.has(name) || internalTypes.has(name) || !/^[A-Za-z_]\w*$/.test(name)) return;
      added.add(name);
      items.push(
        makeItem({
          name,
          kind,
          detail: detail || '标准库类型',
          documentation: docsMarkdown('', doc, 'Rust 标准库'),
          insertText: name,
          sortText: `3${name.toLowerCase()}`
        })
      );
    };
    for (const name of Object.keys(TYPES)) {
      const type = TYPES[name];
      if (!type || !/^[A-Za-z_]\w*$/.test(name)) continue;
      addType(name, type.kind === 'enum' ? 'enum' : type.kind === 'trait' ? 'trait' : 'struct', type.doc, `${type.kind} ${name}`);
    }
    for (const name of Object.keys(TRAITS)) addType(name, 'trait', TRAITS[name].doc, `trait ${name}`);
    for (const name of Object.keys(PRIMITIVES)) addType(name, name === 'str' || name === 'String' ? 'struct' : 'type', PRIMITIVES[name], `原始类型 ${name}`);
    for (const name of PRELUDE_TYPES) {
      if (!added.has(name) && getType(name)) addType(name, getType(name).kind || 'struct', getType(name).doc);
    }
    for (const [name, doc] of PRELUDE_VALUES) {
      if (added.has(name)) continue;
      added.add(name);
      items.push(
        makeCallItem({
          name,
          kind: 'enumMember',
          detail: `枚举变体 ${name}`,
          documentation: docsMarkdown('', doc, 'Rust 标准库'),
          params: name === 'None' ? [] : ['value'],
          autoParentheses: name !== 'None' && config.autoParentheses,
          insertText: name === 'None' ? 'None' : undefined,
          sortText: `3${name.toLowerCase()}`
        })
      );
    }
    for (const [name, macro] of Object.entries(MACROS)) {
      items.push(macroCompletion(name, macro, config));
    }
    for (const fn of COMMON_FUNCTIONS) {
      items.push(
        makeCallItem({
          name: fn.name,
          kind: 'function',
          detail: fn.signature,
          documentation: docsMarkdown(fn.signature, fn.doc, 'Rust 标准库'),
          params: fn.params,
          autoParentheses: config.autoParentheses,
          sortText: `3${fn.name.toLowerCase()}`
        })
      );
    }
  }

  if (config.snippets) {
    for (const snippet of SNIPPETS) items.push(snippetCompletion(snippet));
  }

  for (const [word, doc] of KEYWORDS) {
    items.push(
      makeItem({
        name: word,
        kind: 'keyword',
        detail: 'Rust 关键字',
        documentation: doc,
        insertText: word,
        sortText: `5${word.toLowerCase()}`
      })
    );
  }

  return items;
}

const COMMON_FUNCTIONS = [
  { name: 'drop', params: ['value'], signature: 'pub fn drop<T>(_x: T)', doc: '显式丢弃一个值。' },
  { name: 'swap', params: ['a', 'b'], signature: 'pub fn swap<T>(a: &mut T, b: &mut T)', doc: '交换两个值（`std::mem::swap`）。' },
  { name: 'replace', params: ['dest', 'src'], signature: 'pub fn replace<T>(dest: &mut T, src: T) -> T', doc: '替换并返回旧值（`std::mem::replace`）。' },
  { name: 'take', params: ['dest'], signature: 'pub fn take<T: Default>(dest: &mut T) -> T', doc: '取出值并留下默认值（`std::mem::take`）。' },
  { name: 'min', params: ['a', 'b'], signature: 'pub fn min<T: Ord>(a: T, b: T) -> T', doc: '取较小值（`std::cmp::min`）。' },
  { name: 'max', params: ['a', 'b'], signature: 'pub fn max<T: Ord>(a: T, b: T) -> T', doc: '取较大值（`std::cmp::max`）。' },
  { name: 'spawn', params: ['f'], signature: 'pub fn spawn<F, T>(f: F) -> JoinHandle<T>', doc: '创建线程（`std::thread::spawn`）。' },
  { name: 'read_to_string', params: ['path'], signature: 'pub fn read_to_string<P: AsRef<Path>>(path: P) -> io::Result<String>', doc: '读取文件为字符串（`std::fs::read_to_string`）。' },
  { name: 'read', params: ['path'], signature: 'pub fn read<P: AsRef<Path>>(path: P) -> io::Result<Vec<u8>>', doc: '读取文件为字节（`std::fs::read`）。' },
  { name: 'write', params: ['path', 'contents'], signature: 'pub fn write<P: AsRef<Path>, C: AsRef<[u8]>>(path: P, contents: C) -> io::Result<()>', doc: '写入文件（`std::fs::write`）。' },
  { name: 'copy', params: ['from', 'to'], signature: 'pub fn copy<P: AsRef<Path>, Q: AsRef<Path>>(from: P, to: Q) -> io::Result<u64>', doc: '复制文件（`std::fs::copy`）。' },
  { name: 'metadata', params: ['path'], signature: 'pub fn metadata<P: AsRef<Path>>(path: P) -> io::Result<Metadata>', doc: '读取文件元数据（`std::fs::metadata`）。' },
  { name: 'current_dir', params: [], signature: 'pub fn current_dir() -> io::Result<PathBuf>', doc: '当前工作目录（`std::env::current_dir`）。' },
  { name: 'args', params: [], signature: 'pub fn args() -> Args', doc: '命令行参数（`std::env::args`）。' },
  { name: 'var', params: ['key'], signature: 'pub fn var<K: AsRef<OsStr>>(key: K) -> Result<String, VarError>', doc: '读取环境变量（`std::env::var`）。' },
  { name: 'sleep', params: ['dur'], signature: 'pub fn sleep(dur: Duration)', doc: '线程睡眠（`std::thread::sleep`）。' },
  { name: 'channel', params: [], signature: 'pub fn channel<T>() -> (Sender<T>, Receiver<T>)', doc: '创建通道（`std::sync::mpsc::channel`）。' },
  { name: 'now', params: [], signature: 'pub fn now() -> Instant', doc: '当前时间点（`Instant::now`）。' }
];

function projectItemToCompletion(item, config, index) {
  const source = sourceLabel(item.filePath, item.line, config.workspaceRoot);
  if (item.kind === 'function') {
    return makeCallItem({
      name: item.name,
      kind: 'function',
      detail: item.signature || `fn ${item.name}`,
      documentation: docsMarkdown(item.signature, item.docs, source),
      params: item.params,
      autoParentheses: config.autoParentheses,
      sortText: `2${PROJECT_KIND_ORDER[item.kind] || 3}${item.name.toLowerCase()}`
    });
  }
  if (item.kind === 'macro') {
    return makeItem({
      name: item.name,
      label: `${item.name}!`,
      kind: 'macro',
      detail: '宏',
      documentation: docsMarkdown(item.signature, item.docs, source),
      insertText: `${item.name}!($0)`,
      insertTextFormat: 'snippet',
      filterText: item.name,
      sortText: `2${item.name.toLowerCase()}`
    });
  }
  return makeItem({
    name: item.name,
    kind: projectKind(item.kind),
    detail: item.signature || item.kind,
    documentation: docsMarkdown(item.signature, item.docs, source),
    insertText: item.name,
    sortText: `2${PROJECT_KIND_ORDER[item.kind] || 3}${item.name.toLowerCase()}`
  });
}

function projectKind(kind) {
  switch (kind) {
    case 'struct':
      return 'struct';
    case 'enum':
      return 'enum';
    case 'trait':
      return 'trait';
    case 'union':
      return 'struct';
    case 'type':
      return 'type';
    case 'constant':
      return 'constant';
    case 'static':
      return 'variable';
    case 'macro':
      return 'macro';
    case 'module':
    case 'external_crate':
      return 'module';
    default:
      return 'text';
  }
}

function macroCompletion(name, macro, config) {
  const snippet = macro.snippet || `${name}!($0)`;
  return makeItem({
    name,
    label: `${name}!`,
    kind: 'macro',
    detail: macro.sig || `macro ${name}!`,
    documentation: docsMarkdown(macro.sig, macro.doc, 'Rust 标准库'),
    insertText: snippet,
    insertTextFormat: 'snippet',
    filterText: name,
    sortText: `3${name.toLowerCase()}`
  });
}

function snippetCompletion(snippet) {
  return makeItem({
    name: snippet.filterText || snippet.label,
    label: snippet.label,
    kind: 'snippet',
    detail: snippet.detail || '代码片段',
    documentation: snippet.doc || '',
    insertText: snippet.insertText,
    insertTextFormat: 'snippet',
    filterText: snippet.filterText || snippet.label,
    sortText: `4${(snippet.filterText || snippet.label).toLowerCase()}`
  });
}

// ---------------------------------------------------------------------------
// Member completion
// ---------------------------------------------------------------------------

function substitutionMap(type, index) {
  const norm = normalizeType(type || '');
  const info = getType(norm.base) || (index && index.getType(norm.base));
  const generics = (info && info.generics) || [];
  const map = {};
  generics.forEach((g, i) => {
    const arg = norm.args[i];
    if (arg && arg !== 'unknown' && arg !== '_') map[g] = arg;
  });
  return map;
}

function memberItems(ctx, scope, text, offset, index, config, filePath) {
  const items = [];
  let type = null;
  if (ctx.receiver === 'self' && scope.selfType) type = scope.selfType;
  else {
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

  const norm = type ? normalizeType(type) : null;
  const projectType = norm && index ? index.getType(norm.base) : null;

  if (projectType) {
    for (const field of projectType.fields || []) {
      items.push(
        makeItem({
          name: field.name,
          kind: 'field',
          detail: `字段: ${field.type}`,
          documentation: `\`${projectType.name}.${field.name}\` 的类型是 \`${field.type}\`。`,
          insertText: field.name,
          sortText: `1${field.name.toLowerCase()}`
        })
      );
    }
    if (norm.base === 'tuple' || (projectType.fields || []).some((f) => f.tuple)) {
      for (const field of projectType.fields || []) {
        if (field.tuple) {
          items.push(
            makeItem({
              name: field.name,
              kind: 'field',
              detail: `.${field.name}: ${field.type}`,
              documentation: `元组字段 \`.${field.name}\`。`,
              insertText: field.name,
              sortText: `1${field.name}`
            })
          );
        }
      }
    }
  } else if (norm && norm.base === 'tuple') {
    norm.args.forEach((arg, i) => {
      items.push(
        makeItem({
          name: String(i),
          kind: 'field',
          detail: `.${i}: ${arg}`,
          documentation: `元组第 ${i} 个字段。`,
          insertText: String(i),
          sortText: `1${i}`
        })
      );
    });
  }

  const methods = methodsFor(type || null, index);
  const genericMap = type ? substitutionMap(type, index) : {};
  for (const method of methods) {
    const params = (method.params || []).map((p) => (typeof p === 'string' ? substituteType(p, genericMap) : p));
    const ret = substituteType(method.ret || method.returnType || '', genericMap);
    const signature = method.signature && method.source === 'project'
      ? method.signature
      : formatSignature(method.name, params, ret);
    const owner = method.owner || '';
    const isUniversal = method.source === 'universal';
    const isTrait = method.source === 'trait';
    const source = method.filePath ? sourceLabel(method.filePath, method.line, config.workspaceRoot) : owner === '通用' ? '通用 Trait' : 'Rust 标准库';
    const docParts = [];
    if (method.doc || method.docs) docParts.push(method.doc || method.docs);
    if (owner) docParts.push(`*来自 ${isUniversal ? '通用方法' : isTrait ? `Trait ${owner}` : owner}*`);
    items.push(
      makeCallItem({
        name: method.name,
        kind: 'method',
        detail: isUniversal ? `(类型未知) ${signature}` : signature,
        documentation: docsMarkdown(signature, docParts.join('\n\n'), source),
        params,
        autoParentheses: config.autoParentheses,
        sortText: `${isUniversal ? 2 : isTrait ? 2 : 1}${method.name.toLowerCase()}`
      })
    );
  }

  return items;
}

// ---------------------------------------------------------------------------
// Struct literal field completion
// ---------------------------------------------------------------------------

function fieldItems(ctx, index, config) {
  const items = [];
  const type = index ? index.getType(ctx.structName) : null;
  if (!type) return items;
  for (const field of type.fields || []) {
    if (field.tuple) {
      items.push(
        makeItem({
          name: field.name,
          kind: 'field',
          detail: `元组字段 .${field.name}: ${field.type}`,
          documentation: `类型 \`${type.name}\` 的元组字段。`,
          insertText: field.name,
          sortText: `1${field.name}`
        })
      );
      continue;
    }
    items.push(
      makeItem({
        name: field.name,
        kind: 'field',
        detail: `字段: ${field.type}`,
        documentation: `\`${type.name}.${field.name}\` 的类型是 \`${field.type}\`。`,
        insertText: `${field.name}: \${1:value}`,
        insertTextFormat: 'snippet',
        sortText: `1${field.name.toLowerCase()}`
      })
    );
  }
  items.push(
    makeItem({
      name: '..Default::default()',
      label: '..Default::default()',
      kind: 'snippet',
      detail: '填充剩余字段',
      documentation: '用 `Default` 填充未显式设置的字段。',
      insertText: '..Default::default()',
      sortText: '4default'
    })
  );
  return items;
}

// ---------------------------------------------------------------------------
// Path completion
// ---------------------------------------------------------------------------

function pathItems(ctx, scope, index, cargo, config) {
  const resolved = resolvePath(ctx.pathSegments, scope, index);
  const items = [];
  addResolvedItems(items, resolved, index, config);
  return items;
}

function addResolvedItems(items, resolved, index, config) {
  if (!resolved) return;
  for (const entry of resolved.items || []) {
    addEntry(items, entry, index, config);
  }
  for (const name of resolved.submodules || []) {
    items.push(
      makeItem({
        name,
        kind: 'module',
        detail: '模块',
        documentation: `模块 \`${name}\`。`,
        insertText: name,
        sortText: `3${name.toLowerCase()}`
      })
    );
  }
}

function addEntry(items, entry, index, config) {
  const name = entry.name;
  if (!name) return;
  const source = entry.filePath ? sourceLabel(entry.filePath, entry.line, config.workspaceRoot) : entry.source || 'Rust 标准库';
  const docs = docsMarkdown(entry.signature || entry.sig, entry.doc || entry.docs, source);
  switch (entry.kind) {
    case 'function':
    case 'method':
      items.push(
        makeCallItem({
          name,
          kind: 'function',
          detail: entry.signature || entry.sig || `fn ${name}`,
          documentation: docs,
          params: entry.params,
          autoParentheses: config.autoParentheses,
          sortText: `2${name.toLowerCase()}`
        })
      );
      break;
    case 'variant':
      items.push(variantCompletion(entry, config));
      break;
    case 'struct':
    case 'enum':
    case 'union':
    case 'trait':
    case 'type':
    case 'constant':
    case 'static':
    case 'module':
    case 'external_crate':
      items.push(
        makeItem({
          name,
          kind: projectKind(entry.kind),
          detail: entry.signature || entry.kind,
          documentation: docs,
          insertText: name,
          sortText: `3${name.toLowerCase()}`
        })
      );
      break;
    default:
      items.push(
        makeItem({
          name,
          kind: entry.kind || 'text',
          detail: entry.signature || '',
          documentation: docs,
          insertText: name,
          sortText: `3${name.toLowerCase()}`
        })
      );
      break;
  }
}

function variantCompletion(entry, config) {
  const fields = entry.fields || [];
  let insertText = entry.name;
  let format = 'plaintext';
  if (fields.length) {
    if (fields.some((f) => f.tuple)) {
      insertText = `${entry.name}(${fields.map((f, i) => `\${${i + 1}:${f.name === String(i) ? `value${i + 1}` : f.name}}`).join(', ')})`;
      format = 'snippet';
    } else {
      insertText = `${entry.name} { ${fields.map((f, i) => `${f.name}: \${${i + 1}:${f.name}}`).join(', ')} }`;
      format = 'snippet';
    }
  }
  return makeItem({
    name: entry.name,
    kind: 'enumMember',
    detail: `枚举变体 ${entry.name}`,
    documentation: docsMarkdown('', entry.doc || entry.docs, 'Rust 标准库'),
    insertText,
    insertTextFormat: format,
    sortText: `2${entry.name.toLowerCase()}`
  });
}

function resolvePath(segments, scope, index) {
  if (!segments || !segments.length) {
    return { items: projectRootItems(index, null), submodules: [] };
  }
  const root = segments[0];

  if (root === 'std' || root === 'core' || root === 'alloc') {
    return resolveStdPath(segments);
  }

  if (root === 'Self' && scope.selfType) {
    return { items: assocFor(scope.selfType, index), submodules: [], type: index ? index.getType(scope.selfType) : null };
  }

  if (segments.length === 1) {
    const builtinType = getType(segments[0]);
    if (builtinType) {
      return { items: assocFor(builtinType.name, index), submodules: [], type: builtinType };
    }
  }

  let pathSegments = segments.slice();
  if (root === 'crate') {
    // crate::...
  } else if (root === 'self') {
    pathSegments = [...scope.modulePath.split('::').filter(Boolean), ...segments.slice(1)];
  } else if (root === 'super') {
    const base = scope.modulePath.split('::').filter(Boolean);
    let count = 0;
    while (pathSegments[0] === 'super') {
      count++;
      pathSegments.shift();
    }
    base.splice(Math.max(1, base.length - count));
    pathSegments = [...base, ...pathSegments];
  }

  if (index) {
    const path = pathSegments.join('::');
    if (index.hasModule(path)) {
      return {
        items: index.getModuleItems(path),
        submodules: index.getSubmodules(path)
      };
    }
    const last = pathSegments[pathSegments.length - 1];
    const parentPath = pathSegments.slice(0, -1).join('::');
    const parentExists = parentPath ? index.hasModule(parentPath) : false;
    if (parentExists || pathSegments.length === 1) {
      const type = index.getType(last);
      if (type && !index.hasModule(path)) {
        return {
          items: assocFor(type.name, index),
          submodules: [],
          type
        };
      }
    }
    if (pathSegments.length === 1) {
      const module = index.getModuleItems('crate').length ? 'crate' : null;
      if (module) return { items: projectRootItems(index, null), submodules: [] };
    }
  }

  // The first segment may itself be a project type: User::new(...).
  if (index && !index.hasModule(segments[0])) {
    const type = index.getType(segments[0]);
    if (type) return { items: assocFor(type.name, index), submodules: [], type };
  }

  return null;
}

function resolveStdPath(segments) {
  const module = stdModule(segments.join('::'));
  if (module) {
    return {
      items: module.items || [],
      submodules: (module.items || []).filter((i) => i.kind === 'module').map((i) => i.name)
    };
  }
  const parent = stdModule(segments.slice(0, -1).join('::'));
  if (parent) {
    const last = segments[segments.length - 1];
    const type = getType(last);
    if (type) {
      return {
        items: assocFor(last, null),
        submodules: [],
        type
      };
    }
    const item = (parent.items || []).find((i) => i.name === last);
    if (item) {
      if (item.kind === 'module') {
        return resolveStdPath(segments);
      }
      return { items: [item], submodules: [] };
    }
  }
  if (segments.length === 1) {
    const root = stdModule(segments[0]);
    if (root) return { items: root.items || [], submodules: [] };
  }
  return null;
}

function projectRootItems(index, cargo) {
  const items = [
    { name: 'std', kind: 'module', doc: 'Rust 标准库根。', source: 'Rust 标准库' },
    { name: 'core', kind: 'module', doc: '核心库根（no_std）。', source: 'Rust 标准库' },
    { name: 'alloc', kind: 'module', doc: '分配库根（no_std + alloc）。', source: 'Rust 标准库' },
    { name: 'crate', kind: 'module', doc: '当前 crate 根。', source: '当前 crate' },
    { name: 'self', kind: 'module', doc: '当前模块。', source: '当前 crate' },
    { name: 'super', kind: 'module', doc: '父模块。', source: '当前 crate' }
  ];
  if (index) {
    for (const name of index.getSubmodules('crate')) {
      items.push({ name, kind: 'module', doc: '工作区模块。', source: '当前 crate' });
    }
  }
  if (cargo && Array.isArray(cargo.deps)) {
    for (const dep of cargo.deps) {
      if (['std', 'core', 'alloc'].includes(dep)) continue;
      items.push({ name: dep, kind: 'external_crate', doc: 'Cargo 依赖 crate。', source: 'Cargo.toml' });
    }
  }
  return items;
}

// ---------------------------------------------------------------------------
// use completion
// ---------------------------------------------------------------------------

function useItems(ctx, scope, index, cargo, config) {
  const items = [];
  if (!ctx.useBase || !ctx.useBase.length) {
    for (const entry of projectRootItems(index, cargo)) addEntry(items, entry, index, config);
    // A handful of complete-import shortcuts.
    for (const shortcut of USE_SHORTCUTS) {
      items.push(
        makeItem({
          name: shortcut.path,
          label: shortcut.path,
          kind: 'snippet',
          detail: '常用导入',
          documentation: `插入 \`use ${shortcut.path};\`。`,
          insertText: `${shortcut.path};`,
          insertTextFormat: 'snippet',
          filterText: shortcut.filter,
          sortText: `4${shortcut.filter}`
        })
      );
    }
    return items;
  }

  const resolved = resolvePath(ctx.useBase, scope, index);
  if (resolved) {
    for (const entry of resolved.items || []) addEntry(items, entry, index, config);
    for (const name of resolved.submodules || []) {
      items.push(
        makeItem({
          name,
          kind: 'module',
          detail: '模块',
          documentation: `模块 \`${name}\`。`,
          insertText: name,
          sortText: `3${name.toLowerCase()}`
        })
      );
    }
  }
  return items;
}

const USE_SHORTCUTS = [
  { path: 'std::collections::HashMap', filter: 'hashmap' },
  { path: 'std::collections::HashSet', filter: 'hashset' },
  { path: 'std::collections::BTreeMap', filter: 'btreemap' },
  { path: 'std::collections::VecDeque', filter: 'vecdeque' },
  { path: 'std::io::{self, Read, Write}', filter: 'io' },
  { path: 'std::path::{Path, PathBuf}', filter: 'path' },
  { path: 'std::sync::{Arc, Mutex}', filter: 'sync' },
  { path: 'std::time::Duration', filter: 'duration' },
  { path: 'std::fs', filter: 'fs' }
];

// ---------------------------------------------------------------------------
// Attributes
// ---------------------------------------------------------------------------

function deriveItems(ctx) {
  return DERIVES.map(([name, doc]) =>
    makeItem({
      name,
      kind: 'interface',
      detail: `derive(${name})`,
      documentation: doc,
      insertText: name,
      sortText: `1${name.toLowerCase()}`
    })
  );
}

function cfgItems() {
  return CFG_VALUES.map(([name, doc]) =>
    makeItem({
      name,
      kind: 'constant',
      detail: 'cfg 条件',
      documentation: doc,
      insertText: name === 'feature' ? 'feature = "${1:name}"' : name,
      insertTextFormat: name === 'feature' ? 'snippet' : 'plaintext',
      sortText: `1${name.toLowerCase()}`
    })
  );
}

function attributeItems(ctx) {
  return ATTRIBUTES.map(([name, doc, insert]) => {
    let text = insert || `#[${name}]`;
    text = text.replace(/^#!?\[/, '').replace(/\]$/, '');
    return makeItem({
      name,
      kind: 'decorator',
      detail: `#[${name}...]`,
      documentation: doc,
      insertText: text,
      insertTextFormat: text.includes('${') ? 'snippet' : 'plaintext',
      sortText: `1${name.toLowerCase()}`
    });
  });
}

module.exports = {
  provideCompletions,
  callSnippet,
  resolvePath,
  projectRootItems,
  normalItems,
  memberItems
};
