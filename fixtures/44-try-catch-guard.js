// Fixture: try/catch guard around origin check.
window.addEventListener('message', (event) => {
  try {
    if (event.origin !== 'https://app.example.com') throw new Error('bad origin');
  } catch (err) { return; }
  window.parent.postMessage(event.data, 'https://app.example.com');
});
