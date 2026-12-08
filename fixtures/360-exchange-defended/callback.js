// v10 fixture 360: token exchange DEFENDED (project).
// The callback page exchanges the code exactly once, leaks nothing
// before the exchange, and the server sets the session cookie with
// HttpOnly + Secure + SameSite — positive defence evidence.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const state = params.get('state');
if (code && state === 'SYNTHETIC_STATE') {
  fetch('/token', { method: 'POST', body: JSON.stringify({ code: code, grant_type: 'authorization_code' }) });
}
