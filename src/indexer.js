'use strict';

/**
 * Workspace-wide symbol index built from parseRustFile() results.
 */

const { normalizeType, splitTopLevel } = require('./text');

const GLOBAL_KINDS = new Set(['function', 'struct', 'enum', 'trait', 'union', 'type', 'constant', 'static', 'macro', 'module', 'external_crate']);

class RustIndex {
  constructor() {
    this.cargo = { packageName: '', deps: [], edition: '2021' };
    this.files = new Map();
    this.types = new Map();
    this.items = [];
    this.itemsByName = new Map();
    this.modulePaths = new Set();
    this.moduleItems = new Map();
    this.moduleChildren = new Map();
    this.moduleOfFile = new Map();
    this._itemKeys = new Set();
    this.stats = { files: 0, types: 0, methods: 0, items: 0, modules: 0 };
  }

  setCargo(cargo) {
    this.cargo = cargo || { packageName: '', deps: [], edition: '2021' };
  }

  setFiles(parsedFiles) {
    this.files = new Map();
    for (const parsed of parsedFiles || []) {
      if (!parsed || !parsed.filePath) continue;
      this.files.set(parsed.filePath, parsed);
    }
    this.rebuild();
  }

  rebuild() {
    this.types = new Map();
    this.items = [];
    this.itemsByName = new Map();
    this.modulePaths = new Set();
    this.moduleItems = new Map();
    this.moduleChildren = new Map();
    this._itemKeys = new Set();

    for (const parsed of this.files.values()) {
      this.moduleOfFile.set(parsed.filePath, parsed.modulePath);
      this.addModulePath(parsed.modulePath);
      this.mergeTypes(parsed.types);
      for (const item of parsed.items) {
        this.considerItem(item);
      }
    }

    // Make sure every type and module has an entry.
    for (const type of this.types.values()) {
      this.addModulePath(type.modulePath || 'crate');
      this.addModuleItem(type.modulePath || 'crate', {
        name: type.name,
        kind: type.kind,
        doc: type.docs,
        signature: `${type.kind} ${type.name}`,
        typeName: type.name,
        filePath: type.filePath,
        line: type.line,
        modulePath: type.modulePath || 'crate',
        isType: true
      });
    }

    this.finalizeModules();
    this.stats = {
      files: this.files.size,
      types: this.types.size,
      methods: Array.from(this.types.values()).reduce((n, t) => n + (t.methods ? t.methods.length : 0), 0),
      items: this.items.length,
      modules: this.modulePaths.size
    };
  }

  mergeTypes(types) {
    if (!types) return;
    for (const type of types.values()) {
      const existing = this.types.get(type.name);
      if (!existing) {
        this.types.set(type.name, {
          ...type,
          fields: (type.fields || []).slice(),
          variants: (type.variants || []).slice(),
          methods: (type.methods || []).slice(),
          assoc: (type.assoc || []).slice(),
          traits: (type.traits || []).slice()
        });
        continue;
      }
      for (const field of type.fields || []) {
        if (!existing.fields.some((f) => f.name === field.name)) existing.fields.push(field);
      }
      for (const variant of type.variants || []) {
        if (!existing.variants.some((v) => v.name === variant.name)) existing.variants.push(variant);
      }
      for (const method of type.methods || []) {
        if (!existing.methods.some((m) => m.name === method.name && (m.traitName || '') === (method.traitName || ''))) {
          existing.methods.push(method);
        }
      }
      for (const assoc of type.assoc || []) {
        if (!existing.assoc.some((a) => a.name === assoc.name)) existing.assoc.push(assoc);
      }
      for (const trait of type.traits || []) {
        if (!existing.traits.includes(trait)) existing.traits.push(trait);
      }
      if (!existing.docs && type.docs) existing.docs = type.docs;
      if (existing.kind === 'struct' && (type.kind === 'enum' || type.kind === 'trait' || type.kind === 'union')) {
        existing.kind = type.kind;
      }
    }
  }

  considerItem(item) {
    if (!item || !GLOBAL_KINDS.has(item.kind)) return;
    if (item.parent && (item.parent.kind === 'impl' || item.parent.kind === 'trait')) return;
    if (item.kind === 'impl') return;
    const modulePath = item.modulePath || 'crate';
    this.addModulePath(modulePath);
    const record = {
      name: item.name,
      kind: item.kind,
      docs: item.docs,
      signature: item.signature,
      params: item.params,
      returnType: item.returnType,
      generics: item.generics,
      type: item.type,
      filePath: item.filePath,
      line: item.line,
      column: item.column,
      modulePath,
      isAsync: item.isAsync,
      isUnsafe: item.isUnsafe,
      isConstFn: item.isConstFn,
      visibility: item.visibility,
      parentKind: item.parent ? item.parent.kind : null,
      isType: ['struct', 'enum', 'trait', 'union', 'type'].includes(item.kind)
    };
    const key = `${modulePath}|${item.kind}|${item.name}`;
    if (this._itemKeys.has(key)) return;
    this._itemKeys.add(key);
    record.key = key;
    this.items.push(record);
    if (!this.itemsByName.has(item.name)) this.itemsByName.set(item.name, []);
    this.itemsByName.get(item.name).push(record);
    this.addModuleItem(modulePath, record);
    if (item.kind === 'module') this.addModulePath(`${modulePath}::${item.name}`);
  }

  addModulePath(path) {
    if (!path) return;
    const parts = String(path).split('::').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) {
      const p = parts.slice(0, i).join('::');
      this.modulePaths.add(p);
      this.moduleItems.set(p, this.moduleItems.get(p) || []);
    }
  }

  addModuleItem(modulePath, item) {
    const list = this.moduleItems.get(modulePath) || [];
    if (!list.some((x) => x.name === item.name && x.kind === item.kind)) list.push(item);
    this.moduleItems.set(modulePath, list);
  }

  finalizeModules() {
    this.moduleChildren = new Map();
    for (const path of this.modulePaths) {
      const parent = path.split('::').slice(0, -1).join('::');
      if (!parent) continue;
      const name = path.split('::').pop();
      if (!this.moduleChildren.has(parent)) this.moduleChildren.set(parent, []);
      const arr = this.moduleChildren.get(parent);
      if (!arr.includes(name)) arr.push(name);
    }
    for (const arr of this.moduleChildren.values()) arr.sort();
  }

  getType(name) {
    if (!name) return null;
    const base = normalizeType(String(name)).base;
    return this.types.get(base) || this.types.get(String(name).replace(/^r#/, '')) || null;
  }

  getTypesByName(name) {
    return this.types.get(name) ? [this.types.get(name)] : [];
  }

  getItems(name) {
    return this.itemsByName.get(name) || [];
  }

  getItem(name, kind) {
    const list = this.getItems(name);
    return list.find((x) => !kind || x.kind === kind) || null;
  }

  getModuleItems(path) {
    return (this.moduleItems.get(path) || []).slice();
  }

  getSubmodules(path) {
    return (this.moduleChildren.get(path) || []).slice();
  }

  hasModule(path) {
    return this.modulePaths.has(path);
  }

  allModules() {
    return Array.from(this.modulePaths).sort();
  }

  moduleOf(filePath) {
    const parsed = this.files.get(filePath);
    return parsed ? parsed.modulePath : this.moduleOfFile.get(filePath) || 'crate';
  }

  /** All project types (used for dot completion fallback and semantic tokens). */
  typeList() {
    return Array.from(this.types.values());
  }
}

function parseCargoToml(text) {
  const result = { packageName: '', deps: [], edition: '2021', features: [] };
  let section = '';
  const lines = String(text || '').split(/\r?\n/);
  const deps = new Set();
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const sectionMatch = /^\[([^\]]+)\]/.exec(line);
    if (sectionMatch) {
      section = sectionMatch[1].trim();
      if (section.startsWith('dependencies.') || section.startsWith('dev-dependencies.') || section.startsWith('build-dependencies.')) {
        const name = section.split('.').pop();
        if (name) deps.add(name.replace(/-/g, '_'));
      }
      continue;
    }
    if (section === 'package') {
      const m = /^name\s*=\s*"([^"]+)"/.exec(line);
      if (m) result.packageName = m[1];
      const e = /^edition\s*=\s*"([^"]+)"/.exec(line);
      if (e) result.edition = e[1];
    } else if (/^(?:dev-|build-)?dependencies$/.test(section)) {
      const m = /^([A-Za-z0-9_-]+)\s*=/.exec(line);
      if (m) deps.add(m[1].replace(/-/g, '_'));
    } else if (/^(?:dev-|build-)?dependencies\.[A-Za-z0-9_-]+$/.test(section)) {
      deps.add(section.split('.').pop().replace(/-/g, '_'));
    } else if (section === 'features') {
      const m = /^([A-Za-z0-9_-]+)\s*=/.exec(line);
      if (m) result.features.push(m[1]);
    }
  }
  result.deps = Array.from(deps).sort();
  result.crateName = result.packageName.replace(/-/g, '_');
  return result;
}

module.exports = { RustIndex, parseCargoToml };
