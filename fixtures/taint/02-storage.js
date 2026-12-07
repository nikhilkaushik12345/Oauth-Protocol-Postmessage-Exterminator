// Taint fixture 02: guarded receipt, token persisted — LEAK (storage).
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const token = event.data.id_token;
  localStorage.setItem('id_token', token);
});
