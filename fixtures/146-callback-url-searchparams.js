// Callback reads code/error via new URL(...).searchParams (v5).
const params = new URL(location.href).searchParams;
const code = params.get('code');
const err = params.get('error');
if (err) {
  window.opener.postMessage({ type: 'error', error: err }, 'https://app.example.com');
} else if (code) {
  window.opener.postMessage({ type: 'ok', code }, 'https://app.example.com');
}
