'use strict';

/**
 * Signature help for Rust-GHAC's indexed symbols and the standard library.
 */

const { maskRust, formatSignature, normalizeType } = require('./text');
const { callContext, extractReceiver } = require('./context');
const { collectScope, inferType } = require('./inference');
const {
  getType,
  methodsFor,
  assocFor,
  stdModule,
  TYPES
} = require('./stdlib');

function provideSignatureHelp(input) {
  const text = String(input.text || '');
  const offset = Math.max(0, Math.min(input.offset || 0, text.length));
  const index = input.index || null;
  const filePath = input.filePath || '';
  const call = callContext(text, offset);
  if (!call || !call.callee) return null;
  const candidates = resolveCallee(text, offset, call, index, filePath);
  if (!candidates.length) return null;

  const signatures = candidates.map((candidate) => buildSignature(candidate));
  const active = Math.min(call.activeParameter || 0, Math.max(0, signatures[0].parameters.length - 1));
  return {
    signatures,
    activeSignature: 0,
    activeParameter: active
  };
}

function resolveCallee(text, offset, call, index, filePath) {
  const callee = call.callee;
  const segments = callee.split('::').filter(Boolean);
  const name = segments[segments.length - 1];
  const out = [];

  // Method call: `receiver.name(`.
  if (call.calleeStart > 0) {
    const before = maskRust(text.slice(0, call.calleeStart));
    const dot = before.lastIndexOf('.');
    if (dot !== -1) {
      const receiver = extractReceiver(before, dot);
      if (receiver) {
        const scope = collectScope(text, offset, index, filePath);
        let type = receiver === 'self' && scope.selfType ? scope.selfType : inferType(receiver, {
          text,
          masked: maskRust(text),
          offset,
          locals: scope.locals,
          index,
          selfType: scope.selfType,
          modulePath: scope.modulePath,
          filePath
        });
        if (type) {
          const method = methodsFor(type, index).find((m) => m.name === name);
          if (method) {
            out.push({ ...method, name, signature: method.signature, params: method.params, ret: method.ret || method.returnType });
            return out;
          }
        }
      }
    }
  }

  // Path: Type::assoc or std::module::function.
  if (segments.length >= 2) {
    const typeName = segments[segments.length - 2];
    const type = getType(typeName) || (index && index.getType(typeName));
    if (type) {
      const assoc = assocFor(type.name, index).find((a) => a.name === name);
      if (assoc) {
        out.push({ ...assoc, name, params: assoc.params, ret: assoc.ret || assoc.returnType, signature: assoc.signature });
        return out;
      }
    }
    const module = stdModule(segments.slice(0, -1).join('::'));
    if (module) {
      const fn = (module.items || []).find((i) => i.name === name && i.kind === 'function');
      if (fn) {
        out.push({ ...fn, name, params: fn.params, ret: fn.ret, signature: fn.sig });
        return out;
      }
    }
  }

  // Project free functions.
  if (index) {
    for (const item of index.getItems(name)) {
      if (item.kind === 'function') out.push({ ...item, name, params: item.params, ret: item.returnType, signature: item.signature });
    }
  }

  // Built-in associated functions (e.g. Vec::new).
  if (segments.length === 1 && getType(name)) {
    for (const assoc of assocFor(name, index)) {
      if (assoc.name === name) out.push({ ...assoc, name, params: assoc.params, ret: assoc.ret, signature: assoc.signature });
    }
  }

  return out;
}

function buildSignature(candidate) {
  const params = (candidate.params || []).filter((p) => !isSelfParam(p));
  const label = candidate.signature && !params.length
    ? candidate.signature
    : formatSignature(candidate.name, params, candidate.ret || candidate.returnType || '');
  const docs = [];
  if (candidate.doc || candidate.docs) docs.push(candidate.doc || candidate.docs);
  if (candidate.owner) docs.push(`来自 \`${candidate.owner}\``);
  return {
    label,
    documentation: docs.join('\n\n'),
    parameters: params.map((p) => {
      const raw = typeof p === 'string' ? p : p.raw || `${p.name}: ${p.type}`;
      return { label: raw, documentation: '' };
    })
  };
}

function isSelfParam(p) {
  if (typeof p === 'string') return /\bself\b/.test(p);
  return !!(p && (p.isSelf || p.name === 'self'));
}

module.exports = { provideSignatureHelp };
