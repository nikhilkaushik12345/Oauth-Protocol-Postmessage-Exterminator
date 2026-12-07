window.addEventListener('message', (event) => {
  const _origin = event.origin;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
