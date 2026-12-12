'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.rs'), 'utf8');

const {
  maskRust,
  normalizeType,
  parseParams,
  substituteType
} = require('../src/text');
const { parseRustFile, modulePathForFile } = require('../src/parser');
const { RustIndex, parseCargoToml } = require('../src/indexer');
const { collectScope, inferType } = require('../src/inference');
const { getContext } = require('../src/context');
const { provideCompletions } = require('../src/completion');
const { provideHover } = require('../src/hover');
const { provideSignatureHelp } = require('../src/signature');
const { computeSemanticTokens, SEMANTIC_LEGEND } = require('../src/semantic');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

console.log('Rust-GHAC core tests');

const samplePath = '/proj/src/lib.rs';
const parsed = parseRustFile(samplePath, fixture, { modulePath: 'crate' });
const index = new RustIndex();
index.setFiles([parsed]);

test('maskRust preserves offsets and hides literals/comments', () => {
  const src = 'let a = "x{y}"; // comment\nlet b = r#"raw"#;\nlet c = \'a\';\nlet d: &\'static str = "s";';
  const masked = maskRust(src);
  assert.equal(masked.length, src.length);
  assert.ok(masked.includes('let a ='));
  assert.ok(!masked.includes('comment'));
  assert.ok(!masked.includes('raw'));
  assert.ok(masked.includes("'static"));
  assert.equal(masked.split('\n').length, src.split('\n').length);
});

test('normalizeType and params', () => {
  const n = normalizeType("&'a mut Vec<String>");
  assert.equal(n.base, 'Vec');
  assert.equal(n.args[0], 'String');
  const params = parseParams('&self, id: u64, name: impl Into<String>');
  assert.equal(params.length, 3);
  assert.equal(params[0].isSelf, true);
  assert.equal(params[1].name, 'id');
  assert.equal(params[2].type, 'impl Into<String>');
  assert.equal(substituteType('Option<&T>', { T: 'String' }), 'Option<&String>');
});

test('parser finds Rust items, fields, variants and methods', () => {
  assert.deepEqual([...parsed.types.keys()].sort(), ['Event', 'Registry', 'Repository', 'User']);
  const user = parsed.types.get('User');
  assert.deepEqual(user.fields.map((f) => f.name), ['id', 'name', 'email', 'tags']);
  assert.ok(user.methods.some((m) => m.name === 'display_name'));
  assert.ok(user.assoc.some((m) => m.name === 'new'));
  assert.ok(user.traits.includes('Debug'));
  const event = parsed.types.get('Event');
  assert.deepEqual(event.variants.map((v) => v.name), ['Login', 'Logout', 'Tick']);
  assert.ok(event.variants[0].fields.some((f) => f.name === 'user_id'));
  const repo = parsed.types.get('Repository');
  assert.deepEqual(repo.methods.map((m) => m.name).sort(), ['get', 'insert']);
  assert.ok(parsed.items.some((i) => i.name === 'parse_id' && i.kind === 'function'));
});

test('parser does not include local functions or methods as global items', () => {
  const src = 'fn outer() { fn inner() {} }\nstruct A;\nimpl A { fn m(&self) {} }\n';
  const p = parseRustFile('/proj/src/lib.rs', src, { modulePath: 'crate' });
  assert.ok(p.items.some((i) => i.name === 'outer'));
  assert.ok(p.items.some((i) => i.name === 'm' && i.parent.kind === 'impl'));
  assert.ok(!p.items.some((i) => i.name === 'inner'));
});

test('index merges types and provides module items', () => {
  assert.equal(index.types.size, 4);
  const user = index.getType('User');
  assert.ok(user.methods.length >= 2);
  assert.ok(index.getModuleItems('crate').some((i) => i.name === 'User'));
  assert.ok(index.hasModule('crate'));
});

test('Cargo.toml parsing', () => {
  const cargo = parseCargoToml(`
[package]
name = "demo-app"
edition = "2021"

[dependencies]
serde = { version = "1", features = ["derive"] }
foo-bar = "0.1"

[dev-dependencies]
tokio = { version = "1" }

[features]
default = []
`);
  assert.equal(cargo.packageName, 'demo-app');
  assert.ok(cargo.deps.includes('serde'));
  assert.ok(cargo.deps.includes('foo_bar'));
  assert.ok(cargo.deps.includes('tokio'));
  assert.ok(cargo.features.includes('default'));
});

test('inference handles constructors, chains and unwrapping', () => {
  assert.equal(inferType('Vec::<String>::new()', {}), 'Vec<String>');
  assert.equal(inferType('Vec::<String>::new().get(0).unwrap()', {}), '&String');
  assert.equal(inferType('Some(3)', {}), 'Option<i32>');
  assert.equal(inferType('Some(3).unwrap()', {}), 'i32');
  assert.equal(inferType('"x".to_string()', {}), 'String');
  assert.equal(inferType('HashMap::<String, i32>::new()', {}), 'HashMap<String, i32>');
  assert.equal(inferType('std::fs::read_to_string("x")', {}), 'io::Result<String>');
  assert.equal(inferType('vec![1u8]', {}), 'Vec<u8>');
});

test('scope collection infers locals and self fields', () => {
  const offset = fixture.lastIndexOf('registry.add(user);') + 'registry.'.length;
  const scope = collectScope(fixture, offset, index, samplePath);
  assert.equal(scope.selfType, null);
  assert.equal(scope.locals.get('registry').type, 'Registry');
  assert.equal(scope.locals.get('user').type, 'User');
  const selfOffset = fixture.lastIndexOf('self.tags.push(tag);') + 'self.'.length;
  const selfScope = collectScope(fixture, selfOffset, index, samplePath);
  assert.equal(selfScope.selfType, 'User');
  assert.ok(selfScope.selfFields.some((f) => f.name === 'tags'));
});

function complete(src, needle, occurrence = 'last', extra = '', overrideIndex = index) {
  const idx = occurrence === 'last' ? src.lastIndexOf(needle) : src.indexOf(needle);
  assert.ok(idx >= 0, `needle not found: ${needle}`);
  let offset = idx + needle.length;
  let text = src;
  if (extra) {
    text = src.slice(0, offset) + extra + src.slice(offset);
    offset += extra.length;
  }
  const ctx = getContext(text, offset, overrideIndex, samplePath);
  const items = provideCompletions({ text, offset, index: overrideIndex, filePath: samplePath, cargo: { deps: ['serde'] }, config: { workspaceRoot: '/proj' } });
  return { ctx, items };
}

test('completion: self members', () => {
  const src = 'fn f() {\n    self.\n}\n';
  const srcFull = 'impl User { fn f(&self) {\n    self.\n} }\n';
  const { ctx, items } = complete(srcFull, 'self.', 'last');
  assert.equal(ctx.kind, 'member');
  const labels = items.map((i) => i.label);
  assert.ok(labels.includes('id'));
  assert.ok(labels.includes('tags'));
  assert.ok(labels.includes('display_name'));
  assert.ok(labels.includes('add_tag'));
});

test('completion: user struct members and generic substitution', () => {
  const src = 'fn f() {\n    let u = User::new(1, "Ada");\n    u.\n}\n';
  const { ctx, items } = complete(src, 'u.');
  assert.equal(ctx.kind, 'member');
  const labels = items.map((i) => i.label);
  assert.ok(labels.includes('name'));
  assert.ok(labels.includes('id'));
  assert.ok(labels.includes('display_name'));
  const src2 = 'fn f() {\n    let v: Vec<String> = Vec::new();\n    v.\n}\n';
  const r2 = complete(src2, 'v.');
  const push = r2.items.find((i) => i.label === 'push');
  assert.ok(push);
  assert.ok(push.detail.includes('String'));
  assert.ok(push.insertText.includes('${1:value}'));
});

test('completion: HashMap methods', () => {
  const src = 'fn f() {\n    let m = HashMap::<String, i32>::new();\n    m.\n}\n';
  const { items } = complete(src, 'm.');
  const get = items.find((i) => i.label === 'get');
  assert.ok(get);
  assert.ok(get.detail.includes('Option'));
  assert.ok(items.some((i) => i.label === 'insert'));
});

test('completion: use paths and std modules', () => {
  const r = complete('use std::collections::', 'use std::collections::');
  assert.equal(r.ctx.kind, 'use');
  assert.ok(r.items.some((i) => i.label === 'HashMap'));
  const p = complete('std::collections::', 'std::collections::');
  assert.equal(p.ctx.kind, 'path');
  assert.ok(p.items.some((i) => i.label === 'BTreeMap'));
  const t = complete('Option::', 'Option::');
  assert.ok(t.items.some((i) => i.label === 'Some'));
});

test('completion: derive and attributes', () => {
  const d = complete('#[derive(', '#[derive(');
  assert.equal(d.ctx.kind, 'derive');
  assert.ok(d.items.some((i) => i.label === 'Clone'));
  const a = complete('#[ser', '#[ser');
  assert.equal(a.ctx.kind, 'attribute');
  assert.ok(a.items.some((i) => i.label === 'serde'));
});

test('completion: snippets, keywords and fields', () => {
  const f = complete('for ', 'for ');
  assert.ok(f.items.some((i) => i.label.startsWith('for')));
  const s = complete('fn f() {\n    let x = Foo { ', 'Foo { ');
  assert.equal(s.ctx.kind, 'field');
});

test('completion: struct literal fields', () => {
  const src = 'struct Point { x: i32, y: i32 }\nfn f() {\n    let p = Point { \n}\n';
  const localParsed = parseRustFile('/proj/src/lib.rs', src, { modulePath: 'crate' });
  const localIndex = new RustIndex();
  localIndex.setFiles([localParsed]);
  const r = complete(src, 'Point { ', 'last', '', localIndex);
  assert.equal(r.ctx.kind, 'field');
  const labels = r.items.map((i) => i.label);
  assert.ok(labels.includes('x'));
  assert.ok(labels.includes('y'));
  assert.ok(labels.includes('..Default::default()'));
});

test('completion: unknown receiver offers universal methods', () => {
  const src = 'fn f() {\n    unknown.\n}\n';
  const r = complete(src, 'unknown.');
  assert.equal(r.ctx.kind, 'member');
  assert.ok(r.items.some((i) => i.label === 'clone'));
});

test('hover: workspace type, method and std type', () => {
  const userOffset = fixture.indexOf('pub struct User') + 11;
  const h = provideHover({ text: fixture, offset: userOffset, index, filePath: samplePath, workspaceRoot: '/proj' });
  assert.ok(h && h.contents.includes('A user of the system.'));
  const methodOffset = fixture.indexOf('fn display_name') + 4;
  const m = provideHover({ text: fixture, offset: methodOffset, index, filePath: samplePath, workspaceRoot: '/proj' });
  assert.ok(m && m.contents.includes('display_name'));
  const vecOffset = 'let v: Vec<String> = Vec::new();'.indexOf('Vec::new') + 5;
  const v = provideHover({ text: 'let v: Vec<String> = Vec::new();', offset: vecOffset, index: null, filePath: '' });
  assert.ok(v && v.contents.includes('Vec'));
});

test('signature help: project and std functions', () => {
  const src = 'fn f() {\n    User::new(\n}\n';
  const offset = src.indexOf('User::new(') + 'User::new('.length;
  const help = provideSignatureHelp({ text: src, offset, index, filePath: samplePath });
  assert.ok(help);
  assert.equal(help.signatures.length, 1);
  assert.equal(help.signatures[0].parameters.length, 2);
  assert.equal(help.activeParameter, 0);
  const src2 = 'fn f() {\n    User::new(1,\n}\n';
  const offset2 = src2.indexOf('User::new(') + 'User::new(1,'.length;
  const help2 = provideSignatureHelp({ text: src2, offset: offset2, index, filePath: samplePath });
  assert.ok(help2);
  assert.equal(help2.activeParameter, 1);
  const src3 = 'std::fs::read_to_string(';
  const help3 = provideSignatureHelp({ text: src3, offset: src3.length, index, filePath: samplePath });
  assert.ok(help3);
  assert.ok(help3.signatures[0].label.includes('io::Result'));
});

test('semantic tokens encode valid legend indices', () => {
  const data = computeSemanticTokens(fixture, index);
  assert.equal(data.length % 5, 0);
  assert.ok(data.length > 0);
  let line = 0;
  for (let i = 0; i < data.length; i += 5) {
    line += data[i];
    assert.ok(data[i + 3] >= 0 && data[i + 3] < SEMANTIC_LEGEND.tokenTypes.length);
    assert.ok(data[i + 4] >= 0);
  }
  assert.ok(data.length / 5 >= 5);
});

test('grammar and language configuration are valid JSON', () => {
  const grammar = JSON.parse(fs.readFileSync(path.join(root, 'syntaxes', 'rust.tmLanguage.json'), 'utf8'));
  assert.equal(grammar.scopeName, 'source.rust.ghac');
  assert.ok(grammar.patterns.length > 10);
  assert.ok(grammar.repository.comments);
  const repoKeys = new Set(Object.keys(grammar.repository));
  const missing = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.include === 'string' && node.include.startsWith('#')) {
      const key = node.include.slice(1).split('#')[0];
      if (key && !repoKeys.has(key)) missing.push(key);
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(grammar);
  assert.deepEqual(missing, []);
  JSON.parse(fs.readFileSync(path.join(root, 'language-configuration.json'), 'utf8'));
});

test('package manifest declares language, grammar and commands', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'rust-ghac');
  assert.equal(pkg.displayName, 'Rust-GHAC');
  assert.ok(pkg.contributes.grammars.some((g) => g.language === 'rust-ghac'));
  assert.ok(pkg.contributes.languages.some((l) => l.id === 'rust-ghac'));
  assert.ok(pkg.activationEvents.includes('onLanguage:rust'));
  assert.ok(pkg.contributes.commands.some((c) => c.command === 'rustGhac.reindex'));
});

test('modulePathForFile maps src modules', () => {
  assert.equal(modulePathForFile('/p/src/main.rs'), 'crate');
  assert.equal(modulePathForFile('/p/src/lib.rs'), 'crate');
  assert.equal(modulePathForFile('/p/src/foo.rs'), 'crate::foo');
  assert.equal(modulePathForFile('/p/src/foo/mod.rs'), 'crate::foo');
  assert.equal(modulePathForFile('/p/src/foo/bar.rs'), 'crate::foo::bar');
});

// ---------------------------------------------------------------------------
// Extension adapter test through a mocked VS Code API.
// ---------------------------------------------------------------------------

async function adapterTests() {
  console.log('Extension adapter tests (mock VS Code)');
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, isMain, options) {
    if (request === 'vscode') return require.resolve('./mock-vscode.js');
    return originalResolve.call(this, request, parent, isMain, options);
  };

  let extension;
  let mock;
  try {
    mock = require('./mock-vscode.js');
    extension = require('../extension.js');
  } finally {
    Module._resolveFilename = originalResolve;
  }

  const subscriptions = [];
  const context = { subscriptions };
  await extension.activate(context);
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const idx = extension._internal.getIndex();
    if (idx && idx.stats.files > 0) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  const idx = extension._internal.getIndex();
  assert.equal(idx.stats.files, 1);
  assert.ok(idx.getType('User'));

  assert.ok(mock.__registrations.completion.length >= 2);
  assert.ok(mock.__registrations.hover.length >= 1);
  assert.ok(mock.__registrations.signature.length >= 1);
  assert.ok(mock.__registrations.semantic.length >= 1);

  const doc = new mock.__MockDocument(fixture, mock.__fixturePath);
  const registryOffset = fixture.lastIndexOf('registry.add(user);') + 'registry.'.length;
  const position = doc.positionAt(registryOffset);
  const completion = await mock.__registrations.completion[0].provider.provideCompletionItems(doc, position, { isCancellationRequested: false }, {});
  assert.ok(completion && Array.isArray(completion.items));
  const labels = completion.items.map((i) => i.label);
  assert.ok(labels.includes('add'), `completion labels: ${labels.join(',')}`);
  assert.ok(labels.includes('find'));

  const userOffset = fixture.indexOf('pub struct User') + 11;
  const hover = await mock.__registrations.hover[0].provider.provideHover(doc, doc.positionAt(userOffset), { isCancellationRequested: false });
  assert.ok(hover);
  assert.ok(String(hover.contents.value || hover.contents).includes('A user of the system.'));

  const sigDoc = new mock.__MockDocument('fn f() {\n    User::new(\n}\n', mock.__fixturePath);
  const sig = await mock.__registrations.signature[0].provider.provideSignatureHelp(sigDoc, sigDoc.positionAt(sigDoc.getText().indexOf('User::new(') + 'User::new('.length), { isCancellationRequested: false });
  assert.ok(sig && sig.signatures.length);
  assert.equal(sig.signatures[0].parameters.length, 2);

  const tokens = mock.__registrations.semantic[0].provider.provideDocumentSemanticTokens(doc, { isCancellationRequested: false });
  assert.ok(tokens && tokens.data instanceof Uint32Array);
  assert.equal(tokens.data.length % 5, 0);

  await mock.commands.executeCommand('rustGhac.reindex');
  assert.ok(extension._internal.getIndex().stats.files >= 1);
  extension.deactivate();
  console.log('  ✓ extension activates, indexes and serves all providers');
  passed++;
}

adapterTests()
  .then(() => {
    console.log(`\n${passed} tests passed${process.exitCode ? ' (with failures)' : ''}`);
  })
  .catch((err) => {
    console.error('  ✗ extension adapter test');
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  });
