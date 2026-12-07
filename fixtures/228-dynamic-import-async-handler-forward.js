window.addEventListener('message', async (event) => {
  if (event.origin !== 'https://app.example.com') return;
  await import('./fwd.js');
  window.parent.postMessage(event.data, 'https://app.example.com');
});
