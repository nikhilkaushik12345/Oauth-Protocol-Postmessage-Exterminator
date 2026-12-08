'use strict';
// Phase 2 — interprocedural / cross-module analysis.
// Builds, for a directory of JS files:
//  - exports map: file -> { name -> { kind, node, value } }
//    kinds: 'function', 'array', 'string', 'regex', 'other'
//  - import map: file -> { localName -> { fromFile, exportedName } }
//  - helpers map: name -> { fnNode, file, content } for functions that
//    take an origin value and return a comparison (validation helpers)
//  - config values: exported const arrays / strings / regex patterns
// Resolution is recorded as EXACTLY_RESOLVED / PARTIALLY_RESOLVED /
// UNKNOWN / NOT_ANALYZED — never guessed.
const fs = require('fs');
const path = require('path');
const { parseSource } = require('./parser');
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;

function exprStr(node) {
  try { return generate(node).code; } catch { return ''; }
}
// Bus emit methods whose first argument is a string channel — the static
// cross-file forward table (v9). Whether the emit sits inside a real
// message listener is verified later, in project.js, against the emitting
// file's analysed listeners; this table alone never attributes anything.
const BUS_EMIT_METHODS = new Set(['emit', 'publish', 'dispatch', 'trigger', 'broadcast']);

function listJsFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(js|mjs|cjs|jsx|ts|tsx)$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out.sort();
}

function literalValue(node) {
  if (!node) return { resolvable: false };
  if (node.type === 'StringLiteral') return { resolvable: true, value: node.value };
  if (node.type === 'ArrayExpression') {
    const vals = [];
    for (const el of node.elements || []) {
      if (!el || el.type !== 'StringLiteral') return { resolvable: false };
      vals.push(el.value);
    }
    return { resolvable: true, value: vals };
  }
  if (node.type === 'RegExpLiteral') return { resolvable: true, value: node.pattern, flags: node.flags || '' };
  if (node.type === 'TemplateLiteral' && node.quasis.length === 1) {
    return { resolvable: true, value: node.quasis[0].value.cooked };
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const l = literalValue(node.left), r = literalValue(node.right);
    if (l.resolvable && r.resolvable && typeof l.value === 'string' && typeof r.value === 'string') {
      return { resolvable: true, value: l.value + r.value };
    }
  }
  return { resolvable: false };
}

// Does a function body compare its first parameter to a full-origin string?
function helperValidationKind(fnNode) {
  if (!fnNode || !fnNode.params || !fnNode.params[0]) return null;
  const param = fnNode.params[0].type === 'Identifier' ? fnNode.params[0].name : null;
  if (!param) return null;
  let kind = null;
  const walk = (node) => {
    if (!node || typeof node.type !== 'string' || kind) return;
    if (node.type === 'BinaryExpression' && ['===', '=='].includes(node.operator)) {
      const sides = [node.left, node.right];
      const hasParam = sides.some((s) => s && s.type === 'Identifier' && s.name === param);
      const other = sides.find((s) => s && s.type === 'StringLiteral' && /^https?:\/\//.test(s.value));
      if (hasParam && other) kind = 'EXACT_ORIGIN_VALIDATION';
      const allow = sides.find((s) => s && s.type === 'Identifier');
      if (hasParam && allow && /ALLOWED|ALLOWLIST|TRUSTED/i.test(allow.name)) kind = 'ALLOWLIST_VALIDATION';
    }
    if (node.type === 'CallExpression' && node.callee && node.callee.type === 'MemberExpression') {
      const cal = node.callee;
      if (cal.property && cal.property.name === 'includes' && node.arguments.some((a) => a && a.type === 'Identifier' && a.name === param)) {
        kind = 'ALLOWLIST_VALIDATION';
      }
      if (cal.property && cal.property.name === 'has' && node.arguments.some((a) => a && a.type === 'Identifier' && a.name === param)) {
        kind = 'ALLOWLIST_VALIDATION'; // v4: Set.has / Map.has allowlist
      }
      if (cal.property && cal.property.name === 'test' && node.arguments.some((a) => a && a.type === 'Identifier' && a.name === param)) {
        kind = 'REGEX_VALIDATION';
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  };
  walk(fnNode.body || fnNode);
  return kind;
}

function buildModuleGraph(dir) {
  const files = listJsFiles(dir);
  const parsed = new Map(); // absPath -> { content, ast, ok, errors, hash }
  const exportsByFile = new Map(); // absPath -> Map(name -> entry)
  const importsByFile = new Map(); // absPath -> Map(localName -> {fromFile, exportedName})
  const helpers = new Map(); // name -> { fnNode, file, content, kind }
  const configValues = new Map(); // name -> { value, file, kind }
  const registrationWrappers = new Map(); // name -> { param, paramIndex, typeParamIndex }
  const busForwards = []; // { bus, channel, file } — static, verified in project.js

  for (const fp of files) {
    const content = fs.readFileSync(fp, 'utf8');
    const p = parseSource({ content, filePath: path.basename(fp) });
    parsed.set(fp, { ...p, content });
    const exps = new Map();
    exportsByFile.set(fp, exps);
    const imps = new Map();
    importsByFile.set(fp, imps);
    if (!p.ast) continue;
    traverse(p.ast, {
      ExportNamedDeclaration(pathNode) {
        const n = pathNode.node;
        if (n.declaration) {
          if (n.declaration.type === 'FunctionDeclaration' && n.declaration.id) {
            exps.set(n.declaration.id.name, { kind: 'function', node: n.declaration, file: fp });
          }
          if (n.declaration.type === 'VariableDeclaration') {
            for (const d of n.declaration.declarations) {
              if (d.id && d.id.type === 'Identifier') {
                const lv = literalValue(d.init);
                const kind = Array.isArray(lv.value) ? 'array' : typeof lv.value === 'string' && d.init && d.init.type === 'RegExpLiteral' ? 'regex' : (d.init && (d.init.type === 'FunctionExpression' || d.init.type === 'ArrowFunctionExpression') ? 'function' : 'other');
                exps.set(d.id.name, { kind, node: d.init, file: fp, value: lv.resolvable ? lv.value : undefined, resolvable: lv.resolvable });
              }
            }
          }
        }
        for (const s of n.specifiers || []) {
          if (s.type === 'ExportSpecifier') exps.set(s.exported.name, { kind: 're-export', node: null, file: fp, localName: s.local.name });
        }
      },
      VariableDeclarator(pathNode) {
        const n = pathNode.node;
        if (n.id && n.id.type === 'Identifier' && n.init) {
          const lv = literalValue(n.init);
          if (Array.isArray(lv.value)) configValues.set(n.id.name, { value: lv.value, file: fp, kind: 'array' });
          if (lv.resolvable && typeof lv.value === 'string' && n.init.type === 'StringLiteral') {
            configValues.set(n.id.name, { value: lv.value, file: fp, kind: 'string' });
          }
        }
      },
      ImportDeclaration(pathNode) {
        const n = pathNode.node;
        const from = n.source.value;
        const fromFile = path.resolve(path.dirname(fp), /\.(js|mjs|cjs|jsx|ts|tsx)$/.test(from) ? from : `${from}.js`);
        for (const s of n.specifiers || []) {
          if (s.type === 'ImportSpecifier') imps.set(s.local.name, { fromFile, exportedName: s.imported.name });
          if (s.type === 'ImportDefaultSpecifier') imps.set(s.local.name, { fromFile, exportedName: 'default' });
        }
      },
    });
    // Registration wrappers: functions whose body calls addEventListener('message', <param>).
    traverse(p.ast, {
      FunctionDeclaration(pathNode) {
        const n = pathNode.node;
        if (!n.id) return;
        const kind = helperValidationKind(n);
        if (kind) helpers.set(n.id.name, { fnNode: n, file: fp, content, kind });
        // wrapper detection: body contains addEventListener('message', <param of this fn>)
        const params = (n.params || []).map((pr) => pr.name).filter(Boolean);
        let isWrapper = false; let paramName = null;
        const walk2 = (node) => {
          if (!node || typeof node.type !== 'string' || isWrapper) return;
          if (node.type === 'CallExpression' && node.callee && node.callee.type === 'MemberExpression' &&
              (node.callee.property.name === 'addEventListener' || node.callee.property.value === 'addEventListener') &&
              node.arguments[0] && node.arguments[0].type === 'StringLiteral' && node.arguments[0].value === 'message' &&
              node.arguments[1] && node.arguments[1].type === 'Identifier' && params.includes(node.arguments[1].name)) {
            isWrapper = true; paramName = node.arguments[1].name;
          }
          for (const k of Object.keys(node)) {
            if (k === 'loc' || k === 'start' || k === 'end') continue;
            const v = node[k];
            if (Array.isArray(v)) v.forEach(walk2);
            else if (v && typeof v.type === 'string') walk2(v);
          }
        };
        walk2(n.body);
        // v9: record the callback parameter's index too — the call-site
        // branch takes arguments[paramIndex], not always arguments[0].
        // modules.js only records literal-'message' wrappers, so the
        // type parameter is always null here.
        if (isWrapper) registrationWrappers.set(n.id.name, { param: paramName, paramIndex: params.indexOf(paramName), typeParamIndex: null });
      },
      VariableDeclarator(pathNode) {
        const n = pathNode.node;
        if (n.id && n.id.type === 'Identifier' && n.init && (n.init.type === 'ArrowFunctionExpression' || n.init.type === 'FunctionExpression')) {
          const kind = helperValidationKind(n.init);
          if (kind) helpers.set(n.id.name, { fnNode: n.init, file: fp, content, kind });
        }
      },
    });
    // v9: static bus forwards — bus.emit('channel', ...) calls.
    // v10: each forward carries busModule — the file the bus identifier
    // was imported from (relative to dir), or null when the bus is a
    // local binding. Two files can import DIFFERENT bus modules under
    // the same identifier and emit on the same channel; keying on
    // bus+channel alone collides them (last-forward-wins). A local bus
    // can never forward across files, so busModule null means the
    // forward is file-local.
    traverse(p.ast, {
      CallExpression(pathNode) {
        const n = pathNode.node;
        if (!n.callee || n.callee.type !== 'MemberExpression') return;
        const prop = n.callee.property && (n.callee.property.name || n.callee.property.value);
        if (!BUS_EMIT_METHODS.has(prop)) return;
        const chan = n.arguments[0];
        if (chan && chan.type === 'StringLiteral' && n.arguments[1]) {
          const busExpr = exprStr(n.callee.object);
          let busModule = null;
          if (n.callee.object && n.callee.object.type === 'Identifier') {
            const imps = importsByFile.get(fp);
            const imp = imps && imps.get(n.callee.object.name);
            if (imp) busModule = path.relative(dir, imp.fromFile);
          }
          busForwards.push({ bus: busExpr, channel: chan.value, file: path.relative(dir, fp), busModule });
        }
      },
    });
  }
  // Resolve re-exports / imported config values into configValues for cross-file lookup.
  for (const [fp, imps] of importsByFile.entries()) {
    for (const [local, imp] of imps.entries()) {
      const target = exportsByFile.get(imp.fromFile);
      if (target && target.has(imp.exportedName)) {
        const e = target.get(imp.exportedName);
        if (e.value !== undefined) configValues.set(local, { value: e.value, file: imp.fromFile, kind: e.kind, importedFrom: imp.fromFile });
        if (e.kind === 'function' && e.node) {
          const kind = helperValidationKind(e.node);
          if (kind) helpers.set(local, { fnNode: e.node, file: imp.fromFile, content: parsed.get(imp.fromFile)?.content || '', kind, importedFrom: imp.fromFile });
        }
      }
    }
  }
  return { dir, files, parsed, exportsByFile, importsByFile, helpers, configValues, registrationWrappers, busForwards };
}

module.exports = { buildModuleGraph, listJsFiles, helperValidationKind, literalValue };
