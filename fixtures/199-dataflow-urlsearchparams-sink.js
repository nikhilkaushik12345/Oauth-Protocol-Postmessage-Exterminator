// URLSearchParams(event.data): token extracted, then fetched.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const p = new URLSearchParams(event.data);
  const t = p.get('token');
  fetch('/api/use', { method: 'POST', body: t });
});
