// Fixture: async listener, awaited fetch after guard.
window.addEventListener('message', async (event) => {
  if (event.origin !== 'https://app.example.com') return;
  await fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
  window.parent.postMessage({ done: true }, 'https://app.example.com');
});
