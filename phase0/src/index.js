'use strict';
// phase0 — CLI: node phase0/src/index.js discover <domain-or-url-or-dir>
//
// Localhost + explicitly allowlisted targets ONLY. A live non-localhost URL
// is refused unless its host is on an allowlist file (--allowlist-file) or
// passed with --allow. A local directory is served on loopback and
// discovered against itself (the fixture path). Never probe a live site
// you were not explicitly given.
//
// Usage:
//   node phase0/src/index.js discover <target> [--allow host] [--allowlist-file f] [--json] [--out file]
//   node phase0/src/index.js --help

const fs = require('node:fs');
const path = require('node:path');
const { discoverTarget } = require('./finder');
const { ScanRefusedError } = require('../../src/allowlist');

function usage() {
  return [
    'Oauth Phase 0 — universal login-entry + SSO-button discovery',
    '',
    'Usage:',
    '  node phase0/src/index.js discover <domain-or-url-or-local-dir> [options]',
    '',
    'Options:',
    '  --allow <host>          allow one non-localhost host (repeatable)',
    '  --allowlist-file <file> file with one allowed host per line (# comments)',
    '  --json                  print the full JSON report',
    '  --out <file>            write the JSON report to a file',
    '',
    'Targets: localhost URLs are always allowed. A local directory is served',
    'on 127.0.0.1 and discovered against itself. Any other host is refused',
    'unless allowlisted. No real logins are performed; discovery stops at the',
    'SSO-start signal (an IdP navigation / popup / request).',
  ].join('\n');
}

function summarize(report) {
  const lines = [];
  lines.push(`target: ${report.target}`);
  lines.push(`base:   ${report.baseUrl} (${report.gate})`);
  lines.push(`login:  ${report.loginVerdict} — ${report.loginEntries.length} candidate(s)`);
  for (const c of report.loginEntries) {
    lines.push(`  [${c.confidence.toFixed(2)} ${c.verdict}] ${c.name || '(no name)'}${c.href ? ` -> ${c.href}` : ''}`);
  }
  lines.push(`surface: ${report.loginSurface ? `${report.loginSurface.url} (via ${report.loginSurface.via})` : 'none found'}`);
  lines.push(`sso:    ${report.ssoVerdict} — ${report.ssoButtons.length} candidate(s)`);
  for (const c of report.ssoButtons) {
    lines.push(`  [${c.confidence.toFixed(2)} ${c.verdict}] ${c.provider}: ${c.name || '(no name)'}${c.href ? ` -> ${c.href}` : ''}`);
  }
  for (const o of report.observations) {
    lines.push(`  observed (${o.kind} "${o.name}"): ${o.outcome} — ${o.detail}`);
  }
  if (report.routeCandidates.length) {
    lines.push(`routes: ${report.routeCandidates.map((r) => `${r.url} [${r.strategy}]`).join(', ')}`);
  }
  for (const r of report.unknownReasons) lines.push(`unknown: ${r}`);
  lines.push(`time:   ${report.timingsMs.totalMs} ms`);
  return lines.join('\n');
}

async function main(argv) {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(usage());
    return 0;
  }
  const [cmd, target, ...rest] = args;
  if (cmd !== 'discover' || !target) {
    console.error(usage());
    return 2;
  }
  const allow = [];
  let allowlistFile = null;
  let json = false;
  let out = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--allow' && rest[i + 1]) allow.push(rest[++i]);
    else if (rest[i] === '--allowlist-file' && rest[i + 1]) allowlistFile = rest[++i];
    else if (rest[i] === '--json') json = true;
    else if (rest[i] === '--out' && rest[i + 1]) out = rest[++i];
    else { console.error(`unknown option: ${rest[i]}\n${usage()}`); return 2; }
  }
  let report;
  try {
    report = await discoverTarget(target, { allowlist: allow, allowlistFile });
  } catch (e) {
    if (e instanceof ScanRefusedError || e.name === 'ScanRefusedError') {
      console.error(`REFUSED: ${e.message}`);
      return 2;
    }
    console.error(`ERROR: ${e && e.message || e}`);
    return 1;
  }
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
  if (json) console.log(JSON.stringify(report, null, 2));
  else console.log(summarize(report));
  return 0;
}

if (require.main === module) {
  main(process.argv).then((code) => { process.exitCode = code; }).catch((e) => { console.error(e); process.exitCode = 1; });
}

module.exports = { main, summarize };
