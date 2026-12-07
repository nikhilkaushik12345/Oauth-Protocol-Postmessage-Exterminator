// Fixture: callback page posts success then closes the popup.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
if (code) {
  window.opener.postMessage({ type: 'oauth-success', code }, 'https://app.example.com');
  window.close();
}
