// v14 scoped taint: code round-trips through localStorage in the same
// file, then leaves via a wildcard postMessage.
// Scope transitions: module -> storage (storage-write), storage ->
// module (storage-read), module -> popup (postMessage).
window.addEventListener('message', (event) => {
  const code = event.data.code;
  localStorage.setItem('oauth-code', code);
  const back = localStorage.getItem('oauth-code');
  window.opener.postMessage({ code: back }, '*');
});
