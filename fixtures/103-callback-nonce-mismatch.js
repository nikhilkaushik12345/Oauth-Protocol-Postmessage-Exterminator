// OAuth callback: nonce mismatch is an error path.
const params = new URLSearchParams(window.location.search);
const nonce = params.get('nonce');
if (nonce !== 'SYNTHETIC_NONCE') {
  window.opener.postMessage({ type: 'error', error: 'nonce_mismatch' }, 'https://app.example.com');
}
