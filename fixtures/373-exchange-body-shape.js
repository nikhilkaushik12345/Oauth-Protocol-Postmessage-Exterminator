// v11 fixture 373: token exchange recognised by BODY SHAPE, not URL.
// The endpoint URL has no '/token' in it; the body carries the code
// and grant_type=authorization_code.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const state = params.get('state');
if (code && state === 'SYNTHETIC_STATE') {
  fetch('https://auth.example.com/oauth/exchange', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code, grant_type: 'authorization_code' }) });
}
