// Callback guards against a null opener, then posts on code.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
if (!window.opener) {
  document.body.innerHTML = 'no opener';
  return;
}
if (code) {
  window.opener.postMessage({ type: 'ok', code }, 'https://app.example.com');
}
