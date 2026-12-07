const params = new URLSearchParams(location.search);
const code = params.get('code');
const verifier = sessionStorage.getItem('code_verifier');
if (code && verifier) {
  window.opener.postMessage({ code, code_verifier: verifier }, 'https://app.example.com');
} else {
  window.opener.postMessage({ 'error': 'invalid_request' }, 'https://app.example.com');
}
