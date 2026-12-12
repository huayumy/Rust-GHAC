'use strict';

/**
 * Minimal VS Code API mock used by the extension adapter test. It is not a
 * general-purpose emulator; it implements exactly what extension.js touches.
 */

const fs = require('fs');
const nodePath = require('path');

const registrations = {
  completion: [],
  hover: [],
  signature: [],
  semantic: [],
  commands: new Map()
};

class Disposable {
  dispose() {}
}

class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class Range {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}

class Uri {
  constructor(fsPath) {
    this.fsPath = fsPath;
    this.scheme = fsPath.startsWith('untitled:') ? 'untitled' : 'file';
    this.path = fsPath;
  }
  static file(fsPath) {
    return new Uri(fsPath);
  }
  static parse(value) {
    return new Uri(String(value).replace(/^file:\/\//, ''));
  }
  toString() {
    return `${this.scheme}://${this.fsPath}`;
  }
}

class CompletionItem {
  constructor(label, kind) {
    this.label = label;
    this.kind = kind;
  }
}

class CompletionList {
  constructor(items, isIncomplete) {
    this.items = items || [];
    this.isIncomplete = !!isIncomplete;
  }
}

class SnippetString {
  constructor(value) {
    this.value = value;
  }
}

class MarkdownString {
  constructor(value) {
    this.value = value;
    this.isTrusted = false;
  }
  appendMarkdown(value) {
    this.value += value;
    return this;
  }
}

class Hover {
  constructor(contents, range) {
    this.contents = contents;
    this.range = range;
  }
}

class SignatureHelp {
  constructor() {
    this.signatures = [];
    this.activeSignature = 0;
    this.activeParameter = 0;
  }
}

class SignatureInformation {
  constructor(label, documentation) {
    this.label = label;
    this.documentation = documentation;
    this.parameters = [];
  }
}

class ParameterInformation {
  constructor(label, documentation) {
    this.label = label;
    this.documentation = documentation;
  }
}

class SemanticTokens {
  constructor(data) {
    this.data = data;
  }
}

class SemanticTokensLegend {
  constructor(tokenTypes, tokenModifiers) {
    this.tokenTypes = tokenTypes || [];
    this.tokenModifiers = tokenModifiers || [];
  }
}

class EventEmitter {
  constructor() {
    this.event = () => new Disposable();
  }
  fire() {}
  dispose() {}
}

const CompletionItemKind = {
  Text: 0,
  Method: 1,
  Function: 2,
  Constructor: 3,
  Field: 4,
  Variable: 5,
  Class: 6,
  Interface: 7,
  Module: 8,
  Property: 9,
  Unit: 10,
  Value: 11,
  Enum: 12,
  Keyword: 13,
  Snippet: 14,
  Color: 15,
  File: 16,
  Reference: 17,
  Folder: 18,
  EnumMember: 19,
  Constant: 20,
  Struct: 21,
  Event: 22,
  Operator: 23,
  TypeParameter: 24
};

const workspaceFolders = [{ uri: Uri.file('/proj'), name: 'proj', index: 0 }];
const settings = {};
const fixturePath = nodePath.join(__dirname, 'fixtures', 'sample.rs');

const workspace = {
  workspaceFolders,
  getConfiguration(section) {
    return {
      get(key, fallback) {
        const full = `${section}.${key}`;
        return Object.prototype.hasOwnProperty.call(settings, full) ? settings[full] : Object.prototype.hasOwnProperty.call(settings, key) ? settings[key] : fallback;
      },
      update(key, value) {
        settings[`${section}.${key}`] = value;
        return Promise.resolve();
      }
    };
  },
  async findFiles(include, exclude, maxResults) {
    if (include.includes('Cargo.toml')) return [];
    const uri = Uri.file(fixturePath);
    return maxResults ? [uri].slice(0, maxResults) : [uri];
  },
  fs: {
    async readFile(uri) {
      return fs.promises.readFile(uri.fsPath);
    },
    async stat(uri) {
      const stat = await fs.promises.stat(uri.fsPath);
      return { size: stat.size };
    }
  },
  onDidSaveTextDocument() {
    return new Disposable();
  },
  onDidChangeConfiguration() {
    return new Disposable();
  },
  onDidChangeWorkspaceFolders() {
    return new Disposable();
  },
  createFileSystemWatcher() {
    return {
      onDidChange() {
        return new Disposable();
      },
      onDidCreate() {
        return new Disposable();
      },
      onDidDelete() {
        return new Disposable();
      },
      dispose() {}
    };
  }
};

const outputs = [];
const window = {
  createOutputChannel() {
    const channel = {
      lines: [],
      appendLine(line) {
        this.lines.push(line);
      },
      show() {},
      dispose() {}
    };
    outputs.push(channel);
    return channel;
  },
  createStatusBarItem() {
    return { show() {}, dispose() {}, text: '', tooltip: '', command: '' };
  },
  showInformationMessage() {
    return Promise.resolve(undefined);
  }
};

const languages = {
  registerCompletionItemProvider(selector, provider, ...triggers) {
    registrations.completion.push({ selector, provider, triggers });
    return new Disposable();
  },
  registerHoverProvider(selector, provider) {
    registrations.hover.push({ selector, provider });
    return new Disposable();
  },
  registerSignatureHelpProvider(selector, provider, ...triggers) {
    registrations.signature.push({ selector, provider, triggers });
    return new Disposable();
  },
  registerDocumentSemanticTokensProvider(selector, provider, legend) {
    registrations.semantic.push({ selector, provider, legend });
    return new Disposable();
  }
};

const commands = {
  registerCommand(id, handler) {
    registrations.commands.set(id, handler);
    return new Disposable();
  },
  async executeCommand(id, ...args) {
    const handler = registrations.commands.get(id);
    if (handler) return handler(...args);
    return undefined;
  }
};

class MockDocument {
  constructor(text, fsPath = fixturePath, languageId = 'rust') {
    this.text = text;
    this.uri = Uri.file(fsPath);
    this.languageId = languageId;
    this.version = 1;
    this.lineStarts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') this.lineStarts.push(i + 1);
  }
  getText() {
    return this.text;
  }
  offsetAt(position) {
    const base = this.lineStarts[Math.min(position.line, this.lineStarts.length - 1)] || 0;
    return Math.min(this.text.length, base + position.character);
  }
  positionAt(offset) {
    let line = 0;
    for (let i = 0; i < this.lineStarts.length; i++) {
      if (this.lineStarts[i] <= offset) line = i;
      else break;
    }
    return new Position(line, offset - this.lineStarts[line]);
  }
}

module.exports = {
  Disposable,
  Position,
  Range,
  Uri,
  CompletionItem,
  CompletionList,
  SnippetString,
  MarkdownString,
  Hover,
  SignatureHelp,
  SignatureInformation,
  ParameterInformation,
  SemanticTokens,
  SemanticTokensLegend,
  EventEmitter,
  CompletionItemKind,
  StatusBarAlignment: { Left: 1, Right: 2 },
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  workspace,
  window,
  languages,
  commands,
  __registrations: registrations,
  __settings: settings,
  __fixturePath: fixturePath,
  __outputs: outputs,
  __MockDocument: MockDocument
};
