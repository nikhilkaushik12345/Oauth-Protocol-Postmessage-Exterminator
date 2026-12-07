// JSON.parse(event.data) then fetch with a stringified payload.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const parsed = JSON.parse(event.data);
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(parsed) });
});
