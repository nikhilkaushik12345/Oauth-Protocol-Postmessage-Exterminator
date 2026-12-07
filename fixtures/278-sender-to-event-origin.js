window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  event.source.postMessage(event.data, event.origin);
});
