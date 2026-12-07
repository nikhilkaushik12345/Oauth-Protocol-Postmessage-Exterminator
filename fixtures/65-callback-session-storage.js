// Fixture: callback page stores the code then notifies the opener.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
if (code) {
  sessionStorage.setItem('oauth_code', code);
  window.opener.postMessage({ type: 'oauth-success' }, 'https://app.example.com');
}
