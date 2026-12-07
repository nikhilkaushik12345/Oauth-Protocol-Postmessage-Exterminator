// Taint fixture 14: guarded receipt, code through await/.then into
// sessionStorage — LEAK (storage).
window.addEventListener('message', async (event) => {
  if (event.origin !== window.location.origin) return;
  const code = event.data.code;
  const done = await Promise.resolve(code);
  Promise.resolve(done).then((value) => {
    sessionStorage.setItem('code', value);
  });
});
