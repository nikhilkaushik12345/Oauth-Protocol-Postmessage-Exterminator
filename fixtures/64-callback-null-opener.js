// Fixture: callback page guards against a null opener.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
if (!window.opener) return;
if (code) {
  window.opener.postMessage({ type: 'oauth-success', code }, 'https://app.example.com');
}
