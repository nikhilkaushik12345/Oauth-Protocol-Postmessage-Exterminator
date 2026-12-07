// OAuth callback: code + state + code_verifier + nonce, success and error paths.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const state = params.get('state');
const verifier = params.get('code_verifier');
const nonce = params.get('nonce');
if (params.get('error')) {
  window.opener.postMessage({ type: 'error', error: params.get('error') }, 'https://app.example.com');
} else if (code && state && verifier && nonce) {
  window.opener.postMessage({ type: 'success', code: code, state: state }, 'https://app.example.com');
}
