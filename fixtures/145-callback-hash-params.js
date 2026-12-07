// Callback reads code from the URL hash via URLSearchParams.
const params = new URLSearchParams(window.location.hash.slice(1));
const code = params.get('code');
if (code) {
  window.opener.postMessage({ type: 'ok', code }, 'https://app.example.com');
}
