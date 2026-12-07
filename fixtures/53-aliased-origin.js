// Fixture: origin aliased to a local variable.
window.addEventListener('message', (event) => {
  const o = event.origin;
  if (o !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
