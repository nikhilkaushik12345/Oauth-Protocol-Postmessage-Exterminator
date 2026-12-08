// v11 fixture 374: token exchange by body shape, form-encoded body.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
if (code) {
  fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: code, grant_type: 'authorization_code' }) });
}
