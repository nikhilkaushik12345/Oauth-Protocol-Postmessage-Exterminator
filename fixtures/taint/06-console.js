// Taint fixture 06: guarded receipt, token to console — LEAK (console).
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data;
  console.log('received token', data.access_token);
});
