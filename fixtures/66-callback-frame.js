// Fixture: callback page inside a frame notifies its parent.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
if (code) {
  window.parent.postMessage({ type: 'oauth-success', code }, 'https://app.example.com');
}
