// Destructured token from event.data to a sink.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
});
