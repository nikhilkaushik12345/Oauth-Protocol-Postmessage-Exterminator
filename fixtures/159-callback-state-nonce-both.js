// Callback: state check, nonce check, then success.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const state = params.get('state');
const nonce = params.get('nonce');
if (state !== 'SYNTHETIC_STATE') {
  window.opener.postMessage({ type: 'error', error: 'state_mismatch' }, 'https://app.example.com');
} else if (nonce !== 'SYNTHETIC_NONCE') {
  window.opener.postMessage({ type: 'error', error: 'nonce_mismatch' }, 'https://app.example.com');
} else if (code) {
  window.opener.postMessage({ type: 'ok', code }, 'https://app.example.com');
}
