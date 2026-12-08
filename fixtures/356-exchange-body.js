// v10 fixture 356: token exchange — code in the POST body.
// Callback page exchanges the code exactly once at the token endpoint.
// (No session cookie in this file, so the correlation is unverified
// here; the defended case is project fixture 360.)
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const state = params.get('state');
if (code && state === 'SYNTHETIC_STATE') {
  fetch('/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code, grant_type: 'authorization_code' }) });
}
