// Fixture: callback code carried in the URL hash fragment.
const hash = new URLSearchParams(window.location.hash.slice(1));
const code = hash.get('code');
if (code) {
  window.opener.postMessage({ type: 'oauth-success', code }, 'https://app.example.com');
}
