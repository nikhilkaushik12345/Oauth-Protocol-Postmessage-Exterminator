// Fixture: callback page — error_description path.
const params = new URLSearchParams(window.location.search);
const error = params.get('error');
const desc = params.get('error_description');
if (error) {
  window.opener.postMessage({ type: 'oauth-error', error, description: desc }, 'https://app.example.com');
}
