// v11 fixture 375 (NEGATIVE): bodies with a grant_type but NO code
// (client_credentials), and the code with a NON-authorization_code
// grant (refresh_token) — neither is an authorization_code exchange
// of the code, so no exchange is recorded.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
fetch('/api/auth', { method: 'POST', body: JSON.stringify({ grant_type: 'client_credentials', scope: 'read' }) });
if (code) {
  fetch('/api/auth', { method: 'POST', body: JSON.stringify({ code: code, grant_type: 'refresh_token' }) });
}
