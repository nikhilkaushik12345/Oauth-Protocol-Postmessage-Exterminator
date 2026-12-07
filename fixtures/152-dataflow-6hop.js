// Six-hop chain: data -> a -> b -> JSON.parse -> token -> obj -> fetch.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const a = event.data;
  const b = a;
  const c = JSON.parse(b);
  const d = c.token;
  const e2 = { t: d };
  fetch('/api/use', { method: 'POST', body: e2.t });
});
