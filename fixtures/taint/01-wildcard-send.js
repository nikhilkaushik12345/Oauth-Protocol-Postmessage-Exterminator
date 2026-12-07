// Taint fixture 01: guarded receipt, wildcard send — LEAK (wildcard-send).
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  const code = event.data.code;
  window.opener.postMessage({ type: 'forward', code: code }, '*');
});
