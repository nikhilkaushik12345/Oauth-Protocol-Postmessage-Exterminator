const params = new URLSearchParams(window.location.search);
const error = params.get('error');
if (error === 'access_denied') {
  window.opener.postMessage({ type: 'oauth-cancelled' }, 'https://app.example.com');
}
