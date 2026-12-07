// PKCE: code_verifier mismatch posts an error, match posts ok.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const storedVerifier = 'SYNTHETIC_VERIFIER';
if (storedVerifier !== params.get('code_verifier')) {
  window.opener.postMessage({ type: 'error', error: 'pkce_mismatch' }, 'https://app.example.com');
} else if (code) {
  window.opener.postMessage({ type: 'ok', code }, 'https://app.example.com');
}
