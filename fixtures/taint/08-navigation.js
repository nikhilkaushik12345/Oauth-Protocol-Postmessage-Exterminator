// Taint fixture 08: guarded receipt, code into navigation URL —
// LEAK (navigation: token in URL leaks via referer/history/logs).
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const code = event.data.code;
  window.open('https://app.example.local/done?code=' + code, '_blank');
});
