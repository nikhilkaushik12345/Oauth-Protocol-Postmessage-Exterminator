'use strict';
// v6 — target allowlist gate for the universal scanner / tracer.
//
// Rule: localhost targets are always allowed. Any other host is refused
// unless the user explicitly adds it to the allowlist (CLI --allow, or
// the `allowlist` option). There is no implicit live-site testing: a
// refused target is an error, never a silent skip, and the refusal is
// recorded in the scan result.
const LOCALHOST_NAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function normalizeHost(host) {
  return String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
}

function isLocalhostHost(host) {
  return LOCALHOST_NAMES.has(normalizeHost(host));
}

function isLocalhostUrl(url) {
  try {
    const u = new URL(String(url));
    return isLocalhostHost(u.hostname);
  } catch {
    return false;
  }
}

class ScanRefusedError extends Error {
  constructor(message, target) {
    super(message);
    this.name = 'ScanRefusedError';
    this.target = target || null;
  }
}

// Check a URL target against the gate. Returns { allowed, reason }.
// Throws ScanRefusedError when refused and { throwOnRefusal: true }.
function checkTargetAllowed(url, { allowlist = [], throwOnRefusal = false } = {}) {
  const allowedHosts = new Set((allowlist || []).map(normalizeHost));
  let host = null;
  try { host = new URL(String(url)).hostname; } catch { /* handled below */ }
  let allowed = false;
  let reason;
  if (!host) {
    reason = `not a valid URL: ${url}`;
  } else if (isLocalhostHost(host)) {
    allowed = true;
    reason = 'localhost target — always allowed';
  } else if (allowedHosts.has(normalizeHost(host))) {
    allowed = true;
    reason = `host ${host} is on the explicit allowlist`;
  } else {
    reason = `refused: ${host} is not localhost and is not on the explicit allowlist (pass --allow ${host} to add it)`;
  }
  const result = { allowed, reason, host };
  if (!allowed && throwOnRefusal) throw new ScanRefusedError(reason, url);
  return result;
}

// Parse a CLI --allow value: comma/space separated hostnames.
function parseAllowlist(value) {
  if (!value) return [];
  return String(value).split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
}

module.exports = {
  LOCALHOST_NAMES, normalizeHost, isLocalhostHost, isLocalhostUrl,
  checkTargetAllowed, parseAllowlist, ScanRefusedError,
};
