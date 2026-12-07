// Five-hop JSON chain: data -> parse -> token -> object -> fetch.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const a = event.data;
  const b = JSON.parse(a);
  const c = b.token;
  const d = { t: c };
  fetch('/api/use', { method: 'POST', body: d.t });
});
