const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const error = params.get('error');
const state = params.get('state');
if (error) {
  window.opener.postMessage({ type: 'oauth-error', error }, 'https://app.example.com');
} else if (code && state === 'SYNTHETIC_STATE') {
  window.opener.postMessage({ type: 'oauth-success', code }, 'https://app.example.com');
}
