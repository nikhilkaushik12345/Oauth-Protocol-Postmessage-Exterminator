window.addEventListener('message', (event) => {
  if (event.origin !== '*') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
