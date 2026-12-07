// Fixture: callback page — state mismatch is an error, code is success.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const state = params.get('state');
if (state !== 'SYNTHETIC_STATE') {
  window.opener.postMessage({ type: 'oauth-error', error: 'state_mismatch' }, 'https://app.example.com');
} else if (code) {
  window.opener.postMessage({ type: 'oauth-success', code }, 'https://app.example.com');
}
