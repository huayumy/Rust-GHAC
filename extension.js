'use strict';

/**
 * Rust-GHAC — Grammar Highlighting And Completion.
 *
 * VS Code adapter. The heavy lifting lives in ./src (pure JS, unit-tested);
 * this file connects it to the editor and keeps the workspace index fresh.
 */

const vscode = require('vscode');
const nodePath = require('path');
const { parseRustFile, modulePathForFile } = require('./src/parser');
const { RustIndex, parseCargoToml } = require('./src/indexer');
const { provideCompletions } = require('./src/completion');
const { provideHover } = require('./src/hover');
const { provideSignatureHelp } = require('./src/signature');
const { computeSemanticTokens, SEMANTIC_LEGEND } = require('./src/semantic');

let output;
let statusBar;
let index;
let parsedFiles;
let cargo = { packageName: '', deps: [], edition: '2021' };
let indexReady;
let resolveIndexReady;
let rebuildTimer;
let initialBuild;
let tracing = false;
const docVersions = new Map();

function activate(context) {
  output = vscode.window.createOutputChannel('Rust-GHAC');
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 20);
  statusBar.command = 'rustGhac.showStatus';
  statusBar.text = '$(symbol-structure) Rust-GHAC';
  statusBar.tooltip = 'Rust-GHAC：正在准备索引';
  statusBar.show();
  context.subscriptions.push(output, statusBar);

  index = new RustIndex();
  parsedFiles = new Map();
  indexReady = new Promise((resolve) => {
    resolveIndexReady = resolve;
  });

  registerProviders(context);
  registerCommands(context);
  registerWatchers(context);
  registerEvents(context);

  initialBuild = buildIndex(context);
  initialBuild.catch((err) => {
    log(`索引失败: ${err && err.stack ? err.stack : err}`);
    setStatus('索引失败，点击查看');
    if (resolveIndexReady) resolveIndexReady();
  });

  log('Rust-GHAC 已激活');
}

function deactivate() {
  if (rebuildTimer) clearTimeout(rebuildTimer);
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

function registerProviders(context) {
  const completionProvider = {
    async provideCompletionItems(document, position, token, completionContext) {
      if (!isEnabled() || !config().get('completion.enabled', true)) return undefined;
      if (!isRustDocument(document)) return undefined;
      await waitForIndex(250);
      if (token && token.isCancellationRequested) return undefined;
      await ensureDocumentIndexed(document);
      const text = document.getText();
      const offset = document.offsetAt(position);
      try {
        const items = provideCompletions({
          text,
          offset,
          index,
          cargo,
          filePath: document.uri.scheme === 'file' ? document.uri.fsPath : '',
          config: readConfig()
        });
        if (!items.length) return undefined;
        return new vscode.CompletionList(items.map(toCompletionItem), false);
      } catch (err) {
        log(`补全失败: ${err && err.stack ? err.stack : err}`);
        return undefined;
      }
    }
  };

  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider({ language: 'rust', scheme: '*' }, completionProvider, '.', ':', '<', '#', '!'),
    vscode.languages.registerCompletionItemProvider({ language: 'rust-ghac', scheme: '*' }, completionProvider, '.', ':', '<', '#', '!')
  );

  context.subscriptions.push(
    vscode.languages.registerHoverProvider({ language: 'rust', scheme: '*' }, {
      async provideHover(document, position, token) {
        if (!isEnabled() || !config().get('hover.enabled', true)) return undefined;
        await waitForIndex(200);
        if (token && token.isCancellationRequested) return undefined;
        await ensureDocumentIndexed(document);
        try {
          const hover = provideHover({
            text: document.getText(),
            offset: document.offsetAt(position),
            index,
            filePath: document.uri.scheme === 'file' ? document.uri.fsPath : '',
            workspaceRoot: workspaceRoot()
          });
          if (!hover) return undefined;
          const contents = new vscode.MarkdownString(hover.contents);
          contents.isTrusted = false;
          return new vscode.Hover(contents, new vscode.Range(document.positionAt(hover.range.start), document.positionAt(hover.range.end)));
        } catch (err) {
          log(`Hover 失败: ${err && err.stack ? err.stack : err}`);
          return undefined;
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.languages.registerSignatureHelpProvider({ language: 'rust', scheme: '*' }, {
      async provideSignatureHelp(document, position, token) {
        if (!isEnabled() || !config().get('signatureHelp.enabled', true)) return undefined;
        await waitForIndex(200);
        if (token && token.isCancellationRequested) return undefined;
        await ensureDocumentIndexed(document);
        try {
          const help = provideSignatureHelp({
            text: document.getText(),
            offset: document.offsetAt(position),
            index,
            filePath: document.uri.scheme === 'file' ? document.uri.fsPath : ''
          });
          if (!help) return undefined;
          const result = new vscode.SignatureHelp();
          result.activeSignature = help.activeSignature || 0;
          result.activeParameter = help.activeParameter || 0;
          result.signatures = help.signatures.map((sig) => {
            const info = new vscode.SignatureInformation(sig.label, new vscode.MarkdownString(sig.documentation || ''));
            info.parameters = (sig.parameters || []).map((p) => new vscode.ParameterInformation(p.label, p.documentation || ''));
            return info;
          });
          return result;
        } catch (err) {
          log(`签名帮助失败: ${err && err.stack ? err.stack : err}`);
          return undefined;
        }
      }
    }, '(', ',')
  );

  const legend = new vscode.SemanticTokensLegend(SEMANTIC_LEGEND.tokenTypes, SEMANTIC_LEGEND.tokenModifiers);
  const semanticProvider = {
    provideDocumentSemanticTokens(document, token) {
      if (!isEnabled() || !config().get('semanticTokens.enabled', true)) return new vscode.SemanticTokens(new Uint32Array(0));
      try {
        const data = computeSemanticTokens(document.getText(), index);
        return new vscode.SemanticTokens(Uint32Array.from(data));
      } catch (err) {
        log(`语义高亮失败: ${err && err.stack ? err.stack : err}`);
        return new vscode.SemanticTokens(new Uint32Array(0));
      }
    }
  };
  context.subscriptions.push(
    vscode.languages.registerDocumentSemanticTokensProvider({ language: 'rust', scheme: '*' }, semanticProvider, legend),
    vscode.languages.registerDocumentSemanticTokensProvider({ language: 'rust-ghac', scheme: '*' }, semanticProvider, legend)
  );
}

function toCompletionItem(item) {
  const completion = new vscode.CompletionItem(item.label, kindOf(item.kind));
  completion.detail = item.detail || undefined;
  if (item.documentation) {
    const markdown = new vscode.MarkdownString(item.documentation);
    markdown.isTrusted = false;
    completion.documentation = markdown;
  }
  if (item.insertTextFormat === 'snippet') {
    completion.insertText = new vscode.SnippetString(item.insertText);
  } else {
    completion.insertText = item.insertText;
  }
  completion.filterText = item.filterText;
  completion.sortText = item.sortText;
  if (item.preselect) completion.preselect = true;
  if (item.commitCharacters) completion.commitCharacters = item.commitCharacters;
  return completion;
}

function kindOf(kind) {
  const K = vscode.CompletionItemKind;
  switch (kind) {
    case 'function':
      return K.Function;
    case 'method':
      return K.Method;
    case 'field':
      return K.Field;
    case 'property':
      return K.Property;
    case 'variable':
      return K.Variable;
    case 'constant':
      return K.Constant;
    case 'struct':
    case 'union':
      return K.Struct;
    case 'class':
      return K.Class;
    case 'enum':
      return K.Enum;
    case 'trait':
    case 'interface':
      return K.Interface;
    case 'type':
      return K.TypeParameter;
    case 'module':
    case 'external_crate':
      return K.Module;
    case 'macro':
      return K.Function;
    case 'enumMember':
    case 'variant':
      return K.EnumMember;
    case 'keyword':
      return K.Keyword;
    case 'snippet':
      return K.Snippet;
    case 'decorator':
    case 'attribute':
      return K.Property;
    default:
      return K.Text;
  }
}

// ---------------------------------------------------------------------------
// Indexing
// ---------------------------------------------------------------------------

async function buildIndex(context) {
  const folders = vscode.workspace.workspaceFolders || [];
  if (!folders.length) {
    setStatus('$(symbol-structure) GHAC 就绪');
    if (resolveIndexReady) resolveIndexReady();
    return;
  }

  setStatus('$(sync~spin) GHAC 索引中…');
  const cfg = readConfig();
  const maxFiles = Math.max(1, Number(cfg.indexMaxFiles) || 3000);
  const exclude = buildExclude(cfg.indexExclude);
  await loadCargo();
  const uris = await vscode.workspace.findFiles('**/*.rs', exclude, maxFiles);
  log(`发现 ${uris.length} 个 .rs 文件（上限 ${maxFiles}）`);
  const maxSize = Math.max(16, Number(cfg.indexMaxFileSizeKB) || 1024) * 1024;
  const files = [];
  const batchSize = 8;
  for (let i = 0; i < uris.length; i += batchSize) {
    const batch = uris.slice(i, i + batchSize);
    const parsed = await Promise.all(
      batch.map(async (uri) => {
        try {
          const stat = await vscode.workspace.fs.stat(uri);
          if (stat && stat.size > maxSize) return null;
          const data = await vscode.workspace.fs.readFile(uri);
          const text = Buffer.from(data).toString('utf8');
          return parseRustFile(uri.fsPath, text, { modulePath: modulePathForFile(uri.fsPath) });
        } catch (err) {
          log(`读取失败 ${uri.fsPath}: ${err.message}`);
          return null;
        }
      })
    );
    for (const parsedFile of parsed) if (parsedFile) files.push(parsedFile);
  }

  parsedFiles = new Map(files.map((parsed) => [parsed.filePath, parsed]));
  index.setCargo(cargo);
  index.setFiles(Array.from(parsedFiles.values()));
  updateStatus();
  log(`索引完成：${index.stats.files} 文件 / ${index.stats.types} 类型 / ${index.stats.methods} 方法 / ${index.stats.items} 项`);
  if (resolveIndexReady) resolveIndexReady();
}

async function loadCargo() {
  const merged = { packageName: '', deps: [], edition: '2021', features: [] };
  const deps = new Set();
  try {
    const uris = await vscode.workspace.findFiles('**/Cargo.toml', '**/{target,.git,node_modules}/**', 50);
    for (const uri of uris) {
      try {
        const data = await vscode.workspace.fs.readFile(uri);
        const parsed = parseCargoToml(Buffer.from(data).toString('utf8'));
        if (!merged.packageName && parsed.packageName) merged.packageName = parsed.packageName;
        for (const dep of parsed.deps) deps.add(dep);
        for (const feature of parsed.features) if (!merged.features.includes(feature)) merged.features.push(feature);
      } catch (err) {
        log(`解析 Cargo.toml 失败 ${uri.fsPath}: ${err.message}`);
      }
    }
  } catch (err) {
    log(`查找 Cargo.toml 失败: ${err.message}`);
  }
  merged.deps = Array.from(deps).sort();
  cargo = merged;
  if (index) index.setCargo(cargo);
}

function buildExclude(list) {
  const defaults = ['**/target/**', '**/.git/**', '**/node_modules/**'];
  const values = Array.isArray(list) && list.length ? list : defaults;
  if (values.length === 1) return values[0];
  return '{' + values.join(',') + '}';
}

async function waitForIndex(ms) {
  if (!indexReady) return;
  await Promise.race([indexReady, new Promise((resolve) => setTimeout(resolve, ms))]);
}

async function ensureDocumentIndexed(document) {
  if (!document || (document.languageId !== 'rust' && document.languageId !== 'rust-ghac')) return;
  const fsPath = document.uri.scheme === 'file' ? document.uri.fsPath : '';
  const key = fsPath || document.uri.toString();
  const version = document.version;
  if (docVersions.get(key) === version) return;
  docVersions.set(key, version);
  if (fsPath && parsedFiles.has(fsPath)) {
    // Workspace file: the save/file watcher keeps the index fresh; do not
    // constantly rebuild from unsaved buffers.
    return;
  }
  try {
    const parsed = parseRustFile(fsPath || key, document.getText(), { modulePath: modulePathForFile(fsPath || key) });
    parsedFiles.set(parsed.filePath, parsed);
    index.setFiles(Array.from(parsedFiles.values()));
    updateStatus();
  } catch (err) {
    log(`索引当前文档失败: ${err.message}`);
  }
}

function scheduleRebuild() {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    try {
      index.setFiles(Array.from(parsedFiles.values()));
      updateStatus();
    } catch (err) {
      log(`重建索引失败: ${err.message}`);
    }
  }, 250);
}

function registerWatchers(context) {
  try {
    const watcher = vscode.workspace.createFileSystemWatcher('**/*.rs');
    context.subscriptions.push(watcher);
    watcher.onDidChange(async (uri) => {
      await reparseUri(uri);
    });
    watcher.onDidCreate(async (uri) => {
      await reparseUri(uri);
    });
    watcher.onDidDelete((uri) => {
      parsedFiles.delete(uri.fsPath);
      scheduleRebuild();
    });
  } catch (err) {
    log(`无法监视 .rs 文件: ${err.message}`);
  }

  try {
    const cargoWatcher = vscode.workspace.createFileSystemWatcher('**/Cargo.toml');
    context.subscriptions.push(cargoWatcher);
    cargoWatcher.onDidChange(async () => {
      await loadCargo();
      scheduleRebuild();
    });
    cargoWatcher.onDidCreate(async () => {
      await loadCargo();
      scheduleRebuild();
    });
    cargoWatcher.onDidDelete(async () => {
      await loadCargo();
      scheduleRebuild();
    });
  } catch (err) {
    log(`无法监视 Cargo.toml: ${err.message}`);
  }
}

async function reparseUri(uri) {
  try {
    const data = await vscode.workspace.fs.readFile(uri);
    const text = Buffer.from(data).toString('utf8');
    const parsed = parseRustFile(uri.fsPath, text, { modulePath: modulePathForFile(uri.fsPath) });
    parsedFiles.set(parsed.filePath, parsed);
    scheduleRebuild();
  } catch (err) {
    log(`重新解析失败 ${uri.fsPath}: ${err.message}`);
  }
}

function registerEvents(context) {
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(async (document) => {
      if (document.languageId !== 'rust' || document.uri.scheme !== 'file') return;
      docVersions.delete(document.uri.fsPath);
      await reparseUri(document.uri);
    })
  );
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('rust-ghac.trace')) tracing = config().get('trace', false);
      if (event.affectsConfiguration('rust-ghac')) {
        statusBar.tooltip = statusTooltip();
      }
    })
  );
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(async () => {
      parsedFiles = new Map();
      index = new RustIndex();
      index.setCargo(cargo);
      await buildIndex(context);
    })
  );
}

function registerCommands(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('rustGhac.reindex', async () => {
      parsedFiles = new Map();
      index = new RustIndex();
      index.setCargo(cargo);
      setStatus('$(sync~spin) GHAC 重新索引…');
      await buildIndex(context);
      vscode.window.showInformationMessage(`Rust-GHAC：已重新索引（${index.stats.files} 个文件、${index.stats.types} 个类型）。`);
    }),
    vscode.commands.registerCommand('rustGhac.showStatus', () => {
      showStatus();
    }),
    vscode.commands.registerCommand('rustGhac.showOutput', () => {
      output.show(true);
    }),
    vscode.commands.registerCommand('rustGhac.openSettings', () => {
      vscode.commands.executeCommand('workbench.action.openSettings', '@ext:ruru.rust-ghac');
    }),
    vscode.commands.registerCommand('rustGhac.toggleSemanticTokens', async () => {
      const cfg = config();
      const current = cfg.get('semanticTokens.enabled', true);
      await cfg.update('semanticTokens.enabled', !current, vscode.ConfigurationTarget.Global);
      vscode.window.showInformationMessage(`Rust-GHAC：语义高亮已${!current ? '开启' : '关闭'}。`);
    })
  );
}

function showStatus() {
  const stats = index ? index.stats : { files: 0, types: 0, methods: 0, items: 0, modules: 0 };
  const message = [
    `Rust-GHAC ${stats.files} 文件`,
    `${stats.types} 类型`,
    `${stats.methods} 方法`,
    `${stats.items} 符号`,
    `${stats.modules} 模块`,
    `${cargo.deps.length} 依赖`
  ].join(' · ');
  vscode.window.showInformationMessage(message, '重新索引', '显示日志').then((choice) => {
    if (choice === '重新索引') vscode.commands.executeCommand('rustGhac.reindex');
    if (choice === '显示日志') output.show(true);
  });
  log(message);
}

function updateStatus() {
  if (!statusBar) return;
  const stats = index ? index.stats : null;
  if (!stats) {
    statusBar.text = '$(symbol-structure) Rust-GHAC';
  } else {
    statusBar.text = `$(symbol-structure) GHAC ${stats.types}类型/${stats.files}文件`;
    statusBar.tooltip = statusTooltip();
  }
}

function setStatus(text) {
  if (statusBar) statusBar.text = text;
}

function statusTooltip() {
  if (!index) return 'Rust-GHAC';
  return [
    'Rust-GHAC — Grammar Highlighting And Completion',
    `文件: ${index.stats.files}`,
    `类型: ${index.stats.types}`,
    `方法: ${index.stats.methods}`,
    `符号: ${index.stats.items}`,
    '点击查看统计 / 重新索引'
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function config() {
  return vscode.workspace.getConfiguration('rust-ghac');
}

function isEnabled() {
  return config().get('enabled', true);
}

function tracingOn() {
  return config().get('trace', false);
}

function log(message) {
  if (!output) return;
  const line = `[${new Date().toLocaleTimeString()}] ${message}`;
  output.appendLine(line);
  if (tracingOn()) console.log(`[Rust-GHAC] ${message}`);
}

function isRustDocument(document) {
  return document && (document.languageId === 'rust' || document.languageId === 'rust-ghac');
}

function workspaceRoot() {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  return folder ? folder.uri.fsPath : '';
}

function readConfig() {
  const cfg = config();
  return {
    stdlib: cfg.get('completion.stdlib', true),
    snippets: cfg.get('completion.snippets', true),
    projectSymbols: cfg.get('completion.projectSymbols', true),
    autoParentheses: cfg.get('completion.autoParentheses', true),
    maxItems: cfg.get('completion.maxItems', 300),
    workspaceRoot: workspaceRoot(),
    indexMaxFiles: cfg.get('index.maxFiles', 3000),
    indexMaxFileSizeKB: cfg.get('index.maxFileSizeKB', 1024),
    indexExclude: cfg.get('index.exclude', ['**/target/**', '**/.git/**', '**/node_modules/**'])
  };
}

module.exports = {
  activate,
  deactivate,
  // Exposed for the mock-based test harness and for advanced users.
  _internal: {
    getIndex: () => index,
    getCargo: () => cargo,
    setIndex: (newIndex) => {
      index = newIndex;
    }
  }
};
