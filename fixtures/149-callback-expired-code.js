// Callback: error branch and code branch.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const error = params.get('error');
if (error) {
  window.opener.postMessage({ type: 'error', error }, 'https://app.example.com');
} else if (code) {
  window.opener.postMessage({ type: 'ok', code }, 'https://app.example.com');
}
