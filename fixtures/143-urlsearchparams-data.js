// event.data parsed as URLSearchParams, token fetched.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const params = new URLSearchParams(event.data);
  const code = params.get('code');
  fetch('/api/exchange', { method: 'POST', body: code });
});
