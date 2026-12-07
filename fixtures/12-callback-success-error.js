// Fixture: OAuth callback page - success and error paths both notify opener.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const error = params.get('error');
if (error) {
  window.opener.postMessage({ type: 'oauth-error', error }, 'https://app.example.com');
} else if (code) {
  window.opener.postMessage({ type: 'oauth-success', code }, 'https://app.example.com');
}
