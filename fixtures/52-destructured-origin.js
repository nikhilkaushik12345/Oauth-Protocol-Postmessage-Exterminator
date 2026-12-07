// Fixture: destructured origin and data.
window.addEventListener('message', (event) => {
  const { origin, data } = event;
  if (origin !== 'https://app.example.com') return;
  window.parent.postMessage(data, 'https://app.example.com');
});
