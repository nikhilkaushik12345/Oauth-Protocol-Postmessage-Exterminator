'use strict';
// Parser: @babel/parser (maintained, supports modern JS/JSX/TS via plugins).
// Justification vs Acorn: Babel handles JSX, TypeScript, decorators, and
// newer syntax with one parser, which matters for real OAuth callback pages
// that are often TS/React. Acorn is smaller/faster but needs plugins for TS/JSX.
// Parse errors are recorded, never silently skipped.
const parser = require('@babel/parser');
const { scriptHash } = require('./ids');
const { redactSnippet } = require('./redact');

function parseSource({ content, filePath = '<inline>', sourceType = 'module' }) {
  const hash = scriptHash(content);
  try {
    const ast = parser.parse(content, {
      sourceType,
      sourceFilename: filePath,
      allowImportExportEverywhere: true,
      allowAwaitOutsideFunction: true,
      allowReturnOutsideFunction: true,
      allowSuperOutsideMethod: true,
      plugins: [
        'jsx', 'typescript', 'decorators-legacy', 'classProperties',
        'objectRestSpread', 'optionalChaining', 'nullishCoalescingOperator',
        'dynamicImport', 'topLevelAwait',
      ],
      errorRecovery: true,
    });
    const errors = (ast.errors || []).map((e) => ({ message: e.message, loc: e.loc || null }));
    return { ok: true, ast, hash, filePath, errors, isMinified: detectMinified(content) };
  } catch (e) {
    return {
      ok: false, ast: null, hash, filePath,
      errors: [{ message: e.message, loc: e.loc || null }],
      isMinified: detectMinified(content),
    };
  }
}
function detectMinified(content) {
  const lines = content.split('\n');
  const avg = content.length / Math.max(1, lines.length);
  return avg > 500 || (lines.length <= 3 && content.length > 2000);
}
function locOf(node) {
  if (!node || !node.loc) return null;
  return {
    start: { line: node.loc.start.line, column: node.loc.start.column },
    end: { line: node.loc.end.line, column: node.loc.end.column },
  };
}
function snippetOf(content, node, maxLen = 300) {
  if (!node || typeof node.start !== 'number' || typeof node.end !== 'number') return '';
  return redactSnippet(content.slice(node.start, Math.min(node.end, node.start + maxLen)));
}
module.exports = { parseSource, locOf, snippetOf, detectMinified };
