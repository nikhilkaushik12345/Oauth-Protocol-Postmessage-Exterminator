// Callback: state check, then success sender with code.
const params = new URLSearchParams(window.location.search);
if (params.get('state') !== 'SYNTHETIC_STATE') {
  window.opener.postMessage({ type: 'error', error: 'state_mismatch' }, 'https://app.example.com');
} else if (params.get('code')) {
  window.opener.postMessage({ type: 'success', code: params.get('code') }, 'https://app.example.com');
}
